import test from 'node:test';
import assert from 'node:assert/strict';
import { protectText, restoreText } from './placeholder.js';

test('protects and restores code, math and URL tokens', () => {
  const original = 'Solve $x^2$ using `binary_search` and https://example.com.';
  const protectedValue = protectText(original);
  assert.match(protectedValue.text, /__CFZH_TOKEN_0__/);
  assert.equal(restoreText(protectedValue.text.replace('Solve', '求解'), protectedValue.tokens), '求解 $x^2$ using `binary_search` and https://example.com.');
});
