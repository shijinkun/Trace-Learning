import { randomUUID } from 'node:crypto';
import { assertAllowedKeys, assertPlainObject, HttpError } from './errors.js';
import { analyze, simulate } from './group-engine.js';

const ACTIONS = new Set(['join', 'send', 'summary', 'division']);
const MAX_MESSAGES = 60;
const MAX_TEXT = 2_000;

function blank() {
  return { joined: false, version: 0, messages: [], result: null };
}

function project(state) {
  return {
    joined: state.joined,
    version: state.version,
    messages: state.messages,
    result: state.result,
  };
}

function conflict(actualVersion) {
  return new HttpError(409, 'VERSION_CONFLICT', '学习小组状态已更新，请刷新后重试', { actualVersion });
}

function validateText(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > MAX_TEXT) {
    throw new HttpError(400, 'VALIDATION_ERROR', `text 必须是 1 到 ${MAX_TEXT} 个字符的字符串`, { field: 'text' });
  }
  return value.trim();
}

function message(speaker, text) {
  return { id: randomUUID(), speaker, text, createdAt: new Date().toISOString() };
}

// 分工 id 的稳定前缀：由最后一条本人消息决定，同一轮重复分析结果不变。
function roundPrefix(messages) {
  const mine = messages.filter((item) => item.speaker === 'me');
  if (mine.length === 0) return null;
  return `grp-${mine[mine.length - 1].id}-`;
}

export class GroupService {
  constructor(database, assistant) {
    this.database = database;
    this.assistant = assistant;
    database.db.exec(`
      CREATE TABLE IF NOT EXISTS study_groups (
        user_id TEXT PRIMARY KEY,
        state_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
    `);
    this.readStatement = database.db.prepare('SELECT state_json FROM study_groups WHERE user_id = ?');
    this.writeStatement = database.db.prepare(`
      INSERT INTO study_groups (user_id, state_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at
    `);
  }

  snapshot(userId) {
    return project(this.load(userId));
  }

  load(userId) {
    const row = this.readStatement.get(userId);
    return row ? JSON.parse(row.state_json) : blank();
  }

  commit(userId, expectedVersion, mutate) {
    this.database.db.exec('BEGIN IMMEDIATE');
    try {
      const current = this.load(userId);
      if (current.version !== expectedVersion) throw conflict(current.version);
      const draft = mutate(current);
      const next = project({
        joined: draft.joined === undefined ? current.joined : draft.joined,
        version: current.version + 1,
        messages: draft.messages === undefined ? current.messages : draft.messages,
        result: draft.result === undefined ? current.result : draft.result,
      });
      this.writeStatement.run(userId, JSON.stringify(next), Date.now());
      this.database.db.exec('COMMIT');
      return next;
    } catch (error) {
      this.database.db.exec('ROLLBACK');
      throw error;
    }
  }

  async handle(userId, body) {
    assertPlainObject(body);
    assertAllowedKeys(body, new Set(['action', 'version', 'text']));
    if (!ACTIONS.has(body.action)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'action 仅支持 join、send、summary、division', { field: 'action' });
    }
    if (!Number.isInteger(body.version) || body.version < 0) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'version 必须是非负整数', { field: 'version' });
    }
    const version = body.version;
    if (body.action === 'join') return this.join(userId, version);
    if (body.action === 'send') return this.send(userId, version, validateText(body.text));
    return this.runAnalysis(userId, version, body.action);
  }

  // 加入幂等：已加入时不递增版本。
  join(userId, version) {
    const current = this.load(userId);
    if (current.version !== version) throw conflict(current.version);
    if (current.joined) return project(current);
    return this.commit(userId, version, () => ({ joined: true }));
  }

  send(userId, version, text) {
    return this.commit(userId, version, (current) => {
      if (!current.joined) throw new HttpError(409, 'NOT_JOINED', '请先加入学习小组再发言');
      const replies = simulate(text);
      const messages = [
        ...current.messages,
        message('me', text),
        message('xia', replies.xia),
        message('yuan', replies.yuan),
      ].slice(-MAX_MESSAGES);
      return { messages, result: null };
    });
  }

  // 只分析已落库的讨论；模型返回后再核对版本，拒绝迟到的旧结果。
  async runAnalysis(userId, version, mode) {
    const current = this.load(userId);
    if (current.version !== version) throw conflict(current.version);
    if (!current.joined) throw new HttpError(409, 'NOT_JOINED', '请先加入学习小组再分析');
    const prefix = roundPrefix(current.messages);
    if (!prefix) throw new HttpError(409, 'NO_DISCUSSION', '还没有发言，无法生成分析');
    const analysis = await analyze({ messages: current.messages, mode, userId, assistant: this.assistant });
    const assignments = analysis.assignments.map((item) => ({ ...item, id: `${prefix}${item.assignee}` }));
    return this.commit(userId, version, () => ({
      result: { mode, source: analysis.source, summary: analysis.summary, assignments },
    }));
  }
}
