import test from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_PROMPT, buildUserMessage, translateSection } from './service-worker.js';

function stub({ content = '译文', ok = true, status = 200, finish = 'stop', body = '' } = {}) {
  const calls = [];
  globalThis.chrome = {
    storage: { local: { get: async () => ({ cfZhConfig: { apiBaseUrl: 'https://api.deepseek.com', apiKey: 'sk-test', model: 'deepseek-v4-flash' } }) } },
  };
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    return {
      ok, status,
      text: async () => body,
      json: async () => ({ choices: [{ finish_reason: finish, message: { content } }] }),
    };
  };
  return calls;
}

test('system prompt carries competitive-programming context and the placeholder rule', () => {
  assert.match(SYSTEM_PROMPT, /算法竞赛/);
  assert.match(SYSTEM_PROMPT, /字典序/);
  assert.match(SYSTEM_PROMPT, /⟦数字⟧/);
  assert.match(SYSTEM_PROMPT, /只输出译文正文/);
});

test('user message appends the glossary as read-only context', () => {
  const msg = buildUserMessage('给定 ⟦1⟧', '⟦1⟧ = n');
  assert.match(msg, /⟦1⟧ = n/);
  assert.match(msg, /给定 ⟦1⟧/);
  assert.ok(msg.indexOf('⟦1⟧ = n') < msg.indexOf('给定 ⟦1⟧'), '对照表应在待翻译正文之前');
});

test('user message omits the glossary block when there are no formulas', () => {
  assert.equal(buildUserMessage('没有公式', ''), '没有公式');
});

test('posts plain text and does not ask for JSON output', async () => {
  const calls = stub({ content: '  给定一个数组  ' });
  const out = await translateSection({ text: 'You are given an array', glossary: '' });
  assert.equal(out, '给定一个数组');
  assert.equal(calls[0].url, 'https://api.deepseek.com/chat/completions');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer sk-test');
  assert.equal(calls[0].body.response_format, undefined);
  assert.equal(calls[0].body.model, 'deepseek-v4-flash');
  assert.equal(calls[0].body.messages[0].content, SYSTEM_PROMPT);
});

test('surfaces HTTP failures', async () => {
  stub({ ok: false, status: 429, body: 'rate limited' });
  await assert.rejects(() => translateSection({ text: 'x', glossary: '' }), /429/);
});

test('treats a truncated completion as a failure', async () => {
  stub({ finish: 'length' });
  await assert.rejects(() => translateSection({ text: 'x', glossary: '' }), /截断/);
});

test('rejects an empty completion', async () => {
  stub({ content: '   ' });
  await assert.rejects(() => translateSection({ text: 'x', glossary: '' }), /未返回译文/);
});

test('requires an API key', async () => {
  globalThis.chrome = { storage: { local: { get: async () => ({ cfZhConfig: { apiKey: '' } }) } } };
  await assert.rejects(() => translateSection({ text: 'x', glossary: '' }), /API Key/);
});
