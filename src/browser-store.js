(function(root){
  'use strict';
  const STORES=['meta','batches','candidates','outreach','personal'],INDEXES=['batchId','bucket','audit','addedDate','fingerprint'];
  const NAME='tiktok_creator_web_v1',C=root.CreatorCore;
  const id=()=>crypto.randomUUID(),clone=v=>structuredClone(v),day=()=>C.today();
  const warning='数据仅存当前浏览器；换电脑或清理网站数据前，请导出业务备份。';
  let connection,opening,ai,feishu;
  const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  function storeName(name){if(!STORES.includes(name))throw Error('无效的数据类型');return name;}
  async function open(){
    if(!opening)opening=new Promise((resolve,reject)=>{
      if(!root.indexedDB)return reject(Error('当前浏览器无法保存数据，请使用正常模式的 Edge 或 Chrome。'));
      const request=indexedDB.open(NAME,1);
      request.onupgradeneeded=()=>{
        const db=request.result;
        for(const name of STORES){const store=db.createObjectStore(name,{keyPath:'id'});for(const key of INDEXES)store.createIndex(key,key,{unique:false});}
        db.createObjectStore('snapshots',{keyPath:'name'});db.createObjectStore('requests',{keyPath:'id'});
      };
      request.onblocked=()=>reject(Error('请关闭其他旧版工作台标签页后重试。'));
      request.onerror=()=>reject(Error('浏览器存储不可用，请退出无痕模式，或允许此网站保存数据。'));
      request.onsuccess=()=>{connection=request.result;connection.onversionchange=()=>connection.close();resolve(connection);};
    }).catch(error=>{opening=null;throw error;});
    return opening;
  }
  async function transaction(names,mode,work){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(names,mode);let value,failure;
      tx.oncomplete=()=>resolve(value);
      tx.onerror=tx.onabort=()=>reject(failure||Error(tx.error?.name==='QuotaExceededError'?'浏览器空间不足，尚未保存；请先导出备份，再清理不需要的批次。':'浏览器保存未完成，请保留页面并重试。'));
      Promise.resolve().then(()=>work(tx)).then(result=>{value=result;}).catch(error=>{failure=error;try{tx.abort();}catch{reject(error);}});
    });
  }
  async function get(store,key){return transaction([storeName(store)],'readonly',tx=>req(tx.objectStore(store).get(key)).then(v=>v||null));}
  async function list(store,index,value){
    storeName(store);if(index&&!INDEXES.includes(index))throw Error('无效的筛选字段');
    return transaction([store],'readonly',async tx=>{const object=tx.objectStore(store),rows=await req(index?object.index(index).getAll(value):object.getAll());return rows.filter(r=>!r.deletedAt);});
  }
  async function backup(){return transaction(STORES,'readonly',async tx=>{
    const data={version:7,exportedAt:new Date().toISOString()};
    for(const store of STORES)data[store]=(await req(tx.objectStore(store).getAll())).filter(r=>!r.deletedAt);
    return data;
  });}
  async function createBackup(kind='manual'){
    const data=await backup(),now=new Date().toISOString(),name='browser_'+day()+'_'+kind+'_'+id()+'.json';
    const item={name,kind,createdAt:now,size:new Blob([JSON.stringify(data)]).size,data};
    await transaction(['snapshots'],'readwrite',async tx=>{const store=tx.objectStore('snapshots'),all=await req(store.getAll());store.put(item);const sorted=[...all,item].sort((a,b)=>b.createdAt.localeCompare(a.createdAt));for(const old of sorted.slice(8))store.delete(old.name);});
    return {name,path:'当前浏览器 / 自动备份',createdAt:now,warning};
  }
  async function ensureBackup(reason=''){
    const current=await transaction(['snapshots'],'readonly',tx=>req(tx.objectStore('snapshots').getAll()));
    if(!current.some(b=>b.kind==='daily'&&b.createdAt.slice(0,10)===new Date().toISOString().slice(0,10)))await createBackup('daily');
    if(reason)await createBackup(reason);
  }
  function validOps(ops){
    if(!Array.isArray(ops)||ops.length>200000)throw Error('保存请求格式不正确或记录过多');
    for(const op of ops){storeName(op.store);const key=op.type==='delete'?op.key:op.value?.id;if(typeof key!=='string'||!key||key.length>1000)throw Error('记录缺少有效编号');if(op.type&&!['put','delete'].includes(op.type))throw Error('无效的保存操作');}
  }
  async function atomic(ops,options={}){
    validOps(ops);if(!ops.length)return {written:0};
    const reason=options.reason==='import'?'before-import':ops.some(o=>o.type==='delete'||o.value?.deletedAt)?'before-delete':'';
    await ensureBackup(reason);
    const names=[...new Set([...ops.map(op=>op.store),'requests'])];
    return transaction(names,'readwrite',async tx=>{
      if(options.requestId){const prior=await req(tx.objectStore('requests').get(options.requestId));if(prior)return prior.result;}
      let written=0;
      for(const op of ops){
        const object=tx.objectStore(op.store),key=op.type==='delete'?op.key:op.value.id,existing=await req(object.get(key));
        if(options.missingOnly&&existing)continue;
        let value=op.type==='delete'?existing&&{...existing,deletedAt:new Date().toISOString()}:clone(op.value);
        if(!value)continue;
        if(value.deletedAt&&existing&&!existing.deletedAt)value._deletedOriginal=existing;
        if(op.store==='candidates'&&existing?.aiReview&&options.reason!=='import'&&!options.allowAIOverwrite&&(!value.aiReview||String(existing.aiReview.updatedAt||'')>String(value.aiReview.updatedAt||'')))value.aiReview=existing.aiReview;
        if(op.store==='batches'&&value.fingerprint&&!value.deletedAt){const matches=await req(object.index('fingerprint').getAll(value.fingerprint));if(matches.some(v=>!v.deletedAt&&v.id!==key))throw Error('相同名单和建联目标已导入，请选择已有批次。');}
        await req(object.put(value));written++;
      }
      const result={written};if(options.requestId)tx.objectStore('requests').put({id:options.requestId,result});return result;
    });
  }
  async function status(){const counts={};for(const store of STORES)counts[store]=(await list(store)).length;return {mode:'browser',databasePath:'当前浏览器 · 独立网页数据',backupDirectory:'当前浏览器 · 最近8份自动备份',secondaryDirectory:'导出业务备份可保存到电脑',counts,warning};}
  async function backups(){const items=await transaction(['snapshots'],'readonly',tx=>req(tx.objectStore('snapshots').getAll()));return {items:items.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(({data,...item})=>item),status:await status()};}
  async function restoreBackup(name){
    const saved=await transaction(['snapshots'],'readonly',tx=>req(tx.objectStore('snapshots').get(name)));if(!saved)throw Error('未找到所选备份');
    await createBackup('before-import');
    return transaction([...STORES,'requests'],'readwrite',async tx=>{let restored=0;for(const store of STORES){await req(tx.objectStore(store).clear());for(const value of saved.data[store]||[]){tx.objectStore(store).put(value);restored++;}}tx.objectStore('requests').clear();return {restored};});
  }
  async function recycle(){
    return transaction(STORES,'readonly',async tx=>{
      const removedBatches=(await req(tx.objectStore('batches').getAll())).filter(r=>r.deletedAt),removed=new Set(removedBatches.map(b=>b.id)),candidates=await req(tx.objectStore('candidates').getAll()),result=[];
      for(const store of STORES.filter(s=>s!=='meta'))for(const row of store==='candidates'?candidates:await req(tx.objectStore(store).getAll()))if(row.deletedAt&&!(store==='candidates'&&removed.has(row.batchId)))result.push({store,id:row.id,handle:row.handle||'',file:row.file||'',deletedAt:row.deletedAt,batchId:row.batchId,count:store==='batches'?candidates.filter(r=>r.batchId===row.id&&r.deletedAt===row.deletedAt).length:1});
      return result.sort((a,b)=>b.deletedAt.localeCompare(a.deletedAt)).slice(0,500);
    });
  }
  async function restoreItems(items){
    if(!Array.isArray(items)||items.length>1000)throw Error('请选择要恢复的记录');
    const ops=[];
    for(const {store,id:key}of items){const old=await get(store,key);if(!old?.deletedAt)continue;const value={...(old._deletedOriginal||old)};delete value.deletedAt;delete value._deletedOriginal;ops.push({store,value});
      if(store==='batches'){const rows=await transaction(['candidates'],'readonly',tx=>req(tx.objectStore('candidates').index('batchId').getAll(key)));for(const row of rows.filter(r=>r.deletedAt===old.deletedAt)){const restored={...(row._deletedOriginal||row)};delete restored.deletedAt;delete restored._deletedOriginal;ops.push({store:'candidates',value:restored});}}
    }
    return atomic(ops);
  }
  async function audit(data){
    await ensureBackup();
    return transaction(['candidates','outreach','personal','batches'],'readwrite',async tx=>{
      const records={};for(const store of ['candidates','outreach','personal','batches'])records[store]=new Map((await req(tx.objectStore(store).getAll())).map(row=>[row.id,row]));
      const view={get:(s,key)=>records[s].get(key),list:(s,index,value)=>[...records[s].values()].filter(row=>!row.deletedAt&&(!index||row[index]===value))};
      const plan=root.CreatorAuditRouting.planAudit(view,data);for(const op of plan.ops)tx.objectStore(op.store).put(op.value);return {destination:plan.destination,handle:plan.handle,audit:plan.audit};
    });
  }
  const firstDate=r=>C.date(r.nextCoopDate)||C.date(r.auditDate);
  const due=r=>r&&!r.deletedAt&&r.audit==='下次合作'&&firstDate(r)&&C.addDays(firstDate(r),15)<=day();
  async function releaseDue(){
    return transaction(['candidates','outreach','personal'],'readwrite',async tx=>{
      const rows=(await req(tx.objectStore('candidates').index('audit').getAll('下次合作'))).filter(due);if(!rows.length)return;
      const ids=new Set(rows.map(r=>r.id)),handles=new Set(rows.map(r=>C.handle(r.handle))),now=new Date().toISOString();
      const patch=r=>({...r,audit:'待审核',auditNote:'',nextCoopDate:'',auditDate:'',reviewInactive:true,auditRouted:true,reviewReturn:{startedAt:firstDate(r),dueAt:C.addDays(firstDate(r),15),returnedAt:now,previousNote:r.auditNote||''},reviewReturnHistory:[...(r.reviewReturnHistory||[]),{startedAt:firstDate(r),dueAt:C.addDays(firstDate(r),15),returnedAt:now,note:r.auditNote||''}],updatedAt:now});
      for(const row of rows)tx.objectStore('candidates').put({...patch(row),bucket:'pending',match:{...row.match,status:'pending',reason:'下次合作已满15天，已自动返回；请载入最新总表重新查重'}});
      for(const row of await req(tx.objectStore('outreach').index('audit').getAll('下次合作')))if(due(row)&&(row.sourceIds||[]).some(key=>ids.has(key)))tx.objectStore('outreach').put(patch(row));
      for(const row of await req(tx.objectStore('personal').index('audit').getAll('下次合作')))if(due(row)&&handles.has(C.handle(row.handle)))tx.objectStore('personal').put(patch(row));
    });
  }
  async function review(action){await releaseDue();const rows=(await list('candidates','audit','待审核')).filter(r=>r.reviewReturn?.returnedAt);return action==='rows'?rows:{count:rows.length,revision:JSON.stringify(rows.map(r=>[r.id,r.updatedAt,r.match?.status]).sort())};}
  const D={mode:'browser',BASE:root.location?.origin||'',STORES,open,get,list,atomic,put:(store,value)=>atomic([{store,value}]),backup,status,backups,createBackup,restoreBackup,recycle,restoreItems,review,outreach:(action,data)=>action==='audit'?audit(data):Promise.reject(Error('不支持的操作')),master:(action,data={})=>{feishu||=root.CreatorWebFeishu(D);return feishu.master(action,data);},feishu:(action,data={})=>{feishu||=root.CreatorWebFeishu(D);return feishu.feishu(action,data);},ai:(action,data={})=>{ai||=root.CreatorWebAI(D);return ai.call(action,data);}};
  root.CreatorStore=D;
})(globalThis);
