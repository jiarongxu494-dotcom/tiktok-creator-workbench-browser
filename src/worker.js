'use strict';
const C=CreatorCore;
let master=null;
function progress(id,text){postMessage({id,progress:text});}
function readRows(buffer,id) {
  const bytes=new Uint8Array(buffer.buffer||buffer,buffer.byteOffset||0,buffer.byteLength);
  const binary=(bytes[0]===0x50&&bytes[1]===0x4b)||(bytes[0]===0xd0&&bytes[1]===0xcf);
  let input=buffer,type='array';
  if(!binary){type='string';if(bytes[0]===0xff&&bytes[1]===0xfe)input=new TextDecoder('utf-16le').decode(bytes);else{try{input=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{input=new TextDecoder('gb18030').decode(bytes);}}}
  const book=XLSX.read(input,{type,cellDates:false});
  return readMatrices(book.SheetNames.map(name=>({name,matrix:XLSX.utils.sheet_to_json(book.Sheets[name],{header:1,raw:true,defval:'',blankrows:false})})),id);
}
function readMatrices(input,id){
  const rows=[],sheets=[];
  for(const {name,matrix} of input) {
    if(typeof CreatorTikTokSource!=='undefined')for(let i=0;i<Math.min(40,matrix.length);i++)matrix[i]=CreatorTikTokSource.normalize(matrix[i]);
    if(!matrix.length)continue;
    const norm=v=>String(v||'').toLowerCase().replace(/[\s_（）()]/g,'');
    const aliases=C.HANDLE.map(norm), linkNames=C.TIKTOK_LINK.map(norm);
    let header=matrix.slice(0,40).findIndex(row=>row.some(v=>aliases.includes(norm(v))||linkNames.includes(norm(v))));
    if(header<0)continue;
    const used=new Map(),headers=matrix[header].map((v,i)=>{const key=C.clean(v)||`未命名列${i+1}`,count=(used.get(key)||0)+1;used.set(key,count);return count>1?`${key}_${count}`:key;});
    let count=0;
    for(const row of matrix.slice(header+1)) {
      if(!row.some(v=>v!==''&&v!=null))continue;
      if(row.some(v=>aliases.includes(norm(v))))continue; // repeated printed header
      const out={};headers.forEach((h,i)=>{out[h]=row[i]??'';});out['原工作表']=name;rows.push(out);count++;
    }
    sheets.push({name,count});progress(id,`正在读取 ${name} · ${count.toLocaleString()} 条`);
  }
  if(!rows.length)throw new Error('未识别到达人数据。请保留达人Handle、红人ID或达人账号等表头（支持多工作表及前置标题行）。');
  return {rows,sheets};
}
self.onmessage=async event=>{
  const {id,op,data}=event.data;
  try {
    let result;
    if(op==='master'||op==='master-values') {
      progress(id,'正在解析总表，仅用于本次查重…');
      const parsed=op==='master-values'?readMatrices([{name:data.name,matrix:data.matrix}],id):readRows(data.buffer,id),next=C.masterIndex(parsed.rows);
      if(!next.count)throw new Error('总表未读取到有效 Handle，请检查表头及账号列。');
      master=next;
      result={count:master.count,handles:master.handles,stores:master.stores,products:master.products,sheets:parsed.sheets,file:data.name,loadedAt:new Date().toISOString(),personalUpdates:typeof CreatorWorkflows==='undefined'?[]:CreatorWorkflows.progressUpdates(data.people||[],[...master.index.values()].flat(),data.name)};
    } else if(op==='clearMaster'){master=null;result=true;}
    else if(op==='import') {
      progress(id,'正在解析平台名单…');const parsed=readRows(data.buffer,id);
      const rows=parsed.rows.map((r,i)=>C.mapCandidate(r,data.meta,i));
      result={rows,sheets:parsed.sheets,sourceTemplate:rows.some(r=>r.sourceTemplate==='tiktok-creator')?'tiktok-creator':rows.some(r=>r.sourceTemplate==='creator-search')?'creator-search':'shop'};
    } else if(op==='videoSource') {
      progress(id,'正在读取 all_videos，仅解析这一个工作表…');
      const book=XLSX.read(data.buffer,{type:'array',sheets:['all_videos'],dense:true,cellDates:false});
      if(!book.SheetNames.includes('all_videos')||!book.Sheets.all_videos)throw Error('文件中未找到 all_videos 工作表，原上线表已保留');
      const matrix=XLSX.utils.sheet_to_json(book.Sheets.all_videos,{header:1,raw:true,defval:'',blankrows:false});
      result=CreatorVideoHistory.build(matrix,text=>progress(id,text));
    } else if(op==='match') {
      if(!master)throw new Error('请先上传本轮使用的最新总表');
      const ctx=C.buildContext(data.outreach,data.personal,data.rejections,data.now),seen=new Set(),rows=[];
      const ordered=C.sourceOrder(data.rows);
      for(let i=0;i<ordered.length;i++) {
        const r=ordered[i],base=C.evaluate(r,master.index.get(C.handle(r.handle))||[],ctx),out={...r,match:typeof CreatorVideoHistory==='undefined'?base:CreatorVideoHistory.applyMatch(r,base,r.videoHistory,data.now)};
        if(seen.has(C.handle(r.handle))&&r.handle)out.match={...out.match,status:'blocked',reason:'本批次重复 Handle，保留首条参与审核',nextDate:''};
        seen.add(C.handle(r.handle));out.bucket=C.bucket(out);rows.push(out);
        if(i%1000===0)progress(id,`正在查重 ${i+1} / ${data.rows.length}`);
      }
      result=rows;
    } else if(op==='export') {
      progress(id,'正在生成 Excel…');
      const workbook=XLSX.utils.book_new(), sheet=XLSX.utils.json_to_sheet(data.rows.length?data.rows:[{'提示':'当前无记录'}]);
      const keys=Object.keys(data.rows[0]||{});sheet['!cols']=keys.map(k=>({wch:/备注|历史|原因/.test(k)?48:/日期|时间/.test(k)?22:20}));
      if(sheet['!ref'])sheet['!autofilter']={ref:sheet['!ref']};XLSX.utils.book_append_sheet(workbook,sheet,'达人名单');
      result=XLSX.write(workbook,{type:'array',bookType:'xlsx'});
      postMessage({id,result},[result]);return;
    } else if(op==='inspectMerge') {
      result=CreatorSheetMerge.inspect(XLSX,data.files,{headerRow:data.headerRow});
    } else if(op==='mergeSheets') {
      result=CreatorSheetMerge.merge(XLSX,data.files,{headerRow:data.headerRow,dedupeColumns:data.dedupeColumns,onProgress:text=>progress(id,text)});
      postMessage({id,result},[result.buffer]);return;
    } else if(op==='migrate')result=C.migrateLegacy(JSON.parse(data.json));
    else throw new Error('未知操作');
    postMessage({id,result});
  }catch(e){postMessage({id,error:e.message||String(e)});}
};
