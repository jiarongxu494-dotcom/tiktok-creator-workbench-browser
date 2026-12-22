(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));else root.CreatorAuditRouting=factory(root.CreatorCore);})(globalThis,function(C){
'use strict';
const ACTIVE=['合格','暂定','备用产品'],AUDITS=['待审核',...ACTIVE,'下次合作','不合格'];
const active=r=>ACTIVE.includes(r?.audit||'合格');
function planAudit(storage,{id,audit,day=C.today(),repair=false}={}){
 if(!AUDITS.includes(audit))throw Error('不支持的审核标签');
 const task=storage.get('outreach',id);if(!task||task.deletedAt)throw Error('建联记录不存在');
 const linked=(task.sourceIds||[]).map(k=>storage.get('candidates',k)).filter(r=>r&&!r.deletedAt),person=storage.get('personal',C.handle(task.handle));
 // Startup repair must never undo a later manual decision in another directory.
 if(repair&&[...linked,person].some(r=>r&&!r.deletedAt&&r.audit&&r.audit!==audit&&(r.updatedAt||'')>(task.updatedAt||'')))return {ops:[],skipped:'newer-audit'};
 const now=new Date().toISOString(),destination=audit==='不合格'?'审核不合格达人 → 人工审核不合格':audit==='下次合作'?'审核不合格达人 → 下次合作':audit==='待审核'?'每日达人筛选 → 待审核':'今日建联名单';
 const patch={audit,reviewInactive:!ACTIVE.includes(audit),auditRouted:true,updatedAt:repair?task.updatedAt||now:now};
 if(audit==='下次合作'){patch.nextCoopDate=C.nextCoopDate(task,day);patch.auditDate=task.auditDate||day;patch.auditNote=task.audit==='下次合作'&&task.auditNote?task.auditNote:'近期单向邀约未回复，满15天后重新评估';}
 else{patch.nextCoopDate='';patch.auditDate='';patch.auditNote=['暂定','备用产品','合格'].includes(audit)?task.auditNote||'':'';}
 if(audit==='不合格'){patch.rejectReason=task.rejectReason||'在建联名单调整为不合格';patch.rejectScope=task.rejectScope||'all';patch.rejectedDate=task.rejectedDate||day;}
 else{patch.rejectReason='';patch.rejectScope='';patch.rejectedDate='';}
 const sources=linked,ops=[];
 if(!sources.length&&!ACTIVE.includes(audit)){
  const original=task.batchId&&storage.get('batches',task.batchId),batchId=original&&!original.deletedAt?task.batchId:'outreach-review-'+day;
  const batch=storage.get('batches',batchId),count=storage.list('candidates','batchId',batchId).length;
  ops.push({store:'batches',value:{...(batch||{id:batchId,file:'建联名单转回审核',date:day,time:now,platform:'手动录入',store:task.store||'',product:task.product||'',sourceTemplate:'shop'}),count:count+1}});
  let recoveredId='outreach-review:'+task.id;if(storage.get('candidates',recoveredId)?.deletedAt)recoveredId+=':'+Date.now();
  sources.push({...task,id:recoveredId,batchId,source:task.source||'手动录入',sourceRow:count+1,importDate:task.addedDate||day,importTime:now,raw:undefined,sourceIds:undefined,taskIds:undefined,restoredFromOutreach:task.id,match:task.match||{status:'pending',reason:'从建联名单转回，请重新查重'}});
 }
 const updatedTask={...task,...patch,sourceIds:[...new Set([...(task.sourceIds||[]),...sources.map(r=>r.id)])]};ops.push({store:'outreach',value:updatedTask});
 for(const row of sources){const updated={...row,...patch};if(audit==='待审核'){updated.match={...row.match,status:'pending',reason:'已回到待审核，请重新查重'};}updated.bucket=C.bucket(updated);ops.push({store:'candidates',value:updated});}
 if(person&&!person.deletedAt)ops.push({store:'personal',value:{...person,...patch}});
 if(repair&&task.auditRouted&&task.reviewInactive===patch.reviewInactive&&sources.length&&sources.every(r=>r.audit===audit&&r.bucket===C.bucket(r)&&(audit!=='不合格'||r.rejectScope&&r.rejectReason)))return {ops:[],destination};
 return {ops,destination,handle:task.handle,audit};
}
function repairAudits(storage){
 const tasks=storage.list('outreach').filter(t=>!active(t)&&!(t.audit==='待审核'&&t.reviewReturn?.returnedAt)).sort((a,b)=>(a.updatedAt||'').localeCompare(b.updatedAt||'')),pending=new Map();let repaired=0,skipped=0;
 const view={get:(s,id)=>pending.get(s+'|'+id)?.value||storage.get(s,id),list:(s,index,value)=>{const rows=new Map(storage.list(s).map(r=>[r.id,r]));for(const op of pending.values())if(op.store===s)rows.set(op.value.id,op.value);return [...rows.values()].filter(r=>!r.deletedAt&&(!index||r[index]===value));}};
 for(const task of tasks){const plan=planAudit(view,{id:task.id,audit:task.audit,repair:true});if(plan.skipped)skipped++;if(plan.ops.length){for(const op of plan.ops)pending.set(op.store+'|'+op.value.id,op);repaired++;}}
 if(pending.size){storage.createBackup();storage.atomic([...pending.values()]);}return {repaired,skipped};
}
return {ACTIVE,AUDITS,active,planAudit,repairAudits};
});
