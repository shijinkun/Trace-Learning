import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { HttpError } from './errors.js';

export class TraceDatabase {
  constructor(dataDir) {
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    chmodSync(dataDir, 0o700);
    this.path = join(dataDir, 'trace.sqlite3');
    this.db = new DatabaseSync(this.path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL DEFAULT 0,
        state_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS quizzes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS quizzes_expiry ON quizzes(expires_at);
    `);
    chmodSync(this.path, 0o600);
  }

  ensureUser(userId, initialState) {
    const now = Date.now();
    this.db.prepare(`
      INSERT OR IGNORE INTO users (id, state_json, created_at, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(userId, JSON.stringify(initialState), now, now);
  }

  getUser(userId) {
    const row = this.db.prepare('SELECT revision, state_json FROM users WHERE id = ?').get(userId);
    if (!row) return null;
    return { revision: row.revision, state: JSON.parse(row.state_json) };
  }

  updateUser(userId, expectedRevision, update) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.getUser(userId);
      if (!current) throw new HttpError(404, 'GUEST_NOT_FOUND', '访客数据不存在');
      if (expectedRevision !== undefined && current.revision !== expectedRevision) {
        throw new HttpError(409, 'REVISION_CONFLICT', '状态已被其他请求更新', {
          actualRevision: current.revision,
        });
      }
      const state = update(current.state);
      const revision = current.revision + 1;
      this.db.prepare('UPDATE users SET state_json = ?, revision = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(state), revision, Date.now(), userId);
      this.db.exec('COMMIT');
      return { state, revision };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  saveQuiz(userId, quiz) {
    const now = Date.now();
    this.db.prepare('DELETE FROM quizzes WHERE expires_at <= ?').run(now);
    this.db.prepare(`
      INSERT INTO quizzes (id, user_id, payload_json, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(quiz.id, userId, JSON.stringify(quiz), now, quiz.expiresAt);
  }

  getQuiz(userId, quizId) {
    const row = this.db.prepare('SELECT payload_json, expires_at FROM quizzes WHERE id = ? AND user_id = ?')
      .get(quizId, userId);
    if (!row) return null;
    if (row.expires_at <= Date.now()) {
      this.db.prepare('DELETE FROM quizzes WHERE id = ?').run(quizId);
      return null;
    }
    return JSON.parse(row.payload_json);
  }

  ping() {
    return this.db.prepare('SELECT 1 AS ok').get().ok === 1;
  }

  close() {
    this.db.close();
  }
}
