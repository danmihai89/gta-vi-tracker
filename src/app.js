const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (name,cls='') => '<svg aria-hidden="true" class="'+cls+'"><use href="#i-'+name+'"/></svg>';
const tag = (type,text) => '<span class="'+type+'">'+icon(type==='pickup'?'warning':type)+text+'</span>';
const CHAPTERS = ['Opening','Just Like Paradise','Paradise Lost','Tits Ass Drug Money','Vice City, Baby','Top of the World, Ma'];
const chapterLabel = i => i===0 ? 'Prologue' : 'Chapter '+i;
const byId = new Map([...GUIDE,...PLACES].map(r=>[r.id,r]));
const allowed = new Set(byId.keys());
for(const p of ITEMS)byId.set(p.id,p);
const opened = new Set();
const missIds = new Set(GUIDE.filter(r=>r.missable).map(r=>r.id));
let chapter, view = 'missions', filter = 'all';
let toastTimer;
const included = r => ultimate || !r.ultimate;
const selected = () => GUIDE.filter(included);
const isMissable = r => r.missable;
function toast(message) {
  $('toast').textContent=message;
  $('toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').hidden=true,3200);
}
function mark(id,checked,additional=[]) {
  if(byId.get(id)?.type==='collectible'){
    if(saveRecord('found',id,checked||null)===false)return;
    refreshPin(id);return;
  }
  if(!allowed.has(id))return;
  // The target stays first for history. Its entire review is one undoable edit.
  const edits=[];
  for(const key of [id,...additional]){
    edits.push([runKey(activeRun,key),checked||null]);
    if(missIds.has(key))edits.push([runKey(activeRun,'@review/'+key),null]);
  }
  if(persist(edits)===false)return;
  if(view==='map'){if(isMission(id))renderMissions();refreshPin(id);return}
  const reminders=checked && route.alerts.get(id);
  renderMissions('check-'+id);
  if(additional.length){
    toast((additional.length+1)+' entries completed. Undo in Tracker → History.');
  }else if(reminders?.length && reminders.every(r=>r.window==='during')){
    toast('Check Missables for '+reminders.length+' unchecked '+(reminders.length===1?'pickup':'pickups')+' during '+byId.get(id).title+'.');
  }
}
function checkbox(r) {
  return '<label class="box"><input type="checkbox" id="check-'+r.id+'" data-id="'+r.id+'" aria-label="Complete '+esc(r.title)+'" '+(done.has(r.id)?'checked':'')+'>'+icon('check')+'</label>';
}
function spoilerButton(r,prefix='details-') {
  return '<button class="spoiler" data-spoiler="'+r.id+'" aria-controls="'+prefix+r.id+'" aria-expanded="'+opened.has(r.id)+'" aria-label="Spoiler details for '+esc(r.title)+'">'+icon('hide')+'Spoiler'+icon('down')+'</button>';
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
    (intel?'<h3>Locations &amp; access</h3>'+intel:'')+relatedPins(r.id);
}
function missionRow(r,warnings) {
  let meta=r.type==='pickup' ? tag('pickup','Missable') : tag(r.type,r.type==='story'?'Story mission':'Side mission');
  if(r.missable && r.type!=='pickup' && view!=='missables')meta+=tag('pickup','Missable');
  if(r.missable&&!done.has(r.id)){
    if(r.type==='pickup'&&view==='missables')meta=tag('pickup','Pickup / reminder');
    const state=route.states.get(r.id);
    meta+=statusButton(r);
    if(state.estimated&&state.status!=='missed')meta+='<span class="estimate">Estimated window</span>';
    if(state.status==='missed'&&!state.confirmed)meta+='<span class="reason">'+esc(stateReason(r,state))+'</span>';
  }
  if(r.cutoff) meta+=tag('pickup','Point of no return');
  const attention=warnings.get(r.id);
  const message=attention?attention.length+' unchecked '+(attention.length===1?'reminder':'reminders'):'';
  if(attention&&!r.cutoff)meta+='<button class="reminder-link" data-reminders="'+r.id+'">'+icon('warning')+message+icon('down')+'</button>';
  if(r.type!=='story'||r.missable||r.cutoff) meta+='<span class="time">'+esc(r.when)+'</span>';
  const warning=attention&&r.cutoff?'<button class="notice" data-reminders="'+r.id+'">'+icon('warning')+'Review '+message+' before continuing'+icon('down')+'</button>':'';
  return '<article class="mission'+(done.has(r.id)?' done':'')+'" id="row-'+r.id+'"><div class="row-head">'+checkbox(r)+
    '<div class="row-info"><label class="row-title" for="check-'+r.id+'">'+esc(r.title)+'</label><div class="meta">'+meta+'</div></div>'+
    bookmarkButton(r)+spoilerButton(r)+entryButton(r)+'</div>'+warning+'<div class="walk" id="details-'+r.id+'" '+(opened.has(r.id)?'':'hidden')+'>'+(opened.has(r.id)?walkthrough(r):'')+'</div></article>';
}
let reminderFor=null;
// Keep keyboard users at the same position if an edit removes a filtered row.
function rowFocus(list,selector,origin,fallback){
  const index=[...list.querySelectorAll(selector)].indexOf(origin);
  return ()=>{
    const buttons=list.querySelectorAll(selector);
    const next=buttons[Math.min(Math.max(0,index),buttons.length-1)]||fallback();
    next?.focus();
  };
}
function renderMissions(focusId) {
  const fallback=focusId&&rowFocus($('rows'),'input[data-id]',$(focusId),()=>$('rows').querySelector('[data-clear]')||$('query'));
  const rows=selected(), search=normalize($('query').value), globalView=view==='missables'||!!search;
  route=planRoute(rows,done,review);
  const alerts=route.alerts;
  showStats(rows);showChapters(rows);updateJourney();
  $('ultimate').checked=ultimate;
  const source=rows.filter(r=>(globalView||r.chapter===chapter)&&(view!=='missables'||r.missable)&&(!search||normalize(r.title).includes(search)));
  statusFilters(source);
  let base=source;
  if(reminderFor)base=alerts.get(reminderFor)||[];
  else if(reportFilter)base=reportFor(source,done,route.states)[reportFilter];
  else if(statusFilter!=='all')base=source.filter(r=>route.states.get(r.id)?.status===statusFilter);
  $('chapter-title').textContent=search?'Search results':view==='missables'?'Missables':chapterLabel(chapter);
  $('chapter-name').textContent=reminderFor?'For '+byId.get(reminderFor).title:globalView?base.length+' across all chapters':CHAPTERS[chapter];
  const options=[['all','All',''],['story','Story','story'],['side','Side missions','side'],view==='missables'?['pickup','Pickups','warning']:['miss','Missable','warning']];
  $('filters').innerHTML=options.map(([id,text,pic])=>'<button class="chip" data-filter="'+id+'" aria-pressed="'+(filter===id)+'">'+(pic?icon(pic,pic):'')+text+'</button>').join('');
  const list=base.filter(r=>(!$('hide-done').checked||!done.has(r.id))&&(filter==='all'||(filter==='miss'?r.missable:filter===r.type)));
  $('reminder').innerHTML=reportFilter?'<button class="notice" data-clear="1">'+icon('close')+(reportFilter==='remaining'?'Remaining':statusNames[reportFilter])+' in '+chapterLabel(chapter)+' · Clear</button>':reminderFor?'<button class="notice" data-return="'+reminderFor+'">'+icon('list')+'Return to '+esc(byId.get(reminderFor).title)+'</button>':
    view==='missables'?'<p class="map-note">'+(statusFilter==='missed'?'Possible misses are based on checked deadlines. Select a status to confirm or correct it.':statusFilter==='completed'?'Uncheck an entry to resume tracking it.':'Availability is estimated from your story progress. Select a status to correct it. Check calls and timers in-game.')+'</p>':'';
  const reviewed=reminderFor&&!base.length;
  const emptyTitle=reviewed?'All reminders reviewed':reminderFor?'No matching reminders':
    statusFilter==='missed'&&!base.length&&!search?'No missed items flagged':'No matching missions';
  let last=-1;
  $('rows').innerHTML=list.map(r=>{
    const heading=globalView&&last!==r.chapter ? '<h3 class="group-title">'+chapterLabel(r.chapter)+'</h3>':'';
    last=r.chapter;
    return heading+missionRow(r,alerts);
  }).join('') || '<div class="empty"><h3>'+emptyTitle+'</h3><p>'+(reviewed?'You can return to the mission.':'Adjust the filters or check another status.')+'</p><button class="plain" data-clear="1">Clear filters</button></div>';
  if(focusId){
    if($(focusId))$(focusId).focus({preventScroll:true});
    else fallback();
  }
}
// Keep the file path (and its local saves) stable. Only navigation belongs in the fragment.
function updateViewURL(replace=false){
  const params=new URLSearchParams();
  let path;
  if(view==='map'){
    path='map/'+mapMode;
    for(const key of mapFields){
      const field=$(key);
      if(field.value&&field.value!==field.options?.[0].value)params.set(key,field.value);
    }
    if($('hide-pins').checked)params.set('hide','1');
    if(selectedPin&&selectedPin!==shownPins[0]?.id)params.set('pin',selectedPin);
  }else if(view==='tools'){
    path='tracker/'+tool;
    for(const [key,value] of Object.entries(filters))if(value)params.set(key,value);
    params.sort();
  }else{
    path=view+'/'+(view==='missions'?chapter:statusFilter);
    if(filter!=='all')params.set('type',filter);
    if(reportFilter)params.set('report',reportFilter);
    if(reminderFor)params.set('for',reminderFor);
    if($('query').value)params.set('q',$('query').value);
    if($('hide-done').checked)params.set('hide','1');
  }
  const hash='#'+path+(params.size?'?'+params:'');
  if(hash===location.hash)return;
  if(replace)history.replaceState(null,'',hash);
  else history.pushState(null,'',hash);
}
function restoreViewURL(){
  const [path,query]=location.hash.slice(1).split('?');
  const [section,sub]=path.split('/');
  const params=new URLSearchParams(query);
  const state={fromURL:true};
  const hasOption=(field,value)=>[...field.options].some(o=>o.value===value);
  if(section==='map'){
    setupMap(Object.hasOwn(mapLabels,sub)?sub:'heists');
    for(const key of mapFields){
      const field=$(key),value=params.get(key);
      if(value&&!field.hidden&&!field.parentElement.hidden&&(!field.options||hasOption(field,value)))field.value=value;
    }
    $('hide-pins').checked=params.get('hide')==='1';
    selectedPin=params.get('pin');
    changeView('map',state);
    if(selectedPin&&selectedPin===params.get('pin'))revealPinRow(selectedPin);
  }else if(section==='tracker'){
    tool=Object.hasOwn(toolNames,sub)?sub:'goals';filters={};
    changeView('tools',state);
    // Validate against the options for this playthrough. Platform is a saved preference.
    for(const field of $('tool-body').querySelectorAll('[data-refine]')){
      const key=field.dataset.refine,value=params.get(key);
      if(key!=='platform'&&value&&hasOption(field,value))filters[key]=value;
    }
    if(Object.keys(filters).length)showTools();
  }else{
    const missables=section==='missables';
    if(missables){
      if(Object.hasOwn(statusNames,sub))state.statusFilter=sub;
      const id=params.get('for');
      if(isMission(id)&&included(byId.get(id))&&GUIDE.some(r=>r.before===id))state.reminderFor=id;
    }else{
      state.chapter=section==='missions'&&/^\d+$/.test(sub)&&Number(sub)<CHAPTERS.length?Number(sub):resumeChapter();
      const report=params.get('report');
      if(['remaining','completed','missed'].includes(report))state.reportFilter=report;
    }
    const type=params.get('type');
    if(['story','side',missables?'pickup':'miss'].includes(type))state.filter=type;
    state.hide=state.statusFilter!=='completed'&&params.get('hide')==='1';
    state.query=params.get('q')||'';
    changeView(missables?'missables':'missions',state);
  }
  updateViewURL(true);
}
function changeView(next,state={}) {
  if(!state.linked)clearTrail();
  if(view==='map')leaveAtlas();
  $('tool-body').replaceChildren();
  view=next;opened.clear();
  filter=state.filter||'all';reminderFor=state.reminderFor||null;
  statusFilter=state.statusFilter||'all';reportFilter=state.reportFilter||null;
  $('journey').hidden=view==='map'||view==='tools';
  $('workspace').hidden=view!=='tools';
  document.querySelector('.hero').hidden=$('journey').hidden;
  $('query').value=state.query||'';
  if(state.hide!==undefined)$('hide-done').checked=state.hide;
  chapter=state.chapter??chapter??resumeChapter();
  for(const b of document.querySelectorAll('nav button')){
    if(b.dataset.view===view)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  $('missions').hidden=$('journey').hidden;$('atlas').hidden=view!=='map';
  // Direct links to Map and Tracker also need the run label, edition and planner state.
  if(!route||!$('missions').hidden)renderMissions();
  if(view==='map')showAtlas();
  else if(view==='tools')showTools();
  else if(view==='missions'&&innerWidth<=830){
    const strip=$('chapters'),active=strip.children[chapter];
    strip.scrollLeft=active.offsetLeft-strip.offsetLeft-(strip.clientWidth-active.offsetWidth)/2;
  }
  if(!state.fromURL)updateViewURL();
}
function resetFilters(){
  if(reminderFor&&!route.alerts.has(reminderFor))reminderFor=null;
  filter='all';opened.clear();reportFilter=null;statusFilter='all';$('hide-done').checked=false;$('query').value='';renderMissions();
  updateViewURL();
  $('filters').querySelector('[data-filter=all]').focus({preventScroll:true});
}
function bindUI() {
  document.addEventListener('change',e=>{
    if(!e.target.matches('input[data-id]'))return;
    const input=e.target,id=input.dataset.id;
    if(input.checked&&view!=='map'&&inspectWarning(byId.get(id))){
      input.checked=false;
      return;
    }
    mark(id,input.checked);
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const a=b.dataset;
    if(a.view) changeView(a.view);
    else if(a.chapter!==undefined){
      changeView('missions',{chapter:Number(a.chapter)});
      const active=document.querySelector('[data-chapter="'+chapter+'"]');
      active.focus({preventScroll:true});
      if($('missions').getBoundingClientRect().top<0) $('missions').scrollIntoView();
    }else if(a.filter){
      filter=a.filter;opened.clear();renderMissions();updateViewURL();
      document.querySelector('[data-filter="'+filter+'"]').focus({preventScroll:true});
    }else if(a.clear)resetFilters();
    else if(a.reminders)seeReminders(a.reminders);
    else if(a.return)jumpTo(a.return);
    else if(a.spoiler){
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
  $('query').oninput=()=>{filter='all';opened.clear();reminderFor=null;reportFilter=null;renderMissions();updateViewURL(true)};
  $('hide-done').onchange=()=>{renderMissions();updateViewURL()};
  $('resume').onclick=()=>changeView('missions');
  bindSaves();bindPlanner();bindTools();
  document.addEventListener('keydown',e=>{
    if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!e.target.matches('input,select,textarea')){
      if(view!=='tools'){e.preventDefault();$(view==='map'?'map-search':'query').focus();}
    }
  });
  bindAtlas();
}
async function start(){
  try{
    db=await openStorage();db.onversionchange=db.onclose=storageFailed;
    await loadProgress(true);storageStatus(true);
  }catch{storageFailed()}
  readRun();bindUI();restoreViewURL();
  window.addEventListener('hashchange',restoreViewURL);
  document.addEventListener('visibilitychange',async()=>{
    if(document.visibilityState!=='visible'||!db||document.querySelector('dialog[open]'))return;
    try{
      if(await loadProgress())refreshProgress(true);
    }catch{storageFailed()}
  });
}
start();
