/** 统一响应格式封装：{ success, code, message, data, trace_id }。 */
import { RESPONSE_CODE, type ResponseCode } from '../config/constants';
import { ApiError } from './api-error';

/** 生成请求追踪 ID。 */
export function requestId(): string {
  return crypto.randomUUID();
}

/** 构造 JSON 响应。 */
function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { ...init, headers });
}

/** 成功响应。 */
export function ok(
  data: unknown = null,
  message = '请求成功',
  code: ResponseCode = RESPONSE_CODE.SUCCESS,
): Response {
  return json({ success: true, code, message, data, trace_id: requestId() });
}

/** 错误响应。 */
export function error(
  message: string,
  code: ResponseCode = RESPONSE_CODE.INTERNAL_ERROR,
  status = 500,
): Response {
  return json({ success: false, code, message, data: null, trace_id: requestId() }, { status });
}

/** 顶层异常转换：把业务异常、未知异常统一转为响应。 */
export function fail(err: unknown): Response {
  if (err instanceof ApiError) {
    return error(err.message, err.code as ResponseCode, err.status);
  }
  return error('服务暂时不可用', RESPONSE_CODE.INTERNAL_ERROR, 500);
}

/** 为响应附加 CORS 头。 */
export function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('access-control-allow-origin', '*');
  headers.set('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  headers.set('access-control-allow-headers', 'content-type,authorization,x-request-id');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
