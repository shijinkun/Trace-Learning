import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDuanyanConfig } from '../src/duanyan-config.js';
import { checkDuanyan } from '../src/check-duanyan.js';
import { ChatClient, FixedWindowRateLimiter } from '../src/chat-client.js';
import { loadConfig } from '../src/config.js';
import { createApplication } from '../src/app.js';

const env = { TRACE_DUANYAN_CONFIG:fileURLToPath(new URL('../duanyan.example.json',import.meta.url)) };
const keyOnly = { ...env, DUANYAN_API_KEY: 'test-placeholder', DUANYAN_MODEL: '' };
const configured = { ...keyOnly, DUANYAN_MODEL: 'test-chat-MinerU' };

test('无密钥和不符合 MDIC 后缀的配置均在联网前停止，不自动追加模型名', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error('禁止联网'); };
  assert.equal((await checkDuanyan(env, fetchImpl)).exitCode, 2);
  for (const model of ['test-chat', 'test-chat-mineru', 'test-chat-MinerU-preview', '-MinerU', 'two words-MinerU', 'test-placeholder-MinerU']) {
    const options = { ...keyOnly, DUANYAN_MODEL: model };
    assert.throws(() => readDuanyanConfig(options), /-MinerU/);
    const result = await checkDuanyan(options, fetchImpl);
    assert.equal(result.exitCode, 1);
    assert.match(result.message, /未发起请求.*-MinerU/);
    assert.doesNotMatch(result.message, /test-placeholder/);
  }
  assert.equal(calls, 0);
});

test('只给密钥时只列出 data[].id 的精确后缀结果，不显示决策模型或含密钥的条目', async () => {
  const calls = [];
  const result = await checkDuanyan(keyOnly, async (url, init) => {
    calls.push({ url, init });
    return Response.json({
      data: [
        { id: 'test-chat-MinerU' }, { id: 'test-chat-MinerU' }, { id: 'test-b-MinerU' },
        { id: 'ignore' }, { id: 'ignore-mineru' }, { name: 'not-id-MinerU' }, null,
        { id: 'echo-test-placeholder-MinerU' }, { id: 'control\nline-MinerU' },
      ],
      models: [{ name: 'decision-MinerU' }],
    });
  });
  assert.equal(result.exitCode, 0);
  assert.deepEqual(result.message.split('\n').slice(1), ['test-chat-MinerU', 'test-b-MinerU']);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://discovery-api.intern-ai.org.cn/v1/models');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-placeholder');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(keyOnly.DUANYAN_MODEL, '');
});

test('无团队生成模型或配置与可见 ID 不完全一致时不给对话接口发送请求', async () => {
  for (const [setup, data] of [
    [keyOnly, []], [configured, [{ id: 'Test-chat-MinerU' }]], [configured, [{ id: 'test-chat' }]],
  ]) {
    const calls = [];
    const result = await checkDuanyan(setup, async url => {
      calls.push(url);
      return Response.json({ data, models: [{ name: configured.DUANYAN_MODEL }] });
    });
    assert.equal(result.exitCode, 1);
    assert.match(result.message, /团队权限/);
    assert.match(result.message, /未发起对话/);
    assert.deepEqual(calls, ['https://discovery-api.intern-ai.org.cn/v1/models']);
  }
});

test('只有模型 ID 精确匹配后才进行一次端砚对话，隐藏上游原文', async () => {
  const requests = [];
  const result = await checkDuanyan(configured, async (url, init) => {
    requests.push({ url, init });
    return url.endsWith('/models')
      ? Response.json({ data: [{ id: 'test-b-MinerU' }, { id: configured.DUANYAN_MODEL }] })
      : Response.json({ choices: [{ message: { content: '私密内容 test-placeholder' } }] });
  });
  assert.equal(result.exitCode, 0);
  assert.doesNotMatch(result.message, /私密内容|test-placeholder/);
  assert.deepEqual(requests.map(x => [x.init.method, x.url]), [
    ['GET', 'https://discovery-api.intern-ai.org.cn/v1/models'],
    ['POST', 'https://discovery-api.intern-ai.org.cn/v1/chat/completions'],
  ]);
  const body = JSON.parse(requests[1].init.body);
  assert.equal(body.model, configured.DUANYAN_MODEL);
  assert.equal(body.messages.length, 1);
  assert.match(body.messages[0].content, /TRACE_OK/);
  assert.ok(requests.every(x => x.init.redirect === 'error'));
});

test('列表和对话接口失败均不回显上游报错或密钥', async () => {
  const secret = '私密内容 test-placeholder';
  for (const [fetchImpl, message] of [
    [async () => new Response(secret, { status: 403 }), /403/],
    [async () => new Response(secret), /解析/],
    [async () => { throw new Error(secret); }, /网络/],
    [async url => url.endsWith('/models') ? Response.json({ data: [{ id: configured.DUANYAN_MODEL }] })
      : new Response(secret, { status: 429 }), /429/],
  ]) {
    const result = await checkDuanyan(configured, fetchImpl);
    assert.equal(result.exitCode, 1);
    assert.match(result.message, message);
    assert.doesNotMatch(result.message, /私密内容|test-placeholder/);
  }
});

const provider = readDuanyanConfig(configured);

test('本机端砚配置仅允许正式主机，空模板不开启服务', () => {
  assert.equal(readDuanyanConfig(env).apiKey,'');
  assert.throws(() => readDuanyanConfig({...env, DUANYAN_BASE_URL:'https://example.com/v1'}),/baseUrl/);
  assert.throws(() => readDuanyanConfig({...env, DUANYAN_API_KEY:'Bearer sample'}),/apiKey/);
});

test('端砚模拟鉴权失败不回显上游响应与私密配置', async () => {
  const client = new ChatClient(provider, async () => new Response('test-placeholder',{status:401}));
  await assert.rejects(client.complete([]), e => e.status === 502 && e.code === 'DUANYAN_HTTP_ERROR' &&
    e.message.includes('401') && !JSON.stringify(e).includes('test-placeholder'));
});

test('模拟端砚在健康状态、问答记录、练习和小组中均保留实际来源', async t => {
  const dataDir = mkdtempSync(join(tmpdir(),'trace-check-'));
  let count = 0;
  const fetchImpl = async (url, options) => {
    assert.equal(url,'https://discovery-api.intern-ai.org.cn/v1/chat/completions');
    assert.equal(options.headers.Authorization,'Bearer test-placeholder');
    assert.equal(options.redirect,'error');
    const body = JSON.parse(options.body);
    assert.equal(body.model,configured.DUANYAN_MODEL);
    assert.equal(body.response_format,undefined);
    const system = body.messages[0].content;
    const answer = system.includes('questions') ? JSON.stringify({questions:[{prompt:'学习方式',answer:'主动回忆',sourceIndex:1}]})
      : system.includes('讨论整理员') ? JSON.stringify({summary:'一起复习学习方法。',assignments:[]})
      : '主动回忆是从记忆中主动提取答案[1]。';
    count++;
    return Response.json({choices:[{message:{content:answer}}]});
  };
  const app=createApplication(loadConfig({dataDir,provider,deepseekApiKey:''}),{fetchImpl});
  t.after(async()=>{await app.close();rmSync(dataDir,{recursive:true,force:true});});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+app.server.address().port+'/api/v1/';
  let cookie='';
  async function api(path,body) {
    const res=await fetch(base+path,{method:body?'POST':'GET',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
    if(res.headers.has('set-cookie')) cookie=res.headers.get('set-cookie').split(';')[0];
    const json=await res.json();
    assert.ok(res.ok, JSON.stringify(json));
    assert.ok(!JSON.stringify(json).includes('test-placeholder'));
    return json;
  }
  assert.equal((await api('health')).ai.mode,'duanyan');
  await api('materials',{title:'学习方式',content:'主动回忆指合上笔记后从记忆中主动提取答案。'});
  assert.equal((await api('assistant/ask',{question:'解释主动回忆'})).mode,'duanyan');
  assert.equal((await api('state')).state.conversations.at(-1).mode,'duanyan');
  assert.equal((await api('review/quiz',{count:1})).mode,'duanyan');
  let g=await api('group',{action:'join',version:0});
  g=await api('group',{action:'send',version:g.version,text:'我们复习主动回忆。'});
  g=await api('group',{action:'summary',version:g.version});
  assert.equal(g.result.source,'duanyan');
  assert.equal(count,3);
  assert.equal((await api('assistant/ask',{question:'解释主动回忆',mode:'local'})).mode,'local');
  assert.equal(count,3);
});

test('端砚的练习格式错误和限流均标识实际服务', async () => {
  const client = new ChatClient(provider, async () => Response.json({choices:[{message:{content:'{}'}}]}));
  await assert.rejects(client.quiz([],1), { code: 'DUANYAN_RESPONSE_INVALID', status: 502 });
  const limiter = new FixedWindowRateLimiter(1, 60_000, provider.provider);
  limiter.consume('guest');
  assert.throws(() => limiter.consume('guest'), { code: 'DUANYAN_RATE_LIMITED', status: 429 });
});
