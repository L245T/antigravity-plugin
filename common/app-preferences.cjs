'use strict';
const shortcuts=require('./shortcut-config.cjs');
const LANGUAGES=['system','zh','zh-TW','en','ja','fr','de','es','it'];
const PET_STYLES=['prism','gemini','ferro','mobius'];
const PET_POWER_MODES=['auto','ac','battery'];
function normalizeDesktopPet(raw){
 if(raw===undefined)return {enabled:true,pet:'prism',powerMode:'auto'};
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid desktop pet preference.');
 const enabled=raw.enabled===undefined?true:raw.enabled;
 if(typeof enabled!=='boolean')throw Error('Invalid desktop pet enabled preference.');
 const pet=raw.pet===undefined?'prism':raw.pet;
 if(!PET_STYLES.includes(pet))throw Error('Unsupported desktop pet style.');
 const powerMode=raw.powerMode===undefined?'auto':raw.powerMode;
 if(!PET_POWER_MODES.includes(powerMode))throw Error('Unsupported desktop pet power mode.');
 return {enabled,pet,powerMode};
}
function validate(data){
 if(!data||![1,2].includes(data.version)||!['antigravity','gemini','dynamic'].includes(data.taskbarIcon))throw Error('Unsupported application icon preference.');
 const startupView=data.version===1?'antigravity':data.startupView;
 if(!['antigravity','gemini','last'].includes(startupView))throw Error('Unsupported startup view.');
 if(data.autostart!==undefined&&typeof data.autostart!=='boolean')throw Error('Invalid autostart preference.');
 if(data.syncPlanningLanguage!==undefined&&typeof data.syncPlanningLanguage!=='boolean')throw Error('Invalid planning language sync preference.');
 if(data.syncTitleLanguage!==undefined&&typeof data.syncTitleLanguage!=='boolean')throw Error('Invalid title language sync preference.');
 if(data.autoTranslateThinking!==undefined&&typeof data.autoTranslateThinking!=='boolean')throw Error('Invalid auto-translate thinking preference.');
 if(data.geminiPrewarm!==undefined&&typeof data.geminiPrewarm!=='boolean')throw Error('Invalid Gemini prewarm preference.');
 const geminiSidebarLimit=data.geminiSidebarLimit===undefined?-1:data.geminiSidebarLimit;
 if(!Number.isInteger(geminiSidebarLimit)||geminiSidebarLimit<-1||geminiSidebarLimit>100)throw Error('Invalid Gemini sidebar limit preference.');
 if(data.geminiRestyle!==undefined&&typeof data.geminiRestyle!=='boolean')throw Error('Invalid Gemini restyle preference.');
 if(data.nativeWorkarounds!==undefined&&typeof data.nativeWorkarounds!=='boolean')throw Error('Invalid native workarounds preference.');
 if(data.nativeFunctionalWorkarounds!==undefined&&typeof data.nativeFunctionalWorkarounds!=='boolean')throw Error('Invalid native functional workarounds preference.');
 if(data.batteryPowerSave!==undefined&&typeof data.batteryPowerSave!=='boolean')throw Error('Invalid battery power save preference.');
 if(data.contextIndicatorOverride!==undefined&&typeof data.contextIndicatorOverride!=='boolean')throw Error('Invalid context indicator override preference.');
 const desktopPet=normalizeDesktopPet(data.desktopPet);
 const language=data.language===undefined?'system':data.language;
 if(!LANGUAGES.includes(language))throw Error('Unsupported language preference.');
 return {version:2,taskbarIcon:data.taskbarIcon,startupView,autostart:data.autostart??false,language,syncPlanningLanguage:data.syncPlanningLanguage??true,syncTitleLanguage:data.syncTitleLanguage??false,autoTranslateThinking:data.autoTranslateThinking??false,geminiPrewarm:data.geminiPrewarm??true,geminiSidebarLimit,geminiRestyle:data.geminiRestyle??true,nativeWorkarounds:data.nativeWorkarounds??true,nativeFunctionalWorkarounds:data.nativeFunctionalWorkarounds??true,batteryPowerSave:data.batteryPowerSave??true,contextIndicatorOverride:data.contextIndicatorOverride??true,desktopPet,toggleShortcut:shortcuts.normalize(data.toggleShortcut===undefined?shortcuts.defaultShortcut:data.toggleShortcut)};
}
module.exports={validate,LANGUAGES,PET_STYLES,PET_POWER_MODES};
