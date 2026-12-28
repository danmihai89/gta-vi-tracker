import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { trackerServer } from '../server.mjs';

async function start(t,file=':memory:'){
  const server=trackerServer(file);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const stop=async()=>{
    if(!server.listening)return;
    const closed=once(server,'close');
    server.close();
    server.closeAllConnections();
    await closed;
  };
  t.after(stop);
  const base='http://127.0.0.1:'+server.address().port;
  const request=(path,body,origin=base)=>fetch(base+path,body?{
    method:path==='/api/players'?'POST':'PATCH',
    headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{});
  const read=async(path='/api/players/main')=>(await request(path)).json();
  return {request,read,stop};
}

test('hosted policy allows only same-origin sync and private files are never served',async t=>{
  const {request}=await start(t);
  const html=await (await request('/')).text();
  assert.match(html,/connect-src 'self'/);
  assert.match(html,/data-home-server>/);
  for(const path of ['/data/tracker.sqlite','/server.mjs','/.git/config','/src/records.js']){
    assert.equal((await request(path)).status,404);
  }
  assert.equal((await request('/api/players',{name:'Other'},'http://other.example')).status,403);
  assert.equal((await request('/api/players',{name:''})).status,400);
  assert.equal((await request('/api/players',{name:'Sam',id:'main'})).status,400);
  assert.equal((await request('/api/players',{name:'Pláyer 1'})).status,409);
});

test('one writer wins, unrelated profiles stay separate and the file survives restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'vi-server-')),file=join(dir,'save.sqlite');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {read,request,stop}=await start(t,file);
  const {id}=await (await request('/api/players',{name:'Alex'})).json();
  const version=(await read()).version;
  const put=(key,token)=>request('/api/players/main',{run:'main',version,
    edits:[[key,true],['@tracker/history',{token:token.repeat(32),entries:[]}]]});
  const responses=await Promise.all([put('m11','1'),put('m4','2')]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const saved=await read();
  assert.equal(saved.entries.length,2);
  assert.notEqual(saved.version,version);
  assert.deepEqual((await read('/api/players/'+id)).entries,[]);
  assert.equal((await request('/api/players',{id,name:'Sam',previous:'Alex'})).status,200);
  assert.equal((await request('/api/players',{id,name:'Bob',previous:'Alex'})).status,409);
  await stop();
  const restarted=await start(t,file);
  assert.deepEqual(await restarted.read(),saved);
  assert.deepEqual((await restarted.read('/api/players')).map(p=>p.name),['Player 1','Sam']);
});

test('invalid keys, values, missing history and mixed playthroughs fail atomically',async t=>{
  const {read,request}=await start(t);
  const initial=await read(),version=initial.version;
  const log=['@tracker/history',{token:'a'.repeat(32),entries:[]}];
  for(const edits of [
    [['m11',true]], [['m11',false],log], [['@active','main'],log],
    [['@run/other/m11',true],log], [['@name/other','Other'],log],
    [['m11',true],['m11',true],log], [['@tracker/v1/notes/m11',{}],log],
    [['@tracker/history',{token:'a'.repeat(32),entries:[{}]}]],
    [['m13',true],['@review/m13','missed'],log]
  ]){
    assert.equal((await request('/api/players/main',{version,run:'main',edits})).status,400);
    assert.deepEqual(await read(),initial);
  }
});
