import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { createSocial } from '../src/social.js';
import { reviewSocial } from '../src/social-review.js';

function setup() {
  // 固定时钟，确保入群边界按消息顺序隔离。
  const social = createSocial({ now: () => 1_800_000_000_000 });
  function person(name) {
    const token = randomBytes(32).toString('hex');
    const call = (action, fields) => social({ action, token, ...fields }, 'test');
    const { me } = call('sync', { name });
    return {
      ...me, call,
      create: () => call('create', { title: '复习', peerIds: [] }).active.id,
      invite: roomId => call('groupInvite', { roomId }).groupInvite.code,
      join: code => call('join', { code }),
      send(roomId, text, allowSummary) {
        const fields = { roomId, text, nonce: randomUUID() };
        if (allowSummary !== undefined) fields.allowSummary = allowSummary;
        return call('send', fields).active.messages.at(-1);
      },
      access: (roomId, allowSummary) => call('summaryAccess', { roomId, allowSummary }),
      context: roomId => call('summaryContext', { roomId }).messages,
      review: (roomId, assistant, extra = {}) => reviewSocial(social,
        { action: 'review', roomId, token, confirmed: true, ...extra }, 'test', assistant),
    };
  }
  const a = person('甲'), b = person('乙'), c = person('丙');
  const id = a.create();
  b.join(a.invite(id));
  return { a, b, c, id };
}

const modelAnswer = {
  summary: '两人都同意先列出已知条件，再用例子验证结论。',
  open: '如何选择能覆盖边界的例子？',
  advice: ['先列出已知条件。', '各自选择一个例子并交换检查。'],
};

function mockAssistant(complete) {
  return {
    client: { provider: 'deepseek', complete },
    userLimiter: { consume() {} },
    globalLimiter: { consume() {} },
  };
}

const invalid = { name: 'HttpError', status: 400, code: 'VALIDATION_ERROR' };
const outside = { name: 'HttpError', status: 404, code: 'ROOM_NOT_FOUND' };
const insufficient = { name: 'HttpError', status: 400, code: 'SOCIAL_REVIEW_INSUFFICIENT' };
function assertReport(report, mode, count) {
  assert.equal(report.mode, mode);
  assert.equal(report.count, count);
  for (const text of [report.summary, report.open]) assert.ok(typeof text === 'string' && text.trim());
  assert.ok(Array.isArray(report.advice) && report.advice.length);
  assert.ok(report.advice.every(text => typeof text === 'string' && text.trim()));
}

test('总结默认关闭，批量授权与撤回仅影响本房间本人已发送的消息', () => {
  const { a, b, id } = setup();
  const other = a.create();
  a.send(other, '另一间的授权', true);
  const msg = a.send(id, '默认私有');
  assert.equal(msg.allowSummary, false);
  b.send(id, '对方同意', true);
  const texts = () => b.context(id).map(m => m.text);
  assert.deepEqual(texts(), ['对方同意']);
  a.access(id, true);
  a.send(id, '后续仍需授权');
  assert.deepEqual(texts(), ['默认私有', '对方同意']);
  a.access(id, false);
  assert.deepEqual(texts(), ['对方同意']);
  assert.deepEqual(a.context(other).map(m => m.text), ['另一间的授权']);
  for (const value of ['true', 1, null]) {
    assert.throws(() => a.send(id, '格式错误', value), invalid);
    assert.throws(() => a.access(id, value), invalid);
  }
  assert.throws(() => a.call('summaryAccess', { roomId: id, allowSummary: true, senderId: b.id }), invalid);
  assert.deepEqual(texts(), ['对方同意']);
});

test('先筛选授权消息再取最近 24 条，返回值仅含必要字段且独立复制', () => {
  const { a, b, id } = setup();
  const expected = [];
  for (let n = 0; n < 26; n++) {
    const { id: messageId, senderId, text } = a.send(id, '授权' + n, true);
    expected.push({ id: messageId, senderId, text, allowSummary: true });
    b.send(id, '未授权' + n, false);
  }
  const context = b.context(id);
  assert.deepEqual(context, expected.slice(-24));
  context[0].text = '客户端改动';
  assert.deepEqual(a.context(id), expected.slice(-24));
});

test('入群前、离群期间和重新加入前的消息均不在可总结范围内', () => {
  const { a, b, c, id } = setup();
  a.send(id, '入群前', true);
  c.join(a.invite(id));
  assert.deepEqual(c.context(id), []);
  b.send(id, '初次加入后', true);
  assert.deepEqual(c.context(id).map(m => m.text), ['初次加入后']);
  c.call('leave', { roomId: id });
  a.send(id, '离开期间', true);
  c.join(a.invite(id));
  assert.deepEqual(c.context(id), []);
  b.send(id, '重新加入后', true);
  assert.deepEqual(c.context(id).map(m => m.text), ['重新加入后']);
  assert.equal(a.context(id).length, 4);
});

test('非成员、未确认和伪造输入均不可调用总结模型', async () => {
  const { a, b, c, id } = setup();
  a.send(id, '我先列条件', true);
  b.send(id, '我来举例', true);
  let calls = 0;
  const assistant = mockAssistant(async () => { calls++; return JSON.stringify(modelAnswer); });
  assert.throws(() => c.context(id), outside);
  assert.throws(() => c.access(id, true), outside);
  await assert.rejects(c.review(id, assistant), outside);
  for (const extra of [
    { confirmed: false }, { confirmed: 'true' }, { confirmed: undefined },
    { action: 'summaryContext' }, { messages: a.context(id) }, { senderId: b.id }, { token: '伪造' },
  ]) {
    await assert.rejects(a.review(id, assistant, extra), invalid);
  }
  assert.equal(calls, 0);
});

test('两条同一人的授权消息不构成两人同意，撤回后再次总结也必须拒绝', async () => {
  const { a, b, id } = setup();
  a.send(id, '我来整理已知条件', true);
  a.send(id, '再讨论边界条件', true);
  b.send(id, '我来举例');
  const local = { client: null };
  await assert.rejects(a.review(id, local), insufficient);
  b.access(id, true);
  assertReport(await a.review(id, local), 'local', 3);
  b.access(id, false);
  await assert.rejects(a.review(id, local), insufficient);
});

test('模型只收到已授权且发起人可见的发言，排除其他会话与撤回内容', async () => {
  const { a, b, c, id } = setup();
  a.send(id, '禁止输入历史内容', true);
  c.join(a.invite(id));
  b.send(id, '禁止输入撤回内容', true);
  b.access(id, false);
  c.send(id, '禁止输入默认私有内容');
  a.send(a.create(), '禁止输入跨房间内容', true);
  c.send(id, '先列已知条件，联系我 test@example.org', true);
  b.send(id, '再举例检查边界', true);
  const prompts = [];
  const assistant = mockAssistant(async messages => {
    prompts.push(JSON.stringify(messages));
    return JSON.stringify(modelAnswer);
  });
  const report = await c.review(id, assistant);
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /先列已知条件/);
  assert.match(prompts[0], /再举例检查边界/);
  assert.doesNotMatch(prompts[0], /禁止输入|test@example\.org/);
  for (const key of [a.id, b.id, c.id, id]) assert.ok(!prompts[0].includes(key));
  assertReport(report, 'deepseek', 2);
  assert.equal(report.summary.normalize('NFKC'), modelAnswer.summary.normalize('NFKC'));
});

test('未配置模型时使用本地总结，不拼入未授权消息', async () => {
  const { a, b, id } = setup();
  a.send(id, '我们先列条件，再查证每个公式。', true);
  a.send(id, '不要纳入报告的片段');
  b.send(id, '我来举例测试，是否还需反例？', true);
  const report = await a.review(id, { client: null });
  assertReport(report, 'local', 2);
  assert.doesNotMatch(JSON.stringify(report), /不要纳入报告的片段/);
});

test('模型异常或格式不合格时只请求一次并回退，触发配额时停止调用', async () => {
  const { a, b, id } = setup();
  a.send(id, '先列条件。', true);
  b.send(id, '再用例子核对。', true);
  let calls = 0;
  const assistant = mockAssistant(async () => {
    if (++calls === 1) throw new Error('模型不可用');
    return JSON.stringify({ ...modelAnswer, advice: [] });
  });
  assertReport(await a.review(id, assistant), 'local', 2);
  assert.equal(calls, 1);
  assertReport(await a.review(id, assistant), 'local', 2);
  assert.equal(calls, 2);
  assistant.globalLimiter.consume = () => { throw new Error('LIMIT_TEST'); };
  await assert.rejects(a.review(id, assistant), /LIMIT_TEST/);
  assert.equal(calls, 2);
});
