import test from 'node:test';
import assert from 'node:assert/strict';
import * as schedule from '../public/schedule-time.js';

function course(name, weekday, startTime, duration, weeks = [1]) {
  return { name, weekday, startTime, duration, weeks, teacher: '陈老师', location: 'A201' };
}

function pair(a, b, expected) {
  assert.equal(schedule.classify(a, [b]), expected);
  assert.equal(schedule.classify(b, [a]), expected);
}

test('周日跨午夜只与次周周一重叠，恰好下课不冲突', () => {
  const sunday = course('晚课', 0, '23:50', 30);
  pair(sunday, course('本周一', 1, '00:05', 20), 'ready');
  pair(sunday, course('下周一', 1, '00:05', 20, [2]), 'conflict');
  pair(sunday, course('紧邻', 1, '00:20', 20, [2]), 'ready');
  pair(sunday, course('每周一', 1, '00:10', 20, []), 'conflict');
  const odd = { ...sunday, weeks: [1, 3, 5] };
  pair(odd, course('偶数周', 1, '00:10', 20, [2, 4, 6]), 'conflict');
  pair(odd, course('奇数周', 1, '00:10', 20, [1, 3, 5]), 'ready');
});

test('周六至周日和一般跨午夜仍按同一个教学周判断', () => {
  for (const day of [1, 4, 6]) {
    const night = course('晚课', day, '23:30', 60);
    pair(night, course('同周', (day + 1) % 7, '00:15', 30), 'conflict');
    pair(night, course('另一周', (day + 1) % 7, '00:15', 30, [2]), 'ready');
  }
});

test('同一课程周次按集合判重，不改动输入顺序，保留部分交叠和不同课程', () => {
  const a = course('写作', 2, '09:00', 45, [1, 3]);
  const b = { ...a, weeks: [3, 1, 1], location: 'Ａ 201' };
  pair(a, b, 'duplicate');
  assert.deepEqual(b.weeks, [3, 1, 1]);
  pair(a, { ...a, weeks: [3, 5] }, 'conflict');
  pair(a, { ...a, teacher: '另一位老师' }, 'conflict');
  pair(a, { ...a, weeks: [2] }, 'ready');
  pair({ ...a, weeks: undefined }, { ...a, weeks: [] }, 'duplicate');
});

test('未选冲突项不占用时段，同文件内重复及已保存的课程始终跳过', () => {
  const existing = course('已保存', 1, '08:00', 60);
  const b = course('B', 1, '08:30', 60);
  const c = course('C', 1, '09:00', 20);
  const result = schedule.classifyImport([b, c, { ...b }, { ...existing }], [existing]);
  assert.deepEqual(result, [
    { status: 'conflict', checked: false },
    { status: 'ready', checked: true },
    { status: 'duplicate', checked: false },
    { status: 'duplicate', checked: false },
  ]);
});

test('手动勾选和取消后重新判定冲突，允许确认重叠项，恢复默认选择仍依文件顺序', () => {
  const a = course('A', 1, '08:00', 60);
  const b = course('B', 1, '08:30', 60);
  const pick = checked => schedule.classifyImport([a, b, { ...a }], [], checked);
  const initial = pick();
  assert.deepEqual(initial.map(x => x.checked), [true, false, false]);
  assert.deepEqual(pick([false, false, false]).map(x => x.status), ['ready', 'ready', 'duplicate']);
  assert.deepEqual(pick([false, true, true]), [
    { status: 'conflict', checked: false },
    { status: 'ready', checked: true },
    { status: 'duplicate', checked: false },
  ]);
  assert.deepEqual(pick([true, true, false]).map(x => x.status), ['conflict', 'conflict', 'duplicate']);
  assert.deepEqual(pick(), initial);
});
