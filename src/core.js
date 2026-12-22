(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CreatorCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const DAILY = ['待发送','已发送','已回复','已申样'];
  const GENDERS = ['男','女','未知'];
  const GMV_LEVELS = [
    {value:'L0',min:0,label:'L0 · <1K'},
    {value:'L1',min:1000,label:'L1 · 1K–5K'},
    {value:'L2',min:5000,label:'L2 · 5K–25K'},
    {value:'L3',min:25000,label:'L3 · 25K–60K'},
    {value:'L4',min:60000,label:'L4 · 60K–150K'},
    {value:'L5',min:150000,label:'L5 · 150K–400K'},
    {value:'L6',min:400000,label:'L6 · ≥400K'}
  ];
  const FOLLOW = ['已申样','已寄样','已收货','已发布','合作完成'];
  const clean = v => String(v == null ? '' : v).trim();
  const hasMeaningfulNote = v => { const s=clean(v); return !!s && !/^(?:[-—–/]|暂无|无|没有|none|null)$/i.test(s); };
  function handle(v) {
    let s = clean(v).replace(/^https?:\/\/(?:www\.)?tiktok\.com\/@/i, '').split(/[?/#]/)[0];
    return s.replace(/^@+/, '').trim().toLowerCase();
  }
  const identity = v => clean(v).toLowerCase().replace(/[\s_\-–—/]+/g, '');
  // These four historical shop names represent the same duplicate resource pool.
  // Keep the original store name in the record, but use one key for matching.
  const DUPLICATE_STORES = ['Auto-Zone-US','AutoLink-US','TK-AutoDiag','Topdonshop-US'];
  function storeKey(v) {
    const key=identity(v);
    return DUPLICATE_STORES.some(s=>identity(s)===key)?'__duplicate_store_pool__':key;
  }
  const productKey = v => identity(v).replace(/^artidiag/,'ad');
  function today() { return new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); }
  function date(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date && Number.isFinite(v.getTime())) return v.toISOString().slice(0,10);
    if (typeof v === 'number' || /^\d{5}(?:\.\d+)?$/.test(clean(v))) {
      const n = Number(v); if(n > 20000 && n < 100000) return new Date(Date.UTC(1899,11,30) + Math.floor(n)*86400000).toISOString().slice(0,10);
    }
    const m = clean(v).match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
    if(!m) return '';
    const out = `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
    const d = new Date(out+'T00:00:00Z'); return Number.isFinite(+d) && d.toISOString().slice(0,10)===out ? out : '';
  }
  const addDays = (v,n) => date(v) ? new Date(Date.parse(date(v)+'T00:00:00Z')+n*86400000).toISOString().slice(0,10) : '';
  // The first day in the next-cooperation pool is retained when a record is
  // tagged again, so the 15-day cooldown cannot be restarted accidentally.
  const nextCoopDate = (r,day=today()) => date(r?.nextCoopDate)||date(r?.auditDate)||date(day);
  function addMonths(v,n) {
    if(!date(v)) return '';
    const [y,m,d] = date(v).split('-').map(Number), end = new Date(Date.UTC(y,m-1+n+1,0)).getUTCDate();
    return new Date(Date.UTC(y,m-1+n,Math.min(d,end))).toISOString().slice(0,10);
  }
  const gap = (a,b) => date(a)&&date(b) ? Math.round((Date.parse(date(b))-Date.parse(date(a)))/86400000) : null;
  function number(v) {
    if(v==null || clean(v)==='' || /^[-—–/]$/.test(clean(v))) return null;
    const s = clean(v).replace(/[$€£¥,，\s]/g,'');
    const m = s.match(/^(-?\d+(?:\.\d+)?)\s*([kmb千万亿]?)$/i);
    if(!m) return null;
    return Number(m[1])*({'k':1000,'m':1e6,'b':1e9,'千':1000,'万':10000,'亿':1e8}[m[2].toLowerCase()]||1);
  }
  function gmvLevel(value){
    const gmv=number(value);if(gmv==null||!Number.isFinite(gmv)||gmv<0)return '';
    return [...GMV_LEVELS].reverse().find(level=>gmv>=level.min)?.value||'';
  }
  function unitPrice(row){
    const gmv=number(row.gmv),sales=number(row.sales);
    if(gmv==null||sales==null||!Number.isFinite(gmv)||!Number.isFinite(sales)||gmv<0||sales<=0)return null;
    const price=gmv/sales;return Number.isFinite(price)?price:null;
  }
  function publicEmails(value){
    const text=(Array.isArray(value)?value.join(' '):clean(value)).slice(0,10000);
    return [...new Set((text.match(/[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}/gi)||[]).filter(s=>s.length<=254).map(s=>s.toLowerCase()))].slice(0,10);
  }
  function rangeMetric(v) {
    const text=clean(v); if(!text)return {text:'',min:null,max:null,avg:null};
    const values=[...text.replace(/,/g,'').matchAll(/-?\d+(?:\.\d+)?\s*[kmb千万亿]?/gi)].map(m=>number(m[0]));
    const nums=values.filter(x=>x!=null); if(!nums.length)return {text,min:null,max:null,avg:null};
    const min=Math.min(...nums),max=Math.max(...nums);return {text,min,max,avg:(min+max)/2};
  }
  const split = v => Array.isArray(v) ? v.filter(Boolean).map(clean) : clean(v).split(/[,，、;；|]/).map(clean).filter(Boolean);
  const rowHeaders=new WeakMap(), headerNames=new Map();
  function headerNorm(v){if(!headerNames.has(v))headerNames.set(v,clean(v).toLowerCase().replace(/[\s_（）()]/g,''));return headerNames.get(v);}
  function pick(row,names) {
    if(!row||typeof row!=='object')return '';
    let headers=rowHeaders.get(row);if(!headers){headers=new Map(Object.keys(row).map(k=>[headerNorm(k),k]));rowHeaders.set(row,headers);}
    for(const name of names) { const k=headers.get(headerNorm(name)); if(k!==undefined && row[k]!==null && clean(row[k])!=='') return row[k]; }
    return '';
  }
  const HANDLE = ['达人handle','达人Handle','handle','红人ID','达人账号','达人用户名','账号','用户名','TikTok Handle','creator handle','TikTok账号','达人ID','达人','Creator id','Creator username','Username'];
  const TIKTOK_LINK = ['达人TK链接','TikTok链接','达人链接','达人TikTok主页链接','TikTok主页','tk链接','达人主页链接','主页链接','Tiktok达人详情','TikTok URL','tiktok link','TikTok creator homepage'];
  const validUsername=v=>/^[a-z0-9._]+$/i.test(clean(v))&&!/^\d+$/.test(clean(v));
  function creatorIdentity(raw,link){
    const fromLink=clean(link).match(/^https?:\/\/(?:www\.)?tiktok\.com\/@([a-z0-9._]+)(?:[/?#]|$)/i);
    const value=handle(raw);
    return fromLink&&validUsername(fromLink[1])?fromLink[1].toLowerCase():validUsername(value)?value:'';
  }
  function ratio(value){const text=clean(value);if(!text)return null;if(text.endsWith('%')){const n=number(text.slice(0,-1));return n==null?null:n/100;}return number(value);}
  function sourceTemplate(raw){const headers=new Set(Object.keys(raw||{}).map(headerNorm));if(['成交件数','平均视频播放量','粉丝画像'].every(k=>headers.has(headerNorm(k))))return 'tiktok-creator';return ['近28天视频带货销量','近28天带货视频平均播放量','近28天带货视频互动率'].some(k=>headers.has(headerNorm(k)))?'creator-search':'shop';}
  const SEARCH_METRICS=[['达人分类','creatorCategory'],['视频平均点赞数','avgLikes'],['视频互动率','engagementRate','percent'],['近28天视频带货销量','videoSales28'],['近28天带货视频平均播放量','commerceViews28'],['近28天带货视频互动率','commerceEngagement28','percent'],['赞粉比','likeFollowerRatio','percent']];
  const SHOP_METRICS=[['带货销售额 / GMV','gmv'],['销量','sales'],['客单价','unitPrice','price'],['直播GPM','liveGpm','range'],['粉丝数','followers'],['达人分类','creatorCategory'],['国家','country']];
  const TIKTOK_METRICS=[['GMV','gmv'],['成交件数','sales'],['客单价','unitPrice','price'],['平均视频播放量','views'],['互动率','engagementRate','percent'],['粉丝数','followers'],['主营类目','creatorCategory'],['粉丝画像','audienceProfile']];
  const screenMetrics=template=>(template==='tiktok-creator'?TIKTOK_METRICS:template==='creator-search'?SEARCH_METRICS:SHOP_METRICS);
  function baseMap(r) {
    const rawHandle=pick(r,HANDLE), link=clean(pick(r,TIKTOK_LINK));
    const h=creatorIdentity(rawHandle,link);
    const live=rangeMetric(pick(r,['直播GPM','直播 gpm','直播间GPM','直播GPM区间','Live GPM','live gpm','GPM']));
    const tk=h?'https://www.tiktok.com/@'+h:'';
    return {
      handle:h,creatorId:clean(rawHandle),sourceTemplate:sourceTemplate(r),sourceSchemaVersion:2,identityIssue:h?'':'缺少有效达人用户名或 TikTok 主页，请核实',name:clean(pick(r,['达人昵称','昵称','达人名称','name','creator name','Handle']))||h,
      tkLink:tk,
      level:clean(pick(r,['带货等级（平台）','带货等级','达人等级','红人等级','带货层级','level','creator level','tier'])),
      creatorCategory:clean(pick(r,['达人分类','主营类目','达人类型','红人类型','创作者分类','类型','Creator Category','creator category','creator type'])),
      audienceProfile:clean(pick(r,['粉丝画像'])),avatarUrl:clean(pick(r,['达人头像链接'])),sourceCoverUrl:clean(pick(r,['视频封面链接'])),
      category:clean(pick(r,['类目标签','category'])),tags:split(pick(r,['标签','赛道标签','达人标签','主营类目','tags'])),
      gmv:number(pick(r,['GMV','带货销售额','[天]带货销售额','[-day] GMV','总GMV','销售额','成交金额','近30天销售额','近30天GMV','30天GMV','Revenue'])),
      avgGmv:number(pick(r,['平均GMV','平均 gmv','avg gmv','avg_gmv','视频平均GMV','场均GMV'])),
      sales:number(pick(r,['成交件数','带货销量','[天]带货销量','[-day] Units sold','近28天销量','销量','销售量','订单数','销量(件)','带货销售量','Sales Volume','sales volume','Units Sold','units sold','Sales'])),
      totalSales28:number(pick(r,['近28天销量'])),videoSales28:number(pick(r,['近28天视频带货销量'])),liveSales28:number(pick(r,['近28天直播带货销量'])),
      avgLikes:number(pick(r,['视频平均点赞数'])),engagementRate:ratio(pick(r,['视频互动率','互动率'])),commerceViews28:number(pick(r,['近28天带货视频平均播放量'])),commerceEngagement28:ratio(pick(r,['近28天带货视频互动率'])),likeFollowerRatio:ratio(pick(r,['赞粉比'])),
      liveGpm:live.avg,liveGpmMin:live.min,liveGpmMax:live.max,liveGpmLabel:live.text,
      followers:number(pick(r,['粉丝数','粉丝总量','粉丝','followers','Followers count'])),
      views:number(pick(r,['平均视频播放量','平均播放量','视频平均播放量','播放量','views'])),
      videos:number(pick(r,['近30天视频数','视频数','videos'])),
      country:clean(pick(r,['国家','所在国家','国家/地区','地区','Country','country','country/region'])),
      gender:clean(pick(r,['性别','达人性别','gender','Gender','sex','Sex'])),
      language:clean(pick(r,['语言','达人语言','language','Language','lang'])),
      outreachMethod:clean(pick(r,['建联方式','联系方法','outreach method','outreachMethod','contact method'])),
      contact:clean(pick(r,['联系方式','邮箱','email','WhatsApp','Instagram','contact'])),
      note:clean(pick(r,['备注','note','说明','备注/联系方式'])),
      expand:clean(pick(r,['是否拓展','是否扩展','拓展','扩展','expand','expanded'])),
      overdueFulfillment:clean(pick(r,['是否超时未履约','超时未履约','履约超时','是否履约超时','overdue fulfillment','overdue_fulfillment']))
    };
  }
  function mapMaster(r) {
    const b=baseMap(r);
    return {...b,store:clean(pick(r,['店铺名称','店铺','store','shop'])), product:clean(pick(r,['产品名称','产品','产品型号','型号','product'])),
      bd:clean(pick(r,['BD','负责人','建联人','登记人'])), status:clean(pick(r,['合作状态','建联状态','跟进状态','状态','status'])),
      reply:clean(pick(r,['是否回复','回复状态','回复','reply'])),
      inviteDate:date(pick(r,['邀约时间','邀约日期','建联日期','填写日期','合作日期','合作时间'])),
      lastContact:date(pick(r,['最近建联时间','最近沟通时间','最后沟通时间','建联时间','last contact'])),
      activityDate:['最近有效回复时间','最近合作时间','最早上线日期','上线日期','样品申请日期','申样日期','收货日期','发货时间','合作日期','合作时间'].map(k=>date(pick(r,[k]))).filter(Boolean).sort().pop()||''};
  }
  function mapCandidate(raw,meta,i) {
    return {...baseMap(raw),id:`${meta.id}:${i}`,sourceRow:i+1,batchId:meta.id,source:meta.platform,importDate:meta.date,
      importTime:meta.time,store:meta.store,product:meta.product,backupProducts:meta.backupProducts||[],myBD:meta.myBD||'',raw,
      audit:'待审核',match:{status:'pending',reason:'尚未查重'},bucket:'pending',note:[clean(pick(raw,['备注','note'])),`导入时间 ${meta.time} · 来源 ${meta.platform}`].filter(Boolean).join('；')};
  }
  function rehydrateCandidate(row){
    if(!row.raw||row.sourceSchemaVersion===2)return row;
    const mapped=baseMap(row.raw),next={...row,sourceSchemaVersion:2,sourceTemplate:mapped.sourceTemplate,creatorId:row.creatorId||mapped.creatorId};
    for(const key of ['sales','followers','totalSales28','videoSales28','liveSales28','avgLikes','engagementRate','commerceViews28','commerceEngagement28','likeFollowerRatio']){
      // Older detail editors did not record individual edited fields. A saved
      // blank in those editors is still a deliberate manual value.
      if(row.manualEditedAt&&['sales','followers'].includes(key))continue;
      if((row.manualFields||[]).includes(key))continue;
      if(next[key]==null&&mapped[key]!=null)next[key]=mapped[key];
    }
    if(!validUsername(row.handle)){next.handle=mapped.handle;next.tkLink=mapped.tkLink;next.identityIssue=mapped.identityIssue;}
    else if(!next.tkLink)next.tkLink='https://www.tiktok.com/@'+handle(row.handle);
    return next;
  }
  function masterIndex(rows) {
    const index=new Map(),seen=new Set(),stores=new Set(),products=new Set(); let count=0;
    for(const row of rows) {
      const r = row.activityDate!==undefined ? row : mapMaster(row), h=handle(r.handle);
      if(!h) continue;
      const key=JSON.stringify([h,r.store,r.product,r.bd,r.status,r.inviteDate,r.lastContact,r.activityDate,r.note,r.expand,r.overdueFulfillment]);
      if(seen.has(key)) continue;seen.add(key);count++;
      if(!index.has(h)) index.set(h,[]);index.get(h).push(r);
      if(r.store) stores.add(r.store);if(r.product) products.add(r.product);
    }
    return {index,count,handles:index.size,stores:[...stores].sort(),products:[...products].sort()};
  }
  function buildContext(outreach,personal,rejections,now=today()) {
    const contacts=new Map(),people=new Map(),rejects=new Map(),nextCoops=new Map();
    for(const r of outreach||[]) { if(r.deletedAt||r.reviewInactive&&r.status==='待发送')continue;const h=handle(r.handle);if(!contacts.has(h))contacts.set(h,[]);contacts.get(h).push(r); }
    for(const r of personal||[]) if(!r.deletedAt)people.set(handle(r.handle),r);
    for(const r of rejections||[]) {if(r.deletedAt)continue;const h=handle(r.handle);if(r.audit==='不合格'){if(!rejects.has(h))rejects.set(h,[]);rejects.get(h).push(r);}else if(r.audit==='下次合作'){if(!nextCoops.has(h))nextCoops.set(h,[]);nextCoops.get(h).push(r);}}
    return {contacts,people,rejects,nextCoops,now};
  }
  function evaluate(r,history,ctx) {
    const now=ctx.now, h=handle(r.handle), blocks=[],holds=[],passNotes=[],until=[];let dormant=false;
    const hit=(history||[]), same=hit.filter(m=>storeKey(m.store)===storeKey(r.store));
    const cooperation=hit.length?(same.length?'是-同店铺':'是-其他店铺'):'否';
    const summary=hit.map(m=>[m.lastContact||m.activityDate||m.inviteDate||'日期未填',m.store,m.product,m.status,m.bd?`BD ${m.bd}`:''].filter(Boolean).join(' · ')).join('；');
    if(!validUsername(h)) blocks.push('缺少或无法识别达人 Handle');
    if(!r.store||!r.product)holds.push('未填写本次店铺或产品型号');
    if(hit.some(m=>/^(否|no|n|false|0)$/i.test(clean(m.expand)))) holds.push('总表标记是否拓展=否，需核实');
    if(hit.some(m=>hasMeaningfulNote(m.note))) holds.push('总表备注有信息，需核实');
    if(hit.some(m=>/^(是|yes|y|true|1)$/i.test(clean(m.overdueFulfillment)))) holds.push('总表标记超时未履约=是，需核实');
    const duplicateAliasHit=same.some(m=>storeKey(m.store)==='__duplicate_store_pool__'&&identity(m.store)!==identity(r.store));
    if(duplicateAliasHit) blocks.push('总表存在重复店铺已有记录，按重复资源去除');
    const rejected=(ctx.rejects.get(h)||[]).find(x=>x.id!==r.id && (x.rejectScope!=='product'||productKey(x.product)===productKey(r.product)));
    if(rejected)blocks.push('历史人工审核不合格：'+(rejected.rejectReason||'未填写原因'));
    const next=(ctx.nextCoops?.get(h)||[]).filter(x=>x.id!==r.id).map(x=>nextCoopDate(x,'')).filter(Boolean).sort()[0];
    if(next){const reopen=addDays(next,15);if(now<reopen){blocks.push('已标记“下次合作”，满15天后可重新评估');until.push(reopen);}else passNotes.push('“下次合作”标记已满15天，可重新评估');}
    const tasks=ctx.contacts.get(h)||[];
    if(tasks.some(t=>t.status==='待发送'))blocks.push('已有待发送任务，请先处理原任务');
    const person=ctx.people.get(h);
    if(person)holds.push('已进入个人库，请在原记录跟进，核实后再发起新合作');
    if(tasks.some(t=>['已回复','已申样'].includes(t.status)))holds.push('已有回应记录，请核实当前跟进与资源归属');
    const sent=tasks.filter(t=>t.status==='已发送'&&date(t.sentDate||t.addedDate)).sort((a,b)=>(b.sentDate||b.addedDate).localeCompare(a.sentDate||a.addedDate))[0];
    if(sent) {
      const next=addDays(sent.sentDate||sent.addedDate,14);
      if(now<next){blocks.push('个人建联未回复，未满14天');until.push(next);}else passNotes.push(`${sent.sentDate||sent.addedDate} 发送过，已满14天`);
    }
    // Ownership applies across products within the target shop, including cross-product sample requests.
    for(const m of same) {
      const status=clean(m.status), reply=clean(m.reply), last=[m.lastContact,m.activityDate,m.inviteDate].filter(Boolean).sort().pop()||'';
      const active= !/未回复|无回复|未处理/.test(status) && (/已回复|已申样|申请样品|已寄样|已收货|已发布|已上线|合作完成|已完成/.test(status)||/^(是|已回复|有回复|yes)$/i.test(reply));
      const unanswered=/未回复|无回复|未处理|已发送|待回复|已邀约/.test(status)||/^(否|未回复|no)$/i.test(reply);
      if(!m.product || !m.bd) holds.push('历史产品或负责人不完整，需核实资源归属');
      if(!last || last>now){holds.push('历史日期缺失或晚于今日，需核实');continue;}
      const mine=!!r.myBD && identity(m.bd)===identity(r.myBD);
      if(active) {
        const expires=addMonths(last,3);
        if(now<expires && !mine){blocks.push(`近3个月有有效互动，归属 ${m.bd||'原BD'}（${m.product||'产品未填'}）`);until.push(expires);}
        else if(now<expires && mine)passNotes.push('本人名下活跃达人，可继续跟进');
        else if(productKey(m.product)===productKey(r.product))blocks.push('以往合作过相同产品，直接查重未通过');
        else {dormant=true;passNotes.push('超过3个月未有效互动，属于沉睡达人，可重新评估');}
      } else if(unanswered) {
        const expires=addDays(last,15);
        if(now<expires){blocks.push('总表单向邀约未回复，未满15天');until.push(expires);}
        else {dormant=true;passNotes.push('总表未回复记录已满15天，属于沉睡达人，可重新评估');}
      } else holds.push('历史合作/回复状态不明确，需核实');
    }
    if(hit.length&&!same.length)passNotes.push('仅其他店铺有历史记录');
    const status=blocks.length?'blocked':holds.length?'verify':dormant?'dormant':'pass';
    return {status,reason:[...new Set(blocks.length?blocks:holds.length?holds:passNotes.length?passNotes:['总表无记录，可人工审核'])].join('；'),
      nextDate:until.sort().pop()||'',cooperate:cooperation,history:summary,historyCount:hit.length,
      historyRecords:hit.map(m=>({store:m.store,product:m.product,bd:m.bd,status:m.status,date:m.lastContact||m.activityDate||m.inviteDate,expand:m.expand,overdueFulfillment:m.overdueFulfillment,note:m.note})),
      historyQualification:hit.length?{level:hit.find(m=>m.level)?.level||'',category:hit.find(m=>m.category)?.category||'',contact:hit.find(m=>m.contact)?.contact||''}:null,
      checkedDate:now};
  }
  function bucket(r) {return r.audit==='不合格'?'manual':r.audit==='下次合作'?'next':r.match?.status||'pending';}
  function sourceOrder(rows) {
    const pos=r=>r.sourceRow??Number(String(r.id).match(/:(\d+)$/)?.[1]??0)+1;
    return [...rows].sort((a,b)=>String(a.batchId||'').localeCompare(String(b.batchId||''))||pos(a)-pos(b));
  }
  function detachSources(tasks,sourceIds) {
    const ids=new Set(sourceIds),changed=[];
    for(const t of tasks){
      if(t.status!=='待发送'||!(t.sourceIds||[]).some(id=>ids.has(id)))continue;
      const remaining=t.sourceIds.filter(id=>!ids.has(id));
      changed.push({...t,sourceIds:remaining,...(!remaining.length?{deletedAt:new Date().toISOString()}:{})});
    }
    return changed;
  }
  function matchBatch(rows,master,ctx) {
    const seen=new Set();
    return sourceOrder(rows).map(r=>{
      const out={...r,match:evaluate(r,master.get(handle(r.handle))||[],ctx)};
      if(seen.has(handle(r.handle))&&r.handle)out.match={...out.match,status:'blocked',reason:'本批次重复 Handle，保留首条参与审核',nextDate:''};
      seen.add(handle(r.handle));out.bucket=bucket(out);return out;
    });
  }
  function taskFrom(r,existing,day=today()) {
    if(!['pass','dormant'].includes(r.match?.status)||!['合格','暂定','备用产品'].includes(r.audit))throw new Error('请先完成查重及人工审核');
    const id=day+'|'+handle(r.handle), target={store:r.store,product:r.product};
    if(existing && existing.id!==id)throw new Error('建联任务日期不一致');
    const replacing=existing?.sourceIds?.length===1&&existing.sourceIds[0]===r.id;
    const targets=[...(replacing?[]:existing?.targets||[])];if(!targets.some(t=>identity(t.store)===identity(r.store)&&productKey(t.product)===productKey(r.product)))targets.push(target);
    return {...r,...existing,...(replacing?{store:r.store,product:r.product,match:r.match}:{}),id,raw:undefined,sourceIds:[...new Set([...(existing?.sourceIds||[]),r.id])],targets,
      gender:r.gender||existing?.gender||'',language:r.language||existing?.language||'',outreachMethod:r.outreachMethod||existing?.outreachMethod||'',
      audit:(existing?.audit==='暂定'&&(existing.sourceIds||[]).some(id=>id!==r.id))||r.audit==='暂定'?'暂定':r.audit,
      auditNote:r.auditNote??existing?.auditNote??'',reviewInactive:false,status:existing?.status||'待发送',addedDate:day,updatedAt:new Date().toISOString()};
  }
  function personalFrom(task,existing) {
    const q=task.match?.historyQualification;
    return {...task,...existing,id:handle(task.handle),raw:undefined,sourceIds:[...new Set([...(existing?.sourceIds||[]),...(task.sourceIds||[])])],
      taskIds:[...new Set([...(existing?.taskIds||[]),task.id])],audit:task.audit,reviewInactive:false,status:existing?.status||'已申样',enteredDate:existing?.enteredDate||today(),
      level:existing?.level||q?.level||task.level||'',category:existing?.category||q?.category||task.category||'',contact:existing?.contact||q?.contact||task.contact||'',
      qualificationSource:task.match?.historyCount?'历史合作记录 + '+task.source:task.source,
      gender:existing?.gender||task.gender||'',language:existing?.language||task.language||'',outreachMethod:existing?.outreachMethod||task.outreachMethod||'',
      targets:[...(existing?.targets||[]),...(task.targets||[])].filter((t,i,a)=>a.findIndex(x=>identity(x.store)===identity(t.store)&&productKey(x.product)===productKey(t.product))===i),
      auditNote:task.auditNote??existing?.auditNote??'',receivedDate:existing?.receivedDate||'',videoDate:existing?.videoDate||'',updatedAt:new Date().toISOString()};
  }
  function reminders(r,now=today()) {
    return [14,19,24].map((days,i)=>{
      const d=addDays(r.receivedDate,days), status=r.status!=='已收货'?'无需提醒':!d?'待填收货日期':d===now?'需要提醒':d<now?'已过提醒日':'待提醒';
      return {label:['一催','二催','三催'][i],date:d,status};
    });
  }
  function syncRow(r) {
    const history=r.match?.history||r.history||'',source=r.qualificationSource||r.source||'';
    const notes=[r.note,r.auditNote&&(r.audit==='暂定'?'暂定审核备注：':'审核备注：')+r.auditNote,r.contact,history&&'历史合作状态：'+history,source&&'来源平台：'+source,r.batchId&&'导入批次：'+r.batchId].filter(Boolean);
    return {'红人ID':r.handle,'达人昵称':r.name,'达人TK链接':r.tkLink||'https://www.tiktok.com/@'+handle(r.handle),'性别':r.gender||'','语言':r.language||'','建联方式':r.outreachMethod||'','带货等级':r.level||'',
      '红人类型':[...new Set([...split(r.category),...split(r.creatorCategory)])].join('；'),
      'BD':r.myBD||'','店铺名称':[...new Set((r.targets||[{store:r.store}]).map(t=>t.store).filter(Boolean))].join('；'),'产品名称':[...new Set((r.targets||[{product:r.product}]).map(t=>t.product).filter(Boolean))].join('；'),'填写日期':r.addedDate||r.enteredDate||'','备注':[...new Set(notes.flatMap(x=>x.split(/[；\r\n]+/)).map(x=>x.trim()).filter(Boolean))].join('；'),
      '邀约时间':r.sentDate||r.addedDate||'','状态':r.status,'是否合作过':r.match?.cooperate||r.cooperate||'未知',
      'GMV':r.gmv??null,'带货销量':r.sales??null,'平均GMV':r.avgGmv??null,'直播GPM':r.liveGpmLabel||(r.liveGpm??null),'粉丝数':r.followers??null,'平均播放量':r.views??null,'近30天视频数':r.videos??null,'国家':r.country||'',
      '审核结果':r.audit||'合格','收货日期':r.receivedDate||'','发视频日期':r.videoDate||''};
  }
  function migrateLegacy(old) {
    const batches=[], candidates=[],outreach=[],personal=[],day=today(), byDate=new Map();
    const normalize=(r)=>({...r,handle:handle(r.handle),level:r.level||r.type||'',audit:r.auditLabel||r.audit||(r.reviewStatus==='不合格'?'不合格':'待审核'),
      match:r.match||{status:r.eligible===false?'blocked':r.resource==='待匹配'?'pending':'pass',reason:r.resource||'旧版匹配记录',history:r.history||'',cooperate:r.cooperate||'未知'},
      targets:r.targets||[{store:r.store||'',product:r.product||r.storeProduct||''}],legacy:true});
    for(const r of [...(old.pool||[]),...(old.manualQueries||[])]) {
      const key=r.batch||r.importDate||'历史未分批';
      if(!byDate.has(key)){const b={id:'legacy-'+byDate.size,date:date(r.importDate)||day,time:r.importDate||'旧版记录',platform:r.source||'旧版',file:'旧版业务记录',store:'',product:'',count:0,legacy:true};byDate.set(key,b);batches.push(b);}
      const b=byDate.get(key),x={...normalize(r),id:r.id||b.id+':'+b.count,batchId:b.id,raw:r.raw||{...r},importDate:date(r.importDate)||day,importTime:r.importDate||'',source:r.source||'旧版'};
      x.bucket=bucket(x);if(x.audit==='不合格'){x.rejectReason=r.rejectReason||r.note||'旧版人工审核记录';x.rejectScope='all';}b.count++;candidates.push(x);
    }
    const tasks=new Map();for(const r of old.today||[]) {if(!handle(r.handle))continue;const d=date(r.addedDate)||day,id=d+'|'+handle(r.handle),x={...normalize(r),id,addedDate:d,sourceIds:[],audit:r.auditLabel||'合格',status:DAILY.includes(r.status)?r.status:'待发送',legacyStatus:r.status};
      if(FOLLOW.includes(r.status)){x.status='已申样';personal.push({...x,id:handle(r.handle),status:r.status,enteredDate:d});}
      if(tasks.has(id))x.targets=[...tasks.get(id).targets,...x.targets];tasks.set(id,x);
    }outreach.push(...tasks.values());
    const people=new Map(personal.map(x=>[x.id,x]));for(const r of old.personal||[]) {if(!handle(r.handle))continue;const x={...normalize(r),id:handle(r.handle),status:FOLLOW.includes(r.status)?r.status:'已申样',enteredDate:date(r.enteredDate||r.addedDate)||day};people.set(x.id,x);}personal.splice(0,personal.length,...people.values());
    return {batches,candidates,outreach,personal};
  }
  return {DAILY,FOLLOW,GENDERS,GMV_LEVELS,gmvLevel,unitPrice,publicEmails,clean,hasMeaningfulNote,handle,identity,storeKey,DUPLICATE_STORES,productKey,today,date,addDays,nextCoopDate,addMonths,gap,number,split,pick,HANDLE,TIKTOK_LINK,validUsername,creatorIdentity,ratio,sourceTemplate,screenMetrics,rehydrateCandidate,baseMap,mapMaster,mapCandidate,masterIndex,buildContext,evaluate,bucket,sourceOrder,detachSources,matchBatch,taskFrom,personalFrom,reminders,syncRow,migrateLegacy};
});
