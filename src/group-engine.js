import { HttpError } from './errors.js';

// 私有学习小组：本地模拟同学发言 + 讨论整理。simulate 纯本地同步；analyze 仅在 AssistantService 配置了 client 时才访问网络。
const SPEAKERS = ['me', 'xia', 'yuan'];
const LABELS = { me: '本人', xia: '小夏', yuan: '阿远' };
const ROLE_TEXT = 'me=本人（真实学生，发言代表本人意愿，不能被模拟同学替代）；'
  + 'xia=小夏（擅长概念梳理、联系生活举例）；yuan=阿远（擅长动手、实验、复现和验证）';
const MAX_MESSAGES = 60;
const MAX_TEXT = 200;
const TEXT_BUDGET = 6_000;
const MAX_SUMMARY = 1_200;
const DAY = 86_400_000;
const URGENT_WORDS = ['时间紧', '来不及', '没时间', '赶', '截止', '今晚', '明天', '马上', '半小时', '尽快', '抓紧', 'ddl'];
const CODE_WORDS = ['代码', '编程', '程序', '脚本', '报错', '调试', 'bug', '异常', '堆栈', '编译'];
const CODE_ERROR_WORDS = ['报错', '错误', '异常', '失败', 'bug', '调试', '堆栈', '崩溃', '跑不通', '运行不了', '结果不对'];
const EXPERIMENT_WORDS = ['实验', '对照组', '实验组', '假设', '观察现象', '记录结果', '变量控制', '试管', '显微镜', '溶液'];
const MATH_WORDS = ['数学', '计算', '解题', '例题', '公式', '方程', '几何', '代数', '证明', '推导', '概率', '函数'];
const MEMO_WORDS = ['背诵', '默写', '记忆', '单词', '公式', '定理', '考前', '记不住'];

function textOf(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function clip(text, maximum) {
  const chars = [...text];
  return chars.length <= maximum ? text : `${chars.slice(0, maximum).join('')}…`;
}

function hasAny(text, words) {
  return words.some((word) => text.includes(word));
}

function isMemo(text) {
  return hasAny(text, MEMO_WORDS) || /背(?!景)/u.test(text);
}

const MINUTE = 60_000;
const CHINA_OFFSET = 8 * 60 * MINUTE;
const NUMBER = /[零〇一二两三四五六七八九十百]+|\d+(?:\.\d+)?/gu;

function asNumber(token) {
  if (/^\d/u.test(token)) return token;
  let total = 0, n = 0;
  for (const c of token.replaceAll('两', '二').replaceAll('〇', '零')) {
    if (c === '十' || c === '百') {
      total += (n || 1) * (c === '十' ? 10 : 100);
      n = 0;
    } else {
      n = n * 10 + '零一二三四五六七八九'.indexOf(c);
    }
  }
  return String(total + n);
}

// 只在匹配时间时转换中文数字，避免把“二次函数”变成“2次函数”。
function timeText(text) {
  return text.normalize('NFKC').replace(NUMBER, asNumber).replace(/\s+/gu, '');
}

function minutesIn(text) {
  const input = timeText(text);
  const re = /半个?小时|\d{1,4}(?:\.\d+)?(?:个?半小时|个?小时(?:半|\d{1,2}分(?:钟)?)?|分钟|min(?:utes?)?\b|分(?=内|钟|时间))/giu;
  for (const match of input.matchAll(re)) {
    const before = input.slice(0, match.index);
    const after = input.slice(match.index + match[0].length);
    if (/(?:已经|已|花了|用了|过去|行驶|持续|每隔|每|时长为|长达|\d[:点时.]|\d)$/u.test(before)) continue;
    const context = /(?:有|只剩下?|剩余|剩下?|不超过|限时|至多|可用|留出|给我|用|花|按|在|最多|计划|安排|预算|抽出|能学|能用|控制在|争取|再|还差)$/u.test(before);
    if (!context && !/^(?:内|后|之内|时间|复习|做完|完成|学习|准备|搞定|截止|交)/u.test(after)
      && !(/^(?:$|[，,。；;！!])/u.test(after) && /(?:^|[，,。；;！!])$/u.test(before))) continue;
    const value = match[0];
    const num = Number.parseFloat(value);
    const remainder = value.match(/小时(\d+)分/u);
    const amount = value.startsWith('半') ? 30 : value.includes('小时')
      ? num * 60 + (value.includes('半') ? 30 : Number(remainder?.[1] || 0)) : num;
    if (amount > 0 && amount <= 1440) return Math.max(1, Math.floor(amount));
  }
  return null;
}

// 访客档案没有时区，中文自然时间统一按北京时间计算，不依赖服务器时区。
function deadlineIn(text, now) {
  const input = timeText(text);
  const re = /(今天|今晚|今早|明天|明晚|明早|后天)?(凌晨|早上|上午|中午|下午|傍晚|晚上)?(\d{1,2})(?::(\d{2})|[点时](半|\d{1,2}分?)?)/gu;
  for (const match of input.matchAll(re)) {
    const [, day, period, hourText, colon, spoken] = match;
    const around = input.slice(Math.max(0, match.index - 8), match.index + match[0].length + 7);
    if (!/截止|提交|交付|交稿|上交|到期|之前|以前|前交|前完成|前做完|前复习|不晚于|最迟|ddl/i.test(around)
      && !input.slice(match.index + match[0].length).startsWith('前')) continue;
    if (input[match.index - 1]?.match(/\d/u)) continue;
    let hour = Number(hourText);
    const minute = spoken === '半' ? 30 : Number.parseInt(colon || spoken || '0', 10);
    if (hour > 23 || minute > 59) continue;
    if (/下午|傍晚|晚上|中午|晚/u.test(period || day) && hour < 12) hour += 12;
    if (/凌晨|早/u.test(period || day) && hour === 12) hour = 0;
    const today = Math.floor((now + CHINA_OFFSET) / DAY) * DAY - CHINA_OFFSET;
    const days = day === '后天' ? 2 : day?.startsWith('明') ? 1 : 0;
    let due = today + days * DAY + (hour * 60 + minute) * MINUTE;
    if (due <= now && !day) due += DAY;
    if (due > now) return due;
  }
  return null;
}

function topicOf(text) {
  const raw = textOf(text);
  // 技术问题优先保留具体异常名称。普通“函数”“实验”不触发调试场景。
  const error = raw.match(/\b[A-Za-z_]\w*(?:Error|Exception)\b/u);
  if (error) return error[0];
  const quoted = raw.match(/[「《“](.{1,32}?)[」》”]/u);
  if (quoted) return quoted[1];
  const clauses = raw.split(/[，。！？!?；;,\n]/u).map(s => s.trim()).filter(Boolean);
  const goal = /(?:我想|我希望|我打算|我准备|我要|我来|我要先|我负责|想先|想要|先)?(?:复习|预习|温习|学习(?!法)|学会|学懂|弄清楚|弄懂|搞懂|理解|了解|讨论|准备|梳理|讲清楚|复述|背诵|练习|研究|掌握|解释|分析|调试|复盘|关于|负责|什么是)(?:一下|一下子|下|好|的是|的是关于|有关|关于)?\s*(.+)/u;
  const clean = s => s
    .replace(/^(?:今天|今晚|明天|我们|我想学(?!习)|我想|我来|我要|想要|请问|请帮我|怎么|怎样|如何|学习(?!法)|复习|一下|\s)+/u, '')
    .replace(/(?:为什么|是什么|怎么|如何|能不能|可以吗|到底|到底是|发生在哪|有哪些|应该|不会|好难|能否|的区别是什么|有点难|要多久|时间不够|只剩).*$/u, '')
    .replace(/(?:需要|必须|最迟|希望|想要)?(?:今天|今晚|明天|后天|明晚|下午|上午|晚上|\d{1,2}[:：点时]|\d+分钟).*(?:前|截止|提交|交完).*$/u, '')
    .replace(/(?:一下|一下吧|好吗|吧|呢|吗|呀|啊|了|的|[。！？?！…])$/u, '').trim();
  const useful = s => s && !/^(?:好[的呀啊]?|行|嗯+|谢谢|可以|继续|再来|就这样|试试|试一下|那就试试|对|是的|没问题|那我们试试|这个|它|到哪一步|卡在哪里|一下|你能|我|再说一遍|时间|方向|任务|内容|小组|分工)$/u.test(s);
  for (const clause of clauses) {
    const match = clause.match(goal);
    if (!match) continue;
    const phrase = clean(match[1]);
    if (useful(phrase) && minutesIn(phrase) === null) return clip(phrase, 30);
  }
  for (const clause of clauses) {
    if (minutesIn(clause) !== null || /截止|之前|前交|还剩|分钟|小时|分工|接下来|再试|验证一下|来不及|帮我举个|卡在哪|举个例子/.test(clause)) continue;
    const phrase = clean(clause);
    if (useful(phrase)) return clip(phrase, 30);
  }
  return '';
}

function scenario(text) {
  if (hasAny(text, CODE_WORDS) || /二分查找|排序算法|\b(?:python|javascript|java|typescript|sql|[A-Za-z_]\w*(?:Error|Exception))\b/iu.test(text)) {
    return hasAny(text, CODE_ERROR_WORDS) || /Error|Exception/iu.test(text) ? 'debug' : 'code';
  }
  if (hasAny(text, EXPERIMENT_WORDS)) return 'experiment';
  if (hasAny(text, MATH_WORDS)) return 'math';
  if (isMemo(text)) return 'memo';
  return 'concept';
}

export function simulate(text) {
  const raw = textOf(text);
  const topic = topicOf(raw);
  if (!topic) return {
    xia: '接着上一个问题，你会怎么用一句话解释它？',
    yuan: '我们可以挑一个最小的例子，看看结论是否成立。'
  };
  const subject = '「' + topic + '」';
  const minutes = minutesIn(raw);
  const limit = minutes ? '只有 ' + minutes + ' 分钟，我们先做一件事。' : '';
  const kind = scenario(raw);
  let xia, yuan;
  switch (kind) {
    case 'debug':
      xia = subject + '出现之前，你原本期待程序返回什么？先记下预期值。';
      yuan = '给我一组能复现报错的最小输入。可以先检查触发位置，再换一个边界值对比。';
      break;
    case 'code':
      xia = '先用一句话描述' + subject + '的输入、输出和约束。';
      yuan = '先手算一个普通用例，再试空输入或边界值，核对两次输出。';
      break;
    case 'experiment':
      xia = '先说清' + subject + '在实验中起什么作用。你预计改变条件后会看到什么？';
      yuan = '我建议先列实验组和对照组，只改一个变量，把预期现象和观察指标写在同一张表里。';
      break;
    case 'math':
      xia = '说说' + subject + '里每个量的含义，再举一个满足条件的例子。';
      yuan = '选一组简单数值代入，先估结果再计算。换一个边界值，检查结论是否还成立。';
      break;
    case 'memo':
      xia = '把' + subject + '和熟悉的场景联系起来，试着用几个关键词串起意思。';
      yuan = '盖住资料默写一遍，再对照原文，只标出漏掉的词。';
      break;
    default:
      xia = subject + '可以先讲给没学过的人听。你能用生活里的一个例子解释它吗？';
      yuan = '我建议先不看资料复述，再对照原文，圈出一个讲不清的地方。';
  }
  return { xia: limit + xia, yuan };
}

export async function analyze(input) {
  const { messages, mode, userId, assistant } = input ?? {};
  const kind = mode === 'division' ? 'division' : (mode === 'summary' || mode === undefined) ? 'summary' : null;
  if (!kind) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'mode 仅支持 summary 或 division', { field: 'mode' });
  }
  const thread = normalizeThread(messages);
  const digest = digestThread(thread);
  const local = localResult(digest, kind);
  if (!assistant || !assistant.client || thread.length === 0) return local;

  // 复用 AssistantService 的窗口限流：超限直接抛出，不静默降级。
  assistant.userLimiter?.consume(typeof userId === 'string' && userId ? userId : 'anonymous');
  assistant.globalLimiter?.consume('global');
  try {
    return await modelResult(assistant, thread, kind, digest);
  } catch {
    // 模型失败或字段不合规：明确回退本地，不假装是模型结果。
    return local;
  }
}

function normalizeThread(messages) {
  if (!Array.isArray(messages)) return [];
  const thread = [];
  let budget = TEXT_BUDGET;
  for (const item of messages.slice(-MAX_MESSAGES).reverse()) {
    if (!item || typeof item !== 'object' || !SPEAKERS.includes(item.speaker)) continue;
    const text = clip(textOf(item.text), MAX_TEXT);
    if (!text) continue;
    budget -= [...text].length;
    if (budget < 0) break;
    thread.unshift({ speaker: item.speaker, text });
  }
  return thread;
}

// 只从本人发言中识别意图；近期的时间补充和“继续”可沿用上一条明确主题。
function digestThread(thread) {
  const mine = thread.filter(item => item.speaker === 'me').reverse();
  const now = Date.now();
  let topic = '', intent = '', minutes = null, deadline = null, urgent = false, kind = 'concept';
  for (const { text } of mine) {
    minutes ??= minutesIn(text);
    deadline ??= deadlineIn(text, now);
    urgent ||= hasAny(text, URGENT_WORDS);
    topic = topicOf(text);
    if (topic) {
      intent = clip(text, 90);
      kind = scenario(text);
      break;
    }
  }

  // 显式交付时间和实际可用的学习时长是两个独立条件。
  const budget = deadline ? Math.min(minutes ?? Infinity, Math.floor((deadline - now) / MINUTE)) : minutes;
  const fallback = urgent ? 240 : ['debug', 'code'].includes(kind) ? 1440 : 2880;
  const due = deadline ?? now + (minutes ?? fallback) * MINUTE;
  return { topic, intent, count: thread.length, kind, budget: budget === null ? null : Math.max(1, budget), dueAt: new Date(due).toISOString() };
}

// 三项可以同时进行。每个角色的任务都必须能在本人声明的时间内独立完成。
const EXERCISES = {
  experiment: [
    ['预测实验现象', '一张标出实验条件和预期现象的对照表', '先写下预测，再判断观察结果能否支持它。'],
    ['解释实验原理', '一句假设和它的依据', '小夏把概念和可观察的现象联系起来。'],
    ['设计对照组', '实验组、对照组及唯一改变的变量', '阿远检查对照条件是否一致。'],
  ],
  math: [
    ['独立解一道例题', '一个代入过程和计算结果', '用具体数值检查能否独立应用公式。'],
    ['解释公式的条件', '变量含义与适用范围', '小夏帮助分清定义和适用条件。'],
    ['验算边界值', '一组边界值和验算结果', '阿远用边界情况检验结论。'],
  ],
  debug: [
    ['定位触发报错的步骤', '一条最小复现记录，包含输入和实际报错', '先缩小问题范围，再决定修复位置。'],
    ['说明预期行为', '一句说明输入约束和预期结果的话', '小夏对照需求梳理正常行为。'],
    ['设计回归用例', '一个失败用例和一个正常用例', '阿远比较两组输入，找出差异。'],
  ],
  code: [
    ['写出关键步骤', '一段伪代码或可运行的最小示例', '独立写出思路后，更容易发现遗漏的条件。'],
    ['梳理输入与输出', '一条输入限制和对应输出', '小夏厘清需求中的概念。'],
    ['设计测试用例', '普通输入和边界输入的预期输出', '阿远检查边界情况。'],
  ],
  memo: [
    ['闭卷回忆关键词', '一条默写记录，标出遗漏处', '对照原文找出真正需要重复记忆的内容。'],
    ['整理记忆线索', '一个串起关键词的例子', '小夏负责建立概念间的联系。'],
    ['设计自测题', '一道填空题和答案', '阿远用题目检验记忆效果。'],
  ],
  concept: [
    ['用自己的话复述', '一句解释和一个仍不确定的点', '尝试脱离资料讲述，找到理解上的空白。'],
    ['联系生活举例', '一个生活例子与对应的知识点', '小夏帮助把抽象概念具体化。'],
    ['设计自测问题', '一道简短的应用题和核对依据', '阿远用实际例子检查理解。'],
  ],
};

function localResult(d, kind) {
  const tasks = EXERCISES[d.kind];
  const subject = d.topic ? '「' + d.topic + '」' : '这次讨论';
  const brief = d.budget !== null && d.budget <= 2;
  const limit = d.budget === null ? '' : '每人最多用 ' + d.budget + ' 分钟。';
  const intent = d.intent && d.intent !== d.topic ? '你提到“' + d.intent.replace(/[。！]$/u, '') + '”。' : '';
  const summary = !d.count ? '暂时没有可整理的发言。先说说你想学的主题和可用时间。'
    : '本轮聚焦' + subject + '。' + intent + limit + '建议由小夏' + tasks[1][0] + '，阿远' + tasks[2][0]
      + '。你可以先' + tasks[0][0] + '，再把发现的问题带回讨论。';
  const assignments = kind === 'summary' ? [] : SPEAKERS.map((assignee, i) => {
    const [action, deliverable, reason] = tasks[i];
    return {
      assignee, title: subject + ' · ' + action, reason,
      deliverable: brief ? '一行速记：' + deliverable.split(/[，、]/u)[0] : deliverable,
      duration: Math.min(d.budget ?? 180, [15, 10, 15][i]), dueAt: d.dueAt,
    };
  });
  return { source: 'local', summary, assignments };
}

function bounded(value, maximum) {
  const text = textOf(value);
  if (!text || [...text].length > maximum) throw new Error('FIELD_INVALID');
  return text;
}

function validAssignments(value) {
  if (!Array.isArray(value) || value.length !== 3) throw new Error('ASSIGNMENTS_INVALID');
  const now = Date.now();
  const horizon = now + 90 * DAY;
  const seen = new Set();
  const items = value.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('ASSIGNMENT_INVALID');
    if (!SPEAKERS.includes(item.assignee) || seen.has(item.assignee)) throw new Error('ASSIGNEE_INVALID');
    seen.add(item.assignee);
    if (!Number.isInteger(item.duration) || item.duration < 1 || item.duration > 180) throw new Error('DURATION_INVALID');
    const due = typeof item.dueAt === 'string' ? Date.parse(item.dueAt) : Number.NaN;
    if (!Number.isFinite(due) || due <= now || due > horizon) throw new Error('DUE_INVALID');
    return {
      assignee: item.assignee,
      title: bounded(item.title, 80),
      reason: bounded(item.reason, 200),
      deliverable: bounded(item.deliverable, 200),
      duration: item.duration,
      dueAt: new Date(due).toISOString(),
    };
  });
  return items.sort((left, right) => SPEAKERS.indexOf(left.assignee) - SPEAKERS.indexOf(right.assignee));
}

async function modelResult(assistant, thread, kind, digest) {
  const transcript = thread.map((item, index) => `${index + 1}.${LABELS[item.speaker]}：${item.text}`).join('\n');
  const shape = kind === 'division'
    ? '{"summary":"中文总结","assignments":[{"assignee":"me 或 xia 或 yuan","title":"任务标题","reason":"为什么派给他","deliverable":"具体交付物","duration":整数分钟,"dueAt":"未来90天内的ISO时间"}]}'
    : '{"summary":"中文总结","assignments":[]}';
  const content = await assistant.client.complete([
    {
      role: 'system',
      content: `你是中文学习小组的讨论整理员，只依据下面的对话整理，不补造事实。成员：${ROLE_TEXT}。`
        + 'me 的发言只代表本人意愿，不要替他表态或替他决定；xia、yuan 是模拟同学，不能声称已经完成任何事。'
        + (kind === 'division' ? '按各自特长分派，me、xia、yuan 各 1 项且不重复。' : '')
        + (kind === 'division' && digest.budget !== null ? '每人至多 ' + Math.min(180, digest.budget) + ' 分钟，dueAt 统一使用 ' + digest.dueAt + '。' : '')
        + `只输出JSON对象：${shape}`,
    },
    { role: 'user', content: `对话（${thread.length} 条）：\n${transcript}` },
  ], { json: true, temperature: 0.3, maxTokens: 1_400 });

  const parsed = JSON.parse(content);
  const summary = textOf(parsed?.summary);
  if (!summary || [...summary].length > MAX_SUMMARY) throw new Error('SUMMARY_INVALID');
  const assignments = kind === 'division' ? validAssignments(parsed?.assignments) : [];
  if (digest.budget !== null && assignments.some(a => a.duration > digest.budget || a.dueAt !== digest.dueAt)) {
    throw new Error('PLAN_LIMIT_EXCEEDED');
  }
  return { source: assistant.client.provider || 'deepseek', summary, assignments };
}
