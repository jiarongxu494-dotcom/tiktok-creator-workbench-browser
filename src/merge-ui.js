(function(root){
  'use strict';
  root.CreatorMergeUI=function({rpc,busy,esc,fmt,download,today,toast,refresh}){
    let files=[],nextId=0,headerRow='1',result=null,error='',processing=false;
    let headers=[],dedupeColumns=new Set(),schemaKey='',scanSerial=0,headersLoading=false,headerError='';
    const disabled=()=>processing?' disabled':'';
    const size=bytes=>bytes<1048576?`${Math.max(1,Math.ceil(bytes/1024))} KB`:`${(bytes/1048576).toFixed(1)} MB`;
    function invalidate(){result=null;error='';}
    function dedupeView(){
      return `<div class="merge-dedupe-head"><strong>按哪些列去重</strong><div class="actions"><button class="ghost" data-action="merge-select-all"${processing||!headers.length?' disabled':''}>全选列</button><button class="ghost" data-action="merge-no-dedupe"${processing||!dedupeColumns.size?' disabled':''}>不去重</button></div></div><p>${headersLoading?'正在读取表头…':!headers.length?'添加文件后会自动显示可选列。':dedupeColumns.size?`已选 ${dedupeColumns.size} 列：所选列的值全部相同才去重，保留第一行。`:'当前不去重。勾选一列或多列后，按这些列一起判断重复。'}</p>${headers.length?`<div class="merge-column-options">${headers.map((h,i)=>`<label><input type="checkbox" data-merge-column="${i}"${dedupeColumns.has(h)?' checked':''}${disabled()}><span>${esc(h)}</span></label>`).join('')}</div><div class="merge-dedupe-hint">按单元格值精确比较，空值也参与比较；数字与文本分开比较。</div>`:''}`;
    }
    function renderFeedback(){
      const feedback=document.getElementById('merge-feedback');if(feedback)feedback.innerHTML=`${error||headerError?`<div class="merge-error" role="alert">${esc(error||headerError)}</div>`:''}${preview()}`;
    }
    function updateControls(){
      const container=document.getElementById('merge-dedupe');if(container)container.innerHTML=dedupeView();
      const run=document.querySelector('[data-action="merge-run"]');if(run){run.disabled=files.length<2||processing||headersLoading||!headers.length;run.textContent=processing?'正在合并…':dedupeColumns.size?'合并并去重 →':'合并表格 →';}
    }
    async function syncColumns(){
      const key=`${files[0]?.id||''}:${headerRow}`;if(key===schemaKey)return;
      schemaKey=key;const revision=++scanSerial;
      headers=[];dedupeColumns.clear();headerError='';headersLoading=false;
      if(!files.length){updateControls();renderFeedback();return;}
      if(!Number.isInteger(Number(headerRow))||Number(headerRow)<1||Number(headerRow)>1048576){headerError='请填写有效的表头行数';updateControls();renderFeedback();return;}
      headersLoading=true;updateControls();
      try{
        const first=files[0].file,buffer=await first.arrayBuffer();
        if(revision!==scanSerial)return;
        const info=await rpc('inspectMerge',{files:[{name:first.name,buffer}],headerRow:Number(headerRow)},[buffer]);
        if(revision!==scanSerial)return;
        headers=info.headers;
      }catch(e){if(revision===scanSerial)headerError=e.message||String(e);}
      finally{if(revision===scanSerial){headersLoading=false;updateControls();renderFeedback();}}
    }
    function preview(){
      if(!result)return '';
      return `<section class="card merge-result"><div class="table-title"><strong>合并完成</strong><button class="primary" data-action="merge-download">↓ 下载合并 Excel</button></div><div class="stats"><div class="stat"><strong>${fmt(result.files.length)}</strong> 个文件</div><div class="stat">原始 <strong data-merge-count="input">${fmt(result.inputRowCount)}</strong> 行</div><div class="stat">去重移除 <strong data-merge-count="removed">${fmt(result.duplicateCount)}</strong> 行</div><div class="stat green">结果 <strong data-merge-count="output">${fmt(result.rowCount)}</strong> 行</div><div class="stat"><strong>${fmt(result.columnCount)}</strong> 列</div></div><p class="merge-result-rule">${result.dedupeColumns.length?`去重依据：${result.dedupeColumns.map(esc).join(' ＋ ')} · 保留第一行`:'本次不去重，保留所有数据行'}</p><div class="merge-breakdown">${result.files.map(file=>`<div><span>${esc(file.name)}</span><b>保留 ${fmt(file.rowCount)} 行</b><small>原始 ${fmt(file.inputRowCount)} 行 · 去重移除 ${fmt(file.duplicateCount)} 行　${file.sheets.map(s=>`${esc(s.name)} · ${s.skipped?'空表跳过':fmt(s.rowCount)+' 行'}`).join('；')}</small></div>`).join('')}</div><div class="table-title"><strong>数据预览（前 20 行）</strong><span class="muted">当前显示 ${result.preview.length} 行 · 下载包含全部 ${fmt(result.rowCount)} 行结果</span></div><div class="merge-preview"><table><thead><tr>${result.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${result.preview.map(row=>`<tr>${row.map(cell=>`<td title="${esc(cell)}">${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${!result.rowCount?'<p class="merge-note">所选文件仅有表头，没有数据行。</p>':''}</section>`;
    }
    function view(){
      return `<div class="page-head"><div><div class="eyebrow">MERGE SPREADSHEETS</div><h1>表格合并工具</h1><p>将字段相同的表格向下合并，按需去重，导出一个 Excel。</p></div></div><section class="card merge-input"><div class="merge-toolbar"><div><strong>选择需要合并的文件</strong><p>支持 .xlsx、.xls、.csv、.tsv，可一次多选或分次添加。</p></div><div class="actions"><button class="primary" data-action="merge-add"${disabled()}>＋ 添加表格</button><button data-action="merge-clear"${!files.length||processing?' disabled':''}>清空</button></div></div>${files.length?`<ol class="merge-files">${files.map((entry,i)=>`<li><span class="merge-order">${i+1}</span><div><strong>${esc(entry.file.name)}</strong><span>${esc(size(entry.file.size))}</span></div><button class="ghost" data-action="merge-remove" data-id="${entry.id}" aria-label="移除 ${esc(entry.file.name)}"${disabled()}>移除</button></li>`).join('')}</ol>`:'<div class="merge-empty">添加至少两个表格文件即可开始</div>'}<div class="merge-settings"><label class="field" for="merge-header-row">表头在第几行<input id="merge-header-row" type="number" min="1" max="1048576" step="1" value="${esc(headerRow)}"${disabled()}></label><p>默认第 1 行；如果前面有标题，填写实际表头所在行。此设置用于所有文件和工作表。</p><button class="primary" data-action="merge-run"${files.length<2||processing||headersLoading||!headers.length?' disabled':''}>${processing?'正在合并…':dedupeColumns.size?'合并并去重 →':'合并表格 →'}</button></div><section id="merge-dedupe" class="merge-dedupe" aria-label="去重设置">${dedupeView()}</section><div class="merge-rules">按以上文件顺序追加数据，只留一行表头。列顺序不同会自动对应；同一文件内的非空工作表也会一起合并。</div></section><div id="merge-feedback" aria-live="polite">${error||headerError?`<div class="merge-error" role="alert">${esc(error||headerError)}</div>`:''}${preview()}</div><p class="merge-note">请在下载完成后再关闭或刷新页面。公式以原文件已保存的计算结果合并。</p>`;
    }
    function add(selected){
      if(processing)return;
      const incoming=Array.from(selected||[]),invalid=incoming.find(f=>!/\.(xlsx|xls|csv|tsv)$/i.test(f.name));
      if(invalid)throw new Error(`${invalid.name}：请选择 Excel、CSV 或 TSV 文件`);
      if(!incoming.length)return;
      invalidate();files.push(...incoming.map(file=>({id:String(++nextId),file})));refresh();void syncColumns();
    }
    function setHeader(value){
      if(processing||headerRow===value)return;
      headerRow=value;invalidate();
      renderFeedback();void syncColumns();
    }
    function setColumn(index,checked){
      const field=headers[Number(index)];if(processing||field===undefined)return;
      if(checked)dedupeColumns.add(field);else dedupeColumns.delete(field);
      invalidate();updateControls();renderFeedback();
    }
    async function handle(action,id){
      if(!action.startsWith('merge-'))return false;
      if(processing)return true;
      if(action==='merge-add')document.getElementById('merge-files').click();
      else if(action==='merge-remove'){files=files.filter(f=>f.id!==id);invalidate();refresh();void syncColumns();}
      else if(action==='merge-clear'){files=[];invalidate();refresh();void syncColumns();}
      else if(action==='merge-select-all'||action==='merge-no-dedupe'){dedupeColumns=new Set(action==='merge-select-all'?headers:[]);invalidate();updateControls();renderFeedback();}
      else if(action==='merge-download'){
        if(!result)throw new Error('请先重新合并表格');
        download(`表格合并_${today()}.xlsx`,new Blob([result.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
        toast(`已导出 ${fmt(result.rowCount)} 行数据`);
      }else if(action==='merge-run'){
        if(headersLoading||!headers.length)return true;
        await busy(async()=>{
          processing=true;invalidate();refresh();
          try{
            if(!Number.isInteger(Number(headerRow))||Number(headerRow)<1)throw new Error('请填写有效的表头行数');
            const inputs=[];
            for(const entry of files)inputs.push({name:entry.file.name,buffer:await entry.file.arrayBuffer()});
            result=await rpc('mergeSheets',{files:inputs,headerRow:Number(headerRow),dedupeColumns:headers.filter(h=>dedupeColumns.has(h))},inputs.map(f=>f.buffer));
            toast(`合并完成：${fmt(result.rowCount)} 行${result.duplicateCount?'，去重移除 '+fmt(result.duplicateCount)+' 行':''}，可下载 Excel`);
          }catch(e){error=e.message||String(e);}
          finally{processing=false;refresh();}
        },'正在读取表格并合并…');
      }
      return true;
    }
    return {view,add,setHeader,setColumn,handle};
  };
})(typeof globalThis!=='undefined'?globalThis:this);
