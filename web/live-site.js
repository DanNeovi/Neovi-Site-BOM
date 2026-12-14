(function () {
  'use strict';
  const insideWorkNeovi = location.pathname.startsWith('/apps/site-bom/content/');
  const publicEndpoint = window.SITE_BOM_LIVE_URL;
  const endpoint = insideWorkNeovi ? '/api/site-bom/state' : publicEndpoint;
  sharedProgress = true;
  const published = Number.isSafeInteger(data.publishedRevision) && Number.isFinite(Date.parse(data.publishedAt))
    ? { revision: data.publishedRevision, updatedAt: data.publishedAt } : null;
  progress = published ? sharedProgressFor(data.items) : {};
  function sharedProgressFor(items) {
    return Object.fromEntries(items.map(item => [
      item.lineId, { quantity: item.siteQuantity ?? null, done: Boolean(item.siteChecked) },
    ]));
  }
  function savedAt(revision) {
    return new Date(revision.updatedAt).toLocaleString();
  }
  const banner = document.createElement('div');
  banner.setAttribute('role', 'status');
  banner.style.cssText = 'padding:6px 16px;background:#fff3cd;color:#463b15;text-align:center;font:11px Segoe UI,Arial,sans-serif';
  banner.textContent = 'Loading shared Site BOM…';
  document.body.prepend(banner);
  let editLink = null;
  if (insideWorkNeovi) {
    editLink = document.createElement('a');
    editLink.href = '/apps/site-bom/editor';
    editLink.target = '_top';
    editLink.textContent = 'Edit shared BOM';
    editLink.className = 'header-link edit-link';
  }
  async function readState(address, authenticated) {
    const url = new URL(address, location.origin);
    if (!authenticated && (url.protocol !== 'https:' || url.hostname !== 'script.google.com' ||
        !/^\/macros\/s\/[^/]+\/exec$/.test(url.pathname))) {
      throw new Error('Invalid shared BOM address');
    }
    url.searchParams.set('mode', 'read');
    const response = await fetch(url, {
      credentials: authenticated ? 'same-origin' : 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(authenticated ? 12000 : 10000),
    });
    if (!response.ok) throw new Error('Shared BOM returned HTTP ' + response.status);
    const live = await response.json();
    const ids = new Set();
    if (!Number.isSafeInteger(live?.revision) || live.revision < 1 ||
        !Array.isArray(live.items) || !live.items.length || !Number.isFinite(Date.parse(live.updatedAt)) ||
        !live.items.every(item => item && typeof item.lineId === 'string' && item.lineId &&
          typeof item.description === 'string' && item.description.trim() && !ids.has(item.lineId) && ids.add(item.lineId))) {
      throw new Error('Invalid shared BOM response');
    }
    return { ...live, canEdit: authenticated && live.canEdit === true };
  }
  async function readShared() {
    try {
      return await readState(endpoint, insideWorkNeovi);
    } catch (error) {
      if (!insideWorkNeovi || !publicEndpoint) throw error;
      return readState(publicEndpoint, false);
    }
  }
  const originalTable = table;
  const originalInlineDetails = inlineDetails;
  inlineDetails = function (items) {
    return originalInlineDetails(items) + '<details class="all-fields"><summary>All item fields</summary>' + items.map(i => fields(i)).join('') + '</details>';
  };
  table = function (items,showEmptyMaterials) {
    const known = new Set(['Site services','Equipment','Supplemental','Materials','Tools','Consumables']);
    const extra = [...new Set(items.map(checklistGroup).filter(group=>!known.has(group)))];
    return originalTable(items.filter(i=>known.has(checklistGroup(i))),showEmptyMaterials) + extra.map(group =>
      '<section class="work-area"><h2 class="group-title">'+esc(group)+'</h2>'+compactList(items.filter(i=>checklistGroup(i)===group))+'</section>').join('');
  };
  const originalSourceOrder = sourceOrder;
  sourceOrder = (a,b) => Number.isFinite(a.manualOrder) && Number.isFinite(b.manualOrder) && a.manualOrder!==b.manualOrder
    ? a.manualOrder-b.manualOrder : originalSourceOrder(a,b);
  const originalOpenProgress = openProgress;
  let loading=false, lastLive=null, retryTimer=null, retryDelay=15000, lastCheck=0;
  const retryButton=document.createElement('button');
  retryButton.type='button';
  retryButton.textContent='Retry live connection';
  retryButton.style.cssText='margin-left:10px;padding:3px 9px;border:1px solid currentColor;border-radius:4px;background:transparent;color:inherit;cursor:pointer';
  retryButton.onclick=()=>{clearTimeout(retryTimer);retryTimer=null;loadShared();};
  function scheduleRetry(){
    if(retryTimer)return;
    retryTimer=setTimeout(()=>{retryTimer=null;if(document.hidden)scheduleRetry();else loadShared();},retryDelay);
    retryDelay=Math.min(retryDelay*2,300000);
  }
  async function loadShared(){
    if(loading)return;
    loading=true;
    clearTimeout(retryTimer);
    retryTimer=null;
    banner.textContent=published
      ? 'Hosted Site BOM · revision '+published.revision+' · saved '+savedAt(published)
      : 'Checking the shared BOM…';
    try{
      const live=await readShared();
      const displayed = lastLive || published;
      if (displayed && live.revision < displayed.revision) throw new Error('Shared BOM returned an older revision');
      const changed = !displayed || live.revision !== displayed.revision || live.updatedAt !== displayed.updatedAt;
      const canEdit = Boolean(editLink && live.canEdit);
      const editAccessChanged = sharedProgressEditable !== canEdit;
      sharedProgressEditable = canEdit;
      if (canEdit) document.querySelector('.header-actions')?.append(editLink);
      else editLink?.remove();
      if (insideWorkNeovi) openProgress = canEdit ? id => {
        window.top.location.href = '/apps/site-bom/editor#' + encodeURIComponent(id);
      } : originalOpenProgress;
      if (changed) {
        data.items=live.items;
        topFolders.splice(0,topFolders.length,...[...new Set(live.items.map(i=>itemPath(i)[0]))].sort());
        sheetReferenceCounts.clear();
        for(const i of live.items)if(i.checklistSource&&i.originalLineId)
          sheetReferenceCounts.set(i.originalLineId,(sheetReferenceCounts.get(i.originalLineId)||0)+1);
        progress=sharedProgressFor(live.items);
      }
      lastLive=live;
      data.publishedRevision=live.revision;
      data.publishedAt=live.updatedAt;
      if (changed || editAccessChanged) render();
      banner.style.background='#e9f6ed';banner.style.color='#19522e';
      banner.textContent='Shared Site BOM · revision '+live.revision+' · saved '+new Date(live.updatedAt).toLocaleString();
      const tag=document.querySelector('.topline .tag');
      if(tag)tag.textContent='Monroe · shared revision '+live.revision;
      retryDelay=15000;
    }catch{
      editLink?.remove();
      if (sharedProgressEditable) {
        sharedProgressEditable=false;
        openProgress=originalOpenProgress;
        render();
      }
      banner.style.background='#fff3cd';banner.style.color='#463b15';
      const displayed=lastLive||published;
      banner.textContent=displayed
        ? 'Live connection unavailable. Showing verified revision '+displayed.revision+' · saved '+savedAt(displayed)+'. '
        : 'Live Site BOM is unavailable. Showing the published planning snapshot. ';
      const tag=document.querySelector('.topline .tag');
      if(tag)tag.textContent=displayed?'Monroe · published revision '+displayed.revision:'Monroe · planning snapshot';
      banner.append(retryButton);
      scheduleRetry();
    }finally{loading=false;lastCheck=Date.now();}
  }
  window.addEventListener('online',loadShared);
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && (retryTimer || Date.now()-lastCheck>60000))loadShared();
  });
  render();
  loadShared();
})();
