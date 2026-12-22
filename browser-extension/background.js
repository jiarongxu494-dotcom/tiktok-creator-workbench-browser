'use strict';
importScripts('collector.js');

const runner=new TopdonBrowser.Runner({chrome,fetchImpl:(...args)=>fetch(...args)});
let pagePort=null;
let active=null;
const cancelled=new Set();

function send(value){try{pagePort?.postMessage({source:'topdon-browser-extension',...value});}catch{}}
function status(message=''){
  send({type:'creator-extension-status',connected:!!pagePort,name:'浏览器扩展 · TikTok 只读采集',message});
}
function phase(requestId,value){send({type:'creator-collect-progress',requestId,phase:value});}

async function collect(task){
  if(active)throw Error('扩展正在读取另一位达人，请等待当前任务完成');
  active=task.requestId;cancelled.delete(task.requestId);
  runner.current=async current=>{if(cancelled.has(current.requestId)){const error=Error('当前达人任务已停止');error.pauseBatch=false;error.stale=true;throw error;}};
  runner.phase=async(current,value)=>{if(cancelled.has(current.requestId)){const error=Error('当前达人任务已停止');error.pauseBatch=false;error.stale=true;throw error;}phase(current.requestId,value);};
  try{return await runner.collect({...task,url:`https://www.tiktok.com/@${String(task.handle).replace(/^@/,'').toLowerCase()}`});}
  finally{active=null;cancelled.delete(task.requestId);}
}

chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=='topdon-browser-workbench')return;
  pagePort=port;status();
  port.onDisconnect.addListener(()=>{if(pagePort===port)pagePort=null;});
  port.onMessage.addListener(message=>{
    if(message.type==='hello'||message.type==='creator-extension-ping'||message.type==='wake-browser'){status();return;}
    if(message.type==='creator-cancel'){if(message.requestId)cancelled.add(message.requestId);return;}
    if(message.type!=='creator-collect')return;
    void collect(message).then(evidence=>send({type:'creator-collect-response',requestId:message.requestId,evidence:{...evidence,status:'ok'}})).catch(error=>send({type:'creator-collect-response',requestId:message.requestId,error:String(error?.message||error),pauseBatch:error?.pauseBatch!==false}));
  });
});
