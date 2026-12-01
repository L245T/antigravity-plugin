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
 assert.equal(mainNodes[8].nodeValue,'浏览制品、运行命令、编辑文件');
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
