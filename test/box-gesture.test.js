import test from 'node:test';
import assert from 'node:assert/strict';
import { createTearGesture, singleFlight } from '../public/box-gesture.js';

test('按胶条完整宽度计算向右位移，达到 67% 可提前确认且只确认一次', () => {
  const tear = createTearGesture();
  assert.equal(tear.start(0, 40, 200), true);
  assert.equal(tear.move(0, 40), 0);
  assert.equal(tear.move(0, 140), 0.5);
  assert.equal(tear.move(0, 174), 0.67);
  assert.equal(tear.end(0, 174), 'open');
  assert.equal(tear.end(0, 174), null);
  assert.equal(tear.move(0, 220), null);
  assert.equal(tear.cancel(0), false);
  assert.equal(tear.start(0, 40, 200), true);
  assert.equal(tear.end(0, 173.99), 'reset');
});

test('区分轻点、短拖、反向与回撤，松手时不沿用超过阈值的历史值', () => {
  const tear = createTearGesture();
  for (const dx of [0, 4.99, -4.99]) {
    tear.start(1, 0, 100);
    assert.equal(tear.end(1, dx), 'tap');
  }
  for (const dx of [5, -5, -150, 66.9]) {
    tear.start(1, 0, 100);
    assert.equal(tear.end(1, dx), 'reset');
  }
  tear.start(1, 0, 100);
  assert.equal(tear.move(1, -100), 0);
  assert.equal(tear.end(1, 1), 'reset');
  tear.start(1, 0, 100);
  assert.equal(tear.move(1, 150), 1);
  assert.equal(tear.move(1, 25), 0.25);
  assert.equal(tear.end(1, 0), 'reset');
});

test('第二个指针不能接管、取消或结束已有手势，取消后可重启', () => {
  const tear = createTearGesture({ threshold: 0.5 });
  assert.equal(tear.start(1, 0, 100), true);
  assert.equal(tear.start(1, 50, 10), false);
  assert.equal(tear.start(2, 0, 30), false);
  assert.equal(tear.move(2, 200), null);
  assert.equal(tear.end(2, 200), null);
  assert.equal(tear.cancel(2), false);
  assert.equal(tear.end(1, 50), 'open');
  assert.equal(tear.start(2, 0, 30), true);
  assert.equal(tear.cancel(2), true);
  assert.equal(tear.end(2, 30), null);
  assert.equal(tear.start(1, 4, 30), true);
  assert.equal(tear.end(1, 4), 'tap');
});

test('无效坐标、指针和尺寸不产生错误开盒动作', () => {
  const tear = createTearGesture();
  for (const width of [0, -1, Infinity, NaN]) assert.equal(tear.start(1, 0, width), false);
  assert.equal(tear.start(null, 0, 100), false);
  assert.equal(tear.start(1, NaN, 100), false);
  assert.equal(tear.start(1, 0, 100), true);
  assert.equal(tear.move(1, Infinity), null);
  assert.equal(tear.end(1, NaN), null);
  assert.equal(tear.cancel(1), true);
  assert.throws(() => createTearGesture({ threshold: 0 }), RangeError);
});

test('多入口以及任务内同步重入均复用首个 Promise，保留参数和接收者', async () => {
  let attempts = 0, nested, finish;
  const box = { draw: singleFlight(function (item) {
    attempts++;
    nested = this.draw('不重复抽取');
    return new Promise(resolve => { finish = () => resolve(item); });
  }) };
  const first = box.draw('第一件');
  assert.equal(first, nested);
  assert.equal(first, box.draw('第二次点击'));
  assert.equal(attempts, 1);
  finish();
  assert.equal(await first, '第一件');
  const next = box.draw('第二件');
  assert.notEqual(first, next);
  finish();
  assert.equal(await next, '第二件');
  assert.equal(attempts, 2);
});

test('同步抛错和异步拒绝都能释放占位，允许下一次重试', async () => {
  let count = 0;
  const draw = singleFlight(() => {
    count++;
    if (count === 1) throw new Error('同步失败');
    if (count === 2) return Promise.reject(new Error('异步失败'));
    return '成功';
  });
  const first = draw();
  assert.equal(first, draw());
  await assert.rejects(first, /同步失败/);
  const second = draw();
  assert.equal(second, draw());
  await assert.rejects(second, /异步失败/);
  assert.equal(await draw(), '成功');
  assert.equal(count, 3);
});
