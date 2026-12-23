import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
const GUIDE=JSON.parse(read('guide.json')), PLACES=JSON.parse(read('places.json'));
const allowed=new Set([...GUIDE,...PLACES].map(r=>r.id)),missIds=new Set(GUIDE.filter(r=>r.missable).map(r=>r.id));
const door=PLACES.find(r=>r.code==='0420').id;
const legacy={format:'vi-tracker',version:1,ultimate:false,done:['m11']};
const records={notes:{m11:'<script>\n&'},bookmarks:{m11:true},codes:{[door]:'0007'},solved:{[door]:true}};
function model(){
  return runInNewContext(read('model.js')+'\n'+read('records.js')+
    '\n;({validateBackup,readRecords,recordEdits,historyEdit,undoEdits,runKey,recordKey,logState,isPending})',
    {GUIDE,PLACES,allowed,missIds,byId:new Map([...GUIDE,...PLACES].map(r=>[r.id,r])),crypto,
     ITEMS:[],GOALS:[{id:'story'}],AWARDS:[]});
}
function apply(data,edits){for(const [k,v] of edits)if(v===null)data.delete(k);else data.set(k,v)}
test('legacy v1 backups leave extension fields untouched and partial backups replace only named groups',()=>{
  const {validateBackup,readRecords,recordEdits,recordKey}=model();
  const data=new Map([['@active','second'],['@name/second','Other'],['@tracker/v1/future/opaque',7],['m11',true]]);
  const put=(run,rows)=>apply(data,recordEdits(run,rows,readRecords(data,run)));
  put('main',records);put('second',records);
  put('main',validateBackup(legacy,allowed,missIds).records);
  assert.equal(readRecords(data,'main').codes[door],'0007');
  assert.equal(data.get(recordKey('second','notes','m11')),'<script>\n&');
  put('second',{notes:{}});
  assert.equal(readRecords(data,'second').notes.m11,undefined);
  assert.equal(readRecords(data,'main').notes.m11,records.notes.m11);
  assert.ok(readRecords(data,'second').bookmarks.m11);
  assert.equal(data.get('@tracker/v1/future/opaque'),7);
  assert.equal(data.get('m11'),true);
});
test('extended v1 validates domains and types before import, with no executable keys',()=>{
  const {validateBackup}=model();
  const check=records=>validateBackup({...legacy,records},allowed,missIds);
  assert.equal(check(records).records.codes[door],'0007');
  for(const rows of [null,[],{notes:null},{notes:{unknown:'abc'}},{notes:{m1:'a'.repeat(4001)}},
    {codes:{m1:'0420'}},{codes:{[door]:42}},{codes:{[door]:' 123'}},{solved:{[door]:1}},
    {bookmarks:{'@active':true}}, {history:{}},JSON.parse('{"__proto__":{}}'),
    {journal:{a:{kind:'crime'}}},{heists:{a:{actual:-3}}},{slots:{a:{time:'invalid'}}}]){
    assert.throws(()=>check(rows));
  }
});
test('undo restores the entire check and decision, refuses later edits and cannot change another run',()=>{
  const {historyEdit,undoEdits,runKey}=model(), key=k=>runKey('alt',k);
  const data=new Map([['m13',true],[key('@review/m13'),'open']]);
  function act(edits){const log=historyEdit(data,'alt',edits);apply(data,[...edits,log]);return log[1].entries[0].id}
  const first=act([[key('m13'),true],[key('@review/m13'),null]]);
  const second=act([[key('m13'),null]]);
  assert.throws(()=>undoEdits(data,'main',first));
  assert.throws(()=>undoEdits(data,'alt',first));
  apply(data,undoEdits(data,'alt',second));
  assert.equal(data.get(key('m13')),true);
  apply(data,undoEdits(data,'alt',first));
  assert.equal(data.get(key('@review/m13')),'open');
  assert.ok(!data.has(key('m13'))&&data.has('m13'));
  for(let n=0;n<65;n++)act([[key('m11'),n%2?null:true]]);
  assert.equal(data.get(key('@tracker/history')).entries.length,40);
  const last=data.get(key('@tracker/history')).entries[0];
  data.delete(key('m11'));
  assert.throws(()=>undoEdits(data,'alt',last.id));
});
test('a restore never overwrites an unrecognized local record at a known address',()=>{
  const {recordEdits,readRecords,recordKey}=model(),key=recordKey('alt','notes','m1');
  const data=new Map([[key,{future:true}]]);
  assert.throws(()=>recordEdits('alt',{notes:{m1:'new'}},readRecords(data,'alt'),data));
  assert.deepEqual(data.get(key),{future:true});
});
test('undo cannot push a full journal over the portable backup limit',()=>{
  const {recordKey,historyEdit,undoEdits}=model(), data=new Map();
  const entry={kind:'Crime',contact:'',text:'Event',follow:'',mission:'',time:'2026-01-01T00:00:00.000Z'};
  const key=n=>recordKey('main','journal',n.toString(16).padStart(32,'0'));
  for(let n=0;n<500;n++)data.set(key(n),entry);
  const changes=[[key(0),null]],log=historyEdit(data,'main',changes);
  apply(data,[...changes,log]);data.set(key(500),entry);
  assert.throws(()=>undoEdits(data,'main',log[1].entries[0].id),/limit/i);
});
test('bad timestamps, ambiguous heist ranks and impossible story counts are rejected',()=>{
  const {validateBackup}=model();
  const heist={rank:1,stage:'Planned',place:PLACES[0].id,gear:'',prerequisites:'',tasks:'',expected:0,actual:null,costs:null};
  const check=records=>validateBackup({...legacy,records},allowed,missIds);
  assert.throws(()=>check({heists:{['a'.repeat(32)]:heist,['b'.repeat(32)]:heist}}));
  assert.throws(()=>check({slots:{['a'.repeat(32)]:{label:'A',time:'yesterday',chapter:2,target:'m1',last:''}}}));
  assert.equal(check({requirements:{story:1}}).records.requirements.story,1);
  assert.throws(()=>check({requirements:{story:2}}));
});
test('undoing a rename cannot give two playthroughs the same restore label',()=>{
  const {historyEdit,undoEdits}=model(),data=new Map(),edits=[['@name/main','Solo']];
  const log=historyEdit(data,'main',edits);apply(data,[...edits,log]);
  data.set('@name/other','Playthrough 1');
  assert.throws(()=>undoEdits(data,'main',log[1].entries[0].id),/name/i);
  data.set('@name/other','Alternate');
  apply(data,undoEdits(data,'main',log[1].entries[0].id));
  assert.equal(data.has('@name/main'),false);
});

test('corrupt local history is never rendered or applied as an action',()=>{
  const {historyEdit,undoEdits}=model(), key='@tracker/history';
  const data=new Map([['m4',true]]);
  const entry={id:'a'.repeat(32),time:'2026-01-01T00:00:00.000Z',changes:[['m4',null,true]]};
  for(const bad of [{...entry,id:['a'.repeat(32)]},{...entry,changes:[...entry.changes,...entry.changes]},
    {...entry,changes:[['@tracker/v1/notes/unknown',null,null]]}]){
    data.set(key,{token:'b'.repeat(32),entries:[bad]});
    assert.throws(()=>undoEdits(data,'main',bad.id));
    assert.throws(()=>historyEdit(data,'main',[['m2',true]]));
  }
});

test('unsupported stored check values are excluded from totals and exports',()=>{
  const {decodeRun}=runInNewContext(read('model.js')+';({decodeRun})');
  const data=new Map([['m4',false],['m1',true],['edition',{future:1}]]);
  const run=decodeRun(data,'main',allowed,missIds);
  assert.deepEqual([...run.done],['m1']);
  assert.equal(run.ultimate,false);
});

test('undo distinguishes a stored null from an absent key',()=>{
  const {historyEdit,undoEdits}=model(),data=new Map([['m4',true]]);
  const edits=[['m4',null]],log=historyEdit(data,'main',edits);
  apply(data,[...edits,log]);data.set('m4',null);
  assert.throws(()=>undoEdits(data,'main',log[1].entries[0].id));
  assert.equal(data.get('m4'),null);
});

test('sparse IndexedDB arrays cannot pass history or pending action validation',()=>{
  const {logState,isPending}=model(),token='a'.repeat(32);
  const entry={id:'b'.repeat(32),time:'2026-01-01T00:00:00.000Z',changes:Array(1)};
  for(const entries of [Array(1),[entry]]){
    const data=new Map([['@tracker/history',{token,entries}]]);
    assert.equal(logState(data,'main').invalid,true);
  }
  assert.equal(isPending('@tracker/pending/'+token,{run:'main',parent:null,entry}),false);
});
