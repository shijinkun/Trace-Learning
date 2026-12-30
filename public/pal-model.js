// 课表、任务与图片都不属于伙伴身份。学习档案只序列化这个引用。
export const SAMPLE_REF = 'sample';
export const SAMPLE_PORTRAIT = Object.freeze({ shape: 'round', image: '', name: '团子' });
const REFERENCE = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizePalRef(value) {
  return typeof value === 'string' && REFERENCE.test(value) ? value : SAMPLE_REF;
}

// 先保存新图，再提交引用。写入失败时只撤回本次新增的图，旧引用仍可使用。
export async function replacePortrait(previous, next, { savePortrait, removePortrait, commitReference }) {
  const ref = next ? savePortrait(next) : SAMPLE_REF;
  const discard = (id) => {
    if (normalizePalRef(id) === SAMPLE_REF) return;
    try { removePortrait(id); } catch { /* 浏览器可能在保存过程中关闭本机存储。 */ }
  };
  try {
    await commitReference(ref);
  } catch (error) {
    if (ref !== previous) discard(ref);
    throw error;
  }
  if (previous !== ref) discard(previous);
  return ref;
}

export function safeImage(url) {
  if (typeof url !== 'string' || !url || url.length > 1024 * 1024) return '';
  const prefix = /^data:image\/(jpeg|png|webp);base64,/.exec(url);
  if (!prefix) return '';
  const payload = url.slice(prefix[0].length);
  if (payload.length < 24 || payload.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return '';
  // 验证二进制签名，拒绝仅替换 MIME 前缀的文本或 SVG。
  const head = atob(payload.slice(0, 24));
  if (prefix[1] === 'jpeg') return head.startsWith('\xff\xd8\xff') ? url : '';
  if (prefix[1] === 'png') return head.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR') ? url : '';
  return head.startsWith('RIFF') && /^WEBPVP8[ LX]/.test(head.slice(8)) ? url : '';
}
