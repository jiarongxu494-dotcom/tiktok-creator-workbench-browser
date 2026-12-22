'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const manifest=JSON.parse(read('browser-extension/manifest.json'));
const html=read('index.html');

assert.equal(manifest.manifest_version,3);
assert.ok(manifest.content_scripts[0].matches.includes('https://jiarongxu494-dotcom.github.io/tiktok-creator-workbench-browser/*'));
assert.ok(!JSON.stringify(manifest).includes('127.0.0.1'));
assert.ok(!JSON.stringify(manifest).includes('8786'));
assert.ok(!html.includes('/api/creator'));
assert.ok(!html.includes('/api/feishu'));
assert.ok(!html.includes('127.0.0.1'));
assert.ok(!html.includes('8786'));
assert.ok(html.includes('indexedDB'));
assert.ok(html.includes('creator-collect'));
assert.ok(html.includes('Authorization'));

for(const file of [
  'build_browser_workbench.cjs','src/browser-ai.js','browser-extension/background.js',
  'browser-extension/collector.js','browser-extension/workbench-link.js','browser-extension/popup.js'
])new vm.Script(read(file),{filename:file});

const scriptBodies=[...html.matchAll(/<script(?:[^>]*)>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).filter(s=>s.trim());
for(const [index,body] of scriptBodies.entries())new vm.Script(body,{filename:`index.html script ${index+1}`});

assert.ok(read('src/browser-ai.js').includes("fetch(base+(responses?'/responses':'/chat/completions')"));
assert.ok(read('src/browser-ai.js').includes('sessionStorage'));
assert.ok(!read('src/browser-ai.js').includes('CREATOR_CLOUD_URL'));
assert.ok(read('browser-extension/background.js').includes('requestId'));
assert.ok(read('browser-extension/background.js').includes('只读采集'));
console.log(`browser edition checks passed: ${scriptBodies.length} embedded scripts`);
