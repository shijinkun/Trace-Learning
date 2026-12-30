// 同源服务端桥接：学习状态读写、健康检查与资料问答。
const API = '/api/v1';
const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' };
const COLLECTIONS = ['tasks', 'schedule', 'materials', 'outfits', 'progress', 'conversations'];
export const STATE_BODY_LIMIT_BYTES = 8 * 1024 * 1024;
const utf8 = new TextEncoder();

let revision = null;
let queue = Promise.resolve();

function serialize(task) {
  const run = queue.then(task, task);
  queue = run.then(() => {}, () => {});
  return run;
}

async function request(path, init = {}) {
  const response = await fetch(`${API}${path}`, { credentials: 'same-origin', ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `请求失败（HTTP ${response.status}）`);
    error.status = response.status;
    error.code = payload?.error?.code || 'REQUEST_FAILED';
    error.details = payload?.error?.details;
    throw error;
  }
  return payload;
}

function send(path, method, body) {
  return request(path, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
}

export async function loadState() {
  const payload = await request('/state', { signal: AbortSignal.timeout(12000) });
  revision = Number.isInteger(payload?.revision) ? payload.revision : null;
  const state = payload?.state;
  const pristine = COLLECTIONS.every((key) => Array.isArray(state?.[key]) && state[key].length === 0);
  return revision === 0 && pristine ? null : state ?? null;
}

function prepareStatePayload(state) {
  const body = JSON.stringify({ state, expectedRevision: revision ?? undefined });
  const bytes = utf8.encode(body).byteLength;
  const limit = STATE_BODY_LIMIT_BYTES;
  return { body, budget: { bytes, limit, fits: bytes <= limit } };
}

export function measureStatePayload(state) {
  return prepareStatePayload(state).budget;
}

export function saveState(state) {
  return serialize(async () => {
    // 排队期间修订号可能改变，按最终实际发送的 JSON 再核一次。
    const { body, budget } = prepareStatePayload(state);
    if (!budget.fits) {
      throw Object.assign(new Error('学习数据超过 8 MiB，请减少资料后再保存。'), {
        status: 413, code: 'BODY_TOO_LARGE', details: budget,
      });
    }
    const payload = await request('/state', { method: 'PUT', headers: JSON_HEADERS, body });
    revision = Number.isInteger(payload?.revision) ? payload.revision : revision;
    return payload?.state ?? null;
  });
}

export async function getMode() {
  const payload = await request('/health', { signal: AbortSignal.timeout(4000) });
  return payload?.ai?.mode ?? 'local';
}

export function ask(question, threadId, scope, mode = 'auto') {
  return serialize(async () => {
    const body = { question, mode };
    if (threadId) body.threadId = threadId;
    if (scope && scope !== 'all') body.materialIds = [scope];
    const payload = await send('/assistant/ask', 'POST', body);
    if (Number.isInteger(payload?.revision)) revision = payload.revision;
    return payload;
  });
}
