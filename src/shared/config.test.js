import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig } from './config.js';

test('defaults to DeepSeek v4-flash configuration', () => {
  assert.deepEqual(normalizeConfig({}), DEFAULT_CONFIG);
});

test('normalizes base URL and trims model/key', () => {
  assert.deepEqual(normalizeConfig({
    apiBaseUrl: 'https://api.deepseek.com/v1/',
    apiKey: '  sk-test  ',
    model: '  custom-model  ',
    translateUi: false,
  }), {
    apiBaseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test',
    model: 'custom-model',
    translateUi: false,
  });
});
