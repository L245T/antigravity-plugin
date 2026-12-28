/* Decorate native model/permission controls; never change their selection or policy. */
(()=>{
 'use strict';const VERSION='1.8.25';
 if(globalThis.__AGModelUI?.version===VERSION)return;
 globalThis.__AGModelUI?.destroy();
 const i=globalThis.__AGPAI18n,providerFor=globalThis.__AGPAProviderFor,permissionFor=globalThis.__AGPAPermissionFor,migrateOrchestrator=globalThis.__AGPAMigrateOrchestrator,assets=globalThis.__AGPA_LAB_ICONS__;
 let preferences=globalThis.__AGPA_MODEL_PREFERENCES__||{version:1,models:{}};
 for(const key of ['__AGPAProviderFor','__AGPAPermissionFor','__AGPAMigrateOrchestrator','__AGPA_LAB_ICONS__','__AGPA_MODEL_PREFERENCES__'])delete globalThis[key];
 const pending=new Map(),nativeProviderIcons=new Map(),nativeProviderIconSrcs=new Map();let stopped=false,scheduled=0,known=[],saving=false,error='';
 const NATIVE_ICON_STORAGE_KEY='agpa:native-lab-icons:v1';
 const QUOTA_CACHE_STORAGE_KEY='agpa:quota-cache:v1';
 function loadPersistedQuotaCache(){
  try{
   const raw=globalThis.localStorage?.getItem(QUOTA_CACHE_STORAGE_KEY);
   if(!raw)return null;
   const parsed=JSON.parse(raw);
   if(!parsed||!Array.isArray(parsed.groups)||!parsed.groups.length)return null;
   return {
    groups:parsed.groups,
    bankedResets:Array.isArray(parsed.bankedResets)?parsed.bankedResets:[],
    time:Number.isFinite(parsed.time)?parsed.time:0,
   };
  }catch{return null;}
 }
 function savePersistedQuotaCache(cache){
  if(!cache||!Array.isArray(cache.groups)||!cache.groups.length)return;
  try{
   globalThis.localStorage?.setItem(
    QUOTA_CACHE_STORAGE_KEY,
    JSON.stringify({groups:cache.groups,bankedResets:cache.bankedResets||[],time:cache.time||Date.now()}),
   );
  }catch{}
 }
 function makeRefreshSvg(size=13){
  if(typeof document.createElementNS!=='function')return '↻';
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [k,v]of Object.entries({viewBox:'0 0 24 24',width:size,height:size,fill:'none',stroke:'currentColor','stroke-width':'1.9','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M21 4v6h-6M20 10a8 8 0 1 0 0 6');
  svg.append(path);
  return svg;
 }
 function isValidIconSrc(src){
  return typeof src==='string'&&src.length>0&&src.length<=32768&&/^(?:https?:|\/|data:image\/)/i.test(src);
 }
 function loadCachedNativeIcons(){
  try{
   const raw=globalThis.localStorage?.getItem(NATIVE_ICON_STORAGE_KEY);
   if(!raw)return;
   const parsed=JSON.parse(raw);
   if(!parsed||typeof parsed!=='object')return;
   for(const [k,v]of Object.entries(parsed)){
    if(['anthropic','openai','google','orchestrator'].includes(k)&&isValidIconSrc(v))nativeProviderIconSrcs.set(k,v);
   }
  }catch{}
 }
 function saveCachedNativeIcon(provider,src){
  if(!provider||!isValidIconSrc(src))return false;
  if(nativeProviderIconSrcs.get(provider)===src)return false;
  nativeProviderIconSrcs.set(provider,src);
  try{
   const obj=Object.fromEntries(nativeProviderIconSrcs.entries());
   globalThis.localStorage?.setItem(NATIVE_ICON_STORAGE_KEY,JSON.stringify(obj));
  }catch{}
  return true;
 }
 function extractNativeIconSrc(iconEl){
  if(!iconEl||iconEl.nodeType!==1)return '';
  if(iconEl.tagName==='IMG'){
   return iconEl.getAttribute('src')||iconEl.currentSrc||'';
  }
  const img=iconEl.querySelector?.('img:not([data-agpa-model-ui])');
  if(img)return img.getAttribute('src')||img.currentSrc||'';
  const svg=iconEl.tagName==='SVG'?iconEl:iconEl.querySelector?.('svg:not([data-agpa-model-ui])');
  if(!svg)return '';
  try{
   const clone=svg.cloneNode(true);
   if(!clone.getAttribute('xmlns'))clone.setAttribute('xmlns','http://www.w3.org/2000/svg');
   if(!clone.getAttribute('width'))clone.setAttribute('width','16');
   if(!clone.getAttribute('height'))clone.setAttribute('height','16');
   const color=getComputedStyle(svg).color||'#18181b';
   let markup=new XMLSerializer().serializeToString(clone);
   if(markup.includes('currentColor'))markup=markup.replaceAll('currentColor',color);
   return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(markup);
  }catch{return '';}
 }
 function findLeadingNativeIcon(root){
  const direct=root.querySelector('[data-testid=model-selector-icon]:not([data-agpa-model-ui])');
  if(direct)return direct;
  const walk=(parent)=>{
   for(const child of parent.childNodes){
    if(child.nodeType===Node.TEXT_NODE){if((child.nodeValue||'').trim())return false;continue;}
    if(child.nodeType!==Node.ELEMENT_NODE)continue;
    if(child.hasAttribute('data-agpa-model-ui')||child.hasAttribute('data-agpa-effort-ui')||child.hasAttribute('data-tooltip-id')||child.hidden)continue;
    const tag=child.tagName.toLowerCase();
    if(tag==='img'||tag==='svg')return getComputedStyle(child).display!=='none'?child:false;
    const nested=walk(child);
    if(nested!==null)return nested;
   }
   return null;
  };
  const found=walk(root);
  return found&&found!==true?found:null;
 }
 function resolveProviderIconSrc(key){
  const live=nativeProviderIcons.get(key);
  const liveSrc=live?extractNativeIconSrc(live):'';
  if(isValidIconSrc(liveSrc))return liveSrc;
  const cached=nativeProviderIconSrcs.get(key);
  if(isValidIconSrc(cached))return cached;
  return assets[key]||'';
 }
 loadCachedNativeIcons();
 function node(tag,attrs={},...children){const e=document.createElement(tag);e.dataset.agpaModelUi='';for(const[k,v]of Object.entries(attrs))if(k==='text')i.set(e,v);else e.setAttribute(k,v);for(const child of children)e.append(child);return e;}
 function setAttr(e,k,v){if(e.getAttribute(k)!==v)e.setAttribute(k,v);}
 function hasNativeLeadingIcon(root) {
  const walk = (parent) => {
   for (const child of parent.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
     if ((child.nodeValue || '').trim()) return false;
     continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    if (
     child.hasAttribute('data-agpa-model-ui') ||
     child.hasAttribute('data-agpa-effort-ui') ||
     child.hasAttribute('data-tooltip-id') ||
     child.hidden
    ) {
     continue;
    }
    const tag = child.tagName.toLowerCase();
    if (tag === 'svg' || tag === 'img') {
     return getComputedStyle(child).display !== 'none';
    }
    if (child.childElementCount === 0 && !(child.textContent || '').trim()) {
     const cs = getComputedStyle(child);
     if (
      cs.display !== 'none' &&
      ((cs.backgroundImage && cs.backgroundImage !== 'none') ||
       (cs.maskImage && cs.maskImage !== 'none') ||
       (cs.webkitMaskImage && cs.webkitMaskImage !== 'none'))
     ) {
      return true;
     }
     continue;
    }
    const nested = walk(child);
    if (nested !== null) return nested;
   }
   return null;
  };
  return walk(root) === true;
 }
 function mark(element, name) {
  const provider = providerFor(name);
  const nativeIcon = findLeadingNativeIcon(element);
  if (nativeIcon && provider) {
   nativeProviderIcons.set(provider, nativeIcon.cloneNode(true));
   const capturedSrc = extractNativeIconSrc(nativeIcon);
   if (capturedSrc && saveCachedNativeIcon(provider, capturedSrc) && quotaPopup) {
    decorateQuota(quotaPopup);
   }
  }
  const key = /^\s*Orchestrator\b/i.test(name) && assets.orchestrator ? 'orchestrator' : provider;
  const icons = nativeIcon || hasNativeLeadingIcon(element) ? [] : (assets[key] ? [key] : []);
  const current = [...element.querySelectorAll(':scope > [data-agpa-lab]')];
  const source = resolveProviderIconSrc(key);
  if (current.length === icons.length && current.every((img, n) => img.dataset.agpaIcon === icons[n] && img.getAttribute('src') === source)) return;
  for (const img of current) img.remove();
  element.prepend(...icons.map(icon => {
   const image = node('img', {src:source, alt:'', width:'16', height:'16',
    'aria-hidden':'true', class:'agpa-lab-icon'});
   image.dataset.agpaLab = provider;
   image.dataset.agpaIcon = icon;
   return image;
  }));
 }
 function hideOrchestratorPlaceholder(element) {
  for (const placeholder of element.querySelectorAll(':scope > [data-icon]:empty,:scope > span > [data-icon]:empty')) {
   setAttr(placeholder, 'data-agpa-orchestrator-placeholder', '');
  }
 }
 // The element identifies a Gemini variant. Its use case comes from the DeepMind model cards.
 const geminiVariants = new Map([
  ['hydrogen', ['H', 'Fast everyday tasks']],
  ['helium', ['He', 'For speed and efficiency in execution tasks']],
  ['argon', ['Ar', 'Complex engineering workflows']],
  ['neon', ['Ne', 'Deep reasoning with fast turnaround']],
  ['carbon', ['C', 'Long, demanding projects']],
 ]);
 function variantDescription(name) {
  const match = /^Gemini (?:4 )?(Hydrogen|Helium|Argon|Neon|Carbon)(?:$|\s*\()/i.exec(name);
  const variant = match && geminiVariants.get(match[1].toLowerCase());
  return variant?.[1];
 }
 function decorateVariant(element,name) {
  element.querySelector(':scope > [data-agpa-element]')?.remove();
  return variantDescription(name);
 }
 // Quota groups can combine providers; decorate labels without replacing native data.
 function decorateQuota(root){
  for(const heading of root.querySelectorAll('[role=presentation],strong,span.truncate')){
   if(heading.querySelector(':scope > :not([data-agpa-quota-logos])'))continue;
   const label=heading.textContent.trim();
   const labs=/\b(?:Claude|Anthropic)\b/i.test(label)?['anthropic']:[];
   if(/\b(?:GPT|OpenAI)\b/i.test(label))labs.push('openai');
   if(!labs.length&&/^Gemini\b/i.test(label))labs.push('google');
   if(!labs.length)continue;
   const signature=labs.join(' ');
   const resolved=labs.map(lab=>({lab,src:resolveProviderIconSrc(lab)})).filter(x=>x.src);
   let icons=heading.querySelector(':scope > [data-agpa-quota-logos]');
   const existingImgs=icons?[...icons.querySelectorAll('img')]:[];
   if(icons?.dataset.agpaQuotaLogos===signature&&existingImgs.length===resolved.length&&existingImgs.every((img,idx)=>img.getAttribute('src')===resolved[idx].src))continue;
   icons?.remove();icons=node('span',{'data-agpa-quota-logos':signature,'aria-hidden':'true',class:'agpa-quota-logos'});
   for(const {src} of resolved)icons.append(node('img',{src,alt:'',width:'16',height:'16',class:'agpa-lab-icon'}));
   heading.prepend(icons);setAttr(heading,'data-agpa-quota-heading','');
  }
 }
 function requestPreference(name,field,value) {
  const requestId=crypto.randomUUID();
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('timeout'));},12000);
   pending.set(requestId,{resolve,reject,timer});
   globalThis.__agpaModelPreferences(JSON.stringify({requestId,name,field,value}));
  });
 }
 async function save(name,field,value){
  if(saving)return false;saving=true;error='';schedule();
  try{preferences=await requestPreference(name,field,value);}
  catch{error='Could not save model preferences. Try again.';}
  finally{saving=false;schedule();}
  return !error;
 }
 function entries(panel){return [...panel.querySelectorAll('[data-testid=model-selector-item],[data-testid=model-selector-effort-group],[data-testid=model-selector-orchestrator]')].map(e=>({row:e.closest('[role=menuitem]'),name:e.dataset.modelLabel||e.dataset.modelBase||(e.dataset.testid==='model-selector-orchestrator'?'Orchestrator':null)})).filter(e=>e.row&&e.name);}
 function applyGroupDividers(panel) {
  const allRows = [...panel.querySelectorAll('[role=menuitem]')];
  for (const row of allRows) row.removeAttribute('data-agpa-group-divider');
  const candidates = allRows
   .filter((row) => {
    if (row.hasAttribute('data-agpa-picker-quota')) return false;
    return (
     row.hasAttribute('data-agpa-model-key') ||
     row.matches('[data-testid=model-selector-orchestrator]') ||
     Boolean(row.querySelector('[data-testid=model-selector-orchestrator]'))
    );
   })
   .map((row, domIndex) => {
    const isOrch =
     row.matches('[data-testid=model-selector-orchestrator]') ||
     Boolean(row.querySelector('[data-testid=model-selector-orchestrator]')) ||
     /^\s*Orchestrator\b/i.test(row.getAttribute('data-agpa-model-key') || '');
    const key = row.getAttribute('data-agpa-model-key') || '';
    const category = isOrch
     ? 'orchestrator'
     : providerFor(key) === 'google'
       ? 'google'
       : 'thirdparty';
    const orderVal = Number(row.style.order || 0);
    return {
     row,
     parent: row.parentElement,
     domIndex,
     order: Number.isFinite(orderVal) ? orderVal : 0,
     category,
    };
   });
  candidates.sort((a, b) =>
   a.parent === b.parent
    ? a.order - b.order || a.domIndex - b.domIndex
    : a.domIndex - b.domIndex,
  );
  let prev = null;
  for (const item of candidates) {
   if (
    prev &&
    item.category !== prev.category &&
    (item.category === 'orchestrator' ||
     item.category === 'thirdparty' ||
     prev.category === 'orchestrator')
   ) {
    setAttr(item.row, 'data-agpa-group-divider', '');
   }
   prev = item;
  }
 }
 // Keep the native information target. Only its short novelty label expires.
 const announcementsByPanel = new WeakMap();
 const newLabel = /^(?:new|nuov[oa]|nouveau|neu|nuev[oa]|新着|新規|全新|新增)$/iu;
 function updateAnnouncements(panel,models) {
  let opening = announcementsByPanel.get(panel);
  if (!opening) {
   opening = { baseline: !preferences.seenAnnouncements, seen: new Set(preferences.seenAnnouncements), requested: new Set() };
   announcementsByPanel.set(panel,opening);
  }
  const acknowledge = [];
  for (const {row,name} of models) {
   const badge = [...row.querySelectorAll('.rounded-full')].find(el=>newLabel.test(el.textContent.trim()));
   const label = badge?.querySelector(':scope > span') || badge;
   // React may reuse a badge for a different notice or model.
   for (const previous of row.querySelectorAll('[data-agpa-seen-new]')) {
    if (previous !== label) previous.removeAttribute('data-agpa-seen-new');
   }
   if (!label) continue;
   label.toggleAttribute('data-agpa-seen-new',opening.baseline || opening.seen.has(name));
   if (opening.seen.has(name) || opening.requested.has(name)) continue;
   opening.requested.add(name);
   acknowledge.push(name);
  }
  if (acknowledge.length || (opening.baseline && !opening.initialized)) {
   opening.initialized = true;
   requestPreference(null,'seenAnnouncements',acknowledge).then(next=>{
    preferences.seenAnnouncements = next.seenAnnouncements;
   }).catch(()=>{}); // Retry at the next opening if the preference store was unavailable.
  }
 }
 function permissionColors(){
  for(const e of document.querySelectorAll('[data-testid^="permissions-preset-option-"]')){const id=e.dataset.testid.slice('permissions-preset-option-'.length),mode=id==='request_review'?'review':['default','auto','turbo'].includes(id)?id:null;if(mode)setAttr(e,'data-agpa-permission',mode);}
  for(const e of document.querySelectorAll('[data-testid=permissions-selector-trigger]')){const mode=permissionFor(e.textContent);if(mode)setAttr(e,'data-agpa-permission',mode);else e.removeAttribute('data-agpa-permission');}
 }
 let usageButton=null,usageCloseTimer=null;
 let quotaPopup=null,quotaCache=null,quotaDiskCache=loadPersistedQuotaCache(),quotaPending=null,quotaPendingForced=false,quotaForceTime=0,quotaServiceOwner=null,quotaEpoch=0;
 let catalogCache=null,catalogPending=null,catalogServiceOwner=null;
 // The host has no public renderer API for quota. Keep the React lookup here,
 // bounded and optional, so sidebar failure never interferes with the native menu.
 function quotaService(){
  const anchor=document.querySelector('[data-testid=settings-button]');
  if(!anchor)return null;
  const key=Object.keys(anchor).find(k=>k.startsWith('__reactFiber$'));
  const serviceFor=value=>{
   const service=value?.core?.cloudCodeService;
   return typeof service?.retrieveUserQuotaSummary==='function'?service:null;
  };
  for(let fiber=anchor[key],depth=0;fiber&&depth<180;fiber=fiber.return,depth++){
   const service=serviceFor(fiber.memoizedProps?.value);
   if(service)return service;
   let dependency=fiber.dependencies?.firstContext;
   for(let n=0;dependency&&n<32;n++,dependency=dependency.next){
    const service=serviceFor(dependency.memoizedValue);
    if(service)return service;
   }
  }
  return null;
 }
 function formatQuotaWindow(raw){
  const m=/^(\d+)([smhd])$/i.exec(raw||'');
  if(!m)return raw||'';
  const lang=i.language;
  const u=m[2].toLowerCase();
  if(lang==='zh'||lang==='zh-TW'){
   const tw=lang==='zh-TW';
   const units={s:'秒',m:tw?'分鐘':'分钟',h:tw?'小時':'小时',d:'天'};
   return m[1]+units[u];
  }
  if(lang==='ja'){
   const units={s:'秒',m:'分',h:'時間',d:'日'};
   return m[1]+units[u];
  }
  return raw;
 }
 function quotaReset(bucket){
  const value=bucket.resetTime;let milliseconds;
  if(value&&typeof value==='object'&&value.seconds!==undefined)milliseconds=Number(value.seconds)*1000+Number(value.nanos||0)/1e6;
  else if(typeof value==='string')milliseconds=Date.parse(value);
  if(!Number.isFinite(milliseconds))return bucket.description||'';
  const minutes=Math.max(1,Math.ceil((milliseconds-Date.now())/60000));
  const lang=i.language;
  let time;
  if(lang==='zh'||lang==='zh-TW'){
   const tw=lang==='zh-TW';
   if(minutes>=1440){const d=Math.floor(minutes/1440),h=Math.floor(minutes%1440/60);time=h?`${d}天${h}${tw?'小時':'小时'}`:`${d}天`;}
   else if(minutes>=60){const h=Math.floor(minutes/60),m=minutes%60;time=m?`${h}${tw?'小時':'小时'}${m}分`:`${h}${tw?'小時':'小时'}`;}
   else time=`${minutes}${tw?'分鐘':'分钟'}`;
  }else if(lang==='ja'){
   if(minutes>=1440){const d=Math.floor(minutes/1440),h=Math.floor(minutes%1440/60);time=h?`${d}日${h}時間`:`${d}日`;}
   else if(minutes>=60){const h=Math.floor(minutes/60),m=minutes%60;time=m?`${h}時間${m}分`:`${h}時間`;}
   else time=`${minutes}分`;
  }else{
   time=minutes>=1440?`${Math.floor(minutes/1440)}d ${Math.floor(minutes%1440/60)}h`:minutes>=60?`${Math.floor(minutes/60)}h ${minutes%60}m`:`${minutes}m`;
  }
  return i.t('Resets in {time}',{time});
 }
 function normalizeBankedResets(raw){
  if(!Array.isArray(raw))return[];
  return raw.filter(item=>item&&Number(item.remainingCount)>0).map(item=>({
   resetId:String(item.resetId||''),
   displayLabel:String(item.displayLabel||''),
   remainingCount:Number(item.remainingCount)||0,
   claimable:Boolean(item.claimable),
   expireTime:item.expireTime||null,
   bucketIds:Array.isArray(item.bucketIds)?item.bucketIds.filter(Boolean):[],
  }));
 }
 function countBankedResets(list){
  return Array.isArray(list)?list.reduce((sum,item)=>sum+(Number(item?.remainingCount)||0),0):0;
 }
 function findQuotaSettingsNav(){
  return document.querySelector('[data-testid=settings-nav-item-Usage]') || document.querySelector('[data-testid=settings-nav-item-Models]');
 }
 function openModelsSettings(){
  const direct=findQuotaSettingsNav();
  if(direct){direct.click();return true;}
  const trigger=document.querySelector('[data-testid=settings-button]');
  if(!trigger)return false;
  trigger.click();
  let tries=0;
  const poll=()=>{
   if(stopped)return;
   const nav=findQuotaSettingsNav();
   if(nav){nav.click();return;}
   if(++tries<30)setTimeout(poll,50);
  };
  setTimeout(poll,50);
  return true;
 }
 function paintQuota(groups,loading=false,failed=false,bankedResets=quotaCache?.bankedResets||quotaDiskCache?.bankedResets||[]){
  if(!quotaPopup)return;
  const displayGroups=Array.isArray(groups)&&groups.length?groups:(quotaCache?.groups?.length?quotaCache.groups:quotaDiskCache?.groups);
  const displayBanked=Array.isArray(bankedResets)&&bankedResets.length?bankedResets:(quotaCache?.bankedResets||quotaDiskCache?.bankedResets||[]);
  quotaPopup.replaceChildren();
  const refresh=node('button',{type:'button','aria-label':'Refresh usage',title:i.t('Refresh usage'),class:'agpa-quota-refresh'});
  refresh.append(makeRefreshSvg(13));
  if(loading){refresh.setAttribute('data-spinning','true');refresh.setAttribute('aria-busy','true');}
  refresh.onclick=()=>{if(!loading)loadQuota(true);};
  quotaPopup.append(node('header',{},node('span',{text:'Usage'}),refresh));
  if(!displayGroups?.length){
   if(!loading)quotaPopup.append(node('p',{role:'status',text:failed?'Could not load usage. Try Refresh.':'No quota information available.'}));
   else{
    const skel=node('div',{class:'agpa-quota-skel','aria-busy':'true'});
    skel.append(node('span',{class:'agpa-quota-skel-line'}),node('span',{class:'agpa-quota-skel-bar'}),node('span',{class:'agpa-quota-skel-line'}),node('span',{class:'agpa-quota-skel-bar'}));
    quotaPopup.append(skel);
   }
   positionUsage();return;
  }
  for(const group of displayGroups){
   if(!Array.isArray(group.buckets)||!group.buckets.length)continue;
   const section=node('section',{});
   if(group.displayName)section.append(node('strong',{text:group.displayName}));
   for(const bucket of group.buckets){
    const row=node('div',{class:'agpa-quota-row'});
    const label=bucket.window==='weekly'?i.t('Weekly limit'):bucket.window==='daily'?i.t('Daily limit'):/^\d+[smhd]$/i.test(bucket.window||'')?i.t('{window} limit',{window:formatQuotaWindow(bucket.window)}):bucket.displayName||bucket.bucketId;
    const remaining=bucket.remaining?.case==='remainingFraction'?bucket.remaining.value:undefined;
    const known=typeof remaining==='number'&&Number.isFinite(remaining);
    const percent=known?Math.round(Math.max(0,Math.min(1,remaining))*100):null;
    const color=percent===null?'var(--muted-foreground,#94a3b8)':percent<10?'#dc2626':percent<30?'#d97706':'#16a34a';
    const top=node('div',{class:'agpa-quota-top'});
    const value=node('span',{class:'agpa-quota-value',text:known?i.t('{percent}% left',{percent}):'—'});
    value.style.color=color;
    const reset=quotaReset(bucket);
    const right=node('span',{class:'agpa-quota-meta'},value);
    if(reset)right.append(node('small',{text:reset}));
    top.append(node('span',{class:'agpa-quota-label',text:label}),right);
    const bar=node('div',{class:'agpa-quota-bar','aria-hidden':'true'});
    const fill=node('span',{class:'agpa-quota-bar-fill'});
    fill.style.width=known?`${percent}%`:'0%';
    fill.style.background=color;
    bar.append(fill);
    row.append(top,bar);
    if(bucket.disabled)row.setAttribute('aria-disabled','true');section.append(row);
   }
   quotaPopup.append(section);
  }
  decorateQuota(quotaPopup);
  const bankedTotal=countBankedResets(displayBanked);
  if(bankedTotal>0){
   const resetBtn=node('button',{type:'button',class:'agpa-banked-reset-btn','data-agpa-banked-resets':String(bankedTotal)});
   const labelText=bankedTotal===1?i.t('{count} banked reset available',{count:bankedTotal}):i.t('{count} banked resets available',{count:bankedTotal});
   resetBtn.append(node('span',{class:'agpa-banked-reset-label'},labelText),node('span',{'aria-hidden':'true',text:'›'}));
   resetBtn.onclick=()=>{closeUsage();openModelsSettings();};
   quotaPopup.append(resetBtn);
  }
  if(failed)quotaPopup.append(node('p',{role:'status',text:'Could not load usage. Try Refresh.'}));
  if(globalThis.__AGUsageDashboard?.open){
   const foot=node('button',{type:'button',class:'agpa-quota-dash-btn'});
   foot.append(node('span',{text:'Open usage dashboard'}),node('span',{'aria-hidden':'true',text:'›'}));
   foot.onclick=()=>{closeUsage();globalThis.__AGUsageDashboard.open();};
   quotaPopup.append(foot);
  }
  positionUsage();
 }
 function fetchQuotaWithService(service,forceFlag){
  const runForced=Boolean(forceFlag);
  if(quotaPending&&(quotaPendingForced||!runForced))return quotaPending;
  quotaPendingForced=runForced;
  const p=Promise.resolve().then(()=>service.retrieveUserQuotaSummary(runForced)).then(result=>{
   const groups=result?.response?.groups;if(!Array.isArray(groups))throw Error('unavailable');
   const bankedResets=normalizeBankedResets(result?.response?.bankedResets);
   if(quotaServiceOwner===service){
    const now=Date.now();
    quotaCache={groups,bankedResets,time:now};
    quotaDiskCache=quotaCache;
    savePersistedQuotaCache(quotaCache);
    if(runForced)quotaForceTime=now;
   }
   return groups;
  }).finally(()=>{
   if(quotaServiceOwner===service&&quotaPending===p){quotaPending=null;quotaPendingForced=false;}
  });
  quotaPending=p;
  return p;
 }
 async function getQuota(force=false,maxAgeMs=0){
  let service;
  try{service=quotaService();}catch{return null;}
  if(service!==quotaServiceOwner){quotaCache=null;quotaServiceOwner=service;quotaPending=null;quotaPendingForced=false;quotaForceTime=0;}
  if(!service)return null;
  const now=Date.now();
  const staleForce=maxAgeMs>0&&(!quotaForceTime||now-quotaForceTime>=maxAgeMs);
  const shouldForce=Boolean(force)||staleForce;
  if(!shouldForce&&quotaCache&&now-quotaCache.time<(maxAgeMs>0?maxAgeMs:5000))return quotaCache.groups;
  try{return await fetchQuotaWithService(service,shouldForce);}catch{return quotaCache?.groups||null;}
 }
 function getBankedResets(){
  return quotaCache?.bankedResets||quotaDiskCache?.bankedResets||[];
 }
 function getCachedQuota(){
  const src=quotaCache||quotaDiskCache;
  return src?.groups?.length?{groups:src.groups,bankedResets:src.bankedResets||[],time:src.time||0}:null;
 }
 function parseAvailableModelsCatalog(res){
  const modelsMap=res?.models;
  if(!modelsMap||typeof modelsMap!=='object')return null;
  const stripEffortLabel=label=>String(label||'').replace(/\s*\((?:Low|Medium|High|XHigh|Extra\s+High|Minimal|Thinking)\)\s*$/i,'').trim();
  const stripIdVariant=id=>String(id||'').toLowerCase().replace(/^models\//,'').replace(/-(?:tiered-)?(?:extra-high|xhigh|extra|high|medium|low|minimal|thinking|r)$/i,'').trim();
  const orderedIds=[];
  const seenSortIds=new Set();
  for(const sort of Array.isArray(res.clientModelSorts)?res.clientModelSorts:[]){
   for(const group of Array.isArray(sort?.groups)?sort.groups:[]){
    for(const id of Array.isArray(group?.modelIds)?group.modelIds:[]){
     if(typeof id==='string'&&id&&!seenSortIds.has(id)){seenSortIds.add(id);orderedIds.push(id);}
    }
   }
  }
  const hasExplicitSort=orderedIds.length>0;
  const sourceIds=hasExplicitSort?orderedIds:Object.keys(modelsMap);
  const byDisplay=new Map();
  const addEntry=(id,details,inPrimaryList)=>{
   if(!details||details.disabled||details.isInternal)return;
   const displayName=stripEffortLabel(details.displayName);
   if(!displayName)return;
   if(!hasExplicitSort&&!details.recommended)return;
   const baseId=stripIdVariant(id);
   let entry=byDisplay.get(displayName);
   if(!entry){
    entry={displayName,baseId,ids:[],baseIds:[],primary:inPrimaryList};
    byDisplay.set(displayName,entry);
   }
   if(inPrimaryList)entry.primary=true;
   const lowerId=String(id).toLowerCase();
   if(!entry.ids.includes(lowerId))entry.ids.push(lowerId);
   if(baseId&&!entry.baseIds.includes(baseId))entry.baseIds.push(baseId);
  };
  for(const id of sourceIds)addEntry(id,modelsMap[id],true);
  for(const [id,details]of Object.entries(modelsMap)){
   if(!details||details.disabled||details.isInternal)continue;
   const displayName=stripEffortLabel(details.displayName);
   if(displayName&&byDisplay.has(displayName))addEntry(id,details,false);
  }
  const list=[...byDisplay.values()].filter(e=>e.primary);
  return list.length?list:null;
 }
 async function getAvailableModels(force=false){
  let service;
  try{service=quotaService();}catch{return null;}
  if(service!==catalogServiceOwner){catalogCache=null;catalogServiceOwner=service;catalogPending=null;}
  if(!service||typeof service.getAvailableModels!=='function')return null;
  if(!force&&catalogCache&&Date.now()-catalogCache.time<60000)return catalogCache.models;
  catalogPending ||= Promise.resolve().then(()=>service.getAvailableModels()).then(res=>{
   const parsed=parseAvailableModelsCatalog(res);
   if(catalogServiceOwner===service&&parsed)catalogCache={models:parsed,time:Date.now()};
   return parsed;
  }).finally(()=>{if(catalogServiceOwner===service)catalogPending=null;});
  try{return await catalogPending;}catch{return catalogCache?.models||null;}
 }
 async function loadQuota(force=false,maxAgeMs=0){
  const epoch=quotaEpoch;
  let service;
  try{service=quotaService();}catch{paintQuota(null,false,true);return;}
  if(service!==quotaServiceOwner){quotaCache=null;quotaServiceOwner=service;quotaPending=null;quotaPendingForced=false;quotaForceTime=0;}
  if(!service){paintQuota(null,false,true);return;}
  const now=Date.now();
  const staleForce=maxAgeMs>0&&(!quotaForceTime||now-quotaForceTime>=maxAgeMs);
  const shouldForce=Boolean(force)||staleForce;
  if(!shouldForce&&quotaCache&&now-quotaCache.time<(maxAgeMs>0?maxAgeMs:5000)){paintQuota(quotaCache.groups,false,false,quotaCache.bankedResets);return;}
  paintQuota(quotaCache?.groups,true,false,quotaCache?.bankedResets);
  try{const groups=await fetchQuotaWithService(service,shouldForce);if(!stopped&&quotaPopup&&epoch===quotaEpoch)paintQuota(groups,false,false,quotaCache?.bankedResets);}
  catch{if(!stopped&&quotaPopup&&epoch===quotaEpoch)paintQuota(quotaCache?.groups,false,true,quotaCache?.bankedResets);}
 }
 function positionUsage(){
  if(!quotaPopup||!usageButton?.isConnected)return;
  const rect=usageButton.getBoundingClientRect();
  const width=quotaPopup.offsetWidth;
  const beside=rect.right+8;
  const left=beside+width+8<=innerWidth?beside:Math.max(8,Math.min(rect.left,innerWidth-width-8));
  quotaPopup.style.left=left+'px';
  quotaPopup.style.bottom=Math.max(8,Math.min(innerHeight-rect.bottom,innerHeight-quotaPopup.offsetHeight-8))+'px';
 }
 function closeUsage(){
  quotaEpoch++;quotaPopup?.remove();quotaPopup=null;
  clearTimeout(usageCloseTimer);usageCloseTimer=null;
  usageButton?.setAttribute('aria-expanded','false');usageButton=null;
  globalThis.__AGGeminiSwitch?.syncOverlay?.();
 }
 function keepUsageOpen(){clearTimeout(usageCloseTimer);usageCloseTimer=null;}
 function leaveUsage(event){
  const target=event.relatedTarget;
  if(target instanceof Node&&(usageButton?.contains(target)||quotaPopup?.contains(target)))return;
  keepUsageOpen();usageCloseTimer=setTimeout(closeUsage,350);
 }
 function usageOutside(event){
  if(quotaPopup&&!quotaPopup.contains(event.target)&&!usageButton?.contains(event.target))closeUsage();
 }
 function openUsage(button,focus=false){
  keepUsageOpen();
  if(quotaPopup&&usageButton===button){if(focus)quotaPopup.focus();return;}
  if(quotaPopup)closeUsage();
  quotaEpoch++;usageButton=button;button.setAttribute('aria-expanded','true');
  quotaPopup=node('div',{class:'agpa-standalone-usage','data-agpa-usage-menu':'','data-browser-occluder':'true',role:'dialog','aria-label':i.t('Usage'),tabindex:'-1'});
  quotaPopup.addEventListener('pointerenter',keepUsageOpen);
  quotaPopup.addEventListener('pointerleave',leaveUsage);
  quotaPopup.addEventListener('focusout',leaveUsage);
  document.body.append(quotaPopup);
  loadQuota(false,30000);positionUsage();
  globalThis.__AGGeminiSwitch?.syncOverlay?.();
  if(focus)quotaPopup.focus();
 }
 function decorateUsage(){
  if(usageButton&&(!usageButton.isConnected||!usageButton.getClientRects().length))closeUsage();
  const settings=document.querySelector('[data-testid=settings-button]');
  if(settings){
   const label=settings.lastElementChild;
   let button=settings.parentElement.querySelector(':scope > [data-agpa-view-usage]');
   if(!button){
    button=node('button',{type:'button',class:settings.className,'data-agpa-view-usage':'','aria-haspopup':'dialog','aria-expanded':'false'});
    i.set(button,'View Usage',{},'title');
    button.innerHTML='<span class="shrink-0 flex items-center"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 19a10 10 0 1 1 16 0H4Z"/><path d="m12 14 5-6"/><circle cx="12" cy="14" r="1"/></svg></span>';
    button.append(node('span',{class:label?.tagName==='SPAN'?label.className:'truncate',text:'View Usage'}));
    button.onclick=event=>{
     if(event.detail>0&&globalThis.__AGUsageDashboard?.toggle){closeUsage();globalThis.__AGUsageDashboard.toggle();return;}
     openUsage(button,event.detail===0);
    };
    button.addEventListener('pointerenter',()=>openUsage(button));
    button.addEventListener('pointerleave',leaveUsage);
    settings.before(button);
   }
   if(button.className!==settings.className)button.className=settings.className;
   const labelClass=label?.tagName==='SPAN'?label.className:'truncate';
   if(button.lastElementChild.className!==labelClass)button.lastElementChild.className=labelClass;
  }
  for (const row of document.querySelectorAll('[data-testid=model-selector-panel] [role=menuitem][aria-haspopup=menu]')) {
   const quota = !!row.querySelector('path[d^="M479.04-325.92"]') || ['View Usage', i.t('View Usage')].includes(row.textContent.trim());
   row.toggleAttribute('data-agpa-picker-quota', quota);
  }
  const isPureDivider = (el) => {
   if (!el || el.nodeType !== 1) return false;
   if (el.hasAttribute('data-agpa-model-ui') || el.hasAttribute('data-agpa-effort-ui')) return false;
   if (el.getAttribute('role') === 'separator' || el.tagName === 'HR') return true;
   if (el.childElementCount === 0 && !(el.textContent || '').trim()) {
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && (parseFloat(cs.height) <= 4 || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderBottomWidth) > 0);
   }
   return false;
  };
  const hasVisibleBorder = (el, side) => {
   if (!el || el.nodeType !== 1) return false;
   const cs = getComputedStyle(el);
   if (cs.display === 'none') return false;
   const width = parseFloat(side === 'top' ? cs.borderTopWidth : cs.borderBottomWidth);
   const borderStyle = side === 'top' ? cs.borderTopStyle : cs.borderBottomStyle;
   return width > 0 && borderStyle !== 'none' && borderStyle !== 'hidden';
  };
  for (const panel of document.querySelectorAll('[data-testid=model-selector-panel]')) {
   for (const el of panel.querySelectorAll('[data-agpa-picker-quota-shell]')) el.removeAttribute('data-agpa-picker-quota-shell');
   for (const el of panel.querySelectorAll('[data-agpa-picker-quota-divider]')) el.removeAttribute('data-agpa-picker-quota-divider');
   for (const row of panel.querySelectorAll('[data-agpa-picker-quota]')) {
    let shell = row;
    while (shell.parentElement && shell.parentElement !== panel && !shell.parentElement.hasAttribute('data-agpa-model-groups')) {
     const parent = shell.parentElement;
     const siblings = [...parent.children].filter((child) => child !== shell);
     const onlyQuotaAndDividers = siblings.every(
      (child) => isPureDivider(child) || child.hasAttribute('data-agpa-picker-quota') || child.hidden,
     );
     if (!onlyQuotaAndDividers) break;
     shell = parent;
    }
    let prev = shell.previousElementSibling;
    while (prev && (prev.hidden || prev.hasAttribute('data-agpa-picker-quota') || prev.hasAttribute('data-agpa-picker-quota-divider'))) {
     prev = prev.previousElementSibling;
    }
    let next = shell.nextElementSibling;
    while (next && (next.hidden || next.hasAttribute('data-agpa-picker-quota') || next.hasAttribute('data-agpa-picker-quota-divider'))) {
     next = next.nextElementSibling;
    }
    const nextHasLine = isPureDivider(next) || hasVisibleBorder(next, 'top');
    let shellKeepsLine = false;
    if (shell !== row) {
     const innerDividers = [...shell.children].filter(isPureDivider);
     const keepOneInner = !nextHasLine && Boolean(next) && !isPureDivider(prev) && innerDividers.length > 0;
     for (const [idx, div] of innerDividers.entries()) {
      if (!keepOneInner || idx < innerDividers.length - 1) div.setAttribute('data-agpa-picker-quota-divider', '');
     }
     if (keepOneInner) {
      shell.setAttribute('data-agpa-picker-quota-shell', 'none');
      shellKeepsLine = true;
     } else if (nextHasLine || !next || isPureDivider(prev)) {
      shell.setAttribute('data-agpa-picker-quota-shell', 'none');
     } else if (hasVisibleBorder(shell, 'bottom')) {
      shell.setAttribute('data-agpa-picker-quota-shell', 'keep-bottom');
      shellKeepsLine = true;
     } else if (hasVisibleBorder(shell, 'top')) {
      shell.setAttribute('data-agpa-picker-quota-shell', 'keep-top');
      shellKeepsLine = true;
     } else {
      shell.setAttribute('data-agpa-picker-quota-shell', 'none');
     }
    }
    if (isPureDivider(prev) && (!next || nextHasLine || shellKeepsLine)) {
     prev.setAttribute('data-agpa-picker-quota-divider', '');
    } else if (isPureDivider(next) && (!prev || hasVisibleBorder(prev, 'bottom'))) {
     next.setAttribute('data-agpa-picker-quota-divider', '');
    }
   }
  }
 }
 const automationPickers = '[data-testid=new-sidecar-model], [data-testid=sidecar-model-option]';
 function decorateAutomationModels() {
  for (const control of document.querySelectorAll(automationPickers)) {
   // Read the native label only. The other child is the chevron or checkmark.
   const label = [...control.querySelectorAll(':scope > :not([data-agpa-model-ui]):not(svg):not(img)')].find(el => el.textContent.trim()) ||
    control.querySelector(':scope > :not([data-agpa-model-ui]):not(svg):not(img)');
   mark(control, label?.textContent || control.textContent);
  }
 }
 const orchestratorRows = '[data-testid=model-selector-orchestrator], [data-testid=orchestrator-picker-row]';
 function decorateOrchestrator() {
  for (const row of document.querySelectorAll(orchestratorRows)) {
   if (row.dataset.testid === 'model-selector-orchestrator') {
    mark(row, row.dataset.modelLabel || 'Orchestrator');
    hideOrchestratorPlaceholder(row);
    continue;
   }
   const name = row.querySelector(':scope > span > span:not([data-agpa-model-ui])')?.textContent.trim();
   if (!name) continue;
   mark(row, name);
   decorateVariant(row, name);
  }
 }
 function apply(){
  scheduled=0;if(stopped)return;
  permissionColors();decorateUsage();decorateAutomationModels();decorateOrchestrator();
  for (const trigger of document.querySelectorAll('[data-testid=model-selector-trigger]')) {
   const label = trigger.querySelector(':scope > span:not([data-agpa-model-ui]):not([data-icon])') ||
    [...trigger.querySelectorAll(':scope > span:not([data-agpa-model-ui])')].find(s => s.textContent.trim()) ||
    trigger.querySelector(':scope > span:not([data-agpa-model-ui])');
   // The native label contains the model as text and the current effort in a child span.
   if (!label) continue;
   const name = [...label.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join('').trim() || label.textContent.trim();
   mark(trigger,name);
   decorateVariant(trigger,name);
   if (name === 'Orchestrator') hideOrchestratorPlaceholder(trigger);
   else for (const placeholder of trigger.querySelectorAll('[data-agpa-orchestrator-placeholder]')) placeholder.removeAttribute('data-agpa-orchestrator-placeholder');
  }
  for(const panel of document.querySelectorAll('[data-testid=model-selector-panel]')){
   const models=entries(panel);if(!models.length)continue;known=models.map(({name})=>name);
   if(known.includes('Orchestrator')&&migrateOrchestrator&&!saving){
    const migrated=migrateOrchestrator(preferences);
    if(migrated!==preferences){
     preferences=migrated;
     saving=true;
     requestPreference(null,'migrateOrchestrator',true).then(next=>{preferences=next;}).catch(()=>{error='Could not save model preferences. Try again.';}).finally(()=>{saving=false;schedule();});
    }
   }
   if(!saving)updateAnnouncements(panel,models);
   for(const stale of panel.querySelectorAll('[data-agpa-model-manage],[data-agpa-model-row-actions],[data-agpa-model-footer],[data-agpa-model-error]'))stale.remove();
   for(const group of panel.querySelectorAll('[data-agpa-model-groups]'))group.removeAttribute('data-agpa-model-groups');
   for(const {row,name}of models){
    mark(row,name);decorateVariant(row,name);if(name==='Orchestrator')hideOrchestratorPlaceholder(row);
    setAttr(row,'data-agpa-model-key',name);
    if(row.hasAttribute('data-agpa-model-other'))row.removeAttribute('data-agpa-model-other');
    if(row.hasAttribute('data-agpa-model-hidden'))row.removeAttribute('data-agpa-model-hidden');
    if(row.style.order)row.style.order='';
   }
   applyGroupDividers(panel);
  }
 }
 function schedule(){if(!scheduled&&!stopped){scheduled=1;queueMicrotask(apply);}}
 function nameForShortcut(chord) {
  return Object.entries(preferences.models).find(([,model])=>model.shortcut===chord)?.[0];
 }
 let noticeTimer;
 function showUnavailable(name) {
  let notice=document.querySelector('[data-agpa-model-notice]');
  if(!notice){notice=node('div',{role:'status','data-agpa-model-notice':''});document.body.append(notice);}
  i.set(notice,'{model} is unavailable.',{model:name});
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.remove(),3500);
 }
 function keyboard(event){
  if(quotaPopup&&event.key==='Escape'){const button=usageButton;closeUsage();if(event.target.closest?.('[data-agpa-usage-menu]'))button?.focus();event.stopImmediatePropagation();}
 }
 const style=document.createElement('style');style.id='agpa-model-ui-styles';style.dataset.agpaModelUi='';style.textContent=`
 [data-agpa-picker-quota],[data-agpa-picker-quota-divider],[data-agpa-seen-new],[data-agpa-orchestrator-placeholder]{display:none!important}
 [data-popover-popup] [data-testid=context-usage-panel]~:is([data-testid=model-quota-panel],:has([data-testid=model-quota-panel])){display:none!important}
 [data-agpa-picker-quota-shell]{padding-top:0!important;padding-bottom:0!important;margin-top:0!important;margin-bottom:0!important;min-height:0!important}
 [data-agpa-picker-quota-shell=none]{border-top-width:0!important;border-bottom-width:0!important}
 [data-agpa-picker-quota-shell=keep-bottom]{border-top-width:0!important}
 [data-agpa-picker-quota-shell=keep-top]{border-bottom-width:0!important}
 [data-agpa-quota-heading]{display:flex!important;align-items:center;gap:7px}.agpa-quota-logos{display:inline-flex;align-items:center;gap:4px;flex-shrink:0}
 [data-testid=model-selector-panel]{box-sizing:border-box}
 [data-testid=model-selector-panel] [data-agpa-model-key] [data-tooltip-id]{opacity:0;background:transparent!important;border-color:transparent!important;box-shadow:none!important;padding-inline:2px!important;transition:opacity .14s ease}
 [data-testid=model-selector-panel] [data-agpa-model-key]:is(:hover,:focus-within) [data-tooltip-id],[data-testid=model-selector-panel] [data-agpa-model-key] [data-tooltip-id]:has(:not([data-agpa-seen-new]):not(svg)){opacity:.85}
 [data-agpa-group-divider]{margin-top:9px!important;position:relative!important}
 [data-agpa-group-divider]::before{content:"";position:absolute;top:-5px;left:8px;right:8px;height:1px;background:var(--border,color-mix(in srgb,currentColor 11%,transparent));pointer-events:none}
 .agpa-model-element{--element-color:#78bfff;display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:20px;height:17px;border-radius:4px;color:color-mix(in srgb,var(--element-color) 67%,currentColor);background:color-mix(in srgb,var(--element-color) 13%,transparent);border:1px solid color-mix(in srgb,var(--element-color) 40%,transparent);font-family:inherit;font-size:10px;font-weight:600;line-height:1}
 .agpa-model-element::before{content:attr(data-agpa-element)}
 [data-agpa-element=Ar]{--element-color:#b796ee}[data-agpa-element=Ne]{--element-color:#50c5b4}[data-agpa-element=C]{--element-color:#e4ae64}[data-agpa-element=He]{--element-color:#60a5fa}
 [data-agpa-model-notice]{position:fixed;z-index:10000;bottom:76px;left:50%;transform:translateX(-50%);padding:8px 14px;background:var(--card,#27272a);color:var(--foreground,#eee);border:1px solid var(--border,#555);border-radius:10px;font-family:inherit;font-size:13px}
 .agpa-lab-icon{width:15px;height:15px;object-fit:contain;flex-shrink:0;display:inline-block;vertical-align:middle}
 [data-agpa-permission=review]{--agpa-permission:#55bd8a}[data-agpa-permission=default]{--agpa-permission:#55bd8a}[data-agpa-permission=auto]{--agpa-permission:var(--primary,#2f75c3)}[data-agpa-permission=turbo]{--agpa-permission:#ee6f78}
 [data-testid=permissions-selector-trigger][data-agpa-permission]{color:color-mix(in srgb,var(--foreground,#0a0a0c) 18%,var(--agpa-permission))!important;background:transparent!important;border-color:transparent!important;box-shadow:none!important;opacity:1!important}
 [data-testid=permissions-selector-trigger][data-agpa-permission]:is(:disabled,[aria-disabled=true],[data-disabled]),[data-testid=permissions-selector-trigger][data-agpa-permission]:is(:disabled,[aria-disabled=true],[data-disabled]) *{opacity:1!important}
 [data-testid=permissions-selector-trigger][data-agpa-permission]:hover:not(:disabled):not([aria-disabled=true]){background:var(--secondary,rgba(10,10,12,.06))!important}
 [data-testid=permissions-selector-trigger][aria-disabled=true]::after{content:"";display:inline-block;width:14px;height:14px;flex-shrink:0;background-color:currentColor;-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.85' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") center/14px 14px no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='1.85' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") center/14px 14px no-repeat}
 @container input-footer (max-width:400px){[data-testid=permissions-selector-trigger][aria-disabled=true]:not([data-agpa-perm-expanded])::after{display:none}}
 [data-testid^=permissions-preset-option-][data-agpa-permission]>[data-icon],[data-testid^=permissions-preset-option-][data-agpa-permission]>span.flex.min-w-0>span:first-child{color:color-mix(in srgb,var(--foreground,#eee) 18%,var(--agpa-permission))!important}
 [data-testid^=permissions-preset-option-][data-agpa-permission]>span.flex.min-w-0>span:first-child [class*=rounded-full]{color:var(--muted-foreground,#71717a)!important}

 .agpa-standalone-usage{box-sizing:border-box;position:fixed;z-index:10000;width:296px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;padding:12px 14px;border:1px solid var(--border,rgba(10,10,12,.1));border-radius:12px;background:var(--card,var(--background,#fff));color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12px;line-height:1.45;font-variant-numeric:tabular-nums;box-shadow:0 10px 28px rgba(0,0,0,.11)}.agpa-standalone-usage header{display:flex;align-items:center;justify-content:space-between;color:var(--muted-foreground,#71717a);padding:0 0 8px;border-bottom:1px solid var(--border,rgba(10,10,12,.08));margin-bottom:8px;font-weight:500}.agpa-quota-refresh{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;background:transparent;color:inherit;cursor:pointer;font-family:inherit;padding:0;border-radius:9999px;transition:background .15s,color .15s}.agpa-quota-refresh:hover{background:var(--secondary,rgba(10,10,12,.06));color:var(--foreground,#0a0a0c)}.agpa-quota-refresh[data-spinning=true]{color:var(--foreground,#0a0a0c)}.agpa-quota-refresh[data-spinning=true] svg{animation:agpa-quota-spin .75s linear infinite}@keyframes agpa-quota-spin{to{transform:rotate(360deg)}}@media(prefers-reduced-motion:reduce){.agpa-quota-refresh[data-spinning=true] svg{animation:none}}.agpa-quota-skel{display:flex;flex-direction:column;gap:8px;padding:4px 0}.agpa-quota-skel-line{display:block;height:10px;width:58%;border-radius:999px;background:var(--secondary,rgba(10,10,12,.08))}.agpa-quota-skel-bar{display:block;height:4px;width:100%;border-radius:999px;background:var(--secondary,rgba(10,10,12,.06))}.agpa-standalone-usage section+section{margin-top:10px;padding-top:10px;border-top:1px solid var(--border,rgba(10,10,12,.08))}.agpa-standalone-usage strong{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:0 0 6px;color:var(--foreground,#0a0a0c)}.agpa-quota-row{display:flex;flex-direction:column;gap:4px;padding:3px 0}.agpa-quota-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}.agpa-quota-label{color:var(--secondary-foreground,#3f3f46);font-size:11.5px}.agpa-quota-meta{display:inline-flex;align-items:baseline;gap:6px;white-space:nowrap}.agpa-quota-value{font-weight:600;font-size:11.5px}.agpa-quota-meta small{font-size:10.5px;color:var(--muted-foreground,#71717a)}.agpa-quota-bar{height:4px;border-radius:999px;background:var(--secondary,rgba(10,10,12,.08));overflow:hidden}.agpa-quota-bar-fill{display:block;height:100%;border-radius:999px;transition:width .25s ease}.agpa-quota-row[aria-disabled=true]{opacity:.5}.agpa-quota-dash-btn{margin-top:10px;padding:7px 2px 1px;width:100%;border:0;border-top:1px solid var(--border,rgba(10,10,12,.08));background:transparent;color:var(--muted-foreground,#71717a);display:flex;align-items:center;justify-content:space-between;font-family:inherit;font-size:11.5px;font-weight:500;line-height:1.3;cursor:pointer}.agpa-quota-dash-btn:hover{color:var(--foreground,#0a0a0c)}.agpa-banked-reset-btn{margin-top:10px;padding:6px 9px;width:100%;border:1px solid color-mix(in srgb,var(--primary,#2f75c3) 26%,var(--border,rgba(10,10,12,.1)));border-radius:8px;background:color-mix(in srgb,var(--primary,#2f75c3) 7%,transparent);color:var(--foreground,#0a0a0c);display:flex;align-items:center;justify-content:space-between;gap:8px;font-family:inherit;font-size:11.5px;font-weight:500;line-height:1.3;cursor:pointer}.agpa-banked-reset-btn:hover{background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent)}.agpa-banked-reset-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 `;document.head.append(style);
 const watched=automationPickers+', '+orchestratorRows+', [data-testid=settings-button],[role=menu][data-nested],[data-testid=model-selector-trigger],[data-testid=model-selector-panel],[data-testid^=permissions-]';
 const observer=new MutationObserver(records=>{
  if(records.some(r=>{const target=r.target.nodeType===1?r.target:r.target.parentElement;if(target?.closest('[data-agpa-model-ui]'))return false;const nodes=[...r.addedNodes,...r.removedNodes];if(nodes.length&&nodes.every(n=>n.nodeType===1&&n.hasAttribute('data-agpa-model-ui')))return false;return target?.closest(watched)||nodes.some(n=>n.nodeType===1&&(n.matches(watched)||n.querySelector(watched)));}))schedule();
 });observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class']});
 document.addEventListener('pointerdown',usageOutside,true);
 window.addEventListener('resize',positionUsage);
 window.addEventListener('keydown',keyboard,true);const unsubscribe=i.subscribe(()=>{schedule();});
 globalThis.__AGModelUI={version:VERSION,openUsage,leaveUsage,getQuota,getCachedQuota,getBankedResets,openModelsSettings,getAvailableModels,quotaReset,formatQuotaWindow,entries,nameForShortcut,showUnavailable,setEffort:(name,value)=>save(name,'effort',value),setPreferences(next){preferences=next;schedule();},status:()=>({known:[...known],preferences,saving,error}),onResult(id,ok,next){const p=pending.get(id);if(!p)return;clearTimeout(p.timer);pending.delete(id);ok?p.resolve(next):p.reject(Error('save'));},destroy(){stopped=true;clearTimeout(noticeTimer);document.removeEventListener('pointerdown',usageOutside,true);window.removeEventListener('resize',positionUsage);closeUsage();observer.disconnect();unsubscribe();window.removeEventListener('keydown',keyboard,true);for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('closed'));}pending.clear();style.remove();for(const attr of ['data-agpa-picker-quota','data-agpa-picker-quota-shell','data-agpa-picker-quota-divider','data-agpa-seen-new','data-agpa-group-divider','data-agpa-orchestrator-placeholder','data-agpa-model-key','data-agpa-model-hidden','data-agpa-model-other','data-agpa-quota-heading','data-agpa-model-groups','data-agpa-permission'])for(const e of document.querySelectorAll('['+attr+']'))e.removeAttribute(attr);for(const e of document.querySelectorAll('[data-agpa-model-ui]'))e.remove();delete globalThis.__AGModelUI;}};
 schedule();
})();
