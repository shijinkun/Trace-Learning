import { readDuanyanConfig } from './duanyan-config.js';
import { verifyDuanyanModel } from './duanyan-models.js';
import { createApplication } from './app.js';
import { loadConfig } from './config.js';

let application;
try {
  const provider = readDuanyanConfig();
  if (provider.apiKey && !provider.model) throw new Error('已填写端砚 apiKey，请填写 model，或执行 node src/check-duanyan.js 查看可用模型。');
  if (provider.apiKey) await verifyDuanyanModel(provider);
  const config = loadConfig({ provider: provider.apiKey ? provider : null });
  application = createApplication(config);
  await new Promise((resolve, reject) => {
    application.server.once('error', reject);
    application.server.listen(config.port, config.host, resolve);
  });
  console.log(`芽迹 Trace 已启动：http://${config.host}:${config.port}（数据目录：${config.dataDir}）`);
} catch (error) {
  console.error(`芽迹 Trace 启动失败：${error.message}`);
  if (application) await application.close();
  process.exitCode = 1;
}

if (application?.server.listening) {
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await application.close();
    } finally {
      process.exitCode = 0;
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
