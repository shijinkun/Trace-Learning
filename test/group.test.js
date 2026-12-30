import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createApplication } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));

// 每个用例独占一个临时目录，只清理自己创建的目录。
function temporaryDir() {
  return resolve(projectRoot, 'data', `.group-test-${randomUUID()}`);
}

function testConfig(dataDir, apiKey = '') {
  return loadConfig({
    dataDir,
    port: 5181,
    deepseekApiKey: apiKey,
    deepseekBaseUrl: 'https://api.deepseek.com',
    deepseekModel: 'deepseek-chat',
    deepseekTimeoutMs: 20_000,
    deepseekRateLimit: 30,
  });
}

// 只监听 127.0.0.1 的随机端口，不连接任何外部服务。
async function listen(application) {
  await new Promise((resolveListen, rejectListen) => {
    application.server.once('error', rejectListen);
    application.server.listen(0, '127.0.0.1', resolveListen);
  });
  return `http://127.0.0.1:${application.server.address().port}`;
}

async function request(baseUrl, path, options = {}) {
  const headers = { ...options.headers };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json; charset=utf-8';
  if (options.cookie) headers.Cookie = options.cookie;
  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  return {
    status: response.status,
    body: await response.json(),
    setCookie: response.headers.get('set-cookie'),
  };
}

function groupPost(api, cookie, body) {
  return api('/api/v1/group', { method: 'POST', cookie, body });
}

test('学习小组本地流程回归（隔离临时目录，全程无网络）', async (t) => {
  const dataDir = temporaryDir();
  let application = createApplication(testConfig(dataDir));
  let baseUrl = await listen(application);
  let cookie;
  let version = 0;
  let lastMeId;
  const firstText = '光合作用为什么能把光能转成化学能？';
  const secondText = '那我先按 20 分钟做一次最小的验证';

  const api = (path, options) => request(baseUrl, path, options);

  try {
    await t.test('未加入时不能发言或分析', async () => {
      const initial = await api('/api/v1/group');
      assert.equal(initial.status, 200);
      assert.equal(initial.body.joined, false);
      assert.equal(initial.body.version, 0);
      assert.deepEqual(initial.body.messages, []);
      assert.equal(initial.body.result, null);
      assert.match(initial.setCookie, /trace_guest=[A-Za-z0-9_-]{43}/);
      cookie = initial.setCookie.split(';')[0];

      const send = await groupPost(api, cookie, { action: 'send', version: 0, text: firstText });
      assert.equal(send.status, 409);
      assert.equal(send.body.error.code, 'NOT_JOINED');

      const summary = await groupPost(api, cookie, { action: 'summary', version: 0 });
      assert.equal(summary.status, 409);
      assert.equal(summary.body.error.code, 'NOT_JOINED');
    });

    await t.test('加入幂等且不重复递增版本', async () => {
      const joined = await groupPost(api, cookie, { action: 'join', version: 0 });
      assert.equal(joined.status, 200);
      assert.equal(joined.body.joined, true);
      assert.equal(joined.body.version, 1);
      assert.deepEqual(joined.body.messages, []);
      assert.equal(joined.body.result, null);
      version = joined.body.version;

      const again = await groupPost(api, cookie, { action: 'join', version });
      assert.equal(again.status, 200);
      assert.equal(again.body.joined, true);
      assert.equal(again.body.version, version);
    });
    await t.test('空白、非字符串与超长发言被拒绝', async () => {
      for (const text of ['', '   \n\t ', 'x'.repeat(2_001)]) {
        const rejected = await groupPost(api, cookie, { action: 'send', version, text });
        assert.equal(rejected.status, 400);
        assert.equal(rejected.body.error.code, 'VALIDATION_ERROR');
        assert.equal(rejected.body.error.details.field, 'text');
      }
      const nonString = await groupPost(api, cookie, { action: 'send', version, text: 42 });
      assert.equal(nonString.status, 400);
      assert.equal(nonString.body.error.code, 'VALIDATION_ERROR');
      const unknownAction = await groupPost(api, cookie, { action: 'broadcast', version });
      assert.equal(unknownAction.status, 400);
      const badVersion = await groupPost(api, cookie, { action: 'send', version: -1, text: firstText });
      assert.equal(badVersion.status, 400);

      const untouched = await api('/api/v1/group', { cookie });
      assert.equal(untouched.body.version, version);
      assert.deepEqual(untouched.body.messages, []);
    });

    await t.test('发言后出现本人、小夏、阿远三方身份', async () => {
      const sent = await groupPost(api, cookie, { action: 'send', version, text: firstText });
      assert.equal(sent.status, 200);
      assert.equal(sent.body.version, version + 1);
      assert.equal(sent.body.result, null);
      assert.equal(sent.body.messages.length, 3);
      assert.deepEqual(sent.body.messages.map((item) => item.speaker), ['me', 'xia', 'yuan']);
      assert.equal(sent.body.messages[0].text, firstText);
      for (const item of sent.body.messages) {
        assert.equal(typeof item.text, 'string');
        assert.ok(item.text.trim().length > 0);
        assert.ok(item.text.length <= 2_000);
        assert.equal(Number.isNaN(Date.parse(item.createdAt)), false);
      }
      assert.equal(new Set(sent.body.messages.map((item) => item.id)).size, 3);
      lastMeId = sent.body.messages[0].id;
      version = sent.body.version;
    });

    await t.test('总结字段完整，分工三人且同轮 id 稳定', async () => {
      const summary = await groupPost(api, cookie, { action: 'summary', version });
      assert.equal(summary.status, 200);
      assert.equal(summary.body.version, version + 1);
      assert.equal(summary.body.result.mode, 'summary');
      assert.equal(summary.body.result.source, 'local');
      assert.equal(typeof summary.body.result.summary, 'string');
      assert.ok(summary.body.result.summary.length > 0);
      assert.deepEqual(summary.body.result.assignments, []);
      version = summary.body.version;

      const division = await groupPost(api, cookie, { action: 'division', version });
      assert.equal(division.status, 200);
      assert.equal(division.body.version, version + 1);
      const result = division.body.result;
      assert.equal(result.mode, 'division');
      assert.equal(result.source, 'local');
      assert.ok(result.summary.length > 0);
      assert.equal(result.assignments.length, 3);
      assert.deepEqual(result.assignments.map((item) => item.assignee), ['me', 'xia', 'yuan']);
      for (const item of result.assignments) {
        assert.equal(item.id, `grp-${lastMeId}-${item.assignee}`);
        for (const field of ['title', 'reason', 'deliverable']) {
          assert.equal(typeof item[field], 'string');
          assert.ok(item[field].trim().length > 0);
        }
        assert.ok(Number.isInteger(item.duration) && item.duration >= 1 && item.duration <= 180);
        assert.ok(Date.parse(item.dueAt) > Date.now());
      }
      version = division.body.version;

      // 同一轮重复分析：身份字段不变，分工 id 必须完全一致。
      const repeat = await groupPost(api, cookie, { action: 'division', version });
      assert.equal(repeat.status, 200);
      assert.deepEqual(
        repeat.body.result.assignments.map((item) => item.id),
        result.assignments.map((item) => item.id),
      );
      version = repeat.body.version;
    });
    await t.test('新发言使旧结果失效，消息只保留最近 60 条', async () => {
      const sent = await groupPost(api, cookie, { action: 'send', version, text: secondText });
      assert.equal(sent.status, 200);
      assert.equal(sent.body.result, null);
      assert.equal(sent.body.messages.length, 6);
      assert.equal(sent.body.messages[3].text, secondText);
      version = sent.body.version;

      for (let index = 1; index <= 19; index += 1) {
        const extra = await groupPost(api, cookie, {
          action: 'send',
          version,
          text: `第 ${index} 次补充：先复现再记录结果`,
        });
        assert.equal(extra.status, 200);
        assert.equal(extra.body.result, null);
        version = extra.body.version;
      }

      const latest = await api('/api/v1/group', { cookie });
      assert.equal(latest.body.messages.length, 60);
      assert.equal(latest.body.messages[0].speaker, 'me');
      assert.equal(latest.body.messages[0].text, secondText);
      assert.equal(latest.body.messages.some((item) => item.text === firstText), false);
      assert.equal(new Set(latest.body.messages.map((item) => item.id)).size, 60);
    });

    await t.test('过时版本被拒绝且不覆盖当前讨论', async () => {
      const stale = await groupPost(api, cookie, { action: 'summary', version: 1 });
      assert.equal(stale.status, 409);
      assert.equal(stale.body.error.code, 'VERSION_CONFLICT');
      assert.equal(stale.body.error.details.actualVersion, version);

      const state = await api('/api/v1/group', { cookie });
      assert.equal(state.body.version, version);
      assert.equal(state.body.messages.length, 60);
      assert.equal(state.body.result, null);
    });

    await t.test('不同访客的学习小组互相隔离', async () => {
      const other = await api('/api/v1/group');
      const otherCookie = other.setCookie.split(';')[0];
      assert.notEqual(otherCookie, cookie);
      assert.equal(other.body.joined, false);
      assert.equal(other.body.version, 0);
      assert.deepEqual(other.body.messages, []);

      const otherJoin = await groupPost(api, otherCookie, { action: 'join', version: 0 });
      assert.equal(otherJoin.status, 200);
      assert.equal(otherJoin.body.joined, true);
      assert.deepEqual(otherJoin.body.messages, []);

      const mine = await api('/api/v1/group', { cookie });
      assert.equal(mine.body.joined, true);
      assert.equal(mine.body.version, version);
      assert.equal(mine.body.messages.length, 60);
    });

    await t.test('关闭并重开后同一访客仍可读取讨论与分析', async () => {
      const division = await groupPost(api, cookie, { action: 'division', version });
      assert.equal(division.status, 200);
      assert.equal(division.body.result.assignments.length, 3);
      version = division.body.version;

      await application.close();
      application = createApplication(testConfig(dataDir));
      baseUrl = await listen(application);

      const persisted = await api('/api/v1/group', { cookie });
      assert.equal(persisted.status, 200);
      assert.equal(persisted.body.joined, true);
      assert.equal(persisted.body.version, version);
      assert.equal(persisted.body.messages.length, 60);
      assert.deepEqual(persisted.body.result, division.body.result);
    });
  } finally {
    await application.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

test('模型慢返回时旧结果不覆盖新讨论', async () => {
  const dataDir = temporaryDir();
  let application;
  let release;
  let pending;

  try {
    let started;
    let calls = 0;
    const startedPromise = new Promise((resolveStarted) => { started = resolveStarted; });
    const gate = new Promise((resolveGate) => { release = resolveGate; });
    // 只做模拟传输：不发起真实网络请求，返回 DeepSeek 响应结构。
    const fetchImpl = async () => {
      calls += 1;
      started();
      await gate;
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: (async function* body() {
          yield Buffer.from(JSON.stringify({
            choices: [{
              message: {
                content: JSON.stringify({ summary: '模型总结：先讲概念再验证', assignments: [] }),
              },
            }],
          }));
        })(),
      };
    };

    application = createApplication(testConfig(dataDir, 'test-key'), { fetchImpl });
    const baseUrl = await listen(application);
    const api = (path, options) => request(baseUrl, path, options);
    const initial = await api('/api/v1/group');
    const cookie = initial.setCookie.split(';')[0];
    const joined = await groupPost(api, cookie, { action: 'join', version: 0 });
    assert.equal(joined.status, 200);
    assert.equal(joined.body.version, 1);

    const sent = await groupPost(api, cookie, {
      action: 'send', version: joined.body.version, text: '光合作用发生在哪里？',
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.body.messages.length, 3);

    // 分析卡在模拟传输上，期间先有一条新发言落库。
    pending = groupPost(api, cookie, { action: 'summary', version: sent.body.version });
    pending.catch(() => {});
    await Promise.race([
      startedPromise,
      new Promise((_, rejectTimeout) => {
        setTimeout(() => rejectTimeout(new Error('模拟模型请求未发出')), 5_000).unref();
      }),
    ]);
    assert.equal(calls, 1);

    const newer = await groupPost(api, cookie, {
      action: 'send', version: sent.body.version, text: '先跑最小的一段验证',
    });
    assert.equal(newer.status, 200);
    assert.equal(newer.body.version, 3);
    assert.equal(newer.body.messages.length, 6);
    release();

    const late = await pending;
    assert.equal(late.status, 409);
    assert.equal(late.body.error.code, 'VERSION_CONFLICT');
    assert.equal(late.body.error.details.actualVersion, newer.body.version);

    const state = await api('/api/v1/group', { cookie });
    assert.equal(state.body.version, newer.body.version);
    assert.equal(state.body.messages.length, 6);
    assert.equal(state.body.result, null);
    assert.equal(state.body.messages[3].text, '先跑最小的一段验证');

    // 传输放行后重新分析才落库，并标记为模型来源。
    const fresh = await groupPost(api, cookie, { action: 'summary', version: state.body.version });
    assert.equal(fresh.status, 200);
    assert.equal(fresh.body.result.mode, 'summary');
    assert.equal(fresh.body.result.source, 'deepseek');
    assert.equal(fresh.body.result.summary, '模型总结：先讲概念再验证');
    assert.deepEqual(fresh.body.result.assignments, []);
    assert.equal(calls, 2);
  } finally {
    if (release) release();
    await application?.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
