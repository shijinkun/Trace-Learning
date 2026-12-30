import { randomUUID } from 'node:crypto';
import { assertAllowedKeys, assertPlainObject, HttpError } from './errors.js';

export const COLLECTIONS = ['tasks', 'schedule', 'materials', 'outfits', 'progress', 'conversations'];
const SYSTEM_FIELDS = ['id', 'createdAt', 'updatedAt'];
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;

const schemas = {
  tasks: {
    title: { type: 'string', min: 1, max: 200, required: true },
    detail: { type: 'string', max: 5_000, default: '' },
    dueDate: { type: 'date', nullable: true, default: null },
    estimatedMinutes: { type: 'integer', min: 0, max: 1_440, default: 30 },
    status: { type: 'enum', values: ['todo', 'doing', 'done'], default: 'todo' },
    tags: { type: 'stringArray', maxItems: 10, maxLength: 30, default: () => [] },
    materialId: { type: 'id', nullable: true, default: null },
  },
  schedule: {
    course: { type: 'string', min: 1, max: 160, required: true },
    teacher: { type: 'string', max: 100, default: '' },
    location: { type: 'string', max: 160, default: '' },
    weekday: { type: 'integer', min: 1, max: 7, required: true },
    startTime: { type: 'time', required: true },
    endTime: { type: 'time', required: true },
    endDayOffset: { type: 'integer', min: 0, max: 1, default: 0 },
    weeks: { type: 'integerArray', min: 1, max: 53, maxItems: 53, default: () => [] },
    color: { type: 'color', default: '#6D8F74' },
  },
  materials: {
    title: { type: 'string', min: 1, max: 200, required: true },
    content: { type: 'string', min: 1, max: 100_000, required: true },
    tags: { type: 'stringArray', maxItems: 20, maxLength: 30, default: () => [] },
  },
  outfits: {
    name: { type: 'string', min: 1, max: 100, required: true },
    category: { type: 'string', min: 1, max: 40, required: true },
    unlocked: { type: 'boolean', default: true },
    equipped: { type: 'boolean', default: false },
    color: { type: 'color', default: '#6D8F74' },
    cost: { type: 'integer', min: 0, max: 100_000, default: 0 },
  },
  progress: {
    date: { type: 'date', required: true },
    minutes: { type: 'integer', min: 0, max: 1_440, default: 0 },
    completedTasks: { type: 'integer', min: 0, max: 10_000, default: 0 },
    xp: { type: 'integer', min: 0, max: 1_000_000, default: 0 },
    note: { type: 'string', max: 1_000, default: '' },
  },
  conversations: {
    threadId: { type: 'string', min: 1, max: 80, default: 'default' },
    role: { type: 'enum', values: ['user', 'assistant'], required: true },
    content: { type: 'string', min: 1, max: 20_000, required: true },
    mode: { type: 'enum', values: ['local', 'deepseek', 'duanyan'], nullable: true, default: null },
    sources: { type: 'sources', maxItems: 5, default: () => [] },
  },
};

function fail(field, message) {
  throw new HttpError(400, 'VALIDATION_ERROR', `${field}: ${message}`, { field });
}

function validId(value) {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validTimestamp(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function validateString(value, field, rule) {
  if (typeof value !== 'string') fail(field, '必须是字符串');
  const length = value.trim().length;
  if (length < (rule.min ?? 0)) fail(field, `不能少于 ${rule.min} 个非空白字符`);
  if (value.length > rule.max) fail(field, `不能超过 ${rule.max} 个字符`);
  return value;
}

function validateSource(source) {
  assertPlainObject(source, 'sources 的每一项都必须是对象');
  assertAllowedKeys(source, new Set(['materialId', 'title', 'quote', 'start', 'end']), '来源字段无效');
  if (!validId(source.materialId)) fail('sources.materialId', 'ID 无效');
  validateString(source.title, 'sources.title', { min: 1, max: 200 });
  validateString(source.quote, 'sources.quote', { min: 1, max: 5_000 });
  if (!Number.isInteger(source.start) || source.start < 0) fail('sources.start', '必须是非负整数');
  if (!Number.isInteger(source.end) || source.end <= source.start) fail('sources.end', '必须大于 start');
  return {
    materialId: source.materialId,
    title: source.title,
    quote: source.quote,
    start: source.start,
    end: source.end,
  };
}

function validateField(value, field, rule) {
  if (value === null) {
    if (rule.nullable) return null;
    fail(field, '不能为 null');
  }
  if (value === undefined) fail(field, '缺少必填字段');

  switch (rule.type) {
    case 'string':
      return validateString(value, field, rule);
    case 'integer':
      if (!Number.isInteger(value) || value < rule.min || value > rule.max) {
        fail(field, `必须是 ${rule.min} 到 ${rule.max} 之间的整数`);
      }
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') fail(field, '必须是布尔值');
      return value;
    case 'enum':
      if (!rule.values.includes(value)) fail(field, `仅支持 ${rule.values.join('、')}`);
      return value;
    case 'id':
      if (!validId(value)) fail(field, 'ID 格式无效');
      return value;
    case 'date':
      if (!validDate(value)) fail(field, '必须是有效的 YYYY-MM-DD 日期');
      return value;
    case 'time':
      if (typeof value !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
        fail(field, '必须是 HH:mm 格式');
      }
      return value;
    case 'color':
      if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(value)) fail(field, '必须是 #RRGGBB 颜色');
      return value.toUpperCase();
    case 'stringArray': {
      if (!Array.isArray(value) || value.length > rule.maxItems) fail(field, `最多包含 ${rule.maxItems} 项`);
      const values = value.map((item) => validateString(item, field, { min: 1, max: rule.maxLength }));
      return [...new Set(values)];
    }
    case 'integerArray': {
      if (!Array.isArray(value) || value.length > rule.maxItems) fail(field, `最多包含 ${rule.maxItems} 项`);
      for (const item of value) {
        if (!Number.isInteger(item) || item < rule.min || item > rule.max) fail(field, '包含无效整数');
      }
      return [...new Set(value)].sort((a, b) => a - b);
    }
    case 'sources':
      if (!Array.isArray(value) || value.length > rule.maxItems) fail(field, `最多包含 ${rule.maxItems} 项`);
      return value.map(validateSource);
    default:
      throw new Error(`未知字段类型：${rule.type}`);
  }
}

function normalizeRecord(collection, input, existing = null, allowSystemFields = false) {
  assertPlainObject(input);
  const fields = schemas[collection];
  const allowed = new Set(Object.keys(fields));
  if (allowSystemFields) for (const key of SYSTEM_FIELDS) allowed.add(key);
  assertAllowedKeys(input, allowed);
  if (existing && Object.keys(input).length === 0) {
    throw new HttpError(400, 'EMPTY_PATCH', '至少提供一个要修改的字段');
  }

  const now = new Date().toISOString();
  const record = {};
  for (const [name, rule] of Object.entries(fields)) {
    let value;
    if (Object.hasOwn(input, name)) value = input[name];
    else if (existing && Object.hasOwn(existing, name)) value = existing[name];
    else if (rule.required && rule.default === undefined) fail(name, '缺少必填字段');
    else value = typeof rule.default === 'function' ? rule.default() : rule.default;
    record[name] = validateField(value, name, rule);
  }

  if (collection === 'schedule') {
    if (record.endDayOffset === 0 && record.startTime >= record.endTime) {
      fail('endTime', '同日结束时间必须晚于 startTime');
    }
    if (record.endDayOffset === 1 && record.startTime <= record.endTime) {
      fail('endTime', '跨日课程时长必须小于 24 小时');
    }
  }

  const id = existing?.id ?? (allowSystemFields && Object.hasOwn(input, 'id') ? input.id : randomUUID());
  if (!validId(id)) fail('id', 'ID 格式无效');
  const createdAt = existing?.createdAt ?? (allowSystemFields && Object.hasOwn(input, 'createdAt') ? input.createdAt : now);
  const updatedAt = existing ? now : (allowSystemFields && Object.hasOwn(input, 'updatedAt') ? input.updatedAt : now);
  if (!validTimestamp(createdAt)) fail('createdAt', '时间戳格式无效');
  if (!validTimestamp(updatedAt)) fail('updatedAt', '时间戳格式无效');
  return { id, ...record, createdAt, updatedAt };
}

export function createDefaultState() {
  return Object.fromEntries([['version', 1], ...COLLECTIONS.map((name) => [name, []])]);
}

export function normalizeState(input) {
  assertPlainObject(input, 'state 必须是 JSON 对象');
  assertAllowedKeys(input, new Set(['version', ...COLLECTIONS]), 'state 包含不支持的字段');
  if (input.version !== 1) fail('version', '必须为 1');
  const state = { version: 1 };
  for (const collection of COLLECTIONS) {
    const records = input[collection];
    if (!Array.isArray(records)) fail(collection, '必须是数组');
    if (records.length > 5_000) fail(collection, '最多包含 5000 项');
    const ids = new Set();
    state[collection] = records.map((record) => {
      const normalized = normalizeRecord(collection, record, null, true);
      if (ids.has(normalized.id)) fail(`${collection}.id`, `ID 重复：${normalized.id}`);
      ids.add(normalized.id);
      return normalized;
    });
  }
  return state;
}

export class LearningService {
  constructor(database) {
    this.database = database;
  }

  ensureGuest(userId) {
    this.database.ensureUser(userId, createDefaultState());
  }

  snapshot(userId) {
    return this.database.getUser(userId);
  }

  replace(userId, state, expectedRevision) {
    const normalized = normalizeState(state);
    return this.database.updateUser(userId, expectedRevision, () => normalized);
  }

  create(userId, collection, input) {
    let item;
    const result = this.database.updateUser(userId, undefined, (state) => {
      if (state[collection].length >= 5_000) {
        throw new HttpError(409, 'COLLECTION_LIMIT', '该集合已达到 5000 项上限');
      }
      item = normalizeRecord(collection, input);
      state[collection].push(item);
      return state;
    });
    return { item, revision: result.revision };
  }

  update(userId, collection, id, input) {
    let item;
    const result = this.database.updateUser(userId, undefined, (state) => {
      const index = state[collection].findIndex((candidate) => candidate.id === id);
      if (index < 0) throw new HttpError(404, 'ITEM_NOT_FOUND', '记录不存在');
      item = normalizeRecord(collection, input, state[collection][index]);
      state[collection][index] = item;
      return state;
    });
    return { item, revision: result.revision };
  }

  remove(userId, collection, id) {
    const result = this.database.updateUser(userId, undefined, (state) => {
      const index = state[collection].findIndex((candidate) => candidate.id === id);
      if (index < 0) throw new HttpError(404, 'ITEM_NOT_FOUND', '记录不存在');
      state[collection].splice(index, 1);
      return state;
    });
    return { id, revision: result.revision };
  }

  recordExchange(userId, threadId, question, answer, mode, sources) {
    const result = this.database.updateUser(userId, undefined, (state) => {
      if (state.conversations.length > 4_998) {
        throw new HttpError(409, 'COLLECTION_LIMIT', '对话历史已达到 5000 项上限，请先清理');
      }
      state.conversations.push(
        normalizeRecord('conversations', { threadId, role: 'user', content: question }),
        normalizeRecord('conversations', { threadId, role: 'assistant', content: answer, mode, sources }),
      );
      return state;
    });
    return result.revision;
  }
}
