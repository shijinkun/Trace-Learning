import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPortrait, removePortrait, savePortrait } from '../public/pal-storage.js';

const basic = { name: '团子', shape: 'drop', image: '' };
const picture = {
  name: '棉花糖',
  shape: 'square',
  image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
};

// 每个测试独享内存对象，保留 Node 原有的属性描述符，不读取真实浏览器数据。
function memoryStorage(t) {
  const rows = new Map();
  const storage = {
    getItem(key) { return rows.get(String(key)) ?? null; },
    setItem(key, value) { rows.set(String(key), String(value)); },
    removeItem(key) { rows.delete(String(key)); },
    clear() { rows.clear(); },
    key(index) { return [...rows.keys()][index] ?? null; },
    get length() { return rows.size; },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  return storage;
}

test('本机伙伴：带图和无图形象可独立读回，删除仅影响指定引用', t => {
  memoryStorage(t);
  const first = savePortrait({ ...basic });
  const second = savePortrait({ ...picture });
  const uuidRef = /^custom-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  assert.match(first, uuidRef);
  assert.match(second, uuidRef);
  assert.notEqual(first, second);
  assert.deepEqual(loadPortrait(first), basic);
  assert.deepEqual(loadPortrait(second), picture);
  removePortrait(first);
  assert.equal(loadPortrait(first), null);
  assert.deepEqual(loadPortrait(second), picture);
  removePortrait(second);
  assert.equal(loadPortrait(second), null);
});

test('非自定义引用和畸形引用均不能读取或删除其他键', t => {
  const storage = memoryStorage(t);
  const valid = savePortrait({ ...basic });
  const key = storage.key(0);
  const other = 'learning-progress';
  const data = JSON.stringify(picture);
  storage.setItem(other, data);
  for (const ref of ['sample', 'retired', '', null, undefined, other, 'custom-', 'custom-' + other, valid + '/..', valid + 'x']) {
    // 同时放入伪造的同前缀记录，防止实现退化成直接拼接未验证的引用。
    const bogus = key.replace(valid, String(ref));
    storage.setItem(bogus, data);
    assert.equal(loadPortrait(ref), null);
    removePortrait(ref);
    assert.equal(storage.getItem(other), data);
    assert.equal(storage.getItem(bogus), data);
    assert.deepEqual(loadPortrait(valid), basic);
  }
});

test('写入时拒绝非法体型、超长昵称、非图片内容和 SVG，不留下新记录', t => {
  const storage = memoryStorage(t);
  const twelve = { ...basic, name: '一二三四五六七八九十甲乙', shape: 'round' };
  const ref = savePortrait({ ...twelve });
  const previousCount = storage.length;
  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
  for (const invalid of [
    { shape: 'triangle' },
    { shape: '__proto__' },
    { name: '  ' },
    { name: twelve.name + '丙' },
    { image: 'not-an-image' },
    { image: 'https://example.invalid/photo.png' },
    { image: svg },
    { image: 'data:image/png;base64,SGVsbG8=' },
    { image: svg.replace('image/svg+xml', 'image/png') },
  ]) {
    assert.throws(() => savePortrait({ ...basic, ...invalid }), JSON.stringify(invalid));
    assert.equal(storage.length, previousCount);
  }
  assert.deepEqual(loadPortrait(ref), twelve);
});

test('本地记录损坏或浏览器拒绝访问时读取返回空，保存失败应向调用方报告', t => {
  const storage = memoryStorage(t);
  const ref = savePortrait({ ...basic });
  const key = storage.key(0);
  for (const content of [
    '{', 'null',
    JSON.stringify({ ...basic, shape: 'invalid' }),
    JSON.stringify({ ...basic, image: 'data:image/png;base64,SGVsbG8=' }),
  ]) {
    storage.setItem(key, content);
    assert.equal(loadPortrait(ref), null);
  }
  storage.getItem = () => { throw new Error('拒绝读取'); };
  assert.equal(loadPortrait(ref), null);
  storage.setItem = () => { throw new Error('空间不足'); };
  assert.throws(() => savePortrait({ ...basic }));
});
