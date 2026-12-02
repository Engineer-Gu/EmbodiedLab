/**
 * 网关入口与路由注册。
 *
 * 手动路由（无框架），统一前缀 /api/v1，响应体 { success, code, message, data, trace_id }。
 * - /api/v1/auth/*      登录 / 登出 / 当前用户
 * - /api/v1/spaces/*    仿真空间 CRUD（绑定引擎环境）
 * - /api/v1/engine/*    直接转发到 Python 计算引擎（调试用）
 */
import { API_PREFIX, RESPONSE_CODE } from './config/constants';
import type { Env } from './env';
import { error, fail, withCors } from './lib/response';
import { gatewayHealth, routeEngine } from './domains/engine';
import { handleLogin, handleLogout, handleMe } from './domains/auth';
import {
  handleCreateSpace,
  handleDeleteSpace,
  handleGetSpace,
  handleListSpaces,
  handleSpaceAction,
  handleStartSpace,
} from './domains/spaces';

/** 将 pathname 相对 /api/v1 的剩余部分切分为段。 */
function routePath(request: Request): string[] {
  const url = new URL(request.url);
  const path = url.pathname.replace(new RegExp(`^${API_PREFIX}`), '');
  return path.split('/').filter(Boolean);
}

/** 主请求入口。 */
async function handleRequest(request: Request, env: Env): Promise<Response> {
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return withCors(new Response(null, { status: 204 }));
  }

  const url = new URL(request.url);
  if (!url.pathname.startsWith(`${API_PREFIX}/`)) {
    return withCors(error('接口不存在', RESPONSE_CODE.NOT_FOUND, 404));
  }

  try {
    const seg = routePath(request);
    const head = seg[0];
    const sub = seg[1];
    const third = seg[2];

    // 网关健康检查
    if (head === 'health') {
      return withCors(await gatewayHealth(env));
    }

    // 认证域
    if (head === 'auth') {
      if (sub === 'login' && method === 'POST') return withCors(await handleLogin(request));
      if (sub === 'me' && method === 'GET') return withCors(handleMe(request));
      if (sub === 'logout' && method === 'POST') return withCors(handleLogout(request));
      return withCors(error('接口不存在', RESPONSE_CODE.NOT_FOUND, 404));
    }

    // 仿真空间域
    if (head === 'spaces') {
      if (seg.length === 1 && method === 'GET') return withCors(handleListSpaces(request));
      if (seg.length === 1 && method === 'POST') return withCors(await handleCreateSpace(request, env));
      if (seg.length === 2 && method === 'GET') return withCors(handleGetSpace(request, sub));
      if (seg.length === 2 && method === 'DELETE') return withCors(await handleDeleteSpace(request, env, sub));
      if (seg.length === 3 && third === 'start' && method === 'POST')
        return withCors(await handleStartSpace(request, env, sub));
      if (seg.length === 3 && third === 'step' && method === 'POST')
        return withCors(await handleSpaceAction(request, env, sub, 'step'));
      if (seg.length === 3 && third === 'reset' && method === 'POST')
        return withCors(await handleSpaceAction(request, env, sub, 'reset'));
      return withCors(error('接口不存在', RESPONSE_CODE.NOT_FOUND, 404));
    }

    // 引擎直连转发（调试用）
    if (head === 'engine') {
      return withCors(await routeEngine(request, env, seg.slice(1)));
    }

    return withCors(error('接口不存在', RESPONSE_CODE.NOT_FOUND, 404));
  } catch (err) {
    return withCors(fail(err));
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
