// Only the optional server enables network access in the HTML it serves.
const hosted=location.protocol!=='file:'&&document.documentElement.hasAttribute('data-home-server');
let remote=null,playerId='main',players=[{id:'main',name:'Player 1'}];
class MissingPlayer extends Error {}
const preferenceKey='vi-tracker:';
function preference(key,fallback){
  try{return localStorage.getItem(preferenceKey+key)||fallback}catch{return fallback}
}
function remember(key,value){
  try{localStorage.setItem(preferenceKey+key,value)}
  catch{toast('This browser cannot remember the selection after reload.')}
}
function showPlayerName(){
  const name=players.find(p=>p.id===playerId)?.name||'Player 1';
  $('player-name').textContent=remote||players.length>1||name!=='Player 1'?name:'';
  $('runs-player').textContent=$('settings-player').textContent=name;
  $('playthroughs').title='Switch playthrough or player · '+name+' · '+runs.get(activeRun);
  $('playthroughs').setAttribute('aria-label',$('playthroughs').title);
}

// The original database holds the local directory. Each additional player
// uses its own database so every existing playthrough key remains unchanged.
async function localPlayers(change){
  const directory=await openStorage();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=directory.transaction('progress',change?'readwrite':'readonly');
      const store=tx.objectStore('progress'),range=IDBKeyRange.bound('@player/','@player/\uffff');
      const keys=store.getAllKeys(range),names=store.getAll(range);
      const list=new Map([['main','Player 1']]);
      let error;
      tx.onabort=()=>reject(error||tx.error);
      tx.oncomplete=()=>resolve([...list].map(([id,name])=>({id,name})));
      names.onsuccess=()=>{
        keys.result.forEach((key,i)=>{
          const id=key.slice(8);
          if((id==='main'||isToken(id))&&validPlayerName(names.result[i]))list.set(id,names.result[i]);
        });
        if(!change)return;
        const {id,name,previous}=change;
        if(list.get(id)!==previous||[...list].some(([k,n])=>k!==id&&normalize(n)===normalize(name))){
          error=Error('Name taken or player changed. Check the list and retry.');
          tx.abort();return;
        }
        list.set(id,name);
        store.put(name,'@player/'+id);
      };
    });
  }finally{directory.close()}
}
function playerList(){
  showPlayerName();
  $('player-list').innerHTML=players.map(({id,name})=>
    '<button class="link-row" data-player="'+esc(id)+'" aria-pressed="'+(id===playerId)+'"><span><strong>'+esc(name)+
    '</strong></span>'+icon(id===playerId?'saved':'down')+'</button>').join('');
}
async function openPlayer(mode,id){
  const server=mode==='server';
  const list=server?await api('players'):await localPlayers();
  if(!list.some(p=>p.id===id)){
    // A server or browser database may have been restored from an older copy.
    // Require a fresh choice instead of editing a different player silently.
    if(preference(mode)===id)remember(mode,'main');
    throw new MissingPlayer('Previous player unavailable. Retry to open the first profile.');
  }
  const next=server?await ServerSave.open(id):null;
  const local=server?null:await openStorage(id);
  // Do not release the current save before the new source is available.
  remote?.close();db?.close();
  players=list;playerId=id;remote=next;db=local;
  revision=0;
  if(remote)remote.start();
  else{
    installProgress(new Map(),true);
    db.onversionchange=db.onclose=()=>{if(db===local)storageFailed()};
    try{await loadProgress(true);storageStatus(true)}
    catch{storageFailed()}
  }
  $('save-location').value=mode;
}
async function startPlayer(){
  let mode=hosted&&preference('location')==='server'?'server':'browser';
  for(;;){
    try{
      await openPlayer(mode,preference(mode,'main'));
      return;
    }catch(error){
      if(mode==='browser'){
        storageFailed();
        if(error instanceof MissingPlayer)$('alert').textContent+=' Reload to open the first profile.';
        return;
      }
      // A server outage must never produce an editable empty server save.
      const dialog=$('connection');
      dialog.querySelector('p').textContent=error.message+' Browser saves are separate.';
      dialog.oncancel=e=>e.preventDefault();
      dialog.showModal();
      mode=await new Promise(resolve=>{
        $('retry-server').onclick=()=>resolve('server');
        $('use-browser').onclick=()=>resolve('browser');
      });
      dialog.close();
      if(mode==='browser')remember('location',mode);
    }
  }
}
function bindPlayers(){
  const location=$('save-location');
  location.options[1].disabled=!hosted;
  $('location-note').textContent=hosted?
    'Each location has separate players and progress. Switching never copies saves. Use a backup to transfer a playthrough.':
    'This copy uses browser saves. For shared saves, open the URL served by the tracker’s Node.js service.';
  const currentMode=()=>remote?'server':'browser';
  async function change(dialog,work){
    const error=$(dialog==='players'?'player-error':'location-error');
    error.textContent='';
    if(pendingWrites||(!remote&&!db&&revision)){
      error.textContent=pendingWrites?'Wait for saving to finish.':'Export temporary playthroughs before closing this page. Switching is unavailable during a temporary session.';
      location.value=currentMode();
      return;
    }
    const prevent=e=>e.preventDefault();
    $(dialog).addEventListener('cancel',prevent);
    $(dialog).inert=true;
    try{await work()}
    catch(e){
      error.textContent=e.message||'Cannot open saves. Check storage and retry.';
      location.value=currentMode();
    }finally{
      $(dialog).inert=false;$(dialog).removeEventListener('cancel',prevent);
    }
  }
  async function select(mode,id){
    await openPlayer(mode,id);
    remember(mode,id);remember('location',mode);
    $('players').close();$('runs').close();$('prefs').close();
    resetPlaythroughView();
  }
  location.onchange=()=>change('prefs',()=>select(location.value,preference(location.value,'main')));
  $('switch-player').onclick=$('manage-players').onclick=()=>{
    $('players-note').textContent=remote?
      'Shared on this server. Anyone with access can edit all profiles. Each device chooses its own player and playthrough.':
      'Saved in this browser. Each player has separate playthroughs and backups.';
    $('new-player').value='';
    $('player-list').replaceChildren();
    $('players').showModal();
    change('players',async()=>{
      if(!remote)players=await localPlayers();
      playerList();
      $('player-label').value=$('player-label').defaultValue=$('settings-player').textContent;
    });
  };
  $('player-list').onclick=e=>{
    const button=e.target.closest('[data-player]');
    if(!button)return;
    if(button.dataset.player===playerId){$('players').close();return}
    change('players',()=>select(currentMode(),button.dataset.player));
  };
  for(const create of [false,true]){
    $(create?'create-player':'rename-player').onsubmit=e=>{
      e.preventDefault();
      change('players',async()=>{
        const name=$(create?'new-player':'player-label').value.trim();
        if(!validPlayerName(name))throw Error('Enter a player name.');
        const update=create?{name}:{name,id:playerId,previous:$('player-label').defaultValue};
        let id;
        if(remote){
          const result=await api('players','POST',update);
          id=result.id;players=result.players;
        }else{
          id=update.id??newId();
          players=await localPlayers({...update,id});
        }
        if(create)await select(currentMode(),id);
        else{showPlayerName();$('players').close()}
      });
    };
  }
}
