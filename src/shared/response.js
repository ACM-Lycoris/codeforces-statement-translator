export function parseDeepSeekResponse(payload, expectedIds) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('DeepSeek 返回内容为空');
  let parsed;
  try {
    parsed = JSON.parse(content.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim());
  } catch {
    throw new Error('DeepSeek 返回的不是有效 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('DeepSeek 返回格式不正确');
  }
  const expected = new Set(expectedIds);
  const actual = Object.keys(parsed);
  if (actual.length !== expected.size || actual.some((id) => !expected.has(id))) {
    throw new Error('DeepSeek 返回的段落 ID 不完整');
  }
  for (const id of expected) {
    if (typeof parsed[id] !== 'string') throw new Error(`翻译段落 ${id} 不是文本`);
  }
  return parsed;
}
