import assert from 'node:assert/strict';
import test from 'node:test';
import { OUTFITS, outfitById } from '../public/outfit-catalog.js';
import { outfitMarkup } from '../public/outfit-art.js';

test('五个系列各十款，每组均有常见、稀有和典藏装扮', () => {
  assert.equal(OUTFITS.length, 50);
  const series = Map.groupBy(OUTFITS, (item) => item.series);
  assert.equal(series.size, 5);
  for (const [name, items] of series) {
    assert.match(name, /\p{Script=Han}/u);
    assert.equal(items.length, 10);
    assert.deepEqual(items.map(item => item.rarity).sort(), [
      '常见', '常见', '常见', '常见', '常见', '常见', '稀有', '稀有', '稀有', '典藏',
    ].sort());
  }
});

test('名称与 ID 唯一，保留旧版四件，未穿戴不占图鉴位置', () => {
  assert.equal(new Set(OUTFITS.map(item => item.id)).size, 50);
  assert.equal(new Set(OUTFITS.map(item => item.name)).size, 50);
  for (const item of OUTFITS) {
    assert.match(item.id, /^[a-z][a-z0-9_-]{0,79}$/);
    assert.ok(item.name.trim());
    assert.equal(outfitById(item.id), item);
  }
  for (const id of ['hat', 'flower', 'glasses', 'bow']) assert.equal(outfitById(id)?.id, id);
  for (const id of ['none', '', null, undefined, '__proto__', 'constructor', '<image/>']) {
    assert.equal(outfitById(id), undefined);
    assert.equal(outfitMarkup(id), '');
  }
});

test('每件装扮都有独立的几何图稿，渐变均在本件内定义，无外部引用', () => {
  const signatures = new Map();
  for (const { id } of OUTFITS) {
    const svg = outfitMarkup(id);
    assert.doesNotMatch(svg, /<script|<image|href=|on\w+\s*=|https?:|data:|undefined|NaN/i, id);
    const defs = [...svg.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
    const refs = [...svg.matchAll(/url\(#([^)]+)\)/g)].map(match => match[1]);
    assert.equal(defs.length, new Set(defs).size, id);
    assert.deepEqual(new Set(refs), new Set(defs), id);
    // 忽略颜色、渐变、描边和位置，仅比较图形本身，避免同款换色或平移充数。
    const shapes = [...svg.matchAll(/<(path|circle|ellipse|rect)\s([^>]+?) fill="/g)]
      .map(([, tag, coords]) => tag + ' ' + coords).sort();
    assert.ok(shapes.length >= 3, id);
    const signature = shapes.join('|');
    assert.ok(!signatures.has(signature), id + ' 与 ' + signatures.get(signature) + ' 造型重复');
    signatures.set(signature, id);
  }
});
