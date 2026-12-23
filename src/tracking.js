function countsFor({found,requirements},checks=new Set()){
  const counts=Object.fromEntries(GOALS.map(g=>[g.id,0]));
  if(checks.has('m135'))counts.story=1;
  for(const item of ITEMS){
    if(!found[item.id])continue;
    if(item.layer==='flamingo')counts.flamingos++;
    if(item.layer==='underwater')counts.dives++;
  }
  return {...counts,...requirements};
}
function heistTotals(rows){
  const sum=key=>rows.length&&rows.every(r=>r[key]!=null)?rows.reduce((n,r)=>n+r[key],0):null;
  const expected=sum('expected'),actual=sum('actual'),costs=sum('costs');
  return {expected,actual,costs,net:actual===null||costs===null?null:actual-costs};
}
function awardEvidence(award,counts,checks,unlocks,platform){
  if(award.id==='a00')return AWARDS.slice(1).every(a=>unlocks[platform+'-'+a.id]);
  if(award.id==='a13')return GOALS.every(g=>counts[g.id]>=g.target);
  if(award.direct)return checks.has(award.mission);
  return !!award.goal&&counts[award.goal]>=award.threshold;
}
function latestSlot(slots,row){
  const matches=Object.entries(slots).filter(([,s])=>s.target===row.id||s.target===row.before||
    (!s.target&&s.chapter===row.chapter));
  return matches.sort((a,b)=>b[1].time.localeCompare(a[1].time))[0];
}
function codeType(p){return /^\d+$/.test(p.code)?'published':p.code}
function matchesSite(p,status,availability,records,checks){
  if(availability&&codeType(p)!==availability)return false;
  return !status||({visited:checks.has(p.id),unvisited:!checks.has(p.id),
    solved:!!records.solved[p.id],unsolved:!records.solved[p.id],
    recorded:!!records.codes[p.id],missing:p.code!=='none'&&!records.codes[p.id]})[status];
}
