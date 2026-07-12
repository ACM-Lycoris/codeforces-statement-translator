import { loadConfig } from '../shared/config.js';
import { parseDeepSeekResponse } from '../shared/response.js';

const SYSTEM_PROMPT = [
  '你是 Codeforces 竞赛题目翻译器。把每个段落翻译成简体中文。',
  '只返回一个 JSON 对象，键必须与输入段落 ID 完全一致，值为翻译后的纯文本。',
  'JSON 示例：{"p0":"翻译后的文本"}。不要在 JSON 前后添加说明。',
  '不要翻译变量名、函数名、数字、单位、公式、代码、URL 或 __CFZH_TOKEN_N__ 占位符。',
  '保持竞赛题意准确，保留换行和列表结构，不要添加解释、Markdown 代码围栏或额外键。',
].join('\n');

function endpoint(baseUrl) {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

async function requestDeepSeek(segments, config, signal) {
  const response = await fetch(endpoint(config.apiBaseUrl), {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.1,
      thinking: { type: 'disabled' },
      response_format: { type: 'json_object' },
      max_tokens: 12000,
      stream: false,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: JSON.stringify({
            required_ids: segments.map(({ id }) => id),
            segments,
          }),
        },
      ],
    }),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 180);
    throw new Error(`DeepSeek HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  const payload = await response.json();
  if (payload?.choices?.[0]?.finish_reason === 'length') {
    throw new Error('DeepSeek 输出被截断，请重试');
  }
  return payload;
}

async function translateBatch(segments, config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const payload = await requestDeepSeek(segments, config, controller.signal);
    return parseDeepSeekResponse(payload, segments.map(({ id }) => id), { allowPartial: true });
  } finally {
    clearTimeout(timer);
  }
}

export async function translateSegments(segments) {
  const config = await loadConfig();
  if (!config.apiKey) throw new Error('请先在扩展设置页填写 DeepSeek API Key');
  let remaining = [...segments];
  const translations = {};
  for (let attempt = 0; attempt < 2 && remaining.length; attempt += 1) {
    const batches = attempt === 0 ? [remaining] : remaining.map((segment) => [segment]);
    for (const batch of batches) {
      const partial = await translateBatch(batch, config);
      Object.assign(translations, partial);
    }
    remaining = segments.filter(({ id }) => !Object.prototype.hasOwnProperty.call(translations, id));
  }
  if (remaining.length) {
    throw new Error(`DeepSeek 多次返回不完整，缺少段落：${remaining.slice(0, 8).map(({ id }) => id).join(', ')}`);
  }
  return translations;
}

export async function testConnection() {
  const config = await loadConfig();
  if (!config.apiKey) throw new Error('请先填写 API Key');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    await requestDeepSeek([{ id: 'connection', text: '只返回 {"connection":"连接成功"}' }], config, controller.signal);
    return true;
  } finally {
    clearTimeout(timer);
  }
}

if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const action = message?.type === 'testConnection'
      ? testConnection()
      : message?.type === 'translateSegments'
        ? translateSegments(message.segments || [])
        : null;
    if (!action) return false;
    action.then((value) => sendResponse({ ok: true, translations: value }))
      .catch((error) => sendResponse({ ok: false, error: error.message || '请求失败' }));
    return true;
  });
}
