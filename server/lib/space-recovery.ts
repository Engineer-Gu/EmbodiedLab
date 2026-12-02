/** 引擎重载丢失环境时，合并同一空间的恢复请求，返回完整初始场景。 */
import { db, type SpaceRow } from './db';
import { callEngine, forwardToEngine, type EnginePayload } from './engine-client';
import { error } from './response';

interface Recovery {
  envId: string | null;
  result: Promise<Response>;
}

// 每空间最多保留一次结果，让已发出的旧环境 404 也能共享同一 reset 场景。
const recoveries = new Map<string, Recovery>();

async function rebuild(base: string, space: SpaceRow): Promise<Response> {
  const current = db.prepare('SELECT * FROM spaces WHERE id = ? AND user_id = ?')
    .get(space.id, space.user_id) as SpaceRow | undefined;
  if (!current) return error('空间不存在', 404, 404);
  if (current.env_id !== space.env_id) {
    return error('空间环境已变更，请重新操作', 409, 409);
  }
  const created = await forwardToEngine(new Request(`${base}/api/envs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      task: space.task, robot: space.robot, controller: space.controller, horizon: space.horizon,
    }),
  }), base, ['envs']);
  if (!created.ok) return created;
  const payload = await created.json() as EnginePayload<{ id: string }>;
  if (!payload.success || !payload.data?.id) {
    return error('引擎重建环境失败', 502, 502);
  }
  const envId = payload.data.id;
  let published = false;
  try {
    const reset = await forwardToEngine(new Request(`${base}/api/envs/${envId}/reset`, {
      method: 'POST',
    }), base, ['envs', envId, 'reset']);
    if (!reset.ok) return reset;
    const result = await reset.clone().json() as EnginePayload;
    if (!result.success) return error('引擎重建后的环境重置失败', 502, 502);
    // reset 成功后才发布新环境，防止 step 抢在首次 reset 前执行。
    const update = db.prepare(
      "UPDATE spaces SET env_id = ?, status = 'running' WHERE id = ? AND user_id = ? AND env_id IS ?",
    ).run(envId, space.id, space.user_id, space.env_id);
    if (!update.changes) return error('空间已删除或环境已变更，请重新操作', 409, 409);
    published = true;
    return reset;
  } finally {
    if (!published) await callEngine(base, `/api/envs/${envId}`, { method: 'DELETE' });
  }
}

export async function forwardSpaceAction(
  request: Request, base: string, space: SpaceRow, action: 'step' | 'reset',
): Promise<Response> {
  const key = `${base}:${space.user_id}:${space.id}`;
  const pending = recoveries.get(key);
  if (pending?.envId === space.env_id) return (await pending.result).clone();

  if (space.env_id) {
    const response = await forwardToEngine(request, base, ['envs', space.env_id, action]);
    if (response.status !== 404) return response;
  }
  const existing = recoveries.get(key);
  if (existing?.envId === space.env_id) return (await existing.result).clone();

  const recovery: Recovery = { envId: space.env_id, result: rebuild(base, space) };
  recoveries.set(key, recovery);
  try {
    const result = await recovery.result;
    if (!result.ok && recoveries.get(key) === recovery) recoveries.delete(key);
    return result.clone();
  } catch (err) {
    if (recoveries.get(key) === recovery) recoveries.delete(key);
    throw err;
  }
}

export function clearSpaceRecovery(base: string, space: SpaceRow): void {
  recoveries.delete(`${base}:${space.user_id}:${space.id}`);
}
