const PROBLEM_PATH = /^\/(?:problemset\/problem\/\d+\/[A-Za-z0-9]+|contest\/\d+\/problem\/[A-Za-z0-9]+)(?:\/|$)/;

export function isProblemPage(value) {
  try {
    const url = new URL(value);
    return /(^|\.)codeforces\.com$/i.test(url.hostname) && PROBLEM_PATH.test(url.pathname);
  } catch {
    return false;
  }
}

export function hashString(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildCacheKey({ url, sourceText, model }) {
  return `${hashString(`${url}\n${model}\n${sourceText}`)}`;
}
