const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (name,cls='') => '<svg aria-hidden="true" class="'+cls+'"><use href="#i-'+name+'"/></svg>';
const tag = (type,text) => '<span class="'+type+'">'+icon(type==='pickup'?'warning':type)+text+'</span>';
const CHAPTERS = ['Opening','Just Like Paradise','Paradise Lost','Tits Ass Drug Money','Vice City, Baby','Top of the World, Ma'];
const chapterLabel = i => i===0 ? 'Prologue' : 'Chapter '+i;
const byId = new Map([...GUIDE,...PLACES].map(r=>[r.id,r]));
const allowed = new Set(byId.keys());
const opened = new Set();
const done = new Set();
let chapter = 1, view = 'missions', filter = 'all', ultimate = false, db = null, backup = null;
let toastTimer, revision=0;
const included = r => ultimate || !r.ultimate;
const selected = () => GUIDE.filter(included);
const isMissable = r => r.missable;
function toast(message) {
  $('toast').textContent=message;
  $('toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
function storageStatus(ok) {
  $('storage').classList.toggle('warn',!ok);
  $('storage').innerHTML=icon(ok?'saved':'warning')+'<span>'+(ok?'Saved locally':'Session only')+'</span>';
  $('storage').title= ok ? 'Saved on this device · Open backups' : 'Changes are temporary · Export a backup';
  $('alert').hidden=ok;
  $('alert').textContent=ok?'':'Local storage is unavailable. Progress is temporary. Export a backup in Settings before closing this page.';
  $('save-note').textContent=ok ?
    'Saved in this browser on this device. Export before moving this file, switching browsers or clearing site data. To use another device, copy the HTML file and import your backup there.' :
    'This browser could not save to IndexedDB. Export your progress before closing the page and import it next time.';
}
function storageFailed() {
  db?.close();db=null;storageStatus(false);
}
function openStorage() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('gta-vi-offline-checklist',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('progress');
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>{
      req.onsuccess=()=>req.result.close();
      reject(new Error('Storage unavailable'));
    };
    req.onsuccess=()=>resolve(req.result);
  });
}
function transaction(mode,work) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('progress',mode);
    let result;
    try { result=work(tx.objectStore('progress')); }
    catch(error) { tx.abort(); reject(error); return; }
    tx.oncomplete=()=>resolve(result?.result);
    tx.onabort=()=>reject(tx.error);
  });
}
async function loadProgress() {
  const startRevision=revision;
  const keys=await transaction('readonly',store=>store.getAllKeys());
  if(startRevision!==revision)return false;
  const saved=keys.filter(key=>allowed.has(key));
  if(ultimate===keys.includes('edition')&&done.size===saved.length&&saved.every(id=>done.has(id)))return false;
  done.clear();
  for(const key of saved)done.add(key);
  ultimate=keys.includes('edition');
  return true;
}
function persist(work) {
  revision++;
  if(!db) return;
  transaction('readwrite',work).catch(storageFailed);
}
function mark(id,checked) {
  if(!allowed.has(id)) return;
  if(checked) done.add(id); else done.delete(id);
  persist(store=>checked?store.put(true,id):store.delete(id));
  if(view==='map') { refreshPin(id);return; }
  const row=byId.get(id);
  renderMissions('check-'+id);
  if(checked) {
    const n=checkpoints(selected(),done).get(id)?.length;
    if(n) toast(n+' unchecked '+(n===1?'reminder':'reminders')+' for '+row.title+'. Check Missables before continuing.');
  }
}
function checkbox(r) {
  return '<label class="box"><input type="checkbox" id="check-'+r.id+'" data-id="'+r.id+'" aria-label="Complete '+esc(r.title)+'" '+(done.has(r.id)?'checked':'')+'>'+icon('check')+'</label>';
}
function spoilerButton(r) {
  return '<button class="spoiler" data-spoiler="'+r.id+'" aria-controls="details-'+r.id+'" aria-expanded="'+opened.has(r.id)+'" aria-label="Spoiler details for '+esc(r.title)+'">'+icon('hide')+'Spoiler'+icon('down')+'</button>';
}
function showStats(rows) {
  const {count,total,percent}=tally(rows,done);
  const display=count>0&&count*100<total?(100*count/total).toFixed(1):percent;
  $('percent').innerHTML=display+'<small>%</small>';
  $('completed').textContent=count+' of '+total+' completed';
  $('overall').max=total || 1;$('overall').value=count;
  $('totals').innerHTML=[['story','Story',r=>r.type==='story'],['side','Side',r=>r.type==='side'],['pickup','Missables',isMissable]].map(([cls,title,pick])=>{
    const t=tally(rows.filter(pick),done);
    return tag(cls,title+' <b>'+t.count+'/'+t.total+'</b>');
  }).join('');
}
function showChapters(rows) {
  const searching=normalize($('query').value);
  $('chapters').innerHTML=CHAPTERS.map((name,i)=>{
    const {count,total}=tally(rows.filter(r=>r.chapter===i),done);
    return '<button class="choice" data-chapter="'+i+'" aria-pressed="'+(view==='missions'&&!searching&&i===chapter)+'" aria-label="'+chapterLabel(i)+', '+count+' of '+total+' completed">'+
      '<span class="thumb" style="--x:'+(i%2*100)+'%;--y:'+Math.floor(i/2)*50+'%"></span><span class="chapter-copy"><span class="chapter-label"><strong>'+chapterLabel(i)+'</strong><small>'+count+' / '+total+'</small></span><progress aria-label="'+chapterLabel(i)+'" max="'+total+'" value="'+count+'"></progress></span></button>';
  }).join('');
}
function placeButton(id,index,p) {
  return p[1]===null ? '<p class="unmapped">'+esc(p[0])+'</p>' :
    '<button class="place-btn" data-location="'+id+'" data-index="'+index+'">'+icon('pin')+esc(p[0])+' · View map</button>';
}
function walkthrough(r) {
  const [objective,...steps]=r.details;
  const intel=r.intel?.map((t,i)=>'<div class="intel"><strong>'+esc(t.name)+'</strong>'+esc(t.access)+'<br>'+placeButton(r.id,i,t.point)+'</div>').join('');
  return '<div class="time-note">'+icon('clock')+esc(r.when)+'</div><p>'+esc(objective)+'</p>'+placeButton(r.id,-1,r.point)+
    '<h3>Walkthrough</h3><ol>'+steps.map(text=>'<li>'+esc(text)+'</li>').join('')+'</ol>'+
    (intel?'<h3>Locations &amp; access</h3>'+intel:'');
}
function missionRow(r,warnings) {
  let meta=r.type==='pickup' ? tag('pickup','Missable') : tag(r.type,r.type==='story'?'Story mission':'Side mission');
  if(r.missable && r.type!=='pickup') meta+=tag('pickup','Missable');
  if(r.cutoff) meta+=tag('pickup','Point of no return');
  const attention=warnings.get(r.id);
  const message=attention?attention.length+' unchecked '+(attention.length===1?'reminder':'reminders'):'';
  if(attention&&!r.cutoff)meta+='<button class="reminder-link" data-reminders="'+r.id+'">'+icon('warning')+message+icon('down')+'</button>';
  if(r.type!=='story'||r.missable||r.cutoff) meta+='<span class="time">'+esc(r.when)+'</span>';
  const warning=attention&&r.cutoff?'<button class="notice" data-reminders="'+r.id+'">'+icon('warning')+'Review '+message+' before continuing'+icon('down')+'</button>':'';
  return '<article class="mission'+(done.has(r.id)?' done':'')+'" id="row-'+r.id+'"><div class="row-head">'+checkbox(r)+
    '<div class="row-info"><label class="row-title" for="check-'+r.id+'">'+esc(r.title)+'</label><div class="meta">'+meta+'</div></div>'+
    spoilerButton(r)+'</div>'+warning+'<div class="walk" id="details-'+r.id+'" '+(opened.has(r.id)?'':'hidden')+'>'+(opened.has(r.id)?walkthrough(r):'')+'</div></article>';
}
let reminderFor=null;
function renderMissions(focusId) {
  const rows=selected(), search=normalize($('query').value), globalView=view==='missables'||!!search, alerts=checkpoints(rows,done);
  showStats(rows);showChapters(rows);
  $('ultimate').checked=ultimate;
  const source=rows.filter(r=>(globalView||r.chapter===chapter)&&(view!=='missables'||r.missable)&&(!search||normalize(r.title).includes(search)));
  const base=reminderFor?source.filter(r=>r.before===reminderFor):source;
  $('chapter-title').textContent=search?'Search results':view==='missables'?'Missables':chapterLabel(chapter);
  $('chapter-name').textContent=reminderFor?'For '+byId.get(reminderFor).title:globalView?base.length+' across all chapters':CHAPTERS[chapter];
  const options=[['all','All',''],['story','Story','story'],['side','Side missions','side'],view==='missables'?['pickup','Pickups','warning']:['miss','Missable','warning']];
  $('filters').innerHTML=options.map(([id,text,pic])=>'<button class="chip" data-filter="'+id+'" aria-pressed="'+(filter===id)+'">'+(pic?icon(pic,pic):'')+text+'</button>').join('');
  const list=base.filter(r=>(!$('hide-done').checked||!done.has(r.id))&&(filter==='all'||(filter==='miss'?r.missable:filter===r.type)));
  $('reminder').innerHTML=reminderFor?'<button class="notice" data-return="'+reminderFor+'">'+icon('list')+'Return to '+esc(byId.get(reminderFor).title)+'</button>':
    view==='missables'&&!search?'<p class="map-note">Do hourglass tasks as soon as they appear. Save in a separate slot before a cutoff. Some windows are estimates or depend on earlier choices.</p>':'';
  let last=-1;
  $('rows').innerHTML=list.map(r=>{
    const heading=globalView&&last!==r.chapter ? '<h3 class="group-title">'+chapterLabel(r.chapter)+'</h3>':'';
    last=r.chapter;
    return heading+missionRow(r,alerts);
  }).join('') || '<div class="empty"><h3>No matching missions</h3><p>Try a different title or show all missions.</p><button class="plain" data-clear="1">Clear filters</button></div>';
  if(focusId) $(focusId)?.focus({preventScroll:true});
}
function changeView(next,requestedChapter) {
  view=next;opened.clear();filter='all';reminderFor=null;
  $('query').value='';
  if(requestedChapter!==undefined) chapter=requestedChapter;
  for(const b of document.querySelectorAll('nav button')){
    if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  $('missions').hidden=view==='map';$('atlas').hidden=view!=='map';
  if(view==='map') showAtlas();else renderMissions();
}
function resetFilters(){
  filter='all';opened.clear();reminderFor=null;$('hide-done').checked=false;$('query').value='';renderMissions();
}
function bindUI() {
  document.addEventListener('change',e=>{
    if(e.target.matches('input[data-id]'))mark(e.target.dataset.id,e.target.checked);
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const a=b.dataset;
    if(a.view) changeView(a.view);
    else if(a.chapter!==undefined){
      changeView('missions',Number(a.chapter));
      const active=document.querySelector('[data-chapter="'+chapter+'"]');
      active.focus({preventScroll:true});
      if(innerWidth<=830) active.scrollIntoView({block:'nearest',inline:'center'});
      if($('missions').getBoundingClientRect().top<0) $('missions').scrollIntoView();
    }else if(a.filter){
      filter=a.filter;opened.clear();renderMissions();document.querySelector('[data-filter="'+filter+'"]').focus({preventScroll:true});
    }else if(a.clear)resetFilters();
    else if(a.reminders){
      changeView('missables');reminderFor=a.reminders;renderMissions();$('missions').scrollIntoView({block:'start'});
      $('reminder').firstElementChild.focus({preventScroll:true});
    }else if(a.return){
      $('hide-done').checked=false;
      changeView('missions',byId.get(a.return).chapter);
      $('row-'+a.return).scrollIntoView({block:'center'});
      $('check-'+a.return).focus({preventScroll:true});
    }else if(a.spoiler){
      const id=a.spoiler;
      if(opened.has(id))opened.delete(id);else opened.add(id);
      if(view==='map'){ togglePin(id);return; }
      const top=b.getBoundingClientRect().top;
      renderMissions();
      const next=document.querySelector('[data-spoiler="'+id+'"]');
      if(next){next.focus({preventScroll:true});window.scrollBy(0,next.getBoundingClientRect().top-top);}
    }else if(a.location){
      const r=byId.get(a.location), p=+a.index===-1?r.point:r.intel[+a.index].point;
      $('location-title').textContent=r.title;
      $('location').showModal();missionMap(p);
    }else if(b.matches('.close')) b.closest('dialog').close();
  });
  $('query').oninput=()=>{filter='all';opened.clear();reminderFor=null;renderMissions()};
  $('hide-done').onchange=()=>renderMissions();
  $('resume').onclick=()=>changeView('missions');
  $('settings').onclick=$('storage').onclick=()=>{
    $('restore').hidden=true;$('backup-status').textContent='';$('prefs').showModal();
  };
  $('about').onclick=$('info').onclick=()=>$('notes').showModal();
  $('ultimate').onchange=()=>{
    ultimate=$('ultimate').checked;persist(s=>ultimate?s.put(true,'edition'):s.delete('edition'));renderMissions();
    if(view==='map')showAtlas();
  };
  document.addEventListener('keydown',e=>{
    if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!e.target.matches('input,select,textarea')){
      e.preventDefault();$(view==='map'?'map-search':'query').focus();
    }
  });
  $('export').onclick=()=>{
    const blob=new Blob([JSON.stringify({format:'vi-tracker',version:1,ultimate,done:[...done],savedAt:new Date().toISOString()},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download='GTA-VI-progress-'+new Date().toISOString().slice(0,10)+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
  };
  $('import').onclick=()=>$('upload').click();
  $('upload').onchange=async()=>{
    const f=$('upload').files[0];$('upload').value='';if(!f)return;
    $('restore').hidden=true;backup=null;
    try{
      if(f.size>1000000)throw new Error('This file is too large to be a tracker backup.');
      backup=validateBackup(JSON.parse(await f.text()),allowed);
      $('backup-status').textContent='';
      $('restore-note').textContent='Replace the current '+done.size+' check marks with '+backup.done.length+' from this backup? This also restores the edition setting.';
      $('restore').hidden=false;
    }catch(error){$('backup-status').textContent=error instanceof SyntaxError?'The selected file is not a JSON backup.':error.message}
  };
  $('cancel').onclick=()=>{backup=null;$('restore').hidden=true};
  $('apply').onclick=async()=>{
    if(!backup)return;
    const copy=backup;backup=null;$('restore').hidden=true;
    try{
      if(db)await transaction('readwrite',s=>{s.clear();if(copy.ultimate)s.put(true,'edition');for(const id of copy.done)s.put(true,id)});
      revision++;
      done.clear();for(const id of copy.done)done.add(id);
      ultimate=copy.ultimate;opened.clear();renderMissions();
      if(view==='map')showAtlas();
      $('backup-status').textContent='Backup restored.'+(db?'':' Export before closing this page.');
    }catch{$('backup-status').textContent='The import failed. Your previous progress is unchanged.'}
  };
  bindAtlas();
}
async function start(){
  try{
    db=await openStorage();db.onversionchange=db.onclose=storageFailed;
    await loadProgress();storageStatus(true);
  }catch{storageFailed()}
  const next=selected().find(r=>r.chapter>0&&r.type==='story'&&!done.has(r.id));
  chapter=next?.chapter||1;
  bindUI();renderMissions();
  document.addEventListener('visibilitychange',async()=>{
    if(document.visibilityState!=='visible'||!db)return;
    try{
      if(await loadProgress()){renderMissions();if(view==='map')showAtlas()}
    }catch{storageFailed()}
  });
}
start();
