/**
 * SQLite 数据库初始化（node:sqlite，Node 24 内置）。
 *
 * 表结构：
 * - users    用户（默认账号 admin/admin123）
 * - spaces   仿真空间（一个空间对应一个引擎环境实例）
 * - sessions 登录会话 token
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './password';

const DB_PATH = process.env.DB_PATH || resolve(process.cwd(), 'data/embodied-lab.db');
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS spaces (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    task TEXT NOT NULL,
    robot TEXT NOT NULL,
    controller TEXT NOT NULL,
    horizon INTEGER NOT NULL DEFAULT 200,
    env_id TEXT,
    status TEXT NOT NULL DEFAULT 'stopped',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// 首次启动写入默认账号。
const countRow = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
if (countRow.n === 0) {
  db.prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)').run(
    'admin',
    hashPassword('admin123'),
  );
  console.log('[DB] 已创建默认账号 admin / admin123');
}

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  created_at: string;
}

export interface SpaceRow {
  id: string;
  user_id: number;
  name: string;
  task: string;
  robot: string;
  controller: string;
  horizon: number;
  env_id: string | null;
  status: string;
  created_at: string;
}
