import { modelMode } from './model-modes.js';
import { normalizePalRef } from './pal-model.js';

import { OUTFITS } from './outfit-catalog.js';
import { groupRewardIds } from './outfit-progress.js';
const OUTFIT_IDS = ['none', ...OUTFITS.map(item => item.id)];
const COLORS = { '#6D8F74': 'green', '#D79661': 'orange', '#9AAB82': 'sage' };
const planMinutes = (value) => (Number.isInteger(value) && value >= 1 && value <= 1440 ? value : 30);
const tag = (item, prefix) => item.tags?.find((value) => value.startsWith(prefix))?.slice(prefix.length);
function parseJSON(text) {
  try {
    const value = JSON.parse(text || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function duration(start, end, endDayOffset = 0) {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return Math.max(10, endDayOffset * 1440 + eh * 60 + em - sh * 60 - sm);
}

export function decodeState(remote) {
  const courses = (remote.schedule || []).map((item) => ({
    id: item.id, name: item.course, teacher: item.teacher || '', location: item.location || '', weeks: item.weeks || [], weekday: item.weekday % 7,
    startTime: item.startTime, duration: duration(item.startTime, item.endTime, item.endDayOffset),
    color: COLORS[item.color] || 'green', createdAt: item.createdAt
  }));
  const materials = (remote.materials || []).map((item) => {
    const courseIndex = Number(tag(item, 'course:'));
    return {
      id: item.id, title: item.title, content: item.content,
      courseId: Number.isInteger(courseIndex) ? courses[courseIndex]?.id || '' : '',
      source: tag(item, 'source:') || 'remote', fileName: tag(item, 'file:') || '',
      createdAt: item.createdAt, updatedAt: item.updatedAt
    };
  });
  const goals = [];
  const plans = [];
  (remote.tasks || []).forEach((item) => {
    if (item.tags?.includes('daily-goal') || (!item.tags?.includes('review-plan') && !item.materialId)) {
      goals.push({
        id: item.id, text: item.title, completed: item.status === 'done', createdAt: item.createdAt,
        completedAt: parseJSON(item.detail).completedAt || (item.status === 'done' ? item.updatedAt : null)
      });
      return;
    }
    const detail = parseJSON(item.detail);
    const material = materials.find((candidate) => candidate.id === item.materialId);
    plans.push({
      id: item.id, materialId: item.materialId || '', courseId: detail.courseId || material?.courseId || '',
      question: item.title, answer: detail.answer ?? item.detail, evidence: detail.evidence || '',
      dueDate: item.dueDate || item.createdAt.slice(0, 10), completed: item.status === 'done',
      ...(typeof detail.dueAt === 'string' && Number.isFinite(Date.parse(detail.dueAt)) ? { dueAt: detail.dueAt } : {}),
      estimatedMinutes: planMinutes(item.estimatedMinutes),
      rewardClaimed: Boolean(detail.rewardClaimed || item.status === 'done'), createdAt: item.createdAt,
      completedAt: detail.completedAt || (item.status === 'done' ? item.updatedAt : null)
    });
  });
  const profileNote = parseJSON((remote.progress || []).find((item) => item.id === 'trace-profile')?.note);
  const claimedGroupIds = (remote.progress || [])
    .filter(item => /^trace-group-rewards-\d+$/.test(item.id))
    .flatMap(item => {
      const { ids } = parseJSON(item.note);
      return Array.isArray(ids) ? ids : [];
    });
  const unlocked = (remote.outfits || []).filter((item) => OUTFIT_IDS.includes(item.id) && item.unlocked).map((item) => item.id);
  const equipped = (remote.outfits || []).find((item) => OUTFIT_IDS.includes(item.id) && item.equipped)?.id;
  const threads = new Map();
  (remote.conversations || []).forEach((message) => {
    if (!threads.has(message.threadId)) {
      threads.set(message.threadId, {
        id: message.threadId, question: '', createdAt: message.createdAt,
        mode: 'local', answer: '', results: []
      });
    }
    const chat = threads.get(message.threadId);
    if (message.role === 'user') chat.question = message.content;
    if (message.role === 'assistant') {
      chat.mode = modelMode(message.mode);
      chat.answer = typeof message.content === 'string' ? message.content : '';
      chat.results = (message.sources || []).map((source) => ({
        materialId: source.materialId, title: source.title, excerpt: source.quote,
        startOffset: source.start, endOffset: source.end
      }));
    }
    if (message.createdAt < chat.createdAt) chat.createdAt = message.createdAt;
  });
  return {
    version: 1,
    profile: {
      nickname: profileNote.nickname || '同学', outfit: equipped || 'none',
      companionId: normalizePalRef(profileNote.companionId),
      claimedGroupIds: groupRewardIds({ claimedGroupIds }, plans),
      boxCredits: profileNote.boxCredits ?? 1, termMonday: profileNote.termMonday || '',
      unlockedOutfits: [...new Set(['none', ...unlocked])]
    },
    courses, materials, goals, plans,
    chats: [...threads.values()].filter((chat) => chat.question).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  };
}
