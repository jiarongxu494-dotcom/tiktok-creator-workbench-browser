(function(root){
  'use strict';
  const COLLECTOR_VERSION='1.1.3';
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  // This function is serialized by chrome.scripting. It deliberately reads only DOM.
  function readProfileSnapshot(){
    const parse=s=>{const m=String(s??'').replace(/,/g,'').trim().match(/^(\d+(?:\.\d+)?)\s*([KMB万亿])?$/i);return m?Math.round(Number(m[1])*({k:1e3,m:1e6,b:1e9,'万':1e4,'亿':1e8}[String(m[2]||'').toLowerCase()]||1)):null;};
    const visible=e=>!!e&&e.getClientRects().length>0;
    const handle=(document.querySelector('[data-e2e="user-subtitle"]')?.textContent||'').trim().replace(/^@/,'').toLowerCase();
    const text=(document.body?.innerText||'').slice(0,20000);
    const bioElement=document.querySelector('[data-e2e="user-bio"]'),bio=bioElement?.textContent||'';
    const profileLinks=[...document.querySelectorAll('[data-e2e="user-link"] a, a[data-e2e="user-link"], [data-e2e="user-bio"] a')].map(a=>a.href).filter(Boolean).slice(0,10);
    const contacts=[...bioElement?.querySelectorAll?.('a[href^="mailto:"]')||[]].map(link=>{try{return decodeURIComponent((link.getAttribute('href')||'').replace(/^mailto:/i,'').split('?')[0]);}catch{return '';}});
    // Self-contained equivalent of CreatorCore.publicEmails: this function runs in the page.
    const emails=[...new Set(([bio,...contacts].join(' ').slice(0,10000).match(/[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}/gi)||[]).filter(s=>s.length<=254).map(s=>s.toLowerCase()))].slice(0,10);
    const posts=[...document.querySelectorAll('[data-e2e="user-post-item"]')].map(e=>{
      const link=e.querySelector('a[href*="/video/"],a[href*="/photo/"]'),img=e.querySelector('img');
      return {url:link?.href?.split('?')[0],caption:(img?.alt||'').slice(0,1600),coverUrl:img?.currentSrc||img?.src||'',views:parse(e.querySelector('[data-e2e="video-views"]')?.textContent),pinned:/\bPinned\b|置顶/i.test(e.innerText||''),createdAt:null};
    }).filter(p=>p.url);
    const errorPage=/出错了[\s\S]{0,120}请稍后重试|Something went wrong[\s\S]{0,120}Try again|页面加载失败|网络错误/i.test(text);
    return {url:location.href,readyState:document.readyState||'complete',handle,followers:parse(document.querySelector('[data-e2e="followers-count"]')?.textContent),bio,emails,profileLinks,posts,
      challenge:[...document.querySelectorAll('#captcha_container,[id^="captcha-"]')].some(visible),
      unavailable:/Couldn't find this account|This account is private|账号不存在|此账号为私密账号|找不到此账号/i.test(text),
      login:/Log in to TikTok|Log in to see|登录\s*TikTok/i.test(text),errorPage};
  }
  // Retry the post-grid request using TikTok's own button, as a person would.
  // This function is serialized into the page, so all guards are self-contained.
  function clickProfileRetry(expectedHandle){
    const url=new URL(location.href);
    if(url.origin!=='https://www.tiktok.com'||url.pathname.replace(/\/$/,'').toLowerCase()!=='/@'+String(expectedHandle).toLowerCase())return {clicked:false};
    const error=/出错了[\s\S]{0,160}请稍后重试|Something went wrong[\s\S]{0,160}Try again|页面加载失败|网络错误/i;
    if(!error.test(document.body?.innerText||''))return {clicked:false};
    for(const button of document.querySelectorAll('button,[role="button"]')){
      const label=(button.innerText||button.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim();
      if(!/^(刷新|重试|重新加载|Refresh|Retry|Try again)$/i.test(label)||button.disabled||button.getAttribute('aria-disabled')==='true'||!button.getClientRects().length)continue;
      let region=button.parentElement;
      for(let depth=0;region&&depth<6;depth++,region=region.parentElement){
        const text=region.innerText||'';
        if(text.length<1400&&error.test(text)){button.click();return {clicked:true};}
      }
    }
    return {clicked:false};
  }
  function scrollProfile(){window.scrollBy(0,850);return true;}
  const isCoverUrl=value=>{try{const u=new URL(value);return u.protocol==='https:'&&['tiktokcdn.com','tiktokcdn-us.com','tiktokcdn-eu.com'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d));}catch{return false;}};
  class Runner{
    constructor({chrome,fetchImpl=null,baseUrl='https://www.tiktok.com',sleep=delay,now=Date.now,waitAttempts=40,scrolls=12,pageRetries=4,retryDelay=3000,refreshWaitMs=5000,errorWaitMs=6000,thumbnail=null}){
      // Edge's WorkerGlobalScope fetch requires its original global receiver.
      // Keep the wrapper inside the worker instead of storing bare `fetch`.
      const workerFetch=globalThis.fetch?.bind(globalThis);
      if(!fetchImpl&&!workerFetch)throw Error('当前浏览器不支持后台网络请求');
      this.thumbnail=thumbnail;this.chrome=chrome;this.fetch=fetchImpl||workerFetch;this.base=baseUrl;this.sleep=sleep;this.now=now;this.waitAttempts=waitAttempts;this.scrolls=scrolls;this.pageRetries=Math.max(1,Math.min(4,pageRetries));this.retryDelay=retryDelay;this.refreshWaitMs=refreshWaitMs;this.errorWaitMs=errorWaitMs;this.instanceId='';this.tabId=null;this.initializing=null;this.running=null;
    }
    async init(){if(!this.initializing)this.initializing=(async()=>{const v=await this.chrome.storage.local.get(['instanceId','collectorTabId']);this.instanceId=v.instanceId||crypto.randomUUID();this.tabId=v.collectorTabId??null;await this.chrome.storage.local.set({instanceId:this.instanceId});})();return this.initializing;}
    async api(route,data={}){await this.init();const r=await this.fetch(this.base+'/__unused__/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Workbench-Client':'tiktok-creator-workbench'},body:JSON.stringify({...data,instanceId:this.instanceId}),signal:AbortSignal.timeout(15000)});let body;try{body=await r.json();}catch{throw Error('工作台返回内容异常');}if(!r.ok||!body.ok)throw Error(body.message||'工作台连接失败');return body.result;}
    async connect(){const browserName=typeof navigator!=='undefined'&&/Edg\//.test(navigator.userAgent)?'Microsoft Edge':'Google Chrome';const state=await this.api('ping',{name:browserName+' · v'+COLLECTOR_VERSION});await this.chrome.storage.local.set({connected:state.connected,lastError:state.message||'',lastSeen:Date.now(),collectorVersion:COLLECTOR_VERSION});return {...state,collectorVersion:COLLECTOR_VERSION};}
    wake(){if(!this.running)this.running=this.run().catch(async e=>{await this.chrome.storage.local.set({connected:false,lastError:e.message,lastSeen:Date.now()});}).finally(()=>{this.running=null;});return this.running;}
    async run(){let state=await this.connect();while(state.connected&&['running','pausing','stopping'].includes(state.jobState)){
      const task=await this.api('task');if(task){try{const evidence=await this.collect(task);await this.api('evidence',{requestId:task.requestId,evidence});}catch(e){if(!e.stale){try{await this.api('evidence',{requestId:task.requestId,error:e.message,pauseBatch:e.pauseBatch!==false});}catch{/* A stopped task cannot accept an old response. */}}}}
      else await this.sleep(650);
      state=await this.connect();
    }}
    async current(task){const next=await this.api('task');if(next?.requestId!==task.requestId)throw Object.assign(Error('任务已停止或已变更'),{stale:true});}
    async phase(task,phase){await this.current(task);await this.api('progress',{requestId:task.requestId,phase});}
    async open(task,{reloadSame=false}={}){
      if(!/^[a-z0-9_.]{1,64}$/.test(task.handle)||task.url!==`https://www.tiktok.com/@${task.handle}`)throw Error('工作台主页地址无效');
      let tab;if(this.tabId!=null){try{tab=await this.chrome.tabs.get(this.tabId);if(!/^https:\/\/www\.tiktok\.com\//.test(tab.url||'')){tab=null;this.tabId=null;}}catch{this.tabId=null;}}
      const startedAt=this.now();let method='打开主页';
      if(tab){
        if(tab.url!==task.url)await this.chrome.tabs.update(this.tabId,{url:task.url});
        else if(reloadSame){
          await this.current(task);
          const retry=await this.execute(clickProfileRetry,[task.handle]).catch(()=>({clicked:false}));
          if(retry?.clicked){method='页面内刷新';await this.phase(task,'已点击页面内“刷新”，等待作品恢复');}
          else if(this.chrome.tabs.reload){method='浏览器刷新';await this.phase(task,'页面内刷新按钮不可用，重新加载主页');await this.chrome.tabs.reload(this.tabId,{bypassCache:false});}
        }
      }
      else{tab=await this.chrome.tabs.create({url:task.url,active:false});this.tabId=tab.id;await this.chrome.storage.local.set({collectorTabId:this.tabId});}
      await this.sleep(reloadSame?this.refreshWaitMs:1500);
      await this.current(task);return {startedAt,method};
    }
    async execute(func,args=[]){const values=await this.chrome.scripting.executeScript({target:{tabId:this.tabId},func,args});return values?.[0]?.result;}
    async collect(task){
      let lastError;
      for(let attempt=1;attempt<=this.pageRetries;attempt++){
        try{const evidence=await this.collectAttempt(task,attempt>1);return task.expectedPosts?.length?await this.supplementExpected(task,evidence):evidence;}catch(e){
          if(e.stale||e.pauseBatch===false||e.requiresInteraction)throw e;lastError=e;
          if(attempt===this.pageRetries)throw Object.assign(Error(`主页加载失败（已刷新 ${attempt-1} 次）：${e.message}。下次点击 AI 判断会重新尝试。`),{pauseBatch:!e.retryProfile});
          await this.phase(task,`主页暂未恢复，稍后点击页面内“刷新”（${attempt}/${this.pageRetries-1}）`);
          await this.sleep(this.retryDelay);
        }
      }
      throw lastError||Error('主页读取失败');
    }
    async collectAttempt(task,reloadSame=false){
      await this.phase(task,reloadSame?'准备恢复作品列表':'自动打开达人主页');const opened=await this.open(task,{reloadSame});
      const posts=new Map();let profile=null,stable=0,lastSize=-1,errorReads=0,reportedLoad=false;
      const merge=p=>{if(!p)return;if(p.url){const url=new URL(p.url);if(url.origin!=='https://www.tiktok.com'||url.pathname.replace(/\/$/,'').toLowerCase()!=='/@'+task.handle)return;}if(p.handle&&p.handle!==task.handle)return;profile={...p,handle:p.handle||profile?.handle||'',followers:p.followers??profile?.followers??null,bio:p.bio||profile?.bio||'',emails:[...new Set([...(profile?.emails||[]),...(p.emails||[])])].slice(0,10)};if(p.errorPage)return;for(const post of p.posts||[]){const match=String(post.url||'').match(/^https:\/\/www\.tiktok\.com\/@([a-z0-9_.]+)\/(video|photo)\/(\d+)$/i);if(match&&match[1].toLowerCase()===task.handle){const old=posts.get(match[3]);posts.set(match[3],{...post,views:post.views??old?.views??null,caption:post.caption||old?.caption||'',coverUrl:post.coverUrl||old?.coverUrl||''});}}};
      await this.phase(task,'等待作品列表加载');
      for(let i=0;i<this.waitAttempts;i++){
        await this.current(task);try{merge(await this.execute(readProfileSnapshot));}catch(e){if(i===this.waitAttempts-1)throw Error('无法读取 TikTok 页面，请检查浏览器与网站权限');await this.sleep(750);continue;}
        if(profile?.challenge)throw Object.assign(Error('TikTok 要求验证；请在连接浏览器的 TikTok 标签页处理后重试'),{pauseBatch:true,requiresInteraction:true});
        if(profile?.unavailable)throw Object.assign(Error('该主页不存在或不公开，暂不能判断'),{pauseBatch:false});
        if(profile?.login&&!profile.errorPage&&!posts.size)throw Object.assign(Error('该达人需要登录 TikTok 才能查看，已跳过；下次 AI 判断会重新尝试'),{pauseBatch:false});
        if(profile?.errorPage){
          if(errorReads===0)await this.phase(task,reloadSame?'刷新后仍显示“出错了”，等待页面恢复':'主页显示“出错了”，准备重试');
          // A refreshed grid gets the full polling window after the minimum wait.
          // Error text disappearing alone is not evidence that posts have loaded.
          if(!reloadSame&&profile.readyState!=='loading'&&errorReads*750>=this.errorWaitMs)throw Object.assign(Error('TikTok 主页返回“出错了，请稍后重试”'),{retryProfile:true});
          errorReads++;stable=0;lastSize=-1;await this.sleep(750);continue;
        }
        if(errorReads){await this.phase(task,'“出错了”已消失，继续等待作品内容出现');errorReads=0;}
        if(posts.size&&!reportedLoad){reportedLoad=true;await this.phase(task,`作品已加载（${opened.method}后 ${((this.now()-opened.startedAt)/1000).toFixed(1)} 秒）`);}
        stable=posts.size===lastSize?stable+1:0;lastSize=posts.size;
        if(posts.size>=12&&i>=1||posts.size>0&&stable>=3)break;
        await this.sleep(750);
      }
      if(profile?.errorPage||!posts.size)throw Object.assign(Error(profile?.errorPage?'TikTok 主页仍显示“出错了，请稍后重试”':'未读取到作品；请检查连接浏览器的 TikTok 页面是否正常加载'),{retryProfile:true});
      if(profile.handle&&profile.handle!==task.handle)throw Error('主页账号与当前任务不一致，已停止采集');
      for(let i=0;i<this.scrolls&&[...posts.values()].filter(p=>p.kind==='video'&&!p.pinned).length<30;i++){await this.phase(task,`正在读取作品 ${posts.size} / 30`);await this.execute(scrollProfile);await this.sleep(650);await this.current(task);const snapshot=await this.execute(readProfileSnapshot);if(snapshot?.handle&&snapshot.handle!==task.handle)throw Error('采集过程中主页账号发生变化，未保存混合页面证据');if(snapshot?.challenge)throw Object.assign(Error('TikTok 要求验证；请在连接浏览器的 TikTok 标签页处理后重试'),{pauseBatch:true,requiresInteraction:true});if(snapshot?.errorPage)throw Object.assign(Error('作品列表再次显示“出错了，请稍后重试”'),{retryProfile:true});if(snapshot?.login&&!snapshot.posts?.length)throw Object.assign(Error('该达人需要登录 TikTok 才能查看，已跳过；下次 AI 判断会重新尝试'),{pauseBatch:false});merge(snapshot);}
      if(profile.handle&&profile.handle!==task.handle)throw Error('采集过程中主页账号发生变化，未保存混合页面证据');
      const selected=[...posts.values()].slice(0,40),images=[];
      const covers=selected.filter(p=>isCoverUrl(p.coverUrl));
      if(covers.length)await this.phase(task,'正在读取作品缩略图');
      let cursor=0;const work=async()=>{while(cursor<covers.length){const p=covers[cursor++];await this.current(task);try{const dataUrl=await this.cover(p.coverUrl);if(dataUrl)p.thumbnail=dataUrl;}catch{/* Leave unavailable covers empty. */}}};await Promise.all([work(),work(),work()]);
      for(const p of selected.filter(p=>p.thumbnail).filter((_,i)=>i%2===0).slice(0,6))images.push({label:p.caption.slice(0,70)||'作品封面',dataUrl:p.thumbnail});
      await this.current(task);return {handle:task.handle,followers:profile.followers??null,bio:profile.bio||'',emails:profile.emails||[],profileLinks:profile.profileLinks||[],posts:selected.map(({coverUrl,...post})=>post),images};
    }
    async supplementExpected(task,evidence){
      const current=new Map(evidence.posts.map(p=>[String(p.id||p.url.match(/\d+$/)?.[0]),p])),expected=task.expectedPosts.slice(0,40).map(p=>({...p,pinned:!!p.pinned,views:p.views??null}));let cursor=0,done=0;
      const work=async()=>{while(cursor<expected.length){const p=expected[cursor++],id=p.url?.match(/\d+$/)?.[0];if(!id||!p.url.startsWith(task.url+'/'))throw Error('待补图作品不属于当前达人');await this.current(task);p.thumbnail=current.get(id)?.thumbnail||p.thumbnail||'';
        if(!p.thumbnail){try{const response=await this.fetch('https://www.tiktok.com/oembed?url='+encodeURIComponent(p.url),{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(7000)});if(response.ok){const info=await response.json();if(isCoverUrl(info.thumbnail_url))p.thumbnail=await this.cover(info.thumbnail_url)||'';}p.coverStatus=p.thumbnail?'available':'作品封面不可用，请稍后重试';}catch{p.coverStatus='封面读取失败，请稍后重试';}}
        done++;await this.phase(task,'补齐原采集作品缩略图 '+done+' / '+expected.length);
      }};await Promise.all([work(),work(),work()]);return {...evidence,posts:expected};
    }
    async cover(url){
      if(!isCoverUrl(url))return null;if(this.thumbnail)return this.thumbnail(url);
      const r=await this.fetch(url,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(7000)});if(!r.ok||!/^image\//i.test(r.headers.get('content-type')||''))return null;
      const blob=await r.blob();if(blob.size>8e6)return null;const image=await createImageBitmap(blob);try{const scale=Math.min(1,180/image.width,240/image.height),canvas=new OffscreenCanvas(Math.max(1,Math.round(image.width*scale)),Math.max(1,Math.round(image.height*scale)));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);const jpg=await canvas.convertToBlob({type:'image/jpeg',quality:.55}),bytes=new Uint8Array(await jpg.arrayBuffer());if(bytes.length>700000)return null;let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return 'data:image/jpeg;base64,'+btoa(raw);}finally{image.close();}
    }
  }
  const api={Runner,readProfileSnapshot,clickProfileRetry,scrollProfile,isCoverUrl};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.TopdonBrowser=api;
})(globalThis);

