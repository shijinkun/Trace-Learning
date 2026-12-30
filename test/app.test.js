import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createApplication } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const dataDir = resolve(projectRoot, 'data', `.test-${randomUUID()}`);

function config() {
  return loadConfig({
    dataDir,
    port: 5181,
    deepseekApiKey: '',
    deepseekBaseUrl: 'https://api.deepseek.com',
    deepseekModel: 'deepseek-chat',
    deepseekTimeoutMs: 20_000,
    deepseekRateLimit: 10,
  });
}

async function listen(application) {
  await new Promise((resolveListen, rejectListen) => {
    application.server.once('error', rejectListen);
    application.server.listen(0, '127.0.0.1', resolveListen);
  });
  return `http://127.0.0.1:${application.server.address().port}`;
}

test('芽迹 Trace 后端集成流程（全程无网络）', async (t) => {
  let application = createApplication(config());
  let baseUrl = await listen(application);
  let cookie;
  let secondCookie;
  let material;
  let task;

  async function api(path, options = {}) {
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
      headers: response.headers,
    };
  }

  try {
    await t.test('健康检查不创建访客，未配置密钥时明确为本地模式', async () => {
      const result = await api('/api/v1/health');
      assert.equal(result.status, 200);
      assert.equal(result.body.status, 'ok');
      assert.equal(result.body.ai.mode, 'local');
      assert.equal(result.setCookie, null);
    });

    await t.test('随机 HttpOnly Cookie 创建独立状态', async () => {
      const first = await api('/api/v1/state');
      assert.equal(first.status, 200);
      assert.equal(first.body.revision, 0);
      assert.deepEqual(first.body.state.tasks, []);
      assert.match(first.setCookie, /trace_guest=[A-Za-z0-9_-]{43}/);
      assert.match(first.setCookie, /HttpOnly/i);
      assert.match(first.setCookie, /SameSite=Strict/i);
      cookie = first.setCookie.split(';')[0];

      const second = await api('/api/v1/state');
      secondCookie = second.setCookie.split(';')[0];
      assert.notEqual(secondCookie, cookie);
      assert.deepEqual(second.body.state.materials, []);
    });

    await t.test('资料与任务增改查，其他访客不可见', async () => {
      const createdMaterial = await api('/api/v1/materials', {
        method: 'POST', cookie,
        body: {
          title: '细胞生物学笔记',
          content: '光合作用发生在叶绿体中，能把光能转化为化学能。线粒体是细胞进行有氧呼吸的主要场所。主动运输需要载体蛋白并消耗能量。',
          tags: ['生物', '期末'],
        },
      });
      assert.equal(createdMaterial.status, 201);
      material = createdMaterial.body.item;
      assert.ok(material.id);
      assert.equal(createdMaterial.body.revision, 1);

      const createdTask = await api('/api/v1/tasks', {
        method: 'POST', cookie,
        body: { title: '复习细胞结构', estimatedMinutes: 25, materialId: material.id },
      });
      assert.equal(createdTask.status, 201);
      task = createdTask.body.item;
      assert.equal(task.status, 'todo');

      const patched = await api(`/api/v1/tasks/${task.id}`, {
        method: 'PATCH', cookie, body: { status: 'done' },
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.item.status, 'done');
      assert.equal(patched.body.item.title, '复习细胞结构');

      const list = await api('/api/v1/tasks', { cookie });
      assert.equal(list.body.items.length, 1);
      const isolated = await api(`/api/v1/tasks/${task.id}`, { cookie: secondCookie });
      assert.equal(isolated.status, 404);
      const isolatedList = await api('/api/v1/materials', { cookie: secondCookie });
      assert.deepEqual(isolatedList.body.items, []);
    });

    await t.test('整份状态读写及修订冲突保护', async () => {
      const current = await api('/api/v1/state', { cookie });
      current.body.state.outfits.push({ name: '新芽花盆', category: 'pot', equipped: true });
      const replaced = await api('/api/v1/state', {
        method: 'PUT', cookie,
        body: { state: current.body.state, expectedRevision: current.body.revision },
      });
      assert.equal(replaced.status, 200);
      assert.equal(replaced.body.state.outfits.length, 1);
      assert.equal(replaced.body.revision, current.body.revision + 1);

      const conflict = await api('/api/v1/state', {
        method: 'PUT', cookie,
        body: { state: current.body.state, expectedRevision: current.body.revision },
      });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.body.error.code, 'REVISION_CONFLICT');
    });

    await t.test('本地问答给出可由原资料切片核实的引用并保存历史', async () => {
      const result = await api('/api/v1/assistant/ask', {
        method: 'POST', cookie,
        body: { question: '光合作用在哪里发生？', materialIds: [material.id], mode: 'auto' },
      });
      assert.equal(result.status, 200);
      assert.equal(result.body.mode, 'local');
      assert.ok(result.body.sources.length > 0);
      for (const source of result.body.sources) {
        assert.equal(material.content.slice(source.start, source.end), source.quote);
        assert.match(result.body.answer, new RegExp(`\\[${result.body.sources.indexOf(source) + 1}\\]`));
      }
      const history = await api('/api/v1/conversations', { cookie });
      assert.equal(history.body.items.length, 2);
      assert.equal(history.body.items[0].role, 'user');
      assert.equal(history.body.items[1].mode, 'local');
    });

    await t.test('明确请求未配置的 DeepSeek 不会伪装成本地回答', async () => {
      const result = await api('/api/v1/assistant/ask', {
        method: 'POST', cookie, body: { question: '线粒体的作用', mode: 'deepseek' },
      });
      assert.equal(result.status, 503);
      assert.equal(result.body.error.code, 'DEEPSEEK_NOT_CONFIGURED');
    });

    await t.test('本地主动出题、答后反馈与复习任务草稿', async () => {
      const quiz = await api('/api/v1/review/quiz', {
        method: 'POST', cookie, body: { materialId: material.id, count: 2, mode: 'local' },
      });
      assert.equal(quiz.status, 200);
      assert.equal(quiz.body.mode, 'local');
      assert.ok(quiz.body.items.length > 0);
      for (const item of quiz.body.items) {
        assert.equal(Object.hasOwn(item, 'answer'), false);
        assert.equal(material.content.slice(item.source.start, item.source.end), item.source.quote);
      }
      const feedback = await api('/api/v1/review/feedback', {
        method: 'POST', cookie,
        body: {
          quizId: quiz.body.quizId,
          answers: quiz.body.items.map((item) => ({ questionId: item.id, answer: '不知道' })),
        },
      });
      assert.equal(feedback.status, 200);
      assert.equal(feedback.body.score.total, quiz.body.items.length);
      assert.ok(feedback.body.score.correct < feedback.body.score.total);
      assert.ok(feedback.body.results.every((result) => result.expectedAnswer));
      assert.ok(feedback.body.taskDraft);
      assert.equal(feedback.body.taskDraft.materialId, material.id);

      const draft = await api('/api/v1/tasks', { method: 'POST', cookie, body: feedback.body.taskDraft });
      assert.equal(draft.status, 201);
      assert.equal(draft.body.item.tags[0], '复习');

      const otherGuest = await api('/api/v1/review/feedback', {
        method: 'POST', cookie: secondCookie,
        body: {
          quizId: quiz.body.quizId,
          answers: quiz.body.items.map((item) => ({ questionId: item.id, answer: '不知道' })),
        },
      });
      assert.equal(otherGuest.status, 404);

      const correctFeedback = await api('/api/v1/review/feedback', {
        method: 'POST', cookie,
        body: {
          quizId: quiz.body.quizId,
          answers: feedback.body.results.map((result) => ({ questionId: result.questionId, answer: result.expectedAnswer })),
        },
      });
      assert.equal(correctFeedback.body.score.correct, quiz.body.items.length);
      assert.equal(correctFeedback.body.taskDraft, null);

      const malformed = await api('/api/v1/review/feedback', {
        method: 'POST', cookie,
        body: {
          quizId: quiz.body.quizId,
          answers: quiz.body.items.map((item, index) => index === 0 ? null : { questionId: item.id, answer: '' }),
        },
      });
      assert.equal(malformed.status, 400);
      assert.equal(malformed.body.error.code, 'VALIDATION_ERROR');
    });

    await t.test('输入校验、跨站拒绝与静态路径保护', async () => {
      const invalid = await api('/api/v1/tasks', { method: 'POST', cookie, body: { title: '' } });
      assert.equal(invalid.status, 400);
      assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');

      const crossSite = await api('/api/v1/tasks', {
        method: 'POST', cookie, body: { title: '不应创建' },
        headers: { Origin: 'https://invalid.example', 'Sec-Fetch-Site': 'cross-site' },
      });
      assert.equal(crossSite.status, 403);

      const traversal = await api('/%2e%2e%2fpackage.json');
      assert.ok([403, 404].includes(traversal.status));
      assert.equal(traversal.body.error.code.startsWith('INTERNAL'), false);

      const removed = await api(`/api/v1/tasks/${task.id}`, { method: 'DELETE', cookie });
      assert.equal(removed.status, 200);
      assert.equal(removed.body.id, task.id);
    });

    await t.test('关闭并重开后，同一 Cookie 的数据仍在', async () => {
      await application.close();
      application = createApplication(config());
      baseUrl = await listen(application);
      const persisted = await api('/api/v1/state', { cookie });
      assert.equal(persisted.status, 200);
      assert.equal(persisted.body.state.materials[0].id, material.id);
      assert.equal(persisted.body.state.outfits.length, 1);
      assert.ok(persisted.body.state.tasks.some((item) => item.tags.includes('复习')));
    });
  } finally {
    await application.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});
