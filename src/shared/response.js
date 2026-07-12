export function parseDeepSeekResponse(payload, expectedIds) {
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
  if (actual.length !== expected.size || actual.some((id) => !expected.has(id))) {
    throw new Error('DeepSeek 返回的段落 ID 不完整');
  }
  for (const id of expected) {
    if (typeof parsed[id] !== 'string') throw new Error(`翻译段落 ${id} 不是文本`);
  }
  return parsed;
}
