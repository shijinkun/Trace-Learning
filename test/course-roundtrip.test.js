import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeState } from '../public/learning-encode.js';
import { decodeState } from '../public/learning-decode.js';
import { createDefaultState, LearningService, normalizeState } from '../src/learning.js';

function workspace() {
  return decodeState(createDefaultState());
}

test('每周课程经过保存和恢复，保留开始星期、时间与跨午夜时长', () => {
  const ui = workspace();
  const cases = [
    ['08:10', 50, '09:00', 0],
    ['23:49', 10, '23:59', 0],
    ['23:50', 10, '00:00', 1],
    ['22:30', 120, '00:30', 1],
    ['23:59', 300, '04:59', 1],
  ];
  ui.courses = cases.map(([startTime, duration], i) => ({
    id: 'course-' + i, name: '自习', teacher: '', weekday: 0, startTime, duration, color: 'sage',
  }));
  const saved = normalizeState(encodeState(ui));
  const restored = decodeState(saved);
  cases.forEach(([start, minutes, end, offset], i) => {
    const row = saved.schedule[i];
    assert.deepEqual([row.weekday, row.startTime, row.endTime, row.endDayOffset], [7, start, end, offset]);
    const course = restored.courses[i];
    assert.deepEqual([course.weekday, course.startTime, course.duration], [0, start, minutes]);
  });
});

test('旧版同日课程可直接读取、修改、重新保存，保留教室与周次', () => {
  const state = createDefaultState();
  state.schedule.push({
    id: 'old', course: '旧课程', weekday: 2, startTime: '08:00', endTime: '08:40',
    location: 'A205', weeks: [1, 3], createdAt: '2026-01-01T00:00:00.000Z',
  });
  assert.equal(decodeState(state).courses[0].duration, 40);
  const service = new LearningService({
    updateUser: (_id, _revision, change) => ({ state: change(state), revision: 1 }),
  });
  const { item } = service.update('guest', 'schedule', 'old', { teacher: '老师' });
  assert.equal(item.endDayOffset, 0);
  const [course] = normalizeState(encodeState(decodeState(state), state)).schedule;
  assert.equal(course.location, 'A205');
  assert.deepEqual(course.weeks, [1, 3]);
  assert.equal(course.endTime, '08:40');
});

test('同日逆序、零时长、非法跨日标记与至少一整天的课程均拒绝', () => {
  for (const invalid of [
    { endTime: '08:00' }, { endTime: '07:30' },
    { endTime: '07:30', endDayOffset: 2 }, { endTime: '07:30', endDayOffset: true },
    { endTime: '08:00', endDayOffset: 1 }, { endTime: '08:30', endDayOffset: 1 },
  ]) {
    const state = createDefaultState();
    state.schedule.push({ course: '自习', weekday: 1, startTime: '08:00', ...invalid });
    assert.throws(() => normalizeState(state), /endTime|endDayOffset/);
  }
});

test('分工截止时刻与复习日期分别保留，普通计划不会生成额外字段', () => {
  const ui = workspace();
  const dueAt = '2027-01-01T00:30:00.000+08:00';
  const plan = { id: 'grp-demo-me', question: '写出小结', dueDate: '2027-01-01', dueAt };
  ui.plans.push(plan, { id: 'plain', question: '自查', dueDate: '2027-01-02' });
  const saved = normalizeState(encodeState(ui));
  const [group, plain] = decodeState(saved).plans;
  assert.equal(group.dueAt, dueAt);
  assert.equal(group.dueDate, plan.dueDate);
  assert.ok(!Object.hasOwn(plain, 'dueAt'));
  assert.ok(!Object.hasOwn(JSON.parse(saved.tasks[1].detail), 'dueAt'));
});

test('分工和账号的附加信息损坏或缺失时，仍能恢复其余状态', () => {
  for (const value of [null, [], 7, 'text', {}, { dueAt: 10 }, { dueAt: 'invalid' }]) {
    const state = createDefaultState();
    const text = JSON.stringify(value);
    state.progress.push({ id: 'trace-profile', note: text });
    state.tasks.push({ id: 'grp-demo-me', title: '复习', dueDate: '2027-01-02', tags: ['review-plan'], detail: text });
    const restored = decodeState(state);
    assert.equal(restored.profile.companionId, 'sample');
    assert.equal(restored.plans[0].question, '复习');
    assert.ok(!Object.hasOwn(restored.plans[0], 'dueAt'));
  }
});
