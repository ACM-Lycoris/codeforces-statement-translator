import test from 'node:test';
import assert from 'node:assert/strict';
import { translateSegments } from './service-worker.js';

test('falls back to plain API translation for IDs missing from JSON output', async () => {
  const originalChrome = globalThis.chrome;
  const originalFetch = globalThis.fetch;
  const requestBodies = [];
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => ({
          cfZhConfig: {
            apiBaseUrl: 'https://api.deepseek.com',
            apiKey: 'test-key',
            model: 'deepseek-v4-flash',
          },
        }),
      },
    },
  };
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requestBodies.push(body);
    if (body.response_format) {
      return {
        ok: true,
        json: async () => ({
          choices: [{ finish_reason: 'stop', message: { content: '{"p1":"第一段"}' } }],
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({
        choices: [{ finish_reason: 'stop', message: { content: '第二段' } }],
      }),
    };
  };

  try {
    const result = await translateSegments([
      { id: 'p1', text: 'First paragraph' },
      { id: 'p2', text: 'Second paragraph' },
    ]);
    assert.deepEqual(result, { p1: '第一段', p2: '第二段' });
    assert.equal(requestBodies.length, 2);
    assert.deepEqual(requestBodies[0].response_format, { type: 'json_object' });
    assert.equal(requestBodies[1].response_format, undefined);
  } finally {
    globalThis.chrome = originalChrome;
    globalThis.fetch = originalFetch;
  }
});
