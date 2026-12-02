/** 认证域路由：登录 / 登出 / 当前用户。 */
import { authUser, getToken, login, logout } from '../lib/auth';
import { error, ok } from '../lib/response';

/** POST /api/v1/auth/login */
export async function handleLogin(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };
  const { username, password } = body;
  if (!username || !password) {
    return error('用户名或密码不能为空', 400, 400);
  }
  const result = login(username, password);
  if (!result) {
    return error('用户名或密码错误', 401, 401);
  }
  return ok(result, '登录成功');
}

/** GET /api/v1/auth/me */
export function handleMe(request: Request): Response {
  const user = authUser(getToken(request));
  if (!user) return error('未登录', 401, 401);
  return ok(user);
}

/** POST /api/v1/auth/logout */
export function handleLogout(request: Request): Response {
  const token = getToken(request);
  if (token) logout(token);
  return ok(null, '已登出');
}
