const toolNames={goals:'In-game 100%',awards:'Awards',saved:'Saved',journal:'Journal',heists:'Heist plan',slots:'Save slots',history:'History'};
let tool='goals',filters={},trail=[];
function resetTools(){tool='goals';filters={};clearTrail()}
function options(rows,current){
  return rows.map(([v,label])=>`<option value="${esc(v)}" ${String(v)===String(current)?'selected':''}>${esc(label)}</option>`).join('');
}
function bookmarkButton(r){
  return `<button class="small-icon bookmark" data-bookmark="${r.id}" aria-pressed="${!!records.bookmarks[r.id]}" aria-label="Bookmark ${esc(r.title)}">${icon('tag')}</button>`;
}
function entryButton(r){
  return `<button class="small-icon more${records.notes[r.id]||records.bookmarks[r.id]?' saved':''}" data-entry="${r.id}" aria-haspopup="dialog" aria-label="Notes and actions for ${esc(r.title)}">${icon('more')}</button>`;
}
function sourceLink(id,label){
  const r=byId.get(id);
  if(!r||!included(r))return '';
  return `<button type="button" class="text-btn" data-source="${id}">${icon(isMission(id)?'list':'pin')}${esc(label||r.title)}</button>`;
}
function relatedPins(id){
  return Object.keys(LINKS).filter(k=>LINKS[k].includes(id)).map(k=>sourceLink(k)).join('');
}
function noteLink(id){
  return `<button class="text-btn" data-edit-note="${id}" aria-label="Spoiler · ${records.notes[id]?'Edit':'Add'} note for ${esc(byId.get(id).title)}">${icon('hide')}Spoiler · ${records.notes[id]?'Edit note':'Add note'}</button>`;
}
function showEntry(id,trigger){
  $('entry-menu').dataset.row=trigger.closest('article').id;
  const row=byId.get(id);
  $('entry-title').textContent=row.title;
  $('entry-links').innerHTML=`<div class="actions">${bookmarkButton(row)}${noteLink(id)}</div>
    ${isMission(id)?`<button class="link-row" data-journal="${id}">Record a journal entry ${icon('down','arrow')}</button>
      <button class="link-row" data-slot="${id}">Record a game save ${icon('clock')}</button>
      ${Object.hasOwn(PICKUPS,id)?'<button class="link-row" data-pickup="'+id+'">Find on collectibles map</button>':''}`:
      row.type!=='collectible'?`<button class="link-row" data-plan-place="${id}">Add to heist plan ${icon('flag')}</button>`:''}
      <button class="link-row" data-tool="saved">Saved items ${icon('tag')}</button>`;
  $('entry-menu').showModal();
}
const mapFields=['group','region','map-search','availability','site-status'];
function clearTrail(){
  trail=[];$('go-back').hidden=true;
}
function rememberRow(b){
  const article=b.closest('article')||$(b.closest('#entry-menu')?.dataset.row);
  const snapshot={view,chapter,filter,reminderFor,statusFilter,reportFilter,query:$('query').value,hide:$('hide-done').checked,
    tool,filters:{...filters},mode:mapMode,pin:selectedPin,hidePins:$('hide-pins').checked,
    map:mapFields.map(k=>$(k).value),top:scrollY,row:article?.id};
  trail.push(snapshot);if(trail.length>12)trail.shift();
  $('go-back').hidden=false;
}
function returnToList(){
  const s=trail.pop();if(!s)return;
  $('go-back').hidden=!trail.length;
  tool=s.tool;filters=s.filters;
  if(s.view==='map'){
    setupMap(s.mode);mapFields.forEach((k,i)=>$(k).value=s.map[i]);
    $('hide-pins').checked=s.hidePins;selectedPin=s.pin;
  }
  changeView(s.view,s.chapter,true);
  if(s.view==='missions'||s.view==='missables'){
    filter=s.filter;reminderFor=s.reminderFor;statusFilter=s.statusFilter;reportFilter=s.reportFilter;
    $('query').value=s.query;$('hide-done').checked=s.hide;renderMissions();
  }
  window.scrollTo(0,s.top);
  if(s.view==='map')revealPinRow(s.row?.startsWith('pin-')?s.row.slice(4):s.pin);
  const target=$(s.row)?.querySelector('button:not(:disabled),input')||$(s.view==='tools'?'tool-tabs':s.view==='map'?'modes':'filters').querySelector('button');
  target?.focus({preventScroll:true});
}
function visitSource(b,id,asPickup=false){
  const r=byId.get(id);if(!r||!included(r))return;
  rememberRow(b);
  if(isMission(id)&&!asPickup){
    $('hide-done').checked=false;changeView('missions',r.chapter,true);
    $('row-'+id)?.scrollIntoView({block:'center'});$('check-'+id)?.focus({preventScroll:true});
  }else{
    setupMap(asPickup||r.type==='collectible'?'collectibles':isSite(r)?'directory':'heists');
    $('group').value=r.layer||'all';selectedPin=id;
    changeView('map',undefined,true);
    choosePin(id);$('pin-'+id)?.querySelector('.pinselect').focus();
  }
}
function filterMenu(key,label,rows){
  return `<select data-refine="${key}" aria-label="${esc(label)}">${options(rows,filters[key]||'')}</select>`;
}
function toolHeader(title,desc,controls=''){
  return `<div class="tool-head"><div><h2>${esc(title)}</h2><p class="map-note">${esc(desc)}</p></div><div class="fields">${controls}</div></div>`;
}
function empty(text){return `<p class="empty">${esc(text)}</p>`}
function savedItems(){
  const ids=new Set([...Object.keys(records.bookmarks),...Object.keys(records.notes)]);
  const rows=[...ids].map(id=>byId.get(id)).filter(included).filter(r=>{
    const kind=isMission(r.id)?'mission':r.type==='collectible'?'collectible':'place';
    return (!filters.kind||filters.kind===kind||filters.kind==='collectible'&&Object.hasOwn(PICKUPS,r.id))&&
      (!filters.saved||records[filters.saved][r.id]);
  });
  return toolHeader('Saved items',rows.length+' in this view. Open Spoiler to read a note. Backups include note text.',
    filterMenu('kind','Saved item type',[['','All items'],['mission','Guide'],['place','Locations'],['collectible','Collectibles']])+
    filterMenu('saved','Saved status',[['','All saved'],['bookmarks','Bookmarks'],['notes','Notes']]))+
    (rows.map(r=>`<article class="record" id="saved-${r.id}"><div>${sourceLink(r.id)}<small>${esc(isMission(r.id)?chapterLabel(r.chapter):r.area)}</small></div>
      <div class="actions">${noteLink(r.id)}${bookmarkButton(r)}</div></article>`).join('')||empty('Use the bookmark or the menu on a mission or map row to save it here.'));
}
function historySubject(key){
  const local=key.slice(runKey(activeRun,'').length);
  const id=local.startsWith('@review/')||local.startsWith(localPrefix)?local.split('/').at(-1):local;
  const row=byId.get(id);
  if(row&&included(row))return row.title;
  if(local.startsWith(localPrefix+'requirements/'))return GOALS.find(g=>g.id===id)?.title;
  if(local.startsWith(localPrefix+'awards/')){
    const [platform,award]=id.split('-');
    const index=AWARDS.findIndex(a=>a.id===award);
    if(index>=0)return (platform==='ps5'?'PS5 trophy':'Xbox achievement')+' #'+(index+1);
  }
}
function historyView(){
  const {entries,invalid}=logState(savedData,activeRun);
  if(invalid)return empty('Unsupported local history. Editing is unavailable for this playthrough. Export its readable progress in Settings.');
  const prefix=runKey(activeRun,'');
  const used=new Set();
  return toolHeader('History & undo','Last 40 changes in this playthrough. Undo later changes to the same record first. Imports start a new history.')+
    (entries.map(e=>{
      const blocked=e.changes.some(([k])=>used.has(k));
      for(const [k] of e.changes)used.add(k);
      const [key,before,after]=e.changes[0],label=changeLabel(activeRun,key);
      const count=e.changes.filter(([k])=>k.startsWith(prefix)&&isMission(k.slice(prefix.length))).length;
      const action=count>1?count+' completed':after===null?'removed':before===null?'added':'updated';
      const subject=historySubject(key);
      return `<article class="record"><div><strong>${subject?esc(subject)+' · ':''}${esc(label)} · ${action}</strong>
        <small>${esc(new Date(e.time).toLocaleString())}${blocked?' · Later edit':''}</small></div>
        <button class="plain" data-undo="${e.id}" ${blocked?'disabled':''}>Undo</button></article>`;
    }).join('')||empty('Your next change will appear here.'));
}
function showTools(){
  $('tool-tabs').innerHTML=Object.entries(toolNames).map(([id,label])=>
    `<button class="chip" data-tool="${id}" aria-pressed="${id===tool}">${label}</button>`).join('');
  $('tool-body').innerHTML=toolContent();
}
function toolFocus(selector,button){
  return rowFocus($('tool-body'),selector,button,()=>$('tool-tabs').querySelector('[aria-pressed=true]'));
}
function toolContent(){
  if(tool==='saved')return savedItems();
  if(tool==='history')return historyView();
  if(tool==='goals')return goalView();
  if(tool==='awards')return awardsView();
  if(tool==='journal')return journalView();
  if(tool==='slots')return slotsView();
  return heistView();
}
function showEditor(title,html,save,remove){
  $('editor-title').textContent=title;
  $('edit-fields').innerHTML=html;
  $('edit-error').textContent='';
  $('editor-remove').hidden=!remove;
  const run=activeRun,token=logState(savedData,run).token;
  const trigger=document.activeElement,origin=trigger.closest('article')?.id;
  const actionKey=trigger.dataset.action;
  async function submit(action){
    if($('editor').inert)return;
    $('editor').inert=true;
    const prevent=e=>e.preventDefault();
    $('editor').addEventListener('cancel',prevent);
    try{
      if(activeRun!==run||logState(savedData,run).token!==token||await action()===false)
        throw Error('Progress changed. Your draft is still here. Copy it before reopening the editor.');
      $('editor').close();refreshProgress();
      const scope=$(origin);
      const target=(actionKey&&scope?.querySelector('[data-action="'+actionKey+'"]'))||
        scope?.querySelector('[data-entry], [data-edit-note], button:not(:disabled), input')||
        (actionKey&&document.querySelector('[data-action="'+actionKey+'"]'))||
        document.querySelector('nav [aria-current]');
      target?.focus({preventScroll:true});
    }catch(e){$('edit-error').textContent=e.message}
    finally{$('editor').inert=false;$('editor').removeEventListener('cancel',prevent)}
  }
  $('editor-remove').onclick=()=>submit(remove);
  $('edit-form').onsubmit=e=>{e.preventDefault();submit(()=>save(Object.fromEntries(new FormData(e.target))))};
  $('editor').showModal();$('editor').scrollTop=0;
}
function field(name,title,value='',limit=100,required=false){
  const attrs=`name="${name}" maxlength="${limit}" ${required?'required':''}`;
  return `<label>${esc(title)}${limit>100?`<textarea ${attrs} rows="${limit===4000?8:3}">\n${esc(value)}</textarea>`:
    `<input ${attrs} value="${esc(value)}">`}</label>`;
}
function editNote(id){
  const old=records.notes[id];
  showEditor('Spoiler · Personal note',field('note',byId.get(id).title,old,4000,true),
    data=>saveRecord('notes',id,data.note),old&&(()=>saveRecord('notes',id,null)));
}
function bindTools(){
  $('go-back').onclick=returnToList;
  $('editor').addEventListener('close',()=>{$('edit-fields').replaceChildren()});
  $('tool-body').onchange=e=>{
    const key=e.target.dataset.refine;
    if(!key)return;
    if(key==='platform'){
      delete filters.tier;
      saveRecord('settings','platform',e.target.value);
    }
    else filters[key]=e.target.value;
    showTools();document.querySelector('[data-refine="'+key+'"]')?.focus({preventScroll:true});
  };
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const a=b.dataset;
    if(a.dismiss){
      const id=a.dismiss;
      saveRecord('dismissed',id,records.dismissed[id]?null:true);
      const dialog=b.closest('dialog');
      if(dialog){
        $(dialog.id+'-slot').innerHTML=slotCue(byId.get(dialog.dataset.item),dialog.id==='warning');
        dialog.querySelector('[data-dismiss]').focus();
      }else{
        const focus=toolFocus('[data-dismiss]',b);
        showTools();focus();
      }
      return;
    }
    if(a.entry){showEntry(a.entry,b);return}
    if(a.bookmark){
      const id=a.bookmark;
      saveRecord('bookmarks',id,records.bookmarks[id]?null:true);
      for(const btn of document.querySelectorAll('[data-bookmark="'+id+'"]'))btn.setAttribute('aria-pressed',String(!!records.bookmarks[id]));
      document.querySelectorAll('[data-entry="'+id+'"]').forEach(btn=>btn.classList.toggle('saved',!!(records.bookmarks[id]||records.notes[id])));
      if(view==='tools'){
        const focus=toolFocus('[data-bookmark]',b);
        showTools();focus();
      }
      return;
    }
    if(!a.tool&&!a.source&&!a.pickup&&!a.editNote&&!a.slot&&!a.journal&&!a.planPlace&&!a.undo&&!a.action)return;
    b.closest('dialog')?.close();
    if(a.tool){
      if(!b.closest('#tool-tabs'))rememberRow(b);
      tool=a.tool;filters={};
      changeView('tools',undefined,true);
      document.querySelector('#tool-tabs [data-tool="'+tool+'"]').focus({preventScroll:true});
      $('workspace').scrollIntoView({block:'start'});
    }else if(a.source||a.pickup)visitSource(b,a.source||a.pickup,!!a.pickup);
    else if(a.editNote)editNote(a.editNote);
    else if(a.undo)undoAction(a.undo,toolFocus('[data-undo]:enabled',b));
    else if(a.slot)editSlot(null,a.slot);
    else if(a.journal)editJournal(null,a.journal);
    else if(a.planPlace)editHeist(null,a.planPlace);
    else toolAction(b);
  });
}
function numberField(name,label,value,max=999999999,required=false){
  return `<label>${esc(label)}<input type="number" step="1" min="0" max="${max}" inputmode="numeric" name="${name}" value="${value??''}" ${required?'required':''}></label>`;
}
const money=n=>n==null?'Unknown':n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0});
function goalView(){
  const counts=countsFor(records,done);
  const met=g=>counts[g.id]>=g.target;
  const total=GOALS.filter(met).length;
  let html=toolHeader('In-game 100%',total+' of '+GOALS.length+' requirements met · '+(GOALS.length-total)+' remaining. '+(ultimate?'Ultimate':'Standard')+' Edition. Guide-based counts only. Check Progress → Stats after the story for the game percentage.',
    filterMenu('state','Requirement status',[['','All requirements'],['remaining','Remaining'],['met','Met']])+
    filterMenu('section','Requirement category',[['','All categories'],...Array.from(new Set(GOALS.map(g=>g.group)),g=>[g,g])]));
  html+=`<progress aria-label="Requirements met" value="${total}" max="${GOALS.length}"></progress>`;
  let last='';
  for(const g of GOALS){
    if(filters.section&&g.group!==filters.section||filters.state&&met(g)!==(filters.state==='met'))continue;
    if(last!==g.group){last=g.group;html+=`<h3 class="group-title">${esc(last)}</h3>`}
    const n=counts[g.id],format=v=>g.money?money(v):v.toLocaleString('en-US');
    const manual=Object.hasOwn(records.requirements,g.id);
    const evidence=!manual&&(g.id==='story'||['flamingos','dives'].includes(g.id));
    const label=manual?'Manual count':evidence?'From checks':'Enter game count';
    html+=`<article class="record" id="goal-${g.id}"><div><strong>${esc(g.title)}</strong>
      <small>${label} · ${met(g)?'Met':format(g.target-n)+' left'}</small></div>
      <div class="actions"><b class="${met(g)?'met':''}">${format(n)} / ${format(g.target)}</b>
      <button class="plain" data-action="count" data-key="${g.id}" aria-label="Edit ${esc(g.title)} count">Edit</button>
      ${g.layer?layerButton(g.layer):''}${g.mission?sourceLink(g.mission,'Mission'):''}</div></article>`;
  }
  return html+`<p class="map-note">Optional for this checklist · Meteorites, doubloons and the full stranger award are outside these 35 requirements. Individual cards do not equal complete sets. Manual values replace inferred counts until you remove them.</p>`;
}
function layerButton(layer){
  return `<button type="button" class="text-btn" data-action="layer" data-key="${layer}">${icon('pin')}${esc(layerLabels[layer])}</button>`;
}
function editGoal(id){
  const g=GOALS.find(g=>g.id===id);
  showEditor(g.title,`<p>Use your actual in-game count. Target · ${g.money?money(g.target):g.target}. Removing the manual value restores any count from checks.</p>`+
    numberField('count',g.money?'Amount in game dollars':'Actual count',countsFor(records,done)[id],id==='story'?1:999999999,true),
    data=>saveRecord('requirements',id,Number(data.count)),Object.hasOwn(records.requirements,id)&&(()=>saveRecord('requirements',id,null)));
}
function awardsView(){
  const platform=records.settings.platform||'ps5',ps=platform==='ps5',counts=countsFor(records,done);
  const unlocked=a=>!!records.awards[platform+'-'+a.id],confirmed=AWARDS.filter(unlocked);
  const tier=a=>ps?a.tier:String(a.points);
  const tiers=[...new Set(AWARDS.map(tier))];
  if(!ps)tiers.sort((a,b)=>a-b);
  const tierLabel=t=>ps?t:t+' G'+(t==='0'?' · Mythic':'');
  if(!tiers.includes(filters.tier))delete filters.tier;
  let html=toolHeader(ps?'PS5 trophies':'Xbox achievements',confirmed.length+' of '+AWARDS.length+' confirmed'+
    (ps?'':' · '+confirmed.reduce((n,a)=>n+a.points,0)+' / 1,000 G')+' · '+(ultimate?'Ultimate':'Standard')+' Edition. Base game only. No separate online, expansion or edition-only awards documented. Evidence never confirms an unlock.',
    `<select aria-label="Platform" data-refine="platform">${options([['ps5','PlayStation 5'],['xbox','Xbox Series X|S']],platform)}</select>`+
    filterMenu('state','Award status',[['','All awards'],['unlocked','Confirmed'],['locked','Unconfirmed'],['evidence','With evidence'],['hidden','Hidden']])+
    filterMenu('tier',ps?'Trophy tier':'Gamerscore',[['',ps?'All tiers':'All points'],...tiers.map(t=>[t,tierLabel(t)])]));
  const rows=AWARDS.map((a,i)=>{
    const evidence=awardEvidence(a,counts,done,records.awards,platform),checked=unlocked(a);
    if(filters.tier&&filters.tier!==tier(a)||filters.state&&!({unlocked:checked,locked:!checked,evidence,hidden:a.hidden})[filters.state])return '';
    const name=a.hidden?'Hidden '+(ps?'trophy':'achievement')+' #'+(i+1):a.title;
    return `<article class="record" id="award-${a.id}"><div><strong>${esc(name)}</strong>
      <small>${esc(tierLabel(tier(a)))}${evidence?' · Supporting evidence':''}</small></div>
      <div class="actions"><button class="plain" aria-label="Confirm unlock · ${esc(name)}" aria-pressed="${checked}" data-action="unlock" data-key="${a.id}">${checked?'Unlocked ✓':'Confirm unlock'}</button>
      <button class="spoiler" data-action="details" aria-expanded="false" aria-label="Spoiler · ${esc(name)}" data-key="${a.id}">${icon('hide')}Spoiler${icon('down')}</button></div>
      <div class="reveal" hidden></div></article>`;
  }).join('');
  return html+(rows||empty('No matching awards.'));
}
function awardDetails(id){
  const a=AWARDS.find(a=>a.id===id),r=byId.get(a.mission);
  return `<strong>${esc(a.title)}</strong><p>${esc(a.detail)}</p><div class="actions">
    ${r?sourceLink(r.id):''}${r?.before?sourceLink(r.before,'Deadline · '+byId.get(r.before).title):''}
    ${a.goal==='cards'?layerButton('card'):''}
    ${a.goal||a.id==='a13'?'<button class="text-btn" data-tool="goals">In-game checklist</button>':''}</div>`;
}
