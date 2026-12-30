import { modelMode, modelName } from './model-modes.js';

// 两个对话框都走原表单的提交路径。输入法确认候选词时不能提交。
export function bindChatKeys(input, submit) {
  let composing = false;
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; });
  input.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.key !== 'Enter' || event.shiftKey ||
        composing || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat && !submit.disabled && input.value.trim()) input.form.requestSubmit(submit);
  });
}

function element(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function avatar(appearance, outfit, size = 42) {
  const pal = document.createElement('trace-pal');
  pal.setAttribute('aria-hidden', 'true');
  pal.setAttribute('static', '');
  pal.setAttribute('size', size);
  pal.setAttribute('outfit', outfit || 'none');
  pal.appearance = appearance;
  return pal;
}

function byline(appearance, outfit, description) {
  const line = element('div', 'answer-label pc-byline');
  const name = element('strong', '', appearance.name);
  line.append(avatar(appearance, outfit), name, element('span', '', description));
  return line;
}

function sourcesFor(results, openSource) {
  const citations = element('div', 'citation-list');
  results.forEach((result, index) => {
    const button = element('button', 'citation-button');
    button.type = 'button';
    button.append(element('b', '', String(index + 1)), element('span', '', result.title + ' · ' + result.excerpt), element('small', '', '查看原文'));
    button.addEventListener('click', () => openSource(result));
    citations.append(button);
  });
  return citations;
}

// 首页与随身问答共享相同的对话和引用。伙伴是说话者，标注保留实际回答来源。
export function renderConversation(container, { chats, appearance, outfit, openSource, pending, mode, compact = false }) {
  const fragment = document.createDocumentFragment();
  if (!chats.length && !pending) {
    const welcome = element('div', 'pc-welcome');
    const text = element('div', '');
    text.append(element('strong', '', '你好，我是' + appearance.name + '。'),
      element('p', '', '想聊点什么？可以问我问题，也可以一起安排今天的学习。'));
    welcome.append(avatar(appearance, outfit, compact ? 58 : 66), text);
    fragment.append(welcome);
  }
  for (const chat of chats.slice(compact ? -8 : -20)) {
    const message = element('article', 'chat-message');
    const question = element('div', 'chat-question');
    question.append(element('span', '', '你'), element('p', '', chat.question));
    const answer = element('div', 'chat-answer');
    const isModel = modelMode(chat.mode) !== 'local';
    const description = chat.results.length
      ? modelName(chat.mode) + ' · ' + chat.results.length + ' 条依据'
      : isModel ? modelName(chat.mode) + ' · 自由对话' : chat.answer ? '本地建议' : '本地检索';
    answer.append(byline(appearance, outfit, description));
    if (chat.answer) {
      answer.append(element('p', '', chat.answer));
    } else if (isModel) {
      answer.append(element('p', '', '这次没有收到回答，请稍后再试。'));
    } else {
      answer.append(element('p', '', chat.results[0]?.excerpt || '没有找到匹配的原句，换个关键词或补充一份笔记试试。'));
    }
    if (chat.fallback) answer.append(element('small', 'answer-note', '在线服务暂时不可用，本次使用本地模式。'));
    if (chat.results.length) answer.append(sourcesFor(chat.results, openSource));
    message.append(question, answer);
    fragment.append(message);
  }
  if (pending) {
    const progress = element('article', 'chat-message pc-thinking');
    const question = element('div', 'chat-question');
    question.append(element('span', '', '你'), element('p', '', pending));
    progress.append(question, byline(appearance, outfit, mode ? '正在思考…' : '正在翻阅资料…'));
    fragment.append(progress);
  }
  container.replaceChildren(fragment);
}
