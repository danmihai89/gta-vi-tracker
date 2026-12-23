const statusNames={all:'All',available:'Available',risk:'At risk',missed:'Missed',completed:'Completed',upcoming:'Upcoming'};
let route, statusFilter='all', reportFilter=null;
function resumeChapter(){
  const p=planRoute(selected(),done,review);
  return p.next?.chapter || p.current || 1;
}
function stateLabel(state){
  if(state.status==='missed')return state.confirmed?'Confirmed missed':'Possibly missed';
  if(state.manual==='open')return 'Still available';
  return statusNames[state.status];
}
function stateReason(r,state){
  if(state.manual)return 'You set this status. Choose Automatic to follow your check marks again.';
  if(state.status==='missed'){
    if(state.parentMissed)return 'The mission for this pickup, '+state.deadline.title+', is marked as missed. Check your save before confirming.';
    const reason=state.direct?'You checked '+state.deadline.title+'.':'You advanced beyond the chapter’s checkpoint for '+state.deadline.title+'.';
    return reason+' '+(state.estimated?'This window is an estimate. ':'')+'Check your save before confirming.';
  }
  if(state.status==='completed')return 'Uncheck the item to track it again.';
  if(r.window==='choice')return 'Availability depends on an earlier choice. Check your in-game messages.';
  if(state.status==='risk'&&route.next?.id===r.before)return (r.window==='during'?'During ':'Before ')+state.deadline.title+' on the suggested route.';
  if(r.window==='event'||r.window==='timed')return 'Check the in-game prompt. The tracker cannot see calls, choices or timers.';
  return r.when;
}
function statusButton(r){
  const s=route.states.get(r.id);
  if(!s||s.status==='completed')return '';
  const label=stateLabel(s);
  return '<button class="status-button '+s.status+'" data-review="'+r.id+'" aria-label="'+esc(label+' · Review '+r.title)+'">'+label+icon('down')+'</button>';
}
function showDecision(id){
  const s=route.states.get(id),r=byId.get(id);
  $('decision').dataset.item=id;
  $('decision-slot').innerHTML=slotCue(r);
  $('decision-title').textContent=r.title;
  $('decision-copy').textContent=stateReason(r,s);
  const choices=[['auto','Automatic','Recalculate from your progress'],['open','Still available','Keep this on the available list'],['missed','Confirm missed','I missed this opportunity in this playthrough']];
  $('decision-options').innerHTML=choices.map(([value,title,note])=>{
    const active=(s.manual||'auto')===value;
    return '<button class="link-row" data-decision="'+value+'" aria-pressed="'+active+'"><span><strong>'+title+'</strong><small>'+note+'</small></span>'+(active?icon('saved'):'')+'</button>';
  }).join('');
  $('decision').showModal();
}
function updateJourney(){
  updateRunLabel();
  const first=route.suggestions[0],urgent=first&&route.states.get(first.id)?.status==='risk';
  $('plan-label').textContent=!first?'Next steps':urgent?'At risk · '+chapterLabel(first.chapter):first===route.next?'Up next · Story':'Up next · '+chapterLabel(first.chapter);
  $('plan-name').textContent=first?.title || (selected().every(r=>done.has(r.id))?'Checklist complete':'Review your remaining tasks');
  $('show-plan').classList.toggle('urgent',!!urgent);
}
function showPlan(){
  const pending=selected().filter(r=>!done.has(r.id)&&route.states.get(r.id)?.status!=='missed');
  const suggestions=[...route.suggestions];
  if(!suggestions.length)suggestions.push(...pending.filter(r=>!route.states.get(r.id)?.blocked).slice(0,4));
  $('plan-note').textContent=suggestions.length?
    'Based on your story check marks. Check timed opportunities first and follow the in-game markers for parallel jobs.':
    pending.length?'Check the prerequisites for the remaining tasks in Missables.':
    selected().some(r=>!done.has(r.id))?'Only missed entries remain. Review them in Missables.':'Every checklist entry is complete.';
  $('plan-list').innerHTML=suggestions.map(r=>{
    const state=route.states.get(r.id);
    const label=r===route.next?'Next story mission':state?stateLabel(state):'Unchecked';
    const cue=r===route.next?(r.cutoff?'Save before starting':'Suggested story order'):r.when;
    return '<button class="link-row" data-jump="'+r.id+'"><span><small class="'+(state?.status||'story')+'">'+label+' · '+chapterLabel(r.chapter)+'</small><strong>'+esc(r.title)+'</strong><small>'+esc(cue)+'</small></span>'+icon('down','arrow')+'</button>';
  }).join('');
  if([...route.states.values()].some(s=>s.status==='missed')){
    $('plan-list').innerHTML+='<button class="text-btn" data-open-missed="1">Review missed items</button>';
  }
  $('plan').showModal();
  $('plan').scrollTop=0;
}
function statusFilters(rows){
  const on=view==='missables'&&!reminderFor;
  $('status-filters').hidden=!on;
  $('hide-done').closest('label').hidden=on&&statusFilter==='completed';
  if(!on){$('status-filters').replaceChildren();return}
  $('status-filters').innerHTML=Object.entries(statusNames).map(([key,title])=>{
    const n=key==='all'?rows.length:rows.filter(r=>route.states.get(r.id)?.status===key).length;
    return '<button class="status-tab '+key+'" data-status="'+key+'" aria-pressed="'+(statusFilter===key)+'">'+title+' <span>'+n+'</span></button>';
  }).join('');
}
function drawReport(){
  const c=Number($('report-chapter').value);
  const rows=selected().filter(r=>r.chapter===c);
  const report=reportFor(rows,done,route.states);
  const totals=tally(rows,done);
  const categories=[['story','Story tasks'],['side','Side missions'],['pickup','Pickups & reminders']];
  const bars=categories.map(([type,name])=>{
    const t=tally(rows.filter(r=>r.type===type),done);
    if(!t.total)return '';
    return '<div class="report-bar"><span>'+name+'</span><b>'+t.count+' / '+t.total+'</b><progress value="'+t.count+'" max="'+t.total+'" aria-label="'+name+'"></progress></div>';
  }).join('');
  const summary=[['completed','Completed','Checked entries'],['remaining','Remaining','Includes upcoming tasks'],
    ['missed','Missed',report.confirmed+' confirmed · '+(report.missed.length-report.confirmed)+' possible']];
  $('report-body').innerHTML='<div class="report-total"><strong>'+totals.percent+'%</strong><span>'+totals.count+' of '+totals.total+' completed</span></div>'+bars+
    '<div class="breakdown">'+summary.map(([key,title,desc])=>'<button class="link-row" data-report-list="'+key+'" '+(!report[key].length?'disabled':'')+'><span><strong>'+title+'</strong><small>'+desc+'</small></span><b>'+report[key].length+'</b>'+icon('down','arrow')+'</button>').join('')+'</div>';
}
function openReport(){
  $('report-chapter').value=String(chapter);
  drawReport();$('report').showModal();
}
function catchRow(r,urgent){
  const completed=done.has(r.id);
  const cue=[r.chapter===0?r.when:chapterLabel(r.chapter)];
  if(r.cutoff)cue.push('Point of no return');
  if(r.missable){
    const state=route.states.get(r.id);
    if(completed||state.manual)cue.push(stateLabel(state));
    if(!completed)cue.push(r.when);
  }
  return `<label class="catch-row${urgent?' due':''}">
    <span class="box"><input type="checkbox" value="${r.id}" ${completed?'checked disabled':r.missable?'':'checked'}>${icon('check')}</span>
    <span><strong>${esc(r.title)}</strong><small>${esc(cue.join(' · '))}</small></span></label>`;
}
function catchCounts(){
  let total=1; // The explicitly checked mission.
  for(const name of ['story','missables']){
    const list=$('catch-'+name);
    const count=list.querySelectorAll('input:enabled:checked').length;
    const available=list.querySelectorAll('input:enabled').length;
    for(const label of $('catch-up').querySelectorAll('[data-count="'+name+'"]')){
      label.textContent=count+' / '+available;
    }
    total+=count;
  }
  $('proceed').textContent='Mark '+total+' complete';
}
function showCatchList(id){
  $('catch-up').dataset.panel=id;
  for(const b of $('catch-tabs').children)b.setAttribute('aria-pressed',String(b.getAttribute('aria-controls')===id));
}
function showCatchUp(plan,alerts){
  const due=new Set(alerts.map(r=>r.id));
  for(const name of ['story','missables']){
    const list=$('catch-'+name).querySelector('.catch-list');
    // Keep the checkpoint warnings visible above older opportunities.
    const rows=name==='story'?plan.story:[...alerts,...plan.missables.filter(r=>!due.has(r.id))];
    list.innerHTML=rows.map(r=>catchRow(r,due.has(r.id))).join('');
  }
  showCatchList('catch-story');
  catchCounts();
}
function inspectWarning(row){
  const alerts=route.alerts.get(row.id)||[];
  const warn=row.cutoff||alerts.some(r=>r.window!=='during');
  const plan=completionPlan(selected(),done,row.id);
  if(!warn&&!plan)return false;
  $('warning').dataset.item=row.id;
  $('warning').classList.toggle('catching-up',!!plan);
  $('warning-title').textContent=plan?'Catch up on missions':'Before you continue';
  $('warning-slot').innerHTML=warn?slotCue(row,true):'';
  const notice=(row.cutoff?'Point of no return. ':'')+(alerts.length?
    alerts.length+(alerts.length===1?' reminder':' reminders')+' at this checkpoint.':warn?'All linked reminders are accounted for.':'');
  $('warning-copy').innerHTML='<strong>'+esc(row.title)+'</strong>'+(notice?' · '+esc(notice):'');
  $('warning-list').innerHTML=plan?'':alerts.map(r=>'<div><strong>'+esc(r.title)+'</strong><small>'+esc(r.when)+'</small></div>').join('');
  $('catch-up').hidden=$('only-current').hidden=!plan;
  if(plan)showCatchUp(plan,alerts);
  else $('proceed').textContent='Mark complete';
  $('review-first').hidden=!alerts.length;
  $('warning-list').scrollTop=0;
  $('warning').showModal();
  $('warning').scrollTop=0;
  $('warning-body').scrollTop=0;
  for(const list of $('catch-up').querySelectorAll('.catch-list'))list.scrollTop=0;
  return true;
}
function seeReminders(id){
  changeView('missables');
  reminderFor=id;
  $('hide-done').checked=true;
  renderMissions();$('missions').scrollIntoView({block:'start'});
  $('reminder').firstElementChild.focus({preventScroll:true});
}
function jumpTo(id){
  $('hide-done').checked=false;
  changeView('missions',byId.get(id).chapter);
  $('row-'+id).scrollIntoView({block:'center'});
  $('check-'+id).focus({preventScroll:true});
}
function bindPlanner(){
  $('show-plan').onclick=showPlan;
  $('show-report').onclick=openReport;
  $('report-chapter').innerHTML=CHAPTERS.map((name,i)=>'<option value="'+i+'">'+chapterLabel(i)+' · '+esc(name)+'</option>').join('');
  $('report-chapter').onchange=drawReport;
  $('review-first').onclick=()=>{$('warning').close();seeReminders($('warning').dataset.item)};
  $('catch-up').onchange=catchCounts;
  for(const b of $('catch-tabs').children)b.onclick=()=>showCatchList(b.getAttribute('aria-controls'));
  $('only-current').onclick=$('proceed').onclick=e=>{
    const id=$('warning').dataset.item;
    const additional=e.currentTarget===$('proceed')&&!$('catch-up').hidden?
      Array.from($('catch-up').querySelectorAll('input:enabled:checked'),input=>input.value):[];
    $('warning').close();mark(id,true,additional);
  };
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const a=b.dataset;
    if(a.review)showDecision(a.review);
    else if(a.decision){
      const id=$('decision').dataset.item;
      $('decision').close();
      if(done.has(id))return;
      persist([[runKey(activeRun,'@review/'+id),a.decision==='auto'?null:a.decision]]);
      renderMissions('check-'+id);
    }else if(a.jump){
      $('plan').close();jumpTo(a.jump);
    }else if(a.openMissed){
      $('plan').close();changeView('missables');statusFilter='missed';renderMissions();$('missions').scrollIntoView();
    }else if(a.status){
      statusFilter=a.status;filter='all';opened.clear();$('hide-done').checked=false;
      renderMissions();document.querySelector('[data-status="'+statusFilter+'"]').focus({preventScroll:true});
    }else if(a.reportList){
      $('report').close();
      changeView('missions',Number($('report-chapter').value));
      reportFilter=a.reportList;$('hide-done').checked=false;
      renderMissions();$('missions').scrollIntoView({block:'start'});
    }
  });
}
