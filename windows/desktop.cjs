'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);
const {validate,LANGUAGES}=require('../common/app-preferences.cjs');
function createController({paths=require('../common/platform-paths.cjs').getPaths(),runProgram=run,base=__dirname,pidAlive=pid=>process.kill(pid,0)}={}){
const session=require('../common/session-state.cjs').createSessionStore(path.join(paths.configDir,'session.json'));
const preferences=path.join(paths.configDir,'app.json');
const requestFile=path.join(paths.configDir,'windows-icon-request.json');
const statusFile=path.join(paths.configDir,'windows-native-status.json');
let state={version:2,taskbarIcon:'antigravity',startupView:'antigravity',autostart:false,language:'system',syncPlanningLanguage:true,syncTitleLanguage:false,geminiPrewarm:true,geminiSidebarLimit:-1,geminiRestyle:true,nativeWorkarounds:true,nativeFunctionalWorkarounds:true,batteryPowerSave:true,contextIndicatorOverride:true,toggleShortcut:'Ctrl+Alt+G'};
let currentView='antigravity',lastView='antigravity',effectiveIcon=null,nativeAvailable=false,trayAvailable=false,paused=false;
async function atomic(file,value){
 await fs.mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+process.pid+'.tmp';
 try{await fs.writeFile(temp,JSON.stringify(value,null,2)+'\n',{mode:0o600});await fs.rename(temp,file);}
 catch(error){await fs.rm(temp,{force:true}).catch(()=>{});throw error;}
}
async function json(file,max=8192){const stat=await fs.stat(file);if(stat.size>max)throw Error('Invalid local state.');return JSON.parse(await fs.readFile(file,'utf8'));}
function desired(){return state.taskbarIcon==='dynamic'?currentView:state.taskbarIcon;}
function getState(){return {...state,platform:'win32',lastView,currentView,startupTarget:state.startupView==='last'?lastView:state.startupView,effectiveIcon:effectiveIcon||desired(),desktopIconAvailable:nativeAvailable,trayAvailable};}
async function readNative(){
 try{const status=await json(statusFile);if(status.version!==1||!Number.isSafeInteger(status.pid)||status.pid<1||!Number.isFinite(status.updatedAt)||Math.abs(Date.now()-status.updatedAt)>15000)throw Error('Invalid native state.');pidAlive(status.pid);nativeAvailable=status.active===true&&status.inspectorClosed===true;trayAvailable=nativeAvailable&&status.tray===true;return status;}
 catch{nativeAvailable=false;trayAvailable=false;return null;}
}
async function renderIcon(){
 const choice=paused?'antigravity':desired();
 if(effectiveIcon!==choice){
  let alreadyMatches=false;
  if(effectiveIcon===null){
   try{
    const existing=await json(requestFile,2048);
    if(existing.version===1&&existing.choice===choice&&existing.restore!==true)alreadyMatches=true;
   }catch{}
  }
  if(!alreadyMatches)await atomic(requestFile,{version:1,choice});
  effectiveIcon=choice;
 }
 await readNative();return getState();
}
async function autostart(action){
 const result=await runProgram('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(base,'autostart.ps1'),'-Action',action],{windowsHide:true,timeout:12000});
 return JSON.parse(result.stdout.trim());
}
async function save(patch){
 const before=state,next=validate({...state,...patch});
 if(patch.autostart!==undefined)await autostart(next.autostart?'Enable':'Disable');
 try{await atomic(preferences,next);}catch(error){if(patch.autostart!==undefined)await autostart(before.autostart?'Enable':'Disable').catch(()=>{});throw error;}
 state=next;return renderIcon();
}
async function initialize({suspended=false}={}){
 paused=suspended;
 try{state=validate(await json(preferences,4096));}catch(error){if(error.code!=='ENOENT')throw error;}
 lastView=await session.read();currentView=state.startupView==='last'?lastView:state.startupView;
 state.autostart=!!(await autostart('Read')).enabled;
 return renderIcon();
}
async function apply(choice){if(!['antigravity','gemini','dynamic'].includes(choice))throw Error('Invalid icon choice.');return save({taskbarIcon:choice});}
async function setStartupView(view){if(!['antigravity','gemini','last'].includes(view))throw Error('Invalid startup view.');return save({startupView:view});}
async function setToggleShortcut(value){return save({toggleShortcut:require('../common/shortcut-config.cjs').normalize(value)});}
async function setAutostart(value){if(typeof value!=='boolean')throw Error('Invalid autostart value.');return save({autostart:value});}
async function setLanguage(value){if(!LANGUAGES.includes(value))throw Error('Unsupported language preference.');return save({language:value});}
async function setSyncPlanningLanguage(value){if(typeof value!=='boolean')throw Error('Invalid planning language sync preference.');return save({syncPlanningLanguage:value});}
async function setSyncTitleLanguage(value){if(typeof value!=='boolean')throw Error('Invalid title language sync preference.');return save({syncTitleLanguage:value});}
async function setAutoTranslateThinking(value){if(typeof value!=='boolean')throw Error('Invalid auto-translate thinking preference.');return save({autoTranslateThinking:value});}
async function setGeminiPrewarm(value){if(typeof value!=='boolean')throw Error('Invalid Gemini prewarm preference.');return save({geminiPrewarm:value});}
async function setGeminiSidebarLimit(value){if(!Number.isInteger(value)||value<-1||value>100)throw Error('Invalid Gemini sidebar limit preference.');return save({geminiSidebarLimit:value});}
async function setGeminiRestyle(value){if(typeof value!=='boolean')throw Error('Invalid Gemini restyle preference.');return save({geminiRestyle:value});}
async function setNativeWorkarounds(value){if(typeof value!=='boolean')throw Error('Invalid native workarounds preference.');return save({nativeWorkarounds:value});}
async function setNativeFunctionalWorkarounds(value){if(typeof value!=='boolean')throw Error('Invalid native functional workarounds preference.');return save({nativeFunctionalWorkarounds:value});}
async function setBatteryPowerSave(value){if(typeof value!=='boolean')throw Error('Invalid battery power save preference.');return save({batteryPowerSave:value});}
async function setThemePackEnabled(value){if(typeof value!=='boolean')throw Error('Invalid theme pack preference.');return save({themePackEnabled:value});}
async function setDevMode(value){if(typeof value!=='boolean')throw Error('Invalid dev mode preference.');const patch={devMode:value};if(value)patch.devModeUnlocked=true;else if(['gemini_chan','neko_chan','shiba_chan','ghost_chan'].includes(state.desktopPet?.pet))patch.desktopPet={...(state.desktopPet||{}),pet:'prism'};return save(patch);}
async function setDevModeUnlocked(value){if(typeof value!=='boolean')throw Error('Invalid dev mode unlock preference.');return save({devModeUnlocked:value});}
async function setContextIndicatorOverride(value){if(typeof value!=='boolean')throw Error('Invalid context indicator override preference.');return save({contextIndicatorOverride:value});}
async function setDesktopPet(patch){if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('Invalid desktop pet preference.');return save({desktopPet:{...(state.desktopPet||{}),...patch}});}
async function setView(view){if(!['antigravity','gemini'].includes(view))throw Error('Unknown view.');lastView=await session.record(view);currentView=view;return renderIcon();}
async function ensureTray(){await readNative();return getState();}
async function pause(){paused=true;return renderIcon();}
async function resume(){paused=false;return renderIcon();}
let waitingProcess=null,notifiedProcess=null,lastDebugCheckAt=0;
async function findAppWithoutDebugging(){
 try{
  const cmd='Get-CimInstance Win32_Process -Filter "Name=\'Antigravity.exe\'" | Where-Object { $_.CommandLine -and $_.CommandLine -notmatch \'--(type|remote-debugging-port)\' -and $_.CommandLine -notmatch \'(daemon|launcher|plugin-update|bootstrap)\\.cjs\' } | Select-Object -First 1 -ExpandProperty ProcessId';
  const result=await runProgram('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true,timeout:4000});
  const pid=String(result.stdout||'').trim();
  return /^[1-9]\d{0,9}$/.test(pid)?pid:null;
 }catch{return null;}
}
async function checkMissingDebugPort(){
 if(paused)return false;
 const now=Date.now();
 if(now-lastDebugCheckAt<15000&&!waitingProcess)return false;
 if(waitingProcess&&now-lastDebugCheckAt<5000)return false;
 lastDebugCheckAt=now;
 const pid=await findAppWithoutDebugging();
 if(!pid){waitingProcess=null;return false;}
 if(notifiedProcess===pid)return false;
 if(waitingProcess?.pid!==pid){waitingProcess={pid,since:now};return false;}
 if(now-waitingProcess.since<6000)return false;
 notifiedProcess=pid;
 const sysLocale=process.env.LC_ALL||process.env.LC_MESSAGES||process.env.LANG||'';
 const prefLang=state.language&&state.language!=='system'?state.language:sysLocale;
 const isZhTw=/^zh[-_](?:hant|tw|hk|mo)\b/i.test(prefLang);
 const isZh=!isZhTw&&/^zh\b/i.test(prefLang);
 const title=isZhTw?'Antigravity外掛程式等待重新開啟':isZh?'Antigravity插件等待重新打开':'Antigravity plugin needs reopen';
 const body=isZhTw?'偵測到Antigravity目前以原版模式執行（如剛完成官方跨版本更新）。請完全關閉Antigravity（含右下角系統匣），再從開始選單或桌面開啟Antigravity (customized)。':isZh?'检测到Antigravity当前以原版模式运行（如刚完成官方跨版本更新）。请完全关闭Antigravity（含右下角托盘），再从开始菜单或桌面打开Antigravity (customized)。':'Antigravity is running without local debugging (for example, after an app update). Close Antigravity completely (including the system tray icon), then reopen Antigravity (customized) from the Start menu or Desktop.';
 const esc=s=>String(s).replace(/'/g,"''");
 const notifyCmd=`Add-Type -AssemblyName System.Windows.Forms; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[System.Drawing.SystemIcons]::Information; $n.Visible=$true; $n.ShowBalloonTip(7000,'${esc(title)}','${esc(body)}',[System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 8; $n.Dispose()`;
 runProgram('powershell.exe',['-NoProfile','-NonInteractive','-Command',notifyCmd],{windowsHide:true,timeout:12000}).catch(()=>{});
 return true;
}
async function restoreIntegration(){await initialize();await apply('antigravity');await setAutostart(false);await atomic(requestFile,{version:1,choice:'antigravity',restore:true});return getState();}
return {pause,resume,initialize,apply,setStartupView,setAutostart,setLanguage,setSyncPlanningLanguage,setSyncTitleLanguage,setAutoTranslateThinking,setGeminiPrewarm,setGeminiSidebarLimit,setGeminiRestyle,setNativeWorkarounds,setNativeFunctionalWorkarounds,setBatteryPowerSave,setThemePackEnabled,setDevMode,setDevModeUnlocked,setContextIndicatorOverride,setDesktopPet,setToggleShortcut,setView,ensureTray,checkMissingDebugPort,getState,validate,restoreIntegration};
}
module.exports={...createController(),createController};
