import assert from 'node:assert/strict';
import test from 'node:test';
import { DeepSeekClient, FixedWindowRateLimiter } from '../src/deepseek.js';

const config = {
  apiKey: 'unit-test-secret',
  baseUrl: 'https://unit.test',
  model: 'deepseek-chat',
  timeoutMs: 1_000,
};
const source = {
  materialId: 'material-1',
  title: '测试资料',
  quote: '光合作用发生在叶绿体中。',
  start: 0,
  end: 12,
};

test('DeepSeek 适配器通过注入的模拟传输工作，不访问网络', async () => {
  let captured;
  const client = new DeepSeekClient(config, async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ choices: [{ message: { content: '答案依据[1]。' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  const answer = await client.answer('光合作用在哪里？', [source]);
  assert.equal(answer, '答案依据[1]。');
  assert.equal(captured.url, 'https://unit.test/chat/completions');
  assert.equal(captured.options.headers.Authorization, 'Bearer unit-test-secret');
  assert.equal(JSON.parse(captured.options.body).model, 'deepseek-chat');
});

test('DeepSeek 练习只接受结构有效且引用存在的题目', async () => {
  const client = new DeepSeekClient(config, async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ questions: [{ prompt: '光合作用发生在哪里？', answer: '叶绿体', sourceIndex: 1 }] }) } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const questions = await client.quiz([source], 1);
  assert.equal(questions[0].answer, '叶绿体');
  assert.equal(questions[0].source, source);
});

test('DeepSeek 固定窗口限流返回 Retry-After', () => {
  const limiter = new FixedWindowRateLimiter(1);
  limiter.consume('guest');
  assert.throws(() => limiter.consume('guest'), (error) => {
    assert.equal(error.status, 429);
    assert.equal(error.code, 'DEEPSEEK_RATE_LIMITED');
    assert.ok(Number(error.headers['Retry-After']) >= 1);
    return true;
  });
});
