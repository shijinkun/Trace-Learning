import { modelMode } from './model-modes.js';
import { normalizePalRef } from './pal-model.js';

import { OUTFITS } from './outfit-catalog.js';
import { groupRewardIds } from './outfit-progress.js';
const OUTFIT_IDS = ['none', ...OUTFITS.map(item => item.id)];
const OUTFIT_NAMES = ['初始模样', ...OUTFITS.map(item => item.name)];
const COLORS = { green: '#6D8F74', orange: '#D79661', sage: '#9AAB82' };
const validId = (value) => /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(value || '');
const planMinutes = (value) => (Number.isInteger(value) && value >= 1 && value <= 1440 ? value : 30);

function courseEnd(course) {
  const [hour, minute] = course.startTime.split(':').map(Number);
  const total = hour * 60 + minute + Math.round(course.duration);
  return {
    endTime: `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`,
    endDayOffset: Math.floor(total / 1440)
  };
}

function planDetail(plan) {
  const data = {
    answer: plan.answer || '', evidence: plan.evidence || '',
    courseId: plan.courseId || '', rewardClaimed: Boolean(plan.rewardClaimed),
    completedAt: plan.completedAt || null
  };
  if (plan.dueAt) data.dueAt = plan.dueAt;
  let text = JSON.stringify(data);
  while (text.length > 5000 && (data.answer.length > 200 || data.evidence.length > 200)) {
    const key = data.evidence.length >= data.answer.length ? 'evidence' : 'answer';
    data[key] = data[key].slice(0, Math.max(200, Math.floor(data[key].length * .85)));
    text = JSON.stringify(data);
  }
  return text;
}

export function encodeState(ui, previous = null) {
  const now = new Date().toISOString();
  const base = (createdAt, updatedAt = now) => ({ createdAt: createdAt || now, updatedAt });
  const tasks = [
    ...ui.goals.map((goal) => ({
      id: goal.id, title: goal.text.slice(0, 200),
      detail: JSON.stringify({ completedAt: goal.completedAt || null }), dueDate: null,
      estimatedMinutes: 0, status: goal.completed ? 'done' : 'todo',
      tags: ['daily-goal'], materialId: null, ...base(goal.createdAt)
    })),
    ...ui.plans.map((plan) => ({
      id: plan.id, title: plan.question.slice(0, 200) || '复习计划', detail: planDetail(plan),
      dueDate: plan.dueDate || null, estimatedMinutes: planMinutes(plan.estimatedMinutes),
      status: plan.completed ? 'done' : 'todo', tags: ['review-plan'],
      materialId: validId(plan.materialId) ? plan.materialId : null, ...base(plan.createdAt)
    }))
  ];
  const previousSchedule = new Map((previous?.schedule || []).map((item) => [item.id, item]));
  const schedule = ui.courses.map((course) => {
    const old = previousSchedule.get(course.id);
    return {
      id: course.id, course: course.name.slice(0, 160), teacher: course.teacher.slice(0, 100),
      location: course.location ?? old?.location ?? '', weekday: course.weekday === 0 ? 7 : course.weekday,
      startTime: course.startTime, ...courseEnd(course),
      weeks: course.weeks ?? old?.weeks ?? [], color: COLORS[course.color] || COLORS.green,
      ...base(course.createdAt)
    };
  });
  const materials = ui.materials.map((material) => {
    const courseIndex = ui.courses.findIndex((course) => course.id === material.courseId);
    const tags = [];
    if (courseIndex >= 0) tags.push(`course:${courseIndex}`);
    tags.push(`source:${material.source || 'paste'}`);
    if (material.fileName) tags.push(`file:${material.fileName.slice(0, 20)}`);
    return {
      id: material.id, title: material.title.slice(0, 200), content: material.content.slice(0, 100000),
      tags, ...base(material.createdAt, material.updatedAt || now)
    };
  });
  const previousOutfits = previous?.outfits || [];
  const outfits = [
    ...previousOutfits.filter((item) => !OUTFIT_IDS.includes(item.id)),
    ...OUTFIT_IDS.map((id, index) => {
      const old = previousOutfits.find((item) => item.id === id);
      return {
        id, name: OUTFIT_NAMES[index], category: 'companion',
        unlocked: ui.profile.unlockedOutfits.includes(id), equipped: ui.profile.outfit === id,
        color: index === 1 ? COLORS.orange : COLORS.green, cost: index,
        createdAt: old?.createdAt || now, updatedAt: now
      };
    })
  ];
  const profile = {
    id: 'trace-profile', date: '1970-01-01', minutes: 0, completedTasks: 0,
    xp: Math.max(0, ui.profile.unlockedOutfits.length - 1),
    note: JSON.stringify({
      nickname: ui.profile.nickname, companionId: normalizePalRef(ui.profile.companionId),
      boxCredits: ui.profile.boxCredits ?? 1, termMonday: ui.profile.termMonday || ''
    }), ...base(now)
  };
  // 单条 progress.note 最多 1000 字符。12 个最长 71 字符的编号连同 JSON 格式仍可完整写入。
  const claimed = groupRewardIds(ui.profile, ui.plans);
  const progress = (previous?.progress || []).filter(item =>
    item.id !== 'trace-profile' && !/^trace-group-rewards-\d+$/.test(item.id));
  progress.push(profile);
  for (let i = 0; i < claimed.length; i += 12) {
    progress.push({
      id: 'trace-group-rewards-' + i / 12, date: '1970-01-01', minutes: 0, completedTasks: 0, xp: 0,
      note: JSON.stringify({ ids: claimed.slice(i, i + 12) }), ...base(now)
    });
  }
  const conversations = ui.chats.flatMap((chat) => {
    const threadId = chat.id.slice(0, 80);
    const idStem = chat.id.slice(0, 65);
    const common = { threadId, createdAt: chat.createdAt, updatedAt: now };
    const fallbackText = (chat.results || [])[0]?.excerpt || '未在现有资料中找到相关原句。';
    const answerText = String(chat.answer || '').trim()
      || (modelMode(chat.mode) !== 'local' ? '模型本次没有返回回答正文。' : fallbackText);
    return [
      { id: `${idStem}-user`, ...common, role: 'user', content: chat.question, mode: null, sources: [] },
      {
        id: `${idStem}-assistant`, ...common, role: 'assistant',
        content: answerText.slice(0, 8000),
        mode: modelMode(chat.mode),
        sources: (chat.results || []).filter((item) => item.materialId && item.title && item.excerpt).slice(0, 5).map((item) => ({
          materialId: item.materialId, title: item.title.slice(0, 200), quote: item.excerpt.slice(0, 5000),
          start: item.startOffset, end: Math.max(item.endOffset, item.startOffset + 1)
        }))
      }
    ];
  });
  return {
    version: 1, tasks, schedule, materials, outfits,
    progress,
    conversations
  };
}
