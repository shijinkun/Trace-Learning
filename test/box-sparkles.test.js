import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';

// 保留实际粒子库的绘制和取消逻辑，只模拟时钟、动态偏好和画布。
const frames = new Map();
let frameId = 0;
let clock = 0;
let reduced = false;
let createSparkles;
const environment = {
  window: globalThis,
  devicePixelRatio: 3,
  matchMedia: () => ({ matches: reduced }),
  requestAnimationFrame(callback) {
    frames.set(++frameId, callback);
    return frameId;
  },
  cancelAnimationFrame(id) { frames.delete(id); }
};
const originals = new Map();
before(async () => {
  for (const [key, value] of Object.entries(environment)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  // 离线库在导入时选定帧调度方式。
  ({ createSparkles } = await import('../public/box-sparkles.js'));
});
beforeEach(() => {
  frames.clear();
  reduced = false;
});
after(() => {
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete globalThis[key];
  }
});

function tick() {
  clock += 17;
  for (const [id, callback] of [...frames]) {
    if (frames.delete(id)) callback(clock);
  }
}

function makeCanvas(clientWidth = 430, clientHeight = 500) {
  const ctx = {
    fills: 0, clears: 0,
    fill() { this.fills++; },
    clearRect() { this.clears++; },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}
  };
  return {
    clientWidth, clientHeight, width: 0, height: 0, ctx, requests: 0,
    getContext() { this.requests++; return ctx; }
  };
}

test('用户选择减少动态时不申请画布或排帧，下次触发重新检查偏好', () => {
  const canvas = makeCanvas();
  const fx = createSparkles(canvas);
  reduced = true;
  fx.burst('典藏');
  assert.equal(canvas.requests, 0);
  assert.equal(frames.size, 0);
  reduced = false;
  fx.burst('常见');
  assert.equal(frames.size, 1);
  fx.destroy();
  assert.equal(frames.size, 0);
});

test('三档开盒按尺寸控制粒子量，分辨率最多两倍，播完后不再排帧', () => {
  for (const [width, counts] of [[430, [22, 30, 40]], [320, [14, 20, 26]]]) {
    for (const [index, rarity] of ['常见', '稀有', '典藏'].entries()) {
      const canvas = makeCanvas(width);
      const fx = createSparkles(canvas);
      fx.burst(rarity);
      assert.deepEqual([canvas.width, canvas.height], [width * 2, 1000]);
      tick();
      assert.equal(canvas.ctx.fills, counts[index]);
      for (let i = 0; i < 90 && frames.size; i++) tick();
      assert.equal(frames.size, 0);
      fx.destroy();
    }
  }
});

test('播放中再次触发只绘制新一轮，关闭后不能重新启动', () => {
  const canvas = makeCanvas();
  const fx = createSparkles(canvas);
  fx.burst('典藏');
  tick();
  const beforeRepeat = canvas.ctx.fills;
  fx.burst('常见');
  fx.burst('稀有');
  assert.equal(frames.size, 1);
  tick();
  assert.equal(canvas.ctx.fills - beforeRepeat, 30);
  fx.destroy();
  const cleared = canvas.ctx.clears;
  const painted = canvas.ctx.fills;
  fx.destroy();
  fx.burst('典藏');
  assert.equal(frames.size, 0);
  tick();
  assert.deepEqual([canvas.width, canvas.height], [0, 0]);
  assert.deepEqual([canvas.ctx.fills, canvas.ctx.clears], [painted, cleared]);
});

test('两张画布各自销毁，未显示时不绘制，关闭一张不影响另一张', () => {
  const first = makeCanvas(0);
  const second = makeCanvas();
  const a = createSparkles(first);
  const b = createSparkles(second);
  a.burst('常见');
  assert.equal(frames.size, 0);
  first.clientWidth = 430;
  a.burst('常见');
  b.burst('稀有');
  assert.equal(frames.size, 2);
  a.destroy();
  tick();
  assert.equal(first.ctx.fills, 0);
  assert.equal(second.ctx.fills, 30);
  b.destroy();
  assert.equal(frames.size, 0);
});

test('无画布、无法获取绘图上下文或绘图初始化失败时不打断领奖', () => {
  for (const canvas of [
    null,
    { ...makeCanvas(), getContext: () => null },
    { ...makeCanvas(), getContext() { throw new Error('画布不可用'); } }
  ]) {
    const fx = createSparkles(canvas);
    assert.doesNotThrow(() => fx.burst('稀有'));
    assert.doesNotThrow(() => fx.destroy());
    assert.equal(frames.size, 0);
  }
});
