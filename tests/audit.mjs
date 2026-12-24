// Local regression tests. Every test owns a fresh, offline storage partition.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
after(()=>browser.close());
const url=new URL('../index.html',import.meta.url).href;
const legacy={format:'vi-tracker',version:1,ultimate:false,done:['m2']};
const idle=p=>p.waitForFunction(()=>pendingWrites===0);
const ready=p=>p.locator('#storage[aria-label]').waitFor({state:'attached'});
const openTool=async(p,key)=>{
  await p.click('[data-view=tools]');await p.click('#tool-tabs [data-tool='+key+']');
};
const upload=(p,data)=>p.locator('#upload').setInputFiles({name:'save.json',mimeType:'application/json',
  buffer:Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))});
const readStore=p=>p.evaluate(async()=>{
  let keys,values;
  await transaction('readonly',s=>{keys=s.getAllKeys();values=s.getAll()});
  return Object.fromEntries(keys.result.map((key,i)=>[key,values.result[i]]));
});
const seed=async(p,data)=>{
  await p.evaluate(rows=>transaction('readwrite',s=>{
    for(const [k,v] of Object.entries(rows))s.put(v,k);
  }),data);
  await p.reload();await ready(p);
};
function check(title,run){
  test(title,async t=>{
    const context=await browser.newContext({offline:true,timezoneId:'Europe/Bucharest'});
    const errors=[];
    context.setDefaultTimeout(4000);
    context.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
    context.on('page',p=>{
      p.on('pageerror',e=>errors.push(e.message));
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    });
    t.after(async()=>{await context.close();assert.deepEqual(errors,[])});
    async function tab(){
      const p=await context.newPage();await p.goto(url);await ready(p);return p;
    }
    await run(await tab(),tab);
  });
}

check('view URLs restore chapters, missable lists, map modes and tracker tabs offline',async p=>{
  async function visit(control,hash){
    await p.click(control);
    assert.equal(new URL(p.url()).hash,hash);
    await p.reload();await ready(p);
    assert.equal(new URL(p.url()).hash,hash);
    assert.ok(await p.isVisible(control+'[aria-pressed=true]'),hash);
  }
  await visit('[data-chapter="0"]','#missions/0');
  await visit('[data-chapter="3"]','#missions/3');
  await visit('[data-filter=side]','#missions/3?type=side');
  assert.equal(await p.textContent('#chapter-title'),'Chapter 3');
  await p.click('[data-view=missables]');
  for(const status of ['risk','missed','available','upcoming','completed','all']){
    await visit('[data-status='+status+']','#missables/'+status);
  }
  await visit('[data-filter=pickup]','#missables/all?type=pickup');
  await p.click('[data-view=map]');
  for(const mode of ['directory','heists','collectibles']){
    await visit('[data-mode='+mode+']','#map/'+mode);
  }
  await p.selectOption('#group','flamingo');
  await p.reload();await ready(p);
  assert.equal(await p.inputValue('#group'),'flamingo');
  await p.click('[data-view=tools]');
  for(const key of ['awards','saved','journal','heists','slots','history','goals']){
    await visit('#tool-tabs [data-tool='+key+']','#tracker/'+key);
  }
  assert.deepEqual(await readStore(p),{});
});

check('view URLs support browser history, linked lists and invalid fragments',async p=>{
  await p.click('[data-reminders=m18]');
  const reminders=p.url();
  await p.reload();await ready(p);
  assert.ok(await p.isVisible('[data-return=m18]'));
  await p.click('[data-return=m18]');
  await p.goBack();await p.waitForSelector('[data-return=m18]');
  assert.equal(p.url(),reminders);
  await p.goForward();await p.waitForSelector('#row-m18');
  await p.click('#show-report');await p.click('[data-report-list=remaining]');
  await p.reload();await ready(p);
  assert.match(await p.innerText('#reminder'),/Remaining in Chapter 1/);
  await p.goto(url+'#tracker/saved?saved=unknown');
  await p.waitForSelector('#tool-tabs [data-tool=saved][aria-pressed=true]');
  assert.equal(await p.inputValue('[data-refine=saved]'),'');
  await p.goto(url+'#map/constructor?group=unknown');
  await p.waitForSelector('[data-mode=heists][aria-pressed=true]');
  assert.equal(await p.inputValue('#group'),'banks');
  await p.goto(url+'#missions/999?report=constructor');
  await p.waitForSelector('#row-m18');
  assert.equal(new URL(p.url()).hash,'#missions/1');
  assert.equal(await p.locator('.walk:visible').count(),0);
});

check('view URLs preserve search, map selection and combined filters without reopening spoilers',async p=>{
  const search='A&B ? #1';
  await p.fill('#query',search);await p.click('#hide-done');
  await p.reload();await ready(p);
  assert.equal(await p.inputValue('#query'),search);
  assert.ok(await p.isChecked('#hide-done'));
  await p.click('[data-view=map]');await p.click('[data-mode=directory]');
  await p.selectOption('#group','doors');
  const pin='#pin-door_094cbe6ec537c325';
  await p.click(pin+' .pinselect');await p.click(pin+' .spoiler');
  assert.doesNotMatch(new URL(p.url()).hash,/9810/);
  await p.reload();await ready(p);
  assert.equal(await p.inputValue('#group'),'doors');
  assert.ok(await p.isVisible(pin+'.selected'));
  assert.equal(await p.locator('.walk:visible').count(),0);
  await openTool(p,'saved');
  await p.selectOption('[data-refine=saved]','notes');
  await p.selectOption('[data-refine=kind]','mission');
  const saved=p.url();
  await p.reload();await ready(p);
  assert.equal(await p.inputValue('[data-refine=kind]'),'mission');
  assert.equal(await p.inputValue('[data-refine=saved]'),'notes');
  assert.equal(p.url(),saved);
});

check('view URLs keep an explicit chapter while opening the bare file still resumes progress',async(p,tab)=>{
  await p.setViewportSize({width:390,height:844});
  await p.click('[data-chapter="5"]');
  await seed(p,{m38:true});
  assert.equal(await p.textContent('#chapter-title'),'Chapter 5');
  assert.ok(await p.locator('#chapters [aria-pressed=true]').evaluate(b=>b.getBoundingClientRect().right<=innerWidth));
  const fresh=await tab();
  assert.equal(await fresh.textContent('#chapter-title'),'Chapter 2');
});

check('a stale playthrough list cannot create a duplicate destination',async(p,tab)=>{
  const other=await tab();
  await p.click('#playthroughs');await other.click('#playthroughs');
  await p.fill('#new-name','Road Trip');await p.click('#new-run');await idle(p);
  await other.fill('#new-name','road trip');await other.click('#new-run');await idle(other);
  const store=await readStore(other);
  assert.equal(Object.keys(store).filter(k=>k.startsWith('@name/')).length,1);
  assert.equal(store['@active'],await p.evaluate(()=>activeRun));
  assert.equal(await other.evaluate(()=>activeRun),'main');
  assert.match(await other.locator('#run-error').innerText(),/name/i);
});

check('rename and undo check other playthrough names inside the write transaction',async(p,tab)=>{
  await seed(p,{'@name/main':'Original','@name/other':'Side'});
  const other=await tab();
  await other.click('#playthroughs');await other.click('[data-run=other]');
  async function rename(page,name){
    await page.click('#playthroughs');await page.fill('#rename-name',name);
    await page.click('#rename-form button');await idle(page);
  }
  await rename(p,'New name');await openTool(p,'history');
  await other.reload();await ready(other);
  await rename(other,'Original');
  await p.click('[data-undo]');await p.waitForFunction(()=>!document.body.inert);
  assert.equal((await readStore(p))['@name/main'],'New name');
  await p.click('#playthroughs');await p.fill('#rename-name','Fresh');
  await rename(other,'Fresh');
  await p.click('#rename-form button');await idle(p);
  assert.equal((await readStore(p))['@name/main'],'New name');
});

check('a conflicting reminder invalidates an open missable decision',async(p,tab)=>{
  const other=await tab();
  await p.click('[data-review=m13]');await other.click('[data-review=m13]');
  await other.click('[data-decision=missed]');await idle(other);
  await p.click('#decision [data-dismiss]');await idle(p);
  assert.equal(await p.locator('#decision').isVisible(),false);
  assert.equal((await readStore(p))['@review/m13'],'missed');
});

check('a synchronous failure during a staged save is recoverable without a page error',async p=>{
  await p.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){
      if(key==='@tracker/history')throw new DOMException('Write blocked','QuotaExceededError');
      return put.call(this,value,key);
    };
  });
  await p.click('#check-m4');await p.click('#only-current');await idle(p);
  assert.match(await p.locator('#storage').textContent(),/Session only/);
  await p.click('#settings');
  const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);
  assert.deepEqual(JSON.parse(await readFile(await backup.path(),'utf8')).done,['m4']);
  await p.reload();await ready(p);
  const store=await readStore(p);
  assert.equal(store.m4,true);assert.equal(store['@tracker/history'].entries.length,1);
  assert.ok(!Object.keys(store).some(k=>k.includes('/pending/')));
});

check('invalid UTF-8 cannot silently replace a character in a restored note',async p=>{
  const raw=Buffer.from(JSON.stringify({...legacy,records:{notes:{m1:'here!'}}}));
  raw[raw.indexOf('!')]=255;
  await p.click('#settings');await upload(p,raw);
  await p.waitForFunction(()=>!$('restore').hidden||$('backup-status').textContent);
  assert.ok(await p.locator('#restore').isHidden());
  assert.match(await p.locator('#backup-status').innerText(),/UTF-8|invalid/i);
  assert.deepEqual(await readStore(p),{});
});

check('restore refuses unrecognized values at checklist and decision addresses',async p=>{
  for(const key of ['m1','edition','@review/m13']){
    await seed(p,{[key]:{future:'keep'},m11:true});
    const before=await readStore(p);
    await p.click('#settings');await upload(p,legacy);await p.click('#apply');
    await p.waitForFunction(()=>$('backup-status').textContent);
    assert.deepEqual(await readStore(p),before,key);
    assert.match(await p.locator('#backup-status').innerText(),/unchanged/);
    await p.evaluate(k=>transaction('readwrite',s=>s.delete(k)),key);
  }
});

check('malformed local history and names stay inert and leave export available',async p=>{
  await seed(p,{'@name/main':{future:true},'@tracker/history':{token:'invalid',entries:[null]},m4:true});
  const before=await readStore(p);
  await openTool(p,'history');
  assert.equal(await p.locator('[data-undo]').count(),0);
  assert.match(await p.locator('#tool-body').innerText(),/unavailable|unsupported/i);
  await p.click('[data-view=missions]');await p.click('#check-m4');await idle(p);
  assert.ok(await p.locator('#check-m4').isChecked());
  await p.click('#settings');
  const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);
  assert.deepEqual(JSON.parse(await readFile(await backup.path(),'utf8')).done,['m4']);
  assert.deepEqual(await readStore(p),before);
});

check('unsupported local bookmarks do not break controls or overwrite stored data',async p=>{
  const key='@tracker/v1/bookmarks/m4';
  await seed(p,{[key]:{future:true}});
  await p.click('#row-m4 [data-bookmark]');
  assert.match(await p.locator('#toast').innerText(),/unsupported/i);
  assert.deepEqual((await readStore(p))[key],{future:true});
});

check('a stale action distinguishes a stored undefined value from an absent key',async(p,tab)=>{
  const other=await tab(),bookmark='@tracker/v1/bookmarks/m4';
  for(const key of [bookmark,'@tracker/history']){
    await other.evaluate(k=>transaction('readwrite',s=>s.put(undefined,k)),key);
    await p.click('#row-m4 [data-bookmark]');await idle(p);
    assert.deepEqual(await other.evaluate(async()=>{
      let keys,values;
      await transaction('readonly',s=>{keys=s.getAllKeys();values=s.getAll()});
      return [keys.result,values.result.map(v=>typeof v)];
    }),[[key],['undefined']]);
    assert.equal(await p.locator('#row-m4 [data-bookmark]').getAttribute('aria-pressed'),'false');
    await other.evaluate(k=>transaction('readwrite',s=>s.delete(k)),key);
    await p.reload();await ready(p);
  }
});

check('nearby navigation visits the entire original cluster before repeating',async p=>{
  await p.click('[data-view=map]');await p.click('[data-mode=directory]');
  const start='door_094cbe6ec537c325';
  await p.click('[data-select='+start+']');
  const ids=await p.evaluate(()=>nearby(byId.get(selectedPin)).map(r=>r.id));
  assert.ok(ids.length>=3);
  const cycle=[];
  for(const id of ids){
    cycle.push(await p.evaluate(()=>selectedPin));
    await p.click('#near-pins');
  }
  assert.deepEqual(cycle.sort(),ids.sort());
  assert.equal(await p.evaluate(()=>selectedPin),start);
});

check('map search ignores text available only in the site spoiler',async p=>{
  await p.click('[data-view=map]');await p.click('[data-mode=directory]');
  await p.fill('#map-search',"Sebastian's Sea Shack");
  assert.equal(await p.locator('#pin-native_safe_d093a73b76545ed0').count(),0);
  await p.fill('#map-search','Kingpin Bowling');
  await p.click('#pin-native_safe_d093a73b76545ed0 .spoiler');
  assert.match(await p.locator('#pinlist').innerText(),/Sebastian/);
});

check('marking a site solved preserves an unfinished discovery and its leading zeros',async p=>{
  await p.click('[data-view=map]');await p.click('[data-mode=directory]');
  await p.fill('#map-search','Sandy Dreams');await p.click('#pinlist .spoiler');
  await p.fill('[name=code]','0037');await p.click('[data-solved]');
  assert.equal(await p.inputValue('[name=code]'),'0037');
  assert.equal(await p.evaluate(()=>Object.keys(records.codes).length),0);
  await p.click('.code-save');await idle(p);
  assert.equal(await p.evaluate(()=>Object.values(records.codes)[0]),'0037');
});

check('hide found preserves neighboring rows, keyboard focus and the map totals',async p=>{
  await p.click('[data-view=map]');await p.click('[data-mode=collectibles]');await p.click('#hide-pins');
  const rows=p.locator('#pinlist input[data-id]');
  const second=await rows.nth(1).elementHandle();
  await rows.first().press('Space');
  assert.ok(await second.evaluate(el=>el.isConnected&&document.activeElement===el));
  assert.equal(await rows.count(),1188);
  assert.match(await p.locator('#pin-count').innerText(),/^1 of 1189 found/);
  assert.equal(await p.locator('#board .map-dot.selected').count(),1);
  await p.click('[data-view=missions]');
  assert.equal(await p.locator('#pinlist article, #board .map-dot').count(),0);
  await p.click('[data-view=map]');
  assert.equal(await rows.count(),1188);
});

check('keyboard focus follows a disappearing mission, award and history row',async p=>{
  await p.click('#hide-done');await p.locator('#check-m1').press('Space');await p.click('#only-current');
  assert.ok(await p.evaluate(()=>document.activeElement.matches('#rows input[data-id]')));
  await openTool(p,'awards');await p.selectOption('[data-refine=state]','locked');
  await p.locator('#award-a01 [data-action=unlock]').press('Enter');
  assert.ok(await p.evaluate(()=>document.activeElement.matches('[data-action=unlock]')));
  await idle(p);await openTool(p,'history');
  await p.locator('[data-undo]').first().press('Enter');
  await p.waitForFunction(()=>!document.body.inert);
  assert.ok(await p.evaluate(()=>document.activeElement.matches('[data-undo]')));
});

const first='a'.repeat(32),second='b'.repeat(32);
const timestamp='2026-10-25T01:15:39.123Z';
check('journal updates a linked mission filter after its last match is removed',async p=>{
  const note={kind:'Crime',contact:'',text:'Note',follow:'',mission:'m4',time:timestamp};
  await seed(p,{['@tracker/v1/journal/'+first]:note,['@tracker/v1/journal/'+second]:{...note,mission:'m2'}});
  await openTool(p,'journal');await p.selectOption('[data-refine=mission]','m4');
  await p.click('[data-action=edit-journal]');await p.click('#editor-remove');
  await p.locator('#editor').waitFor({state:'hidden'});
  assert.equal(await p.inputValue('[data-refine=mission]'),'');
  assert.equal(new URL(p.url()).hash,'#tracker/journal');
  assert.equal(await p.locator('[data-action=edit-journal]').count(),1);
});

check('editing a slot label preserves the exact instant across a DST overlap',async p=>{
  const key='@tracker/v1/slots/'+first;
  await seed(p,{[key]:{label:'Before',target:'m4',last:'',chapter:1,time:timestamp}});
  await openTool(p,'slots');await p.click('[data-action=edit-slot]');
  await p.fill('[name=label]','After');await p.click('#editor-save');await idle(p);
  const row=(await readStore(p))[key];
  assert.equal(row.label,'After');assert.equal(row.time,timestamp);
});

check('a valid maximum heist position still allows an append and undo',async p=>{
  const key='@tracker/v1/heists/'+first;
  const place=await p.evaluate(()=>PLACES[0].id);
  const heist={rank:999999999,stage:'Planned',place,gear:'',prerequisites:'',tasks:'',expected:0,actual:null,costs:null};
  await seed(p,{[key]:heist});
  await openTool(p,'heists');await p.click('[data-action=new-heist]');await p.click('#editor-save');
  await p.waitForFunction(()=>!$('editor').open||$('edit-error').textContent);
  assert.equal(await p.locator('#edit-error').textContent(),'');
  assert.equal(await p.locator('[data-action=edit-heist]').count(),2);
  assert.equal(await p.locator('#tool-body article').first().getAttribute('id'),'heist-'+first);
  await openTool(p,'history');await p.click('[data-undo]');await p.waitForFunction(()=>!document.body.inert);
  assert.deepEqual((await readStore(p))[key],heist);
  assert.equal(await p.evaluate(()=>orderedHeists().length),1);
});

check('new playthrough survives an immediate reload without an undo entry',async p=>{
  await Promise.all([p.waitForEvent('load'),p.evaluate(()=>{
    $('playthroughs').click();$('new-name').value='Reload check';$('new-run').click();
    location.reload();
  })]);
  await ready(p);
  assert.equal(await p.locator('#run-name').textContent(),'Reload check');
  const store=await readStore(p);
  assert.equal(store['@name/'+store['@active']],'Reload check');
  assert.equal(Object.keys(store).length,2);
});

check('rapid independent clicks survive reload in order without partial history',async p=>{
  const ids=await p.evaluate(()=>GUIDE.filter(r=>r.chapter===1).slice(0,30).map(r=>r.id));
  await Promise.all([p.waitForEvent('load'),p.evaluate(ids=>{
    for(const id of ids)document.querySelector('#row-'+id+' [data-bookmark]').click();
    location.reload();
  },ids)]);
  await ready(p);
  const store=await readStore(p);
  assert.deepEqual(await p.evaluate(()=>Object.keys(records.bookmarks).sort()),[...ids].sort());
  assert.deepEqual(store['@tracker/history'].entries.map(e=>e.changes[0][0].split('/').at(-1)),[...ids].reverse());
  assert.ok(!Object.keys(store).some(k=>k.includes('/pending/')));
});

check('map keyboard controls defer to browser zoom and navigation shortcuts',async p=>{
  await p.click('[data-view=map]');
  const frame=p.locator('#board .map-window');
  const cancelled=await frame.evaluate(el=>['ctrlKey','metaKey','altKey'].map((modifier,i)=>
    !el.dispatchEvent(new KeyboardEvent('keydown',{key:['+','-','ArrowLeft'][i],[modifier]:true,bubbles:true,cancelable:true}))));
  assert.deepEqual(cancelled,[false,false,false]);
});

check('cyclic pending edits stay untouched and are reported as unresolved',async p=>{
  const token='c'.repeat(32),key='@tracker/pending/'+token;
  const item={run:'main',parent:token,entry:{id:first,time:timestamp,changes:[['m4',null,true]]}};
  await seed(p,{[key]:item,m11:true});
  assert.ok(await p.locator('#alert').isVisible());
  assert.match(await p.locator('#toast').textContent(),/interrupted/i);
  assert.ok(await p.locator('#check-m11').isChecked());
  const raw=await p.evaluate(()=>Object.fromEntries(savedData));
  assert.deepEqual(raw,{[key]:item,m11:true});
});

check('partial recovery exports committed edits and leaves the failed edit for a retry',async(p,tab)=>{
  const pending='@tracker/pending/';
  const item=(id,parent,key)=>({run:'main',parent,entry:{id,time:timestamp,changes:[[key,null,true]]}});
  const observer=await tab();
  await p.addInitScript(()=>{
    const put=IDBObjectStore.prototype.put;
    let writes=0;
    IDBObjectStore.prototype.put=function(value,key){
      if(key==='@tracker/history'&&++writes===2)throw new DOMException('Write blocked','QuotaExceededError');
      return put.call(this,value,key);
    };
  });
  await seed(p,{[pending+first]:item(first,null,'m4'),[pending+second]:item(second,first,'m2')});
  const store=await readStore(observer);
  assert.ok(store.m4&&!store.m2&&store[pending+second]&&!store[pending+first]);
  assert.ok(await p.locator('#alert').isVisible());
  await p.click('#settings');
  const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);
  assert.deepEqual(JSON.parse(await readFile(await backup.path(),'utf8')).done,['m4']);
  assert.ok(await p.locator('#check-m4').isChecked());
  await observer.reload();await ready(observer);
  const recovered=await readStore(observer);
  assert.ok(recovered.m4&&recovered.m2&&!recovered[pending+second]);
  assert.equal(recovered['@tracker/history'].entries.length,2);
});

check('sparse local history shows a warning instead of breaking the history screen',async p=>{
  await p.evaluate(()=>transaction('readwrite',store=>store.put({
    token:'a'.repeat(32),entries:[{id:'b'.repeat(32),time:'2026-01-01T00:00:00.000Z',changes:Array(1)}]
  },'@tracker/history')));
  await p.reload();await ready(p);await openTool(p,'history');
  assert.match(await p.locator('#tool-body').innerText(),/unsupported/i);
  assert.equal(await p.locator('[data-undo]').count(),0);
});

check('a category filter cannot turn outstanding reminders into an all-clear',async p=>{
  await p.click('[data-reminders=m18]');await p.click('[data-filter=story]');
  assert.match(await p.locator('#rows').innerText(),/No matching reminders/);
  assert.doesNotMatch(await p.locator('#rows').innerText(),/All reminders reviewed/);
  await p.click('#rows [data-clear]');
  assert.equal(await p.locator('#rows article').count(),9);
  assert.ok(await p.locator('[data-return=m18]').isVisible());
});

check('a conflicting bookmark refresh closes the stale actions menu',async(p,tab)=>{
  const other=await tab();
  await p.click('#row-m4 [data-entry]');await other.click('#row-m2 [data-bookmark]');await idle(other);
  await p.click('#entry-menu [data-bookmark]');await idle(p);
  assert.ok(await p.locator('#entry-menu').isHidden());
  assert.equal(await p.locator('#row-m4 [data-bookmark]').getAttribute('aria-pressed'),'false');
  assert.equal(await p.locator('#row-m2 [data-bookmark]').getAttribute('aria-pressed'),'true');
});

check('an export repairs duplicate heist positions only on a copy and remains restorable',async p=>{
  const place=await p.evaluate(()=>PLACES[0].id);
  const heist={rank:1,stage:'Planned',place,gear:'',prerequisites:'',tasks:'',expected:0,actual:null,costs:null};
  await seed(p,{['@tracker/v1/heists/'+first]:heist,['@tracker/v1/heists/'+second]:heist});
  const before=await readStore(p);
  await p.click('#settings');
  const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);
  const data=JSON.parse(await readFile(await backup.path(),'utf8'));
  assert.equal(new Set(Object.values(data.records.heists).map(r=>r.rank)).size,2);
  assert.match(await p.locator('#backup-status').textContent(),/order|position/i);
  assert.deepEqual(await readStore(p),before);
  await upload(p,data);await p.locator('#restore').waitFor();
  await p.click('#apply');await p.waitForFunction(()=>$('backup-status').textContent.includes('restored'));
  assert.deepEqual(await p.evaluate(()=>records.heists),data.records.heists);
});

check('an oversized local group gets an explicit recovery warning and is not truncated',async p=>{
  const item={kind:'Contact',mission:'',contact:'',text:'Fictional',follow:'',time:timestamp};
  const rows=Object.fromEntries(Array.from({length:501},(_,n)=>['@tracker/v1/journal/'+n.toString(16).padStart(32,'0'),item]));
  await seed(p,rows);await p.click('#settings');
  const [backup]=await Promise.all([p.waitForEvent('download'),p.click('#export')]);
  const data=JSON.parse(await readFile(await backup.path(),'utf8'));
  assert.equal(Object.keys(data.records.journal).length,501);
  assert.match(await p.locator('#backup-status').textContent(),/500.*import/i);
  assert.deepEqual(await readStore(p),rows);
});

check('a rejected discovery keeps the draft only in its current disclosure',async(p,tab)=>{
  const other=await tab();
  await p.click('[data-view=map]');await p.click('[data-mode=directory]');
  await p.fill('#map-search','Sandy Dreams');await p.click('#pinlist .spoiler');
  await p.fill('[name=code]','0037');
  await other.click('#row-m2 [data-bookmark]');await idle(other);
  await p.click('.code-save');await idle(p);
  assert.equal(await p.locator('[name=code]').count(),1);
  assert.equal(await p.inputValue('[name=code]'),'0037');
  assert.match(await p.locator('.code-form').innerText(),/draft|not saved/i);
  assert.deepEqual(await p.evaluate(()=>records.codes),{});
  assert.doesNotMatch(await p.locator('#toast').textContent(),/0037/);
  await p.click('#pinlist .spoiler');await p.click('#pinlist .spoiler');
  assert.equal(await p.inputValue('[name=code]'),'');
});

check('a code conflict keeps the draft even when the new status excludes the site',async(p,tab)=>{
  const other=await tab();
  for(const page of [p,other]){
    await page.click('[data-view=map]');await page.click('[data-mode=directory]');
    await page.fill('#map-search','Sandy Dreams');await page.selectOption('#group','doors');
    await page.selectOption('#site-status','missing');await page.click('#pinlist .spoiler');
  }
  await p.fill('[name=code]','0254');
  await other.fill('[name=code]','6000');await other.click('.code-save');await idle(other);
  await p.click('.code-save');await idle(p);
  assert.equal(await p.locator('[name=code]').count(),1);
  assert.equal(await p.inputValue('[name=code]'),'0254');
  assert.equal(await p.inputValue('#site-status'),'');
  assert.doesNotMatch(new URL(p.url()).hash,/site-status|0254|6000/);
  assert.equal(await p.inputValue('#group'),'doors');
  assert.equal(await p.inputValue('#map-search'),'Sandy Dreams');
  assert.match(await p.locator('.code-form').innerText(),/filter/i);
  assert.equal((await readStore(p))['@tracker/v1/codes/door_ac27a12965155bd9'],'6000');
  await p.click('#pinlist .spoiler');await p.click('#pinlist .spoiler');
  assert.equal(await p.inputValue('[name=code]'),'6000');
});

check('closing a disclosure during save still refreshes the filtered site list',async p=>{
  await p.click('[data-view=map]');await p.click('[data-mode=directory]');
  await p.fill('#map-search','Sandy Dreams');await p.selectOption('#site-status','missing');
  await p.click('#pinlist .spoiler');await p.fill('[name=code]','0037');
  await p.evaluate(()=>{
    document.querySelector('.code-save').click();
    document.querySelector('#pinlist .spoiler').click();
  });
  await idle(p);
  assert.equal((await readStore(p))['@tracker/v1/codes/door_ac27a12965155bd9'],'0037');
  assert.equal(await p.locator('#pinlist article').count(),0);
  assert.match(await p.locator('#pin-count').innerText(),/0 of 0/);
  assert.equal(await p.locator('.code-form').count(),0);
});

check('an empty-profile restore avoids per-entry reads and redundant deletions',async p=>{
  await p.click('#settings');await upload(p,legacy);await p.locator('#restore').waitFor();
  await p.evaluate(()=>{
    window.io={get:0,delete:0};
    for(const method of Object.keys(io)){
      const impl=IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method]=function(...args){io[method]++;return impl.apply(this,args)};
    }
  });
  await p.click('#apply');await p.waitForFunction(()=>$('backup-status').textContent.includes('restored'));
  const calls=await p.evaluate(()=>io);
  assert.ok(calls.get<10&&calls.delete===0,JSON.stringify(calls));
  const store=await readStore(p);
  assert.deepEqual(Object.keys(store).sort(),['@tracker/history','m2']);
});

check('a legacy tab adding a check without history invalidates a restore preview',async(p,tab)=>{
  const other=await tab();
  await p.click('#settings');await upload(p,legacy);await p.locator('#restore').waitFor();
  await other.evaluate(()=>transaction('readwrite',s=>s.put(true,'m4')));
  await p.click('#apply');await p.waitForFunction(()=>$('backup-status').textContent.includes('Progress changed'));
  assert.deepEqual(await readStore(p),{m4:true});
  assert.deepEqual(await p.evaluate(()=>[...done]),['m4']);
});

check('an interrupted restore is atomic and never replays over a later edit',async p=>{
  await seed(p,{m4:true,unrelated:'kept'});
  await p.click('#settings');await upload(p,legacy);await p.locator('#restore').waitFor();
  await Promise.all([p.waitForEvent('load'),p.evaluate(()=>{$('apply').click();location.reload()})]);
  await ready(p);
  const store=await readStore(p);
  if(store.m4)assert.deepEqual(store,{m4:true,unrelated:'kept'});
  else{
    assert.equal(store.m2,true);assert.equal(store.unrelated,'kept');
    assert.deepEqual(store['@tracker/history'].entries,[]);
  }
  await p.click('#row-m4 [data-bookmark]');await idle(p);
  const next=await readStore(p);
  await p.reload();await ready(p);
  assert.deepEqual(await readStore(p),next);
});

check('portrait and short landscape keep the review controls and map accessible',async p=>{
  await p.setViewportSize({width:320,height:568});
  await p.click('[data-chapter="5"]');await p.click('#check-m135');
  for(const [width,height] of [[568,320],[844,390],[320,568]]){
    await p.setViewportSize({width,height});
    assert.ok(await p.evaluate(()=>{
      const body=$('warning-body'),dialog=$('warning'),proceed=$('proceed').getBoundingClientRect();
      return document.documentElement.scrollWidth<=innerWidth&&dialog.scrollWidth<=dialog.clientWidth+1&&
        body.clientHeight>0&&proceed.bottom<=innerHeight&&proceed.top>=0;
    }),'review at '+width+'x'+height);
  }
  await p.keyboard.press('Escape');
  await p.click('[data-view=map]');
  const frame=p.locator('#board .map-window');
  await frame.focus();await frame.press('+');await frame.press('ArrowDown');
  await p.setViewportSize({width:568,height:320});
  await p.click('#board [data-zoom=center]');
  assert.ok(await frame.evaluate(el=>{
    const dot=el.querySelector('.selected').getBoundingClientRect(),r=el.getBoundingClientRect();
    return Math.abs(dot.left+dot.width/2-r.left-r.width/2)<2&&Math.abs(dot.top+dot.height/2-r.top-r.height/2)<2;
  }));
});

check('source credits and the full license fit a 320 pixel dialog',async p=>{
  await p.setViewportSize({width:320,height:568});
  await p.click('#about');await p.click('#notes summary');
  assert.ok(await p.locator('#notes').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await p.keyboard.press('Escape');
  assert.ok(await p.evaluate(()=>document.activeElement.id==='about'));
});

check('all guide and map disclosures match the source, without external assets or duplicate controls',async p=>{
  const counts=await p.evaluate(async()=>{
    await document.fonts.ready;
    const counts={guide:0,locations:0,heists:0,collectibles:0,sites:0,goals:0,awards:0};
    const check=(v,label)=>{if(!v)throw Error(label)};
    const unique=()=>{
      const ids=[...document.querySelectorAll('[id]')].map(el=>el.id);
      check(new Set(ids).size===ids.length,'Duplicate DOM id');
      for(const b of document.querySelectorAll('[aria-controls]'))check($(b.getAttribute('aria-controls')),'Unknown control target');
    };
    $('ultimate').click();
    for(let chapter=0;chapter<6;chapter++){
      document.querySelector('[data-chapter="'+chapter+'"]').click();
      check(!$('rows').querySelector('.walk:not([hidden]),.walk *'),'Unexpected guide disclosure');
      for(const row of GUIDE)if(row.chapter===chapter)opened.add(row.id);
      renderMissions();unique();
      for(const row of GUIDE.filter(r=>r.chapter===chapter)){
        const text=$('details-'+row.id).textContent;
        check(row.details.every(s=>text.includes(s)),row.id);
        counts.guide++;
        counts.locations+=$('details-'+row.id).querySelectorAll('[data-location]').length;
      }
    }
    for(const mode of ['heists','directory','collectibles']){
      setupMap(mode);$('group').value='all';changeView('map');
      check(!$('pinlist').querySelector('.walk:not([hidden]),.walk *'),'Unexpected site disclosure');
      for(const row of shownPins)opened.add(row.id);
      showAtlas();unique();
      for(const row of shownPins){
        const panel=$('pin-details-'+row.id);
        check(panel.textContent.trim(),row.id);
        if(/^\d+$/.test(row.code))check(panel.textContent.includes(row.code),row.id);
        check(!!$('board').querySelector('[data-pin="'+row.id+'"]')===(row.x!==null),'Unmapped '+row.id);
      }
      counts[mode==='directory'?'sites':mode]=shownPins.length;
    }
    for(const key of ['awards','goals']){
      tool=key;changeView('tools');unique();
      counts[key]=$('tool-body').querySelectorAll('article').length;
      if(key==='awards'){
        for(const a of AWARDS){
          const row=$('award-'+a.id);
          check(!row.textContent.includes(a.detail)&&(!a.hidden||!row.textContent.includes(a.title)),a.id);
          row.querySelector('[data-action=details]').click();
          check(row.textContent.includes(a.detail)&&row.textContent.includes(a.title),a.id);
        }
      }
    }
    return counts;
  });
  assert.deepEqual(counts,{guide:255,locations:333,heists:804,collectibles:1190,sites:393,goals:35,awards:55});
});

check('the fallback plan does not present a blocked follow-up as ready',async p=>{
  const checks=await p.evaluate(()=>Object.fromEntries(selected().filter(r=>!['m105','mfelipe'].includes(r.id)).map(r=>[r.id,true])));
  await seed(p,{...checks,'@review/m105':'missed'});
  await p.click('#show-plan');
  assert.equal(await p.locator('[data-jump=mfelipe]').count(),0);
  assert.match(await p.locator('#plan-note').innerText(),/prerequisite/i);
  assert.ok(await p.locator('[data-open-missed]').isVisible());
});
