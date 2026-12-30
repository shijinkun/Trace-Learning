import assert from 'node:assert/strict';
import test from 'node:test';
import { cropMetrics, sourceRect, decodePhoto } from '../public/pal-image.js';

const square = { width: 600, height: 600 };
const wide = { width: 1200, height: 600 };
const tall = { width: 720, height: 1080 };

test('裁切以短边为基准，未缩放时方图完整，横图和竖图居中', () => {
  for (const [photo, expected] of [
    [square, { sx: 0, sy: 0, side: 600 }],
    [wide, { sx: 300, sy: 0, side: 600 }],
    [tall, { sx: 0, sy: 180, side: 720 }],
  ]) {
    const { side, maxX, maxY } = cropMetrics(photo, 1);
    assert.deepEqual({ sx: maxX, sy: maxY, side }, expected);
    assert.deepEqual(sourceRect(photo, { zoom: 1, x: 0, y: 0 }), expected);
  }
});

test('缩放后按剩余空间平移，向右下拖动图片时取样区移向左上', () => {
  const { side, maxX, maxY } = cropMetrics(tall, 1.5);
  assert.deepEqual([side, maxX, maxY], [480, 120, 300]);
  assert.deepEqual(sourceRect(tall, { zoom: 1.5, x: .5, y: -.5 }), { sx: 60, sy: 450, side: 480 });
  assert.deepEqual(sourceRect(square, { zoom: 2, x: 1, y: 1 }), { sx: 0, sy: 0, side: 300 });
});

test('最大缩放时双向越界均停在原图边缘，短边无余量时不移动', () => {
  assert.deepEqual(sourceRect(wide, { zoom: 3, x: -2, y: 4 }), { sx: 1000, sy: 0, side: 200 });
  assert.deepEqual(sourceRect(wide, { zoom: 3, x: 2, y: -4 }), { sx: 0, sy: 400, side: 200 });
  assert.deepEqual(sourceRect(tall, { zoom: 1, x: -1, y: -1 }), { sx: 0, sy: 360, side: 720 });
  assert.deepEqual(cropMetrics(square, .5), cropMetrics(square, 1));
  assert.deepEqual(cropMetrics(square, 4), cropMetrics(square, 3));
});

test('解码前拒绝空文件、超过 10 MiB、未支持类型及伪造的图片类型', async () => {
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82);
  const tooLarge = new Uint8Array(10 * 1024 * 1024 + 1);
  tooLarge.set(png);
  await assert.rejects(decodePhoto(new File([], 'empty.png', { type: 'image/png' })), /10 MiB|非空/);
  await assert.rejects(decodePhoto(new File([tooLarge], 'large.png', { type: 'image/png' })), /10 MiB/);
  for (const file of [
    new File(['<svg/>'], 'vector.svg', { type: 'image/svg+xml' }),
    new File([png], 'not-jpeg.jpg', { type: 'image/jpeg' }),
    new File(['<svg width="20"/>'], 'fake.png', { type: 'image/png' }),
    new File(['RIFF0000WAVE'], 'fake.webp', { type: 'image/webp' }),
  ]) {
    // 必须在调用浏览器解码器之前识别错误，不能因 Node 缺少该 API 而误通过。
    await assert.rejects(decodePhoto(file), /JPG|PNG|WebP/, file.name);
  }
});
