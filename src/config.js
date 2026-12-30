import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT_DIR = resolve(fileURLToPath(new URL('../', import.meta.url)));
export const PUBLIC_DIR = resolve(ROOT_DIR, 'public');

function setting(overrides, key, environmentName, fallback) {
  if (Object.hasOwn(overrides, key)) return overrides[key];
  return process.env[environmentName] ?? fallback;
}

function integerSetting(name, value, minimum, maximum) {
  const text = String(value);
  if (!/^\d+$/.test(text)) throw new Error(`${name} 必须是整数`);
  const number = Number(text);
  if (number < minimum || number > maximum) {
    throw new Error(`${name} 必须位于 ${minimum} 到 ${maximum} 之间`);
  }
  return number;
}

function isInside(parent, candidate) {
  const path = relative(parent, candidate);
  return path === '' || (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path));
}

export function loadConfig(overrides = {}) {
  const dataDir = resolve(String(setting(overrides, 'dataDir', 'TRACE_DATA_DIR', resolve(ROOT_DIR, 'data'))));
  if (isInside(PUBLIC_DIR, dataDir)) {
    throw new Error('TRACE_DATA_DIR 不能位于 public 内');
  }

  const baseUrl = String(setting(overrides, 'deepseekBaseUrl', 'DEEPSEEK_BASE_URL', 'https://api.deepseek.com')).replace(/\/+$/, '');
  const parsedBaseUrl = new URL(baseUrl);
  if (parsedBaseUrl.protocol !== 'https:' || parsedBaseUrl.username || parsedBaseUrl.password) {
    throw new Error('DEEPSEEK_BASE_URL 必须是不含凭据的 HTTPS 地址');
  }

  return Object.freeze({
    host: '127.0.0.1',
    port: integerSetting('TRACE_PORT', setting(overrides, 'port', 'TRACE_PORT', 5181), 1, 65535),
    dataDir,
    publicDir: PUBLIC_DIR,
    bodyLimitBytes: 1_048_576,
    // 整份学习状态包含历次导入的资料，仅放宽 PUT /state。
    stateBodyLimitBytes: 8 * 1024 * 1024,
    provider: overrides.provider ?? null,
    deepseek: Object.freeze({
      provider: 'deepseek',
      apiKey: String(setting(overrides, 'deepseekApiKey', 'DEEPSEEK_API_KEY', '')).trim(),
      baseUrl,
      model: String(setting(overrides, 'deepseekModel', 'DEEPSEEK_MODEL', 'deepseek-chat')).trim() || 'deepseek-chat',
      timeoutMs: integerSetting('DEEPSEEK_TIMEOUT_MS', setting(overrides, 'deepseekTimeoutMs', 'DEEPSEEK_TIMEOUT_MS', 20_000), 1_000, 60_000),
      requestsPerMinute: integerSetting('TRACE_DEEPSEEK_RATE_LIMIT', setting(overrides, 'deepseekRateLimit', 'TRACE_DEEPSEEK_RATE_LIMIT', 10), 1, 1_000),
    }),
  });
}
