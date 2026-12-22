(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CreatorTikTokSource=api;})(globalThis,function(){
 'use strict';
 const headers={
  'pulse-avatar-image src':'达人头像链接','text-body-m-medium':'达人ID','flex':'带货等级（平台）','text-body-s-regular':'达人昵称',
  'flex (3)':'类目摘要','text-overflow-single':'主营类目','text-overflow-single (2)':'粉丝画像','text-overflow-single (3)':'粉丝数',
  'inline-block':'达人标签1','inline-block (2)':'达人标签2','video-card__ImgWrapperDiv-dyTEVL src':'视频封面链接',
  'text-body-m-regular':'GMV','text-body-m-regular (2)':'成交件数','text-body-m-regular (3)':'平均视频播放量',
  'text-body-m-regular (4)':'互动率','inline-block (4)':'榜单标签','core-space-item':'补充区间（原始值）','flex-1':'视频状态'
 };
 const clean=v=>String(v??'').replace(/^\uFEFF/,'').trim();
 function detect(row){const keys=new Set(row.map(clean));return ['pulse-avatar-image src','text-body-m-medium','text-body-s-regular','text-body-m-regular','text-body-m-regular (2)','text-body-m-regular (3)','text-body-m-regular (4)'].every(k=>keys.has(k));}
 function normalize(row){return detect(row)?row.map(v=>headers[clean(v)]||v):row;}
 return {headers,detect,normalize};
});
