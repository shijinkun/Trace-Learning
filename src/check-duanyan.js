import { readDuanyanConfig, DuanyanError } from './duanyan-config.js';
import { verifyDuanyanModel } from './duanyan-models.js';
import { ChatClient } from './chat-client.js';

export async function checkDuanyan(env = process.env, fetchImpl = globalThis.fetch) {
  try {
    const config = readDuanyanConfig(env);
    if (!config.apiKey) {
      return { exitCode: 2, message: '未发起请求。请先在 duanyan.local.json 中填写 apiKey，留空 model 后运行检查，查看可用的 -MinerU 生成模型。' };
    }
    const ids = await verifyDuanyanModel(config, fetchImpl);
    if (!config.model) {
      return {
        exitCode: 0,
        message: '当前密钥可见的 -MinerU 生成模型如下。请原样复制一个 ID 填入 model，重新运行检查。\n' + ids.join('\n'),
      };
    }
    const client = new ChatClient(config, fetchImpl);
    const reply = await client.complete([{ role: 'user', content: '这是接口连通测试。请仅回复 TRACE_OK。' }], { maxTokens: 512 });
    return { exitCode: 0, message: '端砚模型权限与对话接口正常。收到有效文本回复，长度 ' + reply.length + '。' };
  } catch (error) {
    if (error instanceof DuanyanError) return { exitCode: 1, message: error.message };
    const status = error.message?.match(/^模型服务返回 HTTP (\d{3})$/)?.[1];
    return {
      exitCode: 1,
      message: status ? '端砚对话测试失败，HTTP ' + status + '。请检查密钥、团队权限和账户额度。'
        : '端砚对话测试未通过，请检查模型的对话能力、网络连接与超时设置。',
    };
  }
}

if (import.meta.main) {
  const { exitCode, message } = await checkDuanyan();
  if (exitCode) console.error(message);
  else console.log(message);
  process.exitCode = exitCode;
}
