# Codeforces 中文翻译 Edge 扩展设计

## 目标

创建一个仅供个人使用的本地 Microsoft Edge Manifest V3 扩展。用户打开 Codeforces 具体题目页后，扩展自动把题面和常见页面界面翻译为简体中文。翻译服务使用 DeepSeek 的 OpenAI 兼容接口，API Key 由用户在扩展设置页填写并保存在本机。

扩展是独立项目，位于 `E:\\blog\\codeforces-zh-edge`，不修改 Hugo 博客仓库。

## 范围与触发条件

- 处理 `https://codeforces.com/problemset/problem/*`、`https://codeforces.com/contest/*/problem/*` 以及带语言前缀的等价题目 URL。
- 只在题目页运行；Codeforces 首页、题库列表、提交页、后台管理页不自动调用翻译接口。
- 页面完成加载后自动开始一次翻译。若 SPA 导航切换到另一道题，使用 URL 变化检测重新处理。
- 同一题目、同一原文和同一模型已有缓存时直接使用缓存，不重复请求。

## 用户体验

页面右上角显示一个轻量状态控件：翻译中、已完成、未配置、失败。失败时保留英文原文，提供重试；用户可以切换“显示中文 / 显示英文”。扩展不阻塞题目页面初始渲染。

扩展设置页包含：

1. API 地址，默认 `https://api.deepseek.com`，请求时拼接 `/chat/completions`。
2. API Key。
3. 模型名，默认 `deepseek-v4-flash`。
4. 是否启用 Codeforces 常见界面词典。
5. 保存、测试连接、清空缓存按钮。

API Key 通过 `chrome.storage.local` 保存，绝不硬编码进源码、manifest 或提交记录。设置页明确提示：本地扩展会把题面文本发送到用户配置的 DeepSeek 接口。

## 架构

### Content script

负责识别题目页、提取和替换 DOM、注入状态控件、监听 URL 变化，以及向 service worker 请求翻译。选择器优先使用 Codeforces 稳定容器：`.problem-statement`、`.problem-statement .header`、`.problem-statement .property-title`、`.problem-statement .input-specification`、`.problem-statement .output-specification`、`.problem-statement .sample-test`、`.problem-statement .note`。题面以结构化段落发送，不把任意 HTML 交给模型。

### Service worker

读取 `chrome.storage.local` 中的 DeepSeek 配置，向兼容的 `/chat/completions` 发起请求，校验 JSON 响应并返回翻译结果。网络请求集中在后台脚本中，以避免页面跨域限制；manifest 只声明必要的权限和 DeepSeek 主机权限。

### Options page

提供配置表单、连接测试和缓存清理。保存配置后只写入扩展本地存储；输入框中的 API Key 使用密码样式。

### 本地词典

对导航、按钮、提交相关常见英文界面文字采用本地词典，避免为固定短词额外调用模型。未知的题目标题、题面标题和说明文本走 DeepSeek 翻译。

## 翻译数据流

1. Content script 判断当前 URL 是否为题目页。
2. 提取题目标题、正文段落、Input/Output/Examples/Note 和约束信息，建立稳定的段落 ID。
3. 将代码块、公式、数学实体、样例输入输出、链接、图片和 HTML 特殊片段替换为占位符；这些占位符禁止模型翻译。
4. 先查询本地缓存；没有缓存时向 service worker 请求翻译。
5. Service worker 使用系统提示词要求“翻译为简体中文，保持竞赛语义、变量名、单位、公式、代码和格式不变”，并要求返回段落 ID 到译文的 JSON 映射。
6. Content script 校验所有段落 ID 和占位符均存在后，将译文插入对应节点；校验失败则放弃该段替换并保留英文。
7. 对固定 UI 文本应用本地词典，更新状态为已完成并写入缓存。

## DeepSeek 配置约定

默认请求：

```text
POST https://api.deepseek.com/chat/completions
Authorization: Bearer <API Key>
Content-Type: application/json
```

请求体使用 `model`、`messages` 和 `response_format: { "type": "json_object" }` 字段；实现允许用户修改 API 地址和模型名，以兼容 DeepSeek 的其他部署入口。默认模型为 `deepseek-v4-flash`。实现不在扩展中预置任何真实 Key。

## 错误处理与安全边界

- 未填写 API Key：不调用网络，状态控件提示到扩展设置页配置。
- 请求超时、HTTP 错误、JSON 解析失败或占位符校验失败：保留英文，显示失败原因的简短摘要，并允许重试。
- 只向用户填写的 API 地址发送必要的题面文本；不发送 Cookie、提交代码、账号信息或页面其他内容。
- 翻译结果插入前使用安全的 DOM 文本/受控 HTML 路径，禁止模型返回的脚本执行。
- 扩展权限限制为 Codeforces 页面、设置存储和配置 API 主机；不申请历史记录、标签页、下载等无关权限。

## 验证标准

- 在 Edge 的“加载解压缩的扩展”中可直接加载。
- 打开一道 Codeforces 题目后自动显示中文题面；刷新页面不会破坏原始布局。
- 数学公式、代码、样例输入输出和图片保持可读且未被翻译破坏。
- 未配置或错误配置 DeepSeek 时页面仍能正常阅读英文题面。
- 设置页能保存、读取和清空 API 配置及缓存。
- 同一题目重复打开能命中本地缓存，不重复调用接口。
- 至少覆盖题目 URL 识别、占位符保护/恢复、缓存键生成、DeepSeek 响应解析和失败回退测试。

## 非目标

- 不做 Codeforces 全站所有页面的完整机器翻译。
- 不实现账号登录、提交代码、题目推荐、同步云端配置或发布到 Edge 商店。
- 不在博客仓库中添加扩展代码或修改博客构建流程。
