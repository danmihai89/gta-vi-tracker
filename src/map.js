const locationTypes = {
  bank: 'Small bank', vault: 'Bank vault', heist: 'Story heist',
  payday: 'Payday loan', pawn: 'Pawn shop', jewelry: 'Jewelry store',
  atm: 'Towable ATM', store: 'Convenience store', liquor: 'Liquor store', food: 'Fast food',
  safe: 'Safe', door: 'Keypad', operation: 'Illegal operation', lab: 'Lab', other: 'Other shop'
};
const mapGroups = [
  ['banks','Banks & vaults',['bank','vault','heist']],
  ['smash','Smash & grabs',['pawn','jewelry']],
  ['loans','Payday loans',['payday']],
  ['atms','ATMs',['atm']],
  ['codes','Safes with codes',['safe'],p=>/^\d+$/.test(p.code)],
  ['safes','All safes',['safe']],
  ['doors','Keypad doors',['door']],
  ['shops','Stores & food',['store','liquor','food','other']],
  ['operations','Illegal operations',['operation']],
  ['labs','Kitty Litter labs',['lab']],
  ['all','All locations',Object.keys(locationTypes)]
];

function accessInfo(p) {
  const advice = {
    bank: 'After Credit Check in Chapter 3, use the Dye Pack Jammer. Collect the cash drawer and empty the safe. Check both objectives on the bank icon before leaving.',
    vault: 'Finish That’s Where the Money Is… in Chapter 4. Follow a security van to the branch. Enter while the courier has the vault open. The vault has no fixed keypad code. Collect the vault cash, drawer and separate safe, then lose the four-star search.',
    pawn: 'After Coffee Break in Chapter 2, check the back office for a safe and take stock from the display cases. Sell the jewelry to a fence.',
    jewelry: 'After Yasmani’s Jewelry Jobs in Chapter 3, bring both characters. Check the back room for alarm controls and footage. Empty the safe and take jewelry from several displays before selling it to a fence.',
    payday: 'Finish Credit Check in Chapter 3 to get the Dye Pack Jammer. Collect the teller’s cash or empty the drawers, then loot the rear safe. Take the marked bills to a fence.',
    atm: 'Wait for Yasmani’s ATM introduction in Chapter 3. Use a vehicle with a winch. Check behind his shop or fit a compatible vehicle at a mod shop. Attach the cable to the ATM and pull it free.',
    store: 'Use the hold-up prompt at the register, then collect the cash. Check the in-game icon for remaining objectives.',
    other: 'Additional shop marker. Check the in-game icon for available objectives. This site is outside the named pawn shop checklist.',
    safe: 'Check the room at the pin and the floors above or below. Some safes are available only during a specific job. The nearest landmark may be a different building.',
    door: 'Look for the keypad at the marked entrance. Enter all the digits in order, including any leading zeroes. A mission may be required to access the door.',
    operation: 'Check the key valuables on the operation’s map icon. Collect all of them before leaving, including any safe contents. Review completion under Progress → Gangs. These sites can respawn.',
    lab: 'After Here, Kitty Kitty, look for pink smoke and yellow tubes. Question the cooks and check papers for leads before destroying the equipment from outside. Cleared labs stay burned out. A successful job usually pays $2,000 or $2,500.'
  };
  let text = advice[p.type] || (p.type==='food'||p.type==='liquor' ? advice.store : '');
  if(p.type==='lab' && p.area.startsWith('Balsero')) text+=' For the Balsero keypad garage, try 1999. Several labs are in this district.';
  if(p.type==='lab' && p.area.startsWith('Salton')) text+=' Check the windows on the east side.';
  if(p.type==='lab' && p.area.startsWith('Tequesta')) text+=' At the eastern C-shaped motel, check upstairs.';
  const fragments=[];
  const paragraph = (s,cls='') => fragments.push('<p class="'+cls+'">'+esc(s)+'</p>');
  if (p.code) {
    const status={
      variable:'The combination varies by playthrough. Check nearby notes, staff dialogue and mission prompts for your current code.',
      none:'No keypad code is listed for this safe. Use the available interaction prompt.',
      unknown:'No verified combination is available. Follow the in-game clues at this location.'
    };
    paragraph(status[p.code] || (p.type==='door'?'Published door code · ':'Published safe code · ')+p.code,'access');
  }
  if(p.tip) paragraph(p.tip);
  if(p.item) paragraph(p.item);
  if(p.watch) paragraph(p.watch);
  if(p.group) paragraph('Operation · '+p.group);
  if(text) paragraph(text);
  if(p.nearCodes) paragraph('Possible nearby match · '+p.nearCodes.join(' / ')+'. Matched by distance. Verify the building and floor.','access');
  else if(['bank','vault','payday','pawn','jewelry'].includes(p.type)&&!p.tip) paragraph('No fixed safe code confirmed here. Check staff dialogue and local clues.');
  if(p.loot) paragraph('Reported take · $'+p.loot.split('–').join('k–$')+'k'+(p.type==='vault'&&p.title==='Lombank - Ocean Beach'?' across the two Ocean Beach branches.':''));
  if(p.near) paragraph('Nearby landmark · '+p.near);
  return fragments.join('');
}

// All coordinates are percentages of the embedded 2:3 map, measured from the top left.
function makeMap(host, select) {
  host.innerHTML='<div class="map-window" tabindex="0" role="region" aria-label="Leonida map. Use arrow keys to pan and plus or minus to zoom.">'+
    '<div class="map-sheet"></div><div class="map-caption" aria-live="polite"></div><div class="zoom">'+
    '<button class="circle" data-zoom="in" aria-label="Zoom in">+</button>'+
    '<button class="circle" data-zoom="out" aria-label="Zoom out">−</button>'+
    '<button class="circle" data-zoom="center" aria-label="Center on selected location">'+icon('target')+'</button>'+
    '<button class="circle" data-zoom="fit" aria-label="Show entire map">'+icon('map')+'</button></div></div>';
  const frame=host.firstElementChild, sheet=frame.querySelector('.map-sheet'), caption=frame.querySelector('.map-caption');
  let x=.5, y=.5, scale=1, active=null, width=0, height=0;
  let currentDot=null;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function paint(){
    const w=frame.clientWidth,h=frame.clientHeight;
    if(!w||!h)return;
    width=Math.min(w,h/1.5)*scale;
    height=width*1.5;
    x=clamp(x,0,1);y=clamp(y,0,1);
    sheet.style.width=width+'px';
    sheet.style.height=height+'px';
    sheet.style.transform='translate('+(w/2-x*width)+'px,'+(h/2-y*height)+'px)';
  }
  function focus(p,level=scale) {
    currentDot?.classList.remove('selected');
    active=p;
    currentDot=p ? sheet.querySelector('[data-pin="'+p.id+'"]') : null;
    currentDot?.classList.add('selected');
    x=p?.x!=null?p.x/100:.5;y=p?.y!=null?p.y/100:.5;scale=level;
    caption.innerHTML=p?'<strong>'+esc(p.title)+'</strong><small>'+esc(p.type?pinInfo(p):'Leonida')+'</small>':'No matching locations';
    paint();
  }
  function zoom(factor,dx=0,dy=0) {
    const old=scale;
    scale=clamp(scale*factor,1,24);
    x+=dx/width*(1-old/scale);y+=dy/height*(1-old/scale);
    paint();
  }
  function move(dx,dy){x-=dx/width;y-=dy/height;paint()}
  function control(key) {
    if(key==='in')zoom(1.5);
    if(key==='out')zoom(1/1.5);
    if(key==='center')focus(active,Math.max(scale,6));
    if(key==='fit'){x=y=.5;scale=1;paint()}
  }
  frame.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const deltas={ArrowUp:[0,65],ArrowDown:[0,-65],ArrowLeft:[65,0],ArrowRight:[-65,0]};
    if (Object.hasOwn(deltas,e.key)) move(...deltas[e.key]);
    else if(['+','=','-'].includes(e.key)) control(e.key==='-'?'out':'in');
    else return;
    e.preventDefault();
  });
  frame.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    const rect=frame.getBoundingClientRect();
    zoom(Math.exp(-clamp(e.deltaY,-150,150)*.0025),e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2);
  },{passive:false});
  const pointers=new Map();
  let dragged=false;
  frame.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('.zoom'))return;
    if(!pointers.size)dragged=false;
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    e.target.setPointerCapture(e.pointerId);
  };
  frame.onpointermove=e=>{
    const prev=pointers.get(e.pointerId);
    if(!prev)return;
    const dx=e.clientX-prev[0],dy=e.clientY-prev[1];
    if(!dragged&&Math.hypot(dx,dy)<4)return;
    dragged=true;
    if(pointers.size===2) {
      const other=[...pointers.values()].find(point=>point!==prev);
      const distance=(a,b)=>Math.max(1,Math.hypot(a-other[0],b-other[1]));
      const rect=frame.getBoundingClientRect();
      zoom(distance(e.clientX,e.clientY)/distance(...prev),(prev[0]+other[0]-rect.width)/2-rect.left,(prev[1]+other[1]-rect.height)/2-rect.top);
      move(dx/2,dy/2);
    } else move(dx,dy);
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
  };
  frame.onpointerup=frame.onpointercancel=e=>pointers.delete(e.pointerId);
  frame.onclick=e=>{
    const button=e.target.closest('button');
    if(!button)return;
    if(button.dataset.zoom)control(button.dataset.zoom);
    else if(select&&(!dragged||!e.detail))select(button.dataset.pin);
  };
  const observer=new ResizeObserver(paint);
  observer.observe(frame);
  function setPins(pins,selected,level){
    sheet.innerHTML=pins.map(p=>{
      const attrs=' class="map-dot'+(isFound(p.id)?' visited':'')+'" data-pin="'+p.id+'" style="left:'+p.x+'%;top:'+p.y+'%"';
      // Each map button has an equivalent keyboard-accessible entry in the list.
      return select?'<button'+attrs+' tabindex="-1" aria-label="'+esc(p.title)+'" title="'+esc(p.title)+'"></button>':'<span'+attrs+'></span>';
    }).join('');
    focus(selected,level);
  }
  return {setPins,focus};
}

let atlasMap, locationMap, selectedPin=null, shownPins=[];
function missionMap([title,x,y]){
  locationMap??=makeMap($('mission-board'));
  const pin={id:'objective',title,x,y};
  locationMap.setPins([pin],pin,title.startsWith('Area')?4:8);
}
const layerLabels={all:'All collectibles',card:'Cards',flamingo:'Flamingos',underwater:'Underwater discoveries',
  meteorite:'Meteorites',doubloon:'Doubloons',streetart:'Street art',bottle:'Messages in bottles',pickup:'Guide pickups'};
const codeLabels={published:'Published',variable:'Variable',unknown:'Unknown',none:'No keypad'};
const mapLabels={heists:'Heist map',directory:'Safes & keypads',collectibles:'Collectibles'};
const mapHelp={
  heists:'Select a location to focus its pin. Map visits are separate from chapter progress. Open Spoiler for access, codes and loot.',
  directory:'Check a circle to mark a visit. Solving a site and recording your own code are separate actions. Nearby codes are only possible matches.',
  collectibles:'Check what you found. Guide pickups share their mission check. Approximate pins need in-game confirmation. Unmapped items are outside this map or lack coordinates.'
};
let mapMode='heists',mappedRows=[],filteredPins=[];
const isFound=id=>done.has(id)||!!records.found[id];
function pickupPins(){
  return Object.entries(PICKUPS).map(([id,area])=>{
    const {title,point:[,x,y],ultimate}=byId.get(id);
    return {id,title,type:'collectible',layer:['mvicki','mvictor','mbryson'].includes(id)?'card':'pickup',
      ultimate,area,x,y,approx:true,shared:true};
  });
}
function pinInfo(p){
  if(p.layer)return (p.x==null?'Unmapped · ':p.approx?'Approximate · ':'')+p.area+(p.shared?' · Guide pickup':'');
  return locationTypes[p.type]+' · '+p.area;
}
function pinDetails(p){
  if(p.shared)return sourceLink(p.id,'Guide pickup')+walkthrough(byId.get(p.id));
  if(p.layer)return '<p>'+esc(p.set||layerLabels[p.layer])+' · '+esc(pinInfo(p))+'</p>'+
    (p.x===null?'<p>Outside the embedded map.</p>':'');
  let html=accessInfo(p);
  if(isSite(p)&&p.code!=='none'){
    html+=`<form class="code-form" data-site="${p.id}" autocomplete="off">
      <label>My in-game code<input name="code" inputmode="numeric" pattern="[0-9]{1,16}" maxlength="16" required value="${esc(records.codes[p.id]||'')}"></label>
      <button class="plain code-save">Save code</button>${records.codes[p.id]?'<button type="button" class="text-btn" data-remove-code="'+p.id+'">Remove</button>':''}</form>`;
  }
  for(const id of LINKS[p.id]||[])if(included(byId.get(id)))html+=sourceLink(id);
  return html;
}
function siteCodeLabel(p){
  return codeLabels[codeType(p)]+(records.codes[p.id]?' · Recorded':'');
}
function pinRow(p){
  const open=opened.has(p.id),found=isFound(p.id);
  const state=isSite(p)?`<div class="site-state"><span>${siteCodeLabel(p)}</span>
    <button class="text-btn" data-solved="${p.id}" aria-pressed="${!!records.solved[p.id]}">${records.solved[p.id]?'Solved ✓':'Mark solved'}</button></div>`:'';
  return `<article id="pin-${p.id}" class="maprow${p.id===selectedPin?' selected':''}${found?' done':''}">
    <div class="pinrow"><label class="box"><input type="checkbox" data-id="${p.id}" aria-label="${p.layer?'Found':'Visited'} ${esc(p.title)}" ${found?'checked':''}>${icon('check')}</label>
    <button class="pinselect" data-select="${p.id}" aria-pressed="${p.id===selectedPin}"><span>${esc(p.title)}</span><small>${esc(pinInfo(p))}</small></button>
    ${spoilerButton(p,'pin-details-')}${entryButton(p)}</div>${state}
    <div class="walk" id="pin-details-${p.id}" ${open?'':'hidden'}>${open?pinDetails(p):''}</div></article>`;
}
function revealPinRow(id){
  const row=$('pin-'+id),list=$('pinlist');
  if(!row)return;
  const a=list.getBoundingClientRect(),b=row.getBoundingClientRect();
  if(b.top<a.top||b.bottom>a.bottom)list.scrollTop+=b.top-a.top;
}
function closePinDetails(){
  for(const id of opened){
    const details=$('pin-details-'+id);
    if(details){details.hidden=true;details.replaceChildren();$('pin-'+id).querySelector('.spoiler').setAttribute('aria-expanded','false')}
  }
  opened.clear();
}
function nearby(p){
  if(p?.x==null)return [];
  return shownPins.filter(q=>q.x!=null&&Math.hypot((q.x-p.x)*12,(q.y-p.y)*18)<24);
}
let pinCluster=[];
function pinActions(p,cluster=nearby(p)){
  pinCluster=cluster;
  $('near-pins').hidden=cluster.length<2;
  $('near-pins').textContent='Next nearby ('+cluster.length+')';
  $('back-pin').disabled=!p;
}
function choosePin(id,fromList=false,cluster){
  closePinDetails();
  const old=$('pin-'+selectedPin),row=$('pin-'+id);
  if(old){old.classList.remove('selected');old.querySelector('.pinselect').setAttribute('aria-pressed','false')}
  selectedPin=id;
  row.classList.add('selected');row.querySelector('.pinselect').setAttribute('aria-pressed','true');
  const p=shownPins.find(p=>p.id===id);
  atlasMap.focus(p,8);pinActions(p,cluster);revealPinRow(id);
  updateViewURL(true);
  if(fromList){
    $('board').firstElementChild.focus({preventScroll:true});
    $('board').scrollIntoView({block:'nearest'});
  }
}
function togglePin(id){
  const show=opened.has(id);
  if(show){choosePin(id);opened.add(id)}
  const details=$('pin-details-'+id);
  details.hidden=!show;details.innerHTML=show?pinDetails(shownPins.find(p=>p.id===id)):'';
  $('pin-'+id).querySelector('.spoiler').setAttribute('aria-expanded',String(show));
}
function updateMapCount(){
  const n=filteredPins.filter(p=>isFound(p.id)).length,total=filteredPins.length;
  $('pin-count').textContent=n+' of '+total+(mapMode==='collectibles'?' found':' visited')+' · '+(total-n)+' remaining';
}
function refreshPin(id){
  const row=$('pin-'+id),dot=$('board').querySelector('[data-pin="'+id+'"]');
  const found=isFound(id);
  const excluded=mapMode==='directory'&&!matchesSite(byId.get(id),$('site-status').value,$('availability').value,records,done);
  if(excluded||($('hide-pins').checked&&found)){
    const neighbor=row.nextElementSibling||row.previousElementSibling;
    const focus=row.contains(document.activeElement);
    if(excluded)filteredPins=filteredPins.filter(p=>p.id!==id);
    shownPins=shownPins.filter(p=>p.id!==id);
    opened.delete(id);row.remove();dot?.remove();
    if(!neighbor){
      showAtlas();updateViewURL(true);
      if(focus)$('pinlist').querySelector('button').focus();
      return;
    }
    if(selectedPin===id)choosePin(neighbor.querySelector('[data-select]').dataset.select);
    else pinActions(shownPins.find(p=>p.id===selectedPin));
    if(focus)neighbor.querySelector('input[data-id]').focus();
  }else{
    row.classList.toggle('done',found);
    dot?.classList.toggle('visited',found);
  }
  updateMapCount();
}
function leaveAtlas(){
  closePinDetails();
  $('pinlist').replaceChildren();
  atlasMap.setPins([],null,1);
  shownPins=[];filteredPins=[];pinCluster=[];
}
function refreshAtlas(keepDraft){
  const input=keepDraft&&$('pinlist').querySelector('.code-form input');
  const id=input&&input.value!==input.defaultValue&&input.form.dataset.site;
  let adjusted=false;
  if(id){
    opened.add(id);
    // Only the status and visit filters can change under an open code editor.
    if(mapMode==='directory'&&!matchesSite(byId.get(id),$('site-status').value,'',records,done)){
      $('site-status').value='';adjusted=true;
    }
    if($('hide-pins').checked&&isFound(id)){
      $('hide-pins').checked=false;adjusted=true;
    }
  }
  showAtlas();
  if(!id)return;
  const form=$('pin-'+id)?.querySelector('.code-form');
  if(!form){opened.delete(id);return}
  form.elements.code.value=input.value;
  const note=document.createElement('p');
  note.setAttribute('role','status');
  note.textContent='Unsaved draft. Progress changed '+(remote?'on the server. ':'in another tab. ')+
    (adjusted?'A filter was cleared to keep this draft visible. ':'')+'Check your code before saving again.';
  form.append(note);
  revealPinRow(id);
}
function showAtlas(reset=false){
  atlasMap??=makeMap($('board'),choosePin);
  const group=$('group').value,terms=normalize($('map-search').value).split(/\s+/),region=$('region').value;
  const [,,types,extra]=mapGroups.find(([key])=>key===group)||[];
  filteredPins=mappedRows.filter(p=>{
    if(!included(p))return false;
    if(region&&p.area!==region&&!p.area.endsWith(', '+region))return false;
    if(mapMode==='collectibles'){
      if(group!=='all'&&p.layer!==group)return false;
    }else if(mapMode==='directory'){
      if((group==='doors'&&p.type!=='door')||(group==='safes'&&p.type!=='safe')||
        !matchesSite(p,$('site-status').value,$('availability').value,records,done))return false;
    }else if(!types.includes(p.type)||(extra&&!extra(p)))return false;
    const name=normalize([p.title,p.area,locationTypes[p.type],layerLabels[p.layer]].join(' '));
    return terms.every(t=>name.includes(t));
  });
  shownPins=filteredPins.filter(p=>!$('hide-pins').checked||!isFound(p.id));
  if(reset||!shownPins.some(p=>p.id===selectedPin))selectedPin=shownPins[0]?.id||null;
  const list=$('pinlist'),pin=shownPins.find(p=>p.id===selectedPin);
  list.innerHTML=shownPins.map(pinRow).join('')||'<div class="empty"><h3>No matching locations</h3><button class="plain" data-reset-map="1">Clear filters</button></div>';
  if(reset)list.scrollTop=0;
  updateMapCount();pinActions(pin);
  atlasMap.setPins(shownPins.filter(p=>p.x!=null),pin,!pin?1:shownPins.length===1?8:3.2);
}
function setupMap(mode){
  mapMode=mode;selectedPin=null;opened.clear();
  const collect=mode==='collectibles',directory=mode==='directory';
  mappedRows=collect?[...pickupPins(),...ITEMS]:directory?PLACES.filter(isSite):PLACES;
  $('map-title').textContent=mapLabels[mode];$('map-note').textContent=mapHelp[mode];
  for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  $('group').innerHTML=options(collect?Object.entries(layerLabels):directory?[['all','All sites'],['safes','Safes'],['doors','Keypads']]:mapGroups);
  $('region').innerHTML=options([['','All areas'],...[...new Set(mappedRows.map(p=>collect?p.area.split(', ').at(-1):p.area))].sort().map(a=>[a,a])]);
  $('map-filters').hidden=mode==='heists';
  $('site-status').hidden=$('availability').hidden=!directory;
  $('site-status').value=$('availability').value=$('map-search').value='';
  $('hide-label').textContent=collect?'Hide found':'Hide visited';
  $('hide-pins').checked=false;
}
function bindAtlas(){
  $('availability').innerHTML=options([['','Any code type'],...Object.entries(codeLabels)]);
  $('site-status').innerHTML=options([['','All statuses'],['visited','Visited'],['unvisited','Unvisited'],['solved','Solved'],['unsolved','Unsolved'],['recorded','Code recorded'],['missing','No code recorded']]);
  setupMap('heists');
  $('modes').onclick=e=>{
    const b=e.target.closest('[data-mode]');
    if(b){setupMap(b.dataset.mode);showAtlas(true);updateViewURL()}
  };
  $('map-search').oninput=()=>{
    if(mapMode==='heists'&&$('map-search').value.trim())$('group').value='all';
    opened.clear();showAtlas(true);updateViewURL(true);
  };
  for(const id of ['group','region','hide-pins','site-status','availability'])$(id).onchange=()=>{
    opened.clear();showAtlas(true);updateViewURL();
  };
  $('back-pin').onclick=()=>{
    closePinDetails();revealPinRow(selectedPin);$('pin-'+selectedPin)?.querySelector('.pinselect').focus();
  };
  $('near-pins').onclick=()=>{
    const index=pinCluster.findIndex(p=>p.id===selectedPin);
    if(index>=0)choosePin(pinCluster[(index+1)%pinCluster.length].id,false,pinCluster);
  };
  async function editSite(id,group,value){
    const row=$('pin-'+id),form=row.querySelector('.code-form');
    const saving=saveRecord(group,id,value);
    if(saving===false)return;
    if(group==='codes'&&saving){
      form.inert=true;
      try{
        if(await saving===false||!row.isConnected)return;
      }finally{form.inert=false}
    }
    refreshPin(id);
    if(row.isConnected&&group==='solved'){
      const button=row.querySelector('[data-solved]');
      button.setAttribute('aria-pressed',String(!!value));
      button.textContent=value?'Solved ✓':'Mark solved';
    }else if(row.isConnected){
      const site=byId.get(id);
      row.querySelector('.site-state span').textContent=siteCodeLabel(site);
      if(form.isConnected){
        $('pin-details-'+id).innerHTML=pinDetails(site);
        revealPinRow(id);
        row.querySelector('.spoiler').focus({preventScroll:true});
      }
    }
    toast(group==='codes'?(value?'Discovery saved.':'Discovery removed.'):'Site status updated.');
  }
  $('pinlist').onsubmit=e=>{
    e.preventDefault();const form=e.target;
    editSite(form.dataset.site,'codes',form.elements.code.value);
  };
  $('pinlist').onclick=e=>{
    const b=e.target.closest('button')?.dataset;
    if(!b)return;
    if(b.select)choosePin(b.select,true);
    if(b.solved)editSite(b.solved,'solved',records.solved[b.solved]?null:true);
    if(b.removeCode)editSite(b.removeCode,'codes',null);
    if(b.resetMap){setupMap(mapMode);showAtlas(true);updateViewURL()}
  };
}
