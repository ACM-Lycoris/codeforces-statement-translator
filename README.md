# Codeforces 中文翻译 Edge 扩展

只在本机使用的 Microsoft Edge 扩展：在 Codeforces 题目页点击「中文题面」按钮，在右侧悬浮面板中查看中文题面。**原页面文本不做任何修改。**

## 安装

1. 打开 Edge，进入 `edge://extensions`。
2. 开启右下角的“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择 `D:\codeforces-zh-edge` 文件夹。
4. 点击扩展的“详细信息” → “扩展选项”。
5. 在设置页的 **API Key** 输入框填入你的 DeepSeek Key，保存即可。

默认配置：

- API 地址：`https://api.deepseek.com`
- 模型：`deepseek-v4-flash`

API Key 只保存于 Edge 的本地扩展存储，不要写进代码或提交到 Git。

## 使用

打开题目页（`/problemset/problem/…` 或 `/contest/…/problem/…`），题面右上角出现「中文题面」按钮。**点击才翻译**，页面加载不会发起任何 API 请求。

面板包含四节：题面描述、输入格式、输出格式、提示。样例输入输出不翻译，直接看左侧原页面即可。

- 面板贴右边缘，可拖左边缘调宽（360–520px）。
- 打开面板时页面容器会压窄，保证面板**不遮挡英文题面**；关闭时还原。
- 公式经页面自带的 MathJax 渲染，与原题面显示一致。
- 某一节失败时只有该节显示错误与「重试本节」，其余三节照常展示；该节同时给出英文原文兜底。
- 译文按题目路径、模型和原文哈希缓存到本地，重复打开不重复请求；「重新翻译」按钮可绕过缓存。

## 实现要点

- 整节翻译，而非按 DOM 文本节点切碎——后者会把一句话拆成多个碎片，是旧版本翻译质量不稳的根因。
- 送模型前先把公式换成 `⟦N⟧` 占位符，模型接触不到 TeX；译文回来后校验每个占位符恰好出现一次，再逐字节还原原始 TeX。校验失败则重试一次，仍失败则该节退回英文原文，**绝不渲染残缺公式**。
- content script 处于隔离世界，拿不到页面的 `window.MathJax`，故由 `src/content/mathjax-bridge.js`（`world: "MAIN"`）代为排版。

设计文档见 `docs/superpowers/specs/2026-08-22-manual-panel-translation-design.md`。

## 测试

```powershell
npm test
```

DOM 提取、面板布局、MathJax 渲染依赖真实页面，不做自动化，见 `tests/manual-checklist.md`。
