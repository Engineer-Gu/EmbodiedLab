/** 仿真空间域：CRUD + 绑定引擎环境实例。 */
import { randomUUID } from 'node:crypto';
import type { Env } from '../env';
import { authUser, getToken } from '../lib/auth';
import { ApiError } from '../lib/api-error';
import { db, type SpaceRow } from '../lib/db';
import { callEngine, DEFAULT_ENGINE_URL } from '../lib/engine-client';
import { clearSpaceRecovery, forwardSpaceAction } from '../lib/space-recovery';
import { error, fail, ok } from '../lib/response';

function engineUrl(env: Env): string {
  return env.ENGINE_URL || DEFAULT_ENGINE_URL;
}

/** 空间序列化（去掉 user_id 等内部字段）。 */
function serializeSpace(s: SpaceRow) {
  return {
    id: s.id,
    name: s.name,
    task: s.task,
    robot: s.robot,
    controller: s.controller,
    horizon: s.horizon,
    env_id: s.env_id,
    status: s.status,
    created_at: s.created_at,
  };
}

function findSpace(id: string, userId: number): SpaceRow | undefined {
  return db.prepare('SELECT * FROM spaces WHERE id = ? AND user_id = ?').get(id, userId) as
    | SpaceRow
    | undefined;
}

/** 在引擎创建环境，返回 env_id；失败保留引擎错误信息。 */
async function createEngineEnv(env: Env, space: SpaceRow): Promise<string> {
  const payload = await callEngine<{ id: string }>(engineUrl(env), '/api/envs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      task: space.task,
      robot: space.robot,
      controller: space.controller,
      horizon: space.horizon,
    }),
  });
  if (!payload) throw new ApiError(502, 502, '引擎暂时不可用，请确认引擎已启动');
  if (!payload.success) throw new ApiError(502, payload.code, payload.message);
  return payload.data.id;
}

/** POST /api/v1/spaces */
export async function handleCreateSpace(request: Request, env: Env): Promise<Response> {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    task?: string;
    robot?: string;
    controller?: string;
    horizon?: number;
  };
  const name = body.name?.trim();
  const task = body.task;
  if (!name || !task) return error('名称和任务不能为空', 400, 400);

  const id = randomUUID();
  const robot = body.robot || 'Panda';
  const controller = body.controller || 'OSC_POSE';
  const horizon = body.horizon || 200;

  db.prepare(
    'INSERT INTO spaces (id, user_id, name, task, robot, controller, horizon, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, user.id, name, task, robot, controller, horizon, 'running');

  const space = findSpace(id, user.id)!;
  let envId: string;
  try {
    envId = await createEngineEnv(env, space);
  } catch (err) {
    db.prepare("UPDATE spaces SET status = 'error' WHERE id = ?").run(id);
    return fail(err);
  }
  db.prepare("UPDATE spaces SET env_id = ?, status = 'running' WHERE id = ?").run(envId, id);

  return ok(
    { id, name, task, robot, controller, horizon, env_id: envId, status: 'running' },
    '空间已创建',
  );
}

/** GET /api/v1/spaces */
export function handleListSpaces(request: Request): Response {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);
  const rows = db
    .prepare('SELECT * FROM spaces WHERE user_id = ? ORDER BY created_at DESC')
    .all(user.id) as unknown as SpaceRow[];
  return ok(rows.map(serializeSpace));
}

/** GET /api/v1/spaces/{id} */
export function handleGetSpace(request: Request, id: string): Response {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);
  const space = findSpace(id, user.id);
  if (!space) return error('空间不存在', 404, 404);
  return ok(serializeSpace(space));
}

/** POST /api/v1/spaces/{id}/start 重新在引擎创建环境。 */
export async function handleStartSpace(request: Request, env: Env, id: string): Promise<Response> {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);
  const space = findSpace(id, user.id);
  if (!space) return error('空间不存在', 404, 404);

  if (space.env_id) {
    await callEngine(engineUrl(env), `/api/envs/${space.env_id}`, { method: 'DELETE' });
  }
  let envId: string;
  try {
    envId = await createEngineEnv(env, space);
  } catch (err) {
    return fail(err);
  }
  db.prepare("UPDATE spaces SET env_id = ?, status = 'running' WHERE id = ?").run(envId, id);
  clearSpaceRecovery(engineUrl(env), space);
  return ok({ id, env_id: envId, status: 'running' }, '空间已启动');
}

/** 空间 step/reset：转发到引擎环境实例。 */
export async function handleSpaceAction(
  request: Request,
  env: Env,
  id: string,
  action: 'step' | 'reset',
): Promise<Response> {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);
  const space = findSpace(id, user.id);
  if (!space) return error('空间不存在', 404, 404);
  return forwardSpaceAction(request, engineUrl(env), space, action);
}

/** DELETE /api/v1/spaces/{id} */
export async function handleDeleteSpace(request: Request, env: Env, id: string): Promise<Response> {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);
  const space = findSpace(id, user.id);
  if (!space) return error('空间不存在', 404, 404);
  if (space.env_id) {
    await callEngine(engineUrl(env), `/api/envs/${space.env_id}`, { method: 'DELETE' });
  }
  db.prepare('DELETE FROM spaces WHERE id = ? AND user_id = ?').run(id, user.id);
  clearSpaceRecovery(engineUrl(env), space);
  return ok(null, '空间已删除');
}
