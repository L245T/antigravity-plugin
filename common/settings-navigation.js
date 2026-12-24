/* Small, reversible additions to the native Settings navigation. */
(() => {
 'use strict';
 const VERSION = '1.3.20';
 if (globalThis.__AGSettingsNavigation?.version === VERSION) return;
 globalThis.__AGSettingsNavigation?.destroy();
 const i18n = globalThis.__AGPAI18n;
 let projectStyles = globalThis.__AGPA_SETTINGS_PROJECT_STYLES__ || {projects:{}};
 delete globalThis.__AGPA_SETTINGS_PROJECT_STYLES__;
 const NS = 'http://www.w3.org/2000/svg';
 const paths = {
  General: 'M4 7h16M4 17h16M8 4v6M16 14v6',
  App: 'M4 4h16v12H4zM8 20h8M12 16v4',
  Appearance: 'M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.6 1.6 0 0 1 1-2.8h2a4 4 0 0 0 4-4C21 6 17 3 12 3ZM7 10h.01M10 6h.01M15 6h.01M18 10h.01',
  Notifications: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  Voice: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  Import: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  Browser: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c5 5 5 15 0 20-5-5-5-15 0-20Z',
  Models: 'm12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
  Usage: 'M4 20h16M7 16v-5M12 16V7M17 16v-8',
  Devices: 'M3 5h18v11H3zM8 20h8M12 16v4',
  Conversations: 'M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 1 1 17-5Z',
  Shortcuts: 'M3 5h18v14H3zM6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 16h8',
  Credentials: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8ZM15.5 7.5 19 4l3 3-3.5 3.5M14 9l3 3',
  Customizations: 'M4 6h16M4 12h16M4 18h16M9 3v6M15 9v6M9 15v6',
  Developer: 'm8 6-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',
  Running: 'M3 12h4l3-8 4 16 3-8h4',
  AgentAccess: 'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3ZM9.5 12l2 2 3.5-3.5',
  Agents: 'M5 9h14v10H5zM12 4v5M9 14h.01M15 14h.01M3 13h2M19 13h2',
  Environments: 'M12 3 2 8l10 5 10-5-10-5ZM2 13l10 5 10-5M2 18l10 5 10-5',
  Projects: 'M3 6h7l2 3h9v11H3z',
  Permissions: 'M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-3Z',
  'Jetski Chat': 'M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 1 1 17-5Z',
  'Provide Feedback': 'M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 1 1 17-5ZM12 7v6M9 10h6',
  folder: 'M3 6h7l2 3h9v11H3z',
  plugin: 'M19.4 14.9C20.2 14.5 21 13.7 21 12.5a2.5 2.5 0 0 0-2.5-2.5H17V7a2 2 0 0 0-2-2h-2.5V3.5a2.5 2.5 0 0 0-5 0V5H5a2 2 0 0 0-2 2v3h1.5a2.5 2.5 0 0 1 0 5H3v3a2 2 0 0 0 2 2h3v-1.5a2.5 2.5 0 0 1 5 0V20h2a2 2 0 0 0 2-2v-3h1.5c.3 0 .6 0 .9-.1Z',
  computer: 'm4 3 6.5 18 3.2-7.3L21 10.5Z',
  flow: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9ZM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z',
  pet: 'M12 3.5c2.2 0 3.7 4.4 5.5 8.7 1.1 2.5 2 4.6 2.5 5.8-1.4-.5-2.8-1.8-4.2-3.4-1.2-1.4-2.5-2.1-3.8-2.1s-2.6.7-3.8 2.1C6.8 16.2 5.4 17.5 4 18c.5-1.2 1.4-3.3 2.5-5.8C8.3 7.9 9.8 3.5 12 3.5Z',
  env: 'M12 2.5 3.5 7v10L12 21.5 20.5 17V7L12 2.5ZM3.5 7 12 11.5 20.5 7M12 11.5v10',
  browser: 'M3 4h18v16H3zM3 9h18M6 6.5h.01M9 6.5h.01M12 6.5h.01',
  chevron: 'm9 5 7 7-7 7',
 };
 function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  for (const [key, value] of Object.entries({width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', 'data-agpa-settings-icon': ''})) svg.setAttribute(key, value);
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', paths[name] || paths.folder); svg.append(p); return svg;
 }
 const pages = new Map(), navigations = new Map();
 const DEV_ONLY_PAGES = new Set([]);
 let devMode = Boolean(globalThis.__AGPA_DEV_MODE__ ?? globalThis.__AGPA_APP_SETTINGS__?.devMode);
 delete globalThis.__AGPA_DEV_MODE__;
 const definitions = [['plugin','Plugin','plugin'],['computer','Computer use','computer'],['flow','Google Flow','flow'],['pet','Desktop pet','pet'],['env','Environment setup','env'],['browser','External browser','browser']];
 let active = false, host, dialog, nativeFrame, projectButton, pluginNavHeading = null, pluginNavGroup = null, scheduled = false, scheduleTimer = null, scheduleBurst = 0, scheduleBurstAt = 0, stopped = false;
 function setHidden(el, hidden) {
  if (!el) return;
  const next = Boolean(hidden);
  if (el.hidden !== next) el.hidden = next;
 }
 function setAttr(el, name, value) {
  if (!el) return;
  const str = String(value);
  if (el.getAttribute(name) !== str) el.setAttribute(name, str);
 }
 let pendingRestorePage = typeof globalThis.__AGPA_RELOAD_SETTINGS_PAGE__ === 'string' ? globalThis.__AGPA_RELOAD_SETTINGS_PAGE__ : null;
 delete globalThis.__AGPA_RELOAD_SETTINGS_PAGE__;
 let browserSection, browserVisible = false;
 function browserIsVisible() { return !!browserSection?.isConnected && !active && browserSection.checkVisibility(); }
 function notifyPage() {
  browserVisible = browserIsVisible();
  window.dispatchEvent(new CustomEvent('agpa:settings-page', {detail:{computerUse: active === 'computer', page: active || (browserVisible && 'browser')}}));
 }
 function mountBrowserSection(container) {
  if (!container) {browserSection?.remove();browserSection=null;return;}
  if (browserSection?.parentElement === container) return;
  browserSection?.remove();
  browserSection=document.createElement('section');
  browserSection.dataset.agpaExternalBrowser='';
  browserSection.setAttribute('aria-labelledby','agpa-external-browser-heading');
  const title=document.createElement('h3');title.id='agpa-external-browser-heading';i18n.set(title,'External browser');
  browserSection.append(title);container.append(browserSection);
 }
 let collapsed = false;
 try {collapsed = localStorage.getItem('agpa.settings.projectsCollapsed') === 'true';} catch {}
 const style = document.createElement('style'); style.id = 'agpa-settings-navigation-styles';
 style.textContent = `
  [data-agpa-settings-icon]{flex-shrink:0;opacity:.85;margin-right:3px}
  [data-testid^=settings-nav-item-]:not(.bg-sidebar-secondary)>[data-agpa-settings-icon]:not([data-project-style]){color:var(--secondary-foreground,#9d9d9d)}
  [data-agpa-native-settings-hidden]>:not([data-agpa-plugin-page]){display:none!important}
  [data-agpa-project-folder-native]{display:none!important}
  [data-agpa-external-browser]{margin-top:24px;display:flex;flex-direction:column;gap:8px;font-family:var(--agpa-settings-font,inherit)}
  [data-agpa-external-browser] :is(button,input,select,textarea){font-family:inherit}
  [data-agpa-external-browser]>h3{display:inline-flex;align-items:center;gap:6px;font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:var(--agpa-section-title-lh,1.4);color:var(--foreground,#0a0a0c);margin:0}
  [data-agpa-external-browser]>h3::after,.agpa-settings-page-title h2::after{content:var(--agpa-plugin-badge,"(plugin)") / "";font-size:11px;font-weight:500;line-height:1.4;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--primary,#2f75c3) 12%,transparent);color:var(--primary,#2f75c3);flex-shrink:0}
  [data-agpa-plugin-nav]>span::after{content:var(--agpa-plugin-nav-badge," (plugin)") / "";font-size:11px;font-weight:400;opacity:.68}
  [data-agpa-plugin-nav=plugin]>span::after,[data-agpa-plugin-nav-group] [data-agpa-plugin-nav]>span::after,[data-agpa-plugin-page=plugin] .agpa-settings-page-title h2::after{content:none}
  [data-agpa-plugin-page=plugin] .agpa-app-icon-section,[data-agpa-plugin-page=plugin] .agpa-plugin-update-section,[data-agpa-plugin-page=flow] .agpa-app-icon-section,[data-agpa-plugin-page=pet] .agpa-app-icon-section{margin-top:0}
  [data-agpa-plugin-page=plugin] .agpa-app-icon-section>h3::after,[data-agpa-plugin-page=plugin] .agpa-plugin-update-section>h3::after,[data-agpa-plugin-page=flow] .agpa-app-icon-section>h3::after,[data-agpa-plugin-page=pet] .agpa-app-icon-section>h3::after{content:none}
  [data-agpa-cu-nav-wrapper][hidden]{display:none!important}
  .agpa-settings-page{width:100%;flex:1 0 auto;min-height:100%;box-sizing:border-box;color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit)}
  .agpa-settings-page :is(button,input,select,textarea){font-family:inherit}
  .agpa-settings-page[hidden]{display:none!important}
  .agpa-settings-page-inner{max-width:672px;margin:0 auto;padding:24px;display:flex;flex-direction:column;gap:18px}
  .agpa-settings-page-title{display:flex;align-items:center;justify-content:space-between;gap:16px}
  .agpa-settings-page-title h2{font-size:var(--agpa-page-title-size,20px);font-weight:var(--agpa-page-title-weight,600);line-height:var(--agpa-page-title-lh,1.35);margin:0;display:flex;align-items:center;gap:8px;color:var(--foreground,#0a0a0c)}
  .agpa-settings-close{border:0;background:none;color:inherit;font-size:22px;cursor:pointer;padding:0 5px}
  [data-agpa-plugin-nav]{color:var(--secondary-foreground,#9d9d9d)}
  [data-agpa-plugin-nav][aria-current=page]{background:var(--sidebar-secondary,#333);color:var(--foreground,#ccc)}
  [data-agpa-plugin-nav][aria-current=page]>span{color:var(--foreground,#ccc)}
  [data-agpa-plugin-nav]:hover>span,[data-agpa-projects-toggle]:hover{color:var(--foreground,#ccc)}
  [data-agpa-cu-active] [data-testid^=settings-nav-item-].bg-sidebar-secondary{background:transparent;color:var(--secondary-foreground,#aaa)}
  [data-agpa-cu-active] [data-testid^=settings-nav-item-].bg-sidebar-secondary>span{color:var(--secondary-foreground,#aaa)}
  [data-agpa-projects-heading]{display:none}
  [data-agpa-projects-toggle]{display:flex;align-items:center;gap:5px;width:100%;border:0;padding:0;background:none;color:var(--secondary-foreground,#9d9d9d);font:inherit;font-size:14px;line-height:20px;cursor:pointer;text-align:left}
  [data-agpa-projects-toggle] svg:last-child{margin-left:auto;transition:transform .15s}
  [data-agpa-projects-toggle][aria-expanded=true] svg:last-child{transform:rotate(90deg)}
  [data-agpa-projects-group][data-collapsed=true]{display:none!important}
 `;
 document.head.append(style);
 function setActive(value) {
  const key = value === true ? 'computer' : value;
  if(key==='browser' && browserSection?.isConnected){dialog.querySelector('[data-testid=settings-nav-item-Browser]')?.click();return;}
  active = pages.get(key)?.isConnected ? key : false;
  for (const [id,page] of pages) setHidden(page, active !== id);
  if (nativeFrame) {
   nativeFrame.toggleAttribute('data-agpa-native-settings-hidden', !!active);
   nativeFrame.scrollTop = 0;
   try { nativeFrame.dispatchEvent(new Event('scroll')); } catch {}
  }
  dialog?.toggleAttribute('data-agpa-cu-active', !!active);
  for (const [id,nav] of navigations) setAttr(nav, 'aria-current', active === id ? 'page' : 'false');
  notifyPage();
 }
 function projectVisual(project,appearance,signature) {
  const visual = document.createElement('span'); visual.setAttribute('data-agpa-settings-icon', '');visual.setAttribute('aria-hidden', 'true');visual.setAttribute('data-project-style', signature);
  Object.assign(visual.style, {display:'inline-flex',alignItems:'center',justifyContent:'center',width:'16px',height:'16px',fontSize:'16px',lineHeight:'1',color:appearance?.color || 'inherit'});
  if (appearance?.kind === 'emoji') visual.textContent = appearance.emoji;
  else visual.append(globalThis.__AGProjectPresentation?.svg(appearance?.icon || (project?.remote ? 'cloud' : 'folder'),16) || icon('folder'));
  globalThis.__AGProjectPresentation?.remoteBadge(visual,!!appearance&&project?.remote);
  return visual;
 }
 function decorateProjectFolder() {
  const presentation=globalThis.__AGProjectPresentation;
  const heading=[...dialog.querySelectorAll('div.p-6 h2')].find(h=>h.getClientRects().length&&presentation?.byName(h.textContent.trim()));
  const project=heading&&presentation.byName(heading.textContent.trim());
  const appearance=project&&projectStyles.projects?.[project.id];
  const labels=appearance?[...heading.closest('div.p-6').querySelectorAll('span.truncate[data-tooltip-id]')].filter(label=>!label.childElementCount&&label.textContent.trim().replace(/[\\/]$/,'')===project.name):[];
  // A project may contain unrelated folders or duplicate basenames. Only the
  // single folder matching its unambiguous project identity gets that icon.
  const native=labels.length===1&&labels[0].parentElement.parentElement.querySelector(':scope > div.shrink-0 > svg:not([data-agpa-settings-icon])');
  for(const old of dialog.querySelectorAll('[data-agpa-project-folder-native]'))if(old!==native)old.removeAttribute('data-agpa-project-folder-native');
  for(const old of dialog.querySelectorAll('[data-agpa-project-folder-icon]'))if(!native||old.parentElement!==native.parentElement)old.remove();
  if(!native)return;
  native.setAttribute('data-agpa-project-folder-native','');
  const signature=JSON.stringify([project.id,project.remote,appearance]);
  const previous=native.parentElement.querySelector('[data-agpa-project-folder-icon]');
  if(previous?.getAttribute('data-project-style')===signature)return;
  const visual=projectVisual(project,appearance,signature);visual.setAttribute('data-agpa-project-folder-icon','');
  previous?previous.replaceWith(visual):native.parentElement.append(visual);
 }
 function navLabel(button) {
  if (!button) return '';
  const span = button.querySelector(':scope > span:not([data-agpa-settings-icon]):not([aria-hidden="true"]):not(.google-symbols)');
  return (span?.textContent ?? button.textContent ?? '').trim();
 }
 function hasNativeIcon(button) {
  return !!button?.querySelector(':scope > svg:not([data-agpa-settings-icon]),:scope > [data-icon],:scope > .google-symbols,:scope > span[aria-hidden="true"]:not([data-agpa-settings-icon]),:scope > span.material-symbols-outlined,:scope > span.material-icons');
 }
 function findPreferencesSectionGroup(appBtn) {
  let cur = appBtn?.parentElement;
  for (let depth = 0; depth < 4 && cur && cur !== dialog; depth++) {
   const prev = cur.previousElementSibling;
   if (prev && !prev.hasAttribute?.('data-agpa-plugin-nav-heading') && prev.querySelector?.('h2')) {
    return { group: cur, headingWrap: prev, headingEl: prev.querySelector('h2') };
   }
   cur = cur.parentElement;
  }
  return null;
 }
 function apply() {
  if (stopped) return;
  const app = document.querySelector('[data-testid=settings-nav-item-App]') ||
   document.querySelector('[data-testid=settings-nav-item-General]');
  const nextDialog = app?.closest('[role=dialog]');
  if (!nextDialog) {if (active || browserVisible) setActive(false); return;}
  dialog = nextDialog;
  for (const button of dialog.querySelectorAll('[data-testid^=settings-nav-item-]')) {
   const key = button.dataset.testid.slice('settings-nav-item-'.length);
   if (key === 'Account') continue;
   const nativeIcon = hasNativeIcon(button);
   if (paths[key]) {
    const added = button.querySelector('[data-agpa-settings-icon]');
    if (nativeIcon) added?.remove();
    else if (!added) button.prepend(icon(key));
    continue;
   }
   const project = globalThis.__AGProjectPresentation?.byName(navLabel(button) || key);
   if (!project && nativeIcon) {
    button.querySelector('[data-agpa-settings-icon]')?.remove();
    continue;
   }
   const appearance = project && projectStyles.projects?.[project.id];
   const signature = JSON.stringify([project?.id, project?.remote, appearance]);
   const previous = button.querySelector('[data-agpa-settings-icon]');
   if (previous?.getAttribute('data-project-style') === signature) {globalThis.__AGProjectPresentation?.remoteBadge(previous,!!appearance&&project?.remote);continue;}
   const visual = projectVisual(project,appearance,signature);
   previous ? previous.replaceWith(visual) : button.prepend(visual);
  }
  decorateProjectFolder();
  const browserNav = dialog.querySelector('[data-testid=settings-nav-item-Browser]');
  const browserLabel = navLabel(browserNav);
  const browserAnchor = browserNav && (dialog.querySelector('[data-testid=builtin-browser-download-dir-row],[data-testid=clear-browser-history-button]') ||
   [...dialog.querySelectorAll('div.p-6 h2,div.p-4 h2')].find(title => title.textContent.trim() === browserLabel));
  mountBrowserSection(browserAnchor?.closest('div.p-6,div.p-4'));
  const prefSection = findPreferencesSectionGroup(app);
  if (prefSection) {
   const siblingHeadingWrap = prefSection.group.nextElementSibling &&
    !prefSection.group.nextElementSibling.hasAttribute?.('data-agpa-plugin-nav-heading') &&
    prefSection.group.nextElementSibling.querySelector?.('h2')
    ? prefSection.group.nextElementSibling
    : null;
   const headingWrapClass = siblingHeadingWrap?.className || 'px-4 pt-4 pb-0.5';
   const headingElClass = siblingHeadingWrap?.querySelector?.('h2')?.className || prefSection.headingEl?.className || 'm-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground select-none';
   if (!pluginNavHeading?.isConnected) {
    pluginNavHeading = document.createElement('div');
    pluginNavHeading.dataset.agpaPluginNavHeading = '';
    const h2 = document.createElement('h2');
    i18n.set(h2, 'Plugin');
    pluginNavHeading.append(h2);
   }
   pluginNavHeading.className = headingWrapClass;
   const pluginHeadingH2 = pluginNavHeading.querySelector('h2');
   if (pluginHeadingH2) pluginHeadingH2.className = headingElClass;
   if (!pluginNavGroup?.isConnected) {
    pluginNavGroup = document.createElement('div');
    pluginNavGroup.dataset.agpaPluginNavGroup = '';
   }
   pluginNavGroup.className = prefSection.group.className || 'flex flex-col gap-0.5';
   if (prefSection.group.nextElementSibling !== pluginNavHeading) {
    prefSection.group.after(pluginNavHeading);
   }
   if (pluginNavHeading.nextElementSibling !== pluginNavGroup) {
    pluginNavHeading.after(pluginNavGroup);
   }
  } else {
   pluginNavHeading?.remove(); pluginNavHeading = null;
   pluginNavGroup?.remove(); pluginNavGroup = null;
  }
  const hasItemWrapper = prefSection ? app.parentElement !== prefSection.group : true;
  const itemWrapperClass = hasItemWrapper ? (app.parentElement?.className || '') : 'flex flex-col';
  let anchor = app.parentElement;
  for (const [key,labelKey,iconKey] of definitions) {
   let navigation = navigations.get(key);
   if (!navigation?.isConnected) {
    const wrapper = document.createElement('div'); wrapper.className = itemWrapperClass; wrapper.dataset.agpaCuNavWrapper = '';
    navigation = document.createElement('button'); navigation.type = 'button'; navigation.className = app.className.replace('bg-sidebar-secondary', 'hover:bg-sidebar-muted'); navigation.dataset.agpaPluginNav = key;
    if(key === 'computer') navigation.dataset.agpaCuNav = '';
    const label = document.createElement('span'); label.className = 'transition-colors select-none truncate flex-1 text-secondary-foreground'; i18n.set(label,labelKey);
    i18n.set(navigation,labelKey,{},'title');navigation.append(icon(iconKey),label);navigation.addEventListener('click',()=>setActive(key));wrapper.append(navigation);
    if (pluginNavGroup) pluginNavGroup.append(wrapper);
    else anchor.after(wrapper);
    navigations.set(key,navigation);
   } else if (pluginNavGroup && navigation.parentElement?.parentElement !== pluginNavGroup) {
    pluginNavGroup.append(navigation.parentElement);
   }
   anchor = navigation.parentElement;
   if (key === 'browser') setHidden(anchor, !!browserSection);
   else if (DEV_ONLY_PAGES.has(key)) setHidden(anchor, !devMode);
  }
  const heading = [...dialog.querySelectorAll('h2')].find(h => h.closest('div.p-6'));
  const frame = dialog.querySelector('[data-testid=settings-main-scroller]') ||
   heading?.closest('div.p-6')?.closest('div.flex.w-full.h-full.overflow-auto.min-h-0');
  if (frame && (host !== frame || !pages.get('computer')?.isConnected)) {
   nativeFrame?.removeAttribute('data-agpa-native-settings-hidden');
   for(const page of pages.values())page.remove();pages.clear();nativeFrame=frame;host=frame;
   for(const [key,labelKey,iconKey]of definitions){
    const page=document.createElement('div');page.className='agpa-settings-page';page.hidden=active!==key;page.dataset.agpaPluginPage=key;
    if(key==='computer')page.dataset.agpaComputerPage='';
    if(key==='flow')page.dataset.agpaFlowPage='';
    if(key==='pet')page.dataset.agpaPetPage='';
    if(key==='env')page.dataset.agpaEnvPage='';
    const inner=document.createElement('div');inner.className='agpa-settings-page-inner';const header=document.createElement('div');header.className='agpa-settings-page-title';const title=document.createElement('h2'),label=document.createElement('span');i18n.set(label,labelKey);title.append(icon(iconKey),label);header.append(title);inner.append(header);page.append(inner);host.append(page);pages.set(key,page);
   }
   if(active)nativeFrame.setAttribute('data-agpa-native-settings-hidden','');
   if(pendingRestorePage&&pages.get(pendingRestorePage)?.isConnected){const restoreKey=pendingRestorePage;pendingRestorePage=null;setActive(restoreKey);}
   else notifyPage();
  }
  if (browserSection && active === 'browser') setActive(false);
  else if (DEV_ONLY_PAGES.has(active) && !devMode) setActive(false);
  else if (browserIsVisible() !== browserVisible) notifyPage();
  // The project group is bounded by its native heading and next sibling list.
  // Never misclassify built-in sections (e.g., Agent/System) when upstream adds a new built-in tab.
  const projectHeading = [...dialog.querySelectorAll('h2')].find(h => {
   if (h.parentElement?.hasAttribute?.('data-agpa-plugin-nav-heading')) return false;
   const group = h.parentElement.nextElementSibling;
   if (!group || group.hasAttribute?.('data-agpa-plugin-nav-group')) return false;
   const items = [...group.querySelectorAll('[data-testid^=settings-nav-item-]')].filter(b => b.dataset.testid !== 'settings-nav-item-Account');
   if (!items.length) return false;
   if (items.some(b => Boolean(paths[b.dataset.testid.slice('settings-nav-item-'.length)]))) return false;
   return items.some(b => {
    const k = b.dataset.testid.slice('settings-nav-item-'.length);
    return Boolean(globalThis.__AGProjectPresentation?.byName(navLabel(b) || k)) || !hasNativeIcon(b);
   });
  });
  if (projectHeading) {
   const parent = projectHeading.parentElement, group = parent.nextElementSibling;
   setAttr(projectHeading, 'data-agpa-projects-heading', ''); setAttr(group, 'data-agpa-projects-group', ''); setAttr(group, 'data-collapsed', String(collapsed));
   if (!projectButton?.isConnected || projectButton.parentElement !== parent) {
    projectButton?.remove(); projectButton = document.createElement('button'); projectButton.type = 'button'; projectButton.dataset.agpaProjectsToggle = '';
    const label = document.createElement('span'); i18n.set(label, 'Projects'); projectButton.append(icon('folder'), label, icon('chevron'));
    projectButton.addEventListener('click', () => {collapsed = !collapsed; try {localStorage.setItem('agpa.settings.projectsCollapsed', String(collapsed));} catch {} apply();}); parent.append(projectButton);
   }
   group.id ||= 'agpa-settings-project-list';setAttr(projectButton, 'aria-controls', group.id);
   setAttr(projectButton, 'aria-expanded', String(!collapsed));
  }
  observer?.takeRecords?.();
 }
 function runApply() {scheduled = false; scheduleTimer = null; if (!stopped) apply();}
 function schedule() {
  if (scheduled || scheduleTimer || stopped) return;
  const now = Date.now();
  if (now - scheduleBurstAt > 16) {scheduleBurst = 0; scheduleBurstAt = now;}
  scheduleBurst++;
  if (scheduleBurst <= 4 && typeof queueMicrotask === 'function') {
   scheduled = true; queueMicrotask(runApply);
  } else {
   scheduleTimer = setTimeout(runApply, scheduleBurst > 24 ? 120 : 16);
  }
 }
 function onClick(event) {if (event.target.closest('[data-testid^=settings-nav-item-]')) setActive(false);}
 document.addEventListener('click', onClick, true);
 window.addEventListener('agpa:project-presentation',schedule);
 const observer = new MutationObserver(records => {
  const watched = '[role=dialog],[data-testid^=settings-nav-item-],[data-agpa-plugin-page]' +
   (dialog?.isConnected ? ',[data-testid=project-header],[data-sidebar-section-drop-id]' : '');
  if (globalThis.__AGPAAffectsRegion?.(records, watched) === false) return;
  if (records.some(r => r.attributeName !== 'style' || (browserSection && r.target.contains(browserSection)))) schedule();
 }); observer.observe(document.body, {subtree: true, childList: true, attributes:true, attributeFilter:['data-project-icon','data-project-label','style']});
 globalThis.__AGSettingsNavigation = {version: VERSION, getPage(key='computer') {if(key==='browser' && browserSection?.isConnected)return browserSection;return pages.get(key)?.isConnected ? pages.get(key).firstElementChild : null;}, isOpen: (key='computer') => active === key || (key==='browser' && browserIsVisible()),
  setProjectStyles(next) {projectStyles = next || {projects:{}};schedule();},
  setDevMode(next) {const flag = Boolean(next); if (devMode === flag) return; devMode = flag; if (!devMode && DEV_ONLY_PAGES.has(active)) setActive(false); schedule();},
  open(key='computer') {if (DEV_ONLY_PAGES.has(key) && !devMode) return; apply(); setActive(key);}, icon,
  destroy() {stopped = true; if (scheduleTimer) {clearTimeout(scheduleTimer); scheduleTimer = null;} observer.disconnect(); browserSection?.remove();browserSection=null;setActive(false); document.removeEventListener('click', onClick, true);window.removeEventListener('agpa:project-presentation',schedule); for(const page of pages.values())page.remove();for(const navigation of navigations.values())navigation.parentElement?.remove(); pluginNavHeading?.remove(); pluginNavHeading = null; pluginNavGroup?.remove(); pluginNavGroup = null; projectButton?.remove(); for (const e of document.querySelectorAll('[data-agpa-project-folder-native]')) e.removeAttribute('data-agpa-project-folder-native'); for (const e of document.querySelectorAll('[data-agpa-settings-icon]')) e.remove(); for (const e of document.querySelectorAll('[data-agpa-projects-heading],[data-agpa-projects-group]')) {e.removeAttribute('data-agpa-projects-heading');e.removeAttribute('data-agpa-projects-group');e.removeAttribute('data-collapsed');} style.remove(); delete globalThis.__AGSettingsNavigation;}};
 schedule();
})();
