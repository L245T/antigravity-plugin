'use strict';
const shortcuts=require('./shortcut-config.cjs');
const LANGUAGES=['system','zh','zh-TW','en'];
function validate(data){
 if(!data||![1,2].includes(data.version)||!['antigravity','gemini','dynamic'].includes(data.taskbarIcon))throw Error('Unsupported application icon preference.');
 const startupView=data.version===1?'antigravity':data.startupView;
 if(!['antigravity','gemini','last'].includes(startupView))throw Error('Unsupported startup view.');
 if(data.autostart!==undefined&&typeof data.autostart!=='boolean')throw Error('Invalid autostart preference.');
 if(data.syncPlanningLanguage!==undefined&&typeof data.syncPlanningLanguage!=='boolean')throw Error('Invalid planning language sync preference.');
 if(data.geminiPrewarm!==undefined&&typeof data.geminiPrewarm!=='boolean')throw Error('Invalid Gemini prewarm preference.');
 if(data.nativeWorkarounds!==undefined&&typeof data.nativeWorkarounds!=='boolean')throw Error('Invalid native workarounds preference.');
 const language=data.language===undefined?'system':data.language;
 if(!LANGUAGES.includes(language))throw Error('Unsupported language preference.');
 return {version:2,taskbarIcon:data.taskbarIcon,startupView,autostart:data.autostart??false,language,syncPlanningLanguage:data.syncPlanningLanguage??true,geminiPrewarm:data.geminiPrewarm??true,nativeWorkarounds:data.nativeWorkarounds??true,toggleShortcut:shortcuts.normalize(data.toggleShortcut===undefined?shortcuts.defaultShortcut:data.toggleShortcut)};
}
module.exports={validate,LANGUAGES};
