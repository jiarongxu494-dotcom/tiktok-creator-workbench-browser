(function(){
  'use strict';
  const origin=location.origin;
  let port;
  try{port=chrome.runtime.connect({name:'topdon-browser-workbench'});}catch{return;}
  port.onMessage.addListener(message=>{
    if(message&&message.source==='topdon-browser-extension')window.postMessage(message,origin);
  });
  port.onDisconnect.addListener(()=>window.postMessage({source:'topdon-browser-extension',type:'creator-extension-status',connected:false,message:'扩展连接已断开，请刷新工作台'},origin));
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==origin||event.data?.source!=='topdon-workbench-browser')return;
    const message=event.data;
    if(['creator-collect','creator-cancel','creator-extension-ping','wake-browser'].includes(message.type))try{port.postMessage(message);}catch{}
  });
  try{port.postMessage({type:'hello'});}catch{}
})();
