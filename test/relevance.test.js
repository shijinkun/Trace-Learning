import assert from 'node:assert/strict';
import test from 'node:test';
import { localAnswer, searchMaterials } from '../src/local-engine.js';

const materials = [
  { id: 'study', title: '复习', content: '费曼学习法是一种通过讲解来检验理解的学习方法。\n间隔复习是把复习分散到多个时间点。' },
  { id: 'cell', title: '生物', content: '细胞膜是包围在细胞表面的薄膜，具有保护细胞和控制物质进出的作用。' },
  { id: 'reading', title: '阅读', content: '概括段落大意时，可以先寻找段落中心句，再检查其他句子是否围绕它展开。理解词语含义要联系上下文。' },
];

test('首页三种提问仅引用对应主题，不因“是”“的”“有”等泛词补满三条', () => {
  for (const [question, id, topic] of [
    ['什么是费曼学习法？', 'study', '费曼学习法'],
    ['请解释一下细胞膜有什么作用？', 'cell', '细胞膜'],
    ['如何做间隔复习？', 'study', '间隔复习'],
  ]) {
    const sources = searchMaterials(materials, question);
    assert.deepEqual(sources.map(item => item.materialId), [id]);
    assert.ok(sources[0].quote.includes(topic));
  }
});

test('同一主题可返回多个来源，保留范围过滤、条数上限及精确原文位置', () => {
  const notes = [...materials,
    { id: 'extra', title: '练习', content: '今天的记录。\n费曼学习法要求把概念讲清楚。' },
    { id: 'other', title: '开销', content: '学习用品费用也有计算方法。' },
  ];
  const question = '费曼学习法是什么？';
  const hits = searchMaterials(notes, question);
  assert.deepEqual(hits.map(item => item.materialId), ['study', 'extra']);
  for (const item of hits) {
    const source = notes.find(note => note.id === item.materialId);
    assert.equal(item.quote, source.content.slice(item.start, item.end));
  }
  assert.equal(searchMaterials(notes, question, { limit: 1 }).length, 1);
  assert.deepEqual(searchMaterials(notes, question, { materialIds: ['extra', 'other'] }), hits.slice(1));
});

test('常见口语前后缀不妨碍命中主题，也不单独成为资料依据', () => {
  const notes = [...materials,
    { id: 'plant', title: '植物', content: '光合作用主要在叶绿体内发生。' },
    { id: 'other', title: '课堂', content: '我想了解这项功能，请帮我讲解一下它在哪里发生。' },
  ];
  for (const [question, expected] of [
    ['我想了解费曼学习法', 'study'],
    ['请帮我讲解一下费曼学习法', 'study'],
    ['光合作用发生在哪里', 'plant'],
    ['细胞膜有什么功能', 'cell'],
  ]) {
    assert.deepEqual(searchMaterials(notes, question).map(item => item.materialId), [expected], question);
  }
});

test('没有对应主题或只有提问泛词时保留无匹配提示', () => {
  for (const question of ['什么是量子纠缠？', '请问深度学习的作用是什么？', '这是什么？']) {
    const hits = searchMaterials(materials, question);
    assert.deepEqual(hits, []);
    assert.match(localAnswer(hits), /未在你的学习资料中找到/);
  }
});

test('独立的单字主题和英文大小写仍可检索', () => {
  const notes = [{ id: 'water', title: '笔记', content: '水是液体。\nDNA 是遗传物质。' }];
  assert.equal(searchMaterials(notes, '水')[0].quote, '水是液体。');
  assert.equal(searchMaterials(notes, 'dna')[0].quote, 'DNA 是遗传物质。');
});
