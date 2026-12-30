import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApplication } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createDefaultState } from '../src/learning.js';
import * as bridge from '../public/bridge.js';

test('整份状态批量导入和写入上限', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'trace-capacity-'));
  const config = loadConfig({ dataDir, deepseekApiKey: '' });
  const app = createApplication(config);
  t.after(async () => {
    await app.close();
    await rm(dataDir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(0, '127.0.0.1', resolve);
  });

  // 保留真实 HTTP 和 SQLite，只补上浏览器自动处理的同源地址与访客 Cookie。
  const origin = 'http://127.0.0.1:' + app.server.address().port;
  const transport = globalThis.fetch;
  let cookie = '';
  let putRequests = 0;
  let lastPutBytes;
  t.mock.method(globalThis, 'fetch', async (path, init = {}) => {
    if (init.method === 'PUT') {
      putRequests++;
      lastPutBytes = Buffer.byteLength(init.body);
    }
    const response = await transport(origin + path, {
      ...init, headers: { ...init.headers, origin, cookie },
    });
    if (!cookie) cookie = response.headers.get('set-cookie')?.split(';')[0] || '';
    return response;
  });

  const state = createDefaultState();
  const content = '学'.repeat(33_329) + '第1章："';
  assert.ok(Buffer.byteLength(content) <= 100_000);
  const addBatch = () => {
    for (let i = 0; i < 20; i++) {
      state.materials.push({ title: '讲义 ' + state.materials.length, content });
    }
  };
  assert.equal(await bridge.loadState(), null);

  await t.test('连续两批各 20 份资料，超 1 MiB 仍能完整保存及读回', async () => {
    state.tasks.push({ title: '先前的任务' });
    for (let batch = 1; batch <= 2; batch++) {
      addBatch();
      const saved = await bridge.saveState(state);
      assert.ok(lastPutBytes > 1_048_576);
      assert.equal(saved.materials.length, batch * 20);
      const loaded = await bridge.loadState();
      assert.equal(loaded.tasks[0].title, '先前的任务');
      assert.equal(loaded.materials.length, batch * 20);
      loaded.materials.forEach((item) => assert.equal(item.content, content));
      Object.assign(state, loaded);
    }
  });

  await t.test('浏览器的 UTF-8 预算计入 JSON 转义、封装和修订号，超限时拒绝发起请求', async () => {
    const measured = bridge.measureStatePayload(state);
    assert.equal(config.stateBodyLimitBytes, 8 * 1024 * 1024);
    assert.equal(bridge.STATE_BODY_LIMIT_BYTES, config.stateBodyLimitBytes);
    assert.deepEqual(measured, {
      bytes: Buffer.byteLength(JSON.stringify({ state, expectedRevision: 2 })),
      limit: config.stateBodyLimitBytes, fits: true,
    });
    await bridge.saveState(state);
    assert.equal(lastPutBytes, measured.bytes);
    const before = putRequests;
    const tooLarge = { ...state, materials: Array(90).fill({ title: '讲义', content }) };
    assert.equal(bridge.measureStatePayload(tooLarge).fits, false);
    await assert.rejects(bridge.saveState(tooLarge), { status: 413, code: 'BODY_TOO_LARGE' });
    assert.equal(putRequests, before);
  });

  await t.test('绕过前置检查后，服务端仍执行 8 MiB 上限，其他接口维持 1 MiB', async () => {
    assert.equal(config.bodyLimitBytes, 1024 * 1024);
    for (const [path, method, limit] of [
      ['/state', 'PUT', 8 * 1024 * 1024],
      ['/materials', 'POST', 1024 * 1024],
      ['/assistant/ask', 'POST', 1024 * 1024],
    ]) {
      // 刚好达到上限的对象应进入字段校验，不因字节数被拒绝。
      const headers = { 'Content-Type': 'application/json' };
      const atLimit = await fetch('/api/v1' + path, {
        method, headers, body: '{"unexpected":true}'.padEnd(limit),
      });
      assert.equal(atLimit.status, 400);
      assert.equal((await atLimit.json()).error.code, 'UNKNOWN_FIELD');
      const response = await fetch('/api/v1' + path, {
        method, headers, body: '{}'.padEnd(limit + 1),
      });
      assert.equal(response.status, 413);
      assert.equal((await response.json()).error.code, 'BODY_TOO_LARGE');

      // 无 Content-Length 也需要按实际到达的字节数截断。
      async function* chunks() {
        const chunk = Buffer.alloc(64 * 1024, 32);
        for (let sent = 0; sent < limit; sent += chunk.length) yield chunk;
        yield Buffer.of(32);
      }
      const streamed = await transport(origin + '/api/v1' + path, {
        method, headers: { ...headers, cookie, origin }, body: chunks(), duplex: 'half',
      });
      assert.equal(streamed.status, 413);
      assert.equal((await streamed.json()).error.code, 'BODY_TOO_LARGE');
    }
    assert.equal((await bridge.loadState()).materials.length, 40);
  });

  await t.test('修订冲突后，队列中的旧快照不能覆盖其他标签页的新数据', async () => {
    const other = await fetch('/api/v1/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '其他标签页新增' }),
    });
    assert.equal(other.status, 201);
    const stale = [bridge.saveState(state), bridge.saveState(state)];
    await Promise.all(stale.map((write) =>
      assert.rejects(write, { status: 409, code: 'REVISION_CONFLICT' })));
    const latest = await bridge.loadState();
    assert.equal(latest.tasks.at(-1).title, '其他标签页新增');
    assert.equal(latest.materials.length, 40);
  });
});
