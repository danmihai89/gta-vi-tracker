// Isolated local browsers and a disposable loopback server. No user data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { trackerServer } from '../server.mjs';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const server=trackerServer(':memory:');
const mount=process.env.QA_SUBPATH==='1'?'/gta-6-tracker/':'/';
if(mount!=='/'){
  // Simulate nginx proxy_pass with a trailing slash. Other site paths,
  // including /api/ at the domain root, do not reach the tracker.
  server.prependListener('request',req=>{
    req.url=req.url.startsWith(mount)?req.url.slice(mount.length-1):'/unexpected-route';
  });
}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const errors=[],requests=[];
const ready=p=>p.waitForSelector('#storage[aria-label]');
const shot=async(p,name)=>{
  if(process.env.QA_SHOTS)await p.screenshot({path:process.env.QA_SHOTS+'/'+name+'.png',animations:'disabled'});
};
const idle=p=>p.waitForFunction(()=>pendingWrites===0);
const reload=async p=>{await idle(p);await p.reload();await ready(p)};
const mode=async(p,value)=>{
  await p.click('#settings');
  await p.selectOption('#save-location',value);
  await p.waitForSelector('#prefs',{state:'hidden'});
  await p.waitForFunction(v=>(remote?'server':'browser')===v,value);
};
const openPlayers=async p=>{
  await p.click('#playthroughs');await p.click('#switch-player');
  await p.waitForSelector('#players:not([inert]) [data-player]');
};
const create=async(p,name)=>{
  await openPlayers(p);
  await p.fill('#new-player',name);await p.click('#create-player button');
  await p.waitForFunction(n=>!$('players').open&&$('settings-player').textContent===n,name);
};
const select=async(p,name)=>{
  await openPlayers(p);await p.locator('[data-player]').filter({hasText:name}).click();
  await p.waitForSelector('#players',{state:'hidden'});
};
const bookmark=(p,key)=>p.click('#row-'+key+' [data-bookmark]');
const hasBookmark=(p,key,expected=true)=>p.waitForFunction(([k,b])=>!!records.bookmarks[k]===b,[key,expected]);
async function page(url,width=1440){
  const p=await browser.newPage({viewport:{width,height:900}});
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  p.on('request',req=>{if(req.url().includes('/api/'))requests.push(req.url())});
  await p.goto(url);await ready(p);
  return p;
}
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+mount;
  const file=await page(new URL('../index.html',import.meta.url).href,320);
  assert.ok(await file.locator('#save-location option[value=server]').isDisabled());
  await bookmark(file,'m4');await idle(file);
  await create(file,'A <test> player');
  await hasBookmark(file,'m4',false);
  await bookmark(file,'m11');await reload(file);
  await hasBookmark(file,'m11');
  await openPlayers(file);
  assert.ok(await file.evaluate(()=>$('players').scrollWidth<=$('players').clientWidth));
  await file.fill('#player-label','Secondary');await file.click('#rename-player button');
  await file.waitForSelector('#players',{state:'hidden'});
  await file.click('#runs .close');
  await select(file,'Player 1');await hasBookmark(file,'m4');await hasBookmark(file,'m11',false);
  await file.close();

  const a=await page(url),b=await page(url+'index.html',390);
  await bookmark(a,'m4');await idle(a);
  assert.deepEqual(requests,[],'browser mode contacted the API');
  await mode(a,'server');await mode(b,'server');
  await hasBookmark(a,'m4',false);
  await b.click('#settings');await shot(b,'server-settings');await b.click('#prefs .close');
  await b.click('#check-m4');await b.waitForSelector('#warning[open]');
  await a.click('#check-m11');await a.click('#only-current');
  await b.waitForSelector('#check-m11:checked');
  assert.equal(await b.isVisible('#warning'),false);
  await b.click('[data-view=tools]');await b.click('[data-tool=history]');await b.click('[data-undo]');
  await a.waitForSelector('#check-m11:not(:checked)');
  await b.click('[data-view=missions]');
  await a.evaluate(()=>{for(const key of ['m4','m11','m2'])$('row-'+key).querySelector('[data-bookmark]').click()});
  await hasBookmark(b,'m2');await hasBookmark(b,'m4');await hasBookmark(b,'m11');
  await a.click('#playthroughs');await a.fill('#new-name','Other run');await a.click('#new-run');
  await idle(a);await hasBookmark(a,'m4',false);
  await b.waitForFunction(()=>runs.size===2);
  assert.equal(await b.textContent('#run-name'),'Playthrough 1');
  await reload(a);assert.equal(await a.textContent('#run-name'),'Other run');
  await a.click('#playthroughs');await a.click('[data-run=main]');
  await create(a,'Shared');
  await hasBookmark(a,'m4',false);
  await b.waitForFunction(()=>players.length===2);
  await openPlayers(b);await shot(b,'server-players');
  await b.click('#players .close');await b.click('#runs .close');
  await select(b,'Shared');
  await openPlayers(a);await a.fill('#player-label','Family');await a.click('#rename-player button');
  await a.click('#runs .close');
  await b.waitForFunction(()=>$('player-name').textContent==='Family');
  await bookmark(a,'m11');await hasBookmark(b,'m11');
  await reload(b);await hasBookmark(b,'m11');
  assert.equal(await b.textContent('#player-name'),'Family');
  await a.click('#settings');
  const copy={format:'vi-tracker',version:1,ultimate:true,done:['m2'],records:{notes:{m2:'Shared note'}}};
  const upload=async()=>a.locator('#upload').setInputFiles({name:'save.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(copy))});
  await upload();await a.click('#apply');
  await b.waitForFunction(()=>ultimate&&done.has('m2')&&records.notes.m2==='Shared note');
  await upload();await a.waitForSelector('#restore');
  await bookmark(b,'m4');await hasBookmark(a,'m4');
  await a.click('#apply');
  assert.match(await a.textContent('#backup-status'),/changed/i);
  assert.equal(await a.textContent('#storage span'),'On server');
  await a.click('#prefs .close');
  await a.click('[data-entry=m2]');await a.click('[data-edit-note=m2]');
  await a.fill('#editor textarea','Draft');
  await bookmark(b,'m5');await hasBookmark(a,'m5');
  await a.click('#editor-save');
  assert.match(await a.textContent('#edit-error'),/draft/);
  assert.equal(await a.inputValue('#editor textarea'),'Draft');
  await a.click('#editor .actions .close');
  assert.equal(await b.evaluate(()=>records.notes.m2),'Shared note');

  // Hold a request while the other browser commits. Dependent changes
  // must be rolled back, and the newer server progress must be visible.
  let release,started;
  const wait=new Promise(resolve=>{release=resolve}),held=new Promise(resolve=>{started=resolve});
  await a.route('**/api/players/*',async route=>{
    if(route.request().method()==='PATCH'){started();await wait}
    await route.continue();
  });
  await bookmark(a,'m2');await held;await bookmark(a,'m11');
  await bookmark(b,'m3');await idle(b);release();await idle(a);
  await hasBookmark(a,'m3');await hasBookmark(a,'m2',false);await hasBookmark(a,'m11');
  assert.match(await a.textContent('#alert'),/rejected/);
  await a.unroute('**/api/players/*');
  await a.route('**/api/players/*',route=>route.request().method()==='PATCH'?route.abort():route.continue());
  await bookmark(a,'m2');await idle(a);await hasBookmark(a,'m2',false);
  assert.match(await a.textContent('#alert'),/not confirmed/);
  await a.unroute('**/api/players/*');
  server.closeAllConnections();
  await a.waitForFunction(()=>remote.offline);
  await bookmark(b,'m2');await hasBookmark(a,'m2');
  await mode(a,'browser');await hasBookmark(a,'m4');await hasBookmark(a,'m11',false);
  await reload(a);
  assert.equal(await a.textContent('#storage span'),'Saved locally');
  assert.deepEqual(await a.evaluate(()=>Object.keys(records.bookmarks)),['m4']);
  await mode(a,'server');await hasBookmark(a,'m3');
  await a.route('**/api/players',route=>route.abort());
  await a.reload();await a.waitForSelector('#connection[open]');
  await a.click('#use-browser');await ready(a);await hasBookmark(a,'m4');
  assert.equal(await a.textContent('#storage span'),'Saved locally');
  assert.deepEqual(errors,[]);
  console.log('Player isolation, sync, restore, conflict and reconnect checks passed.');
}finally{
  await browser.close();
  server.closeAllConnections();server.close();
}
