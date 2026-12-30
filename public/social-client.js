// 设备共享身份，标签页各自保留当前会话。仅将最后一次主动选择用于新页面的初始定位。
const STORAGE_KEY = 'trace.social.device.v1';
const ENDPOINT = '/api/v1/social';
const SWITCHED = '会话已切换，请核对当前联系人后重试。';
const OFFLINE = '暂时无法连接真人小组，将自动重新同步。';
const EMPTY = '会话已过期或服务已重启，好友和消息已清空，请重新邀请。';

function newToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
}

function failure(message, status = 0) {
  return Object.assign(new Error(message), { status, userMessage: message });
}

function validName(name) {
  return typeof name === 'string' && [...name].length <= 12 && !!name.replace(/[\s\p{Cf}]/gu, '') &&
    !/[\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069]/u.test(name);
}

export function createSocialClient({ onChange, onError }) {
  let running = false, generation = 0, pending = 0, tail = Promise.resolve();
  let identity = null, current = null, selected = '', switching = 0;
  let timer, controller, lastError = '', signature = '';
  let reviewController = null;
  let persistent = true, warned = false;

  function readIdentity() {
    if (!persistent) return identity;
    let raw;
    try { raw = localStorage.getItem(STORAGE_KEY); }
    catch { persistent = false; return identity; }
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      if (/^[a-f0-9]{64}$/.test(value?.token) && validName(value.name)) return value;
    } catch { /* 无效记录不用于认证。 */ }
    return null;
  }

  function saveIdentity(next) {
    if (persistent) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); }
      catch { persistent = false; }
    }
    identity = next;
  }

  async function post(action, fields, roomId, reviewRequest = null) {
    const body = { ...fields, action, token: identity.token };
    if (roomId) body.roomId = roomId;
    else delete body.roomId;
    if (action === 'sync') body.name = identity.name;
    if (action === 'send') body.nonce = crypto.randomUUID();
    const abort = reviewRequest || new AbortController();
    if (!reviewRequest) controller = abort;
    const timeout = setTimeout(() => abort.abort(), reviewRequest ? 50000 : 12000);
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST', mode: 'same-origin', credentials: 'same-origin', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: abort.signal,
        body: JSON.stringify(body),
      });
      // 站点层限流时可能只返回纯文本，避免误报为断网。
      if (response.status === 429) {
        const seconds = Number(response.headers.get('Retry-After'));
        throw failure(seconds > 0 && seconds <= 600
          ? '请求较多，请在 ' + Math.ceil(seconds) + ' 秒后再试。'
          : '请求较多，请稍等片刻再试。', 429);
      }
      const data = await response.json();
      if (!response.ok) {
        const message = data?.error?.message;
        const safe = typeof message === 'string' && message.length <= 150 &&
          !/[a-f0-9]{64}|\bsk-[a-z0-9_-]{8,}|bearer\s/i.test(message);
        throw failure(safe ? message : '操作未完成，请稍后重试。', response.status);
      }
      if (reviewRequest) {
        const { mode, count, summary, open, advice } = data ?? {};
        if (!['deepseek', 'local'].includes(mode) || !Number.isSafeInteger(count) || count < 0 ||
            typeof summary !== 'string' || !summary.trim() || typeof open !== 'string' ||
            !Array.isArray(advice) || !advice.every(line => typeof line === 'string') ||
            JSON.stringify(data).includes(body.token)) {
          throw failure('讨论总结格式异常，请稍后重试。');
        }
        return { mode, count, summary, open, advice };
      }
      if (!data?.me?.id || !data.me.name || !Array.isArray(data.rooms) || !Array.isArray(data.friends) ||
          JSON.stringify(data).includes(body.token)) throw failure('真人小组返回数据异常，请稍后重试。');
      return data;
    } finally {
      clearTimeout(timeout);
      if (controller === abort) controller = null;
    }
  }

  function schedule(delay = 3000) {
    clearTimeout(timer);
    if (running && identity && !document.hidden && !pending) {
      timer = setTimeout(() => refresh(), delay);
    }
  }

  function refresh() {
    if (!running || !identity || document.hidden || pending) return;
    return enqueue('sync', {}, true).catch(() => {});
  }

  function checkSession(epoch) {
    if (!running || generation !== epoch) throw failure('已离开真人小组。');
    if (readIdentity()?.token !== identity?.token) throw failure('设备身份已变更，请重新进入真人小组。');
  }

  function discardReview() {
    reviewController?.abort();
    reviewController = null;
  }

  // 总结可能耗时数十秒。另用请求控制器，保持聊天轮询、切换和发言畅通。
  async function review(roomId) {
    const epoch = generation;
    checkSession(epoch);
    if (!identity || !roomId || switching || roomId !== selected || roomId !== current?.active?.id) {
      throw failure(SWITCHED);
    }
    if (reviewController) throw failure('正在整理这次讨论，请稍等。');
    const request = new AbortController();
    reviewController = request;
    const ensureCurrent = () => {
      checkSession(epoch);
      if (reviewController !== request || switching || roomId !== selected || roomId !== current?.active?.id) {
        throw failure(SWITCHED);
      }
      if (request.signal.aborted) throw failure('讨论总结超时，请稍后重试。');
    };
    try {
      const result = await post('review', { confirmed: true }, roomId, request);
      ensureCurrent();
      return result;
    } catch (error) {
      ensureCurrent();
      throw failure(error?.userMessage || '暂时无法获取讨论总结，请稍后重试。', error?.status);
    } finally {
      if (reviewController === request) reviewController = null;
    }
  }

  function enqueue(action, fields, background = false, selecting = false) {
    if (action === 'review') return Promise.reject(failure('请在当前会话确认后再生成讨论总结。'));
    const epoch = generation;
    const input = { ...fields };
    const target = input.roomId ?? selected;
    const roomAction = action === 'send' || action === 'leave' || action === 'groupInvite' || action === 'summaryAccess';
    const blocked = roomAction && (switching || !target || target !== current?.active?.id);
    if (selecting || (!blocked && (action === 'leave' ||
        (action === 'summaryAccess' && input.allowSummary === false)))) discardReview();
    if (selecting) switching++;
    clearTimeout(timer);
    pending++;
    const run = tail.then(async () => {
      checkSession(epoch);
      if (!identity) {
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        if (action !== 'sync' || !validName(name)) throw failure('请先输入 1 到 12 个字的昵称。');
        saveIdentity({ token: newToken(), name });
      }
      if (roomAction && (blocked || switching || target !== selected)) throw failure(SWITCHED);
      if (selecting && !current?.rooms.some(room => room.id === target)) throw failure('会话不存在，请刷新后重试。');
      const room = selecting || roomAction ? target : selected;
      let data = await post(action, input, room);
      checkSession(epoch);
      const lost = action === 'sync' && identity.id !== data.me.id &&
        (identity.hadFriends || identity.hadRooms) && !data.rooms.length;
      let needsSync = false;
      if (!data.active && data.rooms.length) {
        // 原操作已提交，补取首个会话失败只重试读，不能把写入显示成失败。
        try { data = await post('sync', {}, data.rooms[0].id); }
        catch { needsSync = true; }
        checkSession(epoch);
      }
      const activeId = data.active?.id || '';
      if (activeId !== selected || identity.id !== data.me.id) discardReview();
      const changed = activeId !== selected || identity.id !== data.me.id ||
        identity.name !== data.me.name || identity.hadFriends !== Boolean(data.friends.length) ||
        identity.hadRooms !== Boolean(data.rooms.length);
      if (changed) saveIdentity({
        token: identity.token, id: data.me.id, name: data.me.name, roomId: activeId,
        hadFriends: Boolean(data.friends.length), hadRooms: Boolean(data.rooms.length),
      });
      selected = activeId;
      current = data;
      const nextSignature = JSON.stringify(data);
      if (signature !== nextSignature || lastError) onChange(data);
      lastError = '';
      signature = nextSignature;
      if (!persistent && !warned) {
        warned = true;
        onError('浏览器无法保存身份，刷新后可能需要重新加入。');
      }
      if (lost) onError(EMPTY);
      if (needsSync) onError(OFFLINE);
      if (selecting && activeId !== target) throw failure('会话已失效，已同步最新列表。');
      return data;
    }).catch(error => {
      const message = error?.userMessage || OFFLINE;
      if (running && generation === epoch) {
        if (!background || message !== lastError) onError(message);
        lastError = message;
      }
      throw failure(message, error?.status);
    }).finally(() => {
      pending--;
      if (selecting) switching--;
      schedule();
    });
    tail = run.catch(() => {});
    return run;
  }

  function visibilityChanged() {
    if (document.hidden) clearTimeout(timer);
    else refresh();
  }

  function storageChanged(event) {
    if (!persistent || (event.key !== STORAGE_KEY && event.key !== null)) return;
    const stored = readIdentity();
    if (stored?.token !== identity?.token) {
      stop();
      start();
    }
  }

  function start() {
    if (running) return;
    running = true;
    identity = readIdentity();
    selected = identity?.roomId || '';
    current = null;
    signature = lastError = '';
    document.addEventListener('visibilitychange', visibilityChanged);
    window.addEventListener('online', refresh);
    window.addEventListener('storage', storageChanged);
    if (!identity) return onChange(null);
    if (!document.hidden) return enqueue('sync', {}, true).catch(() => {});
  }

  function stop() {
    if (!running) return;
    running = false;
    generation++;
    clearTimeout(timer);
    controller?.abort();
    discardReview();
    document.removeEventListener('visibilitychange', visibilityChanged);
    window.removeEventListener('online', refresh);
    window.removeEventListener('storage', storageChanged);
  }

  return {
    start, stop, review,
    act: (action, fields = {}) => enqueue(action, fields),
    select: roomId => enqueue('sync', { roomId }, false, true),
  };
}
