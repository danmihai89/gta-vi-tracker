// Optional browser smoke test. Run with PLAYWRIGHT_PATH and CHROME_PATH set.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const root=new URL('../',import.meta.url);
const dist=await readFile(new URL('index.html',root));
const dir=await mkdtemp(join(tmpdir(),'vi-qa-'));
const file=join(dir,'index.html');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const errors=[],requests=[];
try {
  const context=await browser.newContext({offline:true,viewport:{width:1440,height:1000}});
  const page=await context.newPage();
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if(m.type()==='error')errors.push(m.text()) });
  context.on('request',req=>{if(/^https?:/.test(req.url())) requests.push(req.url())});
  const l=selector=>page.locator(selector);
  const click=selector=>l(selector).first().click();
  const checked=selector=>l(selector).isChecked();
  const shots=async name=>{if(process.env.QA_SHOTS)await page.screenshot({path:join(process.env.QA_SHOTS,name+'.png')})};
  const upload=data=>l('#upload').setInputFiles({name:'save.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
  const ready=async()=>{await l('#storage[aria-label]').waitFor({state:'attached'});await page.evaluate(()=>document.fonts.ready)};
  const site=pathToFileURL(file).href;
  if(process.env.PREVIOUS_HTML){
    await writeFile(file,await readFile(process.env.PREVIOUS_HTML));
    await page.goto(site);await ready();
    await click('#check-m11');
    if(await l('#only-current').isVisible())await click('#only-current');
    await click('#settings');await click('#ultimate');await click('#prefs .close');
    await click('[data-view="map"]');await click('#pinlist input[data-id]');
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const tx=db.transaction('progress','readwrite');
      tx.objectStore('progress').put(true,'unknown-future-key');
      tx.oncomplete=resolve;tx.onabort=reject;
    }));
    // A fragment-only navigation would keep the previous script in memory.
    await page.goto('about:blank');
  }
  await writeFile(file,dist);await page.goto(site);await ready();
  assert.equal(await l('#storage').innerText(),'Saved locally');
  assert.equal(await l('#run-name').innerText(),'Playthrough 1');
  if(process.env.PREVIOUS_HTML){
    assert.ok(await checked('#check-m11'));assert.ok(await checked('#ultimate'));
    await click('[data-view="map"]');assert.ok(await l('#pinlist input[data-id]').first().isChecked());
    await click('[data-view="missions"]');
  } else {await click('#check-m11');await click('#only-current')}
  assert.equal(await l('.walk:visible').count(),0);
  await shots('planner');
  await click('#show-plan');await shots('plan-dialog');assert.match(await l('#plan-list').innerText(),/Buy Flowers/);
  await click('#plan-list [data-jump="m13"]');assert.equal(await l('.walk:visible').count(),0);
  await click('#check-m18');assert.ok(await l('#warning').isVisible());assert.ok(!await checked('#check-m18'));
  await shots('warning');await click('#review-first');assert.ok(await l('#row-m13').isVisible());
  await click('[data-return="m18"]');await click('#check-m18');await click('#only-current');
  await click('[data-view="missables"]');await click('[data-status="missed"]');
  assert.ok(await l('#row-m13').isVisible());assert.match(await l('#row-m13').innerText(),/Possibly missed/);
  await shots('missed');await click('[data-review="m13"]');await click('[data-decision="open"]');
  assert.equal(await l('#row-m13').count(),0);await click('[data-status="available"]');
  await click('[data-review="m13"]');await click('[data-decision="missed"]');
  await click('[data-status="missed"]');assert.match(await l('#row-m13').innerText(),/Confirmed missed/);
  await click('#show-report');await l('#report-chapter').selectOption('1');await shots('report');
  assert.match(await l('#report-body').innerText(),/1 confirmed/);
  await click('[data-report-list="missed"]');assert.ok(await l('#row-m13').isVisible());
  await click('#playthroughs');await l('#new-name').fill('Alternate');await click('#new-run');
  assert.equal(await l('#overall').getAttribute('value'),'0');assert.ok(!await checked('#check-m11'));
  await click('#check-m2');await click('#only-current');await click('#settings');await click('#ultimate');await click('#prefs .close');
  await page.reload();await ready();assert.equal(await l('#run-name').innerText(),'Alternate');
  assert.ok(await checked('#check-m2'));await click('#playthroughs');await shots('runs');await click('[data-run="main"]');
  assert.ok(await checked('#check-m11'));assert.ok(await checked('#check-m18'));assert.ok(!await checked('#check-m2'));
  await click('#settings');
  const [download]=await Promise.all([page.waitForEvent('download'),click('#export')]);
  const backup=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(backup.review.m13,'missed');assert.ok(backup.done.includes('m11'));
  const legacy={format:'vi-tracker',version:1,done:['m3'],ultimate:false};
  await upload({...legacy,review:{m3:'missed'}});await page.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('Invalid'));
  await upload(legacy);await click('#cancel');assert.ok(await checked('#check-m11'));
  await upload(legacy);await click('#apply');await page.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('restored'));
  await click('#prefs .close');await page.reload();await ready();
  assert.ok(await checked('#check-m3'));assert.ok(!await checked('#check-m11'));
  if(process.env.PREVIOUS_HTML) assert.ok(await page.evaluate(()=>new Promise(resolve=>{
    const req=db.transaction('progress').objectStore('progress').get('unknown-future-key');
    req.onsuccess=()=>resolve(req.result);
  })));
  await click('#playthroughs');await click('[data-run]:not([data-run="main"])');assert.ok(await checked('#check-m2'));
  await click('#settings');await upload(backup);await click('#apply');await page.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('restored'));
  await click('#prefs .close');await click('[data-view="missables"]');await click('[data-status="missed"]');
  assert.match(await l('#row-m13').innerText(),/Confirmed missed/);
  await click('[data-review="m13"]');await click('[data-decision="auto"]');await click('#check-m13');
  assert.equal(await l('#row-m13').count(),0);await click('[data-status="completed"]');assert.ok(await checked('#check-m13'));
  await click('[data-view="missions"]');await click('[data-chapter="1"]');await click('#check-m18');
  await click('#check-m35');assert.ok(await l('#warning').isVisible());await page.keyboard.press('Escape');
  assert.ok(!await checked('#check-m35'));await click('#row-m4 .spoiler');assert.match(await l('#details-m4').innerText(),/0420/);
  await click('#row-m4 .place-btn');assert.ok(await l('#location').isVisible());await page.keyboard.press('Escape');
  await click('[data-view="map"]');await l('#map-search').fill('Kingpin Bowling');assert.doesNotMatch(await l('#pinlist').innerText(),/0300/);
  await click('#pinlist .spoiler');assert.match(await l('#pinlist').innerText(),/0300/);
  await click('[data-view="missions"]');await page.evaluate(()=>scrollTo(0,0));
  for (const width of [1440,1080,860,768,390,320]) {
    await page.setViewportSize({width,height:900});await shots('missions-'+width);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+width);
  }
  await click('[data-view="missables"]');await click('[data-status="risk"]');await shots('mobile-risk');
  await click('#settings');await shots('mobile-settings');await page.keyboard.press('Escape');
  await click('#show-plan');await shots('mobile-plan');await page.keyboard.press('Escape');
  await click('#playthroughs');await shots('mobile-runs');
  await l('#new-name').fill('playthrough 1');await click('#new-run');
  assert.match(await l('#run-error').innerText(),/different name/);
  const title='<b>Exact</b> '+ 'W'.repeat(27);
  await l('#rename-name').fill(title);await click('#rename-form button');
  assert.equal(await l('#run-name').textContent(),title,'rename did not update the current playthrough');
  await page.reload();await ready();
  assert.equal(await l('#run-name').textContent(),title);
  assert.equal(await l('#playthroughs b').count(),0);
  for(const width of [320,375,381,390,500,731,831,960,1351,1440]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.evaluate(()=>{
      const rect=sel=>document.querySelector(sel).getBoundingClientRect();
      const brand=rect('header h1'),tools=rect('.tools'),nav=rect('nav');
      return document.documentElement.scrollWidth<=innerWidth &&
        brand.bottom>tools.top && brand.right<=tools.left &&
        (nav.top>=tools.bottom || (brand.right<=nav.left && nav.right<=tools.left));
    }),'toolbar at '+width);
  }
  await click('#playthroughs');await click('[data-run="main"]');assert.ok(await checked('#check-m3'));
  // An aborted import cannot delete even a subset of the previous checks.
  await click('#settings');await upload(backup);
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args){
      if(args[1]==='m11'){
        IDBObjectStore.prototype.put=put;
        throw new DOMException('Simulated quota failure','QuotaExceededError');
      }
      return put.apply(this,args);
    };
  });
  await click('#apply');await page.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('unchanged'));
  await page.reload();await ready();
  assert.ok(await checked('#check-m3'));assert.ok(!await checked('#check-m11'));assert.ok(!await checked('#ultimate'));
  // Complete a whole edition, including the final point of no return.
  const full=await page.evaluate(()=>GUIDE.map(r=>r.id));
  await click('#settings');await upload({...legacy,done:full,ultimate:true});await click('#apply');
  await page.waitForFunction(()=>document.querySelector('#backup-status').textContent.includes('restored'));
  await click('#prefs .close');assert.equal(await l('#percent').textContent(),'100%');
  await click('#show-plan');assert.match(await l('#plan-note').innerText(),/complete/);await page.keyboard.press('Escape');
  for(const [chapter,id] of [[1,'m35'],[2,'m61'],[3,'m94'],[4,'m125'],[5,'m133']]){
    await click('[data-chapter="'+chapter+'"]');await click('#check-'+id);await click('#check-'+id);
    assert.ok(await l('#warning').isVisible());assert.ok(await l('#review-first').isHidden());
    await click('#proceed');assert.ok(await checked('#check-'+id));
  }
  await click('#settings');await click('#ultimate');await click('#prefs .close');
  assert.equal(await l('#completed').innerText(),'253 of 253 completed');
  await click('#settings');await click('#ultimate');await click('#prefs .close');
  assert.equal(await l('#completed').innerText(),'255 of 255 completed');
  // A second tab can select another playthrough without redirecting the first tab's writes.
  const other=await context.newPage();
  other.setDefaultTimeout(4000);
  other.on('pageerror',e=>errors.push(e.message));
  await other.goto(site);await other.locator('#playthroughs').click();
  await other.locator('[data-run]:not([data-run="main"])').click();
  await other.locator('#check-m2').click();
  await other.locator('#only-current').click();
  await page.evaluate(()=>loadProgress());
  assert.equal(await l('#run-name').textContent(),'Playthrough 1');
  await click('[data-chapter="1"]');await click('#check-m3');await page.reload();await ready();
  assert.equal(await l('#run-name').textContent(),title);
  assert.ok(await checked('#check-m2'));assert.ok(!await checked('#check-m3'));
  await click('#playthroughs');await click('[data-run="main"]');await click('[data-chapter="1"]');
  assert.ok(!await checked('#check-m3'));assert.equal(await l('#completed').innerText(),'254 of 255 completed');
  await other.close();
  // Block IndexedDB only for a fresh page. The fallback must still support portable saves.
  await page.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:undefined}));
  await page.reload();await ready();assert.ok(await l('#alert').isVisible());
  assert.match(await l('#storage').innerText(),/Session only/);
  await click('#check-m1');await click('#only-current');assert.ok(await l('#toast').isVisible());
  await click('#settings');
  const [temporary]=await Promise.all([page.waitForEvent('download'),click('#export')]);
  assert.deepEqual(JSON.parse(await readFile(await temporary.path(),'utf8')).done,['m1']);
  await upload(legacy);await click('#apply');await click('#prefs .close');
  assert.ok(await checked('#check-m3'));assert.ok(!await checked('#check-m1'));
  await click('#playthroughs');await l('#new-name').fill('Temporary');await click('#new-run');
  assert.ok(!await checked('#check-m3'));await click('#playthroughs');await click('[data-run="main"]');
  assert.ok(await checked('#check-m3'));
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
  console.log('Offline Chrome checks passed. Upgrade fixture:',!!process.env.PREVIOUS_HTML);
} finally {
  await browser.close();
  await rm(dir,{recursive:true,force:true});
}
