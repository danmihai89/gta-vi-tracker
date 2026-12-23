import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const GUIDE=JSON.parse(read('guide.json')), PLACES=JSON.parse(read('places.json'));
const catalog=()=>JSON.parse(read('catalog.json'));
test('mapped items are unique, within the embedded crop or explicitly unmapped, with guide pickups reused',()=>{
  const {items,pickups}=catalog(), ids=new Set([...GUIDE,...PLACES].map(r=>r.id));
  assert.equal(pickups.mvicki,'Starlet Motel, Kelly County');
  assert.match(pickups.mtrunk,/Mariana County/);
  assert.ok(pickups.msqualo);
  for(const id of Object.keys(pickups))assert.equal(GUIDE.find(r=>r.id===id).type,'pickup');
  for(const p of items){
    assert.ok(!ids.has(p.id)&&/^[\w-]+$/.test(p.id),p.id);ids.add(p.id);
    assert.ok(p.area&&p.layer&&p.title);
    assert.ok((p.x===null&&p.y===null)||(p.x>0&&p.x<100&&p.y>0&&p.y<100),p.id);
  }
  assert.equal(items.filter(p=>p.layer==='flamingo').length,125);
  assert.equal(items.filter(p=>p.layer==='underwater').length,33);
  for(const id of ['mvicki','mbryson','mvictor'])assert.equal(items.filter(p=>p.id===id).length,0);
  assert.equal(items.filter(p=>p.layer==='card').length,479);
});
test('published criteria and awards have durable IDs, platform values, valid links and separate evidence',()=>{
  const {goals,awards,links}=catalog();
  assert.equal(new Set(goals.map(r=>r.id)).size,35);
  assert.equal(new Set(awards.map(r=>r.id)).size,55);
  assert.equal(awards.filter(r=>r.hidden).length,28);
  assert.equal(awards.reduce((n,a)=>n+a.points,0),1000);
  assert.equal(goals.find(g=>g.id==='smash').target,34);
  assert.equal(goals.find(g=>g.id==='stunts').target,300);
  for(const a of [...awards,...goals]){
    if(a.mission)assert.ok(GUIDE.some(r=>r.id===a.mission),a.id);
    if(a.goal)assert.ok(goals.some(g=>g.id===a.goal),a.id);
  }
  for(const [id,list] of Object.entries(links)){
    assert.ok(PLACES.some(p=>p.id===id));
    for(const mid of list)assert.ok(GUIDE.some(r=>r.id===mid));
  }
  assert.equal(links.door_66da44045b1ed218,undefined,'identical codes at different venues are not mission evidence');
  assert.deepEqual(links.native_safe_673e8ed90780bcde,['m75']);
  assert.deepEqual(links.door_ac27a12965155bd9,['m4']);
});
test('manual counts replace inferred counts, preserve zero, and never turn visits into completed robberies',()=>{
  const {goals:GOALS,items:ITEMS}=catalog();
  const {countsFor,heistTotals}=runInNewContext(read('tracking.js')+'\n;({countsFor,heistTotals})',{GOALS,ITEMS});
  const found=Object.fromEntries(ITEMS.filter(p=>p.layer==='flamingo').slice(0,4).map(p=>[p.id,true]));
  assert.equal(countsFor({found,requirements:{}}).flamingos,4);
  const c=countsFor({found,requirements:{flamingos:0,animals:105}});
  assert.equal(c.flamingos,0);assert.equal(c.animals,105);assert.equal(c.banks,0);
  const rows=[{actual:0,costs:13,expected:25},{actual:42,costs:10,expected:null}];
  assert.equal(heistTotals(rows).net,19);assert.equal(heistTotals(rows).expected,null);
  rows[0].costs=null;assert.equal(heistTotals(rows).net,null);
});
test('awards rely on documented evidence, distinguish a related mission, and isolate platforms',()=>{
  const {awards:AWARDS,goals:GOALS}=catalog();
  const {awardEvidence,latestSlot,matchesSite}=runInNewContext(read('tracking.js')+'\n;({awardEvidence,latestSlot,matchesSite})',{AWARDS,GOALS});
  const checks=new Set(['m57','m1']),unlocks=Object.fromEntries(AWARDS.slice(1).map(a=>['ps5-'+a.id,true]));
  assert.ok(awardEvidence(AWARDS[1],{},checks,unlocks,'ps5'));
  assert.ok(!awardEvidence(AWARDS[45],{},checks,unlocks,'ps5'));
  assert.ok(awardEvidence(AWARDS[0],{},checks,unlocks,'ps5'));
  assert.ok(!awardEvidence(AWARDS[0],{},checks,unlocks,'xbox'));
  assert.ok(awardEvidence(AWARDS[29],{cards:3},checks,unlocks,'xbox'));
  const slots={a:{target:'m18',time:'2026-01-02'},b:{target:'m35',time:'2026-01-03'},c:{target:'m18',time:'2026-01-01'}};
  assert.equal(latestSlot(slots,{id:'m13',before:'m18'})[0],'a');
  const p={id:'d',code:'0007'},records={codes:{d:'0001'},solved:{}};
  assert.ok(matchesSite(p,'recorded','published',records,checks));
  assert.ok(!matchesSite(p,'visited','published',records,checks));
  assert.ok(!matchesSite(p,'solved','published',records,checks));
});
