// 单次手势只跟踪一个指针。进度随当前位置变化，最大位移只用于区分轻点和回撤。
export function createTearGesture({ threshold = 0.67 } = {}) {
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1) {
    throw new RangeError('撕开阈值应大于 0 且不超过 1。');
  }
  let active = null;

  function start(id, x, width) {
    if (active || !Number.isFinite(x) || !Number.isFinite(width) || width <= 0) return false;
    if (!Number.isFinite(id) && !(typeof id === 'string' && id.length)) return false;
    active = { id, x, width, dragged: false };
    return true;
  }

  function move(id, x) {
    if (!active || active.id !== id || !Number.isFinite(x)) return null;
    const delta = x - active.x;
    if (Math.abs(delta) >= 5) active.dragged = true;
    return Math.min(1, Math.max(0, delta / active.width));
  }

  function end(id, x) {
    const progress = move(id, x);
    if (progress === null) return null;
    const { dragged } = active;
    active = null;
    if (!dragged) return 'tap';
    return progress >= threshold ? 'open' : 'reset';
  }

  function cancel(id) {
    if (!active || active.id !== id) return false;
    active = null;
    return true;
  }

  return { start, move, end, cancel };
}

// 在调用任务前占位，防止任务同步触发另一个入口。所有调用者共享同一个结果。
export function singleFlight(task) {
  let pending = null;
  const clear = () => { pending = null; };
  return function (...args) {
    if (pending) return pending;
    let resolve, reject;
    pending = new Promise((ok, fail) => { resolve = ok; reject = fail; });
    pending.then(clear, clear);
    try {
      resolve(task.apply(this, args));
    } catch (error) {
      reject(error);
    }
    return pending;
  };
}
