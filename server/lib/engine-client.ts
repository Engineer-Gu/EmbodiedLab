/** Python 引擎调用客户端。 */
import { error, requestId } from './response';

/** 默认引擎地址（本地开发）。 */
export const DEFAULT_ENGINE_URL = 'http://127.0.0.1:8000';

/** 引擎统一响应载荷。 */
export interface EnginePayload<T = unknown> {
  success: boolean;
  code: number;
  message: string;
  data: T;
}

/** 直接调用引擎接口并解析统一响应；网络异常返回 null。 */
export async function callEngine<T = unknown>(
  engineUrl: string,
  path: string,
  init?: RequestInit,
): Promise<EnginePayload<T> | null> {
  const base = engineUrl || DEFAULT_ENGINE_URL;
  try {
    const res = await fetch(`${base}${path}`, init);
    return (await res.json()) as EnginePayload<T>;
  } catch {
    return null;
  }
}

/**
 * 转发请求到 Python 引擎，透传其统一响应并追加 trace_id。
 *
 * Python 引擎返回 { success, code, message, data }，此处补 trace_id 后原样返回，
 * 保证前端拿到的结构与网关自身接口完全一致。
 */
export async function forwardToEngine(
  request: Request,
  engineUrl: string,
  pathSegments: string[],
): Promise<Response> {
  const base = engineUrl || DEFAULT_ENGINE_URL;
  const target = `${base}/api/${pathSegments.join('/')}`;
  const method = request.method.toUpperCase();

  const headers = new Headers();
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);

  const init: RequestInit = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = await request.text();
  }

  let res: Response;
  try {
    res = await fetch(target, init);
  } catch {
    return error('Python 引擎暂时不可用，可能正在热重载，请稍后重试', 503, 503);
  }

  if (res.status === 502 || res.status === 503) {
    return error('Python 引擎暂时不可用，可能正在热重载，请稍后重试', res.status, res.status);
  }
  const payload = await res.json().catch(() => null);
  if (!payload) {
    return error('引擎返回异常响应', 502, 502);
  }

  return new Response(JSON.stringify({ ...payload, trace_id: requestId() }), {
    status: res.status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}
