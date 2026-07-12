# Codeforces 中文翻译 Edge 扩展 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task with review checkpoints.

**Goal:** 构建一个独立的 Manifest V3 Edge 扩展，在打开 Codeforces 具体题目页时自动使用 DeepSeek 兼容接口翻译题面和常见界面，默认模型为 `deepseek-v4-flash`。

**Architecture:** Content script 只负责题目页识别、DOM 文本节点提取和替换；service worker 读取本地配置并调用 DeepSeek `/chat/completions`；options page 保存 API 地址、Key 和模型。翻译前保护代码、公式和样例节点，翻译结果以段落 ID JSON 返回并校验后再写回 DOM。

**Tech Stack:** Edge Manifest V3、原生 JavaScript ES modules、HTML/CSS、Node.js 内置 `node:test`，不引入运行时依赖。

## Global Constraints

- 扩展项目必须位于 `E:\\blog\\codeforces-zh-edge`，不得修改 `ACM-Lycoris.github.io`。
- 默认 API 地址为 `https://api.deepseek.com`，默认模型为 `deepseek-v4-flash`。
- API Key 只能存入 `chrome.storage.local`，不得进入源码、manifest 或提交记录。
- 只有 Codeforces 具体题目 URL 自动触发翻译；其他页面不得自动调用接口。
- 代码块、公式、样例输入输出、图片和链接结构必须保持可用。
- 未配置或请求失败时保留英文页面，并显示可重试状态。

---

### Task 1: 扩展骨架与运行时配置

**Files:**
- Create: `manifest.json`
- Create: `src/shared/config.js`
- Create: `src/shared/config.test.js`
- Create: `src/content/content.css`
- Create: `src/background/service-worker.js`
- Create: `README.md`

**Interfaces:**
- `src/shared/config.js` exports `DEFAULT_CONFIG`, `CONFIG_STORAGE_KEY`, `loadConfig()`, `saveConfig(partial)`, `normalizeConfig(input)`。
- `loadConfig()` returns `{ apiBaseUrl: string, apiKey: string, model: string, translateUi: boolean }`。

- [ ] **Step 1: Write the failing configuration tests**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig } from './config.js';

test('defaults to DeepSeek v4-flash configuration', () => {
  assert.deepEqual(normalizeConfig({}), DEFAULT_CONFIG);
});

test('normalizes base URL and trims model/key', () => {
  assert.deepEqual(normalizeConfig({
    apiBaseUrl: 'https://api.deepseek.com/v1/',
    apiKey: '  sk-test  ',
    model: '  custom-model  ',
    translateUi: false,
  }), {
    apiBaseUrl: 'https://api.deepseek.com/v1',
    apiKey: 'sk-test',
    model: 'custom-model',
    translateUi: false,
  });
});
```

- [ ] **Step 2: Run the test and verify it fails**

Run: `node --test src/shared/config.test.js`

Expected: FAIL because `src/shared/config.js` does not exist.

- [ ] **Step 3: Add the minimal config module**

```js
export const CONFIG_STORAGE_KEY = 'cfZhConfig';
export const DEFAULT_CONFIG = Object.freeze({
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'v4-flash',
  translateUi: true,
});

export function normalizeConfig(input = {}) {
  const apiBaseUrl = String(input.apiBaseUrl ?? DEFAULT_CONFIG.apiBaseUrl)
    .trim().replace(/\/+$/, '');
  return {
    apiBaseUrl: apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl,
    apiKey: String(input.apiKey ?? '').trim(),
    model: String(input.model ?? DEFAULT_CONFIG.model).trim() || DEFAULT_CONFIG.model,
    translateUi: input.translateUi !== false,
  };
}

export async function loadConfig() {
  const stored = await chrome.storage.local.get(CONFIG_STORAGE_KEY);
  return normalizeConfig(stored[CONFIG_STORAGE_KEY]);
}

export async function saveConfig(partial) {
  const next = normalizeConfig(partial);
  await chrome.storage.local.set({ [CONFIG_STORAGE_KEY]: next });
  return next;
}
```

- [ ] **Step 4: Run the configuration tests**

Run: `node --test src/shared/config.test.js`

Expected: PASS with 2 tests.

- [ ] **Step 5: Add Manifest V3 and empty runtime files**

`manifest.json` must contain:

```json
{
  "manifest_version": 3,
  "name": "Codeforces 中文翻译",
  "version": "0.1.0",
  "description": "打开 Codeforces 题目时自动翻译为简体中文。",
  "permissions": ["storage"],
  "host_permissions": ["https://api.deepseek.com/*"],
  "background": { "service_worker": "src/background/service-worker.js", "type": "module" },
  "content_scripts": [{
    "matches": ["https://codeforces.com/*", "https://*.codeforces.com/*"],
    "js": ["src/content/content.js"],
    "css": ["src/content/content.css"],
    "run_at": "document_idle"
  }],
  "options_page": "src/options/options.html",
  "action": { "default_title": "Codeforces 中文翻译设置" }
}
```

- [ ] **Step 6: Commit the runnable skeleton**

Run: `git add manifest.json src README.md; git commit -m "chore: scaffold local Edge extension"`

### Task 2: 纯函数翻译核心与测试

**Files:**
- Create: `src/shared/problem.js`
- Create: `src/shared/placeholder.js`
- Create: `src/shared/response.js`
- Create: `src/shared/dictionary.js`
- Create: `src/shared/problem.test.js`
- Create: `src/shared/placeholder.test.js`
- Create: `src/shared/response.test.js`

**Interfaces:**
- `isProblemPage(url) -> boolean`
- `buildCacheKey({ url, sourceText, model }) -> string`
- `collectTranslatableTextNodes(root) -> Array<{ id, node, source }>`
- `protectText(text) -> { text, tokens }`; `restoreText(text, tokens) -> string`
- `parseDeepSeekResponse(payload, expectedIds) -> Record<string,string>`

- [ ] **Step 1: Write tests for URL matching, cache keys, placeholder protection, and response parsing**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { isProblemPage, buildCacheKey } from './problem.js';
import { protectText, restoreText } from './placeholder.js';
import { parseDeepSeekResponse } from './response.js';

test('matches only Codeforces problem URLs', () => {
  assert.equal(isProblemPage('https://codeforces.com/problemset/problem/1/A'), true);
  assert.equal(isProblemPage('https://codeforces.com/contest/1/problem/A'), true);
  assert.equal(isProblemPage('https://codeforces.com/problemset'), false);
  assert.equal(isProblemPage('https://example.com/contest/1/problem/A'), false);
});

test('cache key changes when source or model changes', () => {
  const a = buildCacheKey({ url: 'https://codeforces.com/problemset/problem/1/A', sourceText: 'A', model: 'v4-flash' });
  const b = buildCacheKey({ url: 'https://codeforces.com/problemset/problem/1/A', sourceText: 'B', model: 'v4-flash' });
  const c = buildCacheKey({ url: 'https://codeforces.com/problemset/problem/1/A', sourceText: 'A', model: 'other' });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
});

test('protects and restores code, math and URL tokens', () => {
  const original = 'Solve $x^2$ using `binary_search` and https://example.com.';
  const protectedValue = protectText(original);
  assert.match(protectedValue.text, /__CFZH_TOKEN_0__/);
  assert.equal(restoreText(protectedValue.text.replace('Solve', '求解'), protectedValue.tokens), '求解 $x^2$ using `binary_search` and https://example.com.');
});

test('parses only the expected JSON segment IDs', () => {
  const result = parseDeepSeekResponse({ choices: [{ message: { content: '{"p1":"中文"}' } }] }, ['p1']);
  assert.deepEqual(result, { p1: '中文' });
});
```

- [ ] **Step 2: Run the focused tests and verify the expected failures**

Run: `node --test src/shared/problem.test.js src/shared/placeholder.test.js src/shared/response.test.js`

Expected: FAIL with missing-module errors.

- [ ] **Step 3: Implement the pure modules**

Use a pathname regex anchored to Codeforces hosts for `isProblemPage`, an FNV-1a string hash for deterministic cache keys, token placeholders for backticks, `$...$`, `\\(...\\)`, URLs, and fenced code, and strict JSON parsing for `choices[0].message.content`. Reject missing, extra, or non-string segment IDs with an error before any DOM mutation.

The dictionary module must export `UI_DICTIONARY` and `translateUiText(text)`, including `Submit`, `Problem`, `Input`, `Output`, `Examples`, `Note`, `Time limit per test`, `Memory limit per test`, `GNU C++`, `Tags`, and `Tutorial`.

- [ ] **Step 4: Run all pure-module tests**

Run: `node --test src/shared/*.test.js`

Expected: PASS with all URL, placeholder, response, and configuration tests.

- [ ] **Step 5: Commit the tested translation core**

Run: `git add src/shared; git commit -m "feat: add translation core and safeguards"`

### Task 3: DeepSeek service worker bridge

**Files:**
- Modify: `src/background/service-worker.js`
- Create: `src/background/service-worker.test.js`

**Interfaces:**
- Message `{ type: 'translateSegments', segments: Array<{ id: string, text: string }> }` returns `{ ok: true, translations: Record<string,string>, cacheKey: string }` or `{ ok: false, error: string }`.
- Message `{ type: 'testConnection' }` returns `{ ok: true }` or `{ ok: false, error: string }`.

- [ ] **Step 1: Write tests around a mocked `fetch`**

Test that the worker posts to `${apiBaseUrl}/chat/completions`, sends `Authorization: Bearer ${apiKey}`, uses model `v4-flash` by default, and returns a parsed segment map. Test non-2xx responses and malformed model JSON return `{ ok: false }` without throwing to the content script.

- [ ] **Step 2: Run the worker tests and verify they fail**

Run: `node --test src/background/service-worker.test.js`

Expected: FAIL because the message handler is not implemented.

- [ ] **Step 3: Implement the worker request path**

Load config with `loadConfig()`, reject an empty API Key before `fetch`, create a system message requiring simplified Chinese and exact JSON, send the segments as JSON, use `AbortController` with a 30-second timeout, parse with `parseDeepSeekResponse`, and return concise errors. `testConnection` sends one short user message and validates a 2xx JSON response.

- [ ] **Step 4: Run worker tests and commit**

Run: `node --test src/background/service-worker.test.js`

Expected: PASS. Then run `git add src/background; git commit -m "feat: connect extension to DeepSeek"`.

### Task 4: Automatic Codeforces DOM translation

**Files:**
- Create: `src/content/content.js`
- Modify: `src/content/content.css`
- Create: `src/content/content.test.js`

**Interfaces:**
- `extractProblemSegments(root) -> Array<{ id, node, source }>` excludes `PRE`, `CODE`, `.tex-span`, `MATH`, `SCRIPT`, `STYLE`, `.sample-test`, and blank text nodes.
- `applyTranslations(segments, translations) -> number` replaces only text node values and preserves leading/trailing whitespace.
- `translateCurrentProblem() -> Promise<void>` controls status, cache lookup, worker request, validation, and fallback.

- [ ] **Step 1: Add fixture-based tests for extraction and safe replacement**

Use a small DOM fixture loaded through a browser-like test helper already available in the environment, or keep the DOM helpers in a browser test page if Node has no DOM. Verify that normal prose is collected, code/math/sample nodes are untouched, and translated text cannot inject an element because replacement uses `node.nodeValue`.

- [ ] **Step 2: Run the content tests and verify failures**

Run: `node --test src/content/content.test.js`

Expected: FAIL until extraction and application functions exist.

- [ ] **Step 3: Implement URL-gated automatic processing**

On `DOMContentLoaded` and `document_idle`, call `translateCurrentProblem()` only when `isProblemPage(location.href)` and `.problem-statement` exist. Observe `history.pushState`, `history.replaceState`, `popstate`, and `hashchange` with a debounced URL check so a changed problem gets one new run. Store the original text per node in a `WeakMap` so “显示英文” restores it without another network request.

- [ ] **Step 4: Add cache and status control**

Use `chrome.storage.local` key `cfZhCache:<cacheKey>` with `{ translations, createdAt }`; cache only validated results. Inject a fixed-position control with states `翻译中`, `已完成`, `未配置`, `翻译失败`, buttons for `重试` and `显示英文/显示中文`. Apply `translateUiText` to visible text nodes outside `.problem-statement` when enabled.

- [ ] **Step 5: Run content tests and commit**

Run: `node --test src/content/content.test.js`

Expected: PASS. Then run `git add src/content; git commit -m "feat: auto-translate Codeforces problem pages"`.

### Task 5: Options page and local Key storage

**Files:**
- Create: `src/options/options.html`
- Create: `src/options/options.css`
- Create: `src/options/options.js`
- Create: `src/options/options.test.js`

**Interfaces:**
- Form fields: `#apiBaseUrl`, `#apiKey`, `#model`, `#translateUi`.
- Buttons: `#save`, `#testConnection`, `#clearCache`.
- Status element: `#status`.

- [ ] **Step 1: Write tests for default rendering and save normalization**

Verify a fresh form displays `https://api.deepseek.com/v1` and `v4-flash`, saves trimmed values through `saveConfig`, and never logs or renders the API Key as plain status text.

- [ ] **Step 2: Run the options tests and verify failure**

Run: `node --test src/options/options.test.js`

Expected: FAIL because the options files do not exist.

- [ ] **Step 3: Implement the accessible settings form**

Use `<label>` elements tied to each input, `type="password"` for the Key, inline help explaining that the key stays in local extension storage, and status messages with `role="status"`. On save call `saveConfig`; on test send `testConnection`; on clear remove all `cfZhCache:` keys while preserving config.

- [ ] **Step 4: Run options tests and commit**

Run: `node --test src/options/options.test.js`

Expected: PASS. Then run `git add src/options; git commit -m "feat: add local DeepSeek settings page"`.

### Task 6: Documentation and end-to-end verification

**Files:**
- Modify: `README.md`
- Create: `tests/manual-checklist.md`

- [ ] **Step 1: Document local installation and Key location**

README must state: open `edge://extensions`, enable Developer mode, choose “Load unpacked”, select `E:\\blog\\codeforces-zh-edge`, open Details → Extension options, and fill the API Key in the `API Key` field. State that the default model is `v4-flash`, the default endpoint is `https://api.deepseek.com/v1`, and the Key is stored locally.

- [ ] **Step 2: Run the complete automated suite**

Run: `node --test src/**/*.test.js`

Expected: PASS with no unhandled promise rejections.

- [ ] **Step 3: Execute the manual Edge checklist**

Check a normal problemset page does not show the translation control; a problem page shows `翻译中` then `已完成`; formulas/code/sample I/O remain intact; a missing Key shows `未配置`; an invalid Key shows `翻译失败` and `重试`; reload uses cache; options can clear cache; and the extension leaves the blog repository untouched.

- [ ] **Step 4: Commit release documentation**

Run: `git add README.md tests; git commit -m "docs: add local installation and verification guide"`.

## Final self-review checklist

- Every spec requirement maps to Tasks 1–6: URL gating, automatic translation, DeepSeek configuration, `v4-flash`, local storage, UI dictionary, cache, protected nodes, error fallback, and manual installation.
- Search the plan for `TODO`, `TBD`, `FIXME`, and vague “implement later” wording; none may remain.
- Keep message names, storage keys, defaults, and exported function names exactly as specified across tasks.
