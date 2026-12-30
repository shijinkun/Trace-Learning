import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { normalizePalRef, replacePortrait } from '../public/pal-model.js';
import { encodeState } from '../public/learning-encode.js';
import { decodeState } from '../public/learning-decode.js';
import { createWorkspaceWriter } from '../public/workspace-writer.js';
import { savePortrait } from '../public/pal-storage.js';

const ref = 'custom-01234567-89ab-4def-9abc-0123456789ab';
const other = 'custom-12345678-0123-4567-89ab-000000000001';
const draft = { name: '小云', image: 'local-pixels', shape: 'round' };
const sample = {
  profile: { nickname: '同学', companionId: ref, unlockedOutfits: ['none', 'hat'], outfit: 'hat', ...draft },
  courses: [], goals: [], plans: [], materials: [], chats: []
};

test('编号可随学习档案恢复，保存请求不包含图案、裁切信息或自定义名称', () => {
  const encoded = encodeState(sample);
  const json = JSON.stringify(encoded);
  assert.ok(!/local-pixels|小云|round/.test(json));
  assert.equal(decodeState(encoded).profile.companionId, ref);
  const info = encoded.progress.find(p => p.id === 'trace-profile');
  info.note = JSON.stringify({ nickname: '同学', companionId: 'retired' });
  const legacy = decodeState(encoded);
  assert.equal(legacy.profile.companionId, 'sample');
  assert.equal(legacy.profile.outfit, 'hat');
  assert.equal(legacy.profile.nickname, '同学');
  for (const invalid of [null, {}, '', 'sample', 'custom-bad', 'data:image/png;base64,...']) {
    assert.equal(normalizePalRef(invalid), 'sample');
  }
});

test('换图遇到修订冲突时清理新图，且原图可用', async () => {
  const images = new Map([[ref, 'old']]);
  await assert.rejects(replacePortrait(ref, draft, {
    savePortrait: (item) => { images.set(other, item); return other; },
    commitReference: async (value) => { assert.equal(value, other); throw new Error('conflict'); },
    removePortrait: id => images.delete(id)
  }), /conflict/);
  assert.deepEqual([...images], [[ref, 'old']]);
});

test('保存成功再释放旧图，恢复示例不会存一张新图', async () => {
  const log = [];
  const api = {
    savePortrait: () => other,
    commitReference: async id => log.push(['save', id]),
    removePortrait: id => log.push(['remove', id])
  };
  assert.equal(await replacePortrait(ref, draft, api), other);
  assert.equal(await replacePortrait(other, null, api), 'sample');
  assert.deepEqual(log, [['save',other],['remove',ref],['save','sample'],['remove',other]]);
});

test('首页只有制作入口时，衣橱仍同步自定义形象、装扮和恢复操作', async t => {
  const button = () => ({
    label: {}, querySelector() { return this.label; },
    addEventListener(type, handler) { this[type] = handler; },
  });
  const wardrobe = {
    getAttribute(key) { return this[key]; },
    setAttribute(key, value) { this[key] = value; },
  };
  const editButtons = [button(), button()];
  const reset = button();
  const elements = {
    'wardrobe-pal': wardrobe, 'reset-pal': reset, 'pal-title': {}, 'pal-description': {},
  };
  const records = new Map();
  const globals = {
    document: {
      createElement: () => ({ content: { prepend() {} } }),
      getElementById(id) { assert.ok(Object.hasOwn(elements, id), '不应依赖额外的首页元素 ' + id); return elements[id]; },
      querySelectorAll(selector) { assert.equal(selector, '[data-edit-pal]'); return editButtons; },
    },
    customElements: { get: () => undefined, define() {} },
    HTMLElement: class {},
    window: { confirm: () => true },
    localStorage: {
      setItem(key, value) { records.set(key, value); },
      getItem(key) { return records.get(key) ?? null; },
      removeItem(key) { records.delete(key); },
    },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const { createPalController } = await import('../public/pal-controller.js');
  const profile = { companionId: 'sample', outfit: 'none' };
  const updates = [];
  const controller = createPalController({
    getProfile: () => profile,
    commitReference: async id => { profile.companionId = id; },
    onChange: current => updates.push(current.name),
    notify: (text, failed) => assert.ok(!failed, text),
  });
  controller.sync();
  assert.equal(reset.hidden, true);
  for (const btn of editButtons) {
    assert.equal(typeof btn.click, 'function');
    assert.equal(btn.label.textContent, '制作伙伴');
  }
  const portrait = { name: '小云', image: '', shape: 'drop' };
  profile.companionId = savePortrait(portrait);
  controller.sync();
  assert.deepEqual(controller.appearance(), portrait);
  assert.deepEqual(wardrobe.appearance, portrait);
  assert.equal(wardrobe['aria-label'], '试穿装扮的小云');
  assert.equal(reset.hidden, false);
  assert.ok(editButtons.every(btn => btn.label.textContent === '编辑伙伴'));
  profile.outfit = 'hat';
  controller.sync();
  assert.equal(wardrobe.outfit, 'hat');
  await reset.click();
  assert.equal(profile.companionId, 'sample');
  assert.equal(wardrobe.appearance.name, '团子');
  assert.equal(wardrobe.outfit, 'hat');
  assert.equal(records.size, 0);
  assert.equal(reset.hidden, true);
  assert.ok(editButtons.every(btn => !btn.disabled && btn.label.textContent === '制作伙伴'));
  assert.deepEqual(updates, ['团子']);
});

test('同一队列中保存失败不会卡住后续写入，未确认的资料不进入下一次快照', async () => {
  const committed = [];
  const writer = createWorkspaceWriter({ localWrite: async data => {
    if (data === 'bad') throw new Error('quota');
    committed.push(data);
  }});
  const failure = writer.enqueue(async write => { await write('bad'); committed.push('unexpected'); });
  const success = writer.enqueue(write => write('ok'));
  await assert.rejects(failure, /quota/);
  await success;
  assert.deepEqual(committed,['ok']);
});

test('伙伴模块的依赖按层单向流动，界面、存储和学习档案各自独立', () => {
  const root = new URL('../public/', import.meta.url);
  const layers = [
    ['pal-model.js','pal-image.js','bridge.js','outfit-art.js','outfit-catalog.js','model-modes.js','schedule-time.js','schedule-table.js','pal-position.js','canvas-confetti.js','box-gesture.js','box-art.js','social-client.js'],
    ['pal-view.js','pal-storage.js','pal-editor.js','box-sparkles.js','pal-conversation.js','outfit-progress.js','schedule-xlsx.js','social-ui.js'],
    ['learning-encode.js','learning-decode.js','pal-controller.js','group-ui.js','schedule-parser.js','pal-dock.js','box-scene.js','group-switch.js'],
    ['workspace-writer.js','schedule-import.js','blind-box.js'],
    ['app.js']
  ];
  const index = new Map(layers.flatMap((files, i) => files.map(name => [name, i])));
  const files = new Set(readdirSync(root));
  for (const [file, layer] of index) {
    const source = readFileSync(new URL(file, root), 'utf8');
    for (const [, target] of source.matchAll(/(?:from\s+|import\s*(?:\(\s*)?)['"]\.\/([^'"]+\.js)['"]/g)) {
      assert.ok(files.has(target), file + ' 缺少依赖 ' + target);
      assert.ok(index.get(target) < layer, file + ' 不应反向引用 ' + target);
    }
    if (['pal-editor.js','pal-view.js','pal-image.js','pal-model.js'].includes(file)) {
      assert.doesNotMatch(source, /\b(?:fetch|localStorage|sessionStorage)\s*[.(]/);
    }
  }
});
