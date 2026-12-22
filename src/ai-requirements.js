(function(root){
  'use strict';
  const C=root.CreatorCore||(typeof require==='function'?require('./core.js'):null);
  const key=value=>C.productKey(String(value||'').trim());
  function entries(values){
    if(!Array.isArray(values)||values.length>100)throw Error('产品要求库最多保存100个型号');
    const seen=new Set();
    return values.map(value=>{
      const product=String(value?.product||'').trim(),context=String(value?.context||'').trim();
      if(!product||!context||product.length>240||context.length>4000)throw Error('请填写每个型号和要求（型号240字、要求4000字以内）');
      const id=key(product);if(seen.has(id))throw Error('同一型号只能保存一份要求：'+product);
      seen.add(id);return {product,context};
    });
  }
  const find=(values,product)=>(values||[]).find(value=>key(value.product)===key(product))||null;
  function premises(value={}){
    const globalContext=String(value.globalContext||'').trim(),contentPreference=String(value.contentPreference||'').trim();
    const raw=value.minAvgViews,minAvgViews=raw===''||raw==null?null:Number(raw);
    if(minAvgViews!==null&&(!Number.isFinite(minAvgViews)||minAvgViews<0||minAvgViews>1e12))throw Error('平均播放量最低要求须填写0至1万亿之间的数字');
    const combined=[globalContext,contentPreference?'内容偏好：'+contentPreference:'',minAvgViews!==null?'平均播放量最低要求：'+minAvgViews+'。优先使用本次公开作品样本均播；公开播放量不足时只能将导入均播作为参考，并标待核实；不得用粉丝数代替均播或将缺失当作0。':''].filter(Boolean).join('\n');
    if(combined.length>4000)throw Error('通用前提、内容偏好和均播要求合计请控制在4000字以内');
    return {globalContext,contentPreference,minAvgViews,combined};
  }
  function viewEvidence(posts,importedAverage){
    const seen=new Set(),list=(Array.isArray(posts)?posts:[]).filter(p=>{if(p.kind==='photo'||p.pinned===true||seen.has(p.id))return false;seen.add(p.id);return true;}).slice(0,30),measured=list.filter(p=>typeof p.views==='number'&&Number.isFinite(p.views)&&p.views>=0);
    const imported=typeof importedAverage==='number'&&Number.isFinite(importedAverage)&&importedAverage>=0?importedAverage:null;
    return {targetCount:30,minimumCount:20,publicSampleCount:list.length,publicMeasuredCount:measured.length,publicSampleMean:list.length&&measured.length===list.length?Math.round(measured.reduce((sum,p)=>sum+p.views,0)/list.length):null,sufficient:list.length>=20&&measured.length===list.length,importedAverage:imported,limitation:'取公开列表前30条视频，排除可识别的置顶；不足20条须注明样本不足。置顶状态未知时可能仍包含置顶；导入均播属于来源表口径，不可冒充主页实测。缺少均播依据时标待核实。'};
  }
  const api={key,entries,find,premises,viewEvidence};root.CreatorAIRequirements=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
