import test from 'node:test';
import assert from 'node:assert/strict';
import './statement.js';

const CFZH = globalThis.CFZH;

test('exposes helpers on the global for classic content scripts', () => {
  assert.equal(typeof CFZH, 'object');
  for (const name of ['makePlaceholder', 'restoreFormulas', 'validatePlaceholders', 'buildGlossary', 'isProblemPage', 'buildCacheKey']) {
    assert.equal(typeof CFZH[name], 'function', `missing ${name}`);
  }
});

test('placeholders are 1-based and use bracket delimiters', () => {
  assert.equal(CFZH.makePlaceholder(1), '⟦1⟧');
  assert.equal(CFZH.makePlaceholder(12), '⟦12⟧');
});

test('restores placeholders to MathJax inline delimiters', () => {
  const out = CFZH.restoreFormulas('给定长度为 ⟦2⟧ 的数组 ⟦1⟧。', ['s', 'n']);
  assert.equal(out, '给定长度为 $$$n$$$ 的数组 $$$s$$$。');
});

test('restores TeX byte-for-byte including backslashes and braces', () => {
  const tex = '\sum_{i=1}^{n} a_i \le 10^9';
  assert.equal(CFZH.restoreFormulas('结果为 ⟦1⟧ 。', [tex]), `结果为 $$$${tex}$$$ 。`);
});

test('validation passes when every placeholder appears exactly once', () => {
  assert.deepEqual(CFZH.validatePlaceholders('⟦1⟧ 和 ⟦2⟧', 2), { ok: true, missing: [], duplicated: [], unknown: [] });
});

test('validation reports a dropped placeholder', () => {
  const r = CFZH.validatePlaceholders('只剩 ⟦1⟧', 2);
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing, [2]);
});

test('validation reports a duplicated placeholder', () => {
  const r = CFZH.validatePlaceholders('⟦1⟧ 又 ⟦1⟧ 还有 ⟦2⟧', 2);
  assert.equal(r.ok, false);
  assert.deepEqual(r.duplicated, [1]);
});

test('validation reports a hallucinated placeholder', () => {
  const r = CFZH.validatePlaceholders('⟦1⟧ ⟦2⟧ ⟦7⟧', 2);
  assert.equal(r.ok, false);
  assert.deepEqual(r.unknown, [7]);
});

test('empty statement with no formulas validates', () => {
  assert.equal(CFZH.validatePlaceholders('没有公式的一段话', 0).ok, true);
});

test('glossary lists each placeholder with its TeX', () => {
  assert.equal(CFZH.buildGlossary(['n', 'k']), '⟦1⟧ = n\n⟦2⟧ = k');
  assert.equal(CFZH.buildGlossary([]), '');
});

test('recognizes both Codeforces problem URL shapes and rejects others', () => {
  assert.equal(CFZH.isProblemPage('https://codeforces.com/problemset/problem/1873/D'), true);
  assert.equal(CFZH.isProblemPage('https://codeforces.com/contest/1873/problem/D'), true);
  assert.equal(CFZH.isProblemPage('https://mirror.codeforces.com/contest/1873/problem/D'), true);
  assert.equal(CFZH.isProblemPage('https://codeforces.com/problemset'), false);
  assert.equal(CFZH.isProblemPage('https://example.com/contest/1/problem/A'), false);
});

test('cache key changes with source text and with model', () => {
  const base = { path: '/problemset/problem/1873/D', model: 'deepseek-v4-flash', sourceText: 'A' };
  const a = CFZH.buildCacheKey(base);
  assert.notEqual(a, CFZH.buildCacheKey({ ...base, sourceText: 'B' }));
  assert.notEqual(a, CFZH.buildCacheKey({ ...base, model: 'other' }));
  assert.equal(a, CFZH.buildCacheKey({ ...base }));
});
