import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile,writeFile,mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const dir=await mkdtemp(join(tmpdir(),'vi-features-')),file=join(dir,'index.html');
const url=pathToFileURL(file).href,build=await readFile(new URL('../index.html',import.meta.url));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const errors=[],requests=[];
try{
  const context=await browser.newContext({offline:true,viewport:{width:1440,height:960}});
  context.on('request',req=>{if(/^https?:/.test(req.url()))requests.push(req.url())});
  context.on('page',p=>{
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  });
  const page=await context.newPage(),l=s=>page.locator(s),click=s=>l(s).first().click();
  const select=(s,v)=>l(s).selectOption(v), fill=(s,v)=>l(s).fill(v);
  const ready=async()=>{await l('#storage[aria-label]').waitFor({state:'attached'});await page.evaluate(()=>document.fonts.ready)};
  const saveEditor=async(action='save')=>{
    await click('#editor-'+action);
    await l('#editor').waitFor({state:'hidden'});
  };
  const idle=()=>page.waitForFunction(()=>pendingWrites===0);
  const reload=async()=>{await idle();await page.reload();await ready()};
  const shot=async name=>{if(process.env.QA_SHOTS)await page.screenshot({path:join(process.env.QA_SHOTS,name+'.png')})};
  const dump=()=>page.evaluate(async()=>{
    const store=db.transaction('progress').objectStore('progress');
    const req=r=>new Promise(resolve=>r.onsuccess=()=>resolve(r.result));
    const [keys,values]=await Promise.all([req(store.getAllKeys()),req(store.getAll())]);
    return [db.name,db.version,[...db.objectStoreNames],Object.fromEntries(keys.map((k,i)=>[k,values[i]]))];
  });
  if(process.env.PREVIOUS_HTML){
    await writeFile(file,await readFile(process.env.PREVIOUS_HTML));
    await page.goto(url);await ready();
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const tx=db.transaction('progress','readwrite'), store=tx.objectStore('progress');
      const seed={'@active':'other','@name/main':'Original','@name/other':'Road trip',m11:true,edition:true,
        '@review/m13':'missed',msqualo:true,[PLACES[0].id]:true,'future-data':{kept:1},
        '@run/other/m2':true,'@run/other/@review/m13':'open','@run/other/msqualo':true,
        ['@run/other/'+PLACES[1].id]:true,'@run/other/@newer/key':'unknown'};
      for(const [k,v] of Object.entries(seed))store.put(v,k);
      tx.oncomplete=resolve;tx.onabort=reject;
    }));
    const previous=await dump(),ids=await page.evaluate(()=>[...allowed]);
    assert.deepEqual(previous.slice(0,3),['gta-vi-offline-checklist',1,['progress']]);
    await writeFile(file,build);await page.reload();await ready();
    assert.deepEqual(await dump(),previous);assert.deepEqual(await page.evaluate(()=>[...allowed]),ids);
    await click('#playthroughs');await click('[data-run=main]');
    assert.ok(await l('#check-m11').isChecked());assert.ok(await l('#ultimate').isChecked());
    await click('#playthroughs');await click('[data-run=other]');await reload();
    assert.deepEqual(await dump(),previous);
    assert.deepEqual(await page.evaluate(()=>[review.get('m13'),done.has('msqualo'),ultimate]),['open',true,false]);
    await click('#playthroughs');await fill('#new-name','Test');await click('#new-run');
  }else{await writeFile(file,build);await page.goto(url);await ready()}
  const gotoMap=async mode=>{await click('[data-view=map]');await click('[data-mode='+mode+']')};
  const tool=async key=>{await click('[data-view=tools]');await click('#tool-tabs [data-tool='+key+']')};
  const visible=()=>l('body').innerText();

  // Review a jump with an existing check, a pickup and two manual decisions.
  await click('#check-m4');
  assert.ok(await l('#warning').isVisible());
  await click('#only-current');
  await click('[data-review=m13]');await click('[data-decision=missed]');
  await click('[data-review=m12]');await click('[data-decision=open]');
  await fill('#query','Trailer cash');await click('#check-mcash');
  await fill('#query','Coming Home');await idle();
  const beforeCatch=await dump();
  await l('#check-m18').press('Space');
  assert.ok(await l('#warning').isVisible());assert.ok(!await l('#check-m18').isChecked());
  const proposed=()=>l('#catch-up input:checked:not(:disabled)').evaluateAll(inputs=>inputs.map(i=>i.value));
  assert.deepEqual(await proposed(),['m0','m1','m2','m3','m5','m6','m9','m10','m11']);
  assert.equal(await l('#catch-up input[value=m4]').count(),0);
  assert.ok(await l('#catch-up input[value=mcash]').isDisabled());
  assert.ok(await l('#catch-up input[value=mcash]').isChecked());
  assert.equal(await l('#catch-up input[value=m22]').count(),0);
  assert.match(await l('#warning').innerText(),/Coming Home/);
  assert.match(await l('#warning').innerText(),/Confirmed missed/);
  assert.doesNotMatch(await l('#warning').ariaSnapshot(),/0420|Walkthrough/);
  await l('#catch-up input[value=m13]').press('Space');
  await page.keyboard.press('Escape');
  assert.deepEqual(await dump(),beforeCatch);
  assert.ok(await page.evaluate(()=>document.activeElement.id==='check-m18'));
  await click('#check-m18');
  assert.ok(!await l('#catch-up input[value=m13]').isChecked());
  await click('#catch-up input[value=m2]');
  await click('#catch-up input[value=m13]');
  await shot('catch-up');
  assert.match(await l('#proceed').innerText(),/10/);
  await click('#proceed');await idle();
  assert.equal(await l('#query').inputValue(),'Coming Home');
  assert.deepEqual(await page.evaluate(()=>[...done].sort()),['m0','m1','m10','m11','m13','m18','m3','m4','m5','m6','m9','mcash']);
  assert.deepEqual(await page.evaluate(()=>[...review]),[['m12','open']]);
  assert.equal(await l('#overall').getAttribute('value'),'12');
  await reload();await tool('history');
  assert.match(await l('#tool-body article').first().innerText(),/Coming Home.*10/);
  await click('[data-undo]');await page.waitForFunction(()=>!done.has('m18'));
  assert.deepEqual(await page.evaluate(()=>[[...done].sort(),review.get('m12'),review.get('m13')]),[['m4','mcash'],'open','missed']);
  // Undo the test setup and check that the original route returns.
  for(let n=4;n>0;n--){
    await click('[data-undo]');await page.waitForFunction(n=>document.querySelectorAll('[data-undo]').length===n-1,n);
  }
  await click('[data-view=missions]');
  assert.equal(await l('#overall').getAttribute('value'),'0');

  // An older preview must never overwrite a change made in another tab.
  await click('#check-m18');await click('#catch-up input[value=m13]');
  const concurrent=await context.newPage();await concurrent.goto(url);
  await concurrent.locator('[data-review=m13]').click();
  await concurrent.locator('[data-decision=missed]').click();
  await concurrent.waitForFunction(()=>pendingWrites===0);
  const outside=await dump();
  await click('#proceed');await idle();
  assert.deepEqual(await dump(),outside);
  assert.equal(await page.evaluate(()=>review.get('m13')),'missed');
  assert.equal(await l('#overall').getAttribute('value'),'0');
  // A reminder edit can trigger a conflict refresh before confirmation.
  await click('#check-m18');await click('#catch-up input[value=m12]');
  await concurrent.locator('[data-review=m12]').click();
  await concurrent.locator('[data-decision=missed]').click();
  await concurrent.waitForFunction(()=>pendingWrites===0);
  const updated=await dump();
  await click('#warning [data-dismiss]');await idle();
  assert.ok(await l('#warning').isHidden(),'discard the review when a conflicting reminder reloads progress');
  assert.equal(await page.evaluate(()=>review.get('m12')),'missed','stale review overwrote a newer manual decision');
  assert.deepEqual(await dump(),updated);
  await concurrent.close();
  await tool('history');await click('[data-undo]');await page.waitForFunction(()=>review.size===1);
  await click('[data-undo]');await page.waitForFunction(()=>review.size===0);

  await gotoMap('directory');
  await select('#availability','published');await select('#group','doors');
  await fill('#map-search','Sandy Dreams');await shot('directory');
  assert.equal(await l('#pinlist article').count(),1);
  assert.doesNotMatch(await visible(),/0420/);
  await click('#pinlist .spoiler');assert.match(await visible(),/0420/);
  await fill('#pinlist [name=code]','0007');await click('#pinlist .code-save');
  await click('#pinlist [data-solved]');await click('#pinlist .box input');
  await select('#site-status','recorded');assert.equal(await l('#pinlist article').count(),1);
  assert.doesNotMatch(await visible(),/0007/);
  await click('#pinlist .spoiler');assert.equal(await l('#pinlist [name=code]').inputValue(),'0007');
  await click('#pinlist [data-source=m4]');assert.ok(await l('#row-m4').isVisible());
  assert.equal(await l('.walk:visible').count(),0);
  await click('#go-back');assert.equal(await l('#map-search').inputValue(),'Sandy Dreams');
  assert.equal(await l('#site-status').inputValue(),'recorded');
  await gotoMap('collectibles');await select('#group','flamingo');
  await click('#pinlist .pinselect');await click('#back-pin');
  assert.ok(await page.evaluate(()=>document.activeElement.matches('.pinselect')));
  await click('#pinlist [data-entry]');await click('#entry-menu [data-bookmark]');await page.keyboard.press('Escape');
  await click('#pinlist .box input');await click('#hide-pins');
  assert.match(await l('#pin-count').innerText(),/1 of 125 found.*124 remaining/);
  assert.equal(await l('#pinlist article').count(),124);
  await select('#group','card');await fill('#map-search','Vicki');await click('#pinlist .box input');
  await click('[data-view=missions]');await fill('#query','Vicki');
  assert.ok(await l('#check-mvicki').isChecked());
  await click('#row-mvicki [data-bookmark]');
  await click('#row-mvicki [data-entry]');await click('[data-edit-note]');
  const note='\n<img src=x onerror=alert(1)>\n'+'w'.repeat(1400)+'\nPrivate note';
  await fill('#editor textarea',note);await saveEditor();
  await tool('saved');assert.doesNotMatch(await visible(),/Private note/);
  await select('[data-refine=kind]','collectible');assert.equal(await l('#tool-body article').count(),2);
  await select('[data-refine=saved]','notes');
  await click('#tool-body [data-edit-note]');assert.equal(await l('#editor textarea').inputValue(),note);
  assert.equal(await l('#editor img').count(),0);await page.keyboard.press('Escape');
  await click('#tool-body [data-source=mvicki]');assert.ok(await l('#row-mvicki').isVisible());
  await click('#go-back');assert.ok(await l('#tool-body [data-source=mvicki]').isVisible());
await tool('goals');
  assert.match(await l('#goal-flamingos').innerText(),/1 \/ 100/);
  const overall=await l('#percent').textContent();
  await click('#goal-flamingos [data-action=count]');await fill('[name=count]','100');await saveEditor();
  assert.match(await l('#goal-flamingos').innerText(),/100 \/ 100/);
  assert.equal(await l('#percent').textContent(),overall);
  await click('#tool-tabs [data-tool=awards]');assert.doesNotMatch(await visible(),/Break the Bank|Complete The Cartel/);
  await click('#award-a08 [data-action=details]');assert.match(await visible(),/Break the Bank/);
  await click('#award-a08 [data-action=unlock]');await select('[data-refine=platform]','xbox');
  assert.equal(await l('#award-a08 [data-action=unlock]').getAttribute('aria-pressed'),'false');
  assert.doesNotMatch(await l('[data-refine=tier]').innerText(),/Bronze|Silver|Gold/);
  await select('[data-refine=tier]','25');
  assert.ok(await l('#award-a08').isVisible());assert.equal(await l('#award-a01').count(),0);
  await select('[data-refine=platform]','ps5');
  assert.equal(await l('[data-refine=tier]').inputValue(),'');
  assert.equal(await l('#award-a08 [data-action=unlock]').getAttribute('aria-pressed'),'true');
  await shot('awards');
  await click('#tool-tabs [data-tool=journal]');await click('[data-action=new-journal]');
  await select('[name=kind]','Decision');await fill('[name=contact]','Private contact');
  await fill('[name=text]','Private event');await fill('[name=follow]','Private outcome');
  await select('[name=mission]','m13');await saveEditor();
  assert.doesNotMatch(await visible(),/Private (event|outcome|contact)/);
  await click('[data-action=edit-journal]');assert.equal(await l('[name=mission]').inputValue(),'m13');
  await fill('[name=text]','Correction');await saveEditor();
  await select('[data-refine=kind]','Crime');assert.equal(await l('[data-action=edit-journal]').count(),0);
  await click('#tool-tabs [data-tool=heists]');
  for(const actual of ['250','75']){
    await click('[data-action=new-heist]');await select('[name=stage]','Visited');
    await fill('[name=gear]','Private gear');await fill('[name=tasks]','Private approach');
    await fill('[name=actual]',actual);await fill('[name=expected]','100');await fill('[name=costs]','10');await saveEditor();
  }
  assert.equal(await l('[data-action=edit-heist]').count(),2);
  assert.doesNotMatch(await visible(),/Private (gear|approach)|305/);
  const first=await l('#tool-body article').first().getAttribute('id');
  await click('[data-action=down]');assert.notEqual(await l('#tool-body article').first().getAttribute('id'),first);
  await click('[data-action=totals]');assert.match(await visible(),/\$305/);
  await click('[data-view=missions]');await click('#check-m11');await click('#only-current');await click('#check-m18');
  await click('#warning [data-slot]');await fill('[name=label]','Before cutoff');await saveEditor();
  assert.ok(!await l('#check-m18').isChecked());await click('#check-m18');await click('#only-current');
  await click('[data-view=missables]');await click('[data-status=missed]');await click('[data-review=m13]');
  assert.match(await l('#decision').innerText(),/Recorded save/);
  await click('[data-decision=missed]');await tool('history');
  assert.doesNotMatch(await visible(),/Private (event|outcome|contact|note)|0007|Before cutoff/);
  assert.match(await l('#tool-body article').first().innerText(),/Buy Flowers/);
  await click('[data-undo]');await page.waitForFunction(()=>!review.has('m13'));
  await click('[data-undo]');await page.waitForFunction(()=>!done.has('m18'));
  assert.ok(await page.evaluate(()=>route.alerts.get('m18').some(r=>r.id==='m13')&&route.suggestions.some(r=>r.id==='m13')));
  await click('[data-view=missions]');await click('#show-report');assert.match(await l('#report-body').innerText(),/0 confirmed/);
  await page.keyboard.press('Escape');

// Slot reminders never check the underlying mission, including dismissal.
  await click('#check-m18');await click('#warning [data-dismiss]');await page.keyboard.press('Escape');
  assert.ok(!await l('#check-m18').isChecked());await tool('slots');
  await click('#tool-body [data-action=edit-slot]');assert.equal(await l('[name=label]').inputValue(),'Before cutoff');
  await fill('[name=label]','Manual slot B');await saveEditor();
  await click('#tool-body [data-dismiss]');await idle();
  assert.ok(await page.evaluate(()=>!records.dismissed.m18&&!done.has('m18')));
  await gotoMap('directory');await fill('#map-search','Sandy Dreams');await click('#pinlist .spoiler');
  await fill('[name=code]','0035');await click('.code-save');await click('[data-remove-code]');
  await tool('history');await click('[data-undo]');await page.waitForFunction(()=>Object.values(records.codes).includes('0035'));
  await tool('saved');await click('#saved-mvicki [data-edit-note]');await saveEditor('remove');
  assert.ok(await page.evaluate(()=>!records.notes.mvicki&&records.bookmarks.mvicki));
  await tool('history');await click('[data-undo]');await page.waitForFunction(()=>!!records.notes.mvicki);
  await idle();
  const download=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),click('#export')]);
    return JSON.parse(await readFile(await file.path(),'utf8'));
  };
  const upload=data=>l('#upload').setInputFiles({name:'copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  const restore=async data=>{
    await upload(data);await l('#restore').waitFor();
    await click('#apply');await page.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('restored'));
  };
  await click('#settings');const extended=await download();
  assert.equal(extended.version,1);assert.equal(extended.records.notes.mvicki,note);
  assert.equal(extended.records.codes.door_ac27a12965155bd9,'0035');
  assert.equal(Object.keys(extended.records.heists).length,2);
  assert.ok(!JSON.stringify(extended).includes('@tracker/history'));
  const legacy={format:'vi-tracker',version:1,ultimate:false,done:['m2']};
  await upload({...legacy,records:{codes:{door_brian:1234}}});await page.waitForFunction(()=>$('backup-status').textContent.includes('Invalid'));
  assert.ok(await l('#restore').isHidden());
  const before=await dump();
  await upload(legacy);await l('#restore').waitFor();
  assert.match(await l('#restore-note').innerText(),/(?:Test|Playthrough 1).*Reset reviews.*Keep missing groups.*Notes.*Codes/);
  assert.doesNotMatch(await l('#restore-note').innerText(),/0035|Private note/);
  await click('#cancel');assert.deepEqual(await dump(),before);
  // Abort after the extension writes are queued. Neither history nor the other groups may change.
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(value,key){
      if(key.endsWith('@tracker/history')){
        IDBObjectStore.prototype.put=put;throw new DOMException('Injected write failure','QuotaExceededError');
      }
      return put.call(this,value,key);
    };
  });
  await upload({...legacy,records:{notes:{},slots:{},codes:{}}});await click('#apply');
  await page.waitForFunction(()=>$('backup-status').textContent.includes('unchanged'));
  assert.deepEqual(await dump(),before);
  await restore({...legacy,review:{m13:'open'}});
  const merged=await download();
  assert.deepEqual(merged.records,extended.records);assert.deepEqual(merged.done,['m2']);assert.equal(merged.review.m13,'open');
  await restore(legacy);assert.equal((await download()).review,undefined);
  await click('#prefs .close');await tool('history');assert.equal(await l('[data-undo]').count(),0);
  await click('#playthroughs');await fill('#new-name','Import target');await click('#new-run');
  await click('#settings');assert.deepEqual((await download()).records.notes,{});
  await restore(extended);await click('#prefs .close');await reload();
  await click('#settings');const copy=await download();
  for(const key of ['records','done','ultimate','review'])assert.deepEqual(copy[key],extended[key]);
  await click('#prefs .close');await tool('history');assert.equal(await l('[data-undo]').count(),0);
  if(process.env.PREVIOUS_HTML){
    const raw=(await dump())[3];
    assert.deepEqual(raw['future-data'],{kept:1});assert.equal(raw['@run/other/@newer/key'],'unknown');
    assert.equal(raw['@review/m13'],'missed');assert.equal(raw['@run/other/@review/m13'],'open');
  }
  // Old history rows must not undo newer work, even after an ABA change or a restore of identical checks.
  await click('[data-view=missions]');await click('#check-m2');await click('#only-current');await idle();await tool('history');
  const second=await context.newPage();await second.goto(url);await second.locator('#row-m2').waitFor();
  const otherClick=s=>second.locator(s).first().click();
  await otherClick('#check-m2');await otherClick('#check-m2');await otherClick('#only-current');await second.waitForFunction(()=>pendingWrites===0);
  const recent=await dump();
  await click('[data-undo]');await page.waitForFunction(()=>$('toast').textContent.includes('Another tab'));
  assert.deepEqual(await dump(),recent);
  await click('#settings');await upload(legacy);await l('#restore').waitFor();
  await otherClick('#check-m3');await otherClick('#only-current');await second.waitForFunction(()=>pendingWrites===0);
  await click('#apply');await page.waitForFunction(()=>$('backup-status').textContent.includes('Progress changed'));
  assert.ok(await page.evaluate(()=>done.has('m3')));
  await click('#prefs .close');await tool('history');
  await otherClick('#settings');
  await second.locator('#upload').setInputFiles({name:'copy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(extended))});
  await otherClick('#apply');await second.waitForFunction(()=>$('backup-status').textContent.includes('restored'));
  await click('[data-undo]');await page.waitForFunction(()=>!document.querySelector('[data-undo]'));
  assert.equal(await page.evaluate(()=>records.notes.mvicki),note);
  await second.close();
  await click('[data-view=missions]');await click('#settings');await click('#ultimate');await click('#prefs .close');
  await fill('#query','Squalo');await click('#row-msqualo [data-bookmark]');
  await click('#settings');await click('#ultimate');await click('#prefs .close');await tool('saved');
  assert.equal(await l('#saved-msqualo').count(),0);await reload();
  await click('#settings');await click('#ultimate');await click('#prefs .close');await tool('saved');
  assert.equal(await l('#saved-msqualo').count(),1);
  // Simulate storage unavailable in one new page. Nothing may fall back to another backend.
  const temp=await context.newPage();await temp.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:undefined}));
  await temp.goto(url);await temp.locator('#row-m4').waitFor();
  await temp.locator('#row-m4 [data-bookmark]').click();await temp.locator('#settings').click();
  const [backup]=await Promise.all([temp.waitForEvent('download'),temp.locator('#export').click()]);
  assert.deepEqual(JSON.parse(await readFile(await backup.path(),'utf8')).records.bookmarks,{m4:true});
  await temp.close();

// Navigate without the pointer, then exercise the same HTML in a touch context.
  await click('[data-view=missions]');await page.keyboard.press('/');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'query');
  await fill('#query','0420');assert.equal(await l('#rows article').count(),0);
  await fill('#query','Private note');assert.equal(await l('#rows article').count(),0);
  await fill('#query','Lab Fees');await l('#row-m4 .spoiler').focus();await page.keyboard.press('Enter');
  assert.match(await visible(),/0420/);await gotoMap('directory');
  await fill('#map-search','0420');assert.equal(await l('#pinlist article').count(),0);
  await fill('#map-search','Sandy Dreams');await l('#pinlist .pinselect').first().focus();await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(()=>document.activeElement.matches('.map-window')));
  const transform=()=>l('#board .map-sheet').evaluate(el=>el.style.transform);
  const old=await transform();await page.keyboard.press('ArrowRight');assert.notEqual(await transform(),old);
  await page.keyboard.press('+');await l('#back-pin').press('Enter');
  assert.doesNotMatch(await visible(),/0420|0035/);
  assert.doesNotMatch(await l('#atlas').ariaSnapshot(),/0420|0035/);
  await click('#pinlist .spoiler');await click('#pinlist .pinselect');
  assert.doesNotMatch(await visible(),/0420|0035/);
  const phone=await browser.newContext({offline:true,isMobile:true,hasTouch:true,viewport:{width:390,height:850},reducedMotion:'reduce'});
  phone.on('request',req=>{if(/^https?:/.test(req.url()))requests.push(req.url())});
  const mobile=await phone.newPage();mobile.setDefaultTimeout(5000);
  mobile.on('pageerror',e=>errors.push(e.message));mobile.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const m=s=>mobile.locator(s),tap=s=>m(s).first().tap();
  const fit=async label=>assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
    [...document.querySelectorAll('dialog[open],#pinlist,.record,.maprow')].every(el=>el.scrollWidth<=el.clientWidth+1)),label);
  const snap=async name=>{if(process.env.QA_SHOTS)await mobile.screenshot({path:join(process.env.QA_SHOTS,'phone-'+name+'.png'),animations:'disabled'})};
  const confirmVisible=async()=>assert.ok(await m('#proceed').evaluate(button=>{
    const box=button.getBoundingClientRect(),dialog=button.closest('dialog').getBoundingClientRect();
    return box.bottom<=dialog.bottom&&box.top>=dialog.top&&box.bottom<=innerHeight;
  }),'Confirmation needs to stay visible while reviewing a long list');
  await mobile.goto(url);await m('#row-m11').waitFor();
  await tap('#playthroughs');await m('#rename-name').fill('W'.repeat(40));await tap('#rename-form button');
  await tap('[data-view=map]');await tap('[data-mode=collectibles]');await m('#group').selectOption('card');
  await m('#map-search').fill('Starlet Motel');await fit('phone collectible list');
  assert.equal(await m('#pinlist .pinselect').count(),3);
  await tap('#pinlist .pinselect');const current=await m('#pinlist .selected').getAttribute('id');
  await tap('#near-pins');assert.notEqual(await m('#pinlist .selected').getAttribute('id'),current);
  await tap('#back-pin');await tap('#pinlist .selected [data-entry]');await tap('#entry-menu [data-bookmark]');
  await tap('#entry-menu [data-edit-note]');await m('#editor textarea').fill(note);await fit('mobile note editor');
  await tap('#editor-save');await m('#editor').waitFor({state:'hidden'});await tap('[data-view=tools]');await tap('#tool-tabs [data-tool=saved]');
  assert.doesNotMatch(await m('body').innerText(),/Private note/);
  await tap('#tool-body [data-edit-note]');assert.equal(await m('#editor textarea').inputValue(),note);
  await mobile.keyboard.press('Escape');
  for(const width of [390,320]){
    await mobile.setViewportSize({width,height:820});
    for(const key of ['goals','awards','saved','journal','heists','slots','history']){
      await tap('#tool-tabs [data-tool='+key+']');await fit(key+' at '+width);
      if(width===390&&['goals','awards','saved'].includes(key))await snap(key);
      if(['journal','heists','slots'].includes(key)){
        await tap('#tool-body .filled');await fit(key+' editor at '+width);await mobile.keyboard.press('Escape');
      }
    }
    await tap('[data-view=map]');await tap('[data-mode=directory]');
    await m('#map-search').fill('Sandy Dreams');await tap('#pinlist .spoiler');await fit('phone code form at '+width);
    await m('#pinlist [name=code]').fill('0012');await tap('.code-save');
    await tap('[data-mode=collectibles]');await m('#group').selectOption('underwater');await fit('phone map at '+width);
    await snap('map-'+width);
    await tap('[data-view=missions]');await tap('#check-m18');await fit('phone warning at '+width);
    await confirmVisible();
    await snap('catch-story-'+width);
    await tap('#catch-tabs [aria-controls=catch-missables]');
    assert.ok(!await m('#catch-story').isVisible());
    await tap('#catch-missables input[value=m13]');
    await fit('phone missables at '+width);await confirmVisible();await snap('catch-missables-'+width);
    await tap('#catch-tabs [aria-controls=catch-story]');
    await tap('#catch-story input[value=m2]');
    assert.match(await m('#proceed').innerText(),/11/);
    await tap('.warning-actions .close');
    assert.ok(!await m('#check-m18').isChecked());await tap('[data-view=tools]');
  }
  await mobile.setViewportSize({width:320,height:568});
  await tap('[data-view=missions]');await tap('[data-chapter="5"]');await tap('#check-m135');
  await confirmVisible();
  assert.equal(await m('#catch-story input:checked').count(),110);
  assert.equal(await m('#catch-missables input').count(),72);
  await tap('#catch-tabs [aria-controls=catch-missables]');
  await tap('#catch-missables input[value=mend]');
  await tap('#proceed');await mobile.reload();await m('#check-m135').waitFor();
  assert.ok(await m('#check-m135').isChecked());
  assert.equal(await m('#overall').getAttribute('value'),'112');
  assert.ok(await mobile.evaluate(()=>done.has('mend')&&!done.has('m130')&&!done.has('m13')&&!done.has('m139')));
  await tap('#check-m135');assert.ok(!await m('#check-m135').isChecked());
  await tap('#check-m135');assert.ok(!await m('#warning').isVisible());
  assert.ok(await m('#check-m135').isChecked());
  await phone.close();

// A mission may be a checkpoint for a pickup and have its own, later deadline.
  await click('[data-view=missions]');await fill('#query','Bad Driver!');await click('#check-m105');
  assert.equal(await l('#warning [data-slot]').getAttribute('data-slot'),'m105');
  await click('#warning [data-dismiss]');assert.equal(await l('#warning [data-slot]').getAttribute('data-slot'),'m105');
  await click('#warning [data-slot]');assert.equal(await l('#editor [name=target]').inputValue(),'m105');
  await page.keyboard.press('Escape');
  await tool('heists');await l('[data-action=edit-heist]').last().click();await saveEditor('remove');
  await click('[data-action=new-heist]');await saveEditor();
  await tool('history');await l('#tool-body [data-undo]').nth(1).click();
  await page.waitForFunction(()=>Object.keys(records.heists).length===3);
  assert.equal(await page.evaluate(()=>new Set(Object.values(records.heists).map(h=>h.rank)).size),3);
  await tool('saved');await click('#saved-mvicki [data-edit-note]');await fill('#editor textarea','Unsaved draft');
  const writer=await context.newPage();await writer.goto(url);
  await writer.locator('#row-m4 [data-bookmark]').click();await writer.waitForFunction(()=>pendingWrites===0);
  await click('#editor-save');await page.waitForFunction(()=>$('edit-error').textContent.length>0);
  assert.equal(await l('#editor textarea').inputValue(),'Unsaved draft');
  assert.equal(await page.evaluate(()=>records.notes.mvicki),note);
  await page.keyboard.press('Escape');await writer.close();

await gotoMap('directory');await select('#group','doors');
  const menu=l('#pinlist [data-entry]').nth(2),menuId=await menu.getAttribute('data-entry');
  await menu.click();await click('#entry-menu [data-tool=saved]');await click('#go-back');
  assert.equal(await page.evaluate(()=>document.activeElement.closest('article')?.id),'pin-'+menuId);
  // Reopen an interrupted action, once without write access and once with it.
  const interrupted=await browser.newContext({offline:true});
  const recovery=await interrupted.newPage();recovery.setDefaultTimeout(5000);
  recovery.on('pageerror',e=>errors.push(e.message));
  await recovery.goto(url);await recovery.locator('#row-m4').waitFor();
  await recovery.evaluate(()=>new Promise((resolve,reject)=>{
    const tx=db.transaction('progress','readwrite'),store=tx.objectStore('progress');
    store.put('alt','@active');store.put('Recovery test','@name/alt');store.put(true,'@run/alt/m11');
    store.put({run:'alt',parent:null,entry:{id:'b'.repeat(32),time:'2026-01-02T03:04:05.000Z',
      changes:[['@run/alt/m2',null,true]]}},'@run/alt/@tracker/pending/'+'a'.repeat(32));
    tx.oncomplete=resolve;tx.onabort=reject;
  }));
  await recovery.addInitScript(()=>{
    const tx=IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction=function(...args){
      if(args[1]==='readwrite')throw new DOMException('Write blocked','QuotaExceededError');
      return tx.apply(this,args);
    };
  });
  await recovery.reload();await recovery.locator('#row-m11').waitFor();
  assert.equal(await recovery.locator('#run-name').innerText(),'Recovery test');
  assert.ok(await recovery.locator('#check-m11').isChecked());assert.ok(await recovery.locator('#alert').isVisible());
  await recovery.locator('#settings').click();
  const [recFile]=await Promise.all([recovery.waitForEvent('download'),recovery.locator('#export').click()]);
  assert.deepEqual(JSON.parse(await readFile(await recFile.path(),'utf8')).done,['m11']);
  const recovered=await interrupted.newPage();await recovered.goto(url);await recovered.locator('#row-m11').waitFor();
  assert.ok(await recovered.locator('#check-m11').isChecked());assert.ok(await recovered.locator('#check-m2').isChecked());
  await recovered.reload();await recovered.locator('#row-m11').waitFor();
  assert.equal(await recovered.evaluate(()=>logState(savedData,activeRun).entries.length),1);
  // IndexedDB allows structured values that cannot be serialized as JSON.
  await recovered.evaluate(async()=>{
    const unknown={info:42n};
    unknown.self=unknown;
    await transaction('readwrite',store=>store.add(unknown,'future-structured-key'));
    await loadProgress();
    await loadProgress();
  });
  await recovered.locator('#check-m4').click();await recovered.locator('#only-current').click();await recovered.waitForFunction(()=>pendingWrites===0);
  await recovered.reload();await recovered.locator('#row-m4').waitFor();
  assert.ok(await recovered.locator('#check-m4').isChecked());
  assert.ok(await recovered.evaluate(()=>{
    const unknown=savedData.get('future-structured-key');
    return unknown.info===42n&&unknown.self===unknown;
  }));
  await interrupted.close();

  await idle();assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('Extended offline browser checks passed.');
}finally{await browser.close();await rm(dir,{recursive:true,force:true})}
