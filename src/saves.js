// Version 1 intentionally retains the original database, store and primary keys.
let db=null, revision=0, pendingWrites=0, activeRun='main', savedData=new Map();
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
}
async function loadProgress(initial=false){
  const before=revision;
  let keys,values;
  await transaction('readonly',store=>{keys=store.getAllKeys();values=store.getAll()});
  if(before!==revision)return false;
  const data=new Map(keys.result.map((key,i)=>[key,values.result[i]]));
  if(!initial&&data.size===savedData.size&&[...data].every(([k,v])=>savedData.get(k)===v))return false;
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
  return true;
}
function applyEdits(edits){
  revision++;
  for(const [key,value] of edits){
    if(value===null)savedData.delete(key);else savedData.set(key,value);
  }
  readRun();
}
function writeEdits(edits){
  return transaction('readwrite',store=>{
    for(const [key,value] of edits){
      if(value===null)store.delete(key);else store.put(value,key);
    }
  });
}
function persist(edits){
  applyEdits(edits);
  if(!db)return;
  if(++pendingWrites===1){
    $('storage').setAttribute('aria-busy','true');
    $('storage').setAttribute('aria-label','Saving locally');
    $('storage').querySelector('span').textContent='Saving…';
  }
  writeEdits(edits).catch(storageFailed).finally(()=>{
    if(--pendingWrites)return;
    $('storage').removeAttribute('aria-busy');
    if(db)storageStatus(true);
  });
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
  persist(edits);
  $('runs').close();
  $('hide-done').checked=false;
  $('hide-pins').checked=false;
  $('map-search').value='';
  $('group').value='banks';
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
        const id=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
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
    opened.clear();renderMissions();
    if(view==='map')showAtlas();
  };
  $('export').onclick=()=>{
    const data={format:'vi-tracker',version:1,ultimate,done:[...done],savedAt:new Date().toISOString()};
    if(review.size)data.review=Object.fromEntries(review);
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    const name=runs.get(activeRun).replace(/[^a-zA-Z0-9_-]+/g,'-');
    const a=document.createElement('a');a.href=url;a.download='GTA-VI-'+name+'-'+data.savedAt.slice(0,10)+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);
  };
  let backup, uploadToken=0;
  $('import').onclick=()=>$('upload').click();
  $('prefs').addEventListener('close',()=>{uploadToken++;backup=null});
  $('upload').onchange=async()=>{
    const f=$('upload').files[0];$('upload').value='';if(!f)return;
    const token=++uploadToken;
    $('restore').hidden=true;backup=null;
    try{
      if(f.size>1000000)throw new Error('This file is too large to be a tracker backup.');
      const text=await f.text();
      if(token!==uploadToken)return;
      backup=validateBackup(JSON.parse(text),allowed,missIds);
      $('backup-status').textContent='';
      $('restore-note').textContent='Replace '+done.size+' check marks in “'+runs.get(activeRun)+'” with '+backup.done.length+' from this backup? This also replaces its edition and missable decisions. Other playthroughs are unchanged.';
      $('restore').hidden=false;
    }catch(error){$('backup-status').textContent=error instanceof SyntaxError?'The selected file is not a JSON backup.':error.message}
  };
  $('cancel').onclick=()=>{backup=null;$('restore').hidden=true};
  $('apply').onclick=async()=>{
    if(!backup)return;
    const edits=restoreEdits(activeRun,backup,allowed,missIds);
    backup=null;$('restore').hidden=true;
    $('prefs').inert=true;
    try{
      if(db)await writeEdits(edits);
      applyEdits(edits);
      opened.clear();renderMissions();
      if(view==='map')showAtlas();
      $('backup-status').textContent='Backup restored.'+(db?'':' Export before closing this page.');
    }catch{$('backup-status').textContent='The import failed. Your previous progress is unchanged.'}
    finally{$('prefs').inert=false}
  };
}
