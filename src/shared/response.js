export function parseDeepSeekResponse(payload, expectedIds, { allowPartial = false } = {}) {
  const rawContent = payload?.choices?.[0]?.message?.content;
  const content = Array.isArray(rawContent)
    ? rawContent.map((part) => typeof part === 'string' ? part : part?.text || '').join('')
    : rawContent;
  if (typeof content !== 'string' || !content.trim()) throw new Error('DeepSeek 返回内容为空');
  const raw = content.replace(/^\uFEFF/, '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  let parsed;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start < 0 || end <= start) {
      const preview = candidate.slice(0, 120).replace(/\s+/g, ' ');
      throw new Error(`DeepSeek 返回的不是有效 JSON（响应开头：${preview}）`);
    }
    try {
      parsed = JSON.parse(candidate.slice(start, end + 1));
    } catch {
      const preview = candidate.slice(0, 120).replace(/\s+/g, ' ');
      throw new Error(`DeepSeek 返回的不是有效 JSON（响应开头：${preview}）`);
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('DeepSeek 返回格式不正确');
  }
  const expected = new Set(expectedIds);
  const actual = Object.keys(parsed);
  const unexpected = actual.filter((id) => !expected.has(id));
  if (unexpected.length && !allowPartial) {
    throw new Error(`DeepSeek 返回了未知段落 ID：${unexpected.slice(0, 5).join(', ')}`);
  }
  if (allowPartial && expectedIds.length === 1 && !Object.prototype.hasOwnProperty.call(parsed, expectedIds[0])) {
    const stringValues = actual.filter((id) => typeof parsed[id] === 'string').map((id) => parsed[id]);
    if (stringValues.length === 1) return { [expectedIds[0]]: stringValues[0] };
  }
  const missing = expectedIds.filter((id) => !Object.prototype.hasOwnProperty.call(parsed, id));
  if (missing.length && !allowPartial) {
    throw new Error(`DeepSeek 返回的段落 ID 不完整：${missing.slice(0, 8).join(', ')}`);
  }
  for (const id of actual) {
    if (typeof parsed[id] !== 'string') throw new Error(`翻译段落 ${id} 不是文本`);
  }
  return Object.fromEntries(actual.filter((id) => expected.has(id)).map((id) => [id, parsed[id]]));
}
