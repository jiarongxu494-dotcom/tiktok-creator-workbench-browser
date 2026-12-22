(function(root){
  'use strict';
  const message='这个 GitHub 浏览器版不连接飞书云端服务；请导出飞书/Excel 文件后在“数据源”上传，处理结果再导出。';
  root.CreatorWebFeishu=function(){
    const fail=()=>{throw Error(message);};
    return {
      master:async action=>action==='config'?{url:'',saveDirectory:''}:fail(),
      feishu:async action=>action==='account'?{authenticated:false,message}:fail()
    };
  };
})(globalThis);
