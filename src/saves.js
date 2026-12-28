// Version 1 intentionally retains the original database, store and primary keys.
let db=null, revision=0, pendingWrites=0, activeRun='main', savedData=new Map();
let records;
let done=new Set(), review=new Map(), ultimate=false;
let runs=new Map([['main','Playthrough 1']]);

function storageStatus(ok) {
  $('storage').classList.toggle('warn',!ok);
  $('storage').innerHTML=icon(ok?'saved':'warning')+'<span>'+(ok?'Saved locally':'Session only')+'</span>';
  $('storage').title=ok?'Saved locally · Open backups':'Temporary progress · Export a backup';
  $('storage').setAttribute('aria-label',$('storage').title);
  $('alert').hidden=ok;
  $('alert').textContent=ok?'':'Local storage is unavailable. Progress is temporary. Export each playthrough in Settings before closing this page.';
  $('save-note').textContent=ok?
    'Only this browser on this device has your saves. Export each playthrough before switching browsers, moving the file or clearing site data. Import replaces only the active playthrough.' :
    'IndexedDB is unavailable. Export each playthrough before closing this page and import it next time.';
}
function storageFailed() {
  db?.close();db=null;storageStatus(false);
}
function openStorage(player='main') {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('gta-vi-offline-checklist'+(player==='main'?'':'-'+player),1);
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
    try {
      work(tx.objectStore('progress'));
      // Queue all writes synchronously and commit before a reload can abort them.
      if(mode==='readwrite')tx.commit?.();
    }
    catch(error){tx.abort();reject(error);return}
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error);
  });
}
function readRun(){
  ({done,review,ultimate}=decodeRun(savedData,activeRun,allowed,missIds));
  records=readRecords(savedData,activeRun);
  const name=savedData.get('@name/'+activeRun);
  runs.set(activeRun,typeof name==='string'&&name.trim()?name:'Playthrough 1');
}
function installProgress(data,initial=false){
  // A reminder edit can refresh this tab while the mission review is open.
  // Its old selections must never be submitted against the new history token.
  if($('warning').open||$('decision').open){
    $('warning').close();$('decision').close();
    toast('Progress changed. Review the mission again.');
  }
  $('entry-menu').close();
  savedData=data;
  runs=new Map([['main','Playthrough 1']]);
  for(const [key,name] of data){
    if(typeof key==='string'&&/^@name\/[a-zA-Z0-9_-]+$/.test(key)&&typeof name==='string'&&name.trim()){
      runs.set(key.slice(6),name);
    }
  }
  // An existing tab keeps editing its own run when another tab switches.
  if(initial)activeRun=runs.has(data.get('@active'))?data.get('@active'):'main';
  readRun();
}
async function loadProgress(initial=false,recovered=false){
  const before=revision,source=db;
  let keys,values;
  await transaction('readonly',store=>{keys=store.getAllKeys();values=store.getAll()});
  if(source!==db||before!==revision)return false;
  const data=new Map(keys.result.map((key,i)=>[key,values.result[i]]));
  if(!initial&&data.size===savedData.size&&[...data].every(([k,v])=>equalValue(savedData.get(k),v)))return false;
  installProgress(data,initial);
  // Retain the successful read for session export if interrupted writes
  // cannot be recovered (for example, when quota remains exhausted).
  if(initial&&!recovered&&[...data].some(([k,v])=>isPending(k,v))){
    try{
      await recoverActions(data);
    }catch(error){
      toast('An interrupted save is pending. Export the last readable progress before closing.');
      // Earlier actions may already have committed. Refresh the export snapshot
      // without retrying pending writes, then fall back to session-only mode.
      await loadProgress(true,true);
      throw error;
    }
    return loadProgress(true,true);
  }
  return true;
}
function applyEdits(edits){
  revision++;
  for(const [key,value] of edits){
    if(value===null)savedData.delete(key);else savedData.set(key,value);
  }
  readRun();
}
class Conflict extends Error {}
// Queue these reads before the per-key checks. IndexedDB delivers requests
// in order, so the final check sees all names under the same write lock.
function nameConflictCheck(store,edits){
  const rename=edits.find(([key])=>key.startsWith('@name/'));
  if(!rename)return ()=>false;
  const range=IDBKeyRange.bound('@name/','@name/\uffff');
  const keys=store.getAllKeys(range),names=store.getAll(range);
  return ()=>nameTaken(new Map(keys.result.map((key,i)=>[key,names.result[i]])),...rename);
}
// Compare and write under the same IndexedDB lock. The fresh log token catches
// changes even when another tab edited a record back to its previous value.
function writeEdits(edits){
  const expected=new Map(),absent=new Set();
  for(const [key] of edits){
    if(key==='@active')continue;
    if(savedData.has(key))expected.set(key,savedData.get(key));
    else absent.add(key);
  }
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('progress','readwrite'), store=tx.objectStore('progress');
    const duplicate=nameConflictCheck(store,edits);
    let failure;
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(failure||tx.error);
    function write(){
      try{
        if(duplicate()){failure=new Conflict();tx.abort();return}
        for(const [key,value] of edits){
          if(value===null){
            if(!absent.has(key))store.delete(key);
          }else store.put(value,key);
        }
        tx.commit?.();
      }catch(error){failure=error;tx.abort()}
    }
    // A restore covers every checklist address. Check absence in one request
    // under the same lock, including keys inserted since the preview.
    let pending=expected.size+Number(!!absent.size);
    function checked(matches){
      if(!matches){failure=new Conflict();tx.abort();return}
      if(!--pending)write();
    }
    if(!pending)write();
    if(absent.size){
      const keys=store.getAllKeys();
      keys.onsuccess=()=>checked(!keys.result.some(key=>absent.has(key)));
    }
    for(const [key,value] of expected){
      const req=store.get(key);
      req.onsuccess=()=>checked(equalValue(req.result,value));
    }
  });
}
function refreshProgress(keepDraft=false){
  opened.clear();renderMissions();
  if(view==='map')refreshAtlas(keepDraft);
  if(view==='tools')showTools();
  // An edit can remove the last match for a filter or the selected pin.
  updateViewURL(true);
}
async function reloadConflict(){
  try{await loadProgress();refreshProgress(true)}catch{storageFailed()}
  toast('Another tab changed this playthrough. Check the latest progress and retry.');
}
// Queue a durable intent before waiting for a read callback. A page may be
// reloaded before that callback runs. Completion consumes the intent in the
// same transaction as the action, never on a different run or log revision.
function stageAction(run,log,create=false){
  const entry=log.entries[0], parent=logState(savedData,run).token;
  const key=runKey(run,pendingPrefix+log.token);
  const intent={run,parent,entry};
  if(create){
    intent.create=true;
    intent.previous=savedData.get('@active')??null;
  }
  const staged=transaction('readwrite',store=>store.add(intent,key));
  // Commit every intent in this turn before queuing any read callbacks.
  // Otherwise a reload can abort the later writes behind the first callback.
  const applied=Promise.resolve().then(()=>finishAction(key));
  return Promise.all([staged,applied]);
}
function finishAction(key,recovering=false){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('progress','readwrite'), store=tx.objectStore('progress');
    const req=store.get(key);
    let incompatible=false,failure;
    tx.onabort=()=>reject(failure||tx.error);
    tx.oncomplete=()=>incompatible?reject(new Conflict()):resolve();
    const guarded=work=>()=>{
      try{work()}catch(error){failure=error;tx.abort()}
    };
    req.onsuccess=guarded(()=>{
      if(!req.result)return;
      const {run,parent,entry,create,previous}=req.result;
      if(!isPending(key,req.result)){tx.abort();return}
      // get() returns undefined both for a missing key and for a stored
      // undefined value. When expecting absence, check the key itself.
      const readExpected=(k,before)=>before===null?store.getKey(k):store.get(k);
      const address=runKey(run,logKey), saved=readExpected(address,parent);
      const active=create&&recovering&&store.get('@active');
      const duplicate=nameConflictCheck(store,entry.changes.map(([k,,v])=>[k,v]));
      const checks=entry.changes.map(([k,before])=>readExpected(k,before));
      checks.at(-1).onsuccess=guarded(()=>{
        const log=saved.result;
        incompatible=(parent===null?log!==undefined:!validLog(run,log)||log.token!==parent)||duplicate()||
          checks.some((r,i)=>!equalValue(r.result,entry.changes[i][1]??undefined));
        if(!incompatible){
          for(const [k,,v] of entry.changes)if(v===null)store.delete(k);else store.put(v,k);
          if(create){
            // A later explicit switch in another tab takes precedence on recovery.
            if(!active||(active.result??null)===previous)store.put(run,'@active');
          }else store.put({token:key.slice(-32),entries:[entry,...(log?.entries??[])].slice(0,40)},address);
        }
        store.delete(key);
        tx.commit?.();
      });
    });
  });
}
async function recoverActions(data){
  const queue=new Map([...data].filter(([k,v])=>isPending(k,v)));
  let conflict=false;
  while(queue.size){
    const next=[...queue].find(([,v])=>!queue.has(runKey(v.run,pendingPrefix+v.parent)));
    if(!next)throw Error('Interrupted edits have circular dependencies.');
    const [key]=next;
    queue.delete(key);
    try{await finishAction(key,true)}catch(e){if(!(e instanceof Conflict))throw e;conflict=true}
  }
  if(conflict)toast('An interrupted edit conflicted with newer progress. Existing records were kept.');
}
function rejectEdit(error){
  if($('editor').open)throw error;
  refreshProgress();
  if($('prefs').open)$('backup-status').textContent=error.message;
  else if($('runs').open)$('run-error').textContent=error.message;
  else toast(error.message);
  return false;
}
function persist(edits,switchTo){
  const previousRun=activeRun;
  let saving;
  if(switchTo){
    const name=edits.find(([key])=>key==='@name/'+switchTo);
    if(remote&&pendingWrites){
      $('run-error').textContent='Wait for the server save to finish.';
      return false;
    }
    if(db)saving=name?stageAction(switchTo,historyEdit(savedData,switchTo,[name])[1],true):writeEdits(edits);
    activeRun=switchTo;
  }else{
    if(edits.every(([k,v])=>equalValue(savedData.get(k)??null,v)))return;
    try{edits=[...edits,historyEdit(savedData,activeRun,edits)]}
    catch(error){return rejectEdit(error)}
    if(db)saving=stageAction(activeRun,edits.at(-1)[1]);
  }
  if(remote)return remote.save(edits,previousRun);
  applyEdits(edits);
  if(!saving)return;
  if(++pendingWrites===1){
    $('storage').setAttribute('aria-busy','true');
    $('storage').setAttribute('aria-label','Saving locally');
    $('storage').querySelector('span').textContent='Saving…';
  }
  return saving.then(()=>true,async error=>{
    if(error instanceof Conflict){
      if(switchTo)activeRun=previousRun;
      await reloadConflict();return false;
    }
    storageFailed();
    return true; // Session-only progress remains exportable.
  }).finally(()=>{
    if(--pendingWrites)return;
    $('storage').removeAttribute('aria-busy');
    if(db)storageStatus(true);
  });
}
function saveRecords(group,changes){
  const edits=[];
  const next={...records[group]};
  for(const [id,value] of Object.entries(changes)){
    const key=recordKey(activeRun,group,id);
    if(value===null)delete next[id];else next[id]=value;
    edits.push([key,value]);
  }
  try{validateRecords({[group]:next})}catch(error){return rejectEdit(error)}
  return persist(edits);
}
function saveRecord(group,id,value){return saveRecords(group,{[id]:value})}
async function undoAction(id,focus){
  const run=activeRun;
  try{
    const edits=undoEdits(savedData,run,id);
    document.body.inert=true;
    if(remote){
      if(!await remote.save(edits))return;
    }else{
      if(db)await writeEdits(edits);
      applyEdits(edits);
    }
    refreshProgress();
    toast('Action undone.');
  }catch(error){
    if(error instanceof Conflict)await reloadConflict();
    else toast(/limit|name is now/.test(error?.message)?error.message:'Cannot undo. Check for later changes or a storage error.');
  }finally{document.body.inert=false;focus?.()}
}
function updateRunLabel(){
  const name=runs.get(activeRun);
  $('run-name').textContent=name;
  showPlayerName();
  $('save-name').textContent=name;
}
function runList(){
  $('run-list').innerHTML=Array.from(runs,([id,name])=>{
    const run=decodeRun(savedData,id,allowed,missIds);
    const t=tally(GUIDE.filter(r=>!r.ultimate||run.ultimate),run.done);
    return '<button data-run="'+id+'" class="link-row" aria-pressed="'+(id===activeRun)+'"><span><strong>'+esc(name)+'</strong><small>'+t.count+' of '+t.total+' completed</small></span>'+
      (id===activeRun?icon('saved'):icon('down','arrow'))+'</button>';
  }).join('');
  $('rename-name').value=$('rename-name').defaultValue=runs.get(activeRun);
  $('run-error').textContent='';
}
async function switchRun(id,name){
  if(!name&&!runs.has(id))return;
  const edits=[['@active',id]];
  if(name)edits.push(['@name/'+id,name]);
  const saving=persist(edits,id);
  if(saving===false)return;
  $('runs').close();
  resetPlaythroughView();
  if(name&&saving){
    // Reserve the name before accepting edits in the new playthrough.
    document.body.inert=true;
    try{
      if(await saving===false){
        changeView('missions',{chapter:resumeChapter()});runList();
        $('run-error').textContent=remote?'Could not create playthrough. Check the latest list and retry.':'Choose a different name. Another tab changed the playthrough list.';
        $('runs').showModal();
      }
    }finally{document.body.inert=false}
  }
}
function resetPlaythroughView(){
  $('hide-done').checked=false;
  $('hide-pins').checked=false;
  $('map-search').value='';
  setupMap('heists');resetTools();
  selectedPin=null;
  $('toast').hidden=true;
  $('pinlist').replaceChildren();
  changeView('missions',{chapter:resumeChapter()});
  window.scrollTo(0,0);
}
function bindSaves(){
  $('playthroughs').onclick=()=>{
    $('new-name').value='';
    runList();
    $('runs').showModal();
  };
  for(const action of ['new','rename']){
    $(action+'-form').onsubmit=e=>{
      e.preventDefault();
      const name=$(action+'-name').value.trim();
      const duplicate=[...runs].some(([id,n])=>(action==='new'||id!==activeRun)&&normalize(n)===normalize(name));
      if(!name||duplicate){
        $('run-error').textContent=name?'Choose a different name.':'Enter a playthrough name.';
        $(action+'-name').focus();return;
      }
      if(action==='new'){
        const id=newId();
        switchRun(id,name);
      }
      else {
        if(persist([['@name/'+activeRun,name]])===false)return;
        updateRunLabel();runList();$('runs').close();
      }
    };
  }
  $('run-list').onclick=e=>{
    const button=e.target.closest('[data-run]');
    if(button)switchRun(button.dataset.run);
  };
  $('settings').onclick=$('storage').onclick=()=>{
    $('location-error').textContent='';
    $('restore').hidden=true;$('backup-status').textContent='';$('prefs').showModal();
  };
  $('about').onclick=$('info').onclick=()=>$('notes').showModal();
  $('ultimate').onchange=()=>{
    persist([[runKey(activeRun,'edition'),$('ultimate').checked||null]]);
    refreshProgress();
  };
  $('export').onclick=()=>{
    const data={format:'vi-tracker',version:1,records,ultimate,done:[...done],savedAt:new Date().toISOString()};
    if(review.size)data.review=Object.fromEntries(review);
    // Keep every run, in its displayed order, if older local data has tied ranks.
    const list=orderedHeists();
    if(new Set(list.map(([,row])=>row.rank)).size!==list.length){
      const heists=Object.fromEntries(list.map(([id,row],rank)=>[id,{...row,rank}]));
      data.records={...records,heists};
      $('backup-status').textContent='Duplicate heist positions were renumbered in the exported copy only. The displayed order was kept.';
    }
    let recovery=false;
    try{validateBackup(data,allowed,missIds)}
    catch(error){
      recovery=true;
      $('backup-status').textContent=error.message+' Recovery copy only. It cannot be imported as saved. Your local records were kept.';
    }
    const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    const player=$('player-name').textContent;
    const label=(remote?'server-':'')+(player?player+'-':'')+runs.get(activeRun);
    const name=label.replace(/[^a-zA-Z0-9_-]+/g,'-');
    const a=document.createElement('a');a.href=url;a.download='GTA-VI-'+(recovery?'recovery-':'')+name+'-'+data.savedAt.slice(0,10)+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
  };
  let backup, uploadToken=0, destination, previewToken;
  $('import').onclick=()=>$('upload').click();
  function cancelImport(){uploadToken++;backup=null;$('restore').hidden=true}
  $('prefs').addEventListener('close',cancelImport);
  $('cancel').onclick=cancelImport;
  $('upload').onchange=async()=>{
    const f=$('upload').files[0];$('upload').value='';if(!f)return;
    cancelImport();
    const token=uploadToken;
    try{
      // Allow a full journal, plan, slot list and all notes even when each
      // character takes six bytes as a JSON escape.
      if(f.size>80000000)throw Error('This file is too large to be a tracker backup.');
      const bytes=await f.arrayBuffer();
      if(token!==uploadToken)return;
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
      catch{throw Error('Invalid UTF-8 in the selected backup. Your progress has not changed.')}
      const data=JSON.parse(text);
      backup=validateBackup(data,allowed,missIds);
      destination=activeRun;
      previewToken=logState(savedData,activeRun).token;
      const replace=[],keep=[];
      for(const [group,label] of Object.entries(groups)){
        const rows=backup.records?.[group];
        if(rows)replace.push(label+' ('+Object.keys(rows).length+')');else keep.push(label);
      }
      $('backup-status').textContent='';
      $('restore-note').textContent='Replace '+done.size+' checks in “'+runs.get(activeRun)+'” with '+backup.done.length+
        ' checks and the '+(backup.ultimate?'Ultimate':'Standard')+' edition setting? '+
        (data.review?'Replace manual decisions ('+Object.keys(backup.review).length+'). ':'No decisions included. Reset reviews to automatic. ')+
        (replace.length?'Replace these groups, including empty ones — '+replace.join(', ')+'. ':'')+
        (keep.length?'Keep missing groups — '+keep.join(', ')+'. ':'')+
        'Undo history will be cleared for this playthrough. Its name and all other playthroughs stay unchanged.';
      $('restore').hidden=false;
    }catch(error){
      if(token===uploadToken)$('backup-status').textContent=error instanceof SyntaxError?'The selected file is not a JSON backup.':error.message;
    }
  };
  $('apply').onclick=async()=>{
    if(!backup)return;
    const copy=backup;cancelImport();
    $('backup-status').textContent='Restoring… Keep this page open until the restore finishes.';
    $('prefs').inert=true;
    const prevent=e=>e.preventDefault();
    $('prefs').addEventListener('cancel',prevent);
    try{
      if(destination!==activeRun||previewToken!==logState(savedData,activeRun).token)throw new Conflict();
      const base=restoreEdits(activeRun,copy,allowed,missIds);
      checkStoredValues(savedData,activeRun,base);
      if(logState(savedData,activeRun).invalid)throw Error('Unsupported local history.');
      const edits=[...base,
        ...recordEdits(activeRun,copy.records,records,savedData),writeLog(activeRun)];
      if(remote){
        if(!await remote.save(edits)){
          $('backup-status').textContent='Restore not confirmed. Check server progress before trying again.';
          return;
        }
      }else{
        if(db)await writeEdits(edits);
        applyEdits(edits);
      }
      refreshProgress();
      $('backup-status').textContent='Backup restored.'+(db||remote?'':' Export before closing this page.');
    }catch(error){
      if(error instanceof Conflict&&!remote)await reloadConflict();
      $('backup-status').textContent=error instanceof Conflict?'Progress changed. Review the file again before importing.':'The import failed. Your previous progress is unchanged.';
    }finally{$('prefs').inert=false;$('prefs').removeEventListener('cancel',prevent)}
  };
}
