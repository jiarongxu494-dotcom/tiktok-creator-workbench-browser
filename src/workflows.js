(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));else root.CreatorWorkflows=factory(root.CreatorCore);})(globalThis,function(C){
 'use strict';
 const stages=['待发送','已发送','已回复','已申样','已寄样','已收货','已发布','合作完成'];
 function products(target={}){const seen=new Map();for(const value of [target.product,...(target.backupProducts||[])].map(C.clean).filter(Boolean))if(!seen.has(C.productKey(value)))seen.set(C.productKey(value),value);return [...seen.values()].slice(0,4);}
 function backupSelection(target={},batch={},rows=[],masterProducts=[]){
  const main=new Set(rows.map(r=>C.productKey(r.product)).filter(Boolean)),current=(target.backupProducts||[]).map(C.clean).filter(Boolean),configured=current.length?current:(batch.backupProducts||rows[0]?.backupProducts||[]);
  const selected=rows.length===1?C.clean(rows[0].outreachTarget?.product):'',seen=new Map();
  for(const value of [...configured,selected,...masterProducts].map(C.clean).filter(Boolean)){const key=C.productKey(value);if(!main.has(key)&&!seen.has(key))seen.set(key,value);}
  const defaults=[selected,...configured].map(C.clean).filter(v=>v&&!main.has(C.productKey(v)));
  return {options:[...seen.values()],defaultProduct:defaults[0]||''};
 }
 function validateBackup(rows,value){const product=C.clean(value);if(!product)throw Error('请选择或填写建联产品');if(product.length>120)throw Error('产品型号最多120字');if(rows.some(r=>C.productKey(r.product)===C.productKey(product)))throw Error('备用产品不能与所选达人的主产品相同');return product;}
 function gender(r){const value=C.clean(r.gender);if(value)return value;const ai=C.clean(r.aiReview?.gender);return /^(男|女)$/.test(ai)?ai:'';}
 function language(r){if(C.clean(r.language))return C.clean(r.language);const v=C.clean(r.aiReview?.language);if(/无法|不明|未核实|未知|不足/.test(v))return '';const en=/英语|英文|English/i.test(v),es=/西语|西班牙|Spanish/i.test(v);return en&&!es?'英语':es&&!en?'西语':'';}
 function publicContacts(bio,links=[]){
  const text=String(bio||'').slice(0,4000),items=C.publicEmails(text).map(value=>({type:'邮箱',value}));
  for(const m of text.matchAll(/(?:\+?\d[\d ()\-.]{6,}\d)/g)){const value=m[0].trim(),digits=value.replace(/\D/g,'');if(digits.length>=7&&digits.length<=15&&!/^\d{4}[-.]\d{2}[-.]\d{2}$/.test(value))items.push({type:/whats\s*app/i.test(text)?'电话 / WhatsApp':'电话',value});}
  for(const raw of [...links,...(text.match(/https?:\/\/[^\s<>]+/gi)||[])]){const value=String(typeof raw==='object'?raw.url||raw.href||'':raw).trim();try{const u=new URL(value);if(u.protocol==='https:'||u.protocol==='http:')items.push({type:/instagram\.com$/i.test(u.hostname)?'Instagram':/wa\.me$|whatsapp\.com$/i.test(u.hostname)?'WhatsApp':'主页链接',value});else if(['tel:','mailto:'].includes(u.protocol))items.push({type:u.protocol==='tel:'?'电话':'邮箱',value:decodeURIComponent(value.split(':').slice(1).join(':')).split('?')[0]});}catch{}}
  for(const m of text.matchAll(/(?:instagram|\big\b)\s*[:：@]\s*@?([a-z0-9_.]{2,40})/gi))items.push({type:'Instagram',value:'@'+m[1]});
  return [...new Map(items.filter(i=>i.value).map(i=>[i.value.toLowerCase(),i])).values()].slice(0,15);
 }
 function statusPatch(task,status,day=C.today()){
  if(!C.DAILY.includes(status))throw Error('不支持的建联状态');if(task.status===status)return task;const at=new Date().toISOString(),next={...task,status,updatedAt:at,statusEvents:[...(task.statusEvents||[]),{from:task.status,to:status,date:day,time:at}]};if(status==='已发送'&&task.status==='待发送')next.sentDate=day;if(['已回复','已申样'].includes(status))next.replyDate=task.replyDate||day;return next;
 }
 const normalizeStatus=v=>{const s=C.clean(v);return /合作完成|合作结束|已完成/.test(s)?'合作完成':/已发布|已上线|已发视频/.test(s)?'已发布':/已收货/.test(s)?'已收货':/已寄样|已发货/.test(s)?'已寄样':/已申样|已申请样品|申请样品/.test(s)?'已申样':'';};
 function progressUpdates(people,masters,source){const out=[];
  for(const person of people){const targets=person.targets?.length?person.targets:[{store:person.store,product:person.product}],progress=[];
   for(const target of targets){const hits=masters.filter(r=>C.handle(r.handle)===C.handle(person.handle)&&C.storeKey(r.store)===C.storeKey(target.store)&&C.productKey(r.product)===C.productKey(target.product)).map(r=>({...r,normalized:normalizeStatus(r.status),day:[r.lastContact,r.activityDate,r.inviteDate].filter(Boolean).sort().pop()||''})).filter(r=>r.normalized);hits.sort((a,b)=>b.day.localeCompare(a.day)||stages.indexOf(b.normalized)-stages.indexOf(a.normalized));if(hits[0])progress.push({...target,status:hits[0].normalized,date:hits[0].day});}
   const primary=progress.find(p=>C.storeKey(p.store)===C.storeKey(person.store)&&C.productKey(p.product)===C.productKey(person.product));
   if(!progress.length)continue;const status=primary&&stages.indexOf(primary.status)>=stages.indexOf(person.status)?primary.status:person.status;
   const value={...person,status,masterProgress:{source,checkedAt:new Date().toISOString(),targets:progress}};if(status!==person.status||JSON.stringify(person.masterProgress?.targets)!==JSON.stringify(progress))out.push(value);
  }return out;
 }
 const activeAudit=r=>['合格','暂定','备用产品'].includes(r?.audit||'合格');
 return {products,backupSelection,validateBackup,gender,language,publicContacts,statusPatch,progressUpdates,normalizeStatus,activeAudit};
});
