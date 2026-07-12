(function () {
  'use strict';

  const CONFIG_KEY = 'cfZhConfig';
  const DEFAULT_MODEL = 'deepseek-v4-flash';
  const CACHE_PREFIX = 'cfZhCache:';
  const PROBLEM_PATH = /^\/(?:problemset\/problem\/\d+\/[A-Za-z0-9]+|contest\/\d+\/problem\/[A-Za-z0-9]+)(?:\/|$)/;
  const UI_DICTIONARY = {
    Submit: '提交', Problem: '题目', Problems: '题目', Input: '输入', Output: '输出',
    Examples: '样例', Example: '样例', Note: '说明', Notes: '说明', Tags: '标签', Tutorial: '题解',
    'Time limit per test': '单个测试的时间限制', 'Memory limit per test': '单个测试的内存限制',
  };
  const protectedNodes = new WeakMap();
  let currentUrl = location.href;
  let activeRun = 0;

  function isProblemPage(urlValue) {
    try {
      const url = new URL(urlValue);
      return /(^|\.)codeforces\.com$/i.test(url.hostname) && PROBLEM_PATH.test(url.pathname);
    } catch {
      return false;
    }
  }

  function hashString(input) {
    let hash = 2166136261;
    for (let index = 0; index < input.length; index += 1) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function setStatus(state, text, withAction) {
    let box = document.getElementById('cfzh-status');
    if (!box) {
      box = document.createElement('div');
      box.id = 'cfzh-status';
      document.documentElement.appendChild(box);
    }
    box.dataset.state = state;
    box.textContent = text;
    if (withAction) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = withAction.label;
      button.addEventListener('click', withAction.onClick, { once: true });
      box.appendChild(button);
    }
  }

  function isExcluded(node) {
    const parent = node.parentElement;
    if (!parent) return true;
    if (parent.closest('pre, code, script, style, textarea, .tex-span, .MathJax, .katex, .sample-test')) return true;
    return !node.nodeValue || !/[A-Za-z]/.test(node.nodeValue);
  }

  function collectSegments(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const segments = [];
    let node;
    let index = 0;
    while ((node = walker.nextNode())) {
      if (isExcluded(node)) continue;
      const source = node.nodeValue;
      const id = `p${index++}`;
      protectedNodes.set(node, source);
      segments.push({ id, node, source });
    }
    return segments;
  }

  function protectText(text) {
    const tokens = [];
    const value = text.replace(/(`[^`]*`|```[\s\S]*?```|https?:\/\/[^\s]+|\$[^$\n]+\$|\\\([^\n]+?\\\))/g, (match) => {
      const index = tokens.push(match) - 1;
      return `__CFZH_TOKEN_${index}__`;
    });
    return { value, tokens };
  }

  function restoreText(text, tokens) {
    return String(text).replace(/__CFZH_TOKEN_(\d+)__/g, (full, index) => tokens[Number(index)] ?? full);
  }

  function preserveWhitespace(source, translated) {
    const leading = source.match(/^\s*/)?.[0] || '';
    const trailing = source.match(/\s*$/)?.[0] || '';
    return `${leading}${translated.trim()}${trailing}`;
  }

  function translateUiText(text) {
    const trimmed = text.trim();
    const replacement = UI_DICTIONARY[trimmed];
    if (!replacement) return text;
    const start = text.indexOf(trimmed);
    return `${text.slice(0, start)}${replacement}${text.slice(start + trimmed.length)}`;
  }

  function applyUiDictionary(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement?.closest('#cfzh-status, .problem-statement, pre, code, script, style')) continue;
      const translated = translateUiText(node.nodeValue);
      if (translated !== node.nodeValue) node.nodeValue = translated;
    }
  }

  async function getConfig() {
    const stored = await chrome.storage.local.get(CONFIG_KEY);
    const storedModel = String(stored[CONFIG_KEY]?.model || DEFAULT_MODEL).trim();
    return {
      model: storedModel === 'v4-flash' ? DEFAULT_MODEL : (storedModel || DEFAULT_MODEL),
      translateUi: stored[CONFIG_KEY]?.translateUi !== false,
    };
  }

  function getCache(key) {
    return chrome.storage.local.get(`${CACHE_PREFIX}${key}`).then((value) => value[`${CACHE_PREFIX}${key}`]);
  }

  function setCache(key, translations) {
    return chrome.storage.local.set({ [`${CACHE_PREFIX}${key}`]: { translations, createdAt: Date.now() } });
  }

  function restoreEnglish(segments) {
    for (const segment of segments) segment.node.nodeValue = protectedNodes.get(segment.node) || segment.source;
  }

  async function translateCurrentProblem() {
    const runId = ++activeRun;
    const root = document.querySelector('.problem-statement');
    if (!isProblemPage(location.href) || !root) return;
    setStatus('loading', '翻译中…（扩展 0.1.3）');
    const config = await getConfig();
    const segments = collectSegments(root);
    if (!segments.length) {
      setStatus('done', '已完成');
      return;
    }
    const sourceText = segments.map(({ source }) => source).join('\n');
    const cacheKey = hashString(`${location.href}\n${config.model}\n${sourceText}`);
    try {
      const cached = await getCache(cacheKey);
      if (runId !== activeRun) return;
      const translations = cached?.translations;
      if (translations) {
        applyTranslations(segments, translations);
      } else {
        const requestSegments = segments.map(({ id, source }) => {
          const protectedValue = protectText(source);
          return { id, text: protectedValue.value, tokens: protectedValue.tokens };
        });
        const translations = {};
        const batchSize = 24;
        for (let start = 0; start < requestSegments.length; start += batchSize) {
          const batch = requestSegments.slice(start, start + batchSize);
          const response = await chrome.runtime.sendMessage({
            type: 'translateSegments',
            segments: batch.map(({ id, text }) => ({ id, text })),
          });
          if (!response?.ok) throw new Error(response?.error || '翻译请求失败');
          Object.assign(translations, response.translations);
        }
        const translationsWithTokens = {};
        for (const segment of requestSegments) {
          translationsWithTokens[segment.id] = {
            text: restoreText(translations[segment.id], segment.tokens),
            source: segments.find((item) => item.id === segment.id).source,
          };
        }
        await setCache(cacheKey, translationsWithTokens);
        applyTranslations(segments, translationsWithTokens);
      }
      if (config.translateUi) applyUiDictionary(document.body);
      if (runId === activeRun) {
        setStatus('done', '已完成', { label: '显示英文', onClick: () => restoreEnglish(segments) });
      }
    } catch (error) {
      if (runId !== activeRun) return;
      restoreEnglish(segments);
      setStatus('error', error.message || '翻译失败', { label: '重试', onClick: translateCurrentProblem });
    }
  }

  function applyTranslations(segments, translations) {
    for (const segment of segments) {
      const item = translations[segment.id];
      if (!item) throw new Error(`缺少段落 ${segment.id}`);
      segment.node.nodeValue = preserveWhitespace(item.source || segment.source, item.text || item);
    }
  }

  function scheduleForNavigation() {
    if (location.href === currentUrl) return;
    currentUrl = location.href;
    window.setTimeout(translateCurrentProblem, 300);
  }

  function watchNavigation() {
    for (const method of ['pushState', 'replaceState']) {
      const original = history[method];
      history[method] = function (...args) {
        const result = original.apply(this, args);
        scheduleForNavigation();
        return result;
      };
    }
    window.addEventListener('popstate', scheduleForNavigation);
    window.addEventListener('hashchange', scheduleForNavigation);
  }

  window.addEventListener('DOMContentLoaded', () => {
    watchNavigation();
    translateCurrentProblem();
  }, { once: true });
  if (document.readyState !== 'loading') {
    watchNavigation();
    translateCurrentProblem();
  }
})();
