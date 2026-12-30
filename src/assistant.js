import { randomUUID } from 'node:crypto';
import { ChatClient, FixedWindowRateLimiter } from './chat-client.js';
import { assertAllowedKeys, HttpError } from './errors.js';
import { localAnswer, localQuiz, searchMaterials } from './local-engine.js';

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const LOCAL_MODEL = 'local-retrieval-v1';

function stringField(value, field, maximum, allowEmpty = false) {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim()) || value.length > maximum) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${field} 必须是${allowEmpty ? '' : '非空 '}字符串且不超过 ${maximum} 字符`, { field });
  }
  return value;
}

function modeField(value) {
  const mode = value === undefined ? 'auto' : value;
  if (!['auto', 'local', 'deepseek', 'duanyan'].includes(mode)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'mode 仅支持 auto、local、deepseek、duanyan', { field: 'mode' });
  }
  return mode;
}

function normalizedAnswer(value) {
  return value.normalize('NFKC')
    .replace(/[A-Z]/g, (letter) => letter.toLowerCase())
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

export class AssistantService {
  constructor(database, learning, modelConfig, fetchImpl) {
    this.database = database;
    this.learning = learning;
    this.modelConfig = modelConfig;
    this.client = modelConfig.apiKey ? new ChatClient(modelConfig, fetchImpl) : null;
    this.userLimiter = new FixedWindowRateLimiter(modelConfig.requestsPerMinute, 60_000, modelConfig.provider);
    this.globalLimiter = new FixedWindowRateLimiter(modelConfig.requestsPerMinute, 60_000, modelConfig.provider);
  }

  get defaultMode() {
    return this.client?.provider || 'local';
  }

  get defaultModel() {
    return this.client ? this.modelConfig.model : LOCAL_MODEL;
  }

  resolveMode(requested, userId) {
    const mode = modeField(requested);
    if (mode === 'local') return 'local';
    if (mode !== 'auto' && mode !== this.defaultMode) {
      throw new HttpError(503, mode === 'duanyan' ? 'DUANYAN_NOT_CONFIGURED' : 'DEEPSEEK_NOT_CONFIGURED',
        '指定的模型服务尚未配置，请使用 local 或 auto 模式');
    }
    if (!this.client) {
      return 'local';
    }
    this.userLimiter.consume(userId);
    this.globalLimiter.consume('global');
    return this.defaultMode;
  }

  async ask(userId, body) {
    assertAllowedKeys(body, new Set(['question', 'materialIds', 'limit', 'mode', 'threadId']));
    const question = stringField(body.question, 'question', 1_000);
    const threadId = body.threadId === undefined ? 'default' : stringField(body.threadId, 'threadId', 80);
    if (body.limit !== undefined && (!Number.isInteger(body.limit) || body.limit < 1 || body.limit > 5)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'limit 必须是 1 到 5 之间的整数', { field: 'limit' });
    }
    if (body.materialIds !== undefined) {
      if (!Array.isArray(body.materialIds) || body.materialIds.length > 50
        || body.materialIds.some((id) => typeof id !== 'string' || !ID_PATTERN.test(id))) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'materialIds 必须是最多 50 个有效 ID 的数组', { field: 'materialIds' });
      }
    }

    const mode = this.resolveMode(body.mode, userId);
    const { state } = this.learning.snapshot(userId);
    const sources = searchMaterials(state.materials, question, {
      materialIds: body.materialIds,
      limit: body.limit ?? 3,
    });
    const answer = mode !== 'local' ? await this.client.answer(question, sources) : localAnswer(sources, question);
    const revision = this.learning.recordExchange(userId, threadId, question, answer, mode, sources);
    return {
      mode,
      model: mode !== 'local' ? this.modelConfig.model : LOCAL_MODEL,
      answer,
      sources,
      revision,
    };
  }

  async createQuiz(userId, body) {
    assertAllowedKeys(body, new Set(['materialId', 'count', 'mode']));
    if (body.materialId !== undefined && (typeof body.materialId !== 'string' || !ID_PATTERN.test(body.materialId))) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'materialId 格式无效', { field: 'materialId' });
    }
    const count = body.count === undefined ? 3 : body.count;
    if (!Number.isInteger(count) || count < 1 || count > 5) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'count 必须是 1 到 5 之间的整数', { field: 'count' });
    }
    const mode = this.resolveMode(body.mode, userId);
    const { state } = this.learning.snapshot(userId);
    if (body.materialId && !state.materials.some((material) => material.id === body.materialId)) {
      throw new HttpError(404, 'MATERIAL_NOT_FOUND', '学习资料不存在');
    }

    if (mode === 'local') {
      const items = localQuiz(state.materials, { materialId: body.materialId, count });
      return this.storeQuiz(userId, mode, items);
    }

    const candidates = localQuiz(state.materials, { materialId: body.materialId, count: 5 });
    if (candidates.length === 0) {
      throw new HttpError(422, 'NO_PRACTICE_CONTENT', '资料缺少至少 8 个字符且含可抽取关键词的句子');
    }
    const sources = [...new Map(candidates.map((item) => [`${item.source.materialId}:${item.source.start}`, item.source])).values()];
    const generated = await this.client.quiz(sources, count);
    const items = generated.map((item) => ({ id: randomUUID(), ...item }));
    return this.storeQuiz(userId, mode, items);
  }

  storeQuiz(userId, mode, items) {
    if (items.length === 0) {
      throw new HttpError(422, 'NO_PRACTICE_CONTENT', '资料缺少至少 8 个字符且含可抽取关键词的句子');
    }
    const quiz = {
      id: randomUUID(),
      mode,
      items,
      expiresAt: Date.now() + 2 * 60 * 60 * 1_000,
    };
    this.database.saveQuiz(userId, quiz);
    return {
      quizId: quiz.id,
      mode,
      model: mode !== 'local' ? this.modelConfig.model : LOCAL_MODEL,
      expiresAt: new Date(quiz.expiresAt).toISOString(),
      items: items.map((item) => ({ id: item.id, prompt: item.prompt, source: item.source })),
    };
  }

  feedback(userId, body) {
    assertAllowedKeys(body, new Set(['quizId', 'answers']));
    if (typeof body.quizId !== 'string' || !ID_PATTERN.test(body.quizId)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'quizId 格式无效', { field: 'quizId' });
    }
    if (!Array.isArray(body.answers) || body.answers.length < 1 || body.answers.length > 5) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'answers 必须包含 1 到 5 项', { field: 'answers' });
    }
    const quiz = this.database.getQuiz(userId, body.quizId);
    if (!quiz) throw new HttpError(404, 'QUIZ_NOT_FOUND', '练习不存在、已过期或不属于当前访客');
    if (body.answers.length !== quiz.items.length) {
      throw new HttpError(400, 'ANSWER_COUNT_MISMATCH', '必须回答练习中的全部题目');
    }

    const submitted = new Map();
    for (const answer of body.answers) {
      if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'answers 的每一项都必须是对象');
      }
      assertAllowedKeys(answer, new Set(['questionId', 'answer']));
      if (typeof answer.questionId !== 'string' || !ID_PATTERN.test(answer.questionId)) {
        throw new HttpError(400, 'VALIDATION_ERROR', 'answers 中的 questionId 无效');
      }
      stringField(answer.answer, 'answer', 5_000, true);
      if (submitted.has(answer.questionId)) {
        throw new HttpError(400, 'DUPLICATE_ANSWER', '同一题目不能重复作答');
      }
      submitted.set(answer.questionId, answer.answer);
    }

    const results = quiz.items.map((item) => {
      if (!submitted.has(item.id)) {
        throw new HttpError(400, 'UNKNOWN_QUESTION', '答案与练习题目不匹配');
      }
      const expected = normalizedAnswer(item.answer);
      const actual = normalizedAnswer(submitted.get(item.id));
      const negated = /不|没|无|非|错/u.test(actual.replace(expected, ''));
      const correct = actual.length > 0 && (actual === expected
        || (expected.length >= 2 && actual.includes(expected) && !negated));
      return {
        questionId: item.id,
        correct,
        expectedAnswer: item.answer,
        feedback: correct ? '回答正确，已掌握这一知识点。' : '答案还不准确，请对照原文复习后再次尝试。',
        source: item.source,
      };
    });
    const incorrect = results.filter((result) => !result.correct);
    let taskDraft = null;
    if (incorrect.length > 0) {
      const first = incorrect[0];
      taskDraft = {
        title: `复习：${first.source.title}`,
        detail: `对照原文复习 ${incorrect.length} 个未掌握的知识点，并重新完成练习。`,
        dueDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
        estimatedMinutes: Math.min(60, 10 + incorrect.length * 5),
        status: 'todo',
        tags: ['复习'],
        materialId: first.source.materialId,
      };
    }
    return {
      mode: quiz.mode,
      results,
      score: { correct: results.length - incorrect.length, total: results.length },
      taskDraft,
    };
  }
}
