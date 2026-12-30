import { modelMode, modelName } from './model-modes.js';
// group-ui.js · 学习小组（模拟三人小组）交互层
// 只负责 #group-home 首页卡与 #group-root 学习室，数据全部来自同源 /api/v1/group。
const API = '/api/v1/group';
const MAX = 2000;
const SPEAKERS = {
  me: { name: '我' },
  xia: { name: '小夏' },
  yuan: { name: '阿远' }
};
const ROLES = {
  me: '加入后：提出真正的问题，并确认哪项分工由你完成',
  xia: '概念与生活例子：把知识点讲成你能复述的话',
  yuan: '动手验证：把每一步动手试一遍，指出卡住的地方'
};
const TOPICS = [
  '费曼学习法的四个步骤，你能用自己的话讲一遍吗？',
  '细胞膜的选择透过性，能举个生活里的例子吗？',
  '今天复习到哪一步了？卡在哪里？'
];

let ctx = null;
let data = null;
let status = 'idle'; // idle | loading | ready | error
let errorText = '';
let busy = ''; // join | send | summary | division | plan
let seq = 0;
let fetched = false;
let lastMessageId = null;
let clearOnRender = false;
let sentText = '';
const roots = { home: null, group: null };
const bound = new WeakSet();

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}
function stateOf() {
  try { return ctx?.getState?.() || null; } catch { return null; }
}
function meName() {
  const name = stateOf()?.profile?.nickname;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 12) : '我';
}
function avatar(who, size = 'md') {
  if (who !== 'me') {
    const initial = h('span', 'gx-initial gx-initial--' + who, who === 'xia' ? '夏' : '远');
    initial.setAttribute('aria-hidden', 'true');
    return initial;
  }
  const pal = document.createElement('trace-pal');
  pal.className = `gx-pal gx-pal--${size}`;
  pal.setAttribute('static', '');
  pal.setAttribute('data-gx-who', 'me');
  pal.setAttribute('aria-hidden', 'true');
  pal.appearance = ctx.getAppearance();
  return pal;
}
function face(who, size = 'md') {
  const box = h('span', `gx-face gx-face--${size}`);
  box.append(avatar(who, size));
  return box;
}
function say(text, isError) {
  try { ctx?.notify?.(text, !!isError); } catch { /* 通知失败不影响主流程 */ }
}
function messageOf(error) {
  const text = error && error.message;
  return typeof text === 'string' && text ? text.slice(0, 120) : '请求没有完成，请稍后再试。';
}
function sourceLabel(source) {
  return modelMode(source) !== 'local' ? modelName(source) + ' 生成' : '本地规则整理';
}
async function request(method, body) {
  const init = { method, credentials: 'same-origin', headers: {} };
  if (body) {
    init.headers['Content-Type'] = 'application/json; charset=utf-8';
    init.body = JSON.stringify(body);
  }
  const response = await fetch(API, init);
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `请求失败（HTTP ${response.status}）`);
    error.status = response.status;
    error.code = payload?.error?.code || '';
    throw error;
  }
  if (!payload || typeof payload !== 'object') throw new Error('小组数据格式不正确');
  return payload;
}

function normMsg(item, index) {
  if (!item || typeof item !== 'object') return null;
  if (!['me', 'xia', 'yuan'].includes(item.speaker)) return null;
  const text = typeof item.text === 'string' ? item.text.slice(0, MAX) : '';
  if (!text.trim()) return null;
  return {
    id: typeof item.id === 'string' && item.id ? item.id.slice(0, 80) : `msg-${index}`,
    speaker: item.speaker,
    text,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : ''
  };
}

function normTask(item, index) {
  if (!item || typeof item !== 'object' || !['me', 'xia', 'yuan'].includes(item.assignee)) return null;
  const title = typeof item.title === 'string' ? item.title.slice(0, 120) : '';
  if (!title.trim()) return null;
  const duration = Number(item.duration);
  return {
    id: typeof item.id === 'string' && item.id ? item.id.slice(0, 80) : `task-${index}`,
    assignee: item.assignee,
    title,
    reason: typeof item.reason === 'string' ? item.reason.slice(0, 300) : '',
    deliverable: typeof item.deliverable === 'string' ? item.deliverable.slice(0, 160) : '',
    duration: Number.isFinite(duration) ? Math.max(0, Math.min(600, Math.round(duration))) : 0,
    dueAt: typeof item.dueAt === 'string' ? item.dueAt : ''
  };
}

function normResult(result) {
  if (!result || typeof result !== 'object') return null;
  const mode = result.mode === 'division' ? 'division' : result.mode === 'summary' ? 'summary' : '';
  if (!mode) return null;
  return {
    mode,
    source: modelMode(result.source),
    summary: typeof result.summary === 'string' ? result.summary.slice(0, 4000) : '',
    assignments: Array.isArray(result.assignments) ? result.assignments.map(normTask).filter(Boolean).slice(0, 6) : []
  };
}

function normGroup(payload) {
  return {
    joined: payload.joined === true,
    version: Number.isInteger(payload.version) ? payload.version : (data?.version || 0),
    messages: Array.isArray(payload.messages) ? payload.messages.map(normMsg).filter(Boolean).slice(-120) : [],
    result: normResult(payload.result)
  };
}

async function load() {
  status = 'loading';
  errorText = '';
  const my = ++seq;
  render();
  try {
    const payload = await request('GET');
    if (my !== seq) return;
    data = normGroup(payload);
    status = 'ready';
    fetched = true;
    lastMessageId = null;
  } catch (error) {
    if (my !== seq) return;
    status = 'error';
    fetched = false;
    errorText = messageOf(error);
  } finally {
    if (my === seq) render();
  }
}

function isConflict(error) {
  return error?.code === 'VERSION_CONFLICT';
}

async function post(action, text) {
  if (busy) return;
  busy = action;
  if (!data) {
    await load();
    if (!data) {
      busy = '';
      render();
      return;
    }
  }
  const my = ++seq;
  if (action === 'send') sentText = typeof text === 'string' ? text : '';
  render();
  try {
    const payload = await request('POST', { action, version: data.version, text });
    if (my !== seq) return;
    data = normGroup(payload);
    if (action === 'send') {
      data.result = null;
      clearOnRender = true;
    }
    if (action === 'join') say('已加入学习小组。小夏和阿远都是模拟同学。');
    if ((action === 'summary' || action === 'division') && data.result) say(`整理完成 · ${sourceLabel(data.result.source)}`);
  } catch (error) {
    if (my !== seq) return;
    if (isConflict(error)) {
      busy = '';
      say('讨论已有更新，正在载入最新内容，请再试一次。', true);
      await load();
      return;
    }
    say(messageOf(error), true);
  } finally {
    if (my === seq) {
      busy = '';
      render();
    }
  }
}

function submitDraft() {
  if (busy) return;
  const input = q('.gx-input', roots.group);
  if (!input) return;
  const text = input.value.trim();
  if (!text) { say('先写一句想讨论的内容。', true); return; }
  if (text.length > MAX) { say('一条发言最多 2000 字。', true); return; }
  post('send', text);
}
function q(selector, root) {
  return root ? root.querySelector(selector) : null;
}

export function initGroup(options) {
  if (options && typeof options === 'object') ctx = options;
  mount();
  syncDynamic();
  if (ctx && !fetched && status !== 'loading') load();
}

export function refreshGroup() {
  if (!ctx) return;
  mount();
  syncDynamic();
}

function mount() {
  const home = document.getElementById('group-home');
  const group = document.getElementById('group-root');
  if (home !== roots.home) {
    roots.home = home;
    if (home) {
      bind(home);
      renderHome();
    }
  }
  if (group !== roots.group) {
    roots.group = group;
    if (group) {
      bind(group);
      renderGroup();
    }
  }
}

function bind(root) {
  if (bound.has(root)) return;
  bound.add(root);
  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('keydown', onKeydown);
  root.addEventListener('input', onInput);
  root.addEventListener('compositionstart', onComposition);
  root.addEventListener('compositionend', onComposition);
}

function onComposition(event) {
  const input = event.target.closest?.('.gx-input');
  if (!input) return;
  if (event.type === 'compositionstart') input.dataset.composing = '1';
  else delete input.dataset.composing;
}
function onInput(event) {
  const input = event.target.closest?.('.gx-input');
  if (input) updateCount(input);
}
function onKeydown(event) {
  const input = event.target.closest?.('.gx-input');
  if (!input || event.key !== 'Enter' || event.shiftKey) return;
  if (event.isComposing || input.dataset.composing === '1') return;
  event.preventDefault();
  submitDraft();
}
function onSubmit(event) {
  if (!event.target.classList?.contains('gx-composer')) return;
  event.preventDefault();
  submitDraft();
}

function onClick(event) {
  const topic = event.target.closest?.('[data-gx-topic]');
  if (topic) {
    const input = q('.gx-input', roots.group);
    if (input) {
      input.value = topic.dataset.gxTopic || '';
      updateCount(input);
      input.focus();
    }
    return;
  }
  const target = event.target.closest?.('[data-gx-action]');
  if (!target || target.disabled) return;
  const action = target.dataset.gxAction;
  if (action === 'enter') {
    if (!fetched && status !== 'loading') load();
    try { ctx?.navigate?.('group'); } catch { /* 路由由 app.js 负责 */ }
  } else if (action === 'join') {
    post('join');
  } else if (action === 'retry') {
    fetched = false;
    load();
  } else if (action === 'summary' || action === 'division') {
    if (!data?.joined) { say('先加入小组，再整理讨论。', true); return; }
    if (!data.messages.length) { say('还没有发言，先说几句再整理。', true); return; }
    post(action);
  } else if (action === 'plan') {
    addTaskToPlans(target.dataset.gxId || '');
  } else if (action === 'plans') {
    ctx?.openGroupPlan?.(target.dataset.gxId);
  }
}

function assignments() {
  return data?.result?.mode === 'division' && data.result.assignments ? data.result.assignments : [];
}

function planStateOf(task) {
  const plans = stateOf()?.plans;
  if (!Array.isArray(plans)) return 'new';
  const hit = plans.find((plan) => plan && plan.id === task.id);
  if (!hit) return 'new';
  return hit.completed ? 'done' : 'added';
}

async function addTaskToPlans(id) {
  if (busy || status !== 'ready') return;
  const task = assignments().find((item) => item.id === id && item.assignee === 'me');
  if (!task || !ctx) return;
  if (planStateOf(task) !== 'new') {
    ctx.openGroupPlan(id);
    return;
  }
  busy = 'plan';
  syncDynamic();
  try {
    // 其他标签页可能已经继续讨论。保存前重读，避免把旧分工当成当前任务。
    const current = normGroup(await request('GET'));
    if (current.version !== data.version || current.result?.mode !== 'division' ||
        !current.result.assignments.some((item) => item.assignee === 'me' && item.id === id)) {
      data = current;
      busy = '';
      render();
      say('讨论已更新，请核对最新分工再加入计划。', true);
      return;
    }
    const ok = await ctx.addPlan(task);
    if (ok) say('已加入「我的计划」，可在计划页查看。');
    else say('未加入计划。请检查是否已添加，或计划已达 300 条。', true);
  } catch (error) {
    say(ctx.saveError(error), true);
  } finally {
    busy = '';
    syncDynamic();
  }
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}
function formatDue(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '未指定截止';
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

function render() {
  renderHome();
  renderGroup();
  syncDynamic();
}

function syncDynamic() {
  if (!ctx) return;
  const name = meName();
  const appearance = ctx.getAppearance();
  [roots.home, roots.group].forEach((root) => {
    if (!root) return;
    root.querySelectorAll('[data-gx-me-name]').forEach((node) => {
      if (node.textContent !== name) node.textContent = name;
    });
    root.querySelectorAll('trace-pal[data-gx-who="me"]').forEach((pal) => {
      pal.appearance = appearance;
    });
    root.querySelectorAll('[data-gx-home-progress]').forEach(fillHomeProgress);
    root.querySelectorAll('[data-gx-me-plan]').forEach(fillMePlan);
  });
  const cta = roots.home && q('[data-gx-cta]', roots.home);
  if (cta) cta.textContent = '进入学习小组';
  const meta = roots.home && q('[data-gx-home-meta]', roots.home);
  if (meta) meta.textContent = status === 'error' && !data ? '小组服务暂时连不上' : '好友私聊 · 多人讨论 · 模拟练习';
}

function renderHome() {
  const root = roots.home;
  if (!root) return;
  const card = h('section', 'gx-home-card');
  card.setAttribute('aria-labelledby', 'gx-home-title');
  const top = h('div', 'gx-home-top');
  const copy = h('div', 'gx-home-copy');
  const title = h('h2', 'gx-home-title', '学习小组');
  title.id = 'gx-home-title';
  copy.append(h('p', 'gx-kicker', 'STUDY GROUP'), title, h('p', 'gx-home-sub', '加好友一起讨论，或用模拟同学练习讲题'));
  const stack = h('div', 'gx-stack');
  stack.setAttribute('aria-hidden', 'true');
  ['xia', 'yuan', 'me'].forEach((who) => stack.append(face(who, 'sm')));
  top.append(copy, stack);
  const meta = h('p', 'gx-home-meta');
  meta.setAttribute('data-gx-home-meta', '');
  meta.textContent = status === 'error' && !data ? '小组服务暂时连不上' : '好友私聊 · 多人讨论 · 模拟练习';
  const progress = h('div', 'gx-home-progress');
  progress.setAttribute('data-gx-home-progress', '');
  const cta = h('button', 'gx-primary gx-enter');
  cta.type = 'button';
  cta.dataset.gxAction = 'enter';
  const label = h('span');
  label.setAttribute('data-gx-cta', '');
  label.textContent = '进入学习小组';
  cta.append(label, icon('arrow'));
  card.append(top, meta, progress, cta);
  root.replaceChildren(card);
  fillHomeProgress(progress);
}

function fillHomeProgress(node) {
  node.replaceChildren();
  if (status === 'error' && !data) {
    node.append(h('span', 'gx-mini', '小组服务暂不可用，稍后重试'));
    return;
  }
  if (!data) {
    node.append(h('span', 'gx-mini', '正在同步小组状态…'));
    return;
  }
  if (!data.joined) {
    node.append(h('span', 'gx-mini', '真人讨论用邀请码加入，模拟练习可以生成分工。'));
    return;
  }
  const tasks = assignments().filter((item) => item.assignee === 'me');
  if (!tasks.length) {
    node.append(h('span', 'gx-mini', '已在小组中 · 点「梳理个性化分工」看看你的任务'));
    return;
  }
  const states = tasks.map((task) => planStateOf(task));
  const done = states.filter((state) => state === 'done').length;
  const joinedCount = states.filter((state) => state !== 'new').length;
  const track = h('span', 'gx-track');
  const bar = h('i');
  bar.style.width = `${Math.round((done / tasks.length) * 100)}%`;
  track.append(bar);
  node.append(h('p', 'gx-home-line', `模拟分工 · 已完成 ${done} / ${tasks.length}`), track, h('span', 'gx-mini', `已加入计划 ${joinedCount} 项`));
}

function fillMePlan(node) {
  const task = assignments().find((item) => item.id === node.dataset.gxTask && item.assignee === 'me');
  node.replaceChildren();
  if (!task) return;
  const state = planStateOf(task);
  if (state === 'new') {
    const button = h('button', 'gx-primary gx-small');
    button.type = 'button';
    button.dataset.gxAction = 'plan';
    button.dataset.gxId = task.id;
    button.append(icon('check'), document.createTextNode(busy === 'plan' ? '正在保存…' : '确认加入我的计划'));
    if (busy) button.disabled = true;
    node.append(button, h('span', 'gx-mini', '会把标题、理由、交付物与截止时间写进计划'));
    return;
  }
  node.append(h('span', `gx-status gx-status--${state}`, state === 'done' ? '已完成' : '已加入'));
  const link = h('button', 'gx-quiet gx-small', '查看我的计划');
  link.type = 'button';
  link.dataset.gxAction = 'plans';
  link.dataset.gxId = task.id;
  node.append(link);
}

function nameNode(who, suffix) {
  if (who !== 'me') return h('strong', '', SPEAKERS[who].name);
  const node = h('strong');
  const mine = h('span');
  mine.setAttribute('data-gx-me-name', '');
  mine.textContent = meName();
  node.append(mine);
  if (suffix) node.append(document.createTextNode(suffix));
  return node;
}

function renderGroup() {
  const root = roots.group;
  if (!root) return;
  const scrollTop = q('.gx-tape', root)?.scrollTop ?? 0;
  const draft = captureDraft();
  const room = h('div', 'gx-room');
  room.append(roomHead());
  if (!data) {
    room.append(status === 'error' ? offlinePanel() : skeletonPanel());
  } else {
    const grid = h('div', 'gx-grid');
    grid.append(talkSection(), sideSection());
    room.append(grid);
  }
  root.replaceChildren(room);
  restoreDraft(room, draft);
  autoScroll(room, scrollTop);
}

function roomHead() {
  const head = h('header', 'gx-head');
  const copy = h('div', 'gx-head-copy');
  copy.append(
    h('p', 'gx-kicker', 'SIMULATED STUDY GROUP'),
    h('h2', 'gx-title', '学习小组'),
    h('p', 'gx-sub', '小夏把概念讲成生活例子，阿远动手验证每一步。两位都是模拟同学，回复由本地规则生成。')
  );
  const actions = h('div', 'gx-actions');
  const summary = h('button', 'gx-quiet');
  summary.type = 'button';
  summary.dataset.gxAction = 'summary';
  summary.append(icon('source'), document.createTextNode(busy === 'summary' ? '整理中…' : '总结对话'));
  const division = h('button', 'gx-primary');
  division.type = 'button';
  division.dataset.gxAction = 'division';
  division.append(icon('spark'), document.createTextNode(busy === 'division' ? '梳理中…' : '梳理个性化分工'));
  if (!data?.joined || busy) {
    summary.disabled = true;
    division.disabled = true;
  }
  actions.append(summary, division);
  head.append(copy, actions, peopleRow());
  return head;
}

function peopleRow() {
  const tags = { me: '提出真正的问题', xia: '概念与生活例子', yuan: '动手验证' };
  const row = h('div', 'gx-people');
  ['me', 'xia', 'yuan'].forEach((who) => {
    const person = h('div', `gx-person gx-person--${who}`);
    const copy = h('div', 'gx-person-copy');
    copy.append(nameNode(who), h('span', 'gx-mini', tags[who]));
    person.append(face(who, 'md'), copy, h('em', 'gx-badge', who === 'me' ? '本人' : '模拟同学'));
    row.append(person);
  });
  return row;
}

function talkSection() {
  const section = h('section', 'gx-talk');
  section.setAttribute('aria-label', '小组讨论');
  const bar = h('div', 'gx-talk-bar');
  bar.append(h('h3', 'gx-panel-title', '讨论区'), h('span', 'gx-mini', !data.joined ? '未加入前只预览场景' : `${data.messages.length} 条发言 · 仅本组可见`));
  section.append(bar);
  const tape = h('div', 'gx-tape');
  tape.setAttribute('aria-live', 'polite');
  if (!data.joined) tape.append(sceneCard());
  else if (!data.messages.length) tape.append(h('p', 'gx-empty', '还没有发言。可以先写一句今天遇到的问题，小夏和阿远会各接一句。'));
  else data.messages.forEach((message) => tape.append(msgNode(message)));
  section.append(tape, data.joined ? composer() : joinPanel());
  return section;
}

function msgNode(message) {
  const wrap = h('article', `gx-msg gx-msg--${message.speaker}`);
  const meta = h('div', 'gx-msg-meta');
  if (message.speaker !== 'me') meta.append(face(message.speaker, 'xs'));
  meta.append(nameNode(message.speaker));
  if (message.speaker !== 'me') meta.append(h('span', 'gx-badge', '模拟同学'));
  const time = formatTime(message.createdAt);
  if (time) meta.append(h('time', 'gx-time', time));
  wrap.append(meta, h('p', 'gx-bubble', message.text));
  return wrap;
}

function composer() {
  const form = h('form', 'gx-composer');
  const row = h('div', 'gx-compose-row');
  const input = h('textarea', 'gx-input');
  input.rows = 3;
  input.maxLength = MAX;
  input.placeholder = '写下想讨论的内容…（Enter 发送，Shift + Enter 换行）';
  input.setAttribute('aria-label', '小组发言');
  const send = h('button', 'gx-send');
  send.type = 'submit';
  send.append(icon('send'), document.createTextNode(busy === 'send' ? '发送中…' : '发送'));
  if (busy) send.disabled = true;
  row.append(input, send);
  const foot = h('div', 'gx-compose-foot');
  foot.append(h('span', 'gx-mini', '小夏与阿远的回复由本地规则模拟生成，不是真人在线。'), h('span', 'gx-count', `0 / ${MAX}`));
  const topics = h('div', 'gx-topics');
  topics.append(h('span', 'gx-mini', '推荐话题'));
  TOPICS.forEach((text) => {
    const chip = h('button', 'gx-chip', text);
    chip.type = 'button';
    chip.dataset.gxTopic = text;
    topics.append(chip);
  });
  form.append(row, foot, topics);
  return form;
}

function joinPanel() {
  const box = h('div', 'gx-join');
  const button = h('button', 'gx-primary gx-big', busy === 'join' ? '加入中…' : '加入学习小组');
  button.type = 'button';
  button.dataset.gxAction = 'join';
  if (busy) button.disabled = true;
  box.append(button, h('p', 'gx-mini', '加入后即可发言，也能把分工确认进「我的计划」。'));
  return box;
}

function sceneCard() {
  const card = h('div', 'gx-scene');
  card.append(h('p', 'gx-scene-lead', '这间学习室由三位成员组成，讨论会围绕你正在复习的知识点展开。'));
  ['xia', 'yuan', 'me'].forEach((who) => {
    const row = h('div', 'gx-scene-row');
    const copy = h('div', 'gx-person-copy');
    copy.append(nameNode(who, who === 'me' ? '（我）' : ''), h('span', 'gx-mini', ROLES[who]));
    row.append(face(who, 'sm'), copy);
    card.append(row);
  });
  card.append(h('p', 'gx-scene-note', '可见场景：先各自说一句今天学到什么，再决定是否需要总结与分工。两位模拟同学不会假装真人在线。'));
  return card;
}
function sideSection() {
  const side = h('aside', 'gx-side');
  side.setAttribute('aria-label', '总结与分工');
  side.append(resultPanel());
  if (data.result?.mode === 'division') side.append(taskPanel());
  side.append(h('p', 'gx-footnote', modeNote()));
  return side;
}

function resultPanel() {
  const panel = h('section', 'gx-panel');
  const head = h('div', 'gx-panel-head');
  head.append(h('h3', 'gx-panel-title', '整理结果'));
  if (data.result) head.append(h('span', `gx-src gx-src--${data.result.source}`, sourceLabel(data.result.source)));
  panel.append(head);
  if (!data.result) {
    panel.append(
      h('p', 'gx-empty', '还没有整理结果。点「总结对话」得到要点，或点「梳理个性化分工」查看三人的任务草稿。'),
      h('p', 'gx-mini', '整理只在点击时请求，不会自动反复调用。')
    );
  } else {
    panel.append(h('p', 'gx-summary', data.result.summary || '这次整理没有返回文字要点。'));
    if (data.result.mode === 'summary') panel.append(h('p', 'gx-mini', '这是对话要点总结，不等同于分工安排。'));
  }
  return panel;
}

function taskPanel() {
  const panel = h('section', 'gx-panel');
  const head = h('div', 'gx-panel-head');
  head.append(h('h3', 'gx-panel-title', '分工板'), h('span', 'gx-src gx-src--local', '模拟同学 2 人 · 仅草稿'));
  const list = h('div', 'gx-task-list');
  if (data.result.assignments.length) data.result.assignments.forEach((task) => list.append(taskCard(task)));
  else list.append(h('p', 'gx-empty', '这次没有返回可执行的分工。'));
  panel.append(head, list, h('p', 'gx-mini', '小夏与阿远的任务只是模拟草稿，不会通知任何真人。'));
  return panel;
}

function taskCard(task) {
  const mine = task.assignee === 'me';
  const card = h('article', `gx-task gx-task--${task.assignee}`);
  const head = h('div', 'gx-task-head');
  head.append(face(task.assignee, 'xs'), nameNode(task.assignee), h('span', mine ? 'gx-badge gx-badge--me' : 'gx-badge', mine ? '本人' : '模拟草稿'));
  card.append(head, h('h4', 'gx-task-title', task.title));
  if (task.reason) card.append(h('p', 'gx-task-reason', task.reason));
  const meta = h('dl', 'gx-task-meta');
  [['交付物', task.deliverable || '未写明'], ['时长', task.duration ? `约 ${task.duration} 分钟` : '未估时'], ['截止', formatDue(task.dueAt)]].forEach(([key, value]) => {
    const row = h('div');
    row.append(h('dt', '', key), h('dd', '', value));
    meta.append(row);
  });
  card.append(meta);
  if (mine) {
    const status = h('div', 'gx-me-plan');
    status.setAttribute('data-gx-me-plan', '');
    status.dataset.gxTask = task.id;
    card.append(status);
    fillMePlan(status);
  }
  return card;
}

function modeNote() {
  if (data.result) return `本次结果由${sourceLabel(data.result.source)}生成，只反映上方这段对话。`;
  const mode = modelMode(ctx?.getMode?.());
  return mode === 'local'
    ? '总结与分工由本地规则整理，近期对话不会发送至外部模型。'
    : '点击整理后会将近期对话发给' + modelName(mode) + '。以结果标明的来源为准。';
}

function skeletonPanel() {
  const box = h('div', 'gx-skeleton');
  box.setAttribute('aria-busy', 'true');
  box.append(h('p', 'gx-mini', '正在打开学习室…'));
  for (let i = 0; i < 3; i += 1) box.append(h('span', 'gx-skel'));
  return box;
}

function offlinePanel() {
  const box = h('div', 'gx-offline');
  box.append(h('h3', 'gx-panel-title', '学习室暂时进不去'), h('p', 'gx-empty', errorText || '小组服务没有响应。'));
  const retry = h('button', 'gx-primary', '重新连接');
  retry.type = 'button';
  retry.dataset.gxAction = 'retry';
  box.append(retry, h('p', 'gx-mini', '连不上服务时，不会生成任何本地假对话。'));
  return box;
}

function captureDraft() {
  const input = q('.gx-input', roots.group);
  if (!input) return null;
  return { value: input.value, focused: document.activeElement === input, start: input.selectionStart, end: input.selectionEnd };
}

function restoreDraft(room, draft) {
  const input = q('.gx-input', room);
  if (!input) { clearOnRender = false; return; }
  const sent = clearOnRender && draft?.value.trim() === sentText;
  clearOnRender = false;
  if (draft && !sent) {
    input.value = draft.value;
    if (draft.focused) {
      input.focus();
      try { input.setSelectionRange(draft.start, draft.end); } catch { /* 光标位置可能不受支持 */ }
    }
  }
  updateCount(input);
}

function updateCount(input) {
  const form = input.closest('.gx-composer');
  const count = form && q('.gx-count', form);
  if (count) count.textContent = `${input.value.length} / ${MAX}`;
}

function autoScroll(room, scrollTop) {
  const tape = q('.gx-tape', room);
  if (!tape || !data?.joined) return;
  // 对话仅保留最近 60 条，达到上限后使用末条消息判断是否收到新回复。
  const latest = data.messages.at(-1)?.id;
  tape.scrollTop = latest && latest !== lastMessageId ? tape.scrollHeight : scrollTop;
  lastMessageId = latest;
}
