// Accept updates for exactly one playthrough. Device preferences and pending
// IndexedDB writes have no server representation.
function serverEdits(data,run,edits){
  if((run!=='main'&&!isToken(run))||!Array.isArray(edits)||!edits.length)throw Error();
  const name='@name/'+run,history=runKey(run,logKey),seen=new Set();
  const creating=run!=='main'&&!data.has(name);
  if(creating&&(edits.length!==1||edits[0][0]!==name))throw Error();
  for(const pair of edits){
    if(!Array.isArray(pair)||pair.length!==2)throw Error();
    const [key,value]=pair;
    if(typeof key!=='string'||seen.has(key))throw Error();
    seen.add(key);
    if(key===history){
      if(!validLog(run,value)||value.token===data.get(key)?.token)throw Error();
    }else{
      if(value===null){
        // Restores also clear absent checklist and review keys.
        if(!changeLabel(run,key)||key===name&&run!=='main'||
           !data.has(key)&&key.startsWith(runKey(run,localPrefix)))throw Error();
      }else if(!validStoredValue(run,key,value))throw Error();
      if(key===name&&nameTaken(data,key,value))throw Error();
    }
    if(value===null)data.delete(key);else data.set(key,value);
  }
  if(!creating&&!seen.has(history))throw Error();
  for(const id of missIds)if(data.has(runKey(run,id))&&data.has(runKey(run,'@review/'+id)))throw Error();
  validateRecords(readRecords(data,run));
}
