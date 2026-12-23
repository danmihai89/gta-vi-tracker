const journalKinds=['Crime','Contact','Decision','Relationship'];
const stages=['Planned','Preparing','Visited','Completed'];
const choices=values=>values.map(v=>[v,v]);
const dateText=iso=>new Date(iso).toLocaleString();
function selectField(name,title,rows,value){
  return `<label>${esc(title)}<select name="${name}">${options(rows,value)}</select></label>`;
}
function missionField(name,title,value,none='No link'){
  const list=GUIDE.filter(r=>included(r)||r.id===value).map(r=>[r.id,chapterLabel(r.chapter)+' · '+r.title]);
  return selectField(name,title,[['',none],...list],value);
}
function deadlineLinks(id){
  if(!id)return '';
  const row=byId.get(id);
  return sourceLink(id)+(row.before?sourceLink(row.before,'Deadline · '+byId.get(row.before).title):'');
}
function rowActions(group,id,label,spoiler=true){
  return `<button class="${spoiler?'spoiler':'plain'}" data-action="edit-${group}" data-key="${id}" aria-label="${spoiler?'Spoiler · ':''}Edit ${esc(label)}">${spoiler?icon('hide')+'Spoiler · ':''}Edit</button>`;
}
function addButton(group,label){
  return `<button class="filled" data-action="new-${group}">+ ${esc(label)}</button>`;
}
function newest(group){return Object.entries(records[group]).sort((a,b)=>b[1].time.localeCompare(a[1].time))}
function editJournal(id,mission=''){
  const row=records.journal[id]||{kind:'Crime',mission};
  showEditor('Spoiler · Journal entry',
    selectField('kind','Event type',choices(journalKinds),row.kind)+field('contact','Contact',row.contact)+
    field('text','Observation or decision',row.text,2000,true)+field('follow','Follow-up opportunity',row.follow,500)+
    missionField('mission','Related mission',row.mission),
    data=>saveRecord('journal',id||newId(),{...data,time:row.time||new Date().toISOString()}),
    id&&(()=>saveRecord('journal',id,null)));
}
function journalView(){
  const entries=newest('journal');
  const links=[...new Set(entries.map(([,r])=>r.mission).filter(id=>id&&included(byId.get(id))))];
  if(!links.includes(filters.mission))delete filters.mission;
  const summary=journalKinds.map(k=>k+' · '+entries.filter(([,r])=>r.kind===k).length).join('   /   ');
  const rows=entries.filter(([,r])=>(!filters.kind||filters.kind===r.kind)&&
    (!filters.follow||!!r.follow.trim())&&(!filters.mission||r.mission===filters.mission));
  return toolHeader('Crime & relationships',summary,
    filterMenu('kind','Event type',[['','All events'],...choices(journalKinds)])+
    filterMenu('follow','Follow-up',[['','Any follow-up'],['yes','With follow-up']])+
    filterMenu('mission','Linked mission',[['','All missions'],...links.map(id=>[id,byId.get(id).title])])+addButton('journal','Log event'))+
    '<p class="map-note">Your observations only. Mission deadlines come from the guide. The tracker cannot infer relationships or consequences.</p>'+
    (rows.map(([id,r])=>`<article class="record" id="journal-${id}"><div><strong>${r.kind}${r.follow.trim()?' · Follow-up':''}</strong>
      <small>${esc(dateText(r.time))}</small><div class="actions">${deadlineLinks(r.mission)}</div></div>
      ${rowActions('journal',id,r.kind+' '+dateText(r.time))}</article>`).join('')||empty('No events in this view.'));
}
function orderedHeists(){
  return Object.entries(records.heists).sort(([a,x],[b,y])=>x.rank-y.rank||a.localeCompare(b));
}
function moveHeist(id,delta){
  const list=orderedHeists().filter(([,h])=>included(byId.get(h.place)));
  const index=list.findIndex(([key])=>key===id),other=list[index+delta];
  if(index<0||!other)return;
  const [key,b]=other,a=records.heists[id];
  saveRecords('heists',{[id]:{...a,rank:b.rank},[key]:{...b,rank:a.rank}});
  showTools();$('heist-'+id).querySelector('button:not(:disabled)').focus();
}
function editHeist(id,place){
  const places=PLACES.filter(included);
  const old=records.heists[id],row=old||{place:place||places.find(p=>p.type==='bank').id,stage:'Planned'};
  // Keep the positions of recently deleted runs available for undo.
  const past=logState(savedData,activeRun).entries.flatMap(e=>e.changes)
    .filter(([k])=>k.startsWith(runKey(activeRun,localPrefix+'heists/')))
    .map(([,before])=>before?.rank??-1);
  const list=orderedHeists();
  const rank=old?.rank??(1+Math.max(list.at(-1)?.[1].rank??-1,...past));
  showEditor('Spoiler · Heist plan',
    selectField('place','Location',places.map(p=>[p.id,p.title+' · '+p.area]),row.place)+
    '<details id="site-intel"><summary>Spoiler · Site guide, codes and estimates</summary><div id="site-guide" class="reveal"></div></details>'+
    selectField('stage','Stage',choices(stages),row.stage)+field('prerequisites','Prerequisites',row.prerequisites,1000)+
    field('gear','Required gear',row.gear,1000)+field('tasks','Preparation tasks and approach',row.tasks,1000)+
    '<p>Enter whole game dollars. Leave unknown amounts blank. Site estimates can vary by run.</p><div class="fields">'+
    numberField('expected','Expected take',row.expected)+numberField('actual','Actual take',row.actual)+numberField('costs','Costs',row.costs)+'</div><p id="run-net"></p>',
    data=>{
      for(const field of ['actual','expected','costs'])data[field]=data[field]===''?null:Number(data[field]);
      if(whole(rank))return saveRecord('heists',id||newId(),{...data,rank});
      // Imported ranks can already reach the V1 maximum. Compact only then,
      // preserving the full order (including hidden sites) in one undoable edit.
      const reserved=new Set(past);
      let next=0;
      const changes={};
      for(const [key,run] of list){
        while(reserved.has(next))next++;
        if(run.rank!==next)changes[key]={...run,rank:next};
        next++;
      }
      while(reserved.has(next))next++;
      changes[newId()]={...data,rank:next};
      return saveRecords('heists',changes);
    },id&&(()=>saveRecord('heists',id,null)));
  const fields=$('edit-form').elements;
  function siteGuide(){
    const p=byId.get(fields.place.value);
    $('site-guide').innerHTML=accessInfo(p)+(records.codes[p.id]?'<p>My code · '+esc(records.codes[p.id])+'</p>':'');
  }
  function net(){
    const {actual,costs}=fields;
    $('run-net').textContent='Net · '+money(actual.value&&costs.value?Number(actual.value)-Number(costs.value):null);
  }
  $('site-intel').ontoggle=()=>{
    if($('site-intel')?.open)siteGuide();else $('site-guide')?.replaceChildren();
  };
  fields.place.onchange=()=>{$('site-intel').open=false;$('site-guide').replaceChildren()};
  fields.actual.oninput=fields.costs.oninput=net;
  net();
}
function heistView(){
  const list=orderedHeists().filter(([,h])=>included(byId.get(h.place)));
  const rows=list.map(([id,r],i)=>{
    const p=byId.get(r.place);
    return `<article class="record" id="heist-${id}"><div><strong>${i+1}. ${esc(p.title)}</strong>
      <small>${esc(p.area)} · ${r.stage}</small></div>
      <div class="actions">${sourceLink(p.id,'Map')}
      <button class="plain" data-action="up" data-key="${id}" aria-label="Move run ${i+1} up" ${i===0?'disabled':''}>↑</button>
      <button class="plain" data-action="down" data-key="${id}" aria-label="Move run ${i+1} down" ${i===list.length-1?'disabled':''}>↓</button>
      ${rowActions('heist',id,'run '+(i+1))}</div></article>`;
  }).join('');
  return toolHeader('Heist plan',list.length+' runs · '+list.filter(([,h])=>h.stage==='Completed').length+' completed. Plan stages do not change map visits. Reuse a site to plan another run where available.',
    addButton('heist','Plan a run'))+(rows?`<button class="spoiler" data-action="totals" aria-expanded="false">${icon('hide')}Spoiler · Plan totals${icon('down')}</button><div class="reveal" hidden></div>`+rows:empty('Plan a run here or choose a location on the map.'));
}
function slotFormTime(iso){
  const t=iso?new Date(iso):new Date();
  return new Date(t-t.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
function editSlot(id,target=''){
  const row=records.slots[id]||{target,chapter:byId.get(target)?.chapter??route.current,
    last:selected().filter(r=>r.type==='story'&&done.has(r.id)).at(-1)?.id||''};
  showEditor('Record a game save',
    '<p>Record a manual save you made in the game. This cannot create or restore a save or a JSON backup.</p>'+
    field('label','Slot label',row.label,80,true)+selectField('chapter','Chapter',CHAPTERS.map((_,i)=>[i,chapterLabel(i)]),row.chapter)+
    missionField('last','Last mission',row.last,'Not recorded')+missionField('target','Before mission, deadline or choice',row.target,'Any in this chapter')+
    `<label>Local save time<input type="datetime-local" name="time" required value="${slotFormTime(row.time)}"></label>`,
    data=>{
      const time=row.time&&data.time===slotFormTime(row.time)?row.time:new Date(data.time).toISOString();
      if(slotFormTime(time)!==data.time)throw Error('Choose a valid local save time.');
      return saveRecord('slots',id||newId(),{...data,chapter:Number(data.chapter),time});
    },
    id&&(()=>saveRecord('slots',id,null)));
}
function slotCue(row,warning=false){
  const target=warning?row.id:row.before||row.id;
  const latest=latestSlot(records.slots,warning?{id:row.id,chapter:row.chapter}:row);
  const saved=latest?`<p>Recorded save · ${esc(dateText(latest[1].time))} · ${chapterLabel(latest[1].chapter)}</p>
    ${rowActions('slot',latest[0],'recorded game save')}`:'';
  return `<div class="slot-cue">${saved}
    ${records.dismissed[target]?'':'<p>Use a separate manual game slot before this checkpoint.</p>'}
    <div class="actions"><button class="text-btn" data-slot="${target}">Record game save</button>
    <button class="text-btn" data-dismiss="${target}">${records.dismissed[target]?'Enable reminder':'Dismiss reminder'}</button></div></div>`;
}
function slotsView(){
  const slots=newest('slots'),dismissed=Object.keys(records.dismissed).filter(id=>included(byId.get(id)));
  return toolHeader('Game save slots','Only a reminder. The tracker cannot inspect, create, restore or guarantee an in-game save. Export tracker JSON in Settings.',addButton('slot','Record save'))+
    (slots.map(([id,r])=>`<article class="record" id="slot-${id}"><div><strong>${chapterLabel(r.chapter)} · ${esc(dateText(r.time))}</strong>
      <small>${r.target&&included(byId.get(r.target))?'Before '+esc(byId.get(r.target).title):'Chapter save'}</small>
      ${r.last?sourceLink(r.last,'Last mission · '+byId.get(r.last).title):''}</div>${rowActions('slot',id,'save '+dateText(r.time))}</article>`).join('')||empty('No recorded saves in this playthrough.'))+
    (dismissed.length?'<h3 class="group-title">Dismissed reminders</h3>'+dismissed.map(id=>`<article class="record">${sourceLink(id)}<button class="plain" data-dismiss="${id}">Enable reminder</button></article>`).join(''):'');
}
function toolAction(b){
  const {action,key}=b.dataset;
  if(action==='details'||action==='totals'){
    const panel=action==='details'?b.closest('article').querySelector('.reveal'):b.nextElementSibling;
    panel.hidden=!panel.hidden;b.setAttribute('aria-expanded',String(!panel.hidden));
    if(panel.hidden){panel.replaceChildren();return}
    if(action==='details'){panel.innerHTML=awardDetails(key);return}
    const totals=heistTotals(orderedHeists().map(([,h])=>h).filter(h=>included(byId.get(h.place))));
    panel.textContent='All listed runs · Expected '+money(totals.expected)+' · Actual '+money(totals.actual)+' · Costs '+money(totals.costs)+' · Net '+money(totals.net);
  }else if(action==='layer'){
    rememberRow(b);setupMap('collectibles');$('group').value=key;changeView('map',undefined,true);
    $('group').focus();
  }else if(action==='unlock'){
    const id=(records.settings.platform||'ps5')+'-'+key;
    const focus=toolFocus('[data-action=unlock]',b);
    saveRecord('awards',id,records.awards[id]?null:true);
    showTools();focus();
  }else if(action==='count')editGoal(key);
  else if(action==='up'||action==='down')moveHeist(key,action==='up'?-1:1);
  else if(action.endsWith('-journal'))editJournal(key);
  else if(action.endsWith('-slot'))editSlot(key);
  else if(action.endsWith('-heist'))editHeist(key);
}
