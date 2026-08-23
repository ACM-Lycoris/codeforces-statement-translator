# 手动验证清单

DOM 提取、面板布局、MathJax 渲染依赖真实 Codeforces 页面与真实 MathJax，不做自动化。

## 已验证（2026-08-22，https://codeforces.com/problemset/problem/1873/D，视口 1280px）

- [x] `.problem-statement` 子元素为 `header` / 无类名 div / `input-specification` / `output-specification` / `sample-tests` / `note`
- [x] 页面 MathJax 版本 2.7.9，行内分隔符配置为 `[["$$$","$$$"]]`
- [x] 提取出 4 节：题面描述 / 输入格式 / 输出格式 / 提示；样例未进入面板
- [x] 提取到的公式数 17，与页面 `script[type="math/tex"]` 数量一致——**零丢失**
- [x] 段落换行保留（`…all white.` 与 `Find the minimum…` 之间为 `\n\n`，未粘连）
- [x] 提取文本无 MathJax 残留，`Input`/`Output`/`Note` 小标题已剥离
- [x] 每节占位符独立从 1 开始编号；对照表形如 `⟦1⟧ = s`
- [x] 面板内 `$$$…$$$` 经 MathJax 排版成功，含 `\sum_{i=1}^{n} a_i \le 10^9`
- [x] 面板内无裸 TeX（搜不到 `$$$`、`\sum`、`_{`）
- [x] **不遮挡不变量**：题面右边缘 621 ≤ 面板左边缘 832
- [x] 未产生横向滚动条

## 每次改动后需回归

- [ ] 非题目页（如 `/problemset`）不注入按钮
- [ ] 未填 API Key 时面板给出明确提示
- [ ] 单节请求失败时，其余三节仍正常展示，失败节显示英文兜底与「重试本节」
- [ ] 关闭面板后 `#body` 的 `width` / `max-width` / `margin` 完全还原
- [ ] 拖拽调宽过程中不变量始终成立
- [ ] 窗口缩放到 ~1000px 宽时面板自动收窄，题面仍不被遮挡
- [ ] 二次打开同一题走缓存，不再发起请求；「重新翻译」绕过缓存
- [ ] 无 `.note` 的题目正常工作（该节跳过而非报错）
