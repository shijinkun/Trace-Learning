import { encodeState } from './learning-encode.js';

// 串行处理变更。写入函数由应用注入，业务层无需访问页面、Cookie 或浏览器存储。
export function createWorkspaceWriter({ localWrite, transport = null, previous = null }) {
  let tail = Promise.resolve();
  let last = previous;

  async function write(next) {
    if (!transport) return localWrite(next);
    const snapshot = encodeState(next, last);
    await transport.saveState(snapshot);
    last = snapshot;
  }

  function enqueue(change) {
    const result = tail.then(() => change(write));
    tail = result.catch(() => {});
    return result;
  }

  return { enqueue };
}
