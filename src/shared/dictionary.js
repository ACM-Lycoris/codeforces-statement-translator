export const UI_DICTIONARY = Object.freeze({
  Submit: '提交',
  Problem: '题目',
  Problems: '题目',
  Input: '输入',
  Output: '输出',
  Examples: '样例',
  Example: '样例',
  Note: '说明',
  Notes: '说明',
  Tags: '标签',
  Tutorial: '题解',
  'Time limit per test': '单个测试的时间限制',
  'Memory limit per test': '单个测试的内存限制',
  'GNU C++': 'GNU C++',
});

export function translateUiText(text) {
  const trimmed = String(text).trim();
  const translated = UI_DICTIONARY[trimmed];
  if (!translated) return text;
  const start = String(text).indexOf(trimmed);
  return `${String(text).slice(0, start)}${translated}${String(text).slice(start + trimmed.length)}`;
}
