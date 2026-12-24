/* Guided desktop access in a dedicated native Settings page. */
(() => {
 'use strict';
 const VERSION = '1.5.14';
 if (globalThis.__AGComputerUse?.version === VERSION) return;
 globalThis.__AGComputerUse?.destroy();
 const i18n = globalThis.__AGPAI18n;
 const savedDraft = globalThis.__AGPA_CU_DRAFT__;
 delete globalThis.__AGPA_CU_DRAFT__;
 const pending = new Map();
 let section, toggle, state = {}, busy = false, draft = typeof savedDraft === 'string' ? savedDraft : savedDraft?.apps;
 let scopeDraft = savedDraft?.scope, scheduled = false, scheduleTimer = null, scheduleBurst = 0, scheduleBurstAt = 0, destroyed = false, refreshing = false;
 let checksSignature = '', autoQueued = false, pendingAction = null, actionEpoch = 0, stopRequested = false;
 const errors = {
  selectApps: 'Choose at least one application executable.', invalidApp: 'Use an existing absolute executable path for each application.',
  serverConflict: 'This MCP server name is already used. Resolve the conflict in native MCP settings.',
  invalidConfig: 'The MCP configuration could not be read. Fix it in native MCP settings first.',
  configChanged: 'The MCP configuration changed. Refresh and try again.',
  installFirst: 'Install Cua Driver first.', connectFirst: 'Enable computer use first.',
  protocolFailed: 'The driver did not complete the MCP check. Review desktop setup and reconnect.',
  desktopUnavailable: 'The desktop session could not be detected. Sign in to your desktop and select Refresh status.',
  operationFailed: 'Computer-use setup failed. Check the setup guide and try again.',
  skillConflict: 'The computer-use skill was edited locally. Resolve the conflict before connecting.',
  unownedDriver: 'The driver folder is not a verified plugin installation. It was left untouched.',
 };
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
 function node(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) if (key === 'text') element.textContent = value; else element.setAttribute(key, value);
  for (const child of children) element.append(child);
  i18n.attrs(element, attributes); return element;
 }
 function icon(path, size = 16) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const attrs = {width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
   stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round',
   'stroke-linejoin': 'round', 'aria-hidden': 'true'};
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  const line = document.createElementNS(svg.namespaceURI, 'path');
  line.setAttribute('d', path);
  svg.append(line);
  return svg;
 }
 function scope() {return scopeDraft || state.scope || 'desktop';}
 function selectedApps() {return section.querySelector('textarea').value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);}
 function rows(checks, step, withUpdates = false) {
  return checks.map(check => {
   const active = step === check.id && (check.id !== 'driver' || !check.passed || state.operation === 'install');
   const marker = node('span', {class: active ? 'agpa-cu-spinner' : `agpa-cu-check-icon ${check.passed ? 'passed' : 'pending'}`, 'aria-hidden':'true', text:active ? '' : check.passed ? '✓' : '●'});
   const label = node('span', {class:'agpa-cu-check-label'}, node('span', {text:check.label}));
   if (check.id === 'driver' && state.installed) {
    label.append(node('span', {class:'agpa-cu-check-version',text:state.driverVersion}));
    if(withUpdates) {
     const button = node('button',{type:'button',class:'agpa-cu-update-button','data-cu-updates':'','aria-label':'Check for Cua Driver updates',title:'Check for Cua Driver updates'});
     const svg = icon('M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1', 14);
     if(state.updates?.checking)svg.classList.add('agpa-cu-rotating');button.append(svg);
     button.addEventListener('click',()=>{section.querySelector('[data-cu-update-dialog]').showModal();act('updates');});label.append(button);
    }
   }
   return node('li',{'data-cu-check-id':check.id,'data-passed':String(check.passed),'data-working':String(active)},marker,label,node('span',{class:'agpa-cu-check-state',text:active?'Working…':check.passed?'Passed':check.failed?'Failed':'Pending'}));
  });
 }
 function paintConnection({working, switchOn}, checks) {
  const status = section.querySelector('[data-cu-connection]');
  const hasCheck = (id) => checks.some(check => check.id === id && check.passed);
  const pending = !hasCheck('protocol') || !hasCheck('native');
  const captureFailed = checks.some(check => check.id === 'capture' && check.failed);
  const desktopUnavailable = state.enabled && !hasCheck('desktop');
  const loginRequired = state.needsHelper && state.helperInstalled &&
   ['signInRequired', 'unknown'].includes(state.helperState);
  const attention = state.error || desktopUnavailable || captureFailed;
  const connected = state.enabled && !pending && !attention;
  status.dataset.status = working ? 'working' : attention ? 'attention' : connected ? 'connected' : 'pending';
  i18n.set(status.lastElementChild, working ? 'Working…' : attention ? 'Needs attention' : connected ? 'Connected' : 'Pending');

  const notice = section.querySelector('[data-cu-operation]');
  const recovery = section.querySelector('[data-cu-open-checks]');
  let message = '';
  let action = null;
  if (pendingAction === 'disconnect' || (stopRequested && state.operation)) message = 'Disabling…';
  else if (!state.platform && !state.error) message = 'Loading…';
  else if (state.error) message = errors[state.error] || errors.operationFailed;
  else if (state.enabled && !working) {
   if (desktopUnavailable) {
    if (loginRequired) {
     message = 'Log out of Linux, then sign back in. Locking and unlocking the screen is not enough.';
     action = ['Refresh status', '[data-cu-status]'];
    } else if (state.needsHelper) {
     message = 'Desktop access needs activation';
     action = ['Repair desktop helper', '[data-cu-helper]'];
    } else {
     message = errors.desktopUnavailable;
     action = ['Refresh status', '[data-cu-status]'];
    }
   } else if (captureFailed) action = ['Test screen capture', '[data-cu-capture]'];
   else if (pending) action = ['Check connection', '[data-cu-check]'];
  }
  i18n.set(notice, message);
  setHidden(notice, !message);
  setHidden(recovery, !switchOn || !action);
  if (action) {
   const [label, target] = action;
   i18n.set(recovery, label);
   if (recovery.dataset.target !== target) recovery.dataset.target = target;
  }
 }
 function paint() {
  if (!section || destroyed) return;
  const t = (selector, text, params) => i18n.set(section.querySelector(selector), text, params);
  const controls = globalThis.__AGPAComputerUseControlState(state, {busy, pendingAction, stopRequested});
  const {working, switchOn} = controls;
  const details = section.querySelector('.agpa-cu-advanced');
  setHidden(section.querySelector('[data-cu-content]'), !switchOn);
  if (!switchOn) {
   if (details.open) details.open = false;
   for (const dialog of section.querySelectorAll('[data-cu-update-dialog][open], [data-cu-confirm-removal][open]')) dialog.close();
  }
  setAttr(toggle, 'aria-checked', String(switchOn));
  const disabling = pendingAction === 'disconnect' || (stopRequested && !!state.operation);
  setAttr(toggle, 'aria-busy', String(disabling || !state.platform));
  i18n.set(toggle, switchOn ? 'Disconnect the agent and keep setup.' : 'Enable computer use with your saved access settings.', {}, 'title');
  t('[data-cu-scope-summary]', scope() === 'desktop'
   ? 'Antigravity can see and interact with your entire desktop.'
   : 'Limit desktop access to applications you choose.');
  t('[data-cu-removal]', state.removal?.skillRetained ? 'Computer use removed. Your locally edited skill was kept; rename or remove it before setting up again.' : 'Computer use removed. Select Enable computer use for a fresh setup.');
  setHidden(section.querySelector('[data-cu-removal]'), !state.removal);
  const checks = globalThis.__AGPAComputerUseChecks(state, globalThis.__AGNativeMcp?.status());
  paintConnection(controls, checks);
  const step = state.progress?.step || (refreshing ? 'native' : null);
  const checksKey = JSON.stringify([checks, i18n.language, state.driverVersion, step, state.updates?.checking, switchOn]);
  if (checksKey !== checksSignature) {
   checksSignature = checksKey;
   section.querySelector('[data-cu-checks]').replaceChildren(...rows(switchOn?checks:checks.filter(check=>check.id==='driver'),step,true));
   section.querySelector('[data-cu-progress-checks]').replaceChildren(...rows(checks,step));
  }
  const inProgress = working || refreshing;
  t('[data-cu-progress-title]',inProgress?'Setting up computer use':state.error?'Setup needs attention':!state.enabled?'Computer use is stopped':state.needsHelper?'Desktop access needs activation':'Computer use is enabled');
  t('[data-cu-progress-label]',state.error?(errors[state.error]||errors.operationFailed):state.progress?.label||(refreshing?'Connecting tools to Antigravity…':inProgress?'Preparing computer use…':state.needsHelper?'Log out of Linux, then sign back in. Locking and unlocking the screen is not enough.':'Start a new conversation to use your desktop tools.'));
  const indicator=section.querySelector('[data-cu-progress-indicator]');indicator.classList.toggle('agpa-cu-spinner',inProgress);
  const symbol=inProgress?'':state.error||state.needsHelper||!state.enabled?'●':'✓';if(indicator.textContent!==symbol)indicator.textContent=symbol;
  const download=state.progress?.download;
  setHidden(section.querySelector('[data-cu-download]'), !download?.received);
  t('[data-cu-download]',download?.total?'Downloaded {received} of {total} MB':'Downloaded {received} MB',{received:((download?.received||0)/1048576).toFixed(1),total:((download?.total||0)/1048576).toFixed(1)});
  t('[data-cu-progress-close]',inProgress?'Continue in background':'Done');
  setHidden(section.querySelector('[data-cu-progress-stop]'),
   !inProgress || (pendingAction !== 'setup' && state.operation !== 'setup'));
  const update=state.updates;
  t('[data-cu-update-title]',!update||update.checking?'Checking Cua Driver updates…':update.error?'Could not check for updates':update.available?'Cua Driver {version} is available':'Cua Driver is up to date',{version:update?.version||'—'});
  t('[data-cu-update-description]',update?.error?'Check your connection and try again.':!update||update.checking?'Checking official Cua Driver releases…':'Reviewed version: {reviewed}. Latest upstream version: {latest}.',{reviewed:update?.reviewedVersion||'—',latest:update?.version||'—'});
  setHidden(section.querySelector('[data-cu-update-spinner]'), !update?.checking);
  setHidden(section.querySelector('[data-cu-update-preview]'), !update?.prerelease);
  setHidden(section.querySelector('[data-cu-release-link]'), !update?.url);
  if(update?.url)section.querySelector('[data-cu-release-link]').href=update.url;
  for (const input of section.querySelectorAll('[name=agpa-cu-scope]')) {input.checked = input.value === scope();input.disabled = working;}
  setHidden(section.querySelector('[data-cu-app-scope]'), scope() !== 'apps');
  const textarea = section.querySelector('textarea');
  if (draft === undefined) textarea.value = (state.apps?.length ? state.apps : state.suggestedApps || []).join('\n');
  const select = section.querySelector('select'); const signature = JSON.stringify(state.availableApps || []);
  if (select.dataset.signature !== signature) {
   select.dataset.signature = signature; select.replaceChildren();
   for (const choice of state.availableApps || []) select.append(node('option', {value: choice.executable, text: choice.name}));
  }
  for (const button of section.querySelectorAll('button')) button.disabled = working;
  const changed=globalThis.__AGPAComputerUseAccessChanged(state,{scope:scope(),apps:selectedApps()});
  const apply=section.querySelector('[data-cu-connect]');
  setHidden(apply, !state.enabled || !changed);
  apply.disabled = working || apply.hidden;
  apply.classList.toggle('agpa-cu-primary',!apply.disabled);
  setHidden(section.querySelector('[data-cu-driver-upgrade]'), !state.driverUpgrade);
  section.querySelector('[data-cu-check]').disabled ||= !state.enabled;
  setHidden(section.querySelector('[data-cu-capture]'), scope() !== 'desktop');
  section.querySelector('[data-cu-capture]').disabled ||= !state.enabled || !!state.needsHelper || state.scope !== 'desktop';
  setHidden(section.querySelector('[data-cu-helper]'), !state.needsHelper || !state.installed || ['signInRequired', 'unknown'].includes(state.helperState));
  const macosPerms = section.querySelector('[data-cu-macos-permissions]');
  if (macosPerms) {
   setHidden(macosPerms, state.platform !== 'darwin');
   for (const btn of macosPerms.querySelectorAll('button')) btn.disabled = false;
  }
  section.querySelector('[data-cu-remove]').disabled ||= !state.installed && !state.registered && !state.skillReady;
  toggle.disabled = !state.platform || disabling || pendingAction==='uninstall' || state.operation==='uninstall';
  const guideLink = section.querySelector('[data-cu-guide-link]');
  if (guideLink) {
   const lang = i18n.language;
   const docPath = lang === 'zh' ? 'docs/COMPUTER_USE.md' : lang === 'zh-TW' ? 'docs/zh-TW/COMPUTER_USE.md' : 'docs/en/COMPUTER_USE.md';
   guideLink.href = 'https://github.com/L245T/antigravity-plugin/blob/main/' + docPath;
  }
  const updateButton=section.querySelector('[data-cu-updates]');if(updateButton)updateButton.disabled=working||!!update?.checking;
  section.querySelector('[data-cu-progress-close]').disabled=false;section.querySelector('[data-cu-update-close]').disabled=false;
  section.querySelector('[data-cu-progress-stop]').disabled=false;
 }
 async function request(action, value) {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
   const timer = setTimeout(() => {pending.delete(id);reject(Error('timeout'));}, 20000);
   pending.set(id, {resolve, reject, timer});
   try {globalThis.__agpaComputerUse(JSON.stringify({requestId: id, action, value}));}
   catch (error) {clearTimeout(timer);pending.delete(id);reject(error);}
  });
 }
 async function refreshNative() {
  if (refreshing || destroyed) return;
  refreshing = true;
  let timer;
  try {await Promise.race([globalThis.__AGNativeMcp?.refresh(), new Promise(resolve => {timer = setTimeout(resolve, 12000);})]);} catch { /* The checklist can still report whether Antigravity detects the server. */ }
  finally {clearTimeout(timer);refreshing = false;paint();maybeVerify();}
 }
 function receive(next) {
  const previousAction=state.operation;
  const completed = !!state.operation && !next.operation;
  if (completed && ['setup','connect'].includes(previousAction) && !next.error) {draft = undefined;scopeDraft = undefined;}
  state = next;if(!state.enabled&&!state.operation)stopRequested=false;paint();
  if (completed && ['setup','uninstall','connect','check'].includes(previousAction) && !state.error) refreshNative();
  maybeVerify();
 }
 function maybeVerify() {
  if(destroyed||autoQueued||busy||refreshing||!state.autoCapturePending||!globalThis.__AGSettingsNavigation?.isOpen())return;
  autoQueued=true;queueMicrotask(async()=>{try{if(!destroyed&&!busy)await act('verify');}finally{autoQueued=false;}});
 }
 async function act(action) {
  if (busy && action !== 'disconnect') return;
  const epoch=++actionEpoch;if(action==='disconnect')stopRequested=true;else if(action==='setup')stopRequested=false;pendingAction=action;busy = true;
  try {
   paint();
   if (action === 'install' || (action === 'setup' && !state.installed)) {section.querySelector('[data-cu-progress-dialog]').showModal();section.querySelector('[data-cu-progress-close]').focus();}
   const apps = selectedApps();
   const next = await request(action, ['setup', 'connect'].includes(action) ? {scope: scope(), apps} : true);
   if(epoch!==actionEpoch)return;
   receive(next);
   if (['connect', 'disconnect', 'refresh'].includes(action) && !state.error) void refreshNative();
   if (['setup', 'connect'].includes(action) && !state.error && !state.operation) {draft = undefined;scopeDraft = undefined;}
  } catch {if(epoch===actionEpoch)state = {...state, error: 'operationFailed'};}
  finally {if(epoch===actionEpoch){busy = false;pendingAction=null;paint();maybeVerify();}}
 }
 function build() {
  const scopes = node('fieldset', {class: 'agpa-cu-scopes'}, node('legend', {text: 'Access scope'}));
  const options = node('div', {class: 'agpa-cu-scope-options'});
  for (const [value, title, path] of [
   ['desktop', 'Entire desktop', 'M3 4h18v13H3zM8 21h8M12 17v4'],
   ['apps', 'Selected apps', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
  ]) {
   const radio = node('input', {type: 'radio', name: 'agpa-cu-scope', value});
   radio.addEventListener('change', () => {scopeDraft = value;paint();});
   options.append(node('label', {class: 'agpa-cu-scope-option'}, radio, icon(path), node('span', {text: title})));
  }
  scopes.append(options);
  const textarea = node('textarea', {rows: '3', class: 'agpa-cu-apps', 'aria-label': 'Allowed application executables', placeholder: 'One absolute executable path per line'});
  if (draft !== undefined) textarea.value = draft;
  textarea.addEventListener('input', () => {draft = textarea.value;paint();});
  const select = node('select', {'aria-label': 'Detected applications', class: 'agpa-cu-apps'});
  const add = node('button', {type: 'button', class: 'agpa-app-icon-option', text: 'Add application'});
  add.addEventListener('click', () => {if (!select.value) return;const apps = new Set(selectedApps());apps.add(select.value);draft = textarea.value = [...apps].join('\n');paint();});
  const apps = node('div', {'data-cu-app-scope': '', class: 'agpa-cu-selected'}, node('div', {class: 'agpa-patch-actions'}, select, add), textarea);
  const enable = node('button', {type: 'button', class: 'agpa-app-icon-option agpa-cu-primary', 'data-cu-connect': '', text: 'Apply access changes'});
  enable.addEventListener('click', () => act('setup'));
  toggle=node('button',{type:'button',class:'agpa-cu-enable-switch',role:'switch','aria-label':'Computer use','aria-checked':'false','data-cu-toggle':''},
   node('span',{class:'agpa-cu-switch-track','aria-hidden':'true'},node('span',{class:'agpa-cu-switch-thumb'})));
  toggle.addEventListener('click', () => act(toggle.getAttribute('aria-checked') === 'true' ? 'disconnect' : 'setup'));
  const upgrade = node('button', {type:'button',class:'agpa-app-icon-option','data-cu-driver-upgrade':'',text:'Install update',hidden:''});
  upgrade.addEventListener('click', () => act('install'));
  const advancedActions = node('div', {class: 'agpa-patch-actions','data-cu-advanced-actions':''},upgrade);
  for (const [action, key, label] of [['setupHelper', 'helper', 'Repair desktop helper'], ['check', 'check', 'Check connection'], ['refresh', 'status', 'Refresh status'], ['capture', 'capture', 'Test screen capture']]) {
   const button = node('button', {type: 'button', class: 'agpa-app-icon-option', [`data-cu-${key}`]: '', text: label});
   button.addEventListener('click', () => act(action));advancedActions.append(button);
  }
  const remove = node('button', {type:'button',class:'agpa-app-icon-option agpa-cu-danger','data-cu-remove':'',text:'Remove computer use'});
  remove.addEventListener('click', () => {removal.showModal();cancel.focus();});
  const cancel = node('button', {type:'button',class:'agpa-app-icon-option',text:'Cancel'});
  cancel.addEventListener('click', () => removal.close());
  const confirm = node('button', {type:'button',class:'agpa-app-icon-option agpa-cu-danger','data-cu-remove-confirm':'',text:'Remove computer use'});
  confirm.addEventListener('click', () => {removal.close();act('uninstall');});
  const removal = node('dialog', {class:'agpa-cu-confirm','data-cu-confirm-removal':'','aria-labelledby':'agpa-cu-remove-title','aria-describedby':'agpa-cu-remove-description'},
   node('h3',{id:'agpa-cu-remove-title',text:'Remove computer use?'}),
   node('div',{id:'agpa-cu-remove-description'},
   node('p',{text:'Remove the plugin-managed driver, MCP entry, generated skill and setup preferences? You can then enable computer use again to reinstall.'}),
   node('p',{class:'agpa-cu-muted',text:'Other MCP servers, conversations and edited skills are kept. The shared GNOME helper and other Cua installations are kept.'})),
   node('div',{class:'agpa-patch-actions'}, cancel,confirm));
  const progressClose=node('button',{type:'button',class:'agpa-app-icon-option','data-cu-progress-close':'',text:'Continue in background'});
  const progressStop=node('button',{type:'button',class:'agpa-app-icon-option','data-cu-progress-stop':'',text:'Cancel setup'});
  const progressDialog=node('dialog',{class:'agpa-cu-confirm agpa-cu-progress','data-cu-progress-dialog':'','aria-labelledby':'agpa-cu-progress-title'},
   node('h3',{id:'agpa-cu-progress-title'},node('span',{'data-cu-progress-indicator':'','aria-hidden':'true'}),node('span',{'data-cu-progress-title':''})),
   node('p',{'data-cu-progress-label':'',role:'status','aria-live':'polite'}),
   node('p',{class:'agpa-cu-muted','data-cu-download':''}),
   node('ul',{class:'agpa-cu-checks','data-cu-progress-checks':'','aria-label':'Connection checks'}),
   node('div',{class:'agpa-patch-actions'},progressStop,progressClose));
  progressClose.addEventListener('click',()=>progressDialog.close());progressStop.addEventListener('click',()=>act('disconnect'));
  const updateClose=node('button',{type:'button',class:'agpa-app-icon-option','data-cu-update-close':'',text:'Done'});
  const updateDialog=node('dialog',{class:'agpa-cu-confirm','data-cu-update-dialog':'','aria-labelledby':'agpa-cu-update-title'},
   node('h3',{id:'agpa-cu-update-title'},node('span',{class:'agpa-cu-spinner','data-cu-update-spinner':'','aria-hidden':'true'}),node('span',{'data-cu-update-title':''})),
   node('p',{'data-cu-update-description':'',role:'status','aria-live':'polite'}),
   node('p',{class:'agpa-cu-muted','data-cu-update-preview':'',text:'This upstream release is marked as a prerelease.'}),
   node('p',{class:'agpa-cu-muted',text:'The plugin installs its reviewed driver version. New driver support arrives through plugin updates.'}),
   node('a',{'data-cu-release-link':'',target:'_blank',rel:'noopener noreferrer',text:'View official release notes'}),
   node('div',{class:'agpa-patch-actions'},updateClose));
  updateClose.addEventListener('click',()=>updateDialog.close());
  const summary = node('summary', {}, icon('m9 5 7 7-7 7', 14),
   node('span', {text: 'Connection details'}),
   node('span', {class:'agpa-cu-connection', 'data-cu-connection':'', role:'status'},
    node('span', {class:'agpa-cu-status-dot', 'aria-hidden':'true'}), node('span')));
  const details = node('details', {class: 'agpa-cu-advanced'}, summary,
   node('ul', {class:'agpa-cu-checks', 'data-cu-checks':'', 'aria-label':'Connection checks'}),
   advancedActions,
   node('div', {class: 'agpa-cu-maintenance'},
    node('a', {'data-cu-guide-link': '', href: 'https://github.com/L245T/antigravity-plugin/blob/main/docs/COMPUTER_USE.md', target: '_blank', rel: 'noopener noreferrer', text: 'Computer-use setup guide'}), remove));
  const openChecks = node('button', {type:'button', class:'agpa-cu-text-action', 'data-cu-open-checks':'', hidden:''});
  openChecks.addEventListener('click', () => {
   details.open = true;
   const action = details.querySelector(openChecks.dataset.target);
   if (action && !action.hidden && !action.disabled) action.focus();
   else summary.focus();
  });
  const openAccessibility = node('button', {type:'button', class:'agpa-app-icon-option', 'data-cu-perm-accessibility':'', text:'Open Settings'});
  openAccessibility.addEventListener('click', () => {request('openPermission', 'accessibility').catch(() => {});});
  const openScreenRecording = node('button', {type:'button', class:'agpa-app-icon-option', 'data-cu-perm-screen':'', text:'Open Settings'});
  openScreenRecording.addEventListener('click', () => {request('openPermission', 'screenRecording').catch(() => {});});
  const macosPermissions = node('div', {class:'agpa-cu-group', 'data-cu-macos-permissions':'', hidden:''},
   node('h3', {class:'agpa-cu-group-title', text:'macOS Permissions'}),
   node('div', {class:'agpa-cu-card'},
    node('div', {class:'agpa-cu-row'},
     node('div', {class:'agpa-cu-row-copy'},
      node('span', {class:'agpa-cu-row-title', text:'Accessibility'}),
      node('p', {class:'agpa-cu-muted', text:'Allow Antigravity to click, type, and interact with windows.'})),
     node('div', {class:'agpa-patch-actions'}, openAccessibility)),
    node('div', {class:'agpa-cu-row'},
     node('div', {class:'agpa-cu-row-copy'},
      node('span', {class:'agpa-cu-row-title', text:'Screen Recording'}),
      node('p', {class:'agpa-cu-muted', text:'Allow Antigravity to capture the desktop and window contents.'})),
     node('div', {class:'agpa-patch-actions'}, openScreenRecording))));
  section = node('section', {class: 'agpa-cu-panel', 'data-agpa-computer-use-setting': ''},
   node('p', {class: 'agpa-cu-summary', text: 'Let Antigravity use your desktop.'}),
   node('div', {class: 'agpa-cu-content', 'data-cu-content': '', hidden: ''},
    scopes, node('p', {class:'agpa-cu-muted', 'data-cu-scope-summary':''}), apps,
    node('div', {class: 'agpa-cu-controls'}, enable), macosPermissions, details),
   node('p', {class: 'agpa-cu-operation', 'data-cu-operation': '', role: 'status', hidden:''}),
   openChecks,
   node('p', {class:'agpa-cu-muted', 'data-cu-removal':'', role:'status', hidden:''}),
   removal, progressDialog, updateDialog);
  pollStatus();
 }
 function apply() {
  if (destroyed) return;
  const parent = globalThis.__AGSettingsNavigation?.getPage();
  if (!parent) return;
  if (!section) build();
  const header = parent.querySelector('.agpa-settings-page-title');
  if (header && toggle.parentElement !== header) header.append(toggle);
  else if (!header && toggle.parentElement !== section) section.prepend(toggle);
  if (section.parentElement !== parent) parent.append(section);
  paint();
  observer?.takeRecords?.();
 }
 const style = node('style', {id: 'agpa-computer-use-styles', text: `
  .agpa-cu-panel,.agpa-cu-content{display:flex;flex-direction:column;gap:18px;color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit)}
  .agpa-cu-panel :is(button,input,select,textarea){font-family:inherit}
  [data-agpa-computer-page] .agpa-settings-page-inner{gap:8px}
  .agpa-cu-panel p{margin:0;line-height:var(--agpa-row-desc-lh,1.45)}
  .agpa-cu-summary,.agpa-cu-muted{color:var(--muted-foreground,#71717a);font-size:var(--agpa-row-desc-size,12.25px)}
  .agpa-cu-summary{padding-bottom:6px}
  .agpa-cu-group{display:flex;flex-direction:column;gap:8px}
  .agpa-cu-group-title{font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:var(--agpa-section-title-lh,1.4);margin:0;color:var(--foreground,#0a0a0c)}
  .agpa-cu-card{display:flex;flex-direction:column;border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
  .agpa-cu-row{box-sizing:border-box;width:100%;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3))}
  .agpa-cu-row+.agpa-cu-row{border-top:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-cu-row-copy{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
  .agpa-cu-row-title{font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);line-height:var(--agpa-row-title-lh,1.4);color:var(--foreground,#0a0a0c)}
  .agpa-cu-operation{font-size:13px;color:var(--foreground,#0a0a0c);border-left:2px solid #d97706;padding-left:10px}
  .agpa-cu-enable-switch{display:inline-flex;align-items:center;margin-inline-start:auto;padding:0 !important;border:0 !important;background:transparent !important;box-shadow:none !important;cursor:pointer;flex-shrink:0}
  .agpa-cu-enable-switch:focus-visible,.agpa-cu-scope-option:has(input:focus-visible){outline:2px solid var(--primary,#2f75c3);outline-offset:2px;border-radius:999px}
  .agpa-cu-enable-switch:disabled{opacity:.5;cursor:wait}
  .agpa-cu-switch-track{display:block;position:relative;width:var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11));height:var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6));background:var(--agpa-switch-off-bg,color-mix(in srgb,var(--foreground,#0a0a0c) 16%,var(--card,var(--background,#fff))));border-radius:9999px;transition:background-color .2s ease-in-out}
  .agpa-cu-switch-thumb{position:absolute;top:50%;left:0;width:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));height:var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4));border-radius:9999px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.04);transform:translate(var(--agpa-switch-off-x,calc((var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%);transition:transform .2s ease-in-out}
  .agpa-cu-enable-switch[aria-checked=true] .agpa-cu-switch-track{background:var(--primary,var(--color-primary,var(--agpa-switch-on-bg,#2f71e3)))}
  .agpa-cu-enable-switch[aria-checked=true] .agpa-cu-switch-thumb{transform:translate(var(--agpa-switch-on-x,calc(var(--agpa-switch-w,calc(var(--spacing,.25rem) * 11)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4)) - (var(--agpa-switch-h,calc(var(--spacing,.25rem) * 6)) - var(--agpa-switch-thumb,calc(var(--spacing,.25rem) * 4))) / 2)),-50%)}
  .agpa-cu-controls{display:flex}.agpa-cu-controls:not(:has(button:not([hidden]))){display:none}
  .agpa-cu-scopes{border:0;padding:0;margin:0;min-width:0;display:flex;flex-direction:column;gap:8px}
  .agpa-cu-scopes legend{font-size:var(--agpa-section-title-size,14px);font-weight:var(--agpa-section-title-weight,500);line-height:1.4;margin:0 0 8px;padding:0;color:var(--foreground,#0a0a0c)}
  .agpa-cu-scope-options{display:inline-grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;background:var(--secondary,rgba(10,10,12,.06));padding:3px;border-radius:999px}
  .agpa-cu-scope-option{position:relative;display:flex;justify-content:center;align-items:center;gap:6px;padding:6px 14px;border-radius:999px;background:transparent;color:var(--secondary-foreground,#3f3f46);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);cursor:pointer;text-align:center;transition:background .15s,color .15s,box-shadow .15s}
  .agpa-cu-scope-option:has(input:checked){background:var(--background,#fff);color:var(--foreground,#0a0a0c);box-shadow:0 1px 2px rgba(0,0,0,.1),0 0 0 1px var(--border,rgba(10,10,12,.06))}
  .agpa-cu-scope-option:has(input:disabled){cursor:wait;opacity:.65}
  .agpa-cu-scope-option input{position:absolute;opacity:0;width:1px;height:1px}
  .agpa-cu-scope-option svg,.agpa-cu-advanced summary svg{flex-shrink:0}
  .agpa-cu-selected{box-sizing:border-box;width:100%;display:flex;flex-direction:column;gap:10px;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3));border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent}.agpa-cu-panel [hidden]{display:none!important}
  .agpa-cu-apps{box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:8px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:inherit;font-size:12.5px;line-height:1.5;resize:vertical}
  .agpa-cu-primary{background:var(--primary,#2f75c3)!important;color:var(--primary-foreground,#fff)!important;border-radius:8px!important;font-weight:500}
  .agpa-cu-advanced{border:1px solid var(--border,rgba(10,10,12,.08));border-radius:var(--agpa-card-radius,var(--nux-radius-lg,12px));background:transparent;overflow:hidden}
  .agpa-cu-advanced summary{box-sizing:border-box;width:100%;display:flex;align-items:center;gap:8px;padding:var(--agpa-row-pad-top,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-right,calc(var(--spacing,.25rem) * 3)) var(--agpa-row-pad-bottom,calc(var(--spacing,.25rem) * 2)) var(--agpa-row-pad-left,calc(var(--spacing,.25rem) * 3));cursor:pointer;list-style:none;font-size:var(--agpa-row-title-size,14px);font-weight:var(--agpa-row-title-weight,400);color:var(--foreground,#0a0a0c)}
  .agpa-cu-advanced[open] summary{border-bottom:1px solid var(--border,rgba(10,10,12,.08))}
  .agpa-cu-advanced summary::-webkit-details-marker{display:none}
  .agpa-cu-advanced[open] summary svg{transform:rotate(90deg)}
  .agpa-cu-advanced .agpa-cu-checks{padding:12px 16px;margin:0}
  .agpa-cu-advanced .agpa-patch-actions{padding:0 16px 12px}
  .agpa-cu-connection,.agpa-cu-maintenance{display:flex;align-items:center;gap:8px}
  .agpa-cu-connection{margin-inline-start:auto;color:var(--muted-foreground,#71717a);font-size:12px;font-weight:400}
  .agpa-cu-status-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--muted-foreground,#a1a1aa)}
  .agpa-cu-connection[data-status=connected] .agpa-cu-status-dot{background:#22c55e}
  .agpa-cu-connection[data-status=attention] .agpa-cu-status-dot{background:#d97706}
  .agpa-cu-maintenance{justify-content:space-between;flex-wrap:wrap;padding:12px 16px;border-top:1px solid var(--border,rgba(10,10,12,.08));margin:0}
  .agpa-cu-maintenance a{font-size:12.5px;color:var(--primary,#2f75c3);text-decoration:none}
  .agpa-cu-maintenance a:hover{text-decoration:underline}
  .agpa-cu-text-action{align-self:flex-start;border:0;background:none;padding:0;color:var(--primary,#2f75c3);font-family:inherit;font-size:var(--agpa-control-font-size,12.5px);font-weight:var(--agpa-control-font-weight,500);cursor:pointer}
  .agpa-cu-checks{padding:0;list-style:none;display:flex;flex-direction:column;gap:8px}
  .agpa-cu-checks li{display:flex;align-items:center;gap:10px;font-size:12.5px;line-height:1.45}
  .agpa-cu-check-icon{width:16px;text-align:center;flex-shrink:0}.agpa-cu-check-icon.passed{color:#16a34a;font-size:15px;font-weight:700}.agpa-cu-check-icon.pending{color:#d97706;font-size:11px}
  .agpa-cu-check-state{margin-left:auto;color:var(--muted-foreground,#71717a);font-size:11.5px}
  .agpa-cu-check-label{flex:1;min-width:0}.agpa-cu-check-version{margin-left:8px;color:var(--muted-foreground,#71717a)}
  .agpa-cu-confirm{position:fixed;inset:50% auto auto 50%;transform:translate(-50%,-50%);margin:0;box-sizing:border-box;width:min(480px,calc(100vw - 48px));padding:24px;border:1px solid var(--border,rgba(10,10,12,.12));border-radius:14px;background:var(--background,#fff);color:var(--foreground,#0a0a0c);font-family:var(--agpa-settings-font,inherit);font-size:13px;line-height:1.6;box-shadow:0 16px 40px rgba(0,0,0,.18)}
  .agpa-cu-confirm:not([open]){display:none}.agpa-cu-confirm[open]{display:flex;flex-direction:column;gap:16px}
  .agpa-cu-confirm::backdrop{background:#0006}.agpa-cu-confirm h3{margin:0;font-size:15px;font-weight:600}
  .agpa-cu-confirm p+p{margin-top:10px}.agpa-cu-confirm .agpa-patch-actions{justify-content:flex-end}
  .agpa-cu-danger{background:#dc2626!important;color:#fff!important;border:0!important;border-radius:8px!important;padding:6px 14px!important}.agpa-cu-danger:hover:not(:disabled){background:#b91c1c!important}.agpa-cu-danger:disabled{opacity:.45;cursor:not-allowed}
  .agpa-cu-spinner{display:inline-block;box-sizing:border-box;width:15px;height:15px;flex-shrink:0;border:2px solid #7776;border-top-color:currentColor;border-radius:50%;animation:agpa-cu-spin .85s linear infinite!important}
  .agpa-cu-rotating{animation:agpa-cu-spin .85s linear infinite!important}.agpa-cu-confirm h3{display:flex;align-items:center;gap:10px}
  .agpa-cu-progress{width:min(560px,calc(100vw - 48px));max-height:calc(100vh - 48px);overflow:auto}
  .agpa-cu-update-button{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;margin-left:6px;padding:3px;border:0;border-radius:4px;background:transparent;color:inherit;cursor:pointer}.agpa-cu-update-button:hover{background:var(--secondary,rgba(10,10,12,.06))}.agpa-cu-update-button:focus-visible{outline:2px solid var(--primary,#2f75c3)}
  .agpa-cu-confirm a{color:var(--primary,#2f75c3)}.agpa-cu-confirm ul{margin:0}
  @keyframes agpa-cu-spin{to{transform:rotate(360deg)}}
 `});
 document.head.append(style);
 function runApply() {scheduled = false;scheduleTimer = null;if (!destroyed) apply();}
 function schedule() {
  if (scheduled || scheduleTimer || destroyed) return;
  const now = Date.now();
  if (now - scheduleBurstAt > 16) {scheduleBurst = 0;scheduleBurstAt = now;}
  scheduleBurst++;
  if (scheduleBurst <= 4 && typeof queueMicrotask === 'function') {
   scheduled = true;queueMicrotask(runApply);
  } else {
   scheduleTimer = setTimeout(runApply, scheduleBurst > 24 ? 120 : 16);
  }
 }
 const observer = new MutationObserver((records) => {
  if (globalThis.__AGPAAffectsRegion?.(records, '[data-agpa-plugin-page=computer]') !== false) schedule();
 });observer.observe(document.body, {subtree: true, childList: true});
 let polling = false;
 async function pollStatus() {
  if (polling || busy || destroyed) return;
  const epoch = actionEpoch;
  polling = true;
  try {
   const next = await request('status', true);
   if (!destroyed && !busy && epoch === actionEpoch) receive(next);
  } catch {
   if (!destroyed && !state.platform && epoch === actionEpoch) {
    state = {...state, error: 'operationFailed'};
    paint();
   }
  } finally {polling = false;}
 }
 let pollTick = 0;
 const interval = setInterval(() => {
  pollTick++;
  if (document.documentElement?.getAttribute?.('data-agpa-battery-power-save') === 'true' && pollTick % 2 === 1) return;
  if (!document.hidden && section?.isConnected && globalThis.__AGSettingsNavigation?.isOpen()) void pollStatus();
 }, 1500);
 function dismissRemoval(event) {
  const dialog = section?.querySelector('dialog[open]');
  if (event.key !== 'Escape' || !dialog?.open) return;
  // The native Settings focus trap handles Escape too; dismiss only this dialog.
  event.preventDefault();event.stopImmediatePropagation();dialog.close();
 }
 window.addEventListener('keydown', dismissRemoval, true);
 window.addEventListener('agpa:settings-page', schedule);
 const untranslate = i18n.subscribe(paint);
 globalThis.__AGComputerUse = {version: VERSION, status: () => ({...state, mounted: !!section?.isConnected}),
  onResult(id, ok, next) {const item = pending.get(id);if (!item) return;clearTimeout(item.timer);pending.delete(id);ok ? item.resolve(next) : item.reject(Error('operationFailed'));},
  destroy() {if (scheduleTimer) {clearTimeout(scheduleTimer);scheduleTimer = null;}toggle?.remove();for(const dialog of section?.querySelectorAll('dialog[open]')||[])dialog.close();globalThis.__AGPA_CU_DRAFT__ = {apps: draft, scope: scopeDraft};destroyed = true;observer.disconnect();clearInterval(interval);window.removeEventListener('keydown', dismissRemoval, true);window.removeEventListener('agpa:settings-page', schedule);untranslate();for (const item of pending.values()) {clearTimeout(item.timer);item.reject(Error('stopped'));}pending.clear();section?.remove();style.remove();delete globalThis.__AGComputerUse;}};
 schedule();
})();
