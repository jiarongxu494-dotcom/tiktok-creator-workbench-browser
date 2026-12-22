(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));
  else root.CreatorVideoHistory=factory(root.CreatorCore);
})(typeof globalThis!=='undefined'?globalThis:this,function(C){
  'use strict';
  const norm=v=>C.clean(v).replace(/\s/g,'').toLowerCase();
  const owner=v=>/^(?:0|无|未知|未分配|待核实|-|—|——)?$/.test(C.clean(v))?'':C.clean(v);
  function build(matrix,onProgress=()=>{}){
    const header=matrix.slice(0,40).findIndex(r=>r.some(v=>norm(v)==='视频id')&&r.some(v=>norm(v)==='达人id'));
    if(header<0)throw Error('all_videos 中未找到“视频ID、达人ID”表头，原上线表已保留');
    const positions=new Map(matrix[header].map((v,i)=>[norm(v),i]));
    for(const name of ['店铺名称','带货销量','上线日期'])if(!positions.has(norm(name)))throw Error('all_videos 缺少字段：'+name+'，原上线表已保留');
    const get=(r,k)=>r[positions.get(norm(k))],seen=new Set(),groups=new Map(),handles=new Set();
    let rowCount=0,duplicateVideos=0,missingIds=0,missingVideoIds=0;
    for(let i=header+1;i<matrix.length;i++){
      const r=matrix[i];if(!r||!r.some(v=>v!==''&&v!=null))continue;
      if(norm(get(r,'视频ID'))==='视频id')continue;
      rowCount++;const video=C.clean(get(r,'视频ID'));
      if(!video||video==='0'){missingVideoIds++;continue;}
      if(seen.has(video)){duplicateVideos++;continue;}seen.add(video);
      const handle=C.creatorIdentity(get(r,'达人ID'),get(r,'视频链接'));
      if(!handle){missingIds++;continue;}
      const store=owner(get(r,'店铺名称')),product=owner(get(r,'机型'))||owner(get(r,'产品名称'));
      const bd=owner(get(r,'BD负责人')),key=JSON.stringify([handle,store,product,bd]);
      if(!groups.has(key))groups.set(key,{handle,store,product,bd,videoCount:0,sales:0,gmv:0,refunds:0,salesKnown:0,gmvKnown:0,refundsKnown:0,firstDate:'',lastDate:'',missingDates:0});
      const g=groups.get(key);g.videoCount++;handles.add(handle);
      for(const [field,label] of [['sales','带货销量'],['gmv','带货GMV-USD'],['refunds','退款数']]){const n=C.number(get(r,label));if(n!=null){g[field]+=n;g[field+'Known']++;}}
      const day=C.date(get(r,'上线日期'));if(day){if(!g.firstDate||day<g.firstDate)g.firstDate=day;if(!g.lastDate||day>g.lastDate)g.lastDate=day;}else g.missingDates++;
      if(i%10000===0)onProgress(`正在汇总上线表 ${i.toLocaleString()} / ${matrix.length.toLocaleString()} 行`);
    }
    if(!rowCount||!groups.size)throw Error('all_videos 没有可关联的有效达人记录，原上线表已保留');
    return {summary:{rowCount,videoCount:seen.size-missingIds,handles:handles.size,duplicateVideos,missingIds,missingVideoIds},groups:[...groups.values()]};
  }
  function index(groups){const out=new Map();for(const g of groups||[]){if(!out.has(g.handle))out.set(g.handle,[]);out.get(g.handle).push(g);}return out;}
  function totals(groups){const out={videoCount:0,sales:null,gmv:null,refunds:null,lastDate:'',salesComplete:true};for(const g of groups){out.videoCount+=g.videoCount;if(g.lastDate>out.lastDate)out.lastDate=g.lastDate;for(const k of ['sales','gmv','refunds'])if(g[k+'Known'])out[k]=(out[k]??0)+g[k];if(g.salesKnown<g.videoCount)out.salesComplete=false;}return out;}
  function summarize(row,lookup,source){
    if(!source)return null;
    const groups=lookup.get(C.creatorIdentity(row.handle,row.tkLink))||[],same=groups.filter(g=>g.store&&row.store&&C.storeKey(g.store)===C.storeKey(row.store)),sameProduct=same.filter(g=>g.product&&row.product&&C.productKey(g.product)===C.productKey(row.product));
    return {sourceRevision:source.revision,sourceName:source.file,matched:!!groups.length,...totals(groups),sameStore:totals(same),sameProduct:totals(sameProduct),groups};
  }
  function applyMatch(row,match,history,now=C.today()){
    if(!history)return match;
    if(!history.matched)return {...match,videoSourceRevision:history.sourceRevision};
    const blocks=[],holds=[],notes=[];let dormant=false;const next=[];
    for(const g of history.groups){
      if(!g.store){holds.push('上线表缺少店铺，需核实资源归属');continue;}
      if(C.storeKey(g.store)!==C.storeKey(row.store))continue;
      if(C.identity(g.store)!==C.identity(row.store)&&C.storeKey(g.store)==='__duplicate_store_pool__')blocks.push('上线表存在重复店铺已有记录，按重复资源去除');
      if(!g.product||!g.bd){holds.push('上线表机型或负责人不完整，需核实资源归属');continue;}
      if(!g.lastDate||g.lastDate>now||g.missingDates){holds.push('上线表日期缺失或晚于今日，需核实');continue;}
      const expiry=C.addMonths(g.lastDate,3),mine=!!row.myBD&&C.identity(g.bd)===C.identity(row.myBD);
      if(now<expiry&&!mine){blocks.push('上线表近3个月有视频上线，需由原负责人 '+(g.bd||'待核实')+' 跟进');next.push(expiry);}
      else if(now<expiry&&mine)notes.push('上线表为本人名下近期合作，可继续跟进');
      else if(C.productKey(g.product)===C.productKey(row.product))blocks.push('上线表已合作过同店铺相同机型：'+g.product);
      else {dormant=true;notes.push('上线表最近上线已满3个月，其他机型合作可重新评估');}
    }
    const status=match.status==='blocked'||blocks.length?'blocked':match.status==='verify'||holds.length?'verify':match.status==='dormant'||dormant?'dormant':match.status;
    const extra=blocks.length?blocks:holds.length?holds:notes;
    return {...match,status,reason:[match.reason,...new Set(extra)].filter(Boolean).join('；'),cooperate:history.sameStore.videoCount?'是-同店铺':match.cooperate==='否'?'是-其他店铺':match.cooperate,nextDate:[match.nextDate,...next].filter(Boolean).sort().pop()||'',videoSourceRevision:history.sourceRevision};
  }
  return {build,index,summarize,totals,applyMatch};
});
