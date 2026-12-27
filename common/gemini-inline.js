/* Layout extension for the existing Gemini guest; no session or native API bridge. */
(() => {
  'use strict';
  const VERSION='1.2.38';
  const i18n=globalThis.__AGPAI18n;
  const externalURL=globalThis.__AGPA_EXTERNAL_URL__;delete globalThis.__AGPA_EXTERNAL_URL__;
  const icon=globalThis.__AGPA_INLINE_ICON__;
  delete globalThis.__AGPA_INLINE_ICON__;
  const initialLimit=globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__;
  const initialRestyle=globalThis.__AGPA_GEMINI_RESTYLE__;
  delete globalThis.__AGPA_GEMINI_SIDEBAR_LIMIT__;
  delete globalThis.__AGPA_GEMINI_RESTYLE__;
  if(globalThis.__AGGeminiInline?.version===VERSION){
    if(typeof initialLimit==='number')globalThis.__AGGeminiInline.setSidebarLimit?.(initialLimit);
    if(typeof initialRestyle==='boolean')globalThis.__AGGeminiInline.setRestyle?.(initialRestyle);
    return;
  }
  globalThis.__AGGeminiInline?.destroy();
  const inlineHandoff=globalThis.__AGPA_GEMINI_INLINE_HANDOFF__;
  delete globalThis.__AGPA_GEMINI_INLINE_HANDOFF__;
  const validInlineHandoff=inlineHandoff&&typeof inlineHandoff==='object'&&Date.now()-(inlineHandoff.at||0)<5000?inlineHandoff:null;
  if(!icon||!globalThis.__AGGeminiSwitch)return;
  const createTools=globalThis.__AGPACreateGeminiTools;delete globalThis.__AGPACreateGeminiTools;
  const WORLD=6731;
  const shortcutFactory=globalThis.__AGPACreateShortcutRules;
  let toggleShortcut=globalThis.__AGPA_TOGGLE_SHORTCUT__;
  const normalizeLimit=v=>v===-1?-1:(Number.isInteger(v)?Math.max(0,Math.min(100,v)):-1);
  let sidebarLimit=normalizeLimit(initialLimit);
  let restyleEnabled=initialRestyle!==false;
  let showFullSidebar=!!validInlineHandoff?.showFullSidebar;
  let lastSnapshot=validInlineHandoff?.lastSnapshot||{signedOut:false,activeId:'',items:[],ready:false,agent:{available:false,active:false,href:null}};
  const signal='agpa-return-antigravity:'+crypto.randomUUID();
  let destroyed=false,tracked=null,installed=false,busy=false,rerun=false,themeTimer=null,lastRefreshAt=validInlineHandoff?.lastRefreshAt||Date.now(),firstLoadAt=validInlineHandoff?.firstLoadAt||Date.now(),lastActiveAt=validInlineHandoff?.lastActiveAt||0,lastKnownVisible=false,openingViaAction=false,refreshInFlight=false,agentPrewarmRequested=false;
  let lastConnectionHealth=validInlineHandoff?.lastConnectionHealth||{online:typeof navigator==='undefined'?true:navigator.onLine!==false,state:'connected',needsRecovery:false,reason:'',channelSeen:false,lastAliveAt:0,lastChannelAt:0,recoveryArmedAt:0};
  const RECONNECT_GRACE_MS=4000;
  const unbind=[];
  const css=document.createElement('style');css.id='agpa-gemini-inline-styles';
  css.textContent=`
    .agpa-gemini-bar {display:none!important}
    .agpa-gemini-fallback {position:absolute;top:12px;right:16px;z-index:10}
    .agpa-gemini-fallback[hidden] {display:none!important}
  `;
  document.head.append(css);
  const fallback=document.createElement('button');
  fallback.type='button';fallback.className='agpa-app-switch agpa-gemini-fallback';
  i18n.set(fallback,'Return to Antigravity',{},'aria-label');i18n.set(fallback,'Return to Antigravity',{},'title');
  const image=document.createElement('img');image.src=icon;image.alt='';image.width=20;image.height=20;
  const label=document.createElement('span');label.textContent='Antigravity';fallback.append(image,label);
  function returnToApp(){document.querySelector('[data-agpa-return-antigravity]')?.click();}
  fallback.addEventListener('click',returnToApp);
  function parseRgb(color){
    const m=String(color||'').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
    if(!m)return null;
    return [Number(m[1]),Number(m[2]),Number(m[3])];
  }
  function isDarkRgb(rgb){
    if(!rgb)return false;
    return (0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2])/255<0.5;
  }
  function readHostTheme(){
    const root=document.documentElement;
    const body=document.body;
    const rootStyle=getComputedStyle(root);
    const bodyStyle=getComputedStyle(body);
    const bg=bodyStyle.backgroundColor||rootStyle.getPropertyValue('--background').trim()||'';
    const fg=bodyStyle.color||rootStyle.getPropertyValue('--foreground').trim()||'';
    const border=rootStyle.getPropertyValue('--border').trim()||'';
    const font=bodyStyle.fontFamily||'';
    const bgRgb=parseRgb(bg);
    let isDark;
    if(body?.classList?.contains('theme-dark')||root?.classList?.contains('dark'))isDark=true;
    else if(body?.classList?.contains('theme-light')||root?.classList?.contains('light'))isDark=false;
    else if(rootStyle.colorScheme==='dark'||rootStyle.colorScheme==='light')isDark=rootStyle.colorScheme==='dark';
    else if(bgRgb)isDark=isDarkRgb(bgRgb);
    else isDark=!!globalThis.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
    return {bg,fg,border,font,isDark};
  }
  function currentSwitchState(){
    const st=globalThis.__AGGeminiSwitch?.status?.();
    const visible=!!st?.visible;
    const docked=!!st?.docked;
    const prewarmed=!visible&&!!st?.prewarmed;
    const prewarmEnabled=st?.prewarmEnabled!==false;
    return {visible,docked,prewarmed,prewarmEnabled};
  }
  function installInGuest(settings,createRules,validateExternal){
    if(location.origin!=='https://gemini.google.com')return {installed:false};
    const rules=createRules();
    const VERSION='1.2.38';
    const old=globalThis.__agpaInlineReturn;
    if(old?.version===VERSION){old.configure(settings);return old.status();}
    old?.destroy();
    const origTheme={
      dark:!!document.body?.classList?.contains('dark-theme'),
      light:!!document.body?.classList?.contains('light-theme'),
      scheme:document.documentElement?.style?.colorScheme||''
    };
    const SIGNALS_RE=/^https:\/\/(?:signaler-pa\.clients6\.google\.com\/punctual\/(?:multi-watch\/channel|v1\/(?:refreshCreds|chooseServer))|geminiweb-pa\.clients6\.google\.com\/v1\/processSession)\b/i;
    const RPC_RE=/^https:\/\/gemini\.google\.com\/_\/BardChatUi\/data\/(?:batchexecute|assistant\.lamda\.BardFrontendService\/StreamGenerate)\b/i;
    const CHANNEL_STALE_MS=420000;
    const SLEEP_CHECK_MS=30000;
    const SLEEP_JUMP_MS=90000;
    let themeApplied=false,lastRestyleCss=null;
    let connOnline=typeof navigator==='undefined'?true:navigator.onLine!==false;
    let connChannelSeen=false,connLastAliveAt=0,connLastChannelAt=0,connNeedsRecovery=false,connRecoveryReason='',connRecoveryArmedAt=0,connLastTickAt=Date.now(),connLastReportedSig='1|connected|0||0',connPerfObserver=null,connHealthTimer=null;
    const canTrackConnection=typeof navigator!=='undefined';
    let current=settings,stopped=false,queued=false,lastReportedTitle='',lastReportedChats=null,chatsTimer=null,hydrateAttempts=0,hydrateTimer=null,openNavSeq=0,openNavTimer=null,newChatStallTimer=null,knownTopChatIds=null,lastNewChatSubmitAt=0,dockedModeSwitcher=null,modeSpacer=null,modeResizeObserver=null,observedComposer=null,agentPrewarmState='idle',agentPrewarmTimer=null,agentPrewarmReturnTimer=null,agentPrewarmFallbackTimer=null,agentPrefetchLink=null;
    const style=document.createElement('style');style.id='agpa-inline-return-styles';
    style.textContent=`
      #agpa-inline-return {display:inline-flex;align-items:center;justify-content:center;gap:6px;flex-shrink:0;height:32px;padding:0 12px;margin-inline-end:8px;border:1px solid transparent;border-radius:999px;background:var(--gem-sys-color--surface-container,#242424);color:var(--gem-sys-color--on-surface,#e9eef6);font-family:inherit;font-weight:500;font-size:13px;line-height:1.2;cursor:pointer;white-space:nowrap;box-sizing:border-box;transition:background-color 180ms ease,border-color 200ms ease,transform 150ms ease}
      #agpa-inline-return:active {transform:scale(.97)}
      #agpa-inline-return[hidden] {display:none!important}
      #agpa-inline-return:hover {filter:brightness(1.12);border-color:var(--gem-sys-color--outline-variant,#45474a)}
      #agpa-inline-return:focus-visible {outline:2px solid #8ab4f8;outline-offset:2px}
      #agpa-inline-return img {width:20px;height:20px;object-fit:contain;pointer-events:none}
      #agpa-inline-return[data-floating] {position:fixed;top:16px;right:16px;z-index:2147483000;margin:0}
      #agpa-inline-return.agpa-inline-pulsing {animation:agpa-inline-click-pulse 680ms cubic-bezier(.22,1,.36,1)}
      .agpa-inline-comet-svg {position:fixed;top:0;left:0;margin:0!important;padding:0!important;pointer-events:none;overflow:visible;z-index:2147483001;opacity:0;transition:opacity 240ms ease;--agpa-ic-line-op:.94;--agpa-ic-halo-op:.62;--agpa-ic-plume-op:.44;--agpa-ic-line-w:1.5px;--agpa-ic-halo-w:7px;--agpa-ic-plume-w:18px;--agpa-ic-halo-blur:6px;--agpa-ic-plume-blur:15px}
      body.dark-theme .agpa-inline-comet-svg {--agpa-ic-line-op:1;--agpa-ic-halo-op:.78;--agpa-ic-plume-op:.56;--agpa-ic-line-w:1.55px;--agpa-ic-halo-w:8px;--agpa-ic-plume-w:22px;--agpa-ic-halo-blur:7px;--agpa-ic-plume-blur:17px}
      .agpa-inline-comet-svg.is-active {opacity:1;transition:opacity 160ms ease}
      .agpa-inline-comet-line,.agpa-inline-comet-halo,.agpa-inline-comet-plume {fill:none;stroke-linecap:round;stroke-dasharray:28 72;stroke-dashoffset:28;will-change:stroke-dashoffset}
      .agpa-inline-comet-line {stroke-width:var(--agpa-ic-line-w);opacity:var(--agpa-ic-line-op)}
      .agpa-inline-comet-halo {stroke-width:var(--agpa-ic-halo-w);filter:blur(var(--agpa-ic-halo-blur));opacity:var(--agpa-ic-halo-op)}
      .agpa-inline-comet-plume {stroke-width:var(--agpa-ic-plume-w);filter:blur(var(--agpa-ic-plume-blur));opacity:var(--agpa-ic-plume-op)}
      @keyframes agpa-inline-comet-burst {from{stroke-dashoffset:28}to{stroke-dashoffset:-72}}
      @keyframes agpa-inline-comet-cruise {from{stroke-dashoffset:-72}to{stroke-dashoffset:-172}}
      @keyframes agpa-inline-click-pulse {0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--primary,#2f75c3) 45%,transparent)}45%{box-shadow:0 0 0 4px color-mix(in srgb,var(--primary,#2f75c3) 22%,transparent),0 0 14px 1px color-mix(in srgb,var(--primary,#2f75c3) 18%,transparent)}100%{box-shadow:0 0 0 9px transparent,0 0 18px 4px transparent}}
      .agpa-inline-comet-svg.is-running .agpa-inline-comet-line,.agpa-inline-comet-svg.is-running .agpa-inline-comet-halo,.agpa-inline-comet-svg.is-running .agpa-inline-comet-plume {animation:agpa-inline-comet-burst 1050ms cubic-bezier(.22,.82,.44,.845) 1 forwards,agpa-inline-comet-cruise 3800ms linear 1050ms infinite}
      @media(prefers-reduced-motion:reduce){.agpa-inline-comet-svg{display:none!important}#agpa-inline-return.agpa-inline-pulsing{animation:none!important}}
      desktop-get-app-button,[data-test-id="desktop-get-app-button"],[data-test-id="get-app-button"] {display:none!important}
      @media(max-width:500px){#agpa-inline-return{padding:0 9px;gap:4px}#agpa-inline-return>span{display:none}}
    `;
    document.head.append(style);
    const restyleStyle=document.createElement('style');restyleStyle.id='agpa-gemini-restyle';
    document.head.append(restyleStyle);
    const button=document.createElement('button');button.id='agpa-inline-return';button.type='button';
    button.setAttribute('aria-label',current.returnLabel);button.title=current.returnLabel;
    const image=document.createElement('img');image.src=current.icon;image.alt='';image.width=20;image.height=20;
    const label=document.createElement('span');label.textContent='Antigravity';button.append(image,label);
    const pending=[];
    function notify(payload){
      // Antigravity 2.40 wcvBrowser forwards only warn/error console events.
      // Queue actions inside this isolated world and wake the host with a signal.
      if(current.nativeView){
        if(payload.chats!==undefined){
          const idx=pending.findIndex(item=>item.chats!==undefined);
          if(idx>=0)pending.splice(idx,1);
        }else if(payload.title!==undefined){
          const idx=pending.findIndex(item=>item.title!==undefined);
          if(idx>=0)pending.splice(idx,1);
        }else if(payload.conn!==undefined){
          const idx=pending.findIndex(item=>item.conn!==undefined);
          if(idx>=0)pending.splice(idx,1);
        }
        if(pending.length>=12)pending.shift();
        pending.push(payload);
        console.warn(current.signal);
        return;
      }
      if(payload.tool)console.info(current.signal+':tool:'+payload.tool);
      else if(payload.url)console.info(current.signal+':external:'+JSON.stringify(payload.url));
      else if(payload.title!==undefined)console.info(current.signal+':title:'+JSON.stringify(payload.title));
      else if(payload.chats!==undefined)console.info(current.signal+':chats:'+payload.chats);
      else if(payload.conn!==undefined)console.info(current.signal+':conn:'+payload.conn);
      else console.info(current.signal);
    }
    const activate=e=>{e.preventDefault();e.stopImmediatePropagation();notify({back:true});};
    const shortcut=e=>{
      if(current.toggleShortcut&&rules.matches(e,current.toggleShortcut))return activate(e);
      if(!e.isTrusted||e.isComposing||e.repeat||e.shiftKey||e.getModifierState?.('AltGraph'))return;
      if(!e.altKey&&e.ctrlKey!==e.metaKey&&['f','j'].includes(e.key.toLowerCase())){
        e.preventDefault();e.stopImmediatePropagation();
        return notify({tool:e.key.toLowerCase()==='f'?'find':'downloads'});
      }
      if(!current.nativeView)return;
      // Keep navigation local to the Gemini tab, even when the host has its own history.
      if(e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
        e.preventDefault();e.stopImmediatePropagation();
        history.go(e.key==='ArrowLeft'?-1:1);
      }else if(!e.altKey&&((e.key==='F5'&&!e.ctrlKey&&!e.metaKey)||
        (e.key?.toLowerCase()==='r'&&e.ctrlKey!==e.metaKey))){
        e.preventDefault();e.stopImmediatePropagation();
        location.reload();
      }
    };
    window.addEventListener('keydown',shortcut,true);
    button.addEventListener('click',activate);
    let cometSvg=null,cometMask=null,cometMaskBg=null,cometMaskHole=null,cometPlume=null,cometHalo=null,cometLine=null,cometHovered=false,cometStartedAt=0,cometDelayTimer=null,cometFadeTimer=null,cometStopTimer=null,cometPulseTimer=null;
    const canInlineComet=typeof document.createElementNS==='function';
    const inlineReduced=()=>Boolean(typeof globalThis.matchMedia==='function'&&globalThis.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
    function ensureInlineComet(){
      if(!canInlineComet||cometSvg)return cometSvg;
      const NS='http://www.w3.org/2000/svg';
      cometSvg=document.createElementNS(NS,'svg');
      cometSvg.setAttribute('class','agpa-inline-comet-svg');
      cometSvg.setAttribute('aria-hidden','true');
      const defs=document.createElementNS(NS,'defs');
      const grad=document.createElementNS(NS,'linearGradient');
      grad.setAttribute('id','agpa-inline-comet-grad');
      grad.setAttribute('x1','0%');grad.setAttribute('y1','0%');grad.setAttribute('x2','100%');grad.setAttribute('y2','100%');
      for(const [off,col] of [['0%','#4285F4'],['34%','#34A853'],['68%','#FBBC05'],['100%','#EA4335']]){
        const st=document.createElementNS(NS,'stop');st.setAttribute('offset',off);st.setAttribute('stop-color',col);grad.append(st);
      }
      cometMask=document.createElementNS(NS,'mask');
      cometMask.setAttribute('id','agpa-inline-comet-mask');
      cometMask.setAttribute('maskUnits','userSpaceOnUse');
      cometMaskBg=document.createElementNS(NS,'rect');cometMaskBg.setAttribute('fill','#ffffff');
      cometMaskHole=document.createElementNS(NS,'rect');cometMaskHole.setAttribute('fill','#000000');
      cometMask.append(cometMaskBg,cometMaskHole);
      defs.append(grad,cometMask);
      const outer=document.createElementNS(NS,'g');outer.setAttribute('mask','url(#agpa-inline-comet-mask)');
      cometPlume=document.createElementNS(NS,'rect');cometPlume.setAttribute('class','agpa-inline-comet-plume');cometPlume.setAttribute('pathLength','100');cometPlume.setAttribute('stroke','url(#agpa-inline-comet-grad)');
      cometHalo=document.createElementNS(NS,'rect');cometHalo.setAttribute('class','agpa-inline-comet-halo');cometHalo.setAttribute('pathLength','100');cometHalo.setAttribute('stroke','url(#agpa-inline-comet-grad)');
      outer.append(cometPlume,cometHalo);
      cometLine=document.createElementNS(NS,'rect');cometLine.setAttribute('class','agpa-inline-comet-line');cometLine.setAttribute('pathLength','100');cometLine.setAttribute('stroke','url(#agpa-inline-comet-grad)');
      cometSvg.append(defs,outer,cometLine);
      document.body?.append(cometSvg);
      return cometSvg;
    }
    function syncInlineCometGeometry(){
      if(!cometSvg||!button.isConnected)return false;
      const rect=button.getBoundingClientRect?.();
      if(!rect||rect.width<8||rect.height<8)return false;
      const w=rect.width,h=rect.height;
      const cs=typeof getComputedStyle==='function'?getComputedStyle(button):null;
      const bl=parseFloat(cs?.borderLeftWidth)||0,bt=parseFloat(cs?.borderTopWidth)||0,br=parseFloat(cs?.borderRightWidth)||0,bb=parseFloat(cs?.borderBottomWidth)||0;
      const rawR=parseFloat(cs?.borderTopLeftRadius)||0;
      cometSvg.style.left=rect.left+'px';cometSvg.style.top=rect.top+'px';cometSvg.style.width=w+'px';cometSvg.style.height=h+'px';
      cometSvg.setAttribute('viewBox',`0 0 ${w} ${h}`);cometSvg.setAttribute('preserveAspectRatio','none');
      const halfL=bl>0?bl/2:0.6,halfT=bt>0?bt/2:0.6,halfR=br>0?br/2:0.6,halfB=bb>0?bb/2:0.6;
      const rw=Math.max(2,w-halfL-halfR),rh=Math.max(2,h-halfT-halfB);
      const outerR=Math.min(rawR,w/2,h/2);
      const rx=Math.max(0,Math.min(outerR-(halfL+halfT)/2,rw/2,rh/2));
      const pad=72;
      for(const box of [cometMask,cometMaskBg]){box.setAttribute('x',String(-pad));box.setAttribute('y',String(-pad));box.setAttribute('width',String(w+pad*2));box.setAttribute('height',String(h+pad*2));}
      for(const r of [cometMaskHole,cometPlume,cometHalo,cometLine]){r.setAttribute('x',String(halfL));r.setAttribute('y',String(halfT));r.setAttribute('width',String(rw));r.setAttribute('height',String(rh));r.setAttribute('rx',String(rx));r.setAttribute('ry',String(rx));}
      return true;
    }
    const onInlineEnter=()=>{
      if(stopped||!canInlineComet||inlineReduced()||document.hidden)return;
      if(cometDelayTimer&&typeof clearTimeout==='function'){clearTimeout(cometDelayTimer);cometDelayTimer=null;}
      cometDelayTimer=setTimeout(()=>{
        cometDelayTimer=null;
        if(stopped||!canInlineComet||inlineReduced()||document.hidden||!button.isConnected)return;
        if(!ensureInlineComet())return;
        if(!cometSvg.isConnected&&document.body)document.body.append(cometSvg);
        cometHovered=true;
        if(cometFadeTimer&&typeof clearTimeout==='function'){clearTimeout(cometFadeTimer);cometFadeTimer=null;}
        if(cometStopTimer&&typeof clearTimeout==='function'){clearTimeout(cometStopTimer);cometStopTimer=null;}
        if(!syncInlineCometGeometry())return;
        cometSvg.classList.remove('is-running');
        void cometSvg.getBoundingClientRect?.();
        cometStartedAt=typeof performance?.now==='function'?performance.now():Date.now();
        cometSvg.classList.add('is-running','is-active');
      },300);
    };
    const onInlineLeave=()=>{
      if(cometDelayTimer&&typeof clearTimeout==='function'){clearTimeout(cometDelayTimer);cometDelayTimer=null;}
      if(!cometSvg)return;
      cometHovered=false;
      if(cometFadeTimer&&typeof clearTimeout==='function'){clearTimeout(cometFadeTimer);cometFadeTimer=null;}
      if(cometStopTimer&&typeof clearTimeout==='function'){clearTimeout(cometStopTimer);cometStopTimer=null;}
      const now=typeof performance?.now==='function'?performance.now():Date.now();
      const waitMs=Math.max(0,1050-(now-cometStartedAt));
      cometFadeTimer=setTimeout(()=>{
        cometFadeTimer=null;
        if(stopped||cometHovered||!cometSvg)return;
        cometSvg.classList.remove('is-active');
        cometStopTimer=setTimeout(()=>{
          cometStopTimer=null;
          if(!cometHovered&&cometSvg){cometSvg.classList.remove('is-running');cometSvg.remove();}
        },260);
      },waitMs);
    };
    const onInlinePulse=()=>{
      if(stopped||inlineReduced()||!button.classList)return;
      button.classList.remove('agpa-inline-pulsing');
      void button.offsetWidth;
      button.classList.add('agpa-inline-pulsing');
      if(cometPulseTimer&&typeof clearTimeout==='function')clearTimeout(cometPulseTimer);
      cometPulseTimer=setTimeout(()=>{cometPulseTimer=null;button.classList?.remove('agpa-inline-pulsing');},720);
    };
    const onInlineScroll=()=>{if(cometHovered&&cometSvg?.isConnected)syncInlineCometGeometry();};
    if(canInlineComet){
      button.addEventListener('pointerenter',onInlineEnter);
      button.addEventListener('pointerleave',onInlineLeave);
      button.addEventListener('pointerdown',onInlinePulse);
      window.addEventListener('scroll',onInlineScroll,{capture:true,passive:true});
    }
    function externalLink(event){
      if(!event.isTrusted||!([0,1].includes(event.button))||typeof validateExternal!=='function')return;
      const link=event.composedPath().find(node=>node?.tagName==='A'&&node.href);
      // Leave explicit downloads (including authenticated attachment redirects)
      // with the guest's own session and native download policy.
      if(!link||link.hasAttribute('download'))return;
      const url=validateExternal(link.href);if(!url)return;
      const parsed=new URL(url);
      // Sign-in redirects need the embedded session; other outbound links use
      // the system browser. Button-driven window.open is handled by the daemon.
      if(link.target!=='_blank'&&['https://accounts.google.com','https://consent.google.com'].includes(parsed.origin))return;
      event.preventDefault();event.stopImmediatePropagation();
      notify({url});
    }
    document.addEventListener('click',externalLink,true);document.addEventListener('auxclick',externalLink,true);
    function parseGuestRgb(color){
      const m=String(color||'').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      return m?[Number(m[1]),Number(m[2]),Number(m[3])]:null;
    }
    function isGuestDark(){
      if(document.body?.classList?.contains('dark-theme'))return true;
      if(document.body?.classList?.contains('light-theme'))return false;
      const bg=parseGuestRgb(getComputedStyle(document.body).backgroundColor);
      if(bg)return (0.2126*bg[0]+0.7152*bg[1]+0.0722*bg[2])/255<0.5;
      return document.documentElement?.classList?.contains('dark-theme')||false;
    }
    function restoreGuestTheme(){
      if(!themeApplied)return;
      themeApplied=false;
      if(document.body?.classList){
        document.body.classList.toggle('dark-theme',origTheme.dark);
        document.body.classList.toggle('light-theme',origTheme.light);
      }
      if(document.documentElement?.style){
        document.documentElement.style.colorScheme=origTheme.scheme;
      }
    }
    function syncGuestThemePolarity(){
      if(stopped||!document.body?.classList)return;
      if(!current.syncTheme||typeof current.theme?.isDark!=='boolean'){
        restoreGuestTheme();
        return;
      }
      const wantDark=current.theme.isDark;
      themeApplied=true;
      if(wantDark){
        if(document.body.classList.contains('light-theme'))document.body.classList.remove('light-theme');
        if(!document.body.classList.contains('dark-theme'))document.body.classList.add('dark-theme');
        if(document.documentElement?.style&&document.documentElement.style.colorScheme!=='dark'){
          document.documentElement.style.colorScheme='dark';
        }
      }else{
        if(document.body.classList.contains('dark-theme'))document.body.classList.remove('dark-theme');
        if(!document.body.classList.contains('light-theme'))document.body.classList.add('light-theme');
        if(document.documentElement?.style&&document.documentElement.style.colorScheme!=='light'){
          document.documentElement.style.colorScheme='light';
        }
      }
    }
    function getConnectionHealth(now=Date.now()){
      const effectiveOnline=connOnline&&(typeof navigator==='undefined'||navigator.onLine!==false);
      if(!effectiveOnline){
        return {
          online:false,
          state:'offline',
          needsRecovery:false,
          reason:'offline',
          channelSeen:connChannelSeen,
          lastAliveAt:connLastAliveAt,
          lastChannelAt:connLastChannelAt,
          recoveryArmedAt:0
        };
      }
      if(connNeedsRecovery){
        const state=connRecoveryReason==='channel_stale'?'stale':'recovering';
        return {
          online:true,
          state,
          needsRecovery:true,
          reason:connRecoveryReason||'recovering',
          channelSeen:connChannelSeen,
          lastAliveAt:connLastAliveAt,
          lastChannelAt:connLastChannelAt,
          recoveryArmedAt:connRecoveryArmedAt
        };
      }
      if(connChannelSeen&&connLastAliveAt>0&&now-connLastAliveAt>=CHANNEL_STALE_MS){
        connNeedsRecovery=true;
        connRecoveryReason='channel_stale';
        connRecoveryArmedAt=now;
        return {
          online:true,
          state:'stale',
          needsRecovery:true,
          reason:'channel_stale',
          channelSeen:true,
          lastAliveAt:connLastAliveAt,
          lastChannelAt:connLastChannelAt,
          recoveryArmedAt:connRecoveryArmedAt
        };
      }
      return {
        online:true,
        state:'connected',
        needsRecovery:false,
        reason:'',
        channelSeen:connChannelSeen,
        lastAliveAt:connLastAliveAt,
        lastChannelAt:connLastChannelAt,
        recoveryArmedAt:0
      };
    }
    function reportConnectionHealth(force=false){
      if(stopped)return;
      const health=getConnectionHealth();
      const sig=`${health.online?1:0}|${health.state}|${health.needsRecovery?1:0}|${health.reason}|${health.channelSeen?1:0}`;
      if(!force&&sig===connLastReportedSig)return;
      connLastReportedSig=sig;
      notify({conn:JSON.stringify(health)});
    }
    function recordNetworkEntry(entry){
      if(stopped||!entry)return;
      const url=String(entry.name||'');
      const isSignal=SIGNALS_RE.test(url);
      const isRpc=!isSignal&&RPC_RE.test(url);
      if(!isSignal&&!isRpc)return;
      const status=Number(entry.responseStatus||0);
      if(Number.isFinite(status)&&status>=400)return;
      const now=Date.now();
      const origin=typeof performance?.timeOrigin==='number'&&Number.isFinite(performance.timeOrigin)?performance.timeOrigin:0;
      const offset=Number(entry.responseEnd||entry.startTime||0);
      let endMs=origin>0&&offset>0?Math.round(origin+offset):now;
      if(!Number.isFinite(endMs)||endMs<=0||endMs>now+5000)endMs=now;
      if(endMs>connLastAliveAt)connLastAliveAt=endMs;
      if(isSignal){
        connChannelSeen=true;
        if(endMs>connLastChannelAt)connLastChannelAt=endMs;
      }
      if(connNeedsRecovery&&endMs>connRecoveryArmedAt){
        connNeedsRecovery=false;
        connRecoveryReason='';
        connRecoveryArmedAt=0;
      }
      reportConnectionHealth();
    }
    const onGuestOffline=()=>{
      if(stopped)return;
      connOnline=false;
      connNeedsRecovery=false;
      connRecoveryReason='offline';
      connRecoveryArmedAt=0;
      reportConnectionHealth();
    };
    const onGuestOnline=()=>{
      if(stopped)return;
      const now=Date.now();
      connOnline=true;
      connNeedsRecovery=true;
      connRecoveryReason='reconnected';
      connRecoveryArmedAt=now;
      reportConnectionHealth();
    };
    try{
      const existing=typeof performance?.getEntriesByType==='function'?performance.getEntriesByType('resource'):[];
      if(Array.isArray(existing)){
        for(const entry of existing)recordNetworkEntry(entry);
      }
    }catch{}
    if(typeof PerformanceObserver==='function'){
      try{
        connPerfObserver=new PerformanceObserver(list=>{
          try{
            for(const entry of list.getEntries())recordNetworkEntry(entry);
          }catch{}
        });
        try{connPerfObserver.observe({type:'resource',buffered:false});}
        catch{connPerfObserver.observe({entryTypes:['resource']});}
      }catch{connPerfObserver=null;}
    }
    if(canTrackConnection){
      window.addEventListener('offline',onGuestOffline);
      window.addEventListener('online',onGuestOnline);
    }
    if(typeof setInterval==='function'){
      connHealthTimer=setInterval(()=>{
        if(stopped)return;
        const now=Date.now();
        const delta=now-connLastTickAt;
        connLastTickAt=now;
        if(delta>=SLEEP_JUMP_MS){
          const onlineNow=connOnline&&(typeof navigator==='undefined'||navigator.onLine!==false);
          if(onlineNow){
            connNeedsRecovery=true;
            connRecoveryReason='wake';
            connRecoveryArmedAt=now;
          }
        }
        reportConnectionHealth();
      },SLEEP_CHECK_MS);
    }
    function applyRestyle(){
      if(stopped||!document.documentElement?.dataset)return;
      syncGuestThemePolarity();
      const active=!!current.restyle&&Number(current.sidebarLimit)!==0;
      const hideNav=active&&!current.showFullSidebar;
      document.documentElement.dataset.agpaGeminiRestyle=active?'true':'false';
      document.documentElement.dataset.agpaHideGeminiNav=hideNav?'true':'false';
      if(!active){
        if(lastRestyleCss!==''){restyleStyle.textContent='';lastRestyleCss='';}
        return;
      }
      const theme=current.theme||{};
      const guestDark=typeof getComputedStyle==='function'?isGuestDark():false;
      const samePolarity=typeof theme.isDark==='boolean'?theme.isDark===guestDark:false;
      const thumb=guestDark?'rgba(255,255,255,0.18)':'rgba(15,23,42,0.18)';
      const thumbHover=guestDark?'rgba(255,255,255,0.32)':'rgba(15,23,42,0.32)';
      // Only style body (root canvas) so Gemini's negative-z-index New Chat radial glow (.lm-glow) stays visible.
      const bgRule=samePolarity&&theme.bg?`
        html[data-agpa-gemini-restyle="true"] body {
          background-color: ${theme.bg} !important;
        }`:'';
      const fontRule=theme.font?`
        html[data-agpa-gemini-restyle="true"] body {
          font-family: ${theme.font} !important;
        }`:'';
      // Keep mat-sidenav / bard-sidenav at real 320px width off-screen so Angular's
      // lazy/virtualized <gem-nav-list-item> stays hydrated for live sidebar sync!
      const nextCss=`
        ${bgRule}
        ${fontRule}
        html[data-agpa-gemini-restyle="true"] *::-webkit-scrollbar { width: 6px; height: 6px; }
        html[data-agpa-gemini-restyle="true"] *::-webkit-scrollbar-track { background: transparent; }
        html[data-agpa-gemini-restyle="true"] *::-webkit-scrollbar-thumb { background: ${thumb}; border-radius: 999px; }
        html[data-agpa-gemini-restyle="true"] *::-webkit-scrollbar-thumb:hover { background: ${thumbHover}; }
        html[data-agpa-hide-gemini-nav="true"] bard-sidenav,
        html[data-agpa-hide-gemini-nav="true"] mat-sidenav {
          position: fixed !important;
          left: -9999px !important;
          top: 0 !important;
          width: 320px !important;
          max-width: 320px !important;
          height: 100vh !important;
          visibility: hidden !important;
          pointer-events: none !important;
          transform: none !important;
          box-shadow: none !important;
          border: 0 !important;
        }
        html[data-agpa-hide-gemini-nav="true"][data-agpa-sidenav-action="true"] bard-sidenav,
        html[data-agpa-hide-gemini-nav="true"][data-agpa-sidenav-action="true"] mat-sidenav {
          left: 0 !important;
          visibility: visible !important;
          opacity: 0 !important;
          pointer-events: auto !important;
          z-index: -1 !important;
        }
        html[data-agpa-hide-gemini-nav="true"] .mat-drawer-backdrop {
          display: none !important;
          opacity: 0 !important;
          pointer-events: none !important;
        }
        html[data-agpa-hide-gemini-nav="true"] side-nav-menu-button,
        html[data-agpa-hide-gemini-nav="true"] [data-test-id="side-nav-menu-button"],
        html[data-agpa-hide-gemini-nav="true"] chat-app-side-nav-menu-button side-nav-sparkle-button {
          display: none !important;
        }
        html[data-agpa-hide-gemini-nav="true"] bard-sidenav-container .mat-drawer-content,
        html[data-agpa-hide-gemini-nav="true"] mat-sidenav-container .mat-drawer-content,
        html[data-agpa-hide-gemini-nav="true"] mat-sidenav-content,
        html[data-agpa-hide-gemini-nav="true"] bard-sidenav-content,
        html[data-agpa-hide-gemini-nav="true"] .sidenav-with-history-container > .content-wrapper {
          margin-left: 0 !important;
          padding-left: 0 !important;
          pointer-events: auto !important;
        }
        html[data-agpa-hide-gemini-nav="true"] .side-nav-menu-button:has(bard-mode-switcher[data-agpa-in-composer="true"]) {
          z-index: 50 !important;
        }
        bard-mode-switcher[data-agpa-in-composer="true"] {
          position: fixed !important;
          display: inline-flex !important;
          align-items: center !important;
          height: 32px !important;
          margin: 0 !important;
          z-index: 50 !important;
        }
        bard-mode-switcher[data-agpa-in-composer="true"] .pill-ui-logo-container {
          margin: 0 !important;
          padding: 0 !important;
        }
        [data-agpa-mode-spacer] {
          display: inline-block;
          flex-shrink: 0;
          height: 32px;
          margin-inline-end: 4px;
          pointer-events: none;
        }
      `;
      if(nextCss!==lastRestyleCss){
        restyleStyle.textContent=nextCss;
        lastRestyleCss=nextCss;
      }
    }
    function restoreModeSwitcher(){
      if(modeResizeObserver){try{modeResizeObserver.disconnect();}catch{}modeResizeObserver=null;observedComposer=null;}
      if(modeSpacer){try{modeSpacer.remove();}catch{}modeSpacer=null;}
      if(dockedModeSwitcher){
        try{
          dockedModeSwitcher.removeAttribute('data-agpa-in-composer');
          dockedModeSwitcher.style.removeProperty('left');
          dockedModeSwitcher.style.removeProperty('top');
        }catch{}
        dockedModeSwitcher=null;
      }
    }
    function positionDockedModeSwitcher(){
      if(!dockedModeSwitcher||!modeSpacer||!dockedModeSwitcher.isConnected||!modeSpacer.isConnected)return;
      const w=Math.max(64,Math.ceil(dockedModeSwitcher.getBoundingClientRect().width||96));
      if(modeSpacer.style.width!==w+'px')modeSpacer.style.width=w+'px';
      const sr=modeSpacer.getBoundingClientRect();
      if(sr.width>0&&sr.height>0){
        dockedModeSwitcher.style.left=Math.round(sr.left)+'px';
        dockedModeSwitcher.style.top=Math.round(sr.top+(sr.height-32)/2)+'px';
      }
    }
    function syncModeSwitcherPlacement(){
      if(stopped)return;
      const shouldDockInComposer=document.documentElement?.dataset?.agpaHideGeminiNav==='true';
      if(!shouldDockInComposer){
        restoreModeSwitcher();
        return;
      }
      const composerButtons=document.querySelector('.input-buttons-wrapper-bottom');
      if(!composerButtons){
        restoreModeSwitcher();
        return;
      }
      // Desktop layout (>=960px) and lr26 UI natively render bard-mode-switcher inside composer/input area.
      if(composerButtons.querySelector('bard-mode-switcher')||document.querySelector('.model-picker-container bard-mode-switcher, input-area-v2 bard-mode-switcher')){
        restoreModeSwitcher();
        return;
      }
      // Never reparent bard-mode-switcher out of its persistent Angular host (chat-app-side-nav-menu-button),
      // otherwise clicking New Chat unmounts <chat-window> and destroys the moved node!
      // Instead, reserve space via an inert spacer inside composerButtons and float the real switcher over it.
      const headerSwitcher=document.querySelector('chat-app-side-nav-menu-button bard-mode-switcher, .side-nav-menu-button bard-mode-switcher');
      if(!headerSwitcher){
        restoreModeSwitcher();
        return;
      }
      if(dockedModeSwitcher&&dockedModeSwitcher!==headerSwitcher){
        restoreModeSwitcher();
      }
      dockedModeSwitcher=headerSwitcher;
      headerSwitcher.setAttribute('data-agpa-in-composer','true');
      if(!modeSpacer){
        modeSpacer=document.createElement('span');
        modeSpacer.setAttribute('data-agpa-mode-spacer','');
        modeSpacer.setAttribute('aria-hidden','true');
      }
      const anchorTarget=composerButtons.querySelector('.mic-button-container, speech-dictation-mic-button')||composerButtons.lastElementChild;
      if(modeSpacer.parentNode!==composerButtons||modeSpacer.nextSibling!==anchorTarget){
        if(anchorTarget&&anchorTarget.parentNode===composerButtons){
          composerButtons.insertBefore(modeSpacer,anchorTarget);
        }else{
          composerButtons.append(modeSpacer);
        }
      }
      if(typeof ResizeObserver==='function'){
        if(!modeResizeObserver)modeResizeObserver=new ResizeObserver(positionDockedModeSwitcher);
        if(observedComposer!==composerButtons){
          if(observedComposer)modeResizeObserver.disconnect();
          observedComposer=composerButtons;
          modeResizeObserver.observe(composerButtons);
          modeResizeObserver.observe(headerSwitcher);
          const inputHost=composerButtons.closest('input-area-v2,input-container');
          if(inputHost)modeResizeObserver.observe(inputHost);
        }
      }
      positionDockedModeSwitcher();
      if(typeof requestAnimationFrame==='function')requestAnimationFrame(positionDockedModeSwitcher);
    }
    function anchor(){
      const header=document.querySelector('.top-bar-actions');
      const share=header?.querySelector('.persistent-share-button')
        || header?.querySelector('button[aria-label="Share conversation"]');
      if(share?.getClientRects().length)return share.closest('gem-button')||share;
      const element=document.querySelector('temp-chat-button');
      if(element)return element;
      const b=[...document.querySelectorAll('button[aria-label]')].find(n=>/temporary chat|chat temporane/i.test(n.getAttribute('aria-label')||''));
      if(b)return b.closest('gem-icon-button')||b;
      const signedOut=document.querySelector('.signed-out-buttons');
      return signedOut?.querySelector(':scope > gem-button')||signedOut?.lastElementChild;
    }
    function cleanTitle(raw){
      if(typeof raw!=='string')return '';
      const s=raw.replace(/\s+/g,' ').trim()
        .replace(/^(?:Google\s+)?Gemini\s*[-–—|·:]\s*/i,'')
        .replace(/\s*[-–—|·:]\s*(?:Google\s+)?Gemini$/i,'')
        .trim();
      if(!s||/^(?:Google\s+)?Gemini$/i.test(s))return '';
      return s.length>160?s.slice(0,159)+'…':s;
    }
    function extractRowTitle(el){
      const titleNode=el.querySelector?.('.conversation-title,.gds-label-l,.mdc-list-item__primary-text,[data-test-id="conversation-title"]');
      if(titleNode){
        const t=cleanTitle(titleNode.textContent);
        if(t)return t;
      }
      const link=el.tagName==='A'?el:el.querySelector?.('a[href*="/app/"]');
      const target=link||el;
      const clone=target.cloneNode(true);
      for(const skip of clone.querySelectorAll('mat-icon,gem-icon,button,[aria-hidden="true"],.conversation-actions-container,[data-test-id="actions-menu-button"],svg'))skip.remove();
      return cleanTitle(clone.textContent);
    }
    function extractChatId(el,idx){
      const prefix=accountPathPrefix();
      const link=el.tagName==='A'?el:el.querySelector?.('a[href*="/app/"]');
      const href=link?.getAttribute('href')||'';
      const hrefMatch=href.match(/\/app\/([a-zA-Z0-9_-]{4,})/);
      if(hrefMatch)return {id:hrefMatch[1],href:'https://gemini.google.com'+prefix+'/app/'+hrefMatch[1]};
      const dataConvId=(el.getAttribute?.('data-conversation-id')||'').trim();
      const convIdMatch=dataConvId.match(/^c_([a-zA-Z0-9_-]{6,})$/);
      if(convIdMatch)return {id:convIdMatch[1],href:'https://gemini.google.com'+prefix+'/app/'+convIdMatch[1]};
      const jslog=el.getAttribute?.('jslog')||el.closest?.('[jslog]')?.getAttribute?.('jslog')||'';
      const jsMatch=jslog.match(/c_([a-zA-Z0-9_-]{6,})/);
      if(jsMatch)return {id:jsMatch[1],href:'https://gemini.google.com'+prefix+'/app/'+jsMatch[1]};
      const dataId=dataConvId||el.getAttribute?.('data-id')||'';
      if(dataId)return {id:dataId,href:null};
      return {id:'dom:'+idx,href:null};
    }
    function findConversationRows(){
      const navRoot=document.querySelector('conversations-list,mat-sidenav,bard-sidenav,side-navigation-content,[data-test-id="side-nav"],aside')||document;
      const selectorGroups=[
        '[data-test-id="conversation"]',
        'conversations-list a[href*="/app/"]',
        'conversations-list .conversation',
        'conversations-list [role="listitem"]',
        'a.conversation[href*="/app/"]',
        'a[href*="/app/"]'
      ];
      for(const sel of selectorGroups){
        const found=[...navRoot.querySelectorAll(sel)].filter(el=>{
          if(el.closest('[role="dialog"],.cdk-overlay-container'))return false;
          if(sel.includes('a[href*="/app/"]')){
            const href=el.getAttribute('href')||'';
            if(!/\/app\/[a-zA-Z0-9_-]{4,}/.test(href))return false;
            if(href.includes('#'))return false;
          }
          return true;
        });
        // Skip selector groups whose elements are empty unhydrated shells when a later group has hydrated items
        if(found.length&&found.some(el=>extractRowTitle(el)))return found;
      }
      return [];
    }
    function currentRouteChatId(){
      const m=String(location.pathname||'').match(/\/app\/([a-zA-Z0-9_-]{4,})/);
      return m?m[1]:'';
    }
    const AGENT_PATH_RE=/^\/(?:u\/\d+\/)?agent(?:\/|$)/i;
    function currentIsAgentRoute(){
      return typeof location!=='undefined'&&AGENT_PATH_RE.test(String(location.pathname||''));
    }
    function accountPathPrefix(){
      const m=typeof location!=='undefined'?String(location.pathname||'').match(/^(\/u\/\d+)(?:\/|$)/):null;
      return m?m[1]:'';
    }
    function defaultAgentHref(){
      return 'https://gemini.google.com'+accountPathPrefix()+'/agent';
    }
    function resolveAgentHref(rawHref){
      if(typeof rawHref!=='string'||!rawHref.trim())return null;
      try{
        const u=new URL(rawHref,'https://gemini.google.com');
        if(u.origin!=='https://gemini.google.com'||!AGENT_PATH_RE.test(u.pathname))return null;
        return u.origin+u.pathname;
      }catch{return null;}
    }
    function findAgentNavElement(){
      const navRoot=document.querySelector('bard-sidenav,mat-sidenav,side-navigation-content,[data-test-id="side-nav"],aside');
      if(!navRoot)return null;
      for(const a of navRoot.querySelectorAll('a[href*="/agent"]')){
        if(a.closest('[role="dialog"],.cdk-overlay-container,conversations-list,[data-test-id="conversation"]'))continue;
        if(resolveAgentHref(a.getAttribute('href')||''))return a;
      }
      const explicitSelectors=[
        '[data-test-id*="agent-side-nav"] a',
        '[data-test-id*="agent-side-nav"] button',
        '[data-test-id*="agent-side-nav"]',
        '[data-test-id*="agent-entry"] a',
        '[data-test-id*="agent-entry"] button',
        '[data-test-id*="agent-entry"]',
        '[data-test-id="agent-button"]',
        'side-nav-agent-button a',
        'side-nav-agent-button button',
        'side-nav-agent-button',
        'agent-side-nav-entry-button a',
        'agent-side-nav-entry-button button',
        'agent-side-nav-entry-button'
      ];
      for(const sel of explicitSelectors){
        for(const el of navRoot.querySelectorAll(sel)){
          if(el.closest('[role="dialog"],.cdk-overlay-container,conversations-list,[data-test-id="conversation"]'))continue;
          return el;
        }
      }
      const agentLabelRe=/^(?:gemini\s+)?agents?(?:\s*(?:new|beta|新|新功能|实验|實驗))?$/i;
      for(const el of navRoot.querySelectorAll('a,button,[role="button"],[role="menuitem"],gem-nav-list-item')){
        if(el.closest('[role="dialog"],.cdk-overlay-container,conversations-list,[data-test-id="conversation"]'))continue;
        const clone=el.cloneNode(true);
        for(const skip of clone.querySelectorAll('mat-icon,gem-icon,svg,[aria-hidden="true"]'))skip.remove();
        const text=(clone.textContent||'').replace(/\s+/g,' ').trim();
        const aria=(el.getAttribute?.('aria-label')||'').replace(/\s+/g,' ').trim();
        if((text&&agentLabelRe.test(text))||(aria&&agentLabelRe.test(aria)))return el;
      }
      return null;
    }
    function ensureAgentPrefetch(href){
      const resolved=resolveAgentHref(href)||defaultAgentHref();
      if(!resolved||!document.head)return;
      if(agentPrefetchLink&&agentPrefetchLink.isConnected){
        if(agentPrefetchLink.href!==resolved)agentPrefetchLink.href=resolved;
        return;
      }
      const link=document.createElement('link');
      link.rel='prefetch';
      link.as='document';
      link.href=resolved;
      link.setAttribute('data-agpa-agent-prefetch','');
      document.head.append(link);
      agentPrefetchLink=link;
    }
    function cancelAgentPrewarm(markDone=false){
      if(agentPrewarmTimer&&typeof clearTimeout==='function'){clearTimeout(agentPrewarmTimer);agentPrewarmTimer=null;}
      if(agentPrewarmReturnTimer&&typeof clearTimeout==='function'){clearTimeout(agentPrewarmReturnTimer);agentPrewarmReturnTimer=null;}
      if(agentPrewarmFallbackTimer&&typeof clearTimeout==='function'){clearTimeout(agentPrewarmFallbackTimer);agentPrewarmFallbackTimer=null;}
      if(agentPrewarmState==='warming'||agentPrewarmState==='scheduled'){
        agentPrewarmState=markDone?'done':'idle';
      }else if(markDone){
        agentPrewarmState='done';
      }
    }
    function prewarmAgent(opts){
      const immediate=!!opts?.immediate;
      if(stopped||agentPrewarmState==='warming'||agentPrewarmState==='done')return false;
      if(current.visible||!isSafeToReload())return false;
      const agent=readAgentState();
      if(!agent.available)return false;
      ensureAgentPrefetch(agent.href);
      if(currentIsAgentRoute()){
        agentPrewarmState='done';
        return true;
      }
      const runWarm=()=>{
        agentPrewarmTimer=null;
        if(stopped||current.visible||!isSafeToReload()){
          if(agentPrewarmState==='scheduled')agentPrewarmState='idle';
          return;
        }
        if(currentIsAgentRoute()){
          agentPrewarmState='done';
          return;
        }
        const navEl=findAgentNavElement();
        if(!navEl){
          agentPrewarmState='idle';
          return;
        }
        const beforeHref=location.href;
        const beforePath=location.pathname;
        agentPrewarmState='warming';
        const clickable=navEl.matches('a,button')?navEl:(navEl.querySelector('a,button')||navEl);
        try{clickable.click();}catch{agentPrewarmState='idle';return;}
        if(typeof setTimeout==='function'){
          agentPrewarmReturnTimer=setTimeout(()=>{
            agentPrewarmReturnTimer=null;
            if(stopped||agentPrewarmState!=='warming')return;
            if(current.visible||!isSafeToReload()){
              agentPrewarmState='done';
              syncTitle();syncConversations();
              return;
            }
            if(currentIsAgentRoute()&&location.href!==beforeHref){
              try{history.back();}catch{}
              agentPrewarmFallbackTimer=setTimeout(()=>{
                agentPrewarmFallbackTimer=null;
                if(stopped||current.visible||!isSafeToReload())return;
                if(currentIsAgentRoute()&&/^\/(?:u\/\d+\/)?app\/?$/i.test(beforePath)){
                  const newBtn=document.querySelector('[data-test-id="new-chat-button"] button,[data-test-id="new-chat-button"] a,[data-test-id="new-chat-button"],a[href="/app"]');
                  try{newBtn?.click();}catch{}
                }
                agentPrewarmState='done';
                syncTitle();syncConversations();
              },450);
              return;
            }
            agentPrewarmState='done';
            syncTitle();syncConversations();
          },2200);
        }else{
          agentPrewarmState='done';
        }
      };
      if(immediate||typeof setTimeout!=='function'){
        if(agentPrewarmTimer&&typeof clearTimeout==='function'){clearTimeout(agentPrewarmTimer);agentPrewarmTimer=null;}
        runWarm();
      }else{
        if(agentPrewarmState==='scheduled')return true;
        agentPrewarmState='scheduled';
        agentPrewarmTimer=setTimeout(runWarm,1200);
      }
      return true;
    }
    function readAgentState(){
      const onRoute=currentIsAgentRoute();
      const el=findAgentNavElement();
      if(!el&&!onRoute)return {available:false,active:false,href:null};
      const link=el?(el.tagName==='A'?el:el.querySelector?.('a[href*="/agent"]')||el.closest?.('a[href*="/agent"]')):null;
      const href=resolveAgentHref(link?.getAttribute?.('href')||'')||(onRoute?resolveAgentHref(location.pathname):null)||defaultAgentHref();
      const selected=!!(el&&(
        el.classList?.contains('selected')||
        el.getAttribute?.('aria-current')==='page'||
        el.getAttribute?.('aria-selected')==='true'||
        el.closest?.('.selected,[aria-current="page"],.mdc-list-item--activated')||
        el.querySelector?.('.selected,[aria-current="page"],.mdc-list-item--activated')
      ));
      return {available:true,active:onRoute||selected,href};
    }
    function readConversations(){
      const rawLimit=Number(current.sidebarLimit);
      const limit=rawLimit<0?2000:Math.max(0,Math.min(100,rawLimit||0));
      const routeId=typeof location!=='undefined'?currentRouteChatId():'';
      const agent=readAgentState();
      const rows=limit>0?findConversationRows():[];
      const seen=new Set();
      const items=[];
      let activeId=agent.active?'':routeId;
      for(let i=0;i<rows.length&&items.length<limit;i++){
        const el=rows[i];
        const title=extractRowTitle(el);
        if(!title)continue;
        const {id,href}=extractChatId(el,i);
        const dedupKey=id.startsWith('dom:')?title+'#'+i:id;
        if(seen.has(dedupKey))continue;
        seen.add(dedupKey);
        const pinned=!!(
          el.closest?.('[data-test-id="pinned-conversations"],.pinned-conversations')||
          el.querySelector?.('[data-test-id="pin-icon"],[fonticon="push_pin"],[fonticon="keep"],mat-icon[data-mat-icon-name="push_pin"],mat-icon[data-mat-icon-name="keep"]')||
          el.hasAttribute?.('data-pinned')||
          /\bpinned\b/i.test(el.className||'')
        );
        const selected=!!(
          el.classList?.contains('selected')||
          el.getAttribute?.('aria-current')==='page'||
          el.getAttribute?.('aria-selected')==='true'||
          el.querySelector?.('.selected,[aria-current="page"],.mdc-list-item--activated')||
          (routeId&&id===routeId)
        );
        if(!agent.active&&selected&&!activeId)activeId=id;
        items.push({id,href,title,pinned,index:i});
      }
      function detectSignedOut(foundItems){
        if(foundItems.length>0||agent.available)return false;
        const host=typeof location!=='undefined'?String(location.hostname||''):'';
        if(host==='accounts.google.com'||host==='consent.google.com')return true;
        if(document.querySelector(
          '.signed-out-buttons,[data-test-id="sign-in-button"],sign-in-button,.sign-in-button,a[href*="accounts.google.com/ServiceLogin"],a[href*="accounts.google.com/v3/signin"],a[href*="accounts.google.com/AccountChooser"],a[href*="accounts.google.com/InteractiveLogin"]'
        ))return true;
        const hasSignedInAccount=!!document.querySelector(
          'a[href*="accounts.google.com/SignOutOptions"],button[aria-label*="Google Account" i],button[aria-label*="Google 账号"],button[aria-label*="Google 帐号"],button[aria-label*="Google 帳戶"],a[aria-label*="Google Account" i],a[aria-label*="Google 账号"],a[aria-label*="Google 帳戶"],img[src*="lh3.googleusercontent.com/a/"]'
        );
        if(!hasSignedInAccount){
          const signInRe=/^(?:sign\s*in|log\s*in|登录|登入|ログイン|accedi|anmelden|iniciar\s+sesi[oó]n|se\s+connecter)$/i;
          for(const el of document.querySelectorAll('a,button')){
            if(el.closest('[role="dialog"],.cdk-overlay-container'))continue;
            const txt=(el.textContent||'').replace(/\s+/g,' ').trim();
            const aria=(el.getAttribute?.('aria-label')||'').trim();
            if(signInRe.test(txt)||signInRe.test(aria))return true;
          }
        }
        return false;
      }
      const signedOut=detectSignedOut(items);
      const hasNavContainer=!!document.querySelector('conversations-list,mat-sidenav,bard-sidenav,side-navigation-content,[data-test-id="side-nav"]');
      const navLoading=!!document.querySelector('bard-sidenav mat-progress-spinner,mat-sidenav mat-progress-spinner,conversations-list [role="progressbar"],conversations-list .shimmer,conversations-list .loading');
      const ready=items.length>0||agent.available||signedOut||(hasNavContainer&&!isSidenavCollapsed()&&!navLoading&&hydrateAttempts>=20);
      return {signedOut,activeId,items,ready,agent:signedOut?{available:false,active:false,href:null}:agent};
    }
    function isSidenavCollapsed(){
      const matSidenav=document.querySelector('mat-sidenav');
      const bardSidenav=document.querySelector('bard-sidenav');
      const sideNavContent=document.querySelector('side-navigation-content');
      const isMatClosed=!!(matSidenav&&!matSidenav.classList.contains('mat-drawer-opened'));
      // In 2026 Gemini UI (lr26), side-navigation-content permanently keeps class "rail"
      // even when bard-sidenav is already expanded ("sidenav-open"). Never treat it as collapsed!
      const isBardCollapsed=bardSidenav
        ? bardSidenav.classList.contains('collapsed')&&!bardSidenav.classList.contains('sidenav-open')
        : !!(sideNavContent&&sideNavContent.classList.contains('rail')&&!sideNavContent.classList.contains('sidenav-open'));
      return isMatClosed||isBardCollapsed;
    }
    function findSafeSidenavExpandButton(){
      const isUnsafe=el=>!el||el.tagName==='A'||el.disabled||el.getAttribute?.('aria-disabled')==='true'||el.getAttribute?.('data-test-id')==='side-nav-sparkle-button'||!!el.closest?.('side-nav-sparkle-button,[data-test-id="side-nav-sparkle-button"]')||/(?:新对话|新對話|new\s+chat)/i.test(el.getAttribute?.('aria-label')||'');
      // Always prefer the external top-bar hamburger menu button outside the drawer.
      // In 2026 narrow/mobile <mat-sidenav> layouts, clicking <button data-test-id="side-nav-sparkle-button" aria-label="打开边栏">
      // inside <mat-sidenav> does NOT open the drawer—it navigates the page back to /app (New Chat)!
      const externalSelectors=[
        'side-nav-menu-button button',
        '[data-test-id="side-nav-menu-button"] button',
        'button[data-test-id="side-nav-menu-button"]',
        'button[aria-label*="Main menu" i]',
        'button[aria-label*="主菜单"]',
        'button[aria-label*="主選單"]',
        'button[aria-label*="メインメニュー"]'
      ];
      for(const sel of externalSelectors){
        for(const el of document.querySelectorAll(sel)){
          if(el.closest('mat-sidenav,bard-sidenav'))continue;
          if(!isUnsafe(el))return el;
        }
      }
      // Never click buttons inside <mat-sidenav>; only allow non-sparkle desktop expand buttons.
      if(document.querySelector('mat-sidenav'))return null;
      const desktopSelectors=[
        'button[aria-label*="打开边栏"]',
        'button[aria-label*="開啟側欄"]',
        'button[aria-label*="Open sidebar" i]',
        'button[aria-label*="Expand menu" i]'
      ];
      for(const sel of desktopSelectors){
        for(const el of document.querySelectorAll(sel)){
          if(!isUnsafe(el))return el;
        }
      }
      return null;
    }
    function tryHydrateSidenav(){
      if(stopped||hydrateAttempts>=20||findConversationRows().length>0)return;
      // Only auto-open the sidenav drawer when it is visually hidden (docked restyle, background prewarm, or dialog closed)
      const safeToHydrate=document.documentElement?.dataset?.agpaHideGeminiNav==='true'||!!current.prewarmed||current.visible===false;
      if(!safeToHydrate)return;
      const retryDelay=hydrateAttempts<5?800:hydrateAttempts<10?1500:3000;
      if(!isSidenavCollapsed()){
        if(typeof setTimeout==='function'&&!hydrateTimer){
          hydrateAttempts++;
          hydrateTimer=setTimeout(()=>{hydrateTimer=null;syncConversations();},retryDelay);
        }
        return;
      }
      // On active conversation routes, let Gemini finish its initial natural hydration first
      // before toggling the drawer so we never disturb an in-flight route render.
      if(currentRouteChatId()&&hydrateAttempts<2){
        if(typeof setTimeout==='function'&&!hydrateTimer){
          hydrateAttempts++;
          hydrateTimer=setTimeout(()=>{hydrateTimer=null;syncConversations();},retryDelay);
        }
        return;
      }
      const expandBtn=findSafeSidenavExpandButton();
      if(expandBtn){
        hydrateAttempts++;
        try{expandBtn.click();}catch{}
        if(typeof setTimeout==='function'&&!hydrateTimer){
          hydrateTimer=setTimeout(()=>{hydrateTimer=null;syncConversations();},retryDelay);
        }
      }else if(typeof setTimeout==='function'&&!hydrateTimer){
        hydrateAttempts++;
        hydrateTimer=setTimeout(()=>{hydrateTimer=null;syncConversations();},retryDelay);
      }
    }
    function isSafeToReload(){
      if(stopped)return false;
      for(const el of document.querySelectorAll('rich-textarea [contenteditable="true"],.ql-editor[contenteditable="true"],[role="textbox"][contenteditable="true"],textarea:not([disabled]):not([readonly])')){
        if(el.closest('[hidden],[aria-hidden="true"]'))continue;
        const val=el.tagName==='TEXTAREA'?el.value:el.textContent;
        if((val||'').replace(/\u200b/g,'').trim().length>0)return false;
      }
      for(const stopBtn of document.querySelectorAll('[data-test-id="stop-button"],button[aria-label*="Stop" i],button[aria-label*="停止"]')){
        if(stopBtn.getClientRects?.().length&&!stopBtn.disabled)return false;
      }
      if(document.querySelector('.cdk-overlay-container [role="dialog"]'))return false;
      return true;
    }
    function syncNow(forceEmit=false){
      hydrateAttempts=0;
      if(forceEmit)lastReportedChats=null;
      const snap=readConversations();
      if(!snap.items.length&&!snap.signedOut)tryHydrateSidenav();
      syncConversations();
      return snap;
    }
    function onPossibleNewChatSubmit(e){
      if(stopped||currentRouteChatId()||currentIsAgentRoute())return;
      if(e.type==='keydown'){
        if(e.key!=='Enter'||e.shiftKey||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
        const target=e.target;
        if(!target?.closest?.('rich-textarea,.ql-editor,[role="textbox"][contenteditable="true"],textarea'))return;
        lastNewChatSubmitAt=Date.now();
        return;
      }
      const btn=e.target?.closest?.('button,[role="button"]');
      if(!btn)return;
      const aria=(btn.getAttribute?.('aria-label')||'').trim();
      const cls=String(btn.className||'');
      if(/send|submit|发送|傳送|送信/i.test(aria)||/send-button/i.test(cls)||btn.getAttribute?.('data-test-id')==='send-button'){
        lastNewChatSubmitAt=Date.now();
      }
    }
    document.addEventListener('keydown',onPossibleNewChatSubmit,true);
    document.addEventListener('click',onPossibleNewChatSubmit,true);
    function maybeRecoverStalledNewChat(snapshot){
      if(stopped||!snapshot||!Array.isArray(snapshot.items))return;
      const topIds=new Set(snapshot.items.slice(0,5).map(it=>it.id).filter(id=>id&&!id.startsWith('dom:')));
      const prevIds=knownTopChatIds;
      knownTopChatIds=topIds;
      if(!prevIds||!snapshot.items.length)return;
      if(currentRouteChatId()||currentIsAgentRoute())return;
      if(!lastNewChatSubmitAt||Date.now()-lastNewChatSubmitAt>25000)return;
      const newest=snapshot.items.find(it=>it.id&&!it.id.startsWith('dom:')&&!prevIds.has(it.id));
      if(!newest)return;
      if(newChatStallTimer&&typeof clearTimeout==='function'){clearTimeout(newChatStallTimer);newChatStallTimer=null;}
      if(typeof setTimeout!=='function')return;
      newChatStallTimer=setTimeout(()=>{
        newChatStallTimer=null;
        if(stopped||currentRouteChatId()||currentIsAgentRoute())return;
        const h=inspectConversationHealth('');
        if(h.hasMessages||h.loading)return;
        if(!isSafeToReload())return;
        lastNewChatSubmitAt=0;
        openConversation(newest);
      },2200);
    }
    function syncConversations(){
      if(stopped||agentPrewarmState==='warming')return;
      const rawLimit=Number(current.sidebarLimit);
      if(!Number.isFinite(rawLimit)||rawLimit===0)return;
      const snapshot=readConversations();
      if(!snapshot.items.length&&!snapshot.signedOut){
        tryHydrateSidenav();
      }
      maybeRecoverStalledNewChat(snapshot);
      const serialized=JSON.stringify(snapshot);
      if(serialized===lastReportedChats)return;
      lastReportedChats=serialized;
      notify({chats:serialized});
    }
    function loadMoreConversations(){
      if(stopped)return {ok:false};
      const scrollers=[...document.querySelectorAll('infinite-scroller,[data-test-id="overflow-container"]')];
      const scroller=scrollers.find(el=>el.querySelector('[data-test-id="conversation"],a[href*="/app/"]')&&typeof getComputedStyle==='function'&&getComputedStyle(el).overflowY!=='hidden')
        || document.querySelector('mat-sidenav infinite-scroller,bard-sidenav infinite-scroller,conversations-list')?.closest?.('infinite-scroller');
      if(!scroller){
        tryHydrateSidenav();
        return {ok:false};
      }
      const before=findConversationRows().length;
      scroller.scrollTop=scroller.scrollHeight;
      scroller.dispatchEvent(new Event('scroll',{bubbles:true}));
      if(typeof setTimeout==='function'){
        setTimeout(syncConversations,350);
        setTimeout(syncConversations,900);
      }
      return {ok:true,before,scrollHeight:scroller.scrollHeight};
    }
    function scheduleSyncConversations(){
      if(stopped||chatsTimer)return;
      if(typeof setTimeout==='function'){chatsTimer=setTimeout(()=>{chatsTimer=null;syncConversations();},120);}
      else syncConversations();
    }
    function findRowBySpec(spec){
      const rows=findConversationRows();
      if(!rows.length)return null;
      if(spec?.id&&!String(spec.id).startsWith('dom:')){
        for(let i=0;i<rows.length;i++){
          if(extractChatId(rows[i],i).id===spec.id)return rows[i];
        }
      }
      if(Number.isInteger(spec?.index)&&rows[spec.index]){
        const row=rows[spec.index];
        if(!spec.title||extractRowTitle(row)===spec.title)return row;
      }
      if(spec?.title){
        for(const row of rows){
          if(extractRowTitle(row)===spec.title)return row;
        }
      }
      return null;
    }
    function withInteractiveSidenav(fn){
      const rootEl=document.documentElement;
      const had=rootEl?.dataset?.agpaSidenavAction;
      if(rootEl?.dataset)rootEl.dataset.agpaSidenavAction='true';
      try{
        const nav=document.querySelector('bard-sidenav,mat-sidenav');
        if(nav)void nav.offsetWidth;
        return fn();
      }finally{
        if(rootEl?.dataset){
          if(had)rootEl.dataset.agpaSidenavAction=had;
          else delete rootEl.dataset.agpaSidenavAction;
        }
      }
    }
    function isRouteLoading(){
      for(const bar of document.querySelectorAll('mat-progress-bar,[role="progressbar"]')){
        if(bar.closest('bard-sidenav,mat-sidenav,conversations-list,[hidden],[aria-hidden="true"]'))continue;
        if(bar.getClientRects?.().length)return true;
      }
      return false;
    }
    function inspectConversationHealth(expectedId=''){
      const routeId=currentRouteChatId();
      const isAgent=currentIsAgentRoute();
      const hasMessages=!!document.querySelector('user-query,model-response,message-content,.conversation-container,[data-test-id="user-query"],[data-test-id="model-response"]');
      const hasZeroState=!!document.querySelector('zero-state,.zero-state,[data-test-id="zero-state"],modular-zero-state,greeting-section');
      const loading=isRouteLoading();
      const healthy=isAgent||(routeId&&(!expectedId||routeId===expectedId)&&hasMessages);
      return {routeId,isAgent,hasMessages,hasZeroState,loading,healthy};
    }
    function openConversation(spec){
      if(stopped)return false;
      cancelAgentPrewarm(false);
      const seq=++openNavSeq;
      if(openNavTimer&&typeof clearTimeout==='function'){clearTimeout(openNavTimer);openNavTimer=null;}
      const targetHref=typeof spec?.href==='string'&&/^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/[a-zA-Z0-9_-]+/.test(spec.href)?spec.href:null;
      const targetId=typeof spec?.id==='string'&&spec.id&&!spec.id.startsWith('dom:')?spec.id:'';
      const row=findRowBySpec(spec);
      if(row){
        withInteractiveSidenav(()=>{
          const clickable=row.matches('a,button')?row:row.querySelector('a[href*="/app/"],.conversation-title')||row;
          void clickable.offsetWidth;
          clickable.click();
        });
        if(typeof setTimeout==='function'){
          const startedAt=Date.now();
          const poll=()=>{
            openNavTimer=null;
            if(stopped||seq!==openNavSeq)return;
            const curId=currentRouteChatId();
            if(targetId&&curId===targetId){
              syncTitle();syncConversations();focusInput();
              return;
            }
            const elapsed=Date.now()-startedAt;
            const loading=isRouteLoading();
            // Do not interrupt an in-flight Angular SPA route load at 650ms;
            // wait up to 2800ms (or 4500ms while progress bar is active) before falling back.
            const maxWait=loading?4500:2800;
            if(elapsed<maxWait){
              openNavTimer=setTimeout(poll,250);
              return;
            }
            if(targetId&&targetHref&&currentRouteChatId()!==targetId){
              location.assign(targetHref);
              return;
            }
            syncTitle();syncConversations();focusInput();
          };
          openNavTimer=setTimeout(poll,350);
        }
        return true;
      }
      if(targetHref){
        location.assign(targetHref);
        return true;
      }
      return false;
    }
    function newChat(){
      if(stopped)return false;
      cancelAgentPrewarm(false);
      openNavSeq++;
      if(openNavTimer&&typeof clearTimeout==='function'){clearTimeout(openNavTimer);openNavTimer=null;}
      const prefix=accountPathPrefix();
      const selectors=[
        '[data-test-id="new-chat-button"] button',
        '[data-test-id="new-chat-button"] a',
        '[data-test-id="new-chat-button"]',
        `a[href="${prefix}/app"]`,
        'a[href="/app"]',
        'a[aria-label*="发起新对话"]',
        'a[aria-label*="發起新對話"]',
        'a[aria-label*="New chat" i]',
        'button[aria-label*="New chat" i]',
        'button[aria-label*="发起新对话"]',
        'button[aria-label*="發起新對話"]',
        'button[aria-label*="新对话"]',
        'button[aria-label*="新對話"]'
      ];
      const clicked=withInteractiveSidenav(()=>{
        for(const sel of selectors){
          const el=document.querySelector(sel);
          if(el){
            void el.offsetWidth;
            el.click();
            return true;
          }
        }
        return false;
      });
      if(clicked){
        if(typeof setTimeout==='function')setTimeout(()=>{syncTitle();syncConversations();focusInput();},140);
        return true;
      }
      location.assign('https://gemini.google.com'+prefix+'/app');
      return true;
    }
    function openAgent(spec){
      if(stopped)return false;
      cancelAgentPrewarm(true);
      const seq=++openNavSeq;
      if(openNavTimer&&typeof clearTimeout==='function'){clearTimeout(openNavTimer);openNavTimer=null;}
      const targetHref=resolveAgentHref(spec?.href)||defaultAgentHref();
      const el=findAgentNavElement();
      if(el){
        const clickable=el.matches('a,button')?el:(el.querySelector('a,button')||el);
        clickable.click();
        if(typeof setTimeout==='function'){
          openNavTimer=setTimeout(()=>{
            openNavTimer=null;
            if(stopped||seq!==openNavSeq)return;
            if(!currentIsAgentRoute()){
              location.assign(targetHref);
              return;
            }
            syncTitle();syncConversations();focusInput();
          },650);
        }
        return true;
      }
      location.assign(targetHref);
      return true;
    }
    function clickNavBySelectorsAndText(selectors,textRegex,fallbackUrl){
      for(const sel of selectors){
        const el=document.querySelector(sel);
        if(el){el.click();return true;}
      }
      const navRoot=document.querySelector('mat-sidenav,bard-sidenav,side-navigation-content,[data-test-id="side-nav"],aside')||document;
      for(const el of navRoot.querySelectorAll('a,button,[role="button"],[role="menuitem"],gem-nav-list-item')){
        const labelText=(el.getAttribute('aria-label')||el.textContent||'').replace(/\s+/g,' ').trim();
        if(textRegex.test(labelText)){el.click();return true;}
      }
      if(fallbackUrl){location.assign(fallbackUrl);return true;}
      return false;
    }
    function openQuickLink(kind){
      if(stopped)return false;
      if(kind==='agent'){
        return openAgent({});
      }
      if(kind==='library'){
        return clickNavBySelectorsAndText(
          ['[data-test-id="library-side-nav-entry-button"] a','[data-test-id="library-side-nav-entry-button"] button','[data-test-id="library-side-nav-entry-button"]','[data-test-id*="my-stuff"]','a[href*="/mystuff"]'],
          /^(my stuff|library|库|庫|ライブラリ)$/i,
          'https://gemini.google.com/mystuff'
        );
      }
      if(kind==='scheduled'){
        return clickNavBySelectorsAndText(
          ['[data-test-id*="scheduled"] a','[data-test-id*="scheduled"] button','[data-test-id*="scheduled"]','a[href*="/scheduled"]'],
          /^(scheduled|scheduled actions|已安排|已排程|スケジュール)$/i,
          'https://gemini.google.com/scheduled'
        );
      }
      if(kind==='gems'){
        return clickNavBySelectorsAndText(
          ['[data-test-id*="gems"] a','[data-test-id*="gems"] button','[data-test-id*="gems"]','a[href*="/gems"]'],
          /^(gems|explore gems|gem 管理器|探索 gem)$/i,
          'https://gemini.google.com/gems/view'
        );
      }
      if(kind==='notebooks'){
        return clickNavBySelectorsAndText(
          ['[data-test-id="new-notebook-button"]','project-sidenav-list a','project-sidenav-list button','[data-test-id*="notebook"]','a[href*="/notebooks"]'],
          /^(notebooks|新建笔记本|新增筆記本|笔记本|筆記本|ノートブック)$/i,
          null
        );
      }
      return false;
    }
    function watchDialogDismissAndSync(){
      if(stopped||typeof MutationObserver!=='function')return;
      let sawDialog=!!document.querySelector('.cdk-overlay-container [role="dialog"],.cdk-overlay-container mat-dialog-container,[role="dialog"]');
      const startedAt=Date.now();
      let done=false;
      const finish=()=>{
        if(done)return;
        done=true;
        try{obs.disconnect();}catch{}
        clearTimeout(timeoutId);
        if(!stopped){
          setTimeout(()=>{syncTitle();syncConversations();},160);
          setTimeout(()=>{syncTitle();syncConversations();},550);
          setTimeout(()=>{syncTitle();syncConversations();},1300);
        }
      };
      const check=()=>{
        if(stopped||done)return;
        const hasDialog=!!document.querySelector('.cdk-overlay-container [role="dialog"],.cdk-overlay-container mat-dialog-container,[role="dialog"]');
        if(hasDialog){sawDialog=true;return;}
        if(sawDialog||Date.now()-startedAt>4000)finish();
      };
      const obs=new MutationObserver(check);
      try{obs.observe(document.body,{subtree:true,childList:true,attributes:true});}catch{}
      const timeoutId=setTimeout(()=>{
        done=true;
        try{obs.disconnect();}catch{}
      },60000);
    }
    async function conversationAction(spec){
      if(stopped||!spec?.action)return {ok:false,reason:'invalid'};
      const rootEl=document.documentElement;
      if(rootEl?.dataset)rootEl.dataset.agpaSidenavAction='true';
      try{
        let row=findRowBySpec(spec);
        if(!row&&isSidenavCollapsed()){
          tryHydrateSidenav();
          for(let wait=0;wait<6&&!row;wait++){
            await new Promise(r=>setTimeout(r,120));
            row=findRowBySpec(spec);
          }
        }
        if(!row)return {ok:false,reason:'not_found'};
        const rowContainer=row.closest('[data-test-id="conversation"],gem-nav-list-item')||row;
        const itemWrapper=rowContainer.closest('.conversation-items-container,[data-test-id="conversation-item"],li,gem-nav-list-item')||rowContainer.parentElement||rowContainer;
        // Force style/layout flush so temporarily un-hidden sidenav is interactive for Angular Material CDK Overlay.
        void rowContainer.offsetWidth;
        for(const target of new Set([itemWrapper,rowContainer,row])){
          if(!target)continue;
          try{
            target.dispatchEvent(new MouseEvent('mouseenter',{bubbles:true}));
            target.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
            if(typeof PointerEvent==='function')target.dispatchEvent(new PointerEvent('pointerenter',{bubbles:true}));
          }catch{}
        }
        // Always prefer the inner real <button> over custom element host (<gem-icon-button>):
        // a combined comma querySelector returns the ancestor <gem-icon-button> first in DOM pre-order,
        // and clicking the host wrapper does NOT trigger Angular's matMenuTriggerFor on the inner button!
        const triggerSelectors=[
          '[data-test-id="actions-menu-button"] button',
          '.gem-conversation-actions-menu-button button',
          '.conversation-actions-menu-button button',
          'button[data-test-id="actions-menu-button"]',
          'button.conversation-actions-menu-button',
          'button[aria-haspopup="menu"]',
          'button[aria-label*="More" i]',
          'button[aria-label*="更多"]',
          'button[aria-label*="选项"]',
          'button[aria-label*="選項"]',
          'button[aria-label*="options" i]',
          '[data-test-id="actions-menu-button"]',
          '.gem-conversation-actions-menu-button',
          '.conversation-actions-menu-button'
        ];
        const unwrapButton=(el)=>{
          if(!el)return null;
          if(el.tagName==='BUTTON')return el;
          return el.querySelector?.('button')||el.shadowRoot?.querySelector?.('button')||el;
        };
        const findTrigger=()=>{
          const scopes=[rowContainer,itemWrapper,rowContainer.nextElementSibling,rowContainer.parentElement].filter(Boolean);
          for(const sel of triggerSelectors){
            for(const scope of scopes){
              const hit=scope.matches?.(sel)?scope:scope.querySelector?.(sel);
              if(hit)return unwrapButton(hit);
            }
          }
          return null;
        };
        let trigger=findTrigger();
        for(let attempt=0;attempt<4&&!trigger;attempt++){
          await new Promise(r=>setTimeout(r,70));
          trigger=findTrigger();
        }
        if(!trigger)return {ok:false,reason:'menu_button_missing'};
        try{
          if(typeof PointerEvent==='function'){
            trigger.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,button:0}));
          }
          trigger.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true,button:0}));
          trigger.dispatchEvent(new MouseEvent('mouseup',{bubbles:true,cancelable:true,button:0}));
        }catch{}
        trigger.click();
        const matchers={
          pin:{
            testIds:['pin-button','unpin-button'],
            icons:['push_pin','keep','keep_off'],
            text:/^(pin|unpin|置顶|取消置顶|置頂|取消置頂|固定|取消固定|ピン留め|anheften|fijar|épingler|fissa)/i
          },
          rename:{
            testIds:['rename-button'],
            icons:['edit','drive_file_rename_outline'],
            text:/^(rename|重命名|重新命名|名前を変更|umbenennen|renombrar|renommer|rinomina)/i
          },
          delete:{
            testIds:['delete-button'],
            icons:['delete','delete_outline','delete_forever'],
            text:/^(delete|删除|刪除|削除|löschen|eliminar|supprimer|elimina)/i
          }
        }[spec.action];
        if(!matchers)return {ok:false,reason:'unsupported'};
        const findMenuItem=()=>{
          const preferred=[...document.querySelectorAll('.cdk-overlay-container .conversation-actions-menu [role="menuitem"],.cdk-overlay-container .conversation-actions-menu button')];
          const fallback=[...document.querySelectorAll('.cdk-overlay-container [role="menuitem"],.cdk-overlay-container .mat-mdc-menu-content button,.mat-mdc-menu-content button,[role="menu"] [role="menuitem"],[role="menu"] button')];
          const candidates=preferred.length?preferred:fallback;
          for(const tid of matchers.testIds){
            const hit=candidates.find(n=>n.getAttribute('data-test-id')===tid||n.querySelector(`[data-test-id="${tid}"]`));
            if(hit)return hit;
          }
          for(const iconName of matchers.icons){
            const hit=candidates.find(n=>n.querySelector(`[fonticon="${iconName}"],[data-mat-icon-name="${iconName}"]`)||(n.querySelector('mat-icon')?.textContent||'').trim()===iconName);
            if(hit)return hit;
          }
          return candidates.find(n=>{
            const clone=n.cloneNode(true);
            for(const ic of clone.querySelectorAll('mat-icon,gem-icon,svg'))ic.remove();
            return matchers.text.test((clone.textContent||'').replace(/\s+/g,' ').trim());
          })||null;
        };
        let menuItem=null;
        for(let attempt=0;attempt<16;attempt++){
          menuItem=findMenuItem();
          if(menuItem)break;
          await new Promise(r=>setTimeout(r,60));
        }
        if(!menuItem)return {ok:false,reason:'menu_item_missing'};
        menuItem.click();
        if(spec.action==='rename'){
          setTimeout(()=>{
            const input=document.querySelector('.cdk-overlay-container input:not([type="hidden"]),[role="dialog"] input:not([type="hidden"])');
            if(input&&typeof input.focus==='function'){input.focus();input.select?.();}
          },140);
          watchDialogDismissAndSync();
        }else if(spec.action==='delete'){
          watchDialogDismissAndSync();
        }
        setTimeout(()=>{syncTitle();syncConversations();},240);
        return {ok:true};
      }finally{
        if(rootEl?.dataset)delete rootEl.dataset.agpaSidenavAction;
      }
    }
    function readConversationTitle(){
      const inSidebar=el=>!!el?.closest?.('bard-sidenav,side-navigation-content,mat-sidenav,[data-test-id="side-nav"],aside');
      const headerSelectors=[
        '.conversation-title-container .conversation-title',
        'conversation-actions-menu .conversation-title',
        '[data-test-id="conversation-title"]'
      ];
      for(const sel of headerSelectors){
        for(const el of document.querySelectorAll(sel)){
          if(inSidebar(el)||!el.getClientRects().length)continue;
          const t=cleanTitle(el.textContent);
          if(t)return t;
        }
      }
      const selectedSelectors=[
        '[data-test-id="conversation"].selected .conversation-title',
        '.conversation.selected .conversation-title',
        'conversations-list .selected .conversation-title',
        '[aria-current="page"] .conversation-title',
        '[aria-selected="true"] .conversation-title',
        '[data-test-id="conversation"].selected',
        'a.conversation.selected',
        'conversations-list .mdc-list-item--activated'
      ];
      for(const sel of selectedSelectors){
        const el=document.querySelector(sel);
        if(!el)continue;
        const t=extractRowTitle(el);
        if(t)return t;
      }
      if(currentIsAgentRoute())return 'Gemini Agent';
      return cleanTitle(document.title);
    }
    function syncTitle(){
      if(stopped||agentPrewarmState==='warming')return;
      const next=readConversationTitle();
      if(next===lastReportedTitle)return;
      lastReportedTitle=next;
      notify({title:next});
    }
    let headerRoot=null;
    function place(){
      if(stopped)return;
      applyRestyle();
      syncModeSwitcherPlacement();
      syncTitle();
      scheduleSyncConversations();
      button.hidden=!!current.hideButton;
      if(button.hidden){headerRoot=null;button.remove();return;}
      const target=anchor();
      headerRoot=target?.closest?.('.top-bar-actions,.signed-out-buttons')||target?.parentElement||null;
      if(target?.parentElement){
        if(button.parentElement!==target.parentElement||button.nextElementSibling!==target)target.before(button);
        if(button.hasAttribute('data-floating'))button.removeAttribute('data-floating');
        button.style.top='';
      }else{
        if(button.parentElement!==document.body)document.body.append(button);
        if(!button.hasAttribute('data-floating'))button.setAttribute('data-floating','');
        let top=16;
        for(const header of document.querySelectorAll('header,[role=banner],.top-bar,.buttons-container')){
          const r=header.getBoundingClientRect();
          if(r.width&&r.height&&r.top>=0&&r.bottom<180)top=Math.max(top,r.bottom+8);
        }
        button.style.top=top+'px';
      }
    }
    function focusInput(){
      if(stopped)return false;
      const selectors=[
        'rich-textarea [contenteditable="true"]',
        '.ql-editor[contenteditable="true"]',
        '[role="textbox"][contenteditable="true"]',
        'textarea:not([disabled]):not([readonly])'
      ];
      let target=null;
      for(const sel of selectors){
        for(const el of document.querySelectorAll(sel)){
          if(el.closest('[hidden],[aria-hidden="true"],[role="dialog"]'))continue;
          if(!el.getClientRects().length)continue;
          target=el;
          break;
        }
        if(target)break;
      }
      if(!target||typeof target.focus!=='function')return false;
      window.focus?.();
      target.focus({preventScroll:true});
      if(target.isContentEditable&&typeof window.getSelection==='function'){
        try{
          const sel=window.getSelection();
          if(sel&&(!sel.anchorNode||!target.contains(sel.anchorNode))){
            const range=document.createRange();
            range.selectNodeContents(target);
            range.collapse(false);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }catch{}
      }
      return true;
    }
    window.addEventListener('resize',place);
    const observer=new MutationObserver(records=>{
      if(queued||stopped)return;
      const buttonOk=current.hideButton||(button.isConnected&&headerRoot?.isConnected);
      if(buttonOk&&!records.some(r=>{
        const el=r.target?.nodeType===1?r.target:r.target?.parentElement;
        if(!el)return false;
        if(headerRoot?.contains(el))return true;
        return !!el.closest?.('header,[role="banner"],.top-bar,.top-bar-actions,.signed-out-buttons,.conversation-title-container,bard-sidenav,mat-sidenav,side-navigation-content,conversations-list,.input-buttons-wrapper-bottom,bard-mode-switcher');
      }))return;
      queued=true;queueMicrotask(()=>{queued=false;place();});
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-label','aria-current','aria-selected','class','hidden']});
    globalThis.__agpaInlineReturn={
      version:VERSION,
      takeAction(){return pending.shift()||null;},
      takeActions(){return pending.splice(0,pending.length);},
      focusInput,
      openConversation,
      newChat,
      openAgent,
      prewarmAgent,
      openQuickLink,
      conversationAction,
      loadMoreConversations,
      isSafeToReload,
      inspectConversationHealth,
      getConnectionHealth,
      syncNow,
      getConversations:readConversations,
      configure(next){
        current=next;
        if(next?.visible&&agentPrewarmState!=='idle'){
          cancelAgentPrewarm(agentPrewarmState==='warming');
        }
        if(!style.isConnected)document.head.append(style);
        if(!restyleStyle.isConnected)document.head.append(restyleStyle);
        if(image.src!==next.icon)image.src=next.icon;
        if(button.getAttribute('aria-label')!==next.returnLabel)button.setAttribute('aria-label',next.returnLabel);
        if(button.title!==next.returnLabel)button.title=next.returnLabel;
        hydrateAttempts=0;
        lastReportedChats=null;
        place();
      },
      status(){return{installed:button.isConnected,anchored:!button.hasAttribute('data-floating'),label:button.textContent,restyle:!!current.restyle,hideNativeSidebar:document.documentElement?.dataset?.agpaHideGeminiNav==='true',agentPrewarmState};},
      destroy(){
        stopped=true;
        cancelAgentPrewarm(false);
        agentPrefetchLink?.remove();agentPrefetchLink=null;
        if(chatsTimer&&typeof clearTimeout==='function'){clearTimeout(chatsTimer);chatsTimer=null;}
        if(hydrateTimer&&typeof clearTimeout==='function'){clearTimeout(hydrateTimer);hydrateTimer=null;}
        if(openNavTimer&&typeof clearTimeout==='function'){clearTimeout(openNavTimer);openNavTimer=null;}
        if(newChatStallTimer&&typeof clearTimeout==='function'){clearTimeout(newChatStallTimer);newChatStallTimer=null;}
        document.removeEventListener('keydown',onPossibleNewChatSubmit,true);
        document.removeEventListener('click',onPossibleNewChatSubmit,true);
        if(cometDelayTimer&&typeof clearTimeout==='function'){clearTimeout(cometDelayTimer);cometDelayTimer=null;}
        if(cometFadeTimer&&typeof clearTimeout==='function'){clearTimeout(cometFadeTimer);cometFadeTimer=null;}
        if(cometStopTimer&&typeof clearTimeout==='function'){clearTimeout(cometStopTimer);cometStopTimer=null;}
        if(cometPulseTimer&&typeof clearTimeout==='function'){clearTimeout(cometPulseTimer);cometPulseTimer=null;}
        if(connHealthTimer&&typeof clearInterval==='function'){clearInterval(connHealthTimer);connHealthTimer=null;}
        if(connPerfObserver){try{connPerfObserver.disconnect();}catch{}connPerfObserver=null;}
        if(canTrackConnection){
          window.removeEventListener('offline',onGuestOffline);
          window.removeEventListener('online',onGuestOnline);
        }
        observer.disconnect();
        window.removeEventListener('resize',place);
        button.removeEventListener('click',activate);
        if(canInlineComet){
          button.removeEventListener('pointerenter',onInlineEnter);
          button.removeEventListener('pointerleave',onInlineLeave);
          button.removeEventListener('pointerdown',onInlinePulse);
          window.removeEventListener('scroll',onInlineScroll,true);
        }
        cometSvg?.remove();cometSvg=null;
        window.removeEventListener('keydown',shortcut,true);
        document.removeEventListener('click',externalLink,true);
        document.removeEventListener('auxclick',externalLink,true);
        button.remove();
        restoreModeSwitcher();
        restoreGuestTheme();
        style.remove();
        restyleStyle.remove();
        if(document.documentElement?.dataset){
          delete document.documentElement.dataset.agpaGeminiRestyle;
          delete document.documentElement.dataset.agpaHideGeminiNav;
          delete document.documentElement.dataset.agpaSidenavAction;
        }
        delete globalThis.__agpaInlineReturn;
      }
    };
    place();
    syncConversations();
    reportConnectionHealth(false);
    return globalThis.__agpaInlineReturn.status();
  }
  async function isolated(code){
    if(!tracked)return null;
    return globalThis.electronNative.executeJavaScriptInIsolatedWorld(tracked.getWebContentsId(),WORLD,code);
  }
  function safeGetURL(){
    if(!tracked)return '';
    try{return tracked.getURL?.()||'';}
    catch{return '';}
  }
  function extractUrlChatId(urlStr){
    try{
      const u=new URL(urlStr);
      if(u.origin!=='https://gemini.google.com')return '';
      if(/^\/(?:u\/\d+\/)?agent(?:\/|$)/i.test(u.pathname))return '__agent__';
      const m=u.pathname.match(/^\/(?:u\/\d+\/)?app\/([a-zA-Z0-9_-]+)/);
      return m?m[1]:'';
    }catch{return '';}
  }
  function isTrustedGeminiGuest(){
    if(!tracked)return false;
    try{return new URL(tracked.getURL()).origin==='https://gemini.google.com';}
    catch{return false;}
  }
  let lastForcedNavUrl='',lastForcedNavAt=0;
  function forceFreshLoad(targetHref,sameUrl){
    if(!tracked)return false;
    const now=Date.now();
    const dedupKey=targetHref||safeGetURL()||'__reload__';
    if(dedupKey===lastForcedNavUrl&&now-lastForcedNavAt<1200){
      return true;
    }
    lastForcedNavUrl=dedupKey;
    lastForcedNavAt=now;
    if(sameUrl&&typeof tracked.reload==='function'){
      tracked.reload();
      return true;
    }
    if(targetHref){
      if(typeof tracked.loadURL==='function'){
        Promise.resolve(tracked.loadURL(targetHref)).catch(()=>{});
        return true;
      }
      const currentSrc=tracked.getAttribute?.('src')||tracked.src||'';
      if(currentSrc===targetHref&&typeof tracked.reload==='function'){
        tracked.reload();
        return true;
      }
      tracked.src=targetHref;
      return true;
    }
    if(typeof tracked.reload==='function'){
      tracked.reload();
      return true;
    }
    return false;
  }
  function recordFreshLoad(){
    lastRefreshAt=Date.now();
    applyConnectionHealth({
      online:typeof navigator==='undefined'?true:navigator.onLine!==false,
      state:typeof navigator!=='undefined'&&navigator.onLine===false?'offline':'connected',
      needsRecovery:false,
      reason:typeof navigator!=='undefined'&&navigator.onLine===false?'offline':'',
      channelSeen:false,
      lastAliveAt:lastRefreshAt,
      lastChannelAt:0,
      recoveryArmedAt:0
    });
  }
  function normalizeConnectionHealth(raw){
    const fallbackOnline=typeof navigator==='undefined'?true:navigator.onLine!==false;
    const online=typeof raw?.online==='boolean'?raw.online:fallbackOnline;
    let state=typeof raw?.state==='string'?raw.state:(online?'connected':'offline');
    if(!['connected','offline','stale','recovering'].includes(state))state=online?'connected':'offline';
    if(!online)state='offline';
    const needsRecovery=online&&!!raw?.needsRecovery;
    const reason=typeof raw?.reason==='string'?raw.reason:(online?(needsRecovery?state:''):'offline');
    return {
      online,
      state,
      needsRecovery,
      reason,
      channelSeen:!!raw?.channelSeen,
      lastAliveAt:Number.isFinite(raw?.lastAliveAt)?raw.lastAliveAt:0,
      lastChannelAt:Number.isFinite(raw?.lastChannelAt)?raw.lastChannelAt:0,
      recoveryArmedAt:Number.isFinite(raw?.recoveryArmedAt)?raw.recoveryArmedAt:0
    };
  }
  function applyConnectionHealth(raw){
    lastConnectionHealth=normalizeConnectionHealth(raw);
    globalThis.__AGGeminiSidebar?.setConnectionState?.(lastConnectionHealth);
    return lastConnectionHealth;
  }
  function handleConnPayload(raw){
    try{
      const parsed=typeof raw==='string'?JSON.parse(raw):raw;
      if(parsed&&typeof parsed==='object')applyConnectionHealth(parsed);
    }catch{}
  }
  async function queryConnectionHealth(){
    if(destroyed||!isTrustedGeminiGuest())return lastConnectionHealth;
    try{
      const res=await isolated('globalThis.__agpaInlineReturn?.getConnectionHealth?.()');
      if(res&&typeof res==='object')return applyConnectionHealth(res);
    }catch{}
    return lastConnectionHealth;
  }
  async function shouldRecoverConnection(){
    if(destroyed||!isTrustedGeminiGuest())return {recover:false,health:lastConnectionHealth};
    const health=await queryConnectionHealth();
    if(!health.online||!health.needsRecovery)return {recover:false,health};
    if(health.reason!=='channel_stale'&&health.recoveryArmedAt>0&&Date.now()-health.recoveryArmedAt<RECONNECT_GRACE_MS){
      return {recover:false,health,grace:true};
    }
    return {recover:true,health};
  }
  function isGoogleAuthUrl(rawUrl){
    try{
      const u=rawUrl instanceof URL?rawUrl:new URL(String(rawUrl||''));
      if(u.hostname==='accounts.google.com'||u.hostname==='consent.google.com')return true;
      return /\/(?:ServiceLogin|AccountChooser|InteractiveLogin|v3\/signin|signin)\b/i.test(u.pathname);
    }catch{return false;}
  }
  function reportSignedOut(){
    lastSnapshot={signedOut:true,activeId:'',items:[],ready:true,agent:{available:false,active:false,href:null}};
    globalThis.__AGGeminiSwitch?.markFirstLoadReady?.();
    globalThis.__AGGeminiSidebar?.setSnapshot?.(lastSnapshot);
  }
  async function inject(){
    if(destroyed||!tracked)return;
    if(busy){rerun=true;return;}busy=true;
    try{
      const url=new URL(tracked.getURL());
      const hasTopToggle=!!document.querySelector('[data-agpa-open-gemini]');
      if(url.origin!=='https://gemini.google.com'){
        installed=false;
        fallback.hidden=hasTopToggle;
        globalThis.__AGGeminiOrigin?.setConversationTitle?.('');
        if(isGoogleAuthUrl(url))reportSignedOut();
        return;
      }
      const wasInstalled=installed;
      const sw=currentSwitchState();
      // Only apply visual restyle & hide Gemini's native sidebar in docked split mode
      // (or while prewarming off-screen). Opening via the top-right Gemini button restores
      // the full-screen native Gemini experience!
      const applyRestyleNow=restyleEnabled&&sidebarLimit!==0&&(sw.docked||sw.prewarmed);
      const guestConfig={
        icon,
        signal,
        nativeView:tracked.hasAttribute('data-agpa-gemini-view'),
        returnLabel:i18n.t('Return to Antigravity'),
        toggleShortcut,
        hideButton:hasTopToggle,
        restyle:applyRestyleNow,
        syncTheme:restyleEnabled,
        sidebarLimit,
        showFullSidebar:sw.visible&&!sw.docked?true:showFullSidebar,
        prewarmed:sw.prewarmed,
        visible:sw.visible,
        theme:readHostTheme()
      };
      const result=await isolated(`(${installInGuest.toString()})(${JSON.stringify(guestConfig)},${shortcutFactory.toString()},${externalURL.toString()})`);
      installed=!!result?.installed||hasTopToggle;fallback.hidden=hasTopToggle||installed;
      if(!wasInstalled&&document.querySelector('[data-agpa-gemini][open]')){
        tracked?.focus?.();
        await isolated('globalThis.__agpaInlineReturn?.focusInput?.()');
      }
    }catch{installed=false;fallback.hidden=!!document.querySelector('[data-agpa-open-gemini]');}
    finally{busy=false;if(rerun&&!destroyed){rerun=false;queueMicrotask(inject);}}
  }
  function handleChatsPayload(raw){
    try{
      const parsed=typeof raw==='string'?JSON.parse(raw):raw;
      if(parsed&&Array.isArray(parsed.items)){
        const cleanItems=parsed.items.slice(0,2000).filter(it=>it&&typeof it.title==='string').map(it=>({
          id:typeof it.id==='string'?it.id:'',
          href:typeof it.href==='string'&&it.href.startsWith('https://gemini.google.com/')?it.href:null,
          title:it.title.slice(0,160),
          pinned:!!it.pinned,
          index:Number.isInteger(it.index)?it.index:0
        }));
        const rawAgent=parsed.agent&&typeof parsed.agent==='object'?parsed.agent:null;
        const cleanAgentHref=typeof rawAgent?.href==='string'&&/^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?agent(?:\/|$)/i.test(rawAgent.href)?rawAgent.href:null;
        const cleanAgent=parsed.signedOut
          ? {available:false,active:false,href:null}
          : {available:!!rawAgent?.available,active:!!rawAgent?.active,href:cleanAgentHref};
        // Keep previously synced non-empty items if Gemini's drawer temporarily unhydrates
        // (e.g. during window resize, Agent view, or initial boot), unless the user is signed out.
        const isReady=!!parsed.ready||cleanItems.length>0||cleanAgent.available||!!parsed.signedOut;
        const keepPrevious=!cleanItems.length&&!parsed.signedOut&&(!isReady||lastSnapshot.items.length>0);
        if(isReady){
          lastRefreshAt=Date.now();
          globalThis.__AGGeminiSwitch?.markFirstLoadReady?.();
        }
        lastSnapshot={
          signedOut:!!parsed.signedOut,
          activeId:cleanAgent.active?'':(typeof parsed.activeId==='string'?parsed.activeId:''),
          items:keepPrevious?lastSnapshot.items:cleanItems,
          ready:isReady,
          agent:cleanAgent
        };
        globalThis.__AGGeminiSidebar?.setSnapshot?.(lastSnapshot);
        if(isReady&&cleanAgent.available&&!parsed.signedOut){
          maybePrewarmAgent({immediate:false});
        }
      }
    }catch{}
  }
  function maybePrewarmAgent({immediate=false}={}){
    if(destroyed||!tracked||!isTrustedGeminiGuest())return false;
    if(!lastSnapshot.agent?.available||lastSnapshot.signedOut)return false;
    const sw=currentSwitchState();
    if(sw.visible)return false;
    if(!immediate){
      if(!sw.prewarmEnabled||agentPrewarmRequested)return false;
      if(globalThis.__AGPA_POWER_STATE__?.onBattery)return false;
    }
    agentPrewarmRequested=true;
    isolated(`globalThis.__agpaInlineReturn?.prewarmAgent?.(${JSON.stringify({immediate})})`).catch(()=>{});
    return true;
  }
  function track(){
    if(destroyed)return;
    const dialog=document.querySelector('[data-agpa-gemini]');
    const guest=dialog?.querySelector('webview,[data-agpa-gemini-view]');
    if(!dialog||!guest){
      if(tracked){
        for(const remove of unbind)remove();
        unbind.length=0;tracked=null;installed=false;
        fallback.remove();
      }
      return;
    }
    if(fallback.parentElement!==dialog)dialog.append(fallback);
    if(tracked===guest)return;
    for(const remove of unbind)remove();unbind.length=0;
    tracked=guest;installed=false;fallback.hidden=false;
    const tools=createTools?.(guest,dialog,i18n);
    if(tools)unbind.push(()=>tools.destroy());
    const listen=(type,fn)=>{guest.addEventListener(type,fn);unbind.push(()=>guest.removeEventListener(type,fn));};
    listen('dom-ready',()=>{
      const now=Date.now();
      if(!firstLoadAt)firstLoadAt=now;
      agentPrewarmRequested=false;
      recordFreshLoad();
      inject();
    });
    listen('did-navigate',()=>{
      agentPrewarmRequested=false;
      recordFreshLoad();
      inject();
    });
    listen('did-redirect-navigation',()=>{
      inject();
    });
    listen('did-finish-load',()=>{
      inject();
    });
    listen('did-navigate-in-page',()=>{
      inject();
    });
    listen('did-fail-load',event=>{
      // Ignore normal redirect aborts (-3 ERR_ABORTED) and subframe failures so the spinner stays active while Gemini loads.
      if(event?.isMainFrame===false||event?.errorCode===-3)return;
      globalThis.__AGGeminiSidebar?.setSyncing?.(false);
    });
    listen('console-message',event=>{
      if(guest.hasAttribute('data-agpa-gemini-view')){
        if(event.message!==signal)return;
        isolated("location.origin==='https://gemini.google.com' && (globalThis.__agpaInlineReturn?.takeActions?.() ?? globalThis.__agpaInlineReturn?.takeAction())").then(raw=>{
          if(destroyed||tracked!==guest||!raw)return;
          const actions=Array.isArray(raw)?raw:[raw];
          for(const action of actions){
            if(!action)continue;
            if(typeof action.title==='string'){
              globalThis.__AGGeminiOrigin?.setConversationTitle?.(action.title);
              continue;
            }
            if(action.chats!==undefined){
              handleChatsPayload(action.chats);
              continue;
            }
            if(action.conn!==undefined){
              handleConnPayload(action.conn);
              continue;
            }
            if(!dialog.open)continue;
            if(action.tool){tools?.open(action.tool);continue;}
            if(action.back){returnToApp();continue;}
            const url=externalURL(action.url);
            if(url)Promise.resolve(globalThis.electronNative?.openExternal(url)).catch(()=>{});
          }
        }).catch(()=>{});
        return;
      }
      if(event.message.startsWith(signal+':tool:'))return tools?.open(event.message.slice(signal.length+6));
      if(event.message===signal){returnToApp();return;}
      if(event.message.startsWith(signal+':title:')){
        try{if(new URL(guest.getURL()).origin!=='https://gemini.google.com')return;
          const nextTitle=JSON.parse(event.message.slice((signal+':title:').length));
          if(typeof nextTitle==='string')globalThis.__AGGeminiOrigin?.setConversationTitle?.(nextTitle);
        }catch{}
        return;
      }
      if(event.message.startsWith(signal+':chats:')){
        try{if(new URL(guest.getURL()).origin!=='https://gemini.google.com')return;
          handleChatsPayload(event.message.slice((signal+':chats:').length));
        }catch{}
        return;
      }
      if(event.message.startsWith(signal+':conn:')){
        try{if(new URL(guest.getURL()).origin!=='https://gemini.google.com')return;
          handleConnPayload(event.message.slice((signal+':conn:').length));
        }catch{}
        return;
      }
      if(!event.message.startsWith(signal+':external:'))return;
      try{if(new URL(guest.getURL()).origin!=='https://gemini.google.com')return;
        const url=externalURL(JSON.parse(event.message.slice((signal+':external:').length)));
        if(url)Promise.resolve(globalThis.electronNative?.openExternal(url)).catch(()=>{});
      }catch{}
    });
    inject();
  }
  async function refreshConversations({force=false}={}){
    if(destroyed||sidebarLimit===0||refreshInFlight)return {ok:false,reloaded:false};
    track();
    if(!isTrustedGeminiGuest()){
      if(isGoogleAuthUrl(safeGetURL()))reportSignedOut();
      else if(force)globalThis.__AGGeminiSidebar?.setSyncing?.(false);
      return {ok:false,reloaded:false};
    }
    const sw=currentSwitchState();
    if(!force){
      if(sw.visible||document.visibilityState==='hidden')return {ok:false,reloaded:false};
      if(globalThis.__AGPA_POWER_STATE__?.onBattery)return {ok:false,reloaded:false};
      const check=await shouldRecoverConnection();
      if(!check.recover)return {ok:false,reloaded:false,reason:check.health?.state||'connected'};
    }
    refreshInFlight=true;
    let reloaded=false;
    try{
      if(force)globalThis.__AGGeminiSidebar?.setSyncing?.(true,{minDuration:550,safetyMs:20000});
      const health=await queryConnectionHealth();
      await isolated('globalThis.__agpaInlineReturn?.syncNow?.(true)').catch(()=>{});
      if(!health.online)return {ok:false,reloaded:false,reason:'offline'};
      const safe=!!(await isolated('globalThis.__agpaInlineReturn?.isSafeToReload?.()').catch(()=>false));
      if(!safe)return {ok:true,reloaded:false,reason:'busy'};
      lastRefreshAt=Date.now();
      if(typeof tracked.reload==='function'){
        if(force)globalThis.__AGGeminiSidebar?.setSyncing?.(true,{minDuration:550,safetyMs:20000});
        tracked.reload();
        recordFreshLoad();
        reloaded=true;
        return {ok:true,reloaded:true};
      }
      return {ok:true,reloaded:false};
    }finally{
      refreshInFlight=false;
      if(!reloaded&&force)globalThis.__AGGeminiSidebar?.setSyncing?.(false);
    }
  }
  const onViewChange=()=>{
    if(destroyed)return;
    const sw=currentSwitchState();
    const wasVisible=lastKnownVisible;
    const now=Date.now();
    const becameVisible=sw.visible&&!wasVisible&&!openingViaAction;
    lastKnownVisible=sw.visible;
    if(sw.visible||wasVisible)lastActiveAt=now;
    inject();
    if(becameVisible&&isTrustedGeminiGuest()){
      const expectedId=extractUrlChatId(safeGetURL());
      shouldRecoverConnection().then(async ({recover})=>{
        if(!recover||destroyed||!currentSwitchState().visible||!isTrustedGeminiGuest())return;
        if(extractUrlChatId(safeGetURL())!==expectedId)return;
        const safe=!!(await isolated('globalThis.__agpaInlineReturn?.isSafeToReload?.()').catch(()=>false));
        if(!safe||destroyed||!currentSwitchState().visible||!isTrustedGeminiGuest())return;
        if(extractUrlChatId(safeGetURL())!==expectedId)return;
        if(forceFreshLoad(null,true))recordFreshLoad();
      }).catch(()=>{});
    }else if(!sw.visible&&isTrustedGeminiGuest()){
      isolated('globalThis.__agpaInlineReturn?.syncNow?.()').catch(()=>{});
    }
  };
  const onWindowFocus=()=>{
    if(destroyed||sidebarLimit===0||!isTrustedGeminiGuest())return;
    // Only do a zero-cost DOM sync and health read on focus; never blind-reload!
    isolated('globalThis.__agpaInlineReturn?.syncNow?.()').catch(()=>{});
    queryConnectionHealth().catch(()=>{});
  };
  const onHostOffline=()=>{
    if(destroyed)return;
    applyConnectionHealth({...lastConnectionHealth,online:false,state:'offline',needsRecovery:false,reason:'offline',recoveryArmedAt:0});
  };
  const onHostOnline=()=>{
    if(destroyed)return;
    applyConnectionHealth({...lastConnectionHealth,online:true,state:'recovering',needsRecovery:true,reason:'reconnected',recoveryArmedAt:Date.now()});
    if(isTrustedGeminiGuest())queryConnectionHealth().catch(()=>{});
  };
  document.addEventListener('agpa:gemini-view-change',onViewChange);
  window.addEventListener('focus',onWindowFocus);
  window.addEventListener('offline',onHostOffline);
  window.addEventListener('online',onHostOnline);
  const observer=new MutationObserver(records=>{
    if(globalThis.__AGPAAffectsRegion?.(records,'[data-agpa-gemini],webview,[data-agpa-gemini-view]')!==false)track();
  });observer.observe(document.body,{subtree:true,childList:true});
  const scheduleThemeSync=()=>{
    if(destroyed||themeTimer)return;
    themeTimer=setTimeout(()=>{themeTimer=null;inject();},120);
  };
  const themeObserver=new MutationObserver(scheduleThemeSync);
  themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme']});
  themeObserver.observe(document.body,{attributes:true,attributeFilter:['class','style','data-theme']});
  const colorSchemeMedia=typeof globalThis.matchMedia==='function'?globalThis.matchMedia('(prefers-color-scheme: dark)'):null;
  colorSchemeMedia?.addEventListener?.('change',scheduleThemeSync);
  const untranslate=i18n.subscribe(inject);
  const api=globalThis.__AGGeminiInline={
    version:VERSION,
    async focusInput(){
      if(destroyed||!isTrustedGeminiGuest())return false;
      try{return !!(await isolated('globalThis.__agpaInlineReturn?.focusInput?.()'));}
      catch{return false;}
    },
    async openConversation(spec){
      if(destroyed)return false;
      const now=Date.now();
      const targetHref=typeof spec?.href==='string'&&spec.href.startsWith('https://gemini.google.com/')?spec.href:null;
      const targetId=typeof spec?.id==='string'&&spec.id&&!spec.id.startsWith('dom:')?spec.id:'';
      lastActiveAt=now;
      openingViaAction=true;
      try{
        globalThis.__AGLibrary?.close?.();
        globalThis.__AGGeminiSwitch?.open?.({mode:'docked'});
      }finally{
        openingViaAction=false;
      }
      track();
      if(!isTrustedGeminiGuest()){
        if(tracked&&targetHref){
          forceFreshLoad(targetHref,false);
          recordFreshLoad();
          return true;
        }
        return false;
      }
      const curUrl=safeGetURL();
      const curId=extractUrlChatId(curUrl);
      const sameUrl=!!(targetId&&curId===targetId);
      const {recover}=await shouldRecoverConnection();
      if(recover&&(sameUrl||targetHref)){
        const safe=!!(await isolated('globalThis.__agpaInlineReturn?.isSafeToReload?.()').catch(()=>false));
        if(safe&&forceFreshLoad(targetHref,sameUrl)){
          recordFreshLoad();
          return true;
        }
      }
      if(sameUrl){
        // Do not silently no-op when the URL already matches targetId but the
        // page is stuck on a blank/zero-state screen (e.g. after a stalled new-chat submit or reload).
        const health=await isolated(`globalThis.__agpaInlineReturn?.inspectConversationHealth?.(${JSON.stringify(targetId)})`).catch(()=>null);
        if(health&&health.healthy===false&&health.loading!==true){
          const retried=!!(await isolated(`globalThis.__agpaInlineReturn?.openConversation?.(${JSON.stringify(spec||{})})`).catch(()=>false));
          if(!retried&&targetHref){
            forceFreshLoad(targetHref,true);
            recordFreshLoad();
          }
          return true;
        }
        await isolated('globalThis.__agpaInlineReturn?.focusInput?.()').catch(()=>{});
        return true;
      }
      try{
        const opened=!!(await isolated(`globalThis.__agpaInlineReturn?.openConversation?.(${JSON.stringify(spec||{})})`));
        if(opened){
          return true;
        }
      }catch{}
      if(tracked&&targetHref){
        forceFreshLoad(targetHref,false);
        recordFreshLoad();
        return true;
      }
      return false;
    },
    async newChat(){
      if(destroyed)return false;
      lastActiveAt=Date.now();
      openingViaAction=true;
      try{
        globalThis.__AGLibrary?.close?.();
        globalThis.__AGGeminiSwitch?.open?.({mode:'docked'});
      }finally{
        openingViaAction=false;
      }
      track();
      if(!isTrustedGeminiGuest()){
        if(tracked){forceFreshLoad('https://gemini.google.com/app',false);recordFreshLoad();return true;}
        return false;
      }
      try{return !!(await isolated('globalThis.__agpaInlineReturn?.newChat?.()'));}
      catch{return false;}
    },
    async openAgent(spec){
      if(destroyed)return false;
      const now=Date.now();
      const targetHref=typeof spec?.href==='string'&&/^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?agent(?:\/|$)/i.test(spec.href)
        ? spec.href
        : (lastSnapshot.agent?.href||'https://gemini.google.com/agent');
      const targetId='__agent__';
      lastActiveAt=now;
      openingViaAction=true;
      try{
        globalThis.__AGLibrary?.close?.();
        globalThis.__AGGeminiSwitch?.open?.({mode:'docked'});
      }finally{
        openingViaAction=false;
      }
      track();
      if(!isTrustedGeminiGuest()){
        if(tracked){forceFreshLoad(targetHref,false);recordFreshLoad();return true;}
        return false;
      }
      const curId=extractUrlChatId(safeGetURL());
      const sameUrl=curId===targetId;
      const {recover}=await shouldRecoverConnection();
      if(recover){
        const safe=!!(await isolated('globalThis.__agpaInlineReturn?.isSafeToReload?.()').catch(()=>false));
        if(safe&&forceFreshLoad(targetHref,sameUrl)){
          recordFreshLoad();
          return true;
        }
      }
      if(sameUrl){
        await isolated('globalThis.__agpaInlineReturn?.focusInput?.()').catch(()=>{});
        return true;
      }
      try{
        const opened=!!(await isolated(`globalThis.__agpaInlineReturn?.openAgent?.(${JSON.stringify({href:targetHref})})`));
        if(opened){
          return true;
        }
      }catch{}
      if(tracked){forceFreshLoad(targetHref,false);recordFreshLoad();return true;}
      return false;
    },
    prewarmAgent(){
      return maybePrewarmAgent({immediate:true});
    },
    async openQuickLink(kind){
      if(destroyed)return false;
      lastActiveAt=Date.now();
      openingViaAction=true;
      try{
        globalThis.__AGLibrary?.close?.();
        globalThis.__AGGeminiSwitch?.open?.({mode:'docked'});
      }finally{
        openingViaAction=false;
      }
      track();
      if(kind==='notebooks'){
        if(!showFullSidebar){showFullSidebar=true;await inject();globalThis.__AGGeminiSidebar?.setFullSidebarShown?.(true);}
      }
      if(!isTrustedGeminiGuest()){
        const urls={library:'https://gemini.google.com/mystuff',scheduled:'https://gemini.google.com/scheduled',gems:'https://gemini.google.com/gems/view',notebooks:'https://gemini.google.com/app'};
        if(tracked&&urls[kind]){forceFreshLoad(urls[kind],false);return true;}
        return false;
      }
      try{return !!(await isolated(`globalThis.__agpaInlineReturn?.openQuickLink?.(${JSON.stringify(kind)})`));}
      catch{return false;}
    },
    async conversationAction(spec){
      if(destroyed||!spec?.action)return {ok:false,reason:'invalid'};
      if(spec.action==='rename'||spec.action==='delete'){
        globalThis.__AGLibrary?.close?.();
        globalThis.__AGGeminiSwitch?.open?.({mode:'docked'});
      }
      track();
      if(!isTrustedGeminiGuest())return {ok:false,reason:'not_ready'};
      try{
        const res=await isolated(`globalThis.__agpaInlineReturn?.conversationAction?.(${JSON.stringify(spec)})`);
        return res&&typeof res==='object'?res:{ok:false,reason:'failed'};
      }catch{return {ok:false,reason:'failed'};}
    },
    async loadMoreConversations(){
      if(destroyed||!isTrustedGeminiGuest())return {ok:false};
      try{
        const res=await isolated('globalThis.__agpaInlineReturn?.loadMoreConversations?.()');
        return res&&typeof res==='object'?res:{ok:false};
      }catch{return {ok:false};}
    },
    refreshConversations,
    async setShortcut(value){if(toggleShortcut===value)return;toggleShortcut=value;await inject();},
    async setSidebarLimit(limit){
      const next=normalizeLimit(limit);
      if(sidebarLimit===next)return;
      sidebarLimit=next;
      if(sidebarLimit===0)showFullSidebar=false;
      await inject();
    },
    async setRestyle(enabled){
      const next=enabled!==false;
      if(restyleEnabled===next)return;
      restyleEnabled=next;
      await inject();
    },
    async setShowFullSidebar(show){
      const next=!!show;
      if(showFullSidebar===next)return;
      showFullSidebar=next;
      globalThis.__AGGeminiSidebar?.setFullSidebarShown?.(showFullSidebar);
      await inject();
    },
    async toggleFullSidebar(){
      globalThis.__AGLibrary?.close?.();
      globalThis.__AGGeminiSwitch?.open?.({mode:'docked'});
      await api.setShowFullSidebar(!showFullSidebar);
      return showFullSidebar;
    },
    isFullSidebarShown(){return showFullSidebar;},
    getSnapshot(){return lastSnapshot;},
    getConnectionHealth:queryConnectionHealth,
    async reapply(){if(!css.isConnected)document.head.append(css);track();await inject();},
    status(){return{version:VERSION,toolbarRemoved:!!css.isConnected,guestButtonInstalled:installed,guestTracked:!!tracked,sidebarLimit,restyleEnabled,showFullSidebar,connectionState:lastConnectionHealth.state};},
    async destroy(){
      if(lastSnapshot.items?.length||lastSnapshot.ready||lastSnapshot.agent?.available){
        globalThis.__AGPA_GEMINI_INLINE_HANDOFF__={
          at:Date.now(),
          lastSnapshot,
          lastConnectionHealth,
          firstLoadAt,
          lastRefreshAt,
          lastActiveAt,
          showFullSidebar
        };
      }
      destroyed=true;
      if(themeTimer){clearTimeout(themeTimer);themeTimer=null;}
      document.removeEventListener('agpa:gemini-view-change',onViewChange);
      window.removeEventListener('focus',onWindowFocus);
      window.removeEventListener('offline',onHostOffline);
      window.removeEventListener('online',onHostOnline);
      untranslate();
      observer.disconnect();
      themeObserver.disconnect();
      colorSchemeMedia?.removeEventListener?.('change',scheduleThemeSync);
      for(const remove of unbind)remove();
      try{await isolated('globalThis.__agpaInlineReturn?.destroy()');}catch{}
      fallback.removeEventListener('click',returnToApp);
      fallback.remove();
      css.remove();
      if(globalThis.__AGGeminiInline===api)delete globalThis.__AGGeminiInline;
    }
  };
  track();
})();
