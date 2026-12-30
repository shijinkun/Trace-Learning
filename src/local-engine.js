import { randomUUID } from 'node:crypto';

const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const stopWords = new Set([
  '什么', '是什么', '为什么', '怎么', '怎样', '如何', '请问', '一下', '我们', '你们', '他们', '这个', '那个',
  '可以', '应该', '因为', '所以', '如果', '已经', '还是', '以及', '进行', '相关', '内容', '资料', '问题',
  'what', 'why', 'how', 'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were',
]);

function foldAscii(value) {
  return value.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

function usefulTerm(term) {
  const value = term.trim();
  if (!value || stopWords.has(value) || /^[\p{P}\p{S}\s]+$/u.test(value)) return false;
  if (/^\d+$/u.test(value)) return false;
  return [...value].length <= 40;
}

// 只在提问中剔除连接词和问法，不影响主动复习的关键词提取。
const queryFillers = new Set([
  '是', '的', '了', '有', '在', '和', '与', '或', '对', '跟', '中', '这', '那', '它', '吗', '呢', '请',
  '我', '我想', '想', '帮', '给', '能', '能不能', '要', '做', '讲', '讲解', '了解', '知道', '解释', '介绍',
  '哪些', '哪里', '什么样', '关于', '根据', '简单', '具体', '主要', '请教', '说明', '理解', '叫做', '指',
  '作用', '功能', '步骤', '区别', '发生', '安排', '并', '并且', '顺便', '同时', '结合',
]);

function termsFor(text) {
  const terms = new Set();
  let phrase = '';
  const flush = () => {
    if (phrase) terms.add(phrase);
    phrase = '';
  };
  for (const { segment, isWordLike } of segmenter.segment(foldAscii(text))) {
    if (!isWordLike || !usefulTerm(segment) || queryFillers.has(segment)) {
      flush();
    } else if (/^\p{Script=Han}+$/u.test(segment)) {
      // 分词器会拆开“费 / 曼 / 学习 / 法”，不能让一个“费”也成为独立依据。
      phrase += segment;
    } else {
      flush();
      terms.add(segment);
    }
  }
  flush();
  return [...terms];
}

function occurrenceScore(content, term) {
  let count = 0;
  let first = -1;
  let offset = 0;
  while (count < 20) {
    const index = content.indexOf(term, offset);
    if (index < 0) break;
    if (first < 0) first = index;
    count += 1;
    offset = index + Math.max(term.length, 1);
  }
  return { count, first };
}

function exactQuote(content, foldedContent, terms) {
  let match = null;
  for (const term of terms) {
    const occurrence = occurrenceScore(foldedContent, term);
    if (occurrence.first >= 0 && (!match || term.length > match.term.length)) {
      match = { term, index: occurrence.first };
    }
  }
  if (!match) return null;

  let start = Math.max(0, match.index - 100);
  for (let index = match.index - 1; index >= Math.max(0, match.index - 160); index -= 1) {
    if ('。！？!?\n'.includes(content[index])) {
      start = index + 1;
      break;
    }
  }
  let end = Math.min(content.length, start + 320);
  const afterMatch = match.index + match.term.length;
  for (let index = afterMatch; index < Math.min(content.length, afterMatch + 220); index += 1) {
    if ('。！？!?\n'.includes(content[index])) {
      end = Math.min(index + 1, start + 320);
      break;
    }
  }
  while (start < end && /\s/u.test(content[start])) start += 1;
  while (end > start && /\s/u.test(content[end - 1])) end -= 1;
  return { quote: content.slice(start, end), start, end };
}

export function searchMaterials(materials, question, { materialIds, limit = 3 } = {}) {
  const terms = termsFor(question);
  if (terms.length === 0) return [];
  const allowed = materialIds ? new Set(materialIds) : null;
  const matches = [];
  for (const material of materials) {
    if (allowed && !allowed.has(material.id)) continue;
    const foldedContent = foldAscii(material.content);
    let score = 0;
    for (const term of terms) {
      const occurrence = occurrenceScore(foldedContent, term);
      if (occurrence.count > 0) score += occurrence.count * Math.min([...term].length, 8);
    }
    if (score === 0) continue;
    const excerpt = exactQuote(material.content, foldedContent, terms);
    if (!excerpt || !excerpt.quote) continue;
    matches.push({
      score,
      source: { materialId: material.id, title: material.title, ...excerpt },
    });
  }
  return matches
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map(({ source }) => source);
}

export function localAnswer(sources = [], question = '') {
  if (sources.length === 0) {
    const query = question.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
    if (/^(?:团子|小团子)?(?:你好|您好|嗨|哈喽|早安|早上好|下午好|晚上好|在吗|hello|hi)(?:呀|啊|哇|团子|小团子)?$/.test(query)) {
      return '你好呀，我是团子。今天想从哪门课开始？本地模式下，我可以帮你查笔记，也可以一起定个复习节奏。';
    }
    if (/^(?:团子)?(?:你是谁|介绍一下自己|你能做什么|你叫什么名字)$/.test(query)) {
      return '我是团子，你的学习伙伴。本地模式下可以帮你查找笔记原文，想检验自己记住了多少，也可以打开“主动复习”。';
    }
    if (/(?:学习|复习|备考)计划|安排(?:学习|复习)/.test(query)) {
      return '本地模式先给你一个通用安排。用前 20% 的时间列出目标，中间 60% 合上笔记做一道题或讲一遍，最后 20% 对照原文订正。选好任务后，可以到“我的计划”里添加。';
    }
    if (!question.trim()) return '未在你的学习资料中找到可核实内容。';
    return '我现在处于本地模式，暂时不能自由回答这个问题，也没找到相关笔记。你可以换个关键词查笔记，或在接入对话模型后继续聊。';
  }
  return `根据你的学习资料，最相关的原文如下：\n${sources.map((source, index) => `[${index + 1}] ${source.quote}`).join('\n')}`;
}

function passages(material) {
  const results = [];
  const pattern = /[^。！？!?\n]{8,180}[。！？!?]?/gu;
  for (const match of material.content.matchAll(pattern)) {
    let start = match.index;
    let end = start + match[0].length;
    while (start < end && /\s/u.test(material.content[start])) start += 1;
    while (end > start && /\s/u.test(material.content[end - 1])) end -= 1;
    if (end - start < 8) continue;
    results.push({
      text: material.content.slice(start, end),
      source: { materialId: material.id, title: material.title, quote: material.content.slice(start, end), start, end },
    });
  }
  return results;
}

function keywordFor(passage) {
  const candidates = [];
  for (const part of segmenter.segment(foldAscii(passage))) {
    const word = part.segment.trim();
    const length = [...word].length;
    if (!part.isWordLike || !usefulTerm(word) || length < 2 || length >= [...passage].length) continue;
    if (!/[\p{Script=Han}A-Za-z]/u.test(word)) continue;
    candidates.push(word);
  }
  candidates.sort((left, right) => right.length - left.length);
  return candidates[0] ?? null;
}

export function localQuiz(materials, { materialId, count = 3 } = {}) {
  const questions = [];
  const seen = new Set();
  for (const material of materials) {
    if (materialId && material.id !== materialId) continue;
    for (const passage of passages(material)) {
      const answer = keywordFor(passage.text);
      if (!answer) continue;
      const answerIndex = foldAscii(passage.text).indexOf(answer);
      if (answerIndex < 0) continue;
      const prompt = `根据资料《${material.title}》补全原文：${passage.text.slice(0, answerIndex)}【____】${passage.text.slice(answerIndex + answer.length)}`;
      if (seen.has(prompt)) continue;
      seen.add(prompt);
      questions.push({ id: randomUUID(), prompt, answer, source: passage.source });
      if (questions.length >= count) return questions;
    }
  }
  return questions;
}
