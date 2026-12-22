# TOPDON TikTok 达人建联工作台 · 浏览器版

这是独立的 GitHub Pages 版本。打开网页即可使用，不需要 CMD、本机 8786 服务、Vercel 后端或数据库。

## 使用步骤

1. 打开 GitHub Pages 网页。
2. 在网页的“连接浏览器”里下载并解压 `browser-extension.zip`。Edge 打开 `edge://extensions/`，Chrome 打开 `chrome://extensions/`，开启开发人员模式，选择“加载解压缩的扩展”，加载解压后的 `browser-extension` 文件夹。只需加载一次，之后网页打开即可检测连接。
3. 在“AI 判断 → API 设置”填写你自己的 HTTPS API Base URL、模型、接口类型和 API Key，保存并测试连接。支持标准 Responses 和 Chat Completions 接口；API 服务商必须允许浏览器跨域请求，并提供支持图片输入的模型。
4. 上传 Excel 或 CSV 名单，导入后开始查重。
5. 先点击“连接浏览器”确认扩展已连接，再开始 AI 判断。扩展会在后台打开 TikTok 主页，读取公开简介、邮箱、作品标题、播放量和缩略图。出现页面错误会点击 TikTok 自带刷新并等待；验证码需要你人工处理，登录/私密主页会标为待核实。
6. 看 AI 结论和证据，人工修改审核标签，最后导出名单或业务备份。

## 数据和隐私

- 名单、查重、AI 结论、审核记录、产品要求库和备份只保存在当前浏览器的 IndexedDB 中，不上传到 GitHub。
- API Key 只保存在当前标签页的 sessionStorage，不进入业务备份，也不会发送给扩展。
- 扩展只读 TikTok 公开主页，不发送私信、不点击建联卡片、不修改 TikTok 账号。
- 换电脑或清理网站数据前，在侧栏导出“业务备份”；到新电脑打开网页后再导入备份。
- GitHub Pages 只提供网页文件。此版本不提供飞书云端连接，请将飞书/后台数据导出为 Excel 后上传，处理完再导出。

## 开发

```powershell
node build_browser_workbench.cjs
node tests/browser-edition.test.cjs
```

不要把业务数据、API Key、飞书授权文件、SQLite 数据库或浏览器配置提交到仓库。
