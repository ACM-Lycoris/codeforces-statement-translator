# Codeforces 中文翻译 Edge 扩展

这是一个只在本机使用的 Microsoft Edge 扩展：打开 Codeforces 具体题目页后自动翻译题面和常见界面文字。

## 安装

1. 打开 Edge，进入 `edge://extensions`。
2. 开启右下角的“开发人员模式”。
3. 点击“加载解压缩的扩展”，选择 `E:\blog\codeforces-zh-edge` 文件夹。
4. 点击扩展的“详细信息” → “扩展选项”。
5. 在设置页的 **API Key** 输入框填入你的 DeepSeek Key，保存即可。

默认配置：

- API 地址：`https://api.deepseek.com`
- 模型：`deepseek-v4-flash`

如果你的 DeepSeek 账号实际使用其他模型名，可以在设置页直接改模型字段。API Key 只保存于 Edge 的本地扩展存储，不要把它写进代码或提交到 Git。

## 使用

打开 `https://codeforces.com/problemset/problem/...` 或 `https://codeforces.com/contest/.../problem/...` 题目页，右上角会出现翻译状态。题目翻译失败时页面保留英文，可点击“重试”。

扩展会保护代码、公式、样例输入输出、链接和图片；翻译结果会按题目和模型缓存到本地，重复打开不会重复请求。

## 测试

```powershell
npm test
```
