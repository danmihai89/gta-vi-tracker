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
  runs.set(activeRun,savedData.get('@name/'+activeRun)||'Playthrough 1');
}
async function loadProgress(initial=false,recovered=false){
  const before=revision;
  let keys,values;
  await transaction('readonly',store=>{keys=store.getAllKeys();values=store.getAll()});
  if(before!==revision)return false;
  const data=new Map(keys.result.map((key,i)=>[key,values.result[i]]));
  if(!initial&&data.size===savedData.size&&[...data].every(([k,v])=>equalValue(savedData.get(k),v)))return false;
  // A reminder edit can refresh this tab while the mission review is open.
  // Its old selections must never be submitted against the new history token.
  if($('warning').open){
    $('warning').close();
    toast('Progress changed. Review the mission again.');
  }
  savedData=data;
  runs=new Map([['main','Playthrough 1']]);
  for(const [key,name] of data){
    if(typeof key==='string'&&/^@name\/[a-zA-Z0-9_-]+$/.test(key)&&typeof name==='string'&&name.trim()){
      runs.set(key.slice(6),name);
    }
  }
  // An existing tab keeps editing its own run when another tab switches.
  if(initial&&runs.has(data.get('@active')))activeRun=data.get('@active');
  readRun();
  // Retain the successful read for session export if interrupted writes
  // cannot be recovered (for example, when quota remains exhausted).
  if(initial&&!recovered&&[...data].some(([k,v])=>isPending(k,v))){
    try{
      await recoverActions(data);
      return await loadProgress(true,true);
    }catch(error){
      toast('An interrupted save is pending. Export the last readable progress before closing.');
      throw error;
    }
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
// Compare and write under the same IndexedDB lock. The fresh log token catches
// changes even when another tab edited a record back to its previous value.
function writeEdits(edits){
  const expected=new Map(edits.filter(([k])=>k!=='@active').map(([k])=>[k,savedData.get(k)]));
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('progress','readwrite'), store=tx.objectStore('progress');
    let failure;
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(failure||tx.error);
    function write(){
      try{
        for(const [key,value] of edits){
          if(value===null)store.delete(key);else store.put(value,key);
        }
        tx.commit?.();
      }catch(error){failure=error;tx.abort()}
    }
    let pending=expected.size;
    if(!pending)write();
    for(const [key,value] of expected){
      const req=store.get(key);
      req.onsuccess=()=>{
        if(!equalValue(req.result,value)){failure=new Conflict();tx.abort();return}
        if(!--pending)write();
      };
    }
  });
}
function refreshProgress(){
  opened.clear();renderMissions();
  if(view==='map')showAtlas();
  if(view==='tools')showTools();
}
async function reloadConflict(){
  try{await loadProgress();refreshProgress()}catch{storageFailed()}
  toast('Another tab changed this playthrough. Check the latest progress and retry.');
}
// Queue a durable intent before waiting for a read callback. A page may be
// reloaded before that callback runs. Completion consumes the intent in the
// same transaction as the action, never on a different run or log revision.
function stageAction(run,log){
  const entry=log.entries[0], parent=logState(savedData,run).token;
  const key=runKey(run,pendingPrefix+log.token);
  const staged=transaction('readwrite',store=>store.add({run,parent,entry},key));
  // Reserve the read/write transaction now, in click order.
  const applied=finishAction(key);
  return Promise.all([staged,applied]);
}
function finishAction(key){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('progress','readwrite'), store=tx.objectStore('progress');
    const req=store.get(key);
    let incompatible=false;
    tx.onabort=()=>reject(tx.error);
    tx.oncomplete=()=>incompatible?reject(new Conflict()):resolve();
    req.onsuccess=()=>{
      if(!req.result)return;
      const {run,parent,entry}=req.result;
      if(!isPending(key,req.result)||!(parent===null||/^[a-f0-9]{32}$/.test(parent))){tx.abort();return}
      const address=runKey(run,logKey), saved=store.get(address);
      const checks=entry.changes.map(([k])=>store.get(k));
      checks.at(-1).onsuccess=()=>{
        const log=saved.result??{token:null,entries:[]};
        incompatible=log.token!==parent||checks.some((r,i)=>!equalValue(r.result??null,entry.changes[i][1]));
        if(!incompatible){
          for(const [k,,v] of entry.changes)if(v===null)store.delete(k);else store.put(v,k);
          store.put({token:key.slice(-32),entries:[entry,...log.entries].slice(0,40)},address);
        }
        store.delete(key);
        tx.commit?.();
      };
    };
  });
}
async function recoverActions(data){
  const queue=new Map([...data].filter(([k,v])=>isPending(k,v)));
  let conflict=false;
  while(queue.size){
    const next=[...queue].find(([,v])=>!queue.has(runKey(v.run,pendingPrefix+v.parent)));
    if(!next)break;
    const [key]=next;
    queue.delete(key);
    try{await finishAction(key)}catch(e){if(!(e instanceof Conflict))throw e;conflict=true}
  }
  if(conflict)toast('An interrupted edit conflicted with newer progress. Existing records were kept.');
}
function persist(edits,track=true){
  if(track){
    if(edits.every(([k,v])=>equalValue(savedData.get(k)??null,v)))return;
    edits=[...edits,historyEdit(savedData,activeRun,edits)];
  }
  const saving=db&&(track?stageAction(activeRun,edits.at(-1)[1]):transaction('readwrite',store=>{
    for(const [k,v] of edits)if(k==='@active')store.put(v,k);else store.add(v,k);
  }));
  applyEdits(edits);
  if(!saving)return;
  if(++pendingWrites===1){
    $('storage').setAttribute('aria-busy','true');
    $('storage').setAttribute('aria-label','Saving locally');
    $('storage').querySelector('span').textContent='Saving…';
  }
  return saving.then(()=>true,async error=>{
    if(error instanceof Conflict){await reloadConflict();return false}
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
    if(savedData.has(key)&&!Object.hasOwn(records[group],id))throw Error('Unsupported local record. Kept unchanged.');
    if(value===null)delete next[id];else next[id]=value;
    edits.push([key,value]);
  }
  validateRecords({[group]:next});
  return persist(edits);
}
function saveRecord(group,id,value){return saveRecords(group,{[id]:value})}
async function undoAction(id){
  const run=activeRun;
  try{
    const edits=undoEdits(savedData,run,id);
    document.body.inert=true;
    if(db)await writeEdits(edits);
    applyEdits(edits);
    refreshProgress();
    toast('Action undone.');
  }catch(error){
    if(error instanceof Conflict)await reloadConflict();
    else toast(/limit|name is now/.test(error?.message)?error.message:'Cannot undo. Check for later changes or a storage error.');
  }finally{document.body.inert=false}
}
function updateRunLabel(){
  const name=runs.get(activeRun);
  $('run-name').textContent=name;
  $('playthroughs').title='Switch playthrough · '+name;
  $('playthroughs').setAttribute('aria-label',$('playthroughs').title);
  $('save-name').textContent=name;
}
function runList(){
  $('run-list').innerHTML=Array.from(runs,([id,name])=>{
    const run=decodeRun(savedData,id,allowed,missIds);
    const t=tally(GUIDE.filter(r=>!r.ultimate||run.ultimate),run.done);
    return '<button data-run="'+id+'" class="link-row" aria-pressed="'+(id===activeRun)+'"><span><strong>'+esc(name)+'</strong><small>'+t.count+' of '+t.total+' completed</small></span>'+
      (id===activeRun?icon('saved'):icon('down','arrow'))+'</button>';
  }).join('');
  $('rename-name').value=runs.get(activeRun);
  $('run-error').textContent='';
}
function switchRun(id,name){
  if(name)runs.set(id,name);
  if(!runs.has(id))return;
  activeRun=id;
  const edits=[['@active',id]];
  if(name)edits.push(['@name/'+id,name]);
  persist(edits,false);
  $('runs').close();
  $('hide-done').checked=false;
  $('hide-pins').checked=false;
  $('map-search').value='';
  setupMap('heists');resetTools();
  selectedPin=null;
  $('toast').hidden=true;
  $('pinlist').replaceChildren();
  changeView('missions',resumeChapter());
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
        runs.set(activeRun,name);
        persist([['@name/'+activeRun,name]]);
        updateRunLabel();runList();$('runs').close();
      }
    };
  }
  $('run-list').onclick=e=>{
    const button=e.target.closest('[data-run]');
    if(button)switchRun(button.dataset.run);
  };
  $('settings').onclick=$('storage').onclick=()=>{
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
    const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    const name=runs.get(activeRun).replace(/[^a-zA-Z0-9_-]+/g,'-');
    const a=document.createElement('a');a.href=url;a.download='GTA-VI-'+name+'-'+data.savedAt.slice(0,10)+'.json';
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
      const text=await f.text();
      if(token!==uploadToken)return;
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
    }catch(error){$('backup-status').textContent=error instanceof SyntaxError?'The selected file is not a JSON backup.':error.message}
  };
  $('apply').onclick=async()=>{
    if(!backup)return;
    const copy=backup;cancelImport();
    $('prefs').inert=true;
    const prevent=e=>e.preventDefault();
    $('prefs').addEventListener('cancel',prevent);
    try{
      if(destination!==activeRun||previewToken!==logState(savedData,activeRun).token)throw new Conflict();
      const edits=[...restoreEdits(activeRun,copy,allowed,missIds),
        ...recordEdits(activeRun,copy.records,records,savedData),writeLog(activeRun)];
      if(db)await writeEdits(edits);
      applyEdits(edits);
      refreshProgress();
      $('backup-status').textContent='Backup restored.'+(db?'':' Export before closing this page.');
    }catch(error){
      if(error instanceof Conflict)await reloadConflict();
      $('backup-status').textContent=error instanceof Conflict?'Progress changed. Review the file again before importing.':'The import failed. Your previous progress is unchanged.';
    }finally{$('prefs').inert=false;$('prefs').removeEventListener('cancel',prevent)}
  };
}
