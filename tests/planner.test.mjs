import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = name => readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const guide=JSON.parse(read('guide.json')), places=JSON.parse(read('places.json'));
const allIds=new Set([...guide,...places].map(r=>r.id));
const missIds=new Set(guide.filter(r=>r.missable).map(r=>r.id));
const model=()=>runInNewContext(read('model.js')+'\n;({planRoute,reportFor,runKey,decodeRun,restoreEdits,validateBackup,completionPlan})');
const plan=(ids=[],corrections={},ultimate=false)=>model().planRoute(guide.filter(r=>ultimate||!r.ultimate),new Set(ids),new Map(Object.entries(corrections)));

test('catch-up uses prior story gaps across chapters and keeps missables out of the default selection',()=>{
  const {completionPlan}=model();
  const ids=rows=>Array.from(rows,r=>r.id);
  const done=new Set(['m1','m4','mcash']);
  const first=completionPlan(guide,done,'m11');
  assert.deepEqual(ids(first.story),['m0','m2','m3','m5','m6','m9','m10']);
  assert.deepEqual(ids(first.missables),['mcash','mcigar','m7','m8','msteps','mroof','mrail','mwall']);
  assert.deepEqual([...done],['m1','m4','mcash']);
  const late=completionPlan(guide,done,'m51');
  assert.ok(ids(late.story).includes('m37'));
  assert.ok(ids(late.story).includes('m49'));
  assert.ok(!ids(late.story).includes('m39'));
  assert.ok(ids(late.missables).includes('m39'));
  assert.ok(!ids(late.missables).includes('m56'));
  assert.equal(completionPlan(guide,done,'m4'),null);
  assert.equal(completionPlan(guide,done,'m0'),null);
  assert.equal(completionPlan(guide,done,'m139'),null);
  assert.equal(completionPlan(guide,done,'mcigar'),null);
  assert.equal(completionPlan(guide,done,'unknown'),null);
  assert.equal(completionPlan(guide,new Set(['m0','m1']),'m2'),null);
});

test('catch-up includes current pickups, follows guide order instead of ID order, and honors edition visibility',()=>{
  const {completionPlan}=model();
  const has=(rows,id)=>rows.some(r=>r.id===id);
  const preview=(id,ultimate=false)=>completionPlan(guide.filter(r=>ultimate||!r.ultimate),new Set(),id);
  assert.ok(has(preview('m1').missables,'mcash'));
  assert.ok(has(preview('m65').missables,'mwatch'));
  assert.ok(!has(preview('m65').missables,'m65'));
  assert.ok(has(preview('m110').story,'m111'));
  assert.ok(!has(preview('m110').missables,'msqualo'));
  assert.ok(has(preview('m110',true).missables,'msqualo'));
  for(const ultimate of [true,false]){
    const rows=guide.filter(r=>ultimate||!r.ultimate), done=new Set();
    for(const row of rows.filter(r=>r.type==='story')){
      assert.equal(completionPlan(rows,done,row.id),null,row.id);
      if(!row.missable)done.add(row.id);
    }
    const end=preview('m135',ultimate);
    assert.equal(end.story.length,110);
    assert.equal(end.missables.length,ultimate?73:72);
    assert.ok(end.story.every(r=>r.type==='story'&&!r.missable));
  }
});

test('status changes with actual checkpoints, undo, completion and manual review',()=>{
  assert.equal(plan().next.id,'m0');
  assert.equal(plan().states.get('m13').status,'upcoming');
  const before=plan(['m11']);
  assert.equal(before.next.id,'m18');
  assert.equal(before.states.get('m13').status,'risk');
  assert.ok(before.suggestions.some(r=>r.id==='m12'));
  assert.ok(before.alerts.get('m18').some(r=>r.id==='m13'));
  const missed=plan(['m18']);
  assert.equal(missed.states.get('m13').status,'missed');
  assert.equal(missed.states.get('m13').confirmed,false);
  assert.equal(plan(['m18'],{m13:'open'}).states.get('m13').status,'available');
  assert.equal(plan(['m11'],{m13:'missed'}).states.get('m13').confirmed,true);
  assert.equal(plan(['m11','m13']).states.get('m13').status,'completed');
  assert.ok(!plan(['m11'],{m13:'missed'}).alerts.get('m18').some(r=>r.id==='m13'));
  assert.equal(plan(['m11']).states.get('m13').status,'risk');
});
test('chapter transitions, side jobs, timed events and choices have different signals',()=>{
  assert.equal(plan(['m38']).states.get('m13').status,'missed');
  assert.equal(plan(['m38']).states.get('mjacket').status,'missed');
  assert.equal(plan(['m35']).states.get('mjacket').status,'risk');
  assert.notEqual(plan(['m94']).states.get('m91').status,'missed');
  assert.equal(plan(['m125']).states.get('m91').status,'missed');
  assert.notEqual(plan(['m125']).states.get('m171').status,'missed');
  assert.equal(plan(['m124']).states.get('m171').status,'missed');
  assert.notEqual(plan(['m105']).states.get('mfelipe').status,'missed');
  assert.notEqual(plan(['m135']).states.get('m169').status,'missed');
  assert.equal(plan(['m75','m79']).states.get('m169').status,'risk');
  assert.equal(plan(['m75']).states.get('m169').status,'upcoming');
  assert.equal(plan(['m0']).states.get('mcash').status,'risk');
  assert.equal(plan(['m28']).states.get('m23').estimated,true);
  assert.ok(!plan(['m100']).states.has('msqualo'));
  assert.ok(plan(['m100'],{},true).states.has('msqualo'));
});
test('route is independent of map marks and keeps missed and completed recommendations out',()=>{
  const marked=plan(['m0',places[0].id]);
  assert.equal(marked.next.id,'m1');
  assert.equal(marked.suggestions[0].id,'mcash');
  const p=plan(['m0','m1','m11','m13'],{m12:'missed'});
  assert.ok(p.suggestions.every(r=>!['m13','m12','mcash'].includes(r.id)));
  assert.equal(plan(guide.map(r=>r.id)).suggestions.length,0);
  assert.equal(plan(guide.map(r=>r.id)).next,null);
  assert.equal(plan(['m1']).states.get('msteps').status,'available');
});
test('reports partition chapter tasks and do not inflate completion for missed work',()=>{
  const {reportFor}=model(), ids=['m11','m18','m15',places[0].id];
  const rows=guide.filter(r=>r.chapter===1);
  const report=reportFor(rows,new Set(ids),plan(ids,{m12:'missed'}).states);
  assert.equal(report.completed.length,3);
  assert.equal(report.confirmed,1);
  assert.equal(report.missed.length+report.remaining.length+report.completed.length,rows.length);
  assert.ok(report.missed.some(r=>r.id==='m13'));
  assert.equal(report.total,rows.length);
});
test('original keys survive new playthroughs and run-scoped imports, including unknown keys',()=>{
  const {runKey,decodeRun,restoreEdits}=model();
  const data=new Map([['m11',true],['edition',true],[places[0].id,true],['future-key',true],['@active','second']]);
  assert.equal(runKey('main','m11'),'m11');
  assert.ok(decodeRun(data,'main',allIds,missIds).done.has('m11'));
  assert.equal(decodeRun(data,'second',allIds,missIds).done.size,0);
  const apply=(id,value)=>{for(const [k,v] of restoreEdits(id,value,allIds,missIds)) v===null?data.delete(k):data.set(k,v)};
  apply('second',{done:['m2'],ultimate:false,review:{m13:'missed'}});
  assert.equal(decodeRun(data,'second',allIds,missIds).review.get('m13'),'missed');
  assert.equal(decodeRun(data,'main',allIds,missIds).ultimate,true);
  assert.ok(data.has('m11')&&data.has(places[0].id));
  apply('main',{done:['m3'],ultimate:false});
  assert.ok(data.has('future-key')&&data.has('m3')&&!data.has('m11')&&!data.has('edition'));
  assert.ok(decodeRun(data,'second',allIds,missIds).done.has('m2'));
});
test('v1 backups allow optional validated manual decisions only for uncompleted missables',()=>{
  const {validateBackup}=model();
  const old={format:'vi-tracker',version:1,done:['m1'],ultimate:true};
  const validate=value=>validateBackup(value,allIds,missIds);
  assert.equal(validate(old).done[0],'m1');
  assert.equal(validate({...old,review:{m13:'open'}}).review.m13,'open');
  for(const review of [null,[],{m1:'open'},{m13:'done'},{unknown:'missed'},'bad'])assert.throws(()=>validate({...old,review}));
  assert.throws(()=>validate({...old,done:['m13'],review:{m13:'missed'}}));
});

test('pickups during optional jobs follow the job without becoming confirmed automatically',()=>{
  assert.equal(plan(['m62']).states.get('mwatch').status,'available');
  assert.equal(plan(['m93']).states.get('mwatch').status,'risk');
  assert.equal(plan(['m94'],{m65:'open'}).states.get('mwatch').status,'available');
  assert.equal(plan(['m65']).states.get('mwatch').status,'missed');
  const absent=plan(['m62'],{m65:'missed'});
  assert.equal(absent.states.get('mwatch').status,'missed');
  assert.equal(absent.states.get('mwatch').confirmed,false);
  assert.equal(plan(['m62'],{m65:'missed',mwatch:'open'}).states.get('mwatch').status,'available');
  assert.equal(plan(['m95'],{m105:'missed'}).states.get('mfelipe').status,'upcoming');
});

test('a chapter cutoff warns about earlier unresolved windows but leaves later deadlines alone',()=>{
  const p=plan(['m34']);
  assert.ok(p.alerts.get('m35').some(r=>r.id==='m13'));
  assert.ok(!p.alerts.get('m35').some(r=>r.id==='mjacket'));
  assert.equal(p.states.get('m13').status,'risk');
  assert.ok(!plan(['m18','m34']).alerts.get('m35').some(r=>r.id==='m13'));
  assert.ok(!plan(['m93']).alerts.get('m94').some(r=>r.id==='m91'));
  assert.equal(plan(['m93']).alerts.get('m94').filter(r=>r.id==='m65').length,1);
});

test('every timing reference is valid and chapter reports partition both editions at all checkpoints',()=>{
  const {planRoute,reportFor}=model();
  for(const ultimate of [true,false]){
    const rows=guide.filter(r=>ultimate||!r.ultimate);
    for(const r of rows){
      for(const id of [...(r.after||[]),...(r.before?[r.before]:[])])
        assert.ok(id!==r.id && rows.some(other=>other.id===id),r.id);
    }
    const done=new Set();
    for(const row of rows.filter(r=>r.type==='story'&&!r.missable)){
      const p=planRoute(rows,done,new Map());
      assert.equal(p.next.id,row.id);
      for(const r of p.suggestions)assert.ok(!done.has(r.id)&&p.states.get(r.id)?.status!=='missed',r.id);
      const risk=p.alerts.get(row.id)||[];
      assert.equal(risk.length,new Set(risk.map(r=>r.id)).size);
      if(row.cutoff){
        const chapter=rows.filter(r=>r.chapter===row.chapter);
        const t=reportFor(chapter,done,p.states);
        assert.equal(t.completed.length+t.remaining.length+t.missed.length,chapter.length);
        assert.equal(t.confirmed,0);
      }
      done.add(row.id);
    }
  }
});

test('a nearby deadline warns without recommending a job before its prerequisite',()=>{
  const suggests=(p,id)=>p.suggestions.some(r=>r.id===id);
  for(const [checkpoint,deadline,required,job] of [['m34','m35','m7','m8'],['m93','m94','m159','m81']]){
    const locked=plan([checkpoint]);
    assert.ok(locked.alerts.get(deadline).some(r=>r.id===job));
    assert.equal(locked.states.get(job).status,'risk');
    assert.ok(!suggests(locked,job));
    assert.ok(suggests(plan([checkpoint,required]),job));
  }
  assert.ok(!suggests(plan(['m34'],{m7:'missed'}),'m8'));
  assert.ok(suggests(plan(['m34'],{m7:'missed',m8:'open'}),'m8'));
});
