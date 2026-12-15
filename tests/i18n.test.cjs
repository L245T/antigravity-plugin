'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const catalogs=require('../common/locales.json');
const script=fs.readFileSync(path.join(__dirname,'../common/i18n.js'),'utf8');
function element(){const attributes=new Map();return {textContent:'',value:'unsaved input',getAttribute:key=>attributes.get(key)??null,setAttribute:(key,value)=>attributes.set(key,value)};}
async function fixture(lang='en',browser=''){
 const html=element();if(lang!==null)html.setAttribute('lang',lang);
 const callbacks=[];
 const context={__AGPA_TRANSLATIONS__:catalogs,document:{documentElement:html,body:element(),querySelectorAll:()=>[]},navigator:{language:browser,languages:browser?[browser]:[]},queueMicrotask,WeakRef,MutationObserver:class{constructor(fn){callbacks.push(fn)}observe(){}disconnect(){}},window:{addEventListener(){},removeEventListener(){}}};
 vm.createContext(context);vm.runInContext(script,context);
 return {api:context.__AGPAI18n,async language(value){html.setAttribute('lang',value);callbacks[0]();await new Promise(setImmediate)}};
}
test('every supported language has all interface strings, icon names and matching placeholders',()=>{
 assert.deepEqual(Object.keys(catalogs).sort(),['de','en','es','fr','it','ja','zh','zh-TW']);
 for(const [language,catalog]of Object.entries(catalogs)){
  assert.deepEqual(Object.keys(catalog).sort(),['icons','strings'],language);
  assert.deepEqual(Object.keys(catalog.strings).sort(),Object.keys(catalogs.en.strings).sort(),language);
  assert.deepEqual(Object.keys(catalog.icons).sort(),Object.keys(catalogs.en.icons).sort(),language);
  for(const [key,value]of Object.entries(catalog.strings)){
   assert.ok(value.trim(),`${language}: ${key}`);
   assert.deepEqual(value.match(/\{\w+\}/g)?.sort()||[],key.match(/\{\w+\}/g)?.sort()||[],`${language}: ${key}`);
  }
 }
});
test('system display language takes priority in system mode, with Simplified/Traditional Chinese and explicit overrides',async()=>{
 const zhSys=await fixture('en','zh-CN');assert.equal(zhSys.api.language,'zh');assert.equal(zhSys.api.t('Language'),'语言');
 const twSys=await fixture('en','zh-Hant-TW');assert.equal(twSys.api.language,'zh-TW');assert.equal(twSys.api.t('Language'),'語言');
 const hkSys=await fixture('en','zh-HK');assert.equal(hkSys.api.language,'zh-TW');assert.equal(hkSys.api.t('Accessibility'),'輔助使用');
 twSys.api.setPreference('en');assert.equal(twSys.api.language,'en');assert.equal(twSys.api.t('Language'),'Language');
 twSys.api.setPreference('zh');assert.equal(twSys.api.language,'zh');assert.equal(twSys.api.t('Accessibility'),'辅助功能');
 twSys.api.setPreference('system');assert.equal(twSys.api.language,'zh-TW');
 const enSysItDoc=await fixture('it','en-US');assert.equal(enSysItDoc.api.language,'it');assert.equal(enSysItDoc.api.t('Save'),'Salva');
 await enSysItDoc.language('de');assert.equal(enSysItDoc.api.language,'de');assert.equal(enSysItDoc.api.t('Save'),'Speichern');
 const f=await fixture('it-IT','');assert.equal(f.api.t('Save'),'Salva');
 await f.language('fr_CA');assert.equal(f.api.t('Save'),'Enregistrer');
 await f.language('zh-Hans-CN');assert.equal(f.api.t('Save'),'保存');
 await f.language('zh-TW');assert.equal(f.api.t('Save'),'儲存');
 await f.language('ja-JP');assert.equal(f.api.t('Save'),'保存');
 await f.language('pt-BR');assert.equal(f.api.t('Save'),'Save');
 assert.equal((await fixture(null,'pt-BR')).api.t('Save'),'Save');
 assert.equal((await fixture('', '')).api.t('Save'),'Save');
});
test('a language change updates open controls and attributes without replacing inputs or losing their draft',async()=>{
 const f=await fixture();const heading=element(),search=element(),status=element();
 f.api.set(heading,'Edit project');f.api.attrs(search,{placeholder:'Search icons','aria-label':'Search icons'});
 f.api.set(status,'Could not load Gemini ({code}). Try Reload or open in browser.',{code:-105});
 await f.language('it');assert.equal(heading.textContent,'Modifica progetto');assert.equal(search.getAttribute('placeholder'),'Cerca icone');assert.equal(search.value,'unsaved input');assert.match(status.textContent,/\(-105\)/);
 await f.language('de');assert.equal(heading.textContent,'Projekt bearbeiten');assert.equal(search.getAttribute('aria-label'),'Symbole suchen');
});
test('icon tooltips and search names follow the language and retain stable identifiers',async()=>{
 const f=await fixture('en');const icon=element();
 f.api.set(icon,'Icon {name}',{name:()=>f.api.iconName('folder')},'aria-label');
 await f.language('fr');assert.equal(icon.getAttribute('aria-label'),'Icône Dossier');assert.equal(f.api.iconName('folder'),'Dossier');
 await f.language('ja');assert.equal(f.api.iconName('folder'),'フォルダー');
});
test('refreshing catalogs after a helper update keeps the live translator and input state',async()=>{
 const f=await fixture('it'),button=element();f.api.set(button,'Save');
 const next=JSON.parse(JSON.stringify(catalogs));next.it.strings.Save='Salva aggiornato';f.api.setCatalogs(next);
 assert.equal(button.textContent,'Salva aggiornato');assert.equal(button.value,'unsaved input');await f.language('de');assert.equal(button.textContent,'Speichern');
});
test('native-i18n translates native UI chrome for zh and zh-TW, skips user content, and restores English cleanly',()=>{
 const nativeCatalogs=require('../common/native-locales.json');
 assert.deepEqual(Object.keys(nativeCatalogs.zh).sort(),Object.keys(nativeCatalogs['zh-TW']).sort());
 const nativeScript=fs.readFileSync(path.join(__dirname,'../common/native-i18n.js'),'utf8');
 const makeText=(value,skip=false)=>({nodeValue:value,parentElement:{closest:sel=>skip&&sel.includes('conversation-row-sidebar')?{}:null}});
 const navText=makeText('New Conversation'),planText=makeText('Your plan: Google AI Ultra'),userText=makeText('New Conversation',true);
 const nodes=[navText,planText,userText];
 let listener=()=>{},lang='zh';
 const context={
  __AGPA_NATIVE_TRANSLATIONS__:nativeCatalogs,
  __AGPAI18n:{get language(){return lang;},subscribe(fn){listener=fn;return()=>{};}},
  NodeFilter:{SHOW_TEXT:4},
  WeakRef,
  queueMicrotask,
  MutationObserver:class{observe(){}disconnect(){}},
  document:{
   body:{},
   querySelectorAll:()=>[{closest:()=>null}],
   createTreeWalker:()=>{let i=0;return{nextNode:()=>nodes[i++]||null};},
  },
 };
 vm.createContext(context);vm.runInContext(nativeScript,context);
 assert.equal(navText.nodeValue,'新建对话');
 assert.equal(planText.nodeValue,'当前方案：Google AI Ultra');
 assert.equal(userText.nodeValue,'New Conversation');
 lang='zh-TW';listener();
 assert.equal(navText.nodeValue,'新增對話');
 assert.equal(planText.nodeValue,'目前方案：Google AI Ultra');
 lang='en';listener();
 assert.equal(navText.nodeValue,'New Conversation');
 assert.equal(planText.nodeValue,'Your plan: Google AI Ultra');
});
test('native-i18n translates newly inserted tooltip popups synchronously without waiting for debounce timer',()=>{
 const nativeCatalogs=require('../common/native-locales.json');
 const nativeScript=fs.readFileSync(path.join(__dirname,'../common/native-i18n.js'),'utf8');
 let observerCb=null,scheduledTimers=0;
 const tooltipText={nodeValue:'Permissions cannot be changed while the agent is running',parentElement:{closest:sel=>sel.includes('[role=tooltip]')?{}:null}};
 const tooltipEl={nodeType:1,matches:sel=>sel.includes('[role=tooltip]'),closest:sel=>sel.includes('[role=tooltip]')?{}:null,querySelectorAll:()=>[]};
 const context={
  __AGPA_NATIVE_TRANSLATIONS__:nativeCatalogs,
  __AGPAI18n:{get language(){return 'zh';},subscribe:()=>()=>{}},
  NodeFilter:{SHOW_TEXT:4},
  WeakRef,
  setTimeout:()=>{scheduledTimers++;return 1;},
  clearTimeout:()=>{},
  MutationObserver:class{constructor(cb){observerCb=cb;}observe(){}disconnect(){}},
  document:{
   body:{},
   querySelectorAll:()=>[],
   createTreeWalker:root=>{let i=0;const list=root===tooltipEl?[tooltipText]:[];return{nextNode:()=>list[i++]||null};},
  },
 };
 vm.createContext(context);vm.runInContext(nativeScript,context);
 observerCb([{type:'childList',target:{nodeType:1,closest:()=>null},addedNodes:[tooltipEl]}]);
 assert.equal(tooltipText.nodeValue,'Agent运行时无法更改权限');
 assert.equal(scheduledTimers,0);
 context.__AGPANativeI18n.destroy();
});
test('zh and zh-TW catalogs omit unnecessary CJK-Latin/digit spaces and keep developer terms and Taiwan zh-TW phrasing',()=>{
 const nativeCatalogs=require('../common/native-locales.json');
 const cjkSpace=/[\u4e00-\u9fff] [A-Za-z0-9{/\\~@#%]|[A-Za-z0-9}%] [\u4e00-\u9fff]/;
 for(const [label,entries]of [
  ['locales.zh',catalogs.zh.strings],
  ['locales.zh-TW',catalogs['zh-TW'].strings],
  ['native.zh',nativeCatalogs.zh],
  ['native.zh-TW',nativeCatalogs['zh-TW']],
 ]){
  for(const [k,v]of Object.entries(entries)){
   assert.ok(!cjkSpace.test(v),`${label} unnecessary space in ${k}: ${v}`);
  }
 }
 assert.equal(nativeCatalogs.zh.Hooks,'Hooks');
 assert.equal(nativeCatalogs['zh-TW'].Hooks,'Hooks');
 assert.equal(nativeCatalogs.zh.Skills,'Skills');
 assert.equal(nativeCatalogs['zh-TW'].Skills,'Skills');
 assert.equal(nativeCatalogs['zh-TW'].Shortcuts,'快速鍵');
 assert.equal(catalogs['zh-TW'].strings['Computer use'],'電腦操作');
 assert.equal(catalogs['zh-TW'].strings['Context window'],'上下文視窗');
 assert.equal(catalogs['zh-TW'].strings.Save,'儲存');
 assert.equal(catalogs.zh.strings['View Usage'],'查看用量');
 assert.equal(catalogs['zh-TW'].strings['View Usage'],'查看用量');
});
test('native-i18n localizes main-pane step summaries, diff bar, timestamps, placeholders, and General/Application settings safely',()=>{
 const nativeCatalogs=require('../common/native-locales.json');
 const nativeScript=fs.readFileSync(path.join(__dirname,'../common/native-i18n.js'),'utf8');
 const makeNode=(value,{button=false,prose=false,chrome=false}={})=>({
  nodeValue:value,
  parentElement:{
   closest(sel){
    if(chrome&&sel.includes('sidebar-split'))return {};
    if(button&&sel.includes('button'))return {};
    if(prose&&sel.includes('.prose'))return {};
    return null;
   },
  },
 });
 const chromeNodes=[
  makeNode('Prevent sleep',{chrome:true}),
  makeNode('Interface Layout',{chrome:true}),
  makeNode('Knowledge Work',{chrome:true}),
  makeNode('Learn more.',{chrome:true}),
 ];
 const mainNodes=[
  makeNode('5 files changed'),
  makeNode('Review',{button:true}),
  makeNode('5m ago'),
  makeNode('Worked for 6m'),
  makeNode('4/4 steps'),
  makeNode('Explored files, ran commands, edited files'),
  makeNode('Review',{prose:true}),
  makeNode('3/4 steps · 1 failed · 1 skipped'),
  makeNode('Explored artifacts, ran command, edited file'),
 ];
 const attrs=new Map([['placeholder','Ask anything, @ to mention, / for actions']]);
 const composer={closest:()=>null,getAttribute:k=>attrs.get(k)??null,setAttribute:(k,v)=>attrs.set(k,v)};
 let listener=()=>{},lang='zh';
 const context={
  __AGPA_NATIVE_TRANSLATIONS__:nativeCatalogs,
  __AGPAI18n:{get language(){return lang;},subscribe(fn){listener=fn;return()=>{};}},
  NodeFilter:{SHOW_TEXT:4},
  WeakRef,
  setTimeout,
  clearTimeout,
  MutationObserver:class{observe(){}disconnect(){}},
  document:{
   body:{nodeType:1},
   querySelectorAll(sel){
    if(sel.includes('placeholder'))return [composer];
    return [{closest:()=>null}];
   },
   createTreeWalker(root){
    const list=root===context.document.body?mainNodes:chromeNodes;
    let i=0;
    return {nextNode:()=>list[i++]||null};
   },
  },
 };
 vm.createContext(context);vm.runInContext(nativeScript,context);
 assert.equal(chromeNodes[0].nodeValue,'防止休眠');
 assert.equal(chromeNodes[1].nodeValue,'界面布局');
 assert.equal(chromeNodes[2].nodeValue,'知识工作');
 assert.equal(chromeNodes[3].nodeValue,'了解更多。');
 assert.equal(mainNodes[0].nodeValue,'已修改5个文件');
 assert.equal(mainNodes[1].nodeValue,'审查');
 assert.equal(mainNodes[2].nodeValue,'5分钟前');
 assert.equal(mainNodes[3].nodeValue,'耗时6分钟');
 assert.equal(mainNodes[4].nodeValue,'4/4步');
 assert.equal(mainNodes[5].nodeValue,'浏览文件、运行命令、编辑文件');
 assert.equal(mainNodes[6].nodeValue,'Review');
 assert.equal(mainNodes[7].nodeValue,'3/4步 · 1项失败 · 1项跳过');
 assert.equal(mainNodes[8].nodeValue,'浏览产物、运行命令、编辑文件');
 assert.equal(composer.getAttribute('placeholder'),'随便问点什么，输入@引用内容，输入/执行命令');

 lang='zh-TW';listener();
 assert.equal(chromeNodes[1].nodeValue,'介面版面配置');
 assert.equal(mainNodes[0].nodeValue,'已變更5個檔案');
 assert.equal(mainNodes[1].nodeValue,'檢視變更');
 assert.equal(mainNodes[2].nodeValue,'5分鐘前');
 assert.equal(mainNodes[3].nodeValue,'耗時6分鐘');
 assert.equal(mainNodes[4].nodeValue,'4/4步驟');
 assert.equal(mainNodes[5].nodeValue,'瀏覽檔案、執行指令、編輯檔案');
 assert.equal(mainNodes[7].nodeValue,'3/4步驟 · 1項失敗 · 1項略過');
 assert.equal(mainNodes[8].nodeValue,'瀏覽成品、執行指令、編輯檔案');
 assert.equal(composer.getAttribute('placeholder'),'輸入任何問題，輸入@提及內容，輸入/執行動作');

 lang='en';listener();
 assert.equal(mainNodes[0].nodeValue,'5 files changed');
 assert.equal(mainNodes[5].nodeValue,'Explored files, ran commands, edited files');
 assert.equal(composer.getAttribute('placeholder'),'Ask anything, @ to mention, / for actions');
});
test('native-i18n translates step actions, live thinking timers synchronously, Base UI tooltips, and model panel chrome safely',()=>{
 const nativeCatalogs=require('../common/native-locales.json');
 const nativeScript=fs.readFileSync(path.join(__dirname,'../common/native-i18n.js'),'utf8');
 let observerCb=null,scheduledTimers=0;
 const makeNode=(value,{sidebarSplit=false,popup=false,prose=false,modelPanel=false,menuItem=false}={})=>({
  nodeValue:value,
  parentElement:{
   closest(sel){
    if(prose&&sel.includes('.prose'))return {};
    if(popup&&(sel.includes('[data-tooltip-popup]')||sel.includes('[data-preview-card-popup]')))return {};
    if(sidebarSplit&&sel.includes('sidebar-split'))return {};
    if(modelPanel&&sel.includes('model-selector-panel'))return {};
    if(menuItem&&sel.includes('[role=menuitem]'))return {};
    return null;
   },
  },
 });
 const thinkingNode=makeNode('Thinking for 1s',{sidebarSplit:true});
 const stepNodes=[
  makeNode('Searched iOS 26 spring physics',{sidebarSplit:true}),
  makeNode('Edited',{sidebarSplit:true}),
  makeNode('Analyzed model-controls.js',{sidebarSplit:true}),
  makeNode('Ran npm test',{sidebarSplit:true}),
  makeNode('· Exited with code 128',{sidebarSplit:true}),
  thinkingNode,
  makeNode('Working for 2m 5s',{sidebarSplit:true}),
  makeNode('Searched iOS 26 in prose',{sidebarSplit:true,prose:true}),
  makeNode('Select Model',{popup:true}),
  makeNode('Outside of Project',{popup:true}),
  makeNode('Updated 20:37',{popup:true}),
  makeNode('Mark Unread',{popup:true}),
  makeNode('Split Right',{popup:true}),
  makeNode('Model',{modelPanel:true}),
  makeNode('Upgrade',{modelPanel:true}),
  makeNode('Gemini 4 Neon',{modelPanel:true,menuItem:true}),
  makeNode('For speed and efficiency in execution tasks',{modelPanel:true,popup:true}),
  makeNode('For your hardest, long-horizon tasks',{modelPanel:true,popup:true}),
  makeNode('Quote',{popup:true}),
  makeNode('Side Question',{popup:true}),
  makeNode('Queued Messages',{sidebarSplit:true}),
  makeNode('Sends after agent finishes working',{sidebarSplit:true}),
  makeNode('Conversation Name',{popup:true}),
  makeNode('Conversation ID',{popup:true}),
  makeNode('Display Options',{popup:true}),
  makeNode('Group By',{popup:true}),
  makeNode('Sort Conversations',{popup:true}),
  makeNode('Archived Only',{popup:true}),
  makeNode('Manage Antigravity app settings.',{sidebarSplit:true}),
  makeNode('Advanced Settings',{sidebarSplit:true}),
  makeNode('核查商业收入表 finished',{step:true}),
  makeNode('Parse workbook failed',{step:true}),
  makeNode('Build task timed out',{step:true}),
 ];
 let lang='zh';
 const context={
  __AGPA_NATIVE_TRANSLATIONS__:nativeCatalogs,
  __AGPAI18n:{get language(){return lang;},subscribe:()=>()=>{}},
  NodeFilter:{SHOW_TEXT:4},
  WeakRef,
  setTimeout:()=>{scheduledTimers++;return 1;},
  clearTimeout:()=>{},
  MutationObserver:class{constructor(cb){observerCb=cb;}observe(){}disconnect(){}},
  document:{
   body:{nodeType:1},
   querySelectorAll:sel=>sel.includes('placeholder')?[]:[{closest:()=>null}],
   createTreeWalker:()=>{let i=0;return{nextNode:()=>stepNodes[i++]||null};},
  },
 };
 vm.createContext(context);vm.runInContext(nativeScript,context);
 assert.equal(stepNodes[0].nodeValue,'已搜索iOS 26 spring physics');
 assert.equal(stepNodes[1].nodeValue,'已编辑');
 assert.equal(stepNodes[2].nodeValue,'已分析model-controls.js');
 assert.equal(stepNodes[3].nodeValue,'已运行npm test');
 assert.equal(stepNodes[4].nodeValue,'· 退出码128');
 assert.equal(thinkingNode.nodeValue,'思考中1秒');
 assert.equal(stepNodes[6].nodeValue,'处理中2分5秒');
 assert.equal(stepNodes[7].nodeValue,'Searched iOS 26 in prose');
 assert.equal(stepNodes[8].nodeValue,'选择模型');
 assert.equal(stepNodes[9].nodeValue,'未归属项目');
 assert.equal(stepNodes[10].nodeValue,'更新于20:37');
 assert.equal(stepNodes[11].nodeValue,'标为未读');
 assert.equal(stepNodes[12].nodeValue,'向右分屏');
 assert.equal(stepNodes[13].nodeValue,'模型');
 assert.equal(stepNodes[14].nodeValue,'升级');
 assert.equal(stepNodes[15].nodeValue,'Gemini 4 Neon');
 assert.equal(stepNodes[16].nodeValue,'专为高速高效的执行任务打造');
 assert.equal(stepNodes[17].nodeValue,'应对最复杂、长周期的深度任务');
 assert.equal(stepNodes[18].nodeValue,'引用');
 assert.equal(stepNodes[19].nodeValue,'侧边提问');
 assert.equal(stepNodes[20].nodeValue,'排队消息');
 assert.equal(stepNodes[21].nodeValue,'将在Agent完成当前任务后发送');
 assert.equal(stepNodes[22].nodeValue,'对话名称');
 assert.equal(stepNodes[23].nodeValue,'对话ID');
 assert.equal(stepNodes[24].nodeValue,'显示选项');
 assert.equal(stepNodes[25].nodeValue,'分组方式');
 assert.equal(stepNodes[26].nodeValue,'对话排序');
 assert.equal(stepNodes[27].nodeValue,'仅已归档');
 assert.equal(stepNodes[28].nodeValue,'管理Antigravity应用设置。');
 assert.equal(stepNodes[29].nodeValue,'高级设置');
 assert.equal(stepNodes[30].nodeValue,'核查商业收入表已完成');
 assert.equal(stepNodes[31].nodeValue,'Parse workbook已失败');
 assert.equal(stepNodes[32].nodeValue,'Build task已超时');

 // Live timer tick via characterData must translate synchronously with zero debounce
 thinkingNode.nodeValue='Thinking for 2s';
 observerCb([{type:'characterData',target:thinkingNode}]);
 assert.equal(thinkingNode.nodeValue,'思考中2秒');
 assert.equal(scheduledTimers,0);
 context.__AGPANativeI18n.destroy();
});

test('native-i18n preserves Medium on Settings model effort pickers while translating standalone Medium', () => {
 const nativeScript=fs.readFileSync(path.join(__dirname,'..','common','native-i18n.js'),'utf8');
 const nativeCatalogs=JSON.parse(fs.readFileSync(path.join(__dirname,'..','common','native-locales.json'),'utf8'));
 const dialog={nodeType:1,closest:sel=>sel.includes('[role=dialog]')?dialog:null};
 const makeButtonText=(fullText,text)=>{
  const btn={
   textContent:fullText,
   closest:sel=>{
    if(sel.includes('[role=dialog]'))return dialog;
    if(sel.includes('button'))return btn;
    return null;
   },
  };
  const span={
   closest:sel=>{
    if(sel.includes('[role=dialog]'))return dialog;
    if(sel.includes('button'))return btn;
    return null;
   },
  };
  return {nodeType:3,nodeValue:text,parentElement:span};
 };
 const nodes=[
  makeButtonText('Gemini 4 Neon Medium','Medium'),
  makeButtonText('Medium','Medium'),
  {nodeType:3,nodeValue:'You have used some of your weekly limit, it will fully refresh in 6 days, 1 hour.',parentElement:dialog},
  {nodeType:3,nodeValue:'Weekly Limit Remaining',parentElement:dialog},
 ];
 const context={
  __AGPA_NATIVE_TRANSLATIONS__:nativeCatalogs,
  __AGPAI18n:{get language(){return 'zh';},subscribe:()=>()=>{}},
  NodeFilter:{SHOW_TEXT:4},
  WeakRef,
  setTimeout:()=>1,
  clearTimeout:()=>{},
  MutationObserver:class{observe(){}disconnect(){}},
  document:{
   body:{nodeType:1},
   querySelectorAll:sel=>sel.includes('placeholder')?[]:[dialog],
   createTreeWalker:()=>{let i=0;return{nextNode:()=>nodes[i++]||null};},
  },
 };
 vm.createContext(context);vm.runInContext(nativeScript,context);
 assert.equal(nodes[0].nodeValue,'Medium');
 assert.equal(nodes[1].nodeValue,'中');
 assert.equal(nodes[2].nodeValue,'你已使用部分周限额，将在6天1小时后完全重置。');
 assert.equal(nodes[3].nodeValue,'周限额剩余');
 context.__AGPANativeI18n.destroy();
});

test('native-i18n translates Appearance Seasonal touches and General Cloud/Open permissions', () => {
 const nativeScript=fs.readFileSync(path.join(__dirname,'..','common','native-i18n.js'),'utf8');
 const nativeCatalogs=JSON.parse(fs.readFileSync(path.join(__dirname,'..','common','native-locales.json'),'utf8'));
 const dialog={nodeType:1,closest:sel=>sel.includes('[role=dialog]')?dialog:null};
 const makeText=text=>({nodeType:3,nodeValue:text,parentElement:dialog});
 const nodes=[
  makeText('Seasonal touches'),
  makeText('Small holiday details through Jan 1'),
  makeText('Small holiday details through Feb 14'),
  makeText('Configure what the agent can do in local and cloud conversations.'),
  makeText('Cloud'),
  makeText('Controls permissions for cloud conversations.'),
  makeText('Modify permissions for file, terminal, and MCP tools.'),
  makeText('Open'),
  makeText('Configure global network secrets and environment variables for your cloud environments.'),
  makeText('Network secrets'),
  makeText('+ Add secret'),
  makeText('Never exposed inside your environment. Injected by the proxy only on requests to allowed hosts.'),
  makeText('No global network secrets saved yet.'),
  makeText('Environment variables'),
  makeText('+ Add variable'),
  makeText('Available directly inside your environment. Code running in the environment can read these values.'),
  makeText('No global environment variables saved yet.'),
  makeText('90% used'),
  makeText('460.6K of 512K tokens'),
  makeText('Instructions and tools'),
  makeText('Free'),
  makeText('50% left'),
  makeText('Resets in 3d 15h'),
 ];
 let lang='zh';
 let onLangChange=null;
 const context={
  __AGPA_NATIVE_TRANSLATIONS__:nativeCatalogs,
  __AGPAI18n:{get language(){return lang;},subscribe:fn=>{onLangChange=fn;return()=>{};}},
  NodeFilter:{SHOW_TEXT:4},
  WeakRef,
  setTimeout:()=>1,
  clearTimeout:()=>{},
  MutationObserver:class{observe(){}disconnect(){}},
  document:{
   body:{nodeType:1},
   querySelectorAll:sel=>sel.includes('placeholder')?[]:[dialog],
   createTreeWalker:()=>{let i=0;return{nextNode:()=>nodes[i++]||null};},
  },
 };
 vm.createContext(context);vm.runInContext(nativeScript,context);
 assert.equal(nodes[0].nodeValue,'节日点缀');
 assert.equal(nodes[1].nodeValue,'至1月1日的节日细节装饰');
 assert.equal(nodes[2].nodeValue,'至2月14日的节日细节装饰');
 assert.equal(nodes[3].nodeValue,'配置Agent在本机与云端对话中可执行的操作。');
 assert.equal(nodes[4].nodeValue,'云端');
 assert.equal(nodes[5].nodeValue,'控制云端对话中的操作权限。');
 assert.equal(nodes[6].nodeValue,'修改文件、终端和MCP工具的操作权限。');
 assert.equal(nodes[7].nodeValue,'打开');
 assert.equal(nodes[8].nodeValue,'为云端环境配置全局网络密钥与环境变量。');
 assert.equal(nodes[9].nodeValue,'网络密钥');
 assert.equal(nodes[10].nodeValue,'+ 添加密钥');
 assert.equal(nodes[11].nodeValue,'绝不会暴露在环境内部，仅在访问允许的主机时由代理自动注入。');
 assert.equal(nodes[12].nodeValue,'尚未保存全局网络密钥。');
 assert.equal(nodes[13].nodeValue,'环境变量');
 assert.equal(nodes[14].nodeValue,'+ 添加变量');
 assert.equal(nodes[15].nodeValue,'在环境内部直接可用，环境中运行的代码可直接读取这些值。');
 assert.equal(nodes[16].nodeValue,'尚未保存全局环境变量。');
 assert.equal(nodes[17].nodeValue,'已用90%');
 assert.equal(nodes[18].nodeValue,'已使用460.6K/512K个Token');
 assert.equal(nodes[19].nodeValue,'指令和工具');
 assert.equal(nodes[20].nodeValue,'可用');
 assert.equal(nodes[21].nodeValue,'剩余50%');
 assert.equal(nodes[22].nodeValue,'将于3天15小时后重置');

 lang='zh-TW';
 onLangChange();
 assert.equal(nodes[0].nodeValue,'節日點綴');
 assert.equal(nodes[1].nodeValue,'至1月1日的節日細節裝飾');
 assert.equal(nodes[2].nodeValue,'至2月14日的節日細節裝飾');
 assert.equal(nodes[4].nodeValue,'雲端');
 assert.equal(nodes[7].nodeValue,'開啟');
 assert.equal(nodes[9].nodeValue,'網路金鑰');
 assert.equal(nodes[10].nodeValue,'+ 新增金鑰');
 assert.equal(nodes[13].nodeValue,'環境變數');
 assert.equal(nodes[14].nodeValue,'+ 新增變數');
 context.__AGPANativeI18n.destroy();
});

test('hot-reload preserves and independently re-injects native-i18n even when i18n version is unchanged', () => {
 const daemonSrc = fs.readFileSync(path.join(__dirname, '../common/daemon.cjs'), 'utf8');
 const reloadSrc = fs.readFileSync(path.join(__dirname, '../common/prepare-reload.cjs'), 'utf8');
 assert.match(reloadSrc, /'__AGPAI18n'\s*,\s*'__AGPANativeI18n'/);
 const i18nGuard = daemonSrc.indexOf('installed.i18n !== versions.i18n');
 const i18nCatalogRefresh = daemonSrc.indexOf('globalThis.__AGPAI18n.setCatalogs');
 const nativeGuard = daemonSrc.indexOf('installed.nativeI18n !== versions.nativeI18n');
 const nativeCatalogRefresh = daemonSrc.indexOf('globalThis.__AGPANativeI18n.setCatalogs');
 assert.ok(i18nGuard > 0 && i18nCatalogRefresh > i18nGuard);
 // Native i18n injection must happen AFTER the __AGPAI18n if/else block, never nested inside it.
 assert.ok(nativeGuard > i18nCatalogRefresh, 'native-i18n guard must be independent of __AGPAI18n version check');
 assert.ok(nativeCatalogRefresh > nativeGuard, 'native-i18n must refresh catalogs when version is unchanged');
});

test('native-i18n translates 2.40.1 idle-status-text running counts, timers, just now, and new Settings strings', () => {
 const nativeLocales = JSON.parse(fs.readFileSync(path.join(__dirname, '../common/native-locales.json'), 'utf8'));
 assert.equal(nativeLocales.zh['Guided model selection'], '引导式模型选择');
 assert.equal(nativeLocales['zh-TW']['Guided model selection'], '引導式模型選擇');
 assert.equal(nativeLocales.zh['Cancel Task'], '取消任务');
 assert.equal(nativeLocales.zh['No background tasks'], '无后台任务');
 assert.equal(nativeLocales.zh['just now'], '刚刚');
 assert.equal(nativeLocales['zh-TW']['just now'], '剛剛');

 const nativeScript = fs.readFileSync(path.join(__dirname, '../common/native-i18n.js'), 'utf8');
 let lang = 'zh';
 let onLangChange = () => {};
 const makeText = value => ({ nodeType: 3, nodeValue: value, parentElement: null });
 const samples = [
  '3 tasks running',
  '1 task running',
  '2 subagents running',
  '3 subagents/tasks running',
  '1 subagent blocked',
  'Waiting for 2 timers',
  'Waiting for timer',
  'just now'
 ];
 const nodes = samples.map(text => {
  const t = makeText(text);
  const span = {
   nodeType: 1,
   tagName: 'SPAN',
   childNodes: [t],
   parentElement: null,
   getAttribute: () => null,
   setAttribute() {},
   removeAttribute() {},
   matches: () => false,
   closest: () => null,
   querySelectorAll: () => []
  };
  t.parentElement = span;
  return t;
 });
 const main = {
  nodeType: 1,
  tagName: 'MAIN',
  childNodes: nodes.map(t => t.parentElement),
  getAttribute: () => null,
  matches: () => false,
  closest: () => null,
  querySelectorAll: () => []
 };
 const context = {
  document: {
   body: main,
   querySelector: () => null,
   querySelectorAll: sel => (sel.includes('placeholder') ? [] : [main]),
   createTreeWalker: () => {
    let i = -1;
    return { nextNode: () => (++i < nodes.length ? nodes[i] : null) };
   }
  },
  NodeFilter: { SHOW_TEXT: 4 },
  WeakRef,
  setTimeout: () => 1,
  clearTimeout: () => {},
  MutationObserver: class { observe() {} disconnect() {} },
  __AGPA_NATIVE_TRANSLATIONS__: nativeLocales,
  __AGPAI18n: {
   get language() { return lang; },
   subscribe: fn => { onLangChange = fn; return () => {}; }
  }
 };
 context.globalThis = context;
 vm.createContext(context);
 vm.runInContext(nativeScript, context);

 assert.equal(nodes[0].nodeValue, '3个后台任务运行中');
 assert.equal(nodes[1].nodeValue, '1个后台任务运行中');
 assert.equal(nodes[2].nodeValue, '2个Subagent运行中');
 assert.equal(nodes[3].nodeValue, '3个Subagent/后台任务运行中');
 assert.equal(nodes[4].nodeValue, '1个Subagent待处理');
 assert.equal(nodes[5].nodeValue, '等待2个计时器');
 assert.equal(nodes[6].nodeValue, '等待计时器');
 assert.equal(nodes[7].nodeValue, '刚刚');

 lang = 'zh-TW';
 onLangChange();
 assert.equal(nodes[0].nodeValue, '3個背景任務執行中');
 assert.equal(nodes[5].nodeValue, '等待2個計時器');
 assert.equal(nodes[7].nodeValue, '剛剛');

 context.__AGPANativeI18n.destroy();
});
