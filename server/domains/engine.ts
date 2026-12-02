/** 引擎域路由：/api/v1/engine/* 转发到 Python 计算引擎。 */
import type { Env } from '../env';
import { forwardToEngine } from '../lib/engine-client';
import { ok } from '../lib/response';

/** 默认引擎地址。 */
const DEFAULT_ENGINE_URL = 'http://127.0.0.1:8000';

/**
 * 处理 /api/v1/engine 域。
 * @param seg 相对 engine 的剩余路径段，映射到 Python 的 /api/<seg>
 */
export function routeEngine(request: Request, env: Env, seg: string[]): Promise<Response> {
  return forwardToEngine(request, env.ENGINE_URL ?? DEFAULT_ENGINE_URL, seg);
}

/** 网关健康检查：同时探测 Python 引擎是否可达。 */
export async function gatewayHealth(env: Env): Promise<Response> {
  const engineUrl = env.ENGINE_URL ?? DEFAULT_ENGINE_URL;
  let engine = 'unreachable';
  try {
    const res = await fetch(`${engineUrl}/api/health`);
    engine = res.ok ? 'ok' : 'error';
  } catch {
    engine = 'unreachable';
  }
  return ok({ gateway: 'ok', engine, engineUrl }, '网关正常');
}
