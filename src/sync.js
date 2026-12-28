// Resolve API calls next to index.html so a reverse proxy can mount the tracker
// under a directory and strip the directory prefix before forwarding.
const saveApi = new URL('api/', location.href);

async function api(path,method='GET',body){
  if(!hosted)throw Error('Open the tracker from its home server.');
  let response,data;
  try{
    response=await fetch(new URL(path,saveApi),{method,mode:'same-origin',redirect:'error',cache:'no-store',
      signal:AbortSignal.timeout(12000),
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    data=await response.json();
  }catch{throw Error('Cannot reach the home server. Check your connection and retry.')}
  if(!response.ok){
    if(response.status===409)throw new Conflict(data.error);
    throw Error(data.error||'Server save unavailable.');
  }
  return data;
}

// One stream per server tab. Only names and versions are broadcast. Progress
// is fetched for the selected player and never enters the browser database.
class ServerSave {
  static async open(id){
    const path='players/'+id;
    return new ServerSave(path,await api(path));
  }
  constructor(path,{version,entries}){
    this.path=path;
    this.version=version;
    this.confirmed=new Map(entries);
    this.runKey='run:'+path;
    this.notice='';
    this.queue=Promise.resolve();
    this.request=0;
  }
  start(){
    const initial=new Map(this.confirmed);
    initial.set('@active',preference(this.runKey,'main'));
    installProgress(initial,true);
    this.status();
    this.connect();
  }
  close(){
    this.stream?.close();
    clearTimeout(this.retry);
  }
  connect(){
    this.close();
    const stream=this.stream=new EventSource(new URL('events',saveApi));
    stream.onmessage=event=>{
      if(remote!==this||this.stream!==stream)return;
      const list=JSON.parse(event.data);
      const current=list.find(p=>p.id===playerId);
      if(!current){this.disconnected();return}
      players=list;
      if($('players').open)playerList();else showPlayerName();
      this.offline=false;
      this.announced=current.version;
      if(this.announced!==this.version)this.refresh();
      this.status();
    };
    stream.onerror=()=>{
      if(remote!==this||this.stream!==stream)return;
      this.disconnected();
    };
  }
  disconnected(){
    this.offline=true;
    this.status();
    this.close();
    this.retry=setTimeout(()=>this.connect(),2500);
  }
  status(){
    const busy=pendingWrites>0;
    const label=busy?'Saving…':this.offline?'Reconnecting…':this.notice?'Check save':'On server';
    $('storage').classList.toggle('warn',!!this.offline||!!this.notice);
    $('storage').innerHTML=icon(this.offline||this.notice?'warning':'server')+'<span>'+label+'</span>';
    $('storage').title=label+' · Home server · Open backups';
    $('storage').setAttribute('aria-label',$('storage').title);
    if(busy)$('storage').setAttribute('aria-busy','true');else $('storage').removeAttribute('aria-busy');
    const warning=this.offline?'Live updates paused. Reconnecting to the home server. ':'';
    $('alert').textContent=warning+this.notice;
    $('alert').hidden=!$('alert').textContent;
    $('save-note').textContent=warning+this.notice+' Server changes are shared with all devices on this profile. Wait for saving to finish before closing the page.';
  }
  showConfirmed(){
    installProgress(new Map(this.confirmed));
    refreshProgress(true);
    if($('plan').open)showPlan();
    if($('report').open)drawReport();
    if($('runs').open){
      const draft=$('rename-name').value;
      const edited=draft!==$('rename-name').defaultValue;
      runList();
      if(edited&&draft!==runs.get(activeRun)){
        $('rename-name').value=draft;
        $('run-error').textContent='The playthrough changed. Check its current name before renaming.';
      }
    }
  }
  async refresh(){
    if(pendingWrites)return;
    const request=++this.request;
    try{
      const data=await api(this.path);
      if(remote!==this||this.request!==request)return;
      if(data.version===this.version)return;
      this.confirmed=new Map(data.entries);
      this.version=data.version;
      this.showConfirmed();
    }catch{
      if(remote===this&&this.request===request)this.disconnected();
    }
  }
  async save(edits,previousRun=activeRun){
    const run=activeRun,changes=edits.filter(([k])=>k!=='@active');
    applyEdits(edits);
    if(!changes.length){
      remember(this.runKey,run);
      return true;
    }
    // Render immediately, but submit in order against the last acknowledged
    // version. A failed operation cancels every edit built on top of it.
    this.request++;
    if(!pendingWrites)this.announced=null;
    pendingWrites++;
    this.status();
    const write=this.queue=this.queue.then(async()=>{
      const result=await api(this.path,'PATCH',{version:this.version,run,edits:changes});
      this.version=result.version;
      for(const [k,v] of changes)if(v===null)this.confirmed.delete(k);else this.confirmed.set(k,v);
      if(run!==previousRun)remember(this.runKey,run);
      this.notice='';
    });
    try{await write;return true}
    catch(error){
      if(this.queue===write){
        activeRun=previousRun;
        this.notice=error instanceof Conflict?
          'Another device changed this profile. Your pending edits were rejected. Review the latest progress and retry.':
          'Server save not confirmed. '+error.message+' Check the latest progress before retrying.';
        this.showConfirmed();
        toast(this.notice);
      }
      return false;
    }finally{
      if(!--pendingWrites){
        this.queue=Promise.resolve();
        if(this.notice||this.announced&&this.announced!==this.version)this.refresh();
      }
      this.status();
    }
  }
}
window.addEventListener('beforeunload',event=>{
  if(remote&&pendingWrites){event.preventDefault();event.returnValue=true}
});
