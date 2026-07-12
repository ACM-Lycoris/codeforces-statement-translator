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

async function requestPlainTranslation(segment, config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(endpoint(config.apiBaseUrl), {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: 0.1,
        thinking: { type: 'disabled' },
        max_tokens: 3000,
        stream: false,
        messages: [
          {
            role: 'system',
            content: '把用户提供的 Codeforces 题目片段翻译成简体中文。只输出译文正文，不要 JSON、ID、解释或 Markdown 围栏。保留变量名、数字、公式、代码、URL 和 __CFZH_TOKEN_N__ 占位符。',
          },
          { role: 'user', content: segment.text },
        ],
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 180);
      throw new Error(`DeepSeek HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new Error(`段落 ${segment.id} 未返回译文`);
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

async function translateBatch(segments, config) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const payload = await requestDeepSeek(segments, config, controller.signal);
    try {
      return parseDeepSeekResponse(payload, segments.map(({ id }) => id), { allowPartial: true });
    } catch (error) {
      if (/JSON|段落 ID|未知段落|返回格式|返回内容为空/.test(error.message)) return {};
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function translateSegments(segments) {
  const config = await loadConfig();
  if (!config.apiKey) throw new Error('请先在扩展设置页填写 DeepSeek API Key');
  const translations = await translateBatch(segments, config);
  const remaining = segments.filter(({ id }) => !Object.prototype.hasOwnProperty.call(translations, id));
  for (let start = 0; start < remaining.length; start += 4) {
    const group = remaining.slice(start, start + 4);
    const values = await Promise.all(group.map((segment) => requestPlainTranslation(segment, config)));
    group.forEach((segment, index) => {
      translations[segment.id] = values[index];
    });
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
