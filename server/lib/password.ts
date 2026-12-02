/** 密码哈希与校验（scrypt + 随机盐）。 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** 生成密码哈希，格式 salt:hash。 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

/** 校验密码是否匹配存储的哈希。 */
export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const test = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return test.length === expected.length && timingSafeEqual(test, expected);
}
