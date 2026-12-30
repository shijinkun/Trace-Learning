import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DUANYAN_ENDPOINT = 'https://discovery-api.intern-ai.org.cn/v1';
const DEFAULT_FILE = fileURLToPath(new URL('../duanyan.local.json', import.meta.url));

// 仅接收 MDIC 名单原样提供的生成模型 ID。不要自动追加后缀或替换大小写。
export function isMinerUModel(id, apiKey) {
  return typeof id === 'string' && id.length > '-MinerU'.length && id.length <= 180 &&
    id.endsWith('-MinerU') && !/[\s\p{C}]/u.test(id) && (!apiKey || !id.includes(apiKey));
}

// 只用本地固定文案构造此类错误，避免把原始配置或上游报错带到控制台。
export class DuanyanError extends Error {}

function limit(value, fallback, min, max, name) {
  const n = Number(value ?? fallback);
  if (!Number.isInteger(n) || n < min || n > max) throw new DuanyanError(`端砚 ${name} 范围应为 ${min}–${max}`);
  return n;
}

export function readDuanyanConfig(env = process.env) {
  const path = env.TRACE_DUANYAN_CONFIG || DEFAULT_FILE;
  let data = {};
  try {
    data = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    if (e.code !== 'ENOENT' || env.TRACE_DUANYAN_CONFIG) {
      throw new DuanyanError('无法读取端砚配置，请检查文件路径及 JSON 格式。');
    }
  }
  if (!data || Array.isArray(data) || typeof data !== 'object') throw new DuanyanError('端砚配置应为 JSON 对象。');
  const apiKey = String(env.DUANYAN_API_KEY ?? data.apiKey ?? '').trim();
  const rawModel = env.DUANYAN_MODEL ?? data.model ?? '';
  const model = typeof rawModel === 'string' ? rawModel.trim() : null;
  const baseUrl = String(env.DUANYAN_BASE_URL ?? data.baseUrl ?? DUANYAN_ENDPOINT).trim().replace(/\/+$/, '');
  // 端砚凭据只发送到正式服务，既不接受第三方转发地址，也不跟随重定向。
  if (baseUrl !== DUANYAN_ENDPOINT) throw new DuanyanError('端砚 baseUrl 请填写正式服务地址 ' + DUANYAN_ENDPOINT);
  if (apiKey && (!/^[\x21-\x7e]+$/.test(apiKey) || apiKey.length > 4096)) throw new DuanyanError('端砚 apiKey 请填原始密钥，不要添加 Bearer 前缀。');
  if (model !== '' && !isMinerUModel(model, apiKey)) {
    throw new DuanyanError('未发起请求。本项目为使用 MDIC 专属额度，只接受以 -MinerU 结尾的生成模型 ID。请先留空 model 运行检查，再从列表原样复制 ID。');
  }
  return Object.freeze({
    provider: 'duanyan', apiKey, model, baseUrl,
    timeoutMs: limit(data.timeoutMs, 45000, 1000, 120000, 'timeoutMs'),
    requestsPerMinute: limit(data.requestsPerMinute, 10, 1, 1000, 'requestsPerMinute')
  });
}
