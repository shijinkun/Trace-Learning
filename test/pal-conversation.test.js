import assert from 'node:assert/strict';
import test from 'node:test';
import { renderConversation } from '../public/pal-conversation.js';

// 只记录节点，不解码用户图案。两个入口通过同一份记录渲染。
class NodeStub {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
  }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(name, fn) { this[name] = fn; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  walk() { return [this, ...this.children.flatMap(item => item.walk())]; }
}
function fixture(t) {
  const original = globalThis.document;
  globalThis.document = {
    createElement: tag => new NodeStub(tag),
    createDocumentFragment: () => new NodeStub('fragment')
  };
  t.after(() => {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  });
  return new NodeStub('root');
}

test('主页和随身问答都用自定义伙伴署名、穿戴、来源和原文引用', t => {
  const root = fixture(t);
  const result = {title:'测试资料',excerpt:'一段原文'};
  const appearance = {name:'雪团',shape:'drop'};
  const chat = {question:'我的问题',answer:'<回答照原文展示>',mode:'duanyan',results:[result]};
  for (const compact of [true,false]) {
    let opened;
    renderConversation(root,{appearance,outfit:'hat',chats:[chat],compact,openSource:item=>{opened=item;}});
    const nodes = root.walk();
    const face = nodes.find(item=>item.tag==='trace-pal');
    assert.equal(face.appearance,appearance);
    assert.equal(face.outfit,'hat');
    assert.ok(nodes.find(item=>item.tag==='strong' && item.textContent==='雪团'));
    assert.ok(nodes.find(item=>item.textContent==='书生·端砚 · 1 条依据'));
    assert.ok(nodes.find(item=>item.textContent===chat.answer));
    nodes.find(item=>item.tag==='button').click();
    assert.equal(opened,result);
  }
});

test('小窗只展示最近 8 条，等待中不冒充已收到模型回答', t => {
  const root = fixture(t);
  const chats = Array.from({length:21},(_,i)=>({question:'提问'+i,mode:'local',results:[]}));
  renderConversation(root,{appearance:{name:'团子'},chats,compact:true,pending:'新的问题'});
  const nodes = root.walk();
  assert.equal(nodes.filter(n=>n.tag==='article').length,9);
  assert.equal(nodes.filter(n=>n.textContent?.includes('本地检索')).length,8);
  assert.ok(nodes.find(n=>n.textContent==='新的问题'));
  assert.ok(nodes.find(n=>n.textContent==='正在翻阅资料…'));
  assert.ok(!nodes.find(n=>n.textContent?.includes('端砚')));
});
