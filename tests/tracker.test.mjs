import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const records = () => JSON.parse(read('src/guide.json'));
const places = () => JSON.parse(read('src/places.json'));
const model = () => runInNewContext(read('src/model.js') + '\n;({tally,validateBackup,normalize,checkpoints})');

test('every mission is addressable, has a guide, a timing cue, and a location or explicit exception', () => {
  const rows = records();
  assert.ok(rows.length >= 255);
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  assert.deepEqual([...new Set(rows.map(r => r.chapter))], [0,1,2,3,4,5]);
  for (const r of rows) {
    assert.ok(r.title && r.when && r.details.length >= 3 && r.details.every(Boolean),r.id);
    for (const point of [r.point,...(r.intel||[]).map(i=>i.point)]) {
      assert.equal(point.length,3,r.id);
      assert.ok(point[0] && (point.slice(1).every(n=>n===null) ||
        point.slice(1).every(n=>Number.isFinite(n)&&n>0&&n<100)),r.id);
    }
    if (r.before) {
      assert.ok(r.missable);
      assert.ok(rows.some(x=>x.id===r.before && x.chapter>=r.chapter && x.id!==r.id),r.title);
    }
  }
  assert.equal(rows.filter(r=>r.type==='story').length,118);
  assert.ok(rows.find(r=>r.title==='Meditate with Lucia').missable);
  assert.equal(rows.find(r=>r.title==='Bad Driver!').before,rows.find(r=>r.title==='Power Play').id);
});
test('deadline groups include early repairs and tasks with later chapter cutoffs',()=>{
  const {checkpoints}=model(), rows=records();
  const pending=checkpoints(rows.filter(r=>!r.ultimate),new Set());
  for(const id of ['msteps','mroof','mrail','mwall'])assert.ok(pending.get('m18').some(r=>r.id===id));
  assert.ok(pending.get('m124').some(r=>r.id==='m171'));
  assert.ok(pending.get('m125').some(r=>r.id==='m91'));
  assert.ok(!pending.get('m125').some(r=>r.ultimate));
  assert.ok(checkpoints(rows,new Set()).get('m125').some(r=>r.id==='msqualo'));
  for(const [id,n] of [['mcheetah',6],['m148',6],['m173',15],['m139',7],['m157',16]]) {
    const intel=rows.find(r=>r.id===id).intel;
    assert.equal(intel.length,n);
    assert.ok(intel.every(i=>i.name&&i.access&&Number.isFinite(i.point[1])));
  }
});
test('the map covers 22 repeatable banks, 49 safe combinations and 19 keypad entries',()=>{
  const pins=places();
  assert.equal(new Set(pins.map(p=>p.id)).size,pins.length);
  assert.equal(pins.filter(p=>['bank','vault'].includes(p.type)).length,22);
  assert.equal(pins.filter(p=>p.type==='safe' && /^\d+$/.test(p.code)).length,49);
  assert.equal(pins.filter(p=>p.type==='door' && /^\d+$/.test(p.code)).length,19);
  assert.equal(pins.filter(p=>p.code==='variable').length,58);
  assert.equal(pins.filter(p=>p.item).length,31);
  assert.ok(pins.some(p=>p.code==='0695'));
  assert.ok(pins.some(p=>p.code==='0300'));
  assert.ok(pins.some(p=>p.code==='0420'));
  for (const p of pins) assert.ok(p.x>0&&p.x<100&&p.y>0&&p.y<100&&p.title&&p.area,p.id);
  const all=[...pins,...records()];
  assert.equal(new Set(all.map(r=>r.id)).size,all.length);
  for(const r of all)assert.match(r.id,/^[a-zA-Z0-9_-]+$/);
});
test('toggling counts each entry once and rounding only awards 100% when finished',()=>{
  const {tally}=model(), rows=[{id:'a'},{id:'b'},{id:'c'}], done=new Set(['b']);
  assert.equal(tally(rows,done).percent,33);
  done.add('c'); assert.equal(tally(rows,done).percent,67);
  done.delete('b'); assert.equal(tally(rows,done).count,1);
  assert.equal(tally([],done).percent,0);
  assert.equal(tally(Array(300).fill(rows[2]).concat(rows[1]),done).percent,99);
});
test('backup validation refuses incompatible or unknown data before changing progress',()=>{
  const {validateBackup,normalize}=model(), allowed=new Set(['m4','a1']);
  const ok={format:'vi-tracker',version:1,done:['m4'],ultimate:false};
  assert.equal(validateBackup(ok,allowed).done[0],'m4');
  for(const bad of [false,null,{}, {...ok,version:2},{...ok,done:['x']},{...ok,done:['m4','m4']},{...ok,done:'m4'},{...ok,ultimate:1}]) assert.throws(()=>validateBackup(bad,allowed));
  assert.equal(normalize('Dre’QUAN'),normalize("Dre'Quan"));
  assert.equal(normalize('Empeño'),normalize('empeno'));
});
test('deadline reminders point only to unfinished missables',()=>{
  const {checkpoints}=model(), list=[{id:'a',before:'b',missable:true},{id:'b'}];
  assert.equal(checkpoints(list,new Set()).get('b')[0].id,'a');
  assert.equal(checkpoints(list,new Set(['a'])).has('b'),false);
});
test('standalone build embeds local data and rejects network resources',()=>{
  const s=read('index.html');
  assert.match(s,/connect-src 'none'/);
  assert.doesNotMatch(s,/<(?:script|img|link)[^>]+(?:src|href)="(?:https?:|\/\/|\.\/)/i);
  assert.ok(s.includes('data:image/webp;base64,') && s.includes('data:font/woff2;base64,'));
  assert.ok(!s.includes('@@'));
});

test('the offline policy authorizes only the exact bundled script and uses reproducible line endings',async()=>{
  const {createHash}=await import('node:crypto');
  const html=read('index.html');
  const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length,1);
  const digest=createHash('sha256').update(scripts[0][1]).digest('base64');
  const policy=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  assert.equal(policy.match(/script-src ([^;]+)/)[1],"'sha256-"+digest+"'");
  for(const name of ['default-src','connect-src','object-src','base-uri','form-action'])
    assert.ok(policy.includes(name+" 'none'"));
  assert.equal(html.includes('\r'),false);
});
