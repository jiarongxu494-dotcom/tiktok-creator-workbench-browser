(function(root){
  'use strict';
  const present=cell=>!!cell&&(cell.f!=null||(cell.v!=null&&cell.v!==''));
  function process(X,files,options={},inspectOnly=false){
    if(!Array.isArray(files)||files.length<(inspectOnly?1:2))throw new Error(inspectOnly?'请先添加一个表格文件':'请至少选择 2 个表格文件');
    const headerRow=Number(options.headerRow??1),report=options.onProgress||(()=>{});
    if(!Number.isInteger(headerRow)||headerRow<1||headerRow>1048576)throw new Error('表头行必须是大于 0 的有效整数');
    if(options.dedupeColumns!=null&&!Array.isArray(options.dedupeColumns))throw new Error('去重列必须是字段名称列表');
    const dedupeColumns=[...new Set(options.dedupeColumns||[])],dedupeKeys=new Set(),output={},summaries=[],preview=[];
    let headers=null,rowCount=0,inputRowCount=0,duplicateCount=0,columns=null,dedupeIndices=[];
    function valueCell(cell,where,date1904=false){
      if(!cell)return null;
      if(cell.f!=null&&(cell.v==null||cell.t==='z'))throw new Error(`${where}：公式没有已计算的结果，请先用 Excel 打开并计算、保存后再合并`);
      if(cell.v==null)return null;
      const copy={t:cell.t||'s',v:cell.v};
      if(cell.z!=null)copy.z=cell.z;
      if(date1904&&copy.t==='n'&&X.SSF.is_date(copy.z||''))copy.v+=1462;
      if(cell.l)copy.l={...cell.l};
      return copy;
    }
    for(let index=0;index<files.length;index++){
      const file=files[index],summary={name:file.name,rowCount:0,inputRowCount:0,duplicateCount:0,sheets:[]};
      if(!/\.(xlsx|xls|csv|tsv)$/i.test(file.name||''))throw new Error(`${file.name||'所选文件'}：请选择 Excel、CSV 或 TSV 文件`);
      report(`正在读取 ${index+1} / ${files.length}：${file.name}`);
      let book;
      try{
        const buffer=file.buffer,bytes=new Uint8Array(buffer.buffer||buffer,buffer.byteOffset||0,buffer.byteLength);
        const binary=(bytes[0]===0x50&&bytes[1]===0x4b)||(bytes[0]===0xd0&&bytes[1]===0xcf);
        let input=bytes,type='array';
        if(!binary){
          type='string';
          if(bytes[0]===0xff&&bytes[1]===0xfe)input=new TextDecoder('utf-16le').decode(bytes);
          else if(bytes[0]===0xfe&&bytes[1]===0xff)input=new TextDecoder('utf-16be').decode(bytes);
          else{try{input=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{input=new TextDecoder('gb18030').decode(bytes);}}
          input=input.replace(/^\uFEFF/,'');
        }
        book=X.read(input,{type,raw:true,cellDates:false,cellNF:true,cellFormula:true,sheetStubs:true});
      }catch(e){throw new Error(`${file.name}：无法读取表格（${e.message||e}）`);}
      for(const name of book.SheetNames){
        const sheet=book.Sheets[name],context=`${file.name} / ${name}`;
        let minC=Infinity,maxC=-1,maxR=-1,nonempty=false;
        // Inspect real values rather than formatted but empty worksheet ranges.
        for(const key of Object.keys(sheet)){
          if(key[0]==='!'||!present(sheet[key]))continue;
          const pos=X.utils.decode_cell(key);nonempty=true;
          if(pos.r>=headerRow-1){minC=Math.min(minC,pos.c);maxC=Math.max(maxC,pos.c);maxR=Math.max(maxR,pos.r);}
        }
        if(!nonempty){summary.sheets.push({name,rowCount:0,inputRowCount:0,duplicateCount:0,skipped:true});continue;}
        if(maxR<headerRow-1)throw new Error(`${context}：第 ${headerRow} 行没有表头，请调整表头行`);
        const fields=[],seen=new Set();
        for(let col=minC;col<=maxC;col++){
          const address=X.utils.encode_cell({r:headerRow-1,c:col}),cell=valueCell(sheet[address],`${context} / ${address}`),field=String(cell?.v??'').trim();
          if(!field)throw new Error(`${context}：表头 ${X.utils.encode_col(col)}${headerRow} 为空，请填写字段名`);
          if(seen.has(field))throw new Error(`${context}：表头字段“${field}”重复，请先改为不同名称`);
          fields.push(field);seen.add(field);
        }
        if(!headers){
          headers=fields;
          const unknown=dedupeColumns.filter(h=>!headers.includes(h));
          if(unknown.length)throw new Error('去重列不存在：'+unknown.join('、')+'。请重新选择去重列');
          dedupeIndices=dedupeColumns.map(h=>headers.indexOf(h));
          columns=fields.map((_,col)=>sheet['!cols']?.[minC+col]||{wch:20});
          fields.forEach((field,col)=>{output[X.utils.encode_cell({r:0,c:col})]={t:'s',v:field};});
        }else{
          const missing=headers.filter(h=>!seen.has(h)),extra=fields.filter(h=>!headers.includes(h));
          if(missing.length||extra.length)throw new Error(`${context}：表头不一致。${missing.length?'缺少字段：'+missing.join('、')+'。':''}${extra.length?'多出字段：'+extra.join('、')+'。':''}`);
        }
        if(inspectOnly)continue;
        const mapping=headers.map(h=>minC+fields.indexOf(h));
        let count=0,inputCount=0,duplicates=0;
        for(let row=headerRow;row<=maxR;row++){
          if(!mapping.some(col=>present(sheet[X.utils.encode_cell({r:row,c:col})])))continue;
          if(fields.every((field,i)=>String(sheet[X.utils.encode_cell({r:row,c:minC+i})]?.v??'').trim()===field))continue;
          const cells=mapping.map(col=>{
            const address=X.utils.encode_cell({r:row,c:col});
            return valueCell(sheet[address],`${context} / ${address}`,!!book.Workbook?.WBProps?.date1904);
          });
          inputRowCount++;inputCount++;
          if(inputRowCount%10000===0)report(`正在合并 ${context} · 已处理 ${inputRowCount.toLocaleString()} 行`);
          if(dedupeIndices.length){
            const key=JSON.stringify(dedupeIndices.map(i=>{
              const cell=cells[i];return cell&&cell.v!==''?[cell.t,cell.v]:null;
            }));
            if(dedupeKeys.has(key)){duplicateCount++;duplicates++;continue;}
            dedupeKeys.add(key);
          }
          if(rowCount>=1048575)throw new Error('合并结果超过 Excel 的行数上限，请分批合并');
          const sample=preview.length<20?[]:null;
          cells.forEach((cell,target)=>{
            if(cell)output[X.utils.encode_cell({r:rowCount+1,c:target})]=cell;
            if(sample)sample.push(cell?X.utils.format_cell(cell):'');
          });
          if(sample)preview.push(sample);
          rowCount++;count++;
        }
        summary.sheets.push({name,rowCount:count,inputRowCount:inputCount,duplicateCount:duplicates});summary.rowCount+=count;summary.inputRowCount+=inputCount;summary.duplicateCount+=duplicates;
      }
      summaries.push(summary);
    }
    if(!headers)throw new Error('所选文件没有可合并的表头或数据');
    if(inspectOnly)return {headers};
    output['!ref']=X.utils.encode_range({s:{r:0,c:0},e:{r:rowCount,c:headers.length-1}});
    output['!cols']=columns;output['!autofilter']={ref:output['!ref']};output['!rows']=[{hpt:24}];
    const workbook=X.utils.book_new();X.utils.book_append_sheet(workbook,output,'合并结果');
    report(`正在生成 Excel · ${rowCount.toLocaleString()} 行`);
    return {buffer:X.write(workbook,{type:'array',bookType:'xlsx'}),headers,rowCount,inputRowCount,duplicateCount,dedupeColumns,columnCount:headers.length,files:summaries,preview};
  }
  const api={merge:(X,files,options)=>process(X,files,options),inspect:(X,files,options)=>process(X,files,options,true)};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CreatorSheetMerge=api;
})(typeof globalThis!=='undefined'?globalThis:this);
