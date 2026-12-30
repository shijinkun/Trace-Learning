import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bindChatKeys } from '../public/pal-conversation.js';
import { avoidComposer } from '../public/pal-position.js';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const form = /<form\b[^>]*\sid=["']ask-form["'][^>]*>[\s\S]*?<\/form>/i.exec(html);

test('首页先展示团子的对话记录，再提供继续提问的输入区', () => {
  const history = /\sid=["']chat-list["']/i.exec(html);
  assert.ok(history, '缺少对话记录');
  assert.ok(form, '缺少提问表单');
  assert.ok(history.index < form.index, '对话记录应排在输入区上方');
});

test('移动输入区后，资料选择、问题输入和发送仍属于同一个提问表单', () => {
  assert.ok(form, '缺少提问表单');
  assert.match(form[0], /<select\b[^>]*\sid=["']ask-material["']/i);
  assert.match(form[0], /<textarea\b[^>]*\sid=["']ask-input["']/i);
  assert.match(form[0], /<button\b[^>]*\stype=["']submit["']/i);
});

function composer() {
  const input = new EventTarget();
  const button = { disabled: false };
  const sent = [];
  input.form = { requestSubmit(submitter) {
    assert.equal(submitter, button);
    sent.push(input.value);
  } };
  input.value = '一条消息';
  bindChatKeys(input, button);
  const enter = (options = {}) => {
    const event = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' }, options);
    input.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { input, button, sent, enter };
}

test('Enter 走发送表单，Shift + Enter 保留换行，长按、空白和正在回复时不重复发送', () => {
  const { input, button, sent, enter } = composer();
  assert.equal(enter({shiftKey:true}), false);
  assert.equal(enter(), true);
  assert.equal(enter({repeat:true}), true);
  button.disabled = true;
  input.value = '下一条草稿';
  assert.equal(enter(), true);
  assert.equal(input.value, '下一条草稿');
  button.disabled = false;
  input.value = '  \n';
  assert.equal(enter(), true);
  assert.deepEqual(sent, ['一条消息']);
});

test('中文输入法确认候选词时不拦截按键，结束组词后可正常发送', () => {
  const { input, sent, enter } = composer();
  input.dispatchEvent(new Event('compositionstart'));
  assert.equal(enter(), false);
  input.dispatchEvent(new Event('compositionend'));
  assert.equal(enter({isComposing:true}), false);
  assert.equal(enter({keyCode:229}), false);
  assert.deepEqual(sent, []);
  assert.equal(enter(), true);
  assert.deepEqual(sent, ['一条消息']);
});

test('手机浮动伙伴会让开发送区，移开后还原原位置', () => {
  const screen = { width:390, height:844 };
  const box = { width:68, height:90 };
  const preferred = { x:310, y:530 };
  const rect = { left:34, right:350, width:316, top:502, bottom:614 };
  assert.ok(avoidComposer(preferred, screen, box, rect).y > rect.bottom);
  const shorter = { ...screen, height:650 };
  assert.ok(avoidComposer(preferred, shorter, box, rect).y + box.height < rect.top);
  assert.deepEqual(avoidComposer(preferred, screen, box, { ...rect, top:0, bottom:112 }), { x:310, y:530 });
});
