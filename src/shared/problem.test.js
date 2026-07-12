import test from 'node:test';
import assert from 'node:assert/strict';
import { isProblemPage, buildCacheKey } from './problem.js';

test('matches only Codeforces problem URLs', () => {
  assert.equal(isProblemPage('https://codeforces.com/problemset/problem/1/A'), true);
  assert.equal(isProblemPage('https://codeforces.com/contest/1/problem/A'), true);
  assert.equal(isProblemPage('https://codeforces.com/problemset'), false);
  assert.equal(isProblemPage('https://example.com/contest/1/problem/A'), false);
});

test('cache key changes when source or model changes', () => {
  const a = buildCacheKey({ url: 'https://codeforces.com/problemset/problem/1/A', sourceText: 'A', model: 'v4-flash' });
  const b = buildCacheKey({ url: 'https://codeforces.com/problemset/problem/1/A', sourceText: 'B', model: 'v4-flash' });
  const c = buildCacheKey({ url: 'https://codeforces.com/problemset/problem/1/A', sourceText: 'A', model: 'other' });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});
