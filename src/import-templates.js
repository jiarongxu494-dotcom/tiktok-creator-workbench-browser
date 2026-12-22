(function(root){
 'use strict';
 const identity=['达人昵称','达人ID','达人主页链接'],common=['带货销售额','带货销量','直播GPM','粉丝数','达人分类','国家','性别','语言','邮箱'];
 const examples={'达人昵称':'示例达人（请替换）','达人ID':'demo.creator','达人主页链接':'https://www.tiktok.com/@demo.creator','带货销售额':12000,'带货销量':240,'直播GPM':'$10-$20','粉丝数':15000,'达人分类':'汽车、工具','国家':'美国','性别':'男','语言':'英语','邮箱':'demo@example.com','视频平均点赞数':250,'视频互动率':'3.2%','近28天销量':240,'近28天视频带货销量':200,'近28天直播带货销量':40,'近28天带货视频平均播放量':8000,'近28天带货视频互动率':'3.5%','赞粉比':'1.7%'};
 const variants=platform=>platform==='FastMoss'?[{id:'shop',name:'店铺带货达人',fields:[...identity,...common]},{id:'creator-search',name:'达人搜索',fields:[...identity,'达人分类','粉丝数','视频平均点赞数','视频互动率','近28天销量','近28天视频带货销量','近28天直播带货销量','近28天带货视频平均播放量','近28天带货视频互动率','赞粉比','国家','性别','语言','邮箱']}]:[{id:'shop',name:platform+' · 通用适配模板',fields:[...identity,...common]}];
 const template=(platform,id='shop')=>{const spec=variants(platform).find(v=>v.id===id)||variants(platform)[0];return {...spec,platform,rows:[Object.fromEntries(spec.fields.map(f=>[f,examples[f]??'']))]};};
 const api={variants,template};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CreatorImportTemplates=api;
})(globalThis);
