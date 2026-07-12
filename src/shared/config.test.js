import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig } from './config.js';

test('defaults to the official DeepSeek V4 Flash model ID', () => {
  assert.deepEqual(normalizeConfig({}), DEFAULT_CONFIG);
});

test('normalizes base URL and trims model/key', () => {
  assert.deepEqual(normalizeConfig({
    apiBaseUrl: 'https://api.deepseek.com/v1/',
    apiKey: '  sk-test  ',
    model: '  custom-model  ',
    translateUi: false,
  }), {
    apiBaseUrl: 'https://api.deepseek.com',
    apiKey: 'sk-test',
    model: 'custom-model',
    translateUi: false,
  });
});

test('migrates the previous v4-flash setting to the official model ID', () => {
  assert.deepEqual(normalizeConfig({
    apiBaseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test',
    model: 'v4-flash',
  }), {
    apiBaseUrl: 'https://api.deepseek.com',
    apiKey: 'sk-test',
    model: 'deepseek-v4-flash',
    translateUi: true,
  });
});
