const clamp = (number, min, max) => Math.min(max, Math.max(min, number));
const safeSize = (width, height) => width > 0 && height > 0 &&
  width <= 8192 && height <= 8192 && width * height <= 24000000;

// 只接受常用位图，扩展名、文件声明与真实格式不能互相替代。
function bitmapType(bytes) {
  if (bytes.length < 12) return '';
  if ([137,80,78,71,13,10,26,10].every((n,i) => bytes[i] === n)) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (String.fromCharCode(...bytes.subarray(0,4)) === 'RIFF' &&
      String.fromCharCode(...bytes.subarray(8,12)) === 'WEBP') return 'image/webp';
  return '';
}

export async function decodePhoto(file) {
  if (!file?.size || file.size > 10 * 1024 * 1024) throw new Error('请选择不超过 10 MiB 的非空图片。');
  let type;
  try {
    type = bitmapType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  } catch {
    throw new Error('无法读取这张图片，请重新选择。');
  }
  if (!type || (file.type && file.type !== type)) throw new Error('请选择有效的 JPG、PNG 或 WebP 图片。');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('无法解码图片，请换一张清晰完整的图片。');
  }
  const { width, height } = bitmap;
  if (!safeSize(width, height)) {
    bitmap.close();
    throw new Error('请使用最长边不超过 8192 像素，且总像素不超过 2400 万的图片。');
  }
  return { width, height, drawSource: bitmap, close: () => bitmap.close() };
}

export function cropMetrics({ width, height }, zoom = 1) {
  const side = Math.min(width, height) / clamp(Number(zoom) || 1, 1, 3);
  return { side, maxX: (width - side) / 2, maxY: (height - side) / 2 };
}

export function sourceRect(photo, { zoom = 1, x = 0, y = 0 } = {}) {
  const { side, maxX, maxY } = cropMetrics(photo, zoom);
  return {
    sx: maxX * (1 - clamp(Number(x) || 0, -1, 1)),
    sy: maxY * (1 - clamp(Number(y) || 0, -1, 1)),
    side
  };
}

export function cropPhoto(photo, crop, edge = 384) {
  const { sx, sy, side } = sourceRect(photo, crop);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = clamp(Math.round(edge), 64, 384);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建预览，请换用支持画布的浏览器。');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo.drawSource, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
  // 仅导出裁切后的像素，浏览器不支持 WebP 编码时会回退到 PNG。
  return canvas.toDataURL('image/webp', 0.9);
}
