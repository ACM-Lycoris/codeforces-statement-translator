(function () {
  'use strict';

  const CFZH = globalThis.CFZH;
  const PANEL_ID = 'cfzh-panel';
  const TRIGGER_ID = 'cfzh-trigger';
  const CACHE_PREFIX = 'cfZhCache:';
  const CONFIG_KEY = 'cfZhConfig';
  const DEFAULT_MODEL = 'deepseek-v4-flash';

  const PANEL_MIN = 360;
  const PANEL_MAX = 520;
  const BODY_MIN = 920;
  const BODY_MAX = 1200;
  const GUTTER = 40;

  let panelWidth = 400;
  let savedBodyStyle = null;
  let sections = [];

  const statementRoot = () => document.querySelector('.problem-statement');
  const panelEl = () => document.getElementById(PANEL_ID);

  /* ---------------- 布局：压窄 #body，保证不遮挡题面 ---------------- */

  function applyLayout() {
    const body = document.querySelector('#body');
    if (!body) return;
    if (savedBodyStyle === null) {
      savedBodyStyle = {
        width: body.style.width,
        maxWidth: body.style.maxWidth,
        marginLeft: body.style.marginLeft,
        marginRight: body.style.marginRight,
      };
    }
    const avail = Math.min(BODY_MAX, Math.max(BODY_MIN, window.innerWidth - panelWidth - GUTTER));
    body.style.width = `${avail}px`;
    body.style.maxWidth = `${avail}px`;
    body.style.marginLeft = '8px';
    body.style.marginRight = '0px';
  }

  function restoreLayout() {
    const body = document.querySelector('#body');
    if (body && savedBodyStyle) Object.assign(body.style, savedBodyStyle);
    savedBodyStyle = null;
  }

  // 不变量：题面右边缘 ≤ 面板左边缘。不满足则收窄面板，直到满足或触底。
  function enforceNoOverlap() {
    const root = statementRoot();
    const panel = panelEl();
    if (!root || !panel) return;
    for (let guard = 0; guard < 20; guard += 1) {
      const right = root.getBoundingClientRect().right;
      if (right <= window.innerWidth - panelWidth) break;
      if (panelWidth <= PANEL_MIN) break;
      panelWidth = Math.max(PANEL_MIN, panelWidth - 20);
      applyLayout();
      panel.style.width = `${panelWidth}px`;
    }
  }

  function setPanelWidth(next) {
    panelWidth = Math.min(PANEL_MAX, Math.max(PANEL_MIN, next));
    const panel = panelEl();
    if (panel) panel.style.width = `${panelWidth}px`;
    applyLayout();
    enforceNoOverlap();
  }

  /* ---------------- 面板 ---------------- */

  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.style.width = `${panelWidth}px`;

    const grip = document.createElement('div');
    grip.id = 'cfzh-resize';

    const head = document.createElement('div');
    head.className = 'cfzh-head';
    const title = document.createElement('strong');
    title.textContent = '中文题面';
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = '重新翻译';
    again.addEventListener('click', () => translateAll({ ignoreCache: true }));
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭';
    close.addEventListener('click', closePanel);
    head.append(title, again, close);

    const body = document.createElement('div');
    body.className = 'cfzh-body';

    panel.append(grip, head, body);
    document.body.appendChild(panel);

    let dragging = false;
    grip.addEventListener('mousedown', (event) => { dragging = true; event.preventDefault(); });
    window.addEventListener('mousemove', (event) => {
      if (dragging) setPanelWidth(window.innerWidth - event.clientX);
    });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('resize', () => {
      const current = panelEl();
      if (current && !current.hidden) { applyLayout(); enforceNoOverlap(); }
    });
    return panel;
  }

  function openPanel() {
    const panel = panelEl() || buildPanel();
    panel.hidden = false;
    applyLayout();
    enforceNoOverlap();
    return panel;
  }

  function resetTrigger() {
    const trigger = document.getElementById(TRIGGER_ID);
    if (trigger) { trigger.disabled = false; trigger.textContent = '中文题面'; }
  }

  function closePanel() {
    const panel = panelEl();
    if (panel) panel.hidden = true;
    restoreLayout();
    resetTrigger();
  }

  const panelBody = () => panelEl().querySelector('.cfzh-body');
  const sectionSlot = (section) => panelEl().querySelector(`[data-section="${section.key}"]`);

  function setState(slot, text, className) {
    slot.textContent = '';
    const line = document.createElement('p');
    line.className = className;
    line.textContent = text;
    slot.appendChild(line);
    return line;
  }

  // 一律用文本节点写入，绝不 innerHTML：模型输出不可信。
  // MathJax 会自行扫描文本节点里的 $$$…$$$ 分隔符。
  function writeParagraphs(container, text) {
    for (const block of String(text).split(/\n{2,}/)) {
      const paragraph = document.createElement('p');
      block.split('\n').forEach((line, index) => {
        if (index) paragraph.appendChild(document.createElement('br'));
        paragraph.appendChild(document.createTextNode(line));
      });
      container.appendChild(paragraph);
    }
  }

  function renderSkeleton() {
    const body = panelBody();
    body.textContent = '';
    for (const section of sections) {
      const heading = document.createElement('h2');
      heading.textContent = section.title;
      body.appendChild(heading);
      const slot = document.createElement('div');
      slot.dataset.section = section.key;
      setState(slot, '翻译中…', 'cfzh-state');
      body.appendChild(slot);
    }
  }

  function renderTranslated(section, translated) {
    const slot = sectionSlot(section);
    slot.textContent = '';
    writeParagraphs(slot, CFZH.restoreFormulas(translated, section.formulas));
  }

  function renderFailure(section, message) {
    const slot = sectionSlot(section);
    const line = setState(slot, message, 'cfzh-error');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'cfzh-retry';
    retry.textContent = '重试本节';
    retry.addEventListener('click', () => runSection(section));
    line.appendChild(retry);
    // 兜底展示英文原文，绝不渲染占位符残缺的译文。
    const fallback = document.createElement('div');
    fallback.className = 'cfzh-fallback';
    writeParagraphs(fallback, CFZH.restoreFormulas(section.text, section.formulas));
    slot.appendChild(fallback);
  }

  function typeset() {
    document.dispatchEvent(new CustomEvent('cfzh:typeset'));
  }

  /* ---------------- 翻译 ---------------- */

  async function readModel() {
    const stored = await chrome.storage.local.get(CONFIG_KEY);
    const model = String(stored?.[CONFIG_KEY]?.model || DEFAULT_MODEL).trim();
    return model === 'v4-flash' ? DEFAULT_MODEL : (model || DEFAULT_MODEL);
  }

  const cacheGet = (key) => chrome.storage.local.get(CACHE_PREFIX + key).then((v) => v[CACHE_PREFIX + key]);
  const cacheSet = (key, value) => chrome.storage.local.set({ [CACHE_PREFIX + key]: value });

  async function requestSection(section) {
    const glossary = CFZH.buildGlossary(section.formulas);
    let lastError = '翻译失败';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await chrome.runtime.sendMessage({
        type: 'translateSection',
        text: section.text,
        glossary,
      });
      if (!response?.ok) { lastError = response?.error || '翻译失败'; continue; }
      const check = CFZH.validatePlaceholders(response.text, section.formulas.length);
      if (check.ok) return response.text;
      const parts = [];
      if (check.missing.length) parts.push(`缺失 ${check.missing.join('、')}`);
      if (check.duplicated.length) parts.push(`重复 ${check.duplicated.join('、')}`);
      if (check.unknown.length) parts.push(`多出 ${check.unknown.join('、')}`);
      lastError = `公式占位符校验失败（${parts.join('，')}）`;
    }
    throw new Error(lastError);
  }

  async function runSection(section) {
    setState(sectionSlot(section), '翻译中…', 'cfzh-state');
    try {
      const translated = await requestSection(section);
      renderTranslated(section, translated);
      typeset();
      return { key: section.key, text: translated };
    } catch (error) {
      renderFailure(section, error.message || '翻译失败');
      typeset();
      return null;
    }
  }

  async function translateAll({ ignoreCache = false } = {}) {
    const root = statementRoot();
    if (!root) return;
    const trigger = document.getElementById(TRIGGER_ID);
    if (trigger) { trigger.disabled = true; trigger.textContent = '翻译中…'; }

    openPanel();
    sections = CFZH.extractSections(root);
    if (!sections.length) {
      panelBody().textContent = '未能在本页找到题面内容。';
      resetTrigger();
      return;
    }
    renderSkeleton();

    try {
      const model = await readModel();
      const cacheKey = CFZH.buildCacheKey({
        path: location.pathname,
        model,
        sourceText: sections.map((section) => section.text).join('\n\n'),
      });

      if (!ignoreCache) {
        const cached = await cacheGet(cacheKey);
        if (cached) {
          for (const section of sections) {
            if (cached[section.key]) renderTranslated(section, cached[section.key]);
            else renderFailure(section, '缓存缺少该节');
          }
          typeset();
          return;
        }
      }

      const results = await Promise.all(sections.map((section) => runSection(section)));
      const done = results.filter(Boolean);
      if (done.length === sections.length) {
        await cacheSet(cacheKey, Object.fromEntries(done.map(({ key, text }) => [key, text])));
      }
    } finally {
      resetTrigger();
    }
  }

  /* ---------------- 触发按钮 ---------------- */

  function injectTrigger() {
    const root = statementRoot();
    if (!root || document.getElementById(TRIGGER_ID)) return;
    if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
    const button = document.createElement('button');
    button.id = TRIGGER_ID;
    button.type = 'button';
    button.textContent = '中文题面';
    button.addEventListener('click', () => translateAll());
    root.appendChild(button);
  }

  if (CFZH && CFZH.isProblemPage(location.href)) injectTrigger();
})();
