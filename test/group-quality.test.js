import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze, simulate } from '../src/group-engine.js';

function round(text) {
  const { xia, yuan } = simulate(text);
  return [{ speaker: 'me', text }, { speaker: 'xia', text: xia }, { speaker: 'yuan', text: yuan }];
}

function clock(t) {
  const now = Date.parse('2026-12-25T09:00:00+08:00');
  t.mock.method(Date, 'now', () => now);
  return now;
}

function checkBudget(assignments, cap, dueAt) {
  assert.deepEqual(assignments.map(a => a.assignee), ['me', 'xia', 'yuan']);
  for (const item of assignments) {
    assert.ok(Number.isInteger(item.duration) && item.duration >= 1 && item.duration <= cap);
    assert.equal(Date.parse(item.dueAt), dueAt);
  }
}

test('生物实验采用本人复习主题，分工符合 15 分钟预算', async t => {
  const now = clock(t);
  const messages = round('今天只有15分钟，我想复习细胞膜，用实验说明物质运输。');
  assert.match(messages[1].text, /细胞膜/);
  assert.match(messages[2].text, /对照|变量|实验组/);
  assert.doesNotMatch(messages[2].text, /代码|报错/);
  const result = await analyze({ mode: 'division', messages });
  assert.equal(result.source, 'local');
  assert.match(result.summary, /「细胞膜」/);
  assert.match(result.summary, /物质运输/);
  assert.match(result.assignments[0].title, /细胞膜/);
  assert.match(result.assignments[0].deliverable, /表|图|预测/);
  checkBudget(result.assignments, 15, now + 15 * 60_000);
});

test('数学与极短时间不按代码处理，每人的时长均不超过上限', async t => {
  const now = clock(t);
  for (const [time, minutes] of [['2分钟', 2], ['一分钟', 1], ['两分钟', 2], ['半小时', 30], ['1.5小时', 90]]) {
    const messages = round('我只有' + time + '复习二次函数');
    const result = await analyze({ mode: 'division', messages });
    assert.match(result.assignments[0].title, /二次函数/);
    assert.doesNotMatch(JSON.stringify(result), /代码|报错|命令/);
    checkBudget(result.assignments, minutes, now + minutes * 60_000);
  }
});

test('专名和追问沿用本人主题，不以模拟成员的回复推断时间与主题', async () => {
  const messages = round('我想学习费曼学习法');
  assert.match(messages[1].text, /费曼学习法/);
  messages.push({ speaker: 'yuan', text: '我只有两分钟调试代码。' }, ...round('好的，继续'));
  const { summary, assignments } = await analyze({ mode: 'division', messages });
  assert.match(summary, /「费曼学习法」/);
  assert.match(assignments[0].title, /费曼学习法/);
  assert.doesNotMatch(summary, /代码|分钟/);
  const followup = await analyze({ mode: 'summary', messages: [...messages, ...round('光合作用为什么能把光能转成化学能？')] });
  assert.match(followup.summary, /「光合作用」/);
  assert.deepEqual(followup.assignments, []);
});

test('代码报错保留错误名，普通算法练习不会被要求提交堆栈', async t => {
  const now = clock(t);
  const messages = round('我只有10分钟，我想调试 Python 代码，运行时出现 IndexError 报错。');
  const result = await analyze({ mode: 'division', messages });
  assert.match(result.assignments[0].title, /IndexError/);
  assert.match(messages[2].text, /报错|复现/);
  checkBudget(result.assignments, 10, now + 10 * 60_000);
  assert.doesNotMatch(simulate('我想练习用代码实现二分查找').yuan, /报错|堆栈/);
});

test('明确的提交时间按北京时间解析，计划时长同时受个人预算和剩余时间约束', async t => {
  const now = clock(t);
  const cases = [
    ['我只有5分钟，复习细胞膜，今晚20:30前交', 5, '2026-12-25T20:30:00+08:00'],
    ['复习二次函数，明天下午三点半截止', 180, '2026-12-26T15:30:00+08:00'],
    ['我想学习费曼学习法，今天09:03前交', 3, now + 3 * 60_000],
    ['复习光合作用，十五分钟内交', 15, now + 15 * 60_000],
    ['学习函数的定义域，只能花10分钟', 10, now + 10 * 60_000],
    ['我想学二次函数，最多 5 min', 5, now + 5 * 60_000],
  ];
  for (const [text, cap, due] of cases) {
    const { assignments } = await analyze({ mode: 'division', messages: round(text) });
    checkBudget(assignments, cap, new Date(due).getTime());
  }
});

test('使用桩客户端验证模型来源、超时回退与限流边界，不访问外网', async t => {
  const now = clock(t);
  const messages = round('我只有两分钟复习二次函数');
  const due = now + 2 * 60_000;
  const local = await analyze({ mode: 'division', messages });
  const output = { summary: '测试返回', assignments: structuredClone(local.assignments) };
  let calls = 0;
  const assistant = { client: { async complete() { calls++; return JSON.stringify(output); } } };
  const request = () => analyze({ mode: 'division', messages, assistant });
  assert.equal((await request()).source, 'deepseek');
  output.assignments[0].duration = 5;
  assert.deepEqual(await request(), local);
  output.assignments[0].duration = 2;
  output.assignments[0].dueAt = new Date(due + 60_000).toISOString();
  assert.deepEqual(await request(), local);
  assistant.userLimiter = { consume() { throw new Error('LIMIT_TEST'); } };
  await assert.rejects(request(), /LIMIT_TEST/);
  assert.equal(calls, 3);
});

test('分数、分钟数例题及先前已经花费的时长，不能当作剩余学习预算', async t => {
  const now = clock(t);
  for (const text of ['这道题占15分，我想复习二次函数', '这次考了90分，想复习错题', '复习路程题，汽车行驶15分钟走了多少公里？', '我已经花了15分钟看书，接下来复习费曼学习法']) {
    const { assignments } = await analyze({ mode: 'division', messages: round(text) });
    assert.ok(Date.parse(assignments[0].dueAt) >= now + 4 * 3_600_000, text);
  }
});
