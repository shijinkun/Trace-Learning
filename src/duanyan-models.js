import { DUANYAN_ENDPOINT, DuanyanError, isMinerUModel } from './duanyan-config.js';

// 仅查询 MDIC 账号当前可见的生成模型。决策模型的 models[].name 不可用于对话。
export async function verifyDuanyanModel(config, fetchImpl = globalThis.fetch) {
  const { apiKey, model, baseUrl, timeoutMs } = config;
  if (!apiKey || baseUrl !== DUANYAN_ENDPOINT) {
    throw new DuanyanError('未发起请求。请检查端砚 apiKey 和正式服务地址。');
  }
  if (model && !isMinerUModel(model, apiKey)) {
    throw new DuanyanError('未发起请求。请选择以 -MinerU 结尾的生成模型 ID。');
  }

  let response;
  try {
    response = await fetchImpl(baseUrl + '/models', {
      method: 'GET', headers: { Authorization: 'Bearer ' + apiKey, Accept: 'application/json' },
      redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new DuanyanError('无法获取端砚模型列表，请检查网络连接和超时设置。');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new DuanyanError('读取端砚生成模型名单失败，HTTP ' + response.status + '。请检查密钥、团队权限及限流。');
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new DuanyanError('无法解析端砚生成模型名单。请稍后重试。');
  }
  const data = Array.isArray(payload?.data) ? payload.data : [];
  const ids = [...new Set(data.map(row => row?.id).filter(id => isMinerUModel(id, apiKey)))];
  if (!ids.length) {
    throw new DuanyanError('当前密钥没有可见的 -MinerU 生成模型。请核对所属团队、密钥和团队权限，未发起对话。');
  }
  if (model && !ids.includes(model)) {
    throw new DuanyanError('当前密钥的生成模型列表中没有完全匹配的 model。请核对团队权限，留空 model 后重新检查，再原样复制 -MinerU 模型 ID。未发起对话。');
  }
  return ids;
}
