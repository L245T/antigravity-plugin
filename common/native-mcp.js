/* Optional adapter to Antigravity's existing MCP state provider, never a general RPC bridge. */
(() => {
 'use strict';
 const SERVER = 'antigravity-plugin-computer-use';
 function provider() {
  const anchors = [document.querySelector('[data-testid=settings-nav-item-App]'),
   document.querySelector('[data-testid=settings-nav-item-General]'),
   document.querySelector('[data-testid=settings-button]'),
   ...document.querySelectorAll('h1,h2')].filter(Boolean).slice(0, 8);
  for (const element of anchors) {
   const key = Object.keys(element).find(k => k.startsWith('__reactFiber$'));
   if (!key) continue;
   for (let fiber = element[key], depth = 0; fiber && depth < 180; fiber = fiber.return, depth++) {
    const value = fiber.memoizedProps?.value;
    // Recognized native provider contract. Interface changes disable this route.
    if (value && Array.isArray(value.states) && typeof value.isInitialized === 'boolean' && typeof value.refresh === 'function') return value;
   }
  }
  return null;
 }
  function reduxMcpStates() {
   const root = document.getElementById?.('root') || document.body?.firstElementChild;
   if (!root) return null;
   const key = Object.keys(root).find(k => k.startsWith('__reactContainer$') || k.startsWith('__reactFiber$'));
   if (!key) return null;
   const start = root[key]?.current || root[key];
   const stack = [start];
   for (let visited = 0; stack.length && visited < 25000; visited++) {
    const fiber = stack.pop();
    if (!fiber) continue;
    const store = fiber.memoizedProps?.value?.store;
    if (store && typeof store.getState === 'function') {
     const queries = store.getState()?.mcpServerStatesApi?.queries;
     if (!queries || typeof queries !== 'object') return null;
     const states = [];
     let initialized = false;
     for (const q of Object.values(queries)) {
      if (Array.isArray(q?.data?.states)) {
       states.push(...q.data.states);
       if (q.data.isInitialized) initialized = true;
      }
     }
     return {states, isInitialized: initialized};
    }
    if (fiber.child) stack.push(fiber.child);
    if (fiber.sibling) stack.push(fiber.sibling);
   }
   return null;
  }
  globalThis.__AGNativeMcp = {
   async refresh(server = SERVER) {if(![SERVER,'antigravity-plugin-browser'].includes(server))return false;const current = provider(); if (!current) return false; await current.refresh(false, server); return true;},
   status(server = SERVER) {
    if(![SERVER,'antigravity-plugin-browser'].includes(server))return {available:false,detected:false};
    const current = provider() || reduxMcpStates();
    const own = current?.states.find(s => (s.spec?.serverName || s.serverName || s.name) === server);
    return {available: !!current, detected: !!own};
   },
   destroy() {delete globalThis.__AGNativeMcp;},
  };
})();
