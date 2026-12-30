import { normalizePalRef, SAMPLE_REF, safeImage } from './pal-model.js';

const PREFIX = 'trace.portrait.v1.';
function keyFor(ref) {
  const id = normalizePalRef(ref);
  return id === SAMPLE_REF ? null : PREFIX + id;
}

function validate(value) {
  const { image, shape, name } = value || {};
  if (typeof name !== 'string' || !name.trim() || name.length > 12) throw new Error('昵称限 1 到 12 个字符。');
  if (!['round', 'drop', 'square'].includes(shape)) throw new Error('请选择一种伙伴身形。');
  if (typeof image !== 'string' || (image && !safeImage(image))) {
    throw new Error('图案格式无效，请重新选图。');
  }
  return { image, shape, name: name.trim() };
}

export function savePortrait(value) {
  const portrait = validate(value);
  const ref = 'custom-' + crypto.randomUUID();
  try {
    localStorage.setItem(keyFor(ref), JSON.stringify(portrait));
    return ref;
  } catch {
    throw new Error('当前浏览器无法保存形象，请检查网站存储权限与剩余空间。');
  }
}

export function loadPortrait(ref) {
  const key = keyFor(ref);
  if (!key) return null;
  try {
    const saved = localStorage.getItem(key);
    return saved ? validate(JSON.parse(saved)) : null;
  } catch {
    return null;
  }
}

export function removePortrait(ref) {
  const key = keyFor(ref);
  if (key) localStorage.removeItem(key);
}
