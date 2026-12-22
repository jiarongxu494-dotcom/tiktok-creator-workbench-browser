(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));else root.CreatorBatchInput=factory(root.CreatorCore);})(globalThis,function(C){
  'use strict';
  const norm=v=>String(v||'').trim().toLowerCase().replace(/[\s_（）()]/g,'');
  const idNames=new Set(C.HANDLE.map(norm)),linkNames=new Set(C.TIKTOK_LINK.map(norm));
  function identity(value){
    const text=String(value||'').trim();
    const link=text.match(/^https?:\/\/(?:www\.)?tiktok\.com\/@([a-z0-9._]{1,64})(?:[/?#]|$)/i);
    const h=(link?link[1]:text.replace(/^@/,'')).toLowerCase();
    return /^[a-z0-9._]{1,64}$/.test(h)&&!/^\d+$/.test(h)?h:'';
  }
  function matrix(text,separator){
    const rows=[];let cells=[],cell='',quoted=false,line=1,start=1;
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(ch==='"'){
        if(quoted&&text[i+1]==='"'){cell+='"';i++;}
        else if(quoted||!cell)quoted=!quoted;
        else cell+=ch;
      }else if(ch===separator&&!quoted){cells.push(cell);cell='';}
      else if(ch==='\n'&&!quoted){cells.push(cell);if(cells.some(v=>v.trim()))rows.push({cells,line:start});cells=[];cell='';line++;start=line;}
      else{cell+=ch;if(ch==='\n')line++;}
    }
    if(quoted)throw Error('表格引号未闭合，请重新复制完整内容');
    cells.push(cell);if(cells.some(v=>v.trim()))rows.push({cells,line:start});return rows;
  }
  function parse(value){
    const text=String(value||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
    if(!text)return {rows:[],errors:[],duplicates:0};
    if(text.length>2000000)throw Error('粘贴内容过大，请分批导入或使用 Excel 文件');
    const parsed=matrix(text,text.includes('\t')?'\t':','),header=parsed[0]?.cells||[],idColumn=header.findIndex(v=>idNames.has(norm(v))),linkColumn=header.findIndex(v=>linkNames.has(norm(v)));
    const rows=[],errors=[],seen=new Set();let duplicates=0;
    function add(raw,id,link,line){
      if(!String(id||'').trim()){errors.push({line,message:'达人ID必填'});return;}
      const rawHandle=identity(id),linked=identity(link),h=rawHandle||(/^\d+$/.test(String(id).trim())?linked:'');
      if(!h){errors.push({line,message:'达人ID无效：请填 @ 后的用户名；纯数字ID需同时填写主页链接'});return;}
      if(link&&(!linked||(rawHandle&&linked!==rawHandle))){errors.push({line,message:'主页链接无效或与达人ID不一致'});return;}
      if(seen.has(h))duplicates++;seen.add(h);
      rows.push({...raw,'达人ID':String(id).trim(),'达人TK链接':'https://www.tiktok.com/@'+h});
    }
    if(idColumn>=0){
      const keys=header.map(v=>String(v).trim());
      if(new Set(keys.map(norm).filter(Boolean)).size!==keys.filter(Boolean).length)throw Error('表头有重复字段，请每个字段只保留一列');
      for(const row of parsed.slice(1)){const raw={};keys.forEach((key,i)=>{if(key)raw[key]=row.cells[i]||'';});add(raw,row.cells[idColumn],linkColumn<0?'':row.cells[linkColumn],row.line);}
    }else if(linkColumn>=0){errors.push({line:1,message:'请补充“达人ID”列，达人ID为必填项'});}
    else{
      let line=0;for(const rawLine of text.split('\n')){line++;for(const token of rawLine.split(/[\s,，;；]+/).filter(Boolean))add({},token,'',line);}
    }
    if(rows.length+errors.length>10000)throw Error('一次最多粘贴10,000条，请分批导入');
    return {rows,errors,duplicates};
  }
  const label=batch=>String(batch?.name||batch?.file||'未命名批次');
  function rename(batch,value){const name=String(value||'').trim();if(!name)throw Error('请填写批次名称');if(name.length>100)throw Error('批次名称最多100字');if(!batch||batch.deletedAt)throw Error('当前批次不存在，请重新选择');return {...batch,name,renamedAt:new Date().toISOString()};}
  return {parse,identity,label,rename};
});
