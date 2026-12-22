'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=__dirname,src=path.join(root,'src');
const read=name=>fs.readFileSync(path.join(src,name),'utf8');
const safe=text=>text.replace(/<\/script/gi,'<\\/script');
const edit=(source,from,to)=>{if(!source.includes(from))throw Error('Browser build marker missing: '+from.slice(0,100));return source.replace(from,()=>to);};

const core=['core.js','ai-requirements.js','video-history.js','workflows.js','batch-input.js','audit-routing.cjs'];
const worker=['core.js','tiktok-source.js','video-history.js','workflows.js','sheet-merge.js','worker.js'];
let ai=read('ai-ui.js');
ai=ai.replace('填写你有权限使用的 API。模型须支持图片输入及 JSON 输出，调用按服务商计费。','支持 OpenAI 官方及 Codex / OpenAI 兼容 API。填写你自己的地址、模型和 Key，模型须支持图片输入，费用由你的 API 账户承担。');
ai=ai.replace('ChatGPT / Codex 的订阅与 API 单独计费；这里需要你填写可用的 API Key。','ChatGPT / Codex 订阅登录不能代替 API Key。');
ai=ai.replace("const browserLabel=()=>browser?.connected?'浏览器已连接 · '+browser.name:'浏览器未连接';","const browserLabel=()=>browser?.connected?'浏览器扩展已连接 · '+browser.name:'浏览器扩展未连接';");
const oldHelp=ai.match(/    async function browserHelp\(\)\{[\s\S]*?\n    async function handle/);
if(!oldHelp)throw Error('AI browser help marker missing');
const newHelp=`    async function browserHelp(){await status();modal('连接浏览器扩展',\`<div id="browser-help-status">\${browserStatusHTML()}</div><h3 class="browser-guide-title">首次使用</h3><ol class="browser-steps"><li><b>下载并解压扩展</b><span>下载下方 browser-extension.zip，解压到电脑。</span></li><li><b>加载扩展</b><span>Edge 打开 edge://extensions/（Chrome 打开 chrome://extensions/）→ 开发人员模式 → 加载解压缩的扩展 → 选择解压后的 browser-extension 文件夹。</span></li><li><b>检测连接</b><span>回到这个 GitHub 工作台，刷新网页后点“检测连接”。显示绿色“已连接”后再开始 AI 判断。</span></li></ol><p><a href="browser-extension.zip" download>↓ 下载浏览器扩展</a></p><h3 class="browser-guide-title">采集说明</h3><ul class="browser-notes"><li>扩展会在后台打开 TikTok 主页，读取公开简介、邮箱、作品标题、播放量和缩略图。</li><li>出现“出错了”会点击页面内刷新并等待内容；登录、私密主页或验证码会标为待核实/暂停。</li><li>扩展只读，不发送私信、不修改 TikTok 账号；AI Key 只在当前浏览器标签页使用。</li></ul>\`,\`<button class="primary" data-action="ai-connect-browser">检测连接</button>\`);}\n    async function handle`;
ai=ai.replace(oldHelp[0],newHelp);
ai=ai.replaceAll('“云端自动采集”','“浏览器扩展采集”').replaceAll('无需扩展。','需要加载浏览器扩展。');

let app=read('app.js').replace("$('save-state').textContent='已保存到电脑'","$('save-state').textContent='已保存到当前浏览器'");
app=app.replaceAll('电脑数据库','当前浏览器').replaceAll('保存到电脑','保存到浏览器');
const legacyCatch="}catch(e){console.error(e);$('save-state').textContent='未连接数据库';";
const legacyIndex=app.lastIndexOf(legacyCatch);
if(legacyIndex<0)throw Error('Storage fallback marker missing');
const legacyEnd=app.indexOf(';}}',legacyIndex);
if(legacyEnd<0)throw Error('Storage fallback end marker missing');
app=app.slice(0,legacyIndex)+` }catch(e){console.error(e);$('save-state').textContent='浏览器保存不可用';$('main').innerHTML='<div class="card"><h1>浏览器存储暂不可用</h1><p>'+esc(e.message)+'</p><p>请使用正常模式的 Edge 或 Chrome，允许网站保存数据后重新打开。</p><button class="primary" data-action="retry-storage">重新连接</button></div>';}}`+app.slice(legacyEnd+3);

let help=read('help.js');
help=help.replace('免安装网页版：连接飞书读取总表（或上传 Excel）→ 导入名单 → 查重 → AI 判断。','GitHub 浏览器版：上传 Excel → 导入名单 → 查重 → 加载浏览器扩展 → AI 判断。');
help=help.replace('填写自己的 API 地址、模型和 Key → 测试连接；拿不准可在 API 设置中复制询问指令。无需扩展。','填写自己的 API 地址、模型和 Key → 测试连接；加载浏览器扩展后再开始判断。拿不准可在 API 设置中复制询问指令。');
help=help.replace('连接飞书读取总表（或上传 Excel）','上传 Excel');
help=help.replace('个人库“飞书同步” → 连接飞书 → 粘贴多维表格链接 → 检测并对应字段 → 预览 → 确认。支持新建表后导入。','个人库处理完成后导出 Excel；本版本不依赖飞书服务端。');
help=help.replace('读取总表用于查重，同步用于回写。飞书账号需在应用可用范围内，并拥有目标表权限。授权需在同一浏览器完成；失败页的排查码可交给维护者。','导入和导出均在当前浏览器完成；换电脑前先导出业务备份。');

let html=read('shell.html').replace('电脑数据库实时保存 · 每日自动备份','当前浏览器实时保存 · 请定期导出备份');
const sources={
  STYLE:read('style.css'),
  WORKER:read('_xlsxlib.js')+'\n'+worker.map(n=>read(n)).join('\n'),
  CORE:core.map(n=>read(n)).join('\n'),
  STORE:read('browser-ai.js')+'\n'+read('browser-feishu.js')+'\n'+read('browser-store.js'),
  APP:['master-ui.js','import-templates.js'].map(n=>read(n)).join('\n')+'\n'+help+'\n'+read('feishu-ui.js')+'\n'+ai+'\n'+read('merge-ui.js')+'\n'+app,
};
for(const [name,source] of Object.entries(sources))html=edit(html,'/*'+name+'*/',name==='STYLE'?source:safe(source));
const output=path.join(root,'index.html');fs.writeFileSync(output,html);
process.stdout.write(`Built browser workbench ${Buffer.byteLength(html)} bytes\n`);
