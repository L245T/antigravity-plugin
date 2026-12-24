'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validate}=require('../common/desktop-icon.cjs');
test('legacy fixed icon migrates without enabling autostart or changing startup view',()=>{
 assert.deepEqual(validate({version:1,taskbarIcon:'gemini'}),{version:2,taskbarIcon:'gemini',startupView:'antigravity',autostart:false,language:'system',syncPlanningLanguage:true,syncTitleLanguage:false,autoTranslateThinking:false,geminiPrewarm:true,geminiSidebarLimit:-1,geminiRestyle:true,nativeWorkarounds:true,nativeFunctionalWorkarounds:true,batteryPowerSave:true,contextIndicatorOverride:true,themePackEnabled:true,devMode:false,devModeUnlocked:false,desktopPet:{enabled:true,pet:'prism',powerMode:'auto'},toggleShortcut:'Ctrl+Alt+G'});
});
test('icon mode and startup view are independent preferences',()=>{
 assert.deepEqual(validate({version:2,taskbarIcon:'dynamic',startupView:'gemini',autostart:true}),{version:2,taskbarIcon:'dynamic',startupView:'gemini',autostart:true,language:'system',syncPlanningLanguage:true,syncTitleLanguage:false,autoTranslateThinking:false,geminiPrewarm:true,geminiSidebarLimit:-1,geminiRestyle:true,nativeWorkarounds:true,nativeFunctionalWorkarounds:true,batteryPowerSave:true,contextIndicatorOverride:true,themePackEnabled:true,devMode:false,devModeUnlocked:false,desktopPet:{enabled:true,pet:'prism',powerMode:'auto'},toggleShortcut:'Ctrl+Alt+G'});
 assert.equal(validate({version:2,taskbarIcon:'antigravity',startupView:'gemini'}).startupView,'gemini');
 assert.equal(validate({version:2,taskbarIcon:'antigravity',startupView:'gemini',language:'zh-TW',syncPlanningLanguage:false,syncTitleLanguage:true,geminiPrewarm:false,geminiSidebarLimit:5,geminiRestyle:false,nativeWorkarounds:false,nativeFunctionalWorkarounds:false}).geminiSidebarLimit,5);
 assert.equal(validate({version:2,taskbarIcon:'antigravity',startupView:'gemini',geminiSidebarLimit:0,geminiRestyle:false}).geminiRestyle,false);
 assert.equal(validate({version:2,taskbarIcon:'antigravity',startupView:'gemini',geminiSidebarLimit:-1}).geminiSidebarLimit,-1);
});
test('unknown values and non-boolean autostart are rejected',()=>{
 for(const patch of [{version:9},{taskbarIcon:'other'},{startupView:'other'},{autostart:'true'},{language:'klingon'},{syncPlanningLanguage:'yes'},{syncTitleLanguage:'yes'},{geminiPrewarm:1},{geminiSidebarLimit:-2},{geminiSidebarLimit:101},{geminiSidebarLimit:1.5},{geminiSidebarLimit:'10'},{geminiRestyle:'yes'},{nativeWorkarounds:'no'},{nativeFunctionalWorkarounds:'no'},{batteryPowerSave:'no'},{contextIndicatorOverride:'no'},{themePackEnabled:'no'},{devMode:'yes'},{devModeUnlocked:'yes'}])
  assert.throws(()=>validate({version:2,taskbarIcon:'dynamic',startupView:'gemini',autostart:false,...patch}));
});

test('remember-last startup remains independent from icon and autostart preferences',()=>{
 assert.deepEqual(validate({version:2,taskbarIcon:'gemini',startupView:'last',autostart:false}),{version:2,taskbarIcon:'gemini',startupView:'last',autostart:false,language:'system',syncPlanningLanguage:true,syncTitleLanguage:false,autoTranslateThinking:false,geminiPrewarm:true,geminiSidebarLimit:-1,geminiRestyle:true,nativeWorkarounds:true,nativeFunctionalWorkarounds:true,batteryPowerSave:true,contextIndicatorOverride:true,themePackEnabled:true,devMode:false,devModeUnlocked:false,desktopPet:{enabled:true,pet:'prism',powerMode:'auto'},toggleShortcut:'Ctrl+Alt+G'});
});

test('all 8 supported plugin languages plus system are accepted',()=>{
 for(const lang of ['system','zh','zh-TW','en','ja','fr','de','es','it']){
  assert.equal(validate({version:2,taskbarIcon:'antigravity',startupView:'antigravity',language:lang}).language,lang);
 }
});

test('daemon and all platform desktop controllers accept every language in app-preferences.LANGUAGES',async()=>{
 const fs=require('node:fs/promises');
 const os=require('node:os');
 const path=require('node:path');
 const {LANGUAGES}=require('../common/app-preferences.cjs');
 const macosDesktop=require('../macos/desktop.cjs');
 const tmpDir=await fs.mkdtemp(path.join(os.tmpdir(),'agpa-lang-test-'));
 try{
  const controller=macosDesktop.createController({
   paths:{configDir:tmpDir,installDir:tmpDir},
   home:tmpDir,
   autostartHandler:async()=>({enabled:false}),
   runProgram:async()=>({stdout:'',stderr:''}),
  });
  for(const lang of LANGUAGES){
   const next=await controller.setLanguage(lang);
   assert.equal(next.language,lang);
  }
  await assert.rejects(()=>controller.setLanguage('klingon'),/Unsupported language preference/);
 }finally{
  await fs.rm(tmpDir,{recursive:true,force:true});
 }
 for(const rel of ['../common/daemon.cjs','../macos/desktop.cjs','../windows/desktop.cjs','../linux/desktop.cjs']){
  const src=await fs.readFile(path.join(__dirname,rel),'utf8');
  assert.doesNotMatch(src,/\[["']system["'],\s*["']zh["'],\s*["']zh-TW["'],\s*["']en["']\]/);
 }
});
