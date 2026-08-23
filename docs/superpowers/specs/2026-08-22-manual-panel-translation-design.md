# Codeforces 翻译扩展：手动触发 + 悬浮面板重构设计

日期：2026-08-22
状态：待实现

## 背景

现版本（0.2.0）打开 Codeforces 题目页即自动翻译，并把译文**回填到原页面的文本节点**。为了回填，必须把题面按 DOM 文本节点切成 `p0…pN`，分批（24 个一组）要求模型返回以段落 ID 为键的 JSON 映射。

这套设计导致翻译质量结构性不稳定：

1. **文本节点不是句子。** 一句英文被行内公式 `<span class="MathJax">` 一夹就碎成三段（"Given an array" / "of" / "integers"）。模型在无上下文的情况下逐片翻译，而中英语序差异大，碎片翻译无法产出通顺中文。
2. **ID 契约脆弱。** 提交 `b6349f4`（重试缺失 ID）、`0a4dc09`（容忍 ID 错位）、`20ea4cc`（回退原始逐段译文）三次都在修同一类问题。
3. **回退路径质量最差却最易触发。** ID 对不上时走 `requestPlainTranslation`，把单个碎片孤立送去翻译，上下文比主路径更少。

根因是**为了回填而切碎**。改用独立面板展示译文后，回填需求消失，切碎的理由随之消失。

## 目标

- 翻译改为手动触发，页面加载不发起任何 API 请求。
- 译文显示在独立悬浮面板中，**原页面文本一个字不动**。
- 面板中的公式必须**渲染为数学排版**，不得出现 `S_i` 这类裸 TeX。
- 面板**不得遮挡英文题面**。
- 固定提示词带算法竞赛语境，提升术语准确度。
- 面板内容：题面描述、输入格式、输出格式、提示。**不含样例输入/输出。**

## 非目标

- 不做原文/译文逐段对照（会重新引入段落对齐契约）。
- 不翻译样例数据。
- 不做 Tampermonkey 版本（已评估：扩展无技术障碍，油猴需重新解决跨域、Key 存储、设置界面三件事，无收益）。
- 不保留界面文字词典（`translateUi`）——它靠改写原页面文本工作，与"不动原页面"冲突。

## 决策摘要

| 决策点 | 选择 | 理由 |
|---|---|---|
| 载体 | 继续用 Edge MV3 扩展 | 所需能力扩展全部具备；Key、缓存、选项页现成 |
| 展示 | 右侧悬浮面板，仅译文 | 解开"回填→切碎"死结，质量上限最高 |
| 请求结构 | 四节各一次请求，纯文本进出 | 无格式契约；单节失败隔离；可并发 |
| 触发 | 页面内悬浮按钮 | 可见、无需记快捷键、非题目页不出现 |
| 公式 | 占位符替换 + 原样还原 + MathJax 排版 | 模型碰不到 TeX，渲染正确成为结构性保证 |
| 布局 | 开面板时压窄 `#body` | 换取更宽面板；题面变窄但完整可见 |

## 架构与数据流

```
悬浮按钮 click
  → 提取 .problem-statement 的四节（正文/输入/输出/提示）
  → 每节：公式 → ⟦N⟧ 占位符，同时建立 N → TeX 对照表
  → 四节并发 sendMessage 到 service worker
  → service worker：固定提示词 + 纯文本 → DeepSeek → 纯文本
  → 校验每个占位符恰好出现一次
  → 还原 TeX（逐字节原样贴回）
  → 写入面板 DOM
  → CustomEvent 通知 MAIN 世界桥接脚本调 MathJax 排版
```

### MAIN 世界桥接（必需，非可选）

MV3 content script 运行在**隔离世界**，无法访问页面的 `window.MathJax`。因此需要一个 `"world": "MAIN"` 的 content script，监听 `cfzh:typeset` CustomEvent 后执行：

```js
MathJax.Hub.Queue(['Typeset', MathJax.Hub, document.getElementById('cfzh-panel')]);
```

MAIN 世界脚本不能用 `chrome.runtime.*`，因此它只做排版这一件事，不参与消息传递。

## 提取层

按 `.problem-statement` 的子元素定位：

| 节 | 选择器 |
|---|---|
| 正文 | `.problem-statement > div:nth-child(2)`（`header` 之后的无类名 div） |
| 输入格式 | `.input-specification` |
| 输出格式 | `.output-specification` |
| 提示 | `.note` |
| 样例（跳过） | `.sample-tests` |

节缺失时（如无 `.note`）跳过该节，不报错。

**已知坑：** 脱离文档的 clone 上 `innerText` 会退化成 `textContent`，块级换行丢失（实测 `<p>` 边界处出现 "all white.Find the minimum" 粘连）。因此自行实现序列化：遍历时遇到 `p`/`div`/`li`/`br` 补 `\n\n`，**不依赖 `innerText`**。

## 公式保真

### 为什么用占位符而不是直接送 TeX

若把 `$$$S_i$$$` 原样送给模型，模型可能把 `\le` 改成 `≤`、吞掉花括号、或翻译下标。MathJax 随后要么渲染错误、要么渲染失败退回裸文本——正是本设计明令禁止的结果。

占位符方案下模型接触不到 TeX，还原时逐字节原样贴回，**渲染正确成为结构性保证而非对模型的期望**。

### 流程

1. 提取时对每个 `script[type^="math/tex"]` 取 `textContent` 得 TeX，在文本流中替换为 `⟦N⟧`（N 从 1 递增），同时移除相邻的 `.MathJax` / `.MathJax_Preview` 渲染产物。
2. 建立 `N → TeX` 对照表。
3. 送模型的 user message 附**只读对照表**（`⟦1⟧ = n`、`⟦2⟧ = k`），供模型理解句意，但输出时仍须原样写占位符。
4. 译文回来后校验：每个占位符**恰好出现一次**。
5. 还原：`⟦N⟧` → `$$$TeX$$$`（CF 的 MathJax 行内分隔符即 `$$$…$$$`，已实测确认）。
6. 交由 MathJax 排版。

占位符选用 `⟦` `⟧`（U+27E6/U+27E7）：不出现在英文题面中，不是 Markdown 或 TeX 语法字符，模型不易改写。

### 校验失败处理

占位符缺失或重复 → 该节重试一次 → 仍失败则该节显示**英文原文**并标注"该段翻译校验失败"，附重试按钮。**绝不渲染占位符残缺的译文。**

## 翻译层

### 固定提示词（system）

```
你是算法竞赛题面翻译专家，服务于 Codeforces 用户。把英文题面翻译成简体中文。

术语按算法竞赛惯例：array→数组，subarray→子数组，subsequence→子序列，
vertex/node→节点，edge→边，query→询问，test case→测试用例，
lexicographically→字典序，index→下标，prefix/suffix→前缀/后缀，
permutation→排列，distinct→互不相同，at most/at least→至多/至少，strictly→严格。
"You are given…"译作"给定…"；"Find/Print…"译作"求…/输出…"。
保持第二人称陈述语气，不得添加解释、解题思路或原文没有的内容。

⟦数字⟧ 是公式占位符，必须原样保留，不得翻译、增删、改变数量或顺序。
保留段落划分与列表结构，不输出 Markdown 围栏。
只输出译文正文，不要前言、标题或说明。
```

### 请求参数

沿用现有：`temperature: 0.1`、`thinking: { type: 'disabled' }`、`stream: false`。
**移除** `response_format: { type: 'json_object' }`（不再要求 JSON 输出）。
`max_tokens` 按节长度给足，30 秒超时。

### 并发与失败隔离

四节并发发起。单节失败不影响其余三节：面板中该节显示错误与重试按钮，其余正常展示。

## 触发按钮

- 注入位置：`.problem-statement` 右上角，`position: absolute` 挂在题面容器上，随题面滚动。
- 仅在题目页注入（URL 匹配 `/problemset/problem/<id>/<idx>` 或 `/contest/<id>/problem/<idx>`）。
- 状态：待翻译 / 翻译中（禁用）/ 已完成（点击重新打开面板）。
- 页面不改动任何原有文本或元素，按钮为新增节点，关闭扩展后无残留。

## 面板与布局

- `position: fixed`，贴右边缘，默认宽 400px，可拖拽调宽（400–520px），可折叠，可关闭。
- 开面板时对 `#body` 施加：
  - `width` / `max-width` = `clamp(920, 100vw - 面板宽 - 40, 1200)`
  - `margin-left: 8px`、`margin-right: 0`（取消居中）
- 关闭面板时**完整还原**上述内联样式。

### 不遮挡不变量

每次开面板、调宽、窗口 resize 后测量：

```
.problem-statement 的 right ≤ 面板的 left
```

不满足则自动收窄面板直至满足。这是可测断言，不是设计意图的口头描述。

`#body` 的 920px 下限是 CF 自己的 `min-width`，压到该值时题面重排至右边缘约 621px（1280 视口实测），520px 面板仍不接触题面。被遮挡的仅为侧边栏（比赛信息/广告），符合"不遮挡英文题面"要求。

## 缓存与配置

- 缓存键：`题目路径 + 模型 + 各节原文哈希`；值为四节译文。
- 现有两条旧格式缓存不兼容，自然失效。**不影响 API Key。**
- 选项页不改动。`translateUi` 配置项从 `DEFAULT_CONFIG` 与选项页移除。

## 错误处理

| 情况 | 行为 |
|---|---|
| 未填 API Key | 面板提示并给出"打开设置"入口 |
| 非题目页 | 悬浮按钮不注入 |
| 单节 HTTP 失败 | 该节显示错误 + 重试按钮，其余节正常 |
| 占位符校验失败 | 重试一次 → 仍失败则该节显示英文原文并标注 |
| 输出被截断（`finish_reason: length`） | 视为该节失败，走重试 |
| 页面无 MathJax | 译文按纯文本显示，占位符还原为 `$$$…$$$` 字面量 |

## 测试策略

### 职责划分（决定模块写法）

| 侧 | 职责 | 模块风格 |
|---|---|---|
| content script（隔离世界） | DOM 提取、占位符替换、**占位符校验**、TeX 还原、面板 UI | classic script（content script 不支持 ES module） |
| service worker | 提示词组装、HTTP 调用、错误归一 | ES module（沿用现状） |
| 桥接脚本（MAIN 世界） | 仅调 MathJax 排版 | classic script |

占位符对照表由 content script 持有，故**校验也在 content script 侧**；service worker 不感知占位符语义，只做"文本进、文本出"。

**单元测试（`node --test`，无需 DOM）** 覆盖纯函数：占位符替换/还原/校验、分节、提示词组装、缓存键。

content script 侧的纯函数放在不含 `import`/`export`、结尾 `globalThis.CFZH = {…}` 的文件中：既可作为 classic content script 被 manifest 加载，又可被 node 测试以副作用方式 `import` 后读取全局对象。service worker 侧的纯函数沿用现有 ES module 导出写法。

**浏览器验证**（真实 CF 页面，结果记入 `tests/manual-checklist.md`）：DOM 提取正确性、面板布局与不遮挡不变量、MathJax 渲染效果。这三项依赖真实页面与真实 MathJax，不做自动化。

## 删除清单

- 自动触发（`DOMContentLoaded` 直接翻译、`watchNavigation` 自动重翻）
- `collectSegments` 文本节点切分与 `p0…pN` ID 契约
- `parseDeepSeekResponse` 及其 JSON 解析与部分匹配逻辑
- `requestPlainTranslation` 回退路径
- `protectedNodes` / `restoreEnglish` 回填机制
- `applyUiDictionary` / `UI_DICTIONARY` / `translateUi`
- `isExcluded` 中的 `.tex-span` 规则（实测该类在 CF 页面上不存在，为空规则）

## 已验证的事实

以下均在 https://codeforces.com/problemset/problem/1873/D 实测确认（1280px 视口）：

- `.problem-statement` 子元素依次为 `header` / 无类名 div / `input-specification` / `output-specification` / `sample-tests` / `note`
- MathJax 版本 **2.7.9**，行内分隔符配置为 `[["$$$","$$$"]]`
- 每个公式配有 `script[type="math/tex"]` 保存 TeX 原文（该页 17 个）
- `.tex-span` 数量为 **0**
- 向自建节点插入 `$$$S_i$$$` 与 `$$$\sum_{i=1}^{n} a_i$$$` 后调 `MathJax.Hub.Queue(['Typeset', …])`，均渲染成功，无裸 TeX 残留
- 定宽容器为 `#body`：`width/max-width: 1200px`、`min-width: 920px`、居中
- `#pageContent` 以 `margin-right: 308px` 为侧边栏留位
- 原始布局：题面 54→918，侧边栏 939→1219，视口右侧仅余约 38px
- 在 `<html>` 上加 `margin-right` **无效**（容器定宽，不重排）
- 压 `#body` 至 920px 后：题面右边缘 621，面板宽 360/400/460/520 均不遮挡题面，且无横向滚动条

## 风险

| 风险 | 缓解 |
|---|---|
| CF 改版调整 DOM 结构或升级 MathJax 3 | 提取层集中在单一模块；MathJax 调用集中在桥接脚本；两处均为窄接口，改动面小 |
| 模型不遵守占位符约定 | 校验 + 重试 + 英文兜底，绝不渲染残缺译文 |
| 长题面单节超 `max_tokens` | 捕获 `finish_reason: length`，走该节重试；四节拆分本身已大幅降低单请求长度 |
| 占位符丢失语义影响译文 | user message 附只读对照表；CF 公式绝大多数为单变量名 |
