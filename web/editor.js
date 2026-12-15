(function () {
  'use strict';
  const insideWorkNeovi = location.pathname.startsWith('/apps/site-bom/content/');
  if (!insideWorkNeovi) {
    document.body.innerHTML = '<main style="max-width:680px;margin:12vh auto;padding:24px"><h1>Site BOM editing has moved to WorkNeovi</h1><p>Sign in to WorkNeovi to edit the shared Site BOM.</p><a href="index.html">View Site BOM</a></main>';
    return;
  }
  if (insideWorkNeovi) {
    const catalogLink = document.querySelector('header a[href="index.html"]');
    if (catalogLink) {
      catalogLink.href = '/apps/site-bom/public/';
      catalogLink.target = '_top';
    }
  }
  const endpoint='/api/site-bom/state';
  const $=id=>document.getElementById(id);
  let live=null,selected=null,category=null,dirty=false,saving=false,formDirty=false,jsonDirty=false,grid=null;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
  const key=path=>JSON.stringify(path);
  const pathOf=i=>Array.isArray(i.categoryPath)&&i.categoryPath.length?i.categoryPath:['Uncategorized'];
  function status(message,kind=''){$('status').textContent=message;$('status').className='status '+kind}
  function mark(){dirty=true;status('Unsaved changes. Save to update the shared website.');}
  async function readOnce(mode){
    if(!endpoint)throw new Error('The live Google Sheet is not connected yet.');
    const url=new URL(endpoint,location.origin);url.searchParams.set('mode',mode);url.searchParams.set('_',Date.now());
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);
    try{
      const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(!response.ok)throw new Error(response.status===401?'Sign in to WorkNeovi to edit the Site BOM':response.status===403?'Your WorkNeovi account cannot edit this Site BOM':'Google Sheet returned HTTP '+response.status);
      return await response.json();
    }finally{clearTimeout(timeout)}
  }
  async function getLive(mode='read'){
    let error;
    for(let attempt=0;attempt<2;attempt++){
      try{return await readOnce(mode)}catch(e){error=e}
    }
    throw new Error(error.message+' Check your connection and click Reload to try again.');
  }
  async function post(form){
    const response=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});
    if(!response.ok){
      const result=await response.json().catch(()=>null);
      throw new Error(result?.error||'Save failed (HTTP '+response.status+')');
    }
    return response.json();
  }
  function checkedNumber(id){const text=$(id).value.trim();if(!text)return null;const n=Number(text);if(!Number.isFinite(n)||n<0)throw new Error(id+' must be a nonnegative number');return n}
  function categories(){const paths=new Map();for(const c of live.categories)paths.set(key(c.path),c.path);for(const i of live.items){const path=pathOf(i);for(let n=1;n<=path.length;n++)paths.set(key(path.slice(0,n)),path.slice(0,n))}return [...paths.values()].sort((a,b)=>a.join('/').localeCompare(b.join('/')))}
  function showCategories(){
    if(!live)return;
    const q=$('categorySearch').value.trim().toLowerCase();
    const all=categories().filter(path=>!q||path.join(' / ').toLowerCase().includes(q));
    const counts=new Map();
    for(const item of live.items){
      const path=pathOf(item);
      for(let n=1;n<=path.length;n++){
        const prefix=key(path.slice(0,n));
        counts.set(prefix,(counts.get(prefix)||0)+1);
      }
    }
    $('categories').innerHTML='<button class="category'+(category===null?' active':'')+'" data-category="">All items</button>'+
      all.map(path=>{
        const pathKey=key(path);
        return '<button class="category'+(category===pathKey?' active':'')+'" data-category="'+esc(pathKey)+'" style="padding-left:'+
          (12+(path.length-1)*13)+'px">'+esc(path.at(-1))+' <small>('+(counts.get(pathKey)||0)+')</small></button>';
      }).join('');
  }
  function filtered(){const q=$('search').value.trim().toLowerCase();return live.items.filter(i=>(category===null||key(pathOf(i).slice(0,JSON.parse(category).length))===category)&&(!q||[i.description,i.lineId,i.phase,i.stage,i.checklistGroup].join(' ').toLowerCase().includes(q))).sort((a,b)=>(a.phaseOrder??999)-(b.phaseOrder??999)||(a.stageOrder??999)-(b.stageOrder??999)||(a.manualOrder??999999)-(b.manualOrder??999999)||a.description.localeCompare(b.description))}
  function showItems(){if(!live)return;const rows=filtered();$('itemCount').textContent='('+rows.length+')';$('items').innerHTML=rows.map(i=>'<button class="item'+(selected===i.lineId?' active':'')+'" data-id="'+esc(i.lineId)+'" draggable="true"><span>'+esc(i.description)+'<br><small>'+esc(i.lineId)+' · '+esc(i.unit||'EA')+'</small></span><small>'+esc(i.siteQuantity??i.listedQuantity??'—')+'</small></button>').join('')}
  function showItem(){const i=live.items.find(item=>item.lineId===selected);$('form').hidden=!i;$('editingTitle').textContent=i?i.description:'Select an item';if(!i){formDirty=false;jsonDirty=false;return}
    $('name').value=i.description||'';$('phase').value=i.phase||'';$('stage').value=i.stage||'';$('group').value=i.checklistGroup||i.system||'Materials';$('path').value=pathOf(i).join(' > ');$('quantity').value=i.siteQuantity??'';$('listed').value=i.listedQuantity??'';$('unit').value=i.unit||'';$('checked').checked=!!i.siteChecked;$('specification').value=i.specification||'';$('vendor').value=i.vendor||'';$('partNumber').value=i.partNumber||'';$('owner').value=i.owner||'';$('procurementMethod').value=i.procurementMethod||'';$('notes').value=i.itemNotes||'';$('lineNotes').value=i.lineNotes||'';$('rawJson').value=JSON.stringify(i,null,2);$('itemMeta').textContent='ID: '+i.lineId+' · original catalog: '+(i.sourceCatalogId||i.catalogId||'new site item');formDirty=false;jsonDirty=false}
  function hasDraft(){return dirty||formDirty||jsonDirty||grid?.hasDraft();}
  function syncSaveButton(){$('save').disabled=saving||!hasDraft();}
  function render(){showCategories();showItems();showItem();syncSaveButton();grid?.render()}
  function setBusy(value) {
    saving=value;
    syncSaveButton();
    $('gridEditor').inert=value;
    $('advancedEditor').inert=value;
  }
  window.addEventListener('beforeunload', event => {
    if (!hasDraft()) return;
    event.preventDefault();
    event.returnValue='';
  });
  async function reload(force=false,verified=null){
    if(saving)return;
    if(hasDraft()&&!force&&!confirm('Discard unsaved changes and reload the shared version?'))return;
    setBusy(true);
    try{
      status('Loading latest shared Site BOM…');
      const next=verified??await getLive();
      if(!Array.isArray(next.items)||!Array.isArray(next.categories)||!Number.isSafeInteger(next.revision))
        throw new Error('Invalid sheet data');
      live=next;
      dirty=false;
      formDirty=false;
      jsonDirty=false;
      if(location.hash){
        try{selected=decodeURIComponent(location.hash.slice(1));}catch{selected=null;}
      }
      if(!live.items.some(i=>i.lineId===selected))selected=null;
      if(location.hash&&selected){
        $('gridSearch').value=selected;
        $('advancedEditor').open=true;
      }
      category=null;
      grid?.reset();
      render();
      status('Revision '+live.revision+' · '+live.items.length+' items · last saved '+new Date(live.updatedAt).toLocaleString(),'success');
      refreshHistory();
    }catch(e){status(e.message,'error')}
    finally{setBusy(false);}
  }
  let historyRequest=0;
  function refreshHistory(){
    if($('revisionHistory').open)loadHistory();
  }
  async function loadHistory(){
    if(!live)return;
    const request=++historyRequest;
    try{
      const h=await getLive('history');
      if(request!==historyRequest)return;
      const activity=new Map((h.activity||[]).map(entry=>[entry.revision,entry]));
      $('history').replaceChildren(...h.revisions.slice(0,20).map(n=>{
        const row=document.createElement('p');
        const entry=activity.get(n);
        const current=n===live.revision;
        const label=entry
          ? new Date(entry.savedAt).toLocaleString()+' · '+entry.action+' · '+entry.added+' added, '+entry.updated+' updated, '+entry.removed+' removed, '+entry.categoryChanges+' category changes'
          : 'Change details unavailable for this revision';
        row.append('Revision '+n+(current?' (current)':'')+' · '+label+' ');
        if(!current){
          const button=document.createElement('button');
          button.type='button';
          button.dataset.restore=String(n);
          button.textContent='Restore';
          row.append(button);
        }
        return row;
      }));
    }catch(e){if(request===historyRequest)$('history').textContent='History unavailable: '+e.message}
  }
  $('revisionHistory').addEventListener('toggle',()=>{if($('revisionHistory').open)loadHistory();});
  function apply(){const i=live.items.find(item=>item.lineId===selected);if(!i||!formDirty)return true;const name=$('name').value.trim(),phase=$('phase').value.trim(),stage=$('stage').value.trim();if(!name||!phase||!stage)throw new Error('Name, phase, and work area are required');const path=$('path').value.split('>').map(s=>s.trim()).filter(Boolean);if(!path.length)throw new Error('Category path is required');const unit=$('unit').value.trim()||'EA';const duplicate=live.items.find(other=>other.lineId!==i.lineId&&other.description.trim().toLowerCase()===name.toLowerCase()&&other.unit===unit&&key(pathOf(other))===key(path));if(duplicate&&!confirm('A similar item already exists ('+duplicate.lineId+'). Save this second item anyway?'))return false;const peer=live.items.find(other=>other.lineId!==i.lineId&&other.phase===phase&&other.stage===stage);const phasePeer=live.items.find(other=>other.lineId!==i.lineId&&other.phase===phase);Object.assign(i,{description:name,phase,stage,phaseOrder:peer?.phaseOrder??phasePeer?.phaseOrder??99,stageOrder:peer?.stageOrder??99,checklistGroup:$('group').value.trim()||'Materials',categoryPath:path,siteQuantity:checkedNumber('quantity'),listedQuantity:checkedNumber('listed'),unit,siteChecked:$('checked').checked,specification:$('specification').value,vendor:$('vendor').value,partNumber:$('partNumber').value,owner:$('owner').value,procurementMethod:$('procurementMethod').value,itemNotes:$('notes').value,lineNotes:$('lineNotes').value});i.manualOrder??=live.items.length;formDirty=false;mark();render();return true}
  function applyJson(){const next=JSON.parse($('rawJson').value),index=live.items.findIndex(i=>i.lineId===selected);if(index<0||!next||typeof next!=='object'||Array.isArray(next)||next.lineId!==selected||!String(next.description||'').trim())throw new Error('Keep the same item ID and provide a name');live.items[index]=next;jsonDirty=false;mark();render();return true}
  function commitDraft(){if(!live)throw new Error('Reload the shared BOM before editing.');if(formDirty&&jsonDirty)throw new Error('Both the item form and JSON were edited. Apply one before saving or switching items.');if(jsonDirty)return applyJson();return apply()}
  function safely(action){try{if(commitDraft()!==false)action()}catch(e){status(e.message,'error')}}
  function addItem(){const id='SITE-'+crypto.randomUUID().split('-')[0].toUpperCase();const path=category?JSON.parse(category):['Materials'];const base=live.items.filter(i=>key(pathOf(i))===key(path)).at(-1);const item={lineId:id,itemId:id,catalogId:id,description:'New item',phase:base?.phase||'Foundation',stage:base?.stage||'New work area',phaseOrder:base?.phaseOrder??99,stageOrder:base?.stageOrder??99,checklistGroup:base?.checklistGroup||'Materials',categoryPath:path,unit:'EA',siteQuantity:null,listedQuantity:null,siteChecked:false,itemNotes:'',manualOrder:live.items.length,createdBySite:true};live.items.push(item);selected=id;mark();render();$('name').focus()}
  function addCategory(){const name=prompt('New category name');if(!name?.trim())return;const parent=category?JSON.parse(category):[];const path=[...parent,name.trim()];if(categories().some(c=>key(c)===key(path))){status('Category already exists','error');return}live.categories.push({path,manualOrder:live.categories.length});category=key(path);mark();render()}
  function renameCategory(){if(!category)return;const path=JSON.parse(category),name=prompt('New category name',path.at(-1));if(!name?.trim()||name.trim()===path.at(-1))return;const next=[...path.slice(0,-1),name.trim()];const moved=live.categories.filter(c=>key(c.path.slice(0,path.length))===category);const proposed=new Set(moved.map(c=>key([...next,...c.path.slice(path.length)])));if(categories().some(c=>key(c)===key(next))||proposed.size!==moved.length||live.categories.some(c=>key(c.path.slice(0,path.length))!==category&&proposed.has(key(c.path)))){status('Category already exists','error');return}for(const c of moved)c.path=[...next,...c.path.slice(path.length)];for(const i of live.items)if(key(pathOf(i).slice(0,path.length))===category)i.categoryPath=[...next,...pathOf(i).slice(path.length)];category=key(next);mark();render()}
  function removeCategory(){if(!category)return;const path=JSON.parse(category);if(!confirm('Remove '+path.join(' / ')+'? Items in it will move to the parent category.'))return;const parent=path.slice(0,-1);for(const i of live.items)if(key(pathOf(i).slice(0,path.length))===category)i.categoryPath=[...(parent.length?parent:['Uncategorized']),...pathOf(i).slice(path.length)];live.categories=live.categories.filter(c=>key(c.path.slice(0,path.length))!==category);category=parent.length?key(parent):null;mark();render()}
  async function save(){if(saving)return;try{if(grid?.commit()===false||commitDraft()===false)return}catch(e){status(e.message,'error');return}if(!dirty)return;setBusy(true);render();status('Saving to Google Sheet…');const nonce=crypto.randomUUID().replaceAll('-','');const expected=live.revision+1;try{
    await post({action:'save',revision:live.revision,nonce,payload:{items:live.items,categories:live.categories}});
    const latest=await getLive();
    if(latest.nonce===nonce&&latest.revision===expected){live=latest;dirty=false;grid?.reset();status('Saved revision '+latest.revision+' under your WorkNeovi account.','success');refreshHistory();return}
    throw new Error('Save was not confirmed. Reload to check the shared revision.');
  }catch(e){status(e.message,'error')}finally{setBusy(false);render()}}
  async function restore(revision){
    if(saving||!live)return;
    if(hasDraft()&&!confirm('Discard your unsaved changes and restore an earlier revision?'))return;
    if(!confirm('Restore revision '+revision+' as a new shared version?'))return;
    const nonce=crypto.randomUUID().replaceAll('-','');
    setBusy(true);
    try{
      await post({action:'restore',revision:live.revision,targetRevision:revision,nonce});
      const next=await getLive();
      if(next.nonce!==nonce)throw new Error('Restore not confirmed; reload to check the shared revision.');
      setBusy(false);
      await reload(true,next);
    }catch(e){status(e.message,'error')}
    finally{setBusy(false);}
  }
  grid=window.createSiteBomGrid({getLive:()=>live,commitDraft,mark,renderAll:render,status,syncSaveButton});
  $('gridReload').onclick=()=>reload();
  $('categories').onclick=e=>{const b=e.target.closest('[data-category]');if(b)safely(()=>{category=b.dataset.category||null;render()})};
  $('items').onclick=e=>{const b=e.target.closest('[data-id]');if(b)safely(()=>{selected=b.dataset.id;render()})};
  $('items').ondragstart=e=>{const b=e.target.closest('[data-id]');if(b){e.dataTransfer.setData('text/plain',b.dataset.id);b.classList.add('dragging')}};
  $('categories').ondragover=e=>{if(e.target.closest('[data-category]'))e.preventDefault()};
  $('categories').ondrop=e=>{e.preventDefault();safely(()=>{const target=e.target.closest('[data-category]'),from=e.dataTransfer.getData('text/plain');if(!target?.dataset.category||!from)return;const drag=live.items.find(i=>i.lineId===from);if(!drag)return;const path=JSON.parse(target.dataset.category),peer=live.items.find(i=>i.lineId!==from&&key(pathOf(i))===key(path));drag.categoryPath=path;if(peer){drag.phase=peer.phase;drag.stage=peer.stage;drag.phaseOrder=peer.phaseOrder;drag.stageOrder=peer.stageOrder;drag.checklistGroup=peer.checklistGroup}drag.manualOrder=Math.max(0,...live.items.map(i=>i.manualOrder||0))+1;mark();render()})};
  $('items').ondragover=e=>{if(e.target.closest('[data-id]'))e.preventDefault()};
  $('items').ondrop=e=>{e.preventDefault();safely(()=>{const target=e.target.closest('[data-id]'),from=e.dataTransfer.getData('text/plain');if(!target||!from||from===target.dataset.id)return;const drag=live.items.find(i=>i.lineId===from),dest=live.items.find(i=>i.lineId===target.dataset.id);if(!drag||!dest)return;const ordered=[...live.items].sort((a,b)=>(a.phaseOrder??999)-(b.phaseOrder??999)||(a.stageOrder??999)-(b.stageOrder??999)||(a.manualOrder??999999)-(b.manualOrder??999999)||a.description.localeCompare(b.description)).filter(i=>i.lineId!==from);drag.phase=dest.phase;drag.stage=dest.stage;drag.phaseOrder=dest.phaseOrder;drag.stageOrder=dest.stageOrder;drag.categoryPath=[...pathOf(dest)];drag.checklistGroup=dest.checklistGroup;ordered.splice(ordered.findIndex(i=>i.lineId===dest.lineId),0,drag);ordered.forEach((i,n)=>i.manualOrder=n);mark();render()})};
  $('apply').onclick=()=>{try{if(jsonDirty)throw new Error('Apply or discard the JSON changes first.');apply()}catch(e){status(e.message,'error')}};
  $('applyJson').onclick=()=>{try{if(formDirty)throw new Error('Apply the item form changes first.');applyJson()}catch(e){status(e.message,'error')}};
  $('removeItem').onclick=()=>{const i=live.items.find(i=>i.lineId===selected);if(i&&confirm('Remove '+i.description+'? The previous revision can be restored.')){live.items=live.items.filter(row=>row.lineId!==selected);selected=null;mark();render()}};
  $('addItem').onclick=()=>safely(addItem);$('addCategory').onclick=()=>safely(addCategory);$('renameCategory').onclick=()=>safely(renameCategory);$('removeCategory').onclick=()=>safely(removeCategory);
  $('form').addEventListener('input',e=>{if(e.target.id==='rawJson')jsonDirty=true;else formDirty=true;$('save').disabled=false;status('Unsaved item changes. Save to update the shared website.');});
  $('search').oninput=showItems;$('categorySearch').oninput=showCategories;$('reload').onclick=()=>reload();$('save').onclick=save;
  $('history').onclick=e=>{const b=e.target.closest('[data-restore]');if(b)restore(Number(b.dataset.restore))};
  reload(true);
})();
