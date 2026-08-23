import { loadConfig } from '../shared/config.js';

export const SYSTEM_PROMPT = [
  '你是算法竞赛题面翻译专家，服务于 Codeforces 用户。把英文题面翻译成简体中文。',
  '',
  '术语按算法竞赛惯例：array→数组，subarray→子数组，subsequence→子序列，',
  'vertex/node→节点，edge→边，query→询问，test case→测试用例，',
  'lexicographically→字典序，index→下标，prefix/suffix→前缀/后缀，',
  'permutation→排列，distinct→互不相同，at most/at least→至多/至少，strictly→严格。',
  '"You are given…"译作"给定…"；"Find/Print…"译作"求…/输出…"。',
  '保持第二人称陈述语气，不得添加解释、解题思路或原文没有的内容。',
  '',
  '⟦数字⟧ 是公式占位符，必须原样保留，不得翻译、增删、改变数量或顺序。',
  '保留段落划分与列表结构，不输出 Markdown 围栏。',
  '只输出译文正文，不要前言、标题或说明。',
].join('\n');

const TIMEOUT_MS = 30000;

export function buildUserMessage(text, glossary) {
  if (!glossary) return text;
  return [
    '公式占位符对照（只供你理解语义，输出时仍必须原样写占位符）：',
    glossary,
    '',
    '待翻译正文：',
    text,
  ].join('\n');
}

function endpoint(baseUrl) {
  return `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`;
}

export async function translateSection({ text, glossary }) {
  const config = await loadConfig();
  if (!config.apiKey) throw new Error('请先在扩展设置页填写 DeepSeek API Key');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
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
        max_tokens: 8000,
        stream: false,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildUserMessage(text, glossary) },
        ],
      }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 180);
      throw new Error(`DeepSeek HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }
    const payload = await response.json();
    const choice = payload?.choices?.[0];
    if (choice?.finish_reason === 'length') throw new Error('DeepSeek 输出被截断，请重试');
    const content = choice?.message?.content;
    if (typeof content !== 'string' || !content.trim()) throw new Error('DeepSeek 未返回译文');
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

export async function testConnection() {
  const config = await loadConfig();
  if (!config.apiKey) throw new Error('请先填写 API Key');
  await translateSection({ text: 'Hello.', glossary: '' });
  return true;
}

if (globalThis.chrome?.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const action = message?.type === 'testConnection'
      ? testConnection().then(() => ({ ok: true }))
      : message?.type === 'translateSection'
        ? translateSection(message).then((text) => ({ ok: true, text }))
        : Promise.resolve({ ok: false, error: `未知消息类型 ${message?.type}` });
    action.catch((error) => ({ ok: false, error: error?.message || String(error) }))
      .then((result) => sendResponse(result));
    return true;
  });
}
