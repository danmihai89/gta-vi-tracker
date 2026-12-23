// Portable records have fixed namespaces. Neither backup keys nor history
// entries may supply arbitrary IndexedDB addresses.
const groups={
  notes:'Notes', bookmarks:'Bookmarks', codes:'Codes', solved:'Solved sites',
  found:'Collectibles', requirements:'In-game counts', awards:'Unlocks', settings:'Platform',
  journal:'Journal', heists:'Heists', slots:'Save slots', dismissed:'Dismissed reminders'
};
const localPrefix='@tracker/v1/';
const logKey='@tracker/history';
const recordKey=(run,group,id)=>runKey(run,localPrefix+group+'/'+id);
const newId=()=>Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function equalValue(a,b){
  if(a===b)return true;
  if(!isObject(a)||!isObject(b))return false;
  // Unknown IndexedDB values can contain cycles or BigInts. Treat them as
  // changed so a refresh keeps the stored value and a stale write fails closed.
  try{return JSON.stringify(a)===JSON.stringify(b)}catch{return false}
}
const isSite=p=>p?.type==='safe'||p?.type==='door';
const isMission=id=>Number.isInteger(byId.get(id)?.chapter);
const isText=(v,n)=>typeof v==='string'&&v.length<=n&&!v.includes('\0');
const whole=(v,max=999999999)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const isTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function validRecord(group,id,v) {
  const item=byId.get(id);
  switch(group){
    case 'notes': return !!item&&isText(v,4000)&&!!v.trim();
    case 'bookmarks': return !!item&&v===true;
    case 'codes': return isSite(item)&&item.code!=='none'&&typeof v==='string'&&/^\d{1,16}$/.test(v);
    case 'solved': return isSite(item)&&v===true;
    case 'found': return item?.type==='collectible'&&v===true;
    case 'requirements': return GOALS.some(g=>g.id===id)&&whole(v,id==='story'?1:999999999);
    case 'awards': return AWARDS.some(a=>['ps5-'+a.id,'xbox-'+a.id].includes(id))&&v===true;
    case 'settings': return id==='platform'&&['ps5','xbox'].includes(v);
    case 'dismissed': return isMission(id)&&v===true;
  }
  if(!/^[a-f0-9]{32}$/.test(id)||!isObject(v))return false;
  const fields=(names)=>Object.keys(v).every(k=>names.split(' ').includes(k));
  const link=id=>id===''||isMission(id);
  if(group==='journal')return fields('kind contact text follow mission time')&&
    ['Crime','Contact','Decision','Relationship'].includes(v.kind)&&isText(v.contact,100)&&
    isText(v.text,2000)&&!!v.text.trim()&&isText(v.follow,500)&&link(v.mission)&&isTime(v.time);
  if(group==='heists')return fields('place rank stage prerequisites gear tasks expected actual costs')&&
    PLACES.some(p=>p.id===v.place)&&whole(v.rank)&&['Planned','Preparing','Visited','Completed'].includes(v.stage)&&
    [v.prerequisites,v.gear,v.tasks].every(s=>isText(s,1000))&&[v.expected,v.actual,v.costs].every(n=>n===null||whole(n));
  if(group==='slots')return fields('label chapter last target time')&&isText(v.label,80)&&!!v.label.trim()&&
    whole(v.chapter,5)&&link(v.last)&&link(v.target)&&isTime(v.time);
  return false;
}
function validateRecords(records){
  if(!isObject(records))throw Error('Invalid tracker records.');
  for(const [group,values] of Object.entries(records)){
    if(!Object.hasOwn(groups,group)||!isObject(values)||
      Object.entries(values).some(([id,v])=>!validRecord(group,id,v)))
      throw Error('Invalid or unsupported tracker records. Your progress has not changed.');
    const count=Object.keys(values).length;
    if(['journal','heists','slots'].includes(group)&&count>500)
      throw Error(groups[group]+' has a limit of 500 records.');
    if(group==='heists'&&new Set(Object.values(values).map(h=>h.rank)).size!==count)
      throw Error('Heist positions must be unique.');
  }
  return records;
}
function readRecords(data,run){
  const result=Object.fromEntries(Object.keys(groups).map(k=>[k,{}]));
  const prefix=runKey(run,localPrefix);
  for(const [k,v] of data){
    if(typeof k!=='string'||!k.startsWith(prefix))continue;
    const parts=k.slice(prefix.length).split('/');
    const [group,id]=parts;
    if(parts.length===2&&Object.hasOwn(groups,group)&&validRecord(group,id,v))result[group][id]=v;
  }
  return result;
}
function recordEdits(run,incoming={},current,data){
  const edits=[];
  for(const [group,rows] of Object.entries(validateRecords(incoming))){
    for(const id of new Set([...Object.keys(current[group]),...Object.keys(rows)])){
      const key=recordKey(run,group,id);
      if(data?.has(key)&&!Object.hasOwn(current[group],id))throw Error('Unsupported local record. Kept unchanged.');
      edits.push([key,rows[id]??null]);
    }
  }
  return edits;
}
function logState(data,run){
  return data.get(runKey(run,logKey))??{token:null,entries:[]};
}
function writeLog(run,entries=[]){
  return [runKey(run,logKey),{token:newId(),entries:entries.slice(0,40)}];
}
function historyEdit(data,run,edits){
  const changes=edits.map(([k,v])=>[k,data.get(k)??null,v]);
  const entry={id:newId(),time:new Date().toISOString(),changes};
  return writeLog(run,[entry,...logState(data,run).entries]);
}
function changeLabel(run,key){
  if(key==='@name/'+run)return 'Playthrough name';
  const prefix=runKey(run,'');
  if(!key.startsWith(prefix))return;
  const k=key.slice(prefix.length);
  if(k==='edition')return 'Game edition';
  if(allowed.has(k))return isMission(k)?'Checklist':'Map visit';
  if(k.startsWith('@review/')&&missIds.has(k.slice(8)))return 'Missable decision';
  if(k.startsWith(localPrefix)){
    const [group]=k.slice(localPrefix.length).split('/');
    if(Object.hasOwn(groups,group))return groups[group];
  }
}
function undoEdits(data,run,id){
  const {entries}=logState(data,run);
  const index=entries.findIndex(e=>e.id===id),entry=entries[index];
  if(!validAction(run,entry))throw Error('History has changed.');
  const later=new Set(entries.slice(0,index).flatMap(e=>e.changes.map(([k])=>k)));
  const edits=entry.changes.map(([k,before,after])=>{
    if(later.has(k)||!equalValue(data.get(k)??null,after))
      throw Error('A later edit conflicts with this action.');
    return [k,before];
  });
  // A deletion can be undone after another row took its place. Check the
  // resulting collection, not just the individual records in this action.
  const next=new Map(data);
  for(const [k,v] of edits)if(v===null)next.delete(k);else next.set(k,v);
  if(edits.some(([k])=>k==='@name/'+run)){
    const name=normalize(next.get('@name/'+run)||'Playthrough 1');
    const names=new Map([['@name/main','Playthrough 1'],...next]);
    for(const [k,v] of names){
      if(typeof k==='string'&&k.startsWith('@name/')&&k!=='@name/'+run&&typeof v==='string'&&normalize(v)===name)
        throw Error('That playthrough name is now in use.');
    }
  }
  validateRecords(readRecords(next,run));
  return [...edits,writeLog(run,entries.filter(e=>e!==entry))];
}

// A pending entry is never accepted from a file. Still check every address and
// value before finishing a write interrupted by a reload.
const pendingPrefix='@tracker/pending/';
function isPending(key,value){
  if(typeof key!=='string'||!value||typeof value.run!=='string')return false;
  const prefix=runKey(value.run,pendingPrefix);
  return key.startsWith(prefix)&&/^[a-f0-9]{32}$/.test(key.slice(prefix.length))&&validAction(value.run,value.entry);
}
function validAction(run,entry){
  if(typeof run!=='string'||!/^[a-zA-Z0-9_-]+$/.test(run)||!isTime(entry?.time)||
    !/^[a-f0-9]{32}$/.test(entry.id)||!Array.isArray(entry.changes)||!entry.changes.length)return false;
  return entry.changes.every(change=>{
    if(!Array.isArray(change)||change.length!==3||typeof change[0]!=='string')return false;
    const [key,...values]=change;
    if(!changeLabel(run,key))return false;
    const local=key.slice(runKey(run,'').length);
    return values.every(v=>{
      if(v===null)return true;
      if(key==='@name/'+run)return isText(v,40)&&!!v.trim();
      if(local.startsWith('@review/'))return v==='missed'||v==='open';
      if(!local.startsWith(localPrefix))return v===true;
      const parts=local.slice(localPrefix.length).split('/');
      return parts.length===2&&validRecord(...parts,v);
    });
  });
}
