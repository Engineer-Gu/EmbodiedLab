/** 登录鉴权逻辑。 */
import { randomUUID } from 'node:crypto';
import { db, type UserRow } from './db';
import { verifyPassword } from './password';

/** 从请求头提取 Bearer token。 */
export function getToken(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (!auth) return null;
  return auth.replace(/^Bearer\s+/i, '');
}

/** 登录：校验用户名密码，签发 token。 */
export function login(
  username: string,
  password: string,
): { token: string; user: { id: number; username: string } } | null {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
    | UserRow
    | undefined;
  if (!user || !verifyPassword(password, user.password_hash)) return null;

  const token = randomUUID();
  db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, user.id);
  return { token, user: { id: user.id, username: user.username } };
}

/** 校验 token，返回用户；无效返回 null。 */
export function authUser(token: string | null): { id: number; username: string } | null {
  if (!token) return null;
  const row = db
    .prepare(
      'SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?',
    )
    .get(token) as { id: number; username: string } | undefined;
  return row ?? null;
}

/** 登出：删除会话。 */
export function logout(token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}
