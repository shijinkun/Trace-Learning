import { createPalDock } from './pal-dock.js';
import { bindChatKeys, renderConversation } from './pal-conversation.js';
import { createBlindBox } from './blind-box.js';
import { OUTFITS } from './outfit-catalog.js';
import { collectionOf, drawOutfit, changeOutfit, reviewReward, groupRewardIds } from './outfit-progress.js';
import { studyWeek, calendarMonday, meetsWeek, describeWeeks, classify, parseWeeks } from './schedule-time.js';
import { modelMode, modelName } from './model-modes.js';
import { createWorkspaceWriter } from './workspace-writer.js';
import { decodeState } from './learning-decode.js';
import { createPalController } from './pal-controller.js';
import { normalizePalRef, SAMPLE_REF } from './pal-model.js';
import { showStudyGroup } from './group-switch.js';
import { initGroup, refreshGroup } from './group-ui.js';

const STORAGE_KEY = 'trace-workbench-v1';
const ROUTES = ['home', 'group', 'review', 'plans', 'materials', 'schedule', 'wardrobe'];
const ROUTE_NAMES = {
  home: '伙伴主页', group: '学习小组', review: '主动复习', plans: '我的计划',
  materials: '学习资料', schedule: '我的课表', wardrobe: '伙伴衣橱'
};
let companion;
let boxes;
let selectedWeek = null;
const toggling = new Set();
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const COLOR_NAMES = { green: '草绿', orange: '杏橙', sage: '灰绿' };

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dialog = $('#app-dialog');
let state;
let bridge = null;
let aiMode = 'local';
let pendingQuestion = '';
let palDock;
const localWriter = createWorkspaceWriter({ localWrite: (snapshot) => localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)) });
let writer = localWriter;
let saveWarningShown = false;
let selectedMaterialId = null;
let selectedWeekday = new Date().getDay();
let planFilter = 'today';
let currentQuiz = null;
let quizSequence = 0;
let groupReady = false;

function makeId(prefix = 'trace') {
  const id = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${id}`;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function svgNode(tag, attributes = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
  return node;
}

function icon(name) {
  const svg = svgNode('svg', { 'aria-hidden': 'true' });
  const use = svgNode('use', { href: `#i-${name}` });
  svg.append(use);
  return svg;
}

function actionButton(text, iconName, className = 'secondary-button') {
  const button = element('button', className);
  button.type = 'button';
  if (iconName) button.append(icon(iconName));
  if (text) button.append(document.createTextNode(text));
  return button;
}

function iconButton(iconName, label, className = 'icon-button') {
  const button = element('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.append(icon(iconName));
  return button;
}

function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromKey(key) {
  const [year, month, day] = String(key).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

function shiftDate(key, amount) {
  const date = dateFromKey(key);
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}

function nowISO() {
  return new Date().toISOString();
}

function validDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  return dateKey(dateFromKey(value)) === value;
}

function cleanText(value, max = 500) {
  return typeof value === 'string' ? value.replace(/\u0000/g, '').slice(0, max) : '';
}

function cleanId(value) {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(value || '')) ? String(value) : makeId('restored');
}

function createSeedState() {
  const today = new Date();
  const weekday = today.getDay();
  const createdAt = nowISO();
  return {
    version: 1,
    profile: { nickname: '小满', outfit: 'none', unlockedOutfits: ['none'], companionId: SAMPLE_REF },
    courses: [
      { id: 'course-learning', name: '学习力 · 费曼与记忆', teacher: '自主练习', weekday, startTime: '19:30', duration: 45, color: 'green', createdAt },
      { id: 'course-biology', name: '生物 · 细胞的生活', teacher: '生命科学', weekday: (weekday + 1) % 7, startTime: '18:30', duration: 50, color: 'orange', createdAt },
      { id: 'course-reading', name: '语文 · 现代文阅读', teacher: '阅读与表达', weekday, startTime: '20:30', duration: 40, color: 'sage', createdAt }
    ],
    materials: [
      {
        id: 'mat-feynman', title: '费曼学习法与主动回忆', courseId: 'course-learning', source: 'sample', fileName: '', createdAt, updatedAt: createdAt,
        content: '费曼学习法是一种通过讲解来检验理解的学习方法。它的核心不是背诵别人的话，而是用自己的语言把知识讲清楚。\n费曼学习法通常包括四个步骤：选择一个概念，尝试向初学者讲解，发现薄弱处并回到资料补学，最后简化和类比。能够清楚指出不懂的地方，是有效学习的重要起点。\n主动回忆是指在合上资料后，努力从记忆中提取答案。与反复阅读相比，主动回忆更容易暴露遗忘和混淆，因此适合用于复习。\n间隔复习是把复习分散到多个时间点，而不是集中在一次完成。可以在当天、次日、三天后和一周后回忆同一内容，并根据作答情况调整间隔。'
      },
      {
        id: 'mat-cell', title: '细胞膜与细胞的生活', courseId: 'course-biology', source: 'sample', fileName: '', createdAt, updatedAt: createdAt,
        content: '细胞膜是包围在细胞表面的薄膜，具有保护细胞和控制物质进出的作用。细胞膜能让有用的物质进入细胞，也能阻止一些有害物质随意进入。\n细胞膜具有选择透过性，这种特性与细胞膜上的磷脂和蛋白质有关。细胞需要的营养物质可以通过细胞膜，细胞产生的废物也可以被排出。\n细胞质是细胞膜以内、细胞核以外的物质，许多生命活动在细胞质中进行。细胞核含有遗传物质，对细胞的生命活动起控制作用。'
      },
      {
        id: 'mat-reading', title: '现代文阅读：寻找段落依据', courseId: 'course-reading', source: 'sample', fileName: '', createdAt, updatedAt: createdAt,
        content: '概括段落大意时，可以先寻找段落中心句，再检查其他句子是否围绕它展开。中心句常出现在段首或段尾，但也可能隐藏在论述过程中。\n理解词语含义要联系上下文，不能只依赖词典里的第一个解释。可以观察词语前后的指代、转折和举例，判断它在当前语境中的具体意思。\n回答阅读题要有文本依据。先用自己的话组织答案，再回到原文核对关键词和逻辑关系，避免加入原文没有表达的观点。'
      }
    ],
    goals: [
      { id: 'goal-sample-1', text: '用自己的话讲一次费曼学习法', completed: false, createdAt, completedAt: null },
      { id: 'goal-sample-2', text: '完成一道资料依据题', completed: false, createdAt, completedAt: null },
      { id: 'goal-sample-3', text: '整理今天要用到的课程资料', completed: true, createdAt, completedAt: createdAt }
    ],
    plans: [
      {
        id: 'plan-sample-1', materialId: 'mat-feynman', courseId: 'course-learning',
        question: '费曼学习法通常包括哪四个步骤？',
        answer: '选择概念、向初学者讲解、发现薄弱处并回到资料补学，最后简化和类比。',
        evidence: '费曼学习法通常包括四个步骤：选择一个概念，尝试向初学者讲解，发现薄弱处并回到资料补学，最后简化和类比。',
        dueDate: dateKey(), completed: false, rewardClaimed: false, createdAt, completedAt: null
      },
      {
        id: 'plan-sample-2', materialId: 'mat-cell', courseId: 'course-biology',
        question: '细胞膜有什么作用？',
        answer: '保护细胞，并控制物质进出细胞。',
        evidence: '细胞膜是包围在细胞表面的薄膜，具有保护细胞和控制物质进出的作用。',
        dueDate: shiftDate(dateKey(), 1), completed: false, rewardClaimed: false, createdAt, completedAt: null
      }
    ],
    chats: []
  };
}

function normalizeState(raw) {
  const seed = createSeedState();
  if (!raw || typeof raw !== 'object') return seed;
  const stringArray = (value) => Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
  const unlocked = [...new Set(['none', ...stringArray(raw.profile?.unlockedOutfits).filter((id) => OUTFITS.some((item) => item.id === id))])];
  const savedOutfit = OUTFITS.some((item) => item.id === raw.profile?.outfit) && unlocked.includes(raw.profile.outfit) ? raw.profile.outfit : 'none';
  const normalizeDate = (value, fallback) => validDateKey(value) ? value : fallback;
  const normalizeISO = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : nowISO();
  return {
    version: 1,
    profile: {
      nickname: cleanText(raw.profile?.nickname, 12).trim() || '同学',
      outfit: savedOutfit,
      claimedGroupIds: groupRewardIds(raw.profile, raw.plans),
      boxCredits: collectionOf({ ...raw.profile, unlockedOutfits: unlocked }).available,
      termMonday: validDateKey(raw.profile?.termMonday) ? raw.profile.termMonday : '',
      unlockedOutfits: unlocked,
      companionId: normalizePalRef(raw.profile?.companionId)
    },
    courses: Array.isArray(raw.courses) ? raw.courses.slice(0, 500).map((course) => ({
      id: cleanId(course?.id), name: cleanText(course?.name, 160).trim() || '未命名课程',
      teacher: cleanText(course?.teacher, 100).trim(),
      location: cleanText(course?.location, 160).trim(),
      weeks: Array.isArray(course?.weeks) ? [...new Set(course.weeks.filter(n => Number.isInteger(n) && n >= 1 && n <= 53))].sort((a,b) => a-b) : [],
      weekday: Number.isInteger(course?.weekday) && course.weekday >= 0 && course.weekday <= 6 ? course.weekday : new Date().getDay(),
      startTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(course?.startTime) ? course.startTime : '19:00',
      duration: Math.min(300, Math.max(10, Math.round(Number(course?.duration)) || 40)),
      color: Object.hasOwn(COLOR_NAMES, course?.color) ? course.color : 'green', createdAt: normalizeISO(course?.createdAt)
    })) : seed.courses,
    materials: Array.isArray(raw.materials) ? raw.materials.slice(0, 200).map((material) => ({
      id: cleanId(material?.id), title: cleanText(material?.title, 100).trim() || '未命名资料',
      courseId: cleanText(material?.courseId, 100), content: cleanText(material?.content, 100000),
      source: ['sample', 'paste', 'file', 'remote'].includes(material?.source) ? material.source : 'paste',
      fileName: cleanText(material?.fileName, 160), createdAt: normalizeISO(material?.createdAt), updatedAt: normalizeISO(material?.updatedAt)
    })).filter((material) => material.content.trim()) : seed.materials,
    goals: Array.isArray(raw.goals) ? raw.goals.slice(0, 100).map((goal) => ({
      id: cleanId(goal?.id), text: cleanText(goal?.text, 60).trim() || '一个小目标', completed: Boolean(goal?.completed),
      createdAt: normalizeISO(goal?.createdAt), completedAt: goal?.completedAt ? normalizeISO(goal.completedAt) : null
    })) : seed.goals,
    plans: Array.isArray(raw.plans) ? raw.plans.slice(0, 300).map((plan) => ({
      id: cleanId(plan?.id), materialId: cleanText(plan?.materialId, 100), courseId: cleanText(plan?.courseId, 100),
      question: cleanText(plan?.question, 200).trim() || '再回忆一次这条内容',
      answer: cleanText(plan?.answer, 5000), evidence: cleanText(plan?.evidence, 5000),
      dueDate: normalizeDate(plan?.dueDate, dateKey()), completed: Boolean(plan?.completed),
      dueAt: typeof plan?.dueAt === 'string' && Number.isFinite(Date.parse(plan.dueAt)) ? plan.dueAt : undefined,
      rewardClaimed: Boolean(plan?.rewardClaimed || plan?.completed),
      estimatedMinutes: Math.min(1440, Math.max(0, Math.round(Number(plan?.estimatedMinutes)) || 0)),
      createdAt: normalizeISO(plan?.createdAt), completedAt: plan?.completedAt ? normalizeISO(plan.completedAt) : null
    })) : seed.plans,
    chats: Array.isArray(raw.chats) ? raw.chats.slice(-40).map((chat) => ({
      id: cleanId(chat?.id), question: cleanText(chat?.question, 300), createdAt: normalizeISO(chat?.createdAt),
      mode: modelMode(chat?.mode),
      answer: cleanText(chat?.answer, 8000),
      results: Array.isArray(chat?.results) ? chat.results.slice(0, 5).map((result) => ({
        materialId: cleanText(result?.materialId, 100), title: cleanText(result?.title, 100),
        excerpt: cleanText(result?.excerpt, 2000), startOffset: Math.max(0, Math.round(Number(result?.startOffset)) || 0),
        endOffset: Math.max(0, Math.round(Number(result?.endOffset)) || 0)
      })) : []
    })) : []
  };
}

function readLocalState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? normalizeState(JSON.parse(saved)) : createSeedState();
  } catch {
    return createSeedState();
  }
}

function queueSave(change) {
  return writer.enqueue(change).then((result) => {
    if (saveWarningShown && result !== false) {
      saveWarningShown = false;
      updateModeBadge();
    }
    return result;
  });
}

async function commitReference(ref) {
  try {
    await queueSave(async (write) => {
      const profile = { ...state.profile, companionId: ref };
      await write({ ...state, profile });
      state.profile.companionId = ref;
    });
  } catch (error) {
    throw new Error(saveError(error));
  }
}

function saveError(error) {
  if (error?.status === 413) return '工作区保存请求超过 8 MiB。请减少本次导入量或整理已有资料。';
  if (error?.status === 409) return '其他页面已更新学习记录。请先保留未保存的内容，再刷新重试。';
  if (error?.name === 'QuotaExceededError') return '浏览器存储空间不足，请减少导入量或连接数据服务。';
  return error?.userMessage || '暂时无法保存，请检查数据服务后重试。';
}

function persist() {
  flushSave().catch((error) => {
    saveWarningShown = true;
    $('#connection-mode').textContent = '更改暂未保存';
    showToast(saveError(error), true);
  });
}

function flushSave() {
  return queueSave((write) => write(state));
}

function updateModeBadge() {
  if (saveWarningShown) return;
  if (!bridge) {
    $('#connection-mode').textContent = '本地学习模式';
    return;
  }
  $('#connection-mode').textContent = `已连接 · ${modelName(aiMode)}`;
}

function showToast(message, isError = false) {
  const toast = element('div', `toast${isError ? ' error' : ''}`);
  toast.append(icon(isError ? 'close' : 'check'), element('span', '', message));
  $('#toast-region').append(toast);
  window.setTimeout(() => {
    toast.classList.add('leaving');
    window.setTimeout(() => toast.remove(), 220);
  }, 3200);
}

function courseById(id) {
  return state.courses.find((course) => course.id === id);
}

function materialById(id) {
  return state.materials.find((material) => id && material.id === id);
}

function courseName(id) {
  return courseById(id)?.name || '未分类资料';
}

function completedReviewCount() {
  return state.plans.filter(plan => plan.rewardClaimed).length;
}

function setPal(pal, { mood = 'idle', outfit = state.profile.outfit, size } = {}) {
  if (!pal) return;
  pal.setAttribute('mood', mood);
  pal.setAttribute('outfit', outfit);
  if (size) pal.setAttribute('size', String(size));
  pal.appearance = companion.appearance();
}

function renderProfile() {
  $('#sidebar-name').textContent = state.profile.nickname;
  $$('#greeting-name').forEach((node) => { node.textContent = state.profile.nickname; });
  const { unlocked, available } = collectionOf(state.profile);
  $('#growth-label').textContent = unlocked.length + ' / ' + OUTFITS.length;
  $('#growth-bar').style.width = (100 * unlocked.length / OUTFITS.length) + '%';
  $('#growth-stage').textContent = available ? '盲盒待拆 · ' + available : '装扮收藏';
  $('#growth-progress').setAttribute('aria-valuenow', String(unlocked.length));
  companion.sync();
  $('#ask-title').textContent = '和' + companion.appearance().name + '聊聊';
  refreshGroup();
}

function renderHome() {
  const today = dateKey();
  const duePlans = state.plans.filter((plan) => !plan.completed && plan.dueDate <= today);
  $('#review-nav-count').textContent = String(duePlans.length);
  $('#hero-review-meta').textContent = duePlans.length ? `今天有 ${duePlans.length} 项复习在等你，也可以自由出题` : '今天，从一道小题开始';
  renderHomeSchedule();
  renderGoals();
  renderHarvest();
  renderRecentMaterials();
}

function renderHomeSchedule() {
  const container = $('#home-course-list');
  container.replaceChildren();
  const courses = state.courses.filter((course) => course.weekday === new Date().getDay() && meetsWeek(course, studyWeek(state.profile.termMonday))).sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (!courses.length) {
    const empty = emptyState('calendar', '今天没有排课', '可以添加一门课，也可以自由翻阅资料。', true);
    const button = actionButton('添加课程', 'plus', 'text-button');
    button.addEventListener('click', () => openCourseDialog());
    empty.append(button);
    container.append(empty);
    return;
  }
  courses.forEach((course) => {
    const row = element('div', 'home-course-row');
    const endTime = addMinutes(course.startTime, course.duration);
    const clock = element('span', 'home-course-time', `${course.startTime}–`);
    if (endTime.startsWith('次日')) clock.append(element('br'));
    clock.append(endTime);
    row.append(clock);
    row.append(element('i', `course-dot ${course.color === 'green' ? '' : course.color}`.trim()));
    const copy = element('div', 'home-course-copy');
    const related = state.materials.filter((material) => material.courseId === course.id).length;
    copy.append(element('strong', '', course.name), element('small', '', `${course.location || course.teacher || '自主学习'} · ${related} 份相关资料`));
    row.append(copy);
    const relatedMaterial = state.materials.find((material) => material.courseId === course.id);
    const button = actionButton(relatedMaterial ? '开始学习' : '添资料', 'chevron', 'row-action');
    button.addEventListener('click', () => {
      if (relatedMaterial) {
        selectedMaterialId = relatedMaterial.id;
        navigate('materials');
      } else {
        openMaterialDialog(course.id);
      }
    });
    row.append(button);
    container.append(row);
  });
}

function renderGoals() {
  const container = $('#goal-list');
  container.replaceChildren();
  const completed = state.goals.filter((goal) => goal.completed).length;
  $('#goal-count').textContent = `${completed} / ${state.goals.length}`;
  if (!state.goals.length) {
    container.append(element('p', 'rail-footnote', '还没有小目标，从一件小事写起吧。'));
    return;
  }
  state.goals.forEach((goal) => {
    const row = element('div', `goal-item${goal.completed ? ' completed' : ''}`);
    const check = iconButton('check', goal.completed ? `将“${goal.text}”恢复为未完成` : `完成“${goal.text}”`, `check-button${goal.completed ? ' checked' : ''}`);
    check.setAttribute('aria-pressed', String(goal.completed));
    check.addEventListener('click', () => {
      goal.completed = !goal.completed;
      goal.completedAt = goal.completed ? nowISO() : null;
      persist();
      renderGoals();
      renderHarvest();
      if (goal.completed) {
        showToast('小目标完成，今天又向前了一点。');
      }
    });
    row.append(check, element('span', 'goal-text', goal.text));
    const remove = iconButton('trash', `删除目标：${goal.text}`, 'delete-quiet');
    remove.addEventListener('click', () => {
      state.goals = state.goals.filter((item) => item.id !== goal.id);
      persist();
      renderGoals();
      renderHarvest();
      showToast('小目标已删除。');
    });
    row.append(remove);
    container.append(row);
  });
}

function renderHarvest() {
  const container = $('#harvest-content');
  container.replaceChildren();
  const today = dateKey();
  const dailyPlans = state.plans.filter((plan) => plan.dueDate <= today || plan.completedAt?.slice(0, 10) === today);
  const total = state.goals.length + dailyPlans.length;
  const complete = state.goals.filter((goal) => goal.completed).length + dailyPlans.filter((plan) => plan.completed).length;
  const ratio = total ? complete / total : 0;
  const main = element('div', 'harvest-main');
  const number = element('div', 'harvest-number');
  const ring = svgNode('svg', { viewBox: '0 0 90 90', 'aria-hidden': 'true' });
  ring.append(svgNode('circle', { class: 'ring-bg', cx: 45, cy: 45, r: 40 }));
  const value = svgNode('circle', { class: 'ring-value', cx: 45, cy: 45, r: 40, 'stroke-dasharray': '251.33', 'stroke-dashoffset': String(251.33 * (1 - ratio)) });
  ring.append(value);
  number.append(ring, element('strong', '', complete), element('small', '', '今日完成'));
  const copy = element('div', 'harvest-copy');
  copy.append(element('strong', '', complete ? `收获 ${complete} 片新叶` : '等待第一片新叶'), element('p', '', total ? `今日共有 ${total} 件小事\n完成一点，就很了不起。` : '写个小目标，开始今天的手账。'));
  main.append(number, copy);
  const mini = element('div', 'harvest-mini');
  const entries = [
    [state.materials.length, '学习资料'],
    [completedReviewCount(), '复习成长'],
    [collectionOf(state.profile).unlocked.length, '已收集装扮']
  ];
  entries.forEach(([amount, label]) => {
    const item = element('div');
    item.append(element('strong', '', amount), element('span', '', label));
    mini.append(item);
  });
  container.append(main, mini);
}

function renderRecentMaterials() {
  const container = $('#recent-materials');
  container.replaceChildren();
  const materials = [...state.materials].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
  if (!materials.length) {
    container.append(element('p', 'rail-footnote', '粘贴一份资料，就能开始检索。'));
    return;
  }
  materials.forEach((material) => {
    const button = element('button', 'recent-item');
    button.type = 'button';
    const iconWrap = element('span', 'recent-icon');
    iconWrap.append(icon('source'));
    const copy = element('span', 'recent-copy');
    copy.append(element('strong', '', material.title), element('small', '', `${courseName(material.courseId)} · ${material.content.length} 字`));
    button.append(iconWrap, copy, icon('chevron'));
    button.addEventListener('click', () => {
      selectedMaterialId = material.id;
      navigate('materials');
    });
    container.append(button);
  });
}

function emptyState(iconName, title, description, compact = false) {
  const empty = element('div', `empty-state${compact ? ' compact' : ''}`);
  empty.append(icon(iconName), element('h3', '', title), element('p', '', description));
  return empty;
}

function fillSelect(select, entries, selected, emptyLabel = '暂无可选项') {
  const previous = selected ?? select.value;
  select.replaceChildren();
  if (!entries.length) {
    select.append(new Option(emptyLabel, ''));
    select.disabled = true;
    return;
  }
  entries.forEach(({ value, label }) => select.append(new Option(label, value)));
  select.disabled = false;
  select.value = entries.some((entry) => entry.value === previous) ? previous : entries[0].value;
}

function renderMaterialOptions() {
  const materialEntries = state.materials.map((material) => ({ value: material.id, label: material.title }));
  fillSelect($('#ask-material'), [{ value: 'all', label: materialEntries.length ? '自动参考相关资料' : '直接对话' }, ...materialEntries], $('#ask-material').value);
  fillSelect($('#review-material'), materialEntries, currentQuiz?.materialId || $('#review-material').value, '请先添加学习资料');
  fillSelect($('#material-course-filter'), [{ value: 'all', label: '全部课程' }, ...state.courses.map((course) => ({ value: course.id, label: course.name }))], $('#material-course-filter').value);
  $('#ask-material').disabled = !state.materials.length;
  $('#new-quiz').disabled = !state.materials.length;
}

function splitPassages(content) {
  const passages = [];
  const pattern = /[^。！？!?；;\n]+[。！？!?；;]?/g;
  let match;
  while ((match = pattern.exec(content)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (trimmed.length >= 8) {
      const leading = raw.length - raw.trimStart().length;
      passages.push({ text: trimmed, startOffset: match.index + leading, endOffset: match.index + leading + trimmed.length });
    }
  }
  return passages;
}

function normalizeForSearch(value) {
  return String(value).toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

function searchTerms(question) {
  const clean = normalizeForSearch(question)
    .replace(/什么是|是什么|什么意思|的意思|请问|怎样|怎么|如何|为什么|哪些|有什么|告诉我|介绍一下|可以|一下/g, '');
  const terms = new Set();
  if (clean.length >= 2) terms.add(clean);
  const latin = clean.match(/[a-z0-9]{2,}/g) || [];
  latin.forEach((term) => terms.add(term));
  const chinese = clean.replace(/[a-z0-9]/g, '');
  for (const size of [6, 5, 4, 3, 2]) {
    for (let index = 0; index <= chinese.length - size; index += 1) {
      terms.add(chinese.slice(index, index + size));
    }
  }
  return [...terms].filter((term) => term.length >= 2 && !['学习', '资料', '内容', '作用', '方法', '一下', '我们'].includes(term));
}

function retrieve(question, scope = 'all') {
  const terms = searchTerms(question);
  const candidates = state.materials.filter((material) => scope === 'all' || material.id === scope);
  const results = [];
  candidates.forEach((material) => {
    splitPassages(material.content).forEach((passage) => {
      const normalized = normalizeForSearch(passage.text);
      let score = 0;
      let hits = 0;
      terms.forEach((term) => {
        if (normalized.includes(term)) {
          hits += 1;
          score += Math.min(term.length * term.length, 30);
        }
      });
      if (hits && (score >= 8 || terms.some((term) => term.length >= 4 && normalized.includes(term)))) {
        results.push({ materialId: material.id, title: material.title, excerpt: passage.text, startOffset: passage.startOffset, endOffset: passage.endOffset, score });
      }
    });
  });
  return results.sort((a, b) => b.score - a.score).slice(0, 3).map(({ score, ...result }) => result);
}

function conversationView() {
  return {
    chats: state.chats, appearance: companion.appearance(), outfit: state.profile.outfit,
    openSource: openSourceDialog, pending: pendingQuestion, mode: aiMode,
    materials: state.materials.map(({id, title}) => ({ id, title }))
  };
}

function renderChats(follow = false) {
  const feed = $('#chat-list');
  const previousTop = feed.scrollTop;
  const atEnd = feed.scrollHeight - feed.clientHeight - previousTop <= 8;
  renderConversation(feed, conversationView());
  $('.ask-section .question-chips').hidden = Boolean(pendingQuestion || state.chats.length);
  feed.scrollTop = follow || atEnd ? feed.scrollHeight : previousTop;
  palDock?.sync();
}

function localChat(question, scope, fallback = false) {
  const results = retrieve(question, scope);
  let answer = '';
  if (!results.length) {
    if (/计划|复习|安排|学不动|没动力/.test(question)) {
      answer = '先试试 15 分钟。用 2 分钟选一个小目标，接着专注做 10 分钟，最后 3 分钟合上笔记，说说自己学到了什么。';
    } else if (/你好|在吗|嗨|哈[喽啰]|hello|^hi[！!。. ]*$/i.test(question)) {
      answer = '我在。今天过得怎么样？也可以和我一起想想接下来先做什么。';
    } else {
      answer = '现在只能提供简单的本地建议。我还答不了这个问题，可以等在线服务恢复后再试。';
    }
  }
  return {
    id: makeId('chat'), question, createdAt: nowISO(),
    mode: 'local', answer, results, fallback
  };
}

function replyChat(question, reply, threadId, scope) {
  if (typeof reply?.answer !== 'string' || !reply.answer.trim()) throw new Error('回答为空');
  const sources = Array.isArray(reply?.sources) ? reply.sources.slice(0, 5) : [];
  return {
    id: threadId, question, createdAt: nowISO(),
    mode: modelMode(reply?.mode),
    answer: typeof reply?.answer === 'string' ? reply.answer.slice(0, 8000) : '',
    results: sources.filter((item) => {
      if (!item || !item.materialId || (scope && scope !== 'all' && scope !== item.materialId)) return false;
      const material = materialById(item.materialId);
      return material && typeof item.quote === 'string' && item.quote.trim() &&
        Number.isInteger(item.start) && Number.isInteger(item.end) &&
        item.start >= 0 && item.end <= material.content.length &&
        material.content.slice(item.start, item.end) === item.quote;
    })
      .map((item) => ({
        materialId: cleanText(item.materialId, 100), title: cleanText(materialById(item.materialId).title, 100),
        excerpt: cleanText(item.quote, 2000),
        startOffset: Math.max(0, Math.round(Number(item.start)) || 0),
        endOffset: Math.max(0, Math.round(Number(item.end)) || 0)
      }))
  };
}

function handleAsk(event) {
  event.preventDefault();
  return askWithPal($('#ask-input'), $('#ask-material').value);
}

async function askWithPal(input, scope) {
  const onHome = input === $('#ask-input');
  const question = input.value.trim();
  if (!question) return;
  if (!state.materials.length) scope = 'all';
  if (pendingQuestion) {
    showToast('上一个提问还在处理，请稍候再问。');
    return;
  }
  pendingQuestion = question;
  input.value = '';
  input.focus({ preventScroll: true });
  renderChats(true);
  if (onHome) input.form.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  const sendButton = $('#ask-form .send-button');
  if (sendButton) sendButton.disabled = true;
  try {
    let chat;
    if (bridge?.ask) {
      const threadId = makeId('chat');
      try {
        await flushSave();
        chat = replyChat(question, await bridge.ask(question, threadId, scope, aiMode), threadId, scope);
      } catch {
        chat = localChat(question, scope, true);
        showToast('在线服务暂时不可用，已切换到本地模式。', true);
      }
    } else {
      chat = localChat(question, scope);
    }
    state.chats.push(chat);
    state.chats = state.chats.slice(-40);
    persist();
  } finally {
    pendingQuestion = '';
    renderChats();
    if (sendButton) sendButton.disabled = false;
  }
}

function extractKeywords(text) {
  const simplified = text.replace(/[“”「」『』《》〈〉（）()\[\]]/g, '');
  const pieces = simplified.split(/[，。！？；：、,.!?;:\n]|是什么|是一种|是指|指的是|通常|包括|具有|可以|能够|需要|通过|根据|因为|所以|但是|而且|以及|或者|一个|一种|自己的|自己|我们|他们|进行|最后|首先|其次|之后|不是|而是|就是|的|和|与|或|及|在|向|把|被|从|有|为|是|来/);
  const ignored = new Set(['学习', '方法', '内容', '作用', '东西', '地方', '这个', '那个', '我们', '它们', '一些', '重要', '相关']);
  const keywords = [];
  pieces.map((piece) => piece.trim()).filter((piece) => piece.length >= 2).forEach((piece) => {
    if (piece.length <= 8) {
      keywords.push(piece);
    } else {
      keywords.push(piece.slice(0, 6));
      if (piece.length > 12) keywords.push(piece.slice(-6));
    }
  });
  return [...new Set(keywords)].filter((word) => !ignored.has(word) && /[\u4e00-\u9fa5a-zA-Z0-9]/.test(word)).slice(0, 6);
}

function buildQuiz(material, passage) {
  const raw = passage.text;
  let question;
  let answer = raw;
  let keywords;
  const definition = raw.match(/^(.{2,20}?)是(?:一种|指|指的是)?/);
  const inclusion = raw.match(/^(.{2,24}?)(?:通常)?包括/);
  const capability = raw.match(/^(.{2,20}?)具有/);
  if (definition) {
    const term = definition[1].trim();
    question = `根据《${material.title}》，「${term}」指的是什么？请写出资料中的关键含义。`;
    keywords = [...new Set([term, ...extractKeywords(raw)])];
  } else if (inclusion) {
    const term = inclusion[1].trim();
    question = `根据《${material.title}》，${term}包括哪些内容？`;
    keywords = extractKeywords(raw);
  } else if (capability) {
    const term = capability[1].trim();
    question = `根据《${material.title}》，${term}具有哪些特点或作用？`;
    keywords = [...new Set([term, ...extractKeywords(raw)])];
  } else {
    const candidates = extractKeywords(raw).sort((a, b) => b.length - a.length);
    const focus = candidates.find((word) => word.length >= 3 && word.length <= 10) || raw.slice(0, 4);
    question = `根据《${material.title}》，补全这句话：\n${raw.replace(focus, '＿＿＿＿')}`;
    answer = focus;
    keywords = [focus];
  }
  return {
    id: makeId('quiz'), materialId: material.id, question, answer, evidence: raw,
    startOffset: passage.startOffset, endOffset: passage.endOffset,
    keywords: keywords.slice(0, 6), submitted: false, userAnswer: '', matched: [], missed: [], planId: null
  };
}

function createQuiz(materialId, advance = false) {
  const material = materialById(materialId) || state.materials[0];
  if (!material) return null;
  const passages = splitPassages(material.content);
  if (!passages.length) return null;
  const previous = currentQuiz?.materialId === material.id ? currentQuiz : null;
  if (advance) quizSequence += 1;
  const index = previous ? (passages.findIndex((item) => item.startOffset === previous.startOffset) + 1 + passages.length) % passages.length : quizSequence % passages.length;
  return buildQuiz(material, passages[index]);
}

function renderReview() {
  const container = $('#quiz-container');
  container.replaceChildren();
  if (!state.materials.length) {
    currentQuiz = null;
    const empty = emptyState('book', '先放一份资料在学习桌上', '添加 TXT、MD 或粘贴文字后，就能从真实原文生成一道依据题。');
    const add = actionButton('添加学习资料', 'plus', 'primary-button');
    add.addEventListener('click', () => openMaterialDialog());
    empty.append(add);
    container.append(empty);
    return;
  }
  if (!currentQuiz || !materialById(currentQuiz.materialId)) {
    currentQuiz = createQuiz($('#review-material').value || state.materials[0].id);
  }
  if (!currentQuiz) {
    container.append(emptyState('source', '这份资料还缺少可出题的句子', '可以添加包含完整句子的文字内容，再试一次。'));
    return;
  }
  $('#review-material').value = currentQuiz.materialId;
  const material = materialById(currentQuiz.materialId);
  const layout = element('div', 'quiz-layout');
  const paper = element('article', 'quiz-paper');
  const label = element('div', 'quiz-label');
  label.append(element('span', '', '依据回忆题 · 本地规则'), element('span', '', `关键词核对 ${currentQuiz.keywords.length} 项`));
  paper.append(label, element('h2', 'quiz-question', currentQuiz.question));
  if (!currentQuiz.submitted) {
    const form = element('form');
    const answerField = element('div', 'answer-field');
    const textarea = element('textarea');
    textarea.required = true;
    textarea.maxLength = 1000;
    textarea.placeholder = '先不看原文，写下你记得的内容……';
    textarea.value = currentQuiz.userAnswer;
    textarea.setAttribute('aria-label', '你的答案');
    answerField.append(textarea, element('small', '', '作答后会显示真实原文与关键词命中情况，不进行模型评分。'));
    const actions = element('div', 'quiz-actions');
    const submit = actionButton('核对答案', 'check', 'primary-button');
    submit.type = 'submit';
    const retry = actionButton('换一道', 'review', 'text-button');
    retry.addEventListener('click', () => {
      currentQuiz = createQuiz(currentQuiz.materialId, true);
      renderReview();
    });
    actions.append(submit, retry);
    form.append(answerField, actions);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const userAnswer = textarea.value.trim();
      if (!userAnswer) {
        showToast('先写下一点记得的内容吧。', true);
        textarea.focus();
        return;
      }
      currentQuiz.userAnswer = userAnswer;
      const normalizedAnswer = normalizeForSearch(userAnswer);
      currentQuiz.matched = currentQuiz.keywords.filter((word) => normalizedAnswer.includes(normalizeForSearch(word)));
      currentQuiz.missed = currentQuiz.keywords.filter((word) => !currentQuiz.matched.includes(word));
      currentQuiz.submitted = true;
      renderReview();
    });
    paper.append(form);
  } else {
    const answerBlock = element('div', 'answer-field');
    const userText = element('textarea');
    userText.value = currentQuiz.userAnswer;
    userText.readOnly = true;
    userText.setAttribute('aria-label', '你刚才的答案');
    answerBlock.append(userText);
    paper.append(answerBlock);
    const ratio = currentQuiz.matched.length / Math.max(currentQuiz.keywords.length, 1);
    const feedback = element('section', `feedback${ratio < .7 ? ' needs-review' : ''}`);
    const heading = element('div', 'feedback-heading');
    heading.append(icon(ratio >= .7 ? 'spark' : 'leaf'), element('strong', '', ratio >= .7 ? '关键依据找得很准' : ratio >= .4 ? '已经抓住一部分，再对照原文' : '没关系，依据就在这里'));
    feedback.append(heading);
    feedback.append(element('p', '', `你的答案命中 ${currentQuiz.matched.length} / ${currentQuiz.keywords.length} 个本地提取关键词。这个结果仅供回忆自查，不代表模型对理解程度的判断。`));
    const keywordList = element('div', 'keyword-list');
    currentQuiz.keywords.forEach((word) => keywordList.append(element('span', `keyword${currentQuiz.missed.includes(word) ? ' missed' : ''}`, `${currentQuiz.missed.includes(word) ? '再看：' : '已想到：'}${word}`)));
    feedback.append(keywordList);
    const evidence = element('div', 'evidence');
    evidence.append(element('span', 'evidence-label', `原文依据 · 《${material.title}》`), element('p', '', currentQuiz.evidence));
    const source = actionButton('查看完整原文', 'source', 'row-action');
    source.addEventListener('click', () => openSourceDialog({ materialId: material.id, title: material.title, excerpt: currentQuiz.evidence, startOffset: currentQuiz.startOffset }));
    evidence.append(source);
    feedback.append(evidence);
    const actions = element('div', 'quiz-actions');
    const addPlan = actionButton(currentQuiz.planId ? '已加入复习计划' : '编辑并加入复习计划', currentQuiz.planId ? 'check' : 'plan', 'primary-button');
    addPlan.disabled = Boolean(currentQuiz.planId);
    addPlan.addEventListener('click', () => openPlanDialog(null, currentQuiz));
    const retry = actionButton('再答一次', 'review', 'secondary-button');
    retry.addEventListener('click', () => {
      currentQuiz.submitted = false;
      currentQuiz.userAnswer = '';
      renderReview();
    });
    const next = actionButton('再出一题', 'arrow', 'text-button');
    next.addEventListener('click', () => {
      currentQuiz = createQuiz(currentQuiz.materialId, true);
      renderReview();
    });
    actions.append(addPlan, retry, next);
    feedback.append(actions);
    paper.append(feedback);
  }
  paper.append(element('p', 'quiz-source-note', `题目来源：${material.title} · 第 ${currentQuiz.startOffset + 1} 字附近。换题只会切换资料中的真实句子。`));
  const aside = element('aside', 'quiz-aside');
  const asideHeading = element('div');
  asideHeading.append(element('h2', '', '给回忆留一点空白'), element('p', '', '主动想起的过程，比立即看见答案更重要。'));
  const steps = element('ol', 'recall-steps');
  ['合上资料，先独立作答', '对照原句，找出遗漏依据', '编辑题目，安排下次重逢'].forEach((text) => steps.append(element('li', '', text)));
  aside.append(asideHeading, steps, element('div', 'recall-tip', '“说不清楚的地方，正是下一次学习的入口。”'));
  layout.append(paper, aside);
  container.append(layout);
}

function addMinutes(time, minutes) {
  const [hour, minute] = time.split(':').map(Number);
  const end = hour * 60 + minute + Number(minutes);
  const total = end % 1440;
  return `${end >= 1440 ? '次日 ' : ''}${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function renderPlans() {
  $$('#plan-filters button').forEach((button) => button.classList.toggle('active', button.dataset.planFilter === planFilter));
  const container = $('#plan-list');
  container.replaceChildren();
  const today = dateKey();
  const plans = [...state.plans].filter((plan) => {
    if (planFilter === 'today') return !plan.completed && plan.dueDate <= today;
    if (planFilter === 'upcoming') return !plan.completed;
    if (planFilter === 'completed') return plan.completed;
    return true;
  }).sort((a, b) => Number(a.completed) - Number(b.completed) || a.dueDate.localeCompare(b.dueDate));
  if (!plans.length) {
    const descriptions = { today: '今天没有待复习内容，可以去主动复习自由出题。', upcoming: '还没有待复习计划，作答后可以把题目放进来。', completed: '完成的计划会留在这里，成为成长的手账。', all: '从一道依据题开始，建立你的第一条复习计划。' };
    const empty = emptyState('plan', '这一页暂时很轻', descriptions[planFilter]);
    const button = actionButton('去主动复习', 'review', 'primary-button');
    button.addEventListener('click', () => navigate('review'));
    empty.append(button);
    container.append(empty);
    return;
  }
  plans.forEach((plan) => {
    const row = element('article', `plan-row${plan.completed ? ' completed' : ''}`);
    const check = iconButton('check', plan.completed ? '恢复为待复习' : '完成复习计划', `check-button${plan.completed ? ' checked' : ''}`);
    check.setAttribute('aria-pressed', String(plan.completed));
    check.addEventListener('click', () => togglePlan(plan));
    const date = element('div', `plan-date${!plan.completed && plan.dueDate < today ? ' overdue' : ''}`);
    const parsed = dateFromKey(plan.dueDate);
    date.append(element('strong', '', `${parsed.getMonth() + 1}月${parsed.getDate()}日`), element('span', '', plan.completed ? '已完成' : plan.dueDate < today ? '待补上' : plan.dueDate === today ? '今天' : WEEKDAYS[parsed.getDay()]));
    const copy = element('div', 'plan-copy');
    const isGroup = plan.id.startsWith('grp-');
    if (isGroup) {
      row.dataset.groupPlan = plan.id;
      row.tabIndex = -1;
      row.setAttribute('aria-label', `学习小组分工，${plan.question}`);
    }
    copy.append(element('h2', '', plan.question));
    const meta = element('div', 'plan-meta');
    meta.append(element('span', 'tag', isGroup ? '学习小组' : courseName(plan.courseId)));
    if (isGroup) {
      if (plan.estimatedMinutes > 0) meta.append(element('span', 'tag apricot', `预计 ${plan.estimatedMinutes} 分钟`));
      if (plan.dueAt) {
        const time = new Date(plan.dueAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
        meta.append(element('span', '', `截止 ${time}`));
      }
    } else if (materialById(plan.materialId)) meta.append(element('span', '', `来源：${materialById(plan.materialId).title}`));
    else meta.append(element('span', 'tag apricot', '原资料已删除'));
    if (!isGroup) meta.append(element('span', '', `${plan.question.length + plan.answer.length} 字`));
    copy.append(meta);
    const detail = element('div', 'plan-detail');
    detail.hidden = true;
    if (isGroup) {
      detail.append(element('strong', '', '交付物'), document.createTextNode(plan.answer || '待补充交付物'));
      const reason = String(plan.evidence || '').split('\n').map((line) => line.trim()).find((line) => line.startsWith('分工理由：'));
      if (reason) detail.append(element('strong', '', '分工理由'), document.createTextNode(reason.replace('分工理由：', '').trim()));
    } else {
      detail.append(element('strong', '', '参考答案'), document.createTextNode(plan.answer || '尚未填写参考答案'));
      if (plan.evidence) {
        detail.append(element('strong', '', '原文依据'), document.createTextNode(plan.evidence));
      }
    }
    copy.append(detail);
    const actions = element('div', 'plan-actions');
    const show = iconButton('book', isGroup ? '查看或收起小组详情' : '查看或收起答案', 'icon-button');
    show.setAttribute('aria-expanded', 'false');
    show.addEventListener('click', () => {
      detail.hidden = !detail.hidden;
      show.setAttribute('aria-expanded', String(!detail.hidden));
    });
    const remove = iconButton('trash', '删除复习计划', 'icon-button danger');
    remove.addEventListener('click', () => {
      if (!window.confirm('确定删除这条复习计划吗？已解锁的伙伴装扮会保留。')) return;
      state.plans = state.plans.filter((item) => item.id !== plan.id);
      persist();
      renderAll();
      showToast('复习计划已删除。');
    });
    actions.append(show);
    if (!isGroup) {
      const edit = iconButton('edit', '编辑复习计划', 'icon-button');
      edit.addEventListener('click', () => openPlanDialog(plan));
      actions.append(edit);
    }
    actions.append(remove);
    row.append(check, date, copy, actions);
    container.append(row);
  });
}

async function togglePlan(plan) {
  if (toggling.has(plan.id)) return;
  toggling.add(plan.id);
  try {
    const result = await queueSave(async (write) => {
      if (!state.plans.includes(plan)) return null;
      const next = reviewReward(state.profile, plan, nowISO());
      const plans = state.plans.map(item => item === plan ? next.plan : item);
      await write({ ...state, profile: next.profile, plans });
      state.profile.boxCredits = next.profile.boxCredits;
      state.profile.claimedGroupIds = next.profile.claimedGroupIds;
      Object.assign(plan, next.plan);
      return next;
    });
    if (!result) return;
    renderAll();
    if (plan.completed) showCelebration(result.award);
    else showToast('已恢复为待复习，已经领取的盲盒会保留。');
  } catch (error) {
    showToast(saveError(error), true);
  } finally {
    toggling.delete(plan.id);
  }
}

async function addGroupPlan(assignment) {
  if (!assignment || typeof assignment !== 'object') return false;
  const id = String(assignment.id || '').trim();
  if (!/^grp-[A-Za-z0-9_-]{1,64}-me$/.test(id)) return false;
  if (assignment.assignee !== 'me') return false;
  if (state.plans.some((plan) => plan.id === id)) return false;
  if (state.plans.length >= 300) return false;
  const title = cleanText(assignment.title, 200).trim();
  if (!title) return false;
  const rawMinutes = Math.round(Number(assignment.duration));
  const estimatedMinutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? Math.min(1440, rawMinutes) : 30;
  const due = Date.parse(assignment.dueAt);
  const dueDate = Number.isNaN(due) ? dateKey() : dateKey(new Date(due));
  const reason = cleanText(assignment.reason, 500).trim();
  const deliverable = cleanText(assignment.deliverable, 1000).trim();
  const evidence = [reason ? `分工理由：${reason}` : '', `预计时长：${estimatedMinutes} 分钟`].filter(Boolean).join('\n');
  const plan = {
    id, materialId: '', courseId: '',
    dueAt: Number.isFinite(due) ? new Date(due).toISOString() : undefined,
    question: title, answer: deliverable, evidence, estimatedMinutes,
    dueDate, completed: false, rewardClaimed: !!state.profile.claimedGroupIds?.includes(id), createdAt: nowISO(), completedAt: null
  };
  const added = await queueSave(async (write) => {
    if (state.plans.length >= 300 || state.plans.some((item) => item.id === id)) return false;
    await write({ ...state, plans: [plan, ...state.plans] });
    state.plans.unshift(plan);
    return true;
  });
  if (!added) return false;
  planFilter = 'all';
  renderAll();
  return true;
}

function renderMaterials() {
  const query = $('#material-search').value.trim().toLowerCase();
  const courseFilter = $('#material-course-filter').value;
  const filtered = state.materials.filter((material) => {
    const matchesQuery = !query || `${material.title}\n${material.content}`.toLowerCase().includes(query);
    return matchesQuery && (courseFilter === 'all' || material.courseId === courseFilter);
  });
  $('#material-total').textContent = `${filtered.length} / ${state.materials.length} 份`;
  const list = $('#material-list');
  list.replaceChildren();
  if (!filtered.length) {
    list.append(emptyState('search', state.materials.length ? '没有找到相关资料' : '资料夹还是空的', state.materials.length ? '换一个标题或正文关键词试试。' : '粘贴文字或导入 TXT、MD 文件，建立第一份资料。', true));
  } else {
    if (!filtered.some((material) => material.id === selectedMaterialId)) selectedMaterialId = filtered[0].id;
    filtered.forEach((material) => {
      const item = element('div', `material-item${material.id === selectedMaterialId ? ' active' : ''}`);
      const select = element('button', 'material-select');
      select.type = 'button';
      select.append(element('strong', '', material.title), element('small', '', `${courseName(material.courseId)} · ${material.content.length} 字`));
      select.addEventListener('click', () => {
        selectedMaterialId = material.id;
        renderMaterials();
      });
      const remove = iconButton('trash', `删除资料：${material.title}`, 'delete-quiet');
      remove.addEventListener('click', () => deleteMaterial(material));
      item.append(select, remove);
      list.append(item);
    });
  }
  renderMaterialPreview();
}

function renderMaterialPreview() {
  const container = $('#material-preview');
  container.replaceChildren();
  const material = materialById(selectedMaterialId);
  if (!material) {
    container.append(emptyState('book', '选一份资料，慢慢读', '原文会显示在这里，也可以直接提问或出一道题。'));
    return;
  }
  const header = element('header', 'source-header');
  const heading = element('div');
  heading.append(element('h2', '', material.title), element('p', '', `${courseName(material.courseId)} · ${material.content.length} 字 · ${material.source === 'file' ? '文件导入' : material.source === 'sample' ? '示例资料' : '本地粘贴'}`));
  const actions = element('div', 'source-actions');
  const ask = actionButton('问这份', 'message', 'secondary-button');
  ask.addEventListener('click', () => {
    navigate('home');
    $('#ask-material').value = material.id;
    $('#ask-input').focus();
  });
  const quiz = actionButton('出一题', 'spark', 'primary-button');
  quiz.addEventListener('click', () => {
    currentQuiz = createQuiz(material.id, true);
    navigate('review');
    renderReview();
  });
  actions.append(ask, quiz);
  header.append(heading, actions);
  const text = element('div', 'source-text');
  const paragraphs = material.content.split(/\n+/).filter((paragraph) => paragraph.trim());
  paragraphs.forEach((paragraph, index) => {
    const row = element('div', 'source-paragraph');
    row.append(element('span', 'paragraph-number', String(index + 1).padStart(2, '0')), element('p', '', paragraph));
    text.append(row);
  });
  container.append(header, text);
  if (/\.md$/i.test(material.fileName) || /[#*`-]/.test(material.content.slice(0, 100))) {
    container.append(element('p', 'markdown-note', 'Markdown 以纯文本安全展示，不执行其中的 HTML 或脚本。'));
  }
}

function deleteMaterial(material) {
  const linked = state.plans.filter((plan) => plan.materialId === material.id).length;
  const message = linked ? `确定删除《${material.title}》吗？与它关联的 ${linked} 条复习计划也会删除，已有问答会保留摘录快照。` : `确定删除《${material.title}》吗？已有问答会保留当时的摘录快照。`;
  if (!window.confirm(message)) return;
  state.materials = state.materials.filter((item) => item.id !== material.id);
  state.plans = state.plans.filter((plan) => plan.materialId !== material.id);
  if (currentQuiz?.materialId === material.id) currentQuiz = null;
  selectedMaterialId = state.materials[0]?.id || null;
  persist();
  renderAll();
  showToast('资料已删除。');
}

function prepareMaterial({ title, courseId, content, source = 'paste', fileName = '' }) {
  const timestamp = nowISO();
  return {
    id: makeId('material'), title: cleanText(title.trim(), 100) || '未命名资料', courseId: courseId || '',
    content: cleanText(content.replace(/\r\n?/g, '\n').trim(), 100000), source,
    fileName: cleanText(fileName, 160), createdAt: timestamp, updatedAt: timestamp
  };
}

async function saveMaterials(items) {
  await queueSave(async (write) => {
    if (state.materials.length + items.length > 200) {
      const remaining = Math.max(0, 200 - state.materials.length);
      throw Object.assign(new Error('资料数量已达上限'), { userMessage: `本次未导入。工作区还可添加 ${remaining} 份资料，请调整后重试。` });
    }
    await write({ ...state, materials: [...state.materials, ...items] });
    state.materials.push(...items);
  });
  selectedMaterialId = items.at(-1).id;
  currentQuiz = null;
  $('#material-search').value = '';
  $('#material-course-filter').value = 'all';
  renderAll();
}

async function acceptSchedule(courses, monday) {
  const incoming = courses.map((course, i) => ({
    id: makeId('course'), name: cleanText(course.name, 160).trim(),
    teacher: cleanText(course.teacher, 100), location: cleanText(course.location, 160),
    startTime: course.startTime, duration: course.duration, weekday: course.weekday,
    weeks: course.weeks || [], color: ['green', 'orange', 'sage'][i % 3], createdAt: nowISO()
  }));
  const added = await queueSave(async write => {
    const next = [...state.courses];
    for (const course of incoming) {
      if (classify(course, next) !== 'duplicate') next.push(course);
    }
    if (next.length > 500) throw new Error('课表上限为 500 条，请减少勾选的课程。');
    const fresh = next.slice(state.courses.length);
    if (!fresh.length) throw new Error('选中的课程已经存在，本次没有新增课程。');
    try {
      await write({ ...state, profile: { ...state.profile, termMonday: monday }, courses: next });
    } catch (e) { throw new Error(saveError(e)); }
    state.courses.push(...fresh);
    state.profile.termMonday = monday;
    return fresh;
  });
  selectedWeekday = added[0].weekday;
  selectedWeek = null;
  renderAll();
  showToast('已导入 ' + added.length + ' 门课。可以按星期和教学周查看。');
}

function renderSchedule() {
  const week = studyWeek(state.profile.termMonday);
  $('#term-monday').value = state.profile.termMonday || '';
  $('#schedule-week').value = String(selectedWeek || 0);
  $('#term-hint').textContent = week == null ? '设置开学日期，让主页按周显示。'
    : week < 1 ? '学期尚未开始' : week > 53 ? '学期已结束' : '当前第 ' + week + ' 周';

  $$('#weekday-filter button').forEach((button) => {
    button.classList.toggle('active', Number(button.dataset.weekday) === selectedWeekday);
    button.classList.toggle('today', Number(button.dataset.weekday) === new Date().getDay());
  });
  const container = $('#course-list');
  container.replaceChildren();
  const courses = state.courses.filter((course) => course.weekday === selectedWeekday && meetsWeek(course, selectedWeek)).sort((a, b) => a.startTime.localeCompare(b.startTime));
  $('#schedule-day-title').textContent = selectedWeekday === new Date().getDay() && (!selectedWeek || selectedWeek === week) ? `今日课程 · ${WEEKDAYS[selectedWeekday]}` : `${WEEKDAYS[selectedWeekday]}课程`;
  const totalMinutes = courses.reduce((sum, course) => sum + course.duration, 0);
  $('#schedule-note').textContent = courses.length ? `${courses.length} 门课程，共 ${totalMinutes} 分钟。` : '这一天还没有安排课程。';
  if (!courses.length) {
    const empty = emptyState('calendar', '给这一天留一点学习节奏', '添加课程后，可以在主页跟随课表进入对应资料。');
    const add = actionButton('添加这一天的课程', 'plus', 'primary-button');
    add.addEventListener('click', () => openCourseDialog(null, selectedWeekday));
    empty.append(add);
    container.append(empty);
    return;
  }
  courses.forEach((course) => {
    const row = element('article', 'course-row');
    const time = element('div', 'course-time');
    const end = addMinutes(course.startTime, course.duration);
    time.append(element('strong', '', course.startTime), element('small', '', end.startsWith('次日') ? end : `至 ${end}`));
    const dot = element('i', `course-dot ${course.color === 'green' ? '' : course.color}`.trim());
    const info = element('div', 'course-info');
    info.append(element('h2', '', course.name), element('p', '', `${course.teacher || '自主学习'} · ${course.duration} 分钟 · ${COLOR_NAMES[course.color]}标记`));
    const extra = [course.location, describeWeeks(course.weeks)].filter(Boolean).join(' · ');
    info.append(element('p', 'course-detail', extra));
    const relatedMaterials = state.materials.filter((material) => material.courseId === course.id);
    const related = element('div', 'course-related');
    related.append(element('strong', '', relatedMaterials.length), document.createTextNode(' 份关联资料'));
    const actions = element('div', 'course-actions');
    const studyMaterial = relatedMaterials[0];
    const study = actionButton(studyMaterial ? '学习' : '添资料', 'chevron', 'row-action');
    study.addEventListener('click', () => {
      if (studyMaterial) {
        selectedMaterialId = studyMaterial.id;
        navigate('materials');
      } else openMaterialDialog(course.id);
    });
    const edit = iconButton('edit', `编辑课程：${course.name}`, 'icon-button');
    edit.addEventListener('click', () => openCourseDialog(course));
    const remove = iconButton('trash', `删除课程：${course.name}`, 'icon-button danger');
    remove.addEventListener('click', () => deleteCourse(course));
    actions.append(study, edit, remove);
    row.append(time, dot, info, related, actions);
    container.append(row);
  });
}

function deleteCourse(course) {
  const related = state.materials.filter((material) => material.courseId === course.id).length;
  if (!window.confirm(`确定删除课程“${course.name}”吗？${related ? `${related} 份关联资料会保留，并变为未分类。` : '关联复习计划也会变为未分类。'}`)) return;
  state.courses = state.courses.filter((item) => item.id !== course.id);
  state.materials.forEach((material) => { if (material.courseId === course.id) material.courseId = ''; });
  state.plans.forEach((plan) => { if (plan.courseId === course.id) plan.courseId = ''; });
  persist();
  renderAll();
  showToast('课程已删除，学习资料仍然保留。');
}

async function commitOutfit(next) {
  try {
    const prize = await queueSave(async (write) => {
      const result = next(state.profile);
      await write({ ...state, profile: result.profile });
      const { outfit, unlockedOutfits, boxCredits } = result.profile;
      Object.assign(state.profile, { outfit, unlockedOutfits, boxCredits });
      return result.prize;
    });
    renderProfile();
    renderChats();
    renderHarvest();
    renderWardrobe();
    return prize;
  } catch (error) {
    if (error.status || error.name === 'QuotaExceededError') throw new Error(saveError(error));
    throw error;
  }
}

function renderWardrobe() {
  boxes.render();
  const current = OUTFITS.find(item => item.id === state.profile.outfit);
  $('#wardrobe-message').textContent = companion.appearance().name + (current ? ' · ' + current.name : ' · 初始模样');
}

function dialogHeader(title, description = '') {
  const header = element('header', 'dialog-header');
  const copy = element('div');
  const heading = element('h2', '', title);
  heading.id = 'dialog-title';
  copy.append(heading);
  if (description) copy.append(element('p', '', description));
  const close = iconButton('close', '关闭弹窗', 'icon-button dialog-close');
  close.addEventListener('click', () => dialog.close());
  header.append(copy, close);
  return header;
}

function openDialog(content) {
  if (dialog.open) dialog.close();
  $('#dialog-content').replaceChildren(content);
  dialog.showModal();
}

function closeButton(text = '取消') {
  const button = actionButton(text, null, 'secondary-button');
  button.addEventListener('click', () => dialog.close());
  return button;
}

function field(labelText, control, hint = '') {
  const label = element('label', 'field');
  label.append(element('span', 'field-label', labelText), control);
  if (hint) label.append(element('small', '', hint));
  return label;
}

function inputControl(type, value, attributes = {}) {
  const input = element('input');
  input.type = type;
  input.value = value ?? '';
  Object.entries(attributes).forEach(([key, val]) => {
    if (key === 'required') input.required = Boolean(val);
    else if (key === 'maxLength') input.maxLength = val;
    else input.setAttribute(key, String(val));
  });
  return input;
}

function courseOptions(allowEmpty = true) {
  return [...(allowEmpty ? [{ value: '', label: '未分类资料' }] : []), ...state.courses.map((course) => ({ value: course.id, label: course.name }))];
}

function selectControl(entries, selected, name) {
  const select = element('select');
  select.name = name;
  entries.forEach((entry) => select.append(new Option(entry.label, entry.value)));
  select.value = selected ?? entries[0]?.value ?? '';
  return select;
}

function openMaterialDialog(defaultCourseId = '') {
  const content = element('div', 'dialog-inner');
  content.append(dialogHeader('粘贴一份学习资料', '资料只作为纯文本保存与展示；标题和正文都可以由你亲自确认。'));
  const form = element('form', 'dialog-form');
  const title = inputControl('text', '', { name: 'title', required: true, maxLength: 100, placeholder: '例如：光合作用笔记' });
  const course = selectControl(courseOptions(true), defaultCourseId, 'courseId');
  const text = element('textarea');
  text.name = 'content';
  text.required = true;
  text.maxLength = 100000;
  text.rows = 10;
  text.placeholder = '在这里粘贴课程笔记、阅读材料或知识整理……';
  const grid = element('div', 'form-grid');
  grid.append(field('资料标题', title), field('关联课程', course));
  form.append(grid, field('资料正文', text, '支持纯文本与 Markdown 原文；Markdown 不会作为 HTML 执行。'));
  const actions = element('div', 'dialog-actions');
  const save = actionButton('保存并开始检索', 'arrow', 'primary-button');
  save.type = 'submit';
  actions.append(closeButton(), save);
  const errorText = element('p', 'material-save-error');
  errorText.setAttribute('role', 'alert');
  errorText.hidden = true;
  form.append(errorText, actions);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    const material = prepareMaterial({ title: title.value, courseId: course.value, content: text.value });
    if (!material.content || !title.value.trim()) {
      errorText.textContent = '请填写资料标题和正文。';
      errorText.hidden = false;
      return;
    }
    errorText.hidden = true;
    save.disabled = true;
    try {
      await saveMaterials([material]);
      if (dialog.open && dialog.contains(form)) {
        dialog.close();
        navigate('materials');
      }
      showToast(`《${material.title}》已放好，可以检索和出题了。`);
    } catch (error) {
      errorText.textContent = saveError(error);
      errorText.hidden = false;
      if (!dialog.open || !dialog.contains(form)) showToast(errorText.textContent, true);
    } finally {
      save.disabled = false;
    }
  });
  content.append(form);
  openDialog(content);
  title.focus();
}

function openSourceDialog(result) {
  const material = materialById(result.materialId);
  const content = element('div', 'dialog-inner');
  content.append(dialogHeader(material?.title || result.title || '资料原文', material ? `${courseName(material.courseId)} · 原文第 ${result.startOffset + 1} 字附近` : '原资料已删除，以下为问答时保留的摘录快照'));
  if (material) content.append(element('div', 'dialog-meta', '高亮部分是本次引用的原句，可连同上下文一起核对。'));
  const source = element('div', 'dialog-source');
  appendHighlighted(source, material?.content || result.excerpt, material ? result.excerpt : '', result.startOffset);
  content.append(source);
  const actions = element('div', 'dialog-actions');
  if (material) {
    const quiz = actionButton('用这份资料出题', 'spark', 'primary-button');
    quiz.addEventListener('click', () => {
      currentQuiz = createQuiz(material.id, true);
      dialog.close();
      navigate('review');
      renderReview();
    });
    actions.append(quiz);
  }
  actions.append(closeButton('读完了'));
  content.append(actions);
  openDialog(content);
}

function appendHighlighted(container, text, excerpt, preferredOffset = -1) {
  const offsetMatches = excerpt && preferredOffset >= 0 && text.slice(preferredOffset, preferredOffset + excerpt.length) === excerpt;
  const index = offsetMatches ? preferredOffset : excerpt ? text.indexOf(excerpt) : -1;
  if (index < 0) {
    container.textContent = text;
    return;
  }
  container.append(document.createTextNode(text.slice(0, index)));
  container.append(element('mark', '', text.slice(index, index + excerpt.length)));
  container.append(document.createTextNode(text.slice(index + excerpt.length)));
}

function openPlanDialog(plan = null, quiz = null) {
  if (!state.materials.length) {
    showToast('请先添加资料，再建立复习计划。', true);
    openMaterialDialog();
    return;
  }
  const editing = Boolean(plan);
  const materialId = plan?.materialId || quiz?.materialId || state.materials[0].id;
  const material = materialById(materialId) || state.materials[0];
  const content = element('div', 'dialog-inner');
  content.append(dialogHeader(editing ? '编辑复习计划' : '把这道题放进复习计划', '问题、参考答案和依据都可以修改；保存后会出现在「我的计划」。'));
  const form = element('form', 'dialog-form');
  const materialSelect = selectControl(state.materials.map((item) => ({ value: item.id, label: item.title })), material.id, 'materialId');
  const courseSelect = selectControl(courseOptions(true), plan?.courseId || material.courseId, 'courseId');
  const due = inputControl('date', plan?.dueDate || dateKey(), { name: 'dueDate', required: true });
  const question = element('textarea');
  question.required = true;
  question.maxLength = 200;
  question.rows = 3;
  question.value = plan?.question || quiz?.question || '';
  question.placeholder = '下次复习时，想问自己什么？';
  const answer = element('textarea');
  answer.maxLength = 5000;
  answer.rows = 4;
  answer.value = plan?.answer || quiz?.answer || '';
  answer.placeholder = '写下参考答案或关键词';
  const evidence = element('textarea');
  evidence.maxLength = 5000;
  evidence.rows = 4;
  evidence.value = plan?.evidence || quiz?.evidence || '';
  evidence.placeholder = '粘贴对应的原文依据，方便以后核对';
  const grid = element('div', 'form-grid');
  grid.append(field('来源资料', materialSelect), field('复习日期', due), field('关联课程', courseSelect));
  grid.firstChild?.classList.add('full');
  form.append(grid, field('复习问题', question), field('参考答案', answer), field('原文依据', evidence));
  materialSelect.addEventListener('change', () => {
    const selected = materialById(materialSelect.value);
    if (selected?.courseId) courseSelect.value = selected.courseId;
  });
  const actions = element('div', 'dialog-actions');
  const save = actionButton(editing ? '保存修改' : '确认加入计划', 'check', 'primary-button');
  save.type = 'submit';
  actions.append(closeButton(), save);
  form.append(actions);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!question.value.trim() || !validDateKey(due.value)) {
      showToast('请填写复习问题并选择有效日期。', true);
      return;
    }
    const selectedMaterial = materialById(materialSelect.value);
    if (plan) {
      Object.assign(plan, {
        materialId: selectedMaterial.id, courseId: courseSelect.value, dueDate: due.value,
        question: question.value.trim(), answer: answer.value.trim(), evidence: evidence.value.trim()
      });
    } else {
      const newPlan = {
        id: makeId('plan'), materialId: selectedMaterial.id, courseId: courseSelect.value,
        question: question.value.trim(), answer: answer.value.trim(), evidence: evidence.value.trim(),
        dueDate: due.value, completed: false, rewardClaimed: false, createdAt: nowISO(), completedAt: null
      };
      state.plans.push(newPlan);
      if (quiz) quiz.planId = newPlan.id;
    }
    persist();
    renderAll();
    dialog.close();
    navigate('plans');
    showToast(editing ? '复习计划已更新。' : '已加入复习计划，记得在那天回来看看。');
  });
  content.append(form);
  openDialog(content);
  question.focus();
}

function openCourseDialog(course = null, defaultWeekday = selectedWeekday) {
  const content = element('div', 'dialog-inner');
  content.append(dialogHeader(course ? '编辑课程' : '添加一门课程', '课程会同时出现在周课表和主页的今日学习节奏中。'));
  const form = element('form', 'dialog-form');
  const name = inputControl('text', course?.name || '', { name: 'name', required: true, maxLength: 160, placeholder: '例如：数学 · 函数复习' });
  const teacher = inputControl('text', course?.teacher || '', { name: 'teacher', maxLength: 100, placeholder: '老师、学习主题或自主练习' });
  const place = inputControl('text', course?.location || '', { name: 'location', maxLength: 160, placeholder: '例如 教一楼 301' });
  const weekText = inputControl('text', course?.weeks?.join(',') || '', { name: 'weeks', placeholder: '留空为每周，或 1-16单、2-10' });
  weekText.addEventListener('input', () => weekText.setCustomValidity(''));
  const weekday = selectControl([1, 2, 3, 4, 5, 6, 0].map((day) => ({ value: String(day), label: WEEKDAYS[day] })), String(course?.weekday ?? defaultWeekday), 'weekday');
  const time = inputControl('time', course?.startTime || '19:00', { name: 'startTime', required: true });
  const duration = inputControl('number', course?.duration || 40, { name: 'duration', required: true, min: 10, max: 300, step: 1 });
  const color = selectControl(Object.entries(COLOR_NAMES).map(([value, label]) => ({ value, label })), course?.color || 'green', 'color');
  form.append(field('课程名称', name));
  const grid = element('div', 'form-grid');
  grid.append(field('授课或主题', teacher), field('上课地点', place), field('教学周次', weekText), field('星期', weekday), field('开始时间', time), field('时长（分钟）', duration), field('日程标记', color));
  const endPreview = element('small', 'course-end-preview');
  endPreview.setAttribute('aria-live', 'polite');
  function previewEnd() {
    endPreview.textContent = time.value && duration.validity.valid ? `结束时间 ${addMinutes(time.value, duration.value)}` : '';
  }
  time.addEventListener('input', previewEnd);
  duration.addEventListener('input', previewEnd);
  previewEnd();
  form.append(grid, endPreview);
  const actions = element('div', 'dialog-actions');
  const save = actionButton(course ? '保存课程' : '加入课表', 'check', 'primary-button');
  save.type = 'submit';
  actions.append(closeButton(), save);
  form.append(actions);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!name.value.trim() || !time.value) {
      showToast('请填写课程名称和开始时间。', true);
      return;
    }
    const weeks = parseWeeks(weekText.value);
    if (!weeks) {
      weekText.setCustomValidity('请填 1–53 周，例如 1-16、1-16单、1,3,5。');
      weekText.reportValidity();
      return;
    }
    if (!course && state.courses.length >= 500) { showToast('课表已达 500 条上限。', true); return; }
    const values = {
      location: place.value.trim(), weeks,
      name: name.value.trim(), teacher: teacher.value.trim(), weekday: Number(weekday.value),
      startTime: time.value, duration: Math.min(300, Math.max(10, Number(duration.value) || 40)), color: color.value
    };
    if (course) Object.assign(course, values);
    else state.courses.push({ id: makeId('course'), ...values, createdAt: nowISO() });
    selectedWeekday = values.weekday;
    if (!meetsWeek(values, selectedWeek)) selectedWeek = null;
    persist();
    renderAll();
    dialog.close();
    navigate('schedule');
    showToast(course ? '课程安排已更新。' : '新课程已放进课表。');
  });
  content.append(form);
  openDialog(content);
  name.focus();
}

function openNicknameDialog() {
  const content = element('div', 'dialog-inner');
  content.append(dialogHeader('怎么称呼你？', '这个昵称会出现在学习桌的问候里。'));
  const form = element('form', 'dialog-form');
  const name = inputControl('text', state.profile.nickname, { required: true, maxLength: 12, placeholder: '输入昵称' });
  form.append(field('你的昵称', name, '最多 12 个字符，只保存在当前学习工作区。'));
  const actions = element('div', 'dialog-actions');
  const save = actionButton('保存昵称', 'check', 'primary-button');
  save.type = 'submit';
  actions.append(closeButton(), save);
  form.append(actions);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!name.value.trim()) return;
    state.profile.nickname = name.value.trim();
    persist();
    renderProfile();
    dialog.close();
    showToast('昵称改好了，今天也一起学习吧。');
  });
  content.append(form);
  openDialog(content);
  name.focus();
  name.select();
}

function showCelebration(award) {
  const content = element('div', 'celebration');
  const confetti = element('div', 'confetti');
  for (let index = 0; index < 14; index += 1) {
    const leaf = element('i');
    leaf.className = `confetti-${index}`;
    confetti.append(leaf);
  }
  const pal = element('trace-pal');
  pal.setAttribute('aria-label', `开心庆祝的${companion.appearance().name}`);
  content.append(confetti, pal);
  setPal(pal, { mood: 'happy', size: 180 });
  const amount = collectionOf(state.profile).available;
  content.append(element('h2', '', award ? '收到一只装扮盲盒！' : '又完成了一次主动回忆！'));
  content.append(element('p', '', award ? '这条计划首次完成。还有 ' + amount + ' 只盲盒等你撕开，也可以稍后去伙伴衣橱拆。' :
    '复习记录已更新。同一条计划只发放一次盲盒，已得奖励会保留。'));
  const actions = element('div', 'dialog-actions');
  if (amount > 0) {
    const open = actionButton('现在拆盲盒', 'spark', 'primary-button');
    open.addEventListener('click', () => {
      dialog.close();
      boxes.open();
    });
    actions.append(open);
  }
  actions.append(closeButton('继续学习'));
  content.append(actions);
  openDialog(content);
}

async function handleFiles(files) {
  const accepted = [...files].filter((file) => /\.(txt|md)$/i.test(file.name));
  if (!accepted.length) {
    showToast('请选择 TXT 或 MD 格式的文字文件。', true);
    return;
  }
  const items = [];
  const courseFilter = $('#material-course-filter').value;
  for (const file of accepted.slice(0, 20)) {
    if (file.size > 100000) continue;
    try {
      const item = prepareMaterial({
        title: file.name.replace(/\.(txt|md)$/i, ''), courseId: courseFilter === 'all' ? '' : courseFilter,
        content: await file.text(), source: 'file', fileName: file.name
      });
      if (item.content) items.push(item);
    } catch {
      // 无法读取的文件计入未导入数量。
    }
  }
  if (!items.length) {
    showToast('没有可导入的资料，请检查文件是否可读取、非空且不超过 100 KB。', true);
    return;
  }
  const skipped = files.length - items.length;
  try {
    await saveMaterials(items);
    navigate('materials');
    showToast(`已保存 ${items.length} 份资料${skipped ? `，跳过 ${skipped} 份（每批限 20 份非空 TXT 或 MD，单份最多 100 KB）` : ''}。`);
  } catch (error) {
    showToast(saveError(error), true);
  }
}

function openGroupPlan(id) {
  planFilter = 'all';
  navigate('plans');
  const row = $$('#plan-list [data-group-plan]').find((node) => node.dataset.groupPlan === id);
  if (!row) {
    showToast('这条分工已不在计划里，请回到学习小组重新确认。', true);
    return;
  }
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'center', behavior: 'instant' });
}

function navigate(route) {
  palDock?.close();
  if (!ROUTES.includes(route)) route = 'home';
  $$('.view').forEach((view) => {
    const active = view.dataset.view === route;
    view.hidden = !active;
    view.classList.toggle('active', active);
  });
  $$('.nav-item').forEach((button) => {
    const active = button.dataset.route === route;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('#breadcrumb-current').textContent = ROUTE_NAMES[route];
  document.title = `${ROUTE_NAMES[route]} · 芽迹 Trace`;
  document.body.classList.remove('nav-open');
  $('#mobile-menu').setAttribute('aria-expanded', 'false');
  if (location.hash !== `#${route}`) history.replaceState(null, '', `#${route}`);
  window.scrollTo(0, 0);
  if (route === 'home') {
    const feed = $('#chat-list');
    feed.scrollTop = feed.scrollHeight;
  }
  if (route === 'review') renderReview();
  if (route === 'materials') renderMaterials();
  if (route === 'plans') renderPlans();
  if (route === 'schedule') renderSchedule();
  if (route === 'wardrobe') renderWardrobe();
  showStudyGroup(route === 'group');
  if (route === 'group' || route === 'home') refreshGroup();
}

function renderAll() {
  if (selectedMaterialId && !materialById(selectedMaterialId)) selectedMaterialId = null;
  if (!selectedMaterialId) selectedMaterialId = state.materials[0]?.id || null;
  renderProfile();
  renderMaterialOptions();
  renderHome();
  renderChats();
  renderReview();
  renderPlans();
  renderMaterials();
  renderSchedule();
  renderWardrobe();
}

function setupDates() {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(now);
  $('#today-date').textContent = formatted;
  $('#today-date').dateTime = dateKey(now);
  $('#diary-date').textContent = `学习手账 · ${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日`;
  const hour = now.getHours();
  const greeting = hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好';
  $('#greeting').textContent = greeting;
  $('#greeting-subtitle').textContent = hour < 6 ? '如果准备休息，就把没学完的内容温柔地留给明天。' : hour >= 18 ? '把今天的一点收获收进手账，也让心情慢慢舒展。' : '把新知留在纸上，也把一点点进步留在心里。';
}

function bindEvents() {
  document.addEventListener('click', (event) => {
    const routeButton = event.target.closest('[data-route]');
    if (routeButton) navigate(routeButton.dataset.route);
    const questionButton = event.target.closest('[data-question]');
    if (questionButton) {
      $('#ask-input').value = questionButton.dataset.question;
      $('#ask-input').focus();
    }
  });
  $('#mobile-menu').addEventListener('click', () => {
    const open = document.body.classList.toggle('nav-open');
    $('#mobile-menu').setAttribute('aria-expanded', String(open));
  });
  $('#sidebar-scrim').addEventListener('click', () => {
    document.body.classList.remove('nav-open');
    $('#mobile-menu').setAttribute('aria-expanded', 'false');
  });
  $('#nickname-button').addEventListener('click', openNicknameDialog);
  $('#start-review').addEventListener('click', () => navigate('review'));
  $('#quick-add-material').addEventListener('click', () => openMaterialDialog());
  $('#goal-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#goal-input');
    const text = input.value.trim();
    if (!text) return;
    state.goals.push({ id: makeId('goal'), text, completed: false, createdAt: nowISO(), completedAt: null });
    input.value = '';
    persist();
    renderGoals();
    renderHarvest();
    showToast('新的小目标已写下。');
  });
  $('#ask-form').addEventListener('submit', handleAsk);
  bindChatKeys($('#ask-input'), $('#ask-form .send-button'));
  $('#review-material').addEventListener('change', (event) => {
    currentQuiz = createQuiz(event.target.value, true);
    renderReview();
  });
  $('#new-quiz').addEventListener('click', () => {
    currentQuiz = createQuiz($('#review-material').value, true);
    renderReview();
  });
  $('#add-plan-button').addEventListener('click', () => openPlanDialog());
  $('#plan-filters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-plan-filter]');
    if (!button) return;
    planFilter = button.dataset.planFilter;
    renderPlans();
  });
  $('#paste-material').addEventListener('click', () => openMaterialDialog());
  $('#import-material').addEventListener('click', () => $('#material-file').click());
  $('#material-file').addEventListener('change', async (event) => {
    const button = $('#import-material');
    button.disabled = true;
    try {
      await handleFiles([...event.target.files]);
    } finally {
      event.target.value = '';
      button.disabled = false;
    }
  });
  $('#material-search').addEventListener('input', renderMaterials);
  $('#material-course-filter').addEventListener('change', renderMaterials);
  const weekPicker = $('#schedule-week');
  weekPicker.append(new Option('全部周次','0'));
  for (let i=1;i<=53;i++) weekPicker.append(new Option('第 ' + i + ' 周', String(i)));
  weekPicker.addEventListener('change', () => {
    selectedWeek = Number(weekPicker.value) || null;
    renderSchedule();
  });
  $('#term-monday').addEventListener('change', async event => {
    const input = event.target;
    const next = input.value ? calendarMonday(new Date(input.value + 'T12:00:00')) : '';
    input.disabled = true;
    try {
      await queueSave(async write => {
        await write({ ...state, profile: { ...state.profile, termMonday: next } });
        state.profile.termMonday = next;
      });
      renderHomeSchedule();
    } catch (error) { showToast(saveError(error), true); }
    finally { input.disabled = false; renderSchedule(); }
  });
  $('#import-schedule').addEventListener('click', async () => {
    try {
      const { openScheduleImport } = await import('./schedule-import.js');
      openScheduleImport({ existing:state.courses, termMonday:state.profile.termMonday, onImport:acceptSchedule });
    } catch { showToast('导入工具未能加载，请刷新页面重试。', true); }
  });
  $('#add-course-button').addEventListener('click', () => openCourseDialog());
  $('#weekday-filter').addEventListener('click', (event) => {
    const button = event.target.closest('[data-weekday]');
    if (!button) return;
    selectedWeekday = Number(button.dataset.weekday);
    renderSchedule();
  });
  $('#greet-pal').addEventListener('click', () => {
    setPal($('#wardrobe-pal'), { mood: 'happy' });
    $('#wardrobe-message').textContent = `你好呀，${state.profile.nickname}！${companion.appearance().name}一直在。`;
  });
  $('#rest-pal').addEventListener('click', () => {
    setPal($('#wardrobe-pal'), { mood: 'sleep' });
    $('#wardrobe-message').textContent = `嘘，${companion.appearance().name}正在做一个青草味的梦。`;
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  window.addEventListener('hashchange', () => navigate(location.hash.slice(1)));
}

async function connectBridge() {
  try {
    const module = await import('./bridge.js');
    if (typeof module.loadState !== 'function' || typeof module.saveState !== 'function') return;
    const remoteState = await module.loadState();
    bridge = module;
    writer = createWorkspaceWriter({ transport: bridge, previous: remoteState });
    if (remoteState) {
      state = normalizeState(decodeState(remoteState));
    } else {
      // 新访客的远端状态为空：使用初始示例，不回灌其他访客留在本机的数据。
      state = createSeedState();
    }
    currentQuiz = null;
    selectedMaterialId = state.materials[0]?.id || null;
    renderAll();
    if (!remoteState) persist();
    if (bridge.getMode) {
      aiMode = await bridge.getMode().catch(() => 'local');
    }
    updateModeBadge();
  } catch {
    bridge = null;
    writer = localWriter;
    aiMode = 'local';
    updateModeBadge();
  }
}

function init() {
  state = readLocalState();
  selectedMaterialId = state.materials[0]?.id || null;
  companion = createPalController({
    getProfile: () => state.profile,
    commitReference,
    notify: showToast,
    onChange: ({ name }) => {
      renderProfile();
      renderChats();
      renderWardrobe();
      $('#wardrobe-message').textContent = `${name}准备好陪你学习了。`;
    }
  });
  boxes = createBlindBox({
    root: $('#blind-box-root'), getState: () => collectionOf(state.profile),
    getAppearance: companion.appearance,
    onOpen: () => commitOutfit(profile => drawOutfit(profile)),
    onWear: id => commitOutfit(profile => ({ profile: changeOutfit(profile, id) })),
    notify: showToast
  });
  setupDates();
  bindEvents();
  renderAll();
  const initialRoute = ROUTES.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  navigate(initialRoute);
  try {
    if (!localStorage.getItem(STORAGE_KEY)) persist();
  } catch {
    // 浏览器禁用存储时仍保留本次会话内的完整功能。
  }
  // 在确认工作区归属前不接受写入，避免访客在连接中操作了本机旧档。
  const main = $('#app-main');
  const nickname = $('#nickname-button');
  main.inert = true;
  main.setAttribute('aria-busy', 'true');
  nickname.disabled = true;
  $('#connection-mode').textContent = '正在读取学习记录…';
  connectBridge().finally(() => {
    main.inert = false;
    main.removeAttribute('aria-busy');
    nickname.disabled = false;
    updateModeBadge();
  }).then(() => {
    $('#ask-note').textContent = aiMode === 'local'
      ? '本地模式 · 可查资料和获取简单建议'
      : '问题和匹配到的资料片段将发送给' + modelName(aiMode);
    renderChats();
    palDock = createPalDock({
      getView: conversationView, ask: askWithPal, addMaterial: () => openMaterialDialog(),
      composer: $('#ask-form')
    });
    if (groupReady) return;
    groupReady = true;
    initGroup({ getAppearance: companion.appearance, getState: () => state, getMode: () => aiMode, addPlan: addGroupPlan, openGroupPlan, saveError, navigate, notify: showToast });
  });
}

init();
