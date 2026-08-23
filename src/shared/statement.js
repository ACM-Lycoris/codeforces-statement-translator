/*
 * Codeforces 题面提取与公式占位符处理。
 *
 * 本文件刻意不使用 import/export：既要能作为 classic content script 被 manifest
 * 加载（content script 不支持 ES module），又要能被 node 测试以副作用方式 import
 * 后读取 globalThis.CFZH。
 */
(function () {
  'use strict';

  const PROBLEM_PATH = /^\/(?:problemset\/problem\/\d+\/[A-Za-z0-9]+|contest\/\d+\/problem\/[A-Za-z0-9]+)(?:\/|$)/;
  const PLACEHOLDER_PATTERN = /⟦(\d+)⟧/g;
  const BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'SECTION', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'TABLE', 'TR']);
  const MATHJAX_ARTIFACTS = ['MathJax', 'MathJax_Preview', 'MathJax_Error'];

  const SECTIONS = [
    { key: 'legend', title: '题面描述' },
    { key: 'input', title: '输入格式' },
    { key: 'output', title: '输出格式' },
    { key: 'note', title: '提示' },
  ];

  function makePlaceholder(index) {
    return `⟦${index}⟧`;
  }

  function restoreFormulas(text, formulas) {
    return String(text).replace(PLACEHOLDER_PATTERN, (full, digits) => {
      const tex = formulas[Number(digits) - 1];
      return tex === undefined ? full : `$$$${tex}$$$`;
    });
  }

  function validatePlaceholders(text, count) {
    const seen = new Map();
    for (const match of String(text).matchAll(PLACEHOLDER_PATTERN)) {
      const index = Number(match[1]);
      seen.set(index, (seen.get(index) || 0) + 1);
    }
    const missing = [];
    const duplicated = [];
    for (let index = 1; index <= count; index += 1) {
      const hits = seen.get(index) || 0;
      if (hits === 0) missing.push(index);
      if (hits > 1) duplicated.push(index);
    }
    const unknown = [...seen.keys()].filter((index) => index < 1 || index > count).sort((a, b) => a - b);
    return { ok: !missing.length && !duplicated.length && !unknown.length, missing, duplicated, unknown };
  }

  function buildGlossary(formulas) {
    return formulas.map((tex, index) => `${makePlaceholder(index + 1)} = ${tex}`).join('\n');
  }

  function isProblemPage(value) {
    try {
      const url = new URL(value);
      return /(^|\.)codeforces\.com$/i.test(url.hostname) && PROBLEM_PATH.test(url.pathname);
    } catch {
      return false;
    }
  }

  function hashString(input) {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function buildCacheKey({ path, model, sourceText }) {
    return hashString(`${path}\n${model}\n${sourceText}`);
  }

  /* ---------- 以下依赖 DOM，仅在浏览器中调用 ---------- */

  // 不能用 innerText：脱离文档的 clone 上它会退化成 textContent，块级换行全部丢失。
  function serializeBlock(node) {
    let out = '';
    const walk = (parent) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === 3) {
          out += child.nodeValue;
        } else if (child.nodeType === 1) {
          if (child.tagName === 'BR') { out += '\n'; continue; }
          const isBlock = BLOCK_TAGS.has(child.tagName);
          if (isBlock && out && !out.endsWith('\n\n')) out += '\n\n';
          walk(child);
          if (isBlock && !out.endsWith('\n\n')) out += '\n\n';
        }
      }
    };
    walk(node);
    return out.replace(/[ \t ]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // 把渲染好的公式换成占位符，并按出现顺序收集 TeX 原文。
  function stripFormulas(element) {
    const clone = element.cloneNode(true);
    const formulas = [];
    for (const script of clone.querySelectorAll('script[type^="math/tex"]')) {
      const index = formulas.push(script.textContent);
      let prev = script.previousElementSibling;
      while (prev && MATHJAX_ARTIFACTS.some((cls) => prev.classList.contains(cls))) {
        const before = prev.previousElementSibling;
        prev.remove();
        prev = before;
      }
      script.replaceWith(clone.ownerDocument.createTextNode(makePlaceholder(index)));
    }
    for (const leftover of clone.querySelectorAll('.MathJax, .MathJax_Preview, .MathJax_Error, script, style, .section-title')) {
      leftover.remove();
    }
    return { clone, formulas };
  }

  function pickLegend(root) {
    const kids = [...root.children];
    const headerIndex = kids.findIndex((el) => el.classList.contains('header'));
    for (let i = headerIndex + 1; i < kids.length; i += 1) {
      if (!String(kids[i].className || '').trim()) return kids[i];
    }
    return null;
  }

  function pickSection(root, key) {
    if (key === 'legend') return pickLegend(root);
    if (key === 'input') return root.querySelector(':scope > .input-specification');
    if (key === 'output') return root.querySelector(':scope > .output-specification');
    if (key === 'note') return root.querySelector(':scope > .note');
    return null;
  }

  // 样例（.sample-tests）不进面板，故不在 SECTIONS 中。
  function extractSections(root) {
    const sections = [];
    for (const { key, title } of SECTIONS) {
      const element = pickSection(root, key);
      if (!element) continue;
      const { clone, formulas } = stripFormulas(element);
      const text = serializeBlock(clone);
      if (!text) continue;
      sections.push({ key, title, text, formulas });
    }
    return sections;
  }

  globalThis.CFZH = {
    SECTIONS,
    PLACEHOLDER_PATTERN,
    makePlaceholder,
    restoreFormulas,
    validatePlaceholders,
    buildGlossary,
    isProblemPage,
    hashString,
    buildCacheKey,
    serializeBlock,
    stripFormulas,
    extractSections,
  };
})();
