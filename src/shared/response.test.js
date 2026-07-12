import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeepSeekResponse } from './response.js';

test('parses only the expected JSON segment IDs', () => {
  const result = parseDeepSeekResponse({ choices: [{ message: { content: '{"p1":"中文"}' } }] }, ['p1']);
  assert.deepEqual(result, { p1: '中文' });
});

test('accepts fenced JSON and surrounding model prose', () => {
  const result = parseDeepSeekResponse({
    choices: [{ message: { content: '下面是结果：\n```json\n{"p1":"中文"}\n```' } }],
  }, ['p1']);
  assert.deepEqual(result, { p1: '中文' });
});

test('rejects missing segment IDs', () => {
  assert.throws(() => parseDeepSeekResponse({ choices: [{ message: { content: '{"p2":"中文"}' } }] }, ['p1']), /段落 ID/);
});

test('can return a partial map for retrying missing IDs', () => {
  const result = parseDeepSeekResponse({ choices: [{ message: { content: '{"p1":"中文"}' } }] }, ['p1', 'p2'], { allowPartial: true });
  assert.deepEqual(result, { p1: '中文' });
});

test('maps a single retry value even when the model returns the wrong ID', () => {
  const result = parseDeepSeekResponse({
    choices: [{ message: { content: '{"p153":"补译文本"}' } }],
  }, ['p152'], { allowPartial: true });
  assert.deepEqual(result, { p152: '补译文本' });
});
