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
    paragraph(status[p.code] || (p.type==='door'?'Door code · ':'Safe code · ')+p.code,'access');
  }
  if(p.tip) paragraph(p.tip);
  if(p.item) paragraph(p.item);
  if(p.watch) paragraph(p.watch);
  if(p.group) paragraph('Operation · '+p.group);
  if(text) paragraph(text);
  if(p.nearCodes) paragraph('Nearby safe · '+p.nearCodes.join(' / ')+'. Matched by distance. Verify the building and floor.','access');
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
    x=p?p.x/100:.5;y=p?p.y/100:.5;scale=level;
    caption.innerHTML=p?'<strong>'+esc(p.title)+'</strong><small>'+esc(p.type?locationTypes[p.type]+' · '+p.area:'Leonida')+'</small>':'No matching locations';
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
      const attrs=' class="map-dot'+(done.has(p.id)?' visited':'')+'" data-pin="'+p.id+'" style="left:'+p.x+'%;top:'+p.y+'%"';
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
function pinRow(p) {
  const open=opened.has(p.id);
  return '<article id="pin-'+p.id+'" class="maprow'+(p.id===selectedPin?' selected':'')+(done.has(p.id)?' done':'')+'">'+
    '<div class="pinrow">'+checkbox(p)+'<button class="pinselect" data-select="'+p.id+'" aria-pressed="'+(p.id===selectedPin)+'">'+
    '<span>'+esc(p.title)+'</span><small>'+esc(locationTypes[p.type]+' · '+p.area)+'</small></button>'+spoilerButton(p)+'</div>'+
    '<div class="walk" id="details-'+p.id+'" '+(open?'':'hidden')+'>'+(open?accessInfo(p):'')+'</div></article>';
}
function revealPinRow(id) {
  const list=$('pinlist'), row=$('pin-'+id);
  const a=list.getBoundingClientRect(), b=row.getBoundingClientRect();
  if(b.top<a.top||b.bottom>a.bottom)list.scrollTop+=b.top-a.top;
}
function choosePin(id) {
  if(selectedPin) {
    const old=$('pin-'+selectedPin);
    old.classList.remove('selected');old.querySelector('.pinselect').setAttribute('aria-pressed','false');
  }
  selectedPin=id;
  const row=$('pin-'+id);
  row.classList.add('selected');row.querySelector('.pinselect').setAttribute('aria-pressed','true');
  atlasMap.focus(byId.get(id),8);
  revealPinRow(id);
}
function togglePin(id){
  const show=opened.has(id);
  const details=$('details-'+id);
  details.hidden=!show;details.innerHTML=show?accessInfo(byId.get(id)):'';
  $('pin-'+id).querySelector('.spoiler').setAttribute('aria-expanded',String(show));
  if(show)choosePin(id);
}
function updateMapCount(){
  const stats=tally(shownPins,done);
  $('pin-count').textContent=stats.count+' of '+stats.total+' checked';
}
function refreshPin(id){
  if($('hide-pins').checked){showAtlas();return}
  $('pin-'+id).classList.toggle('done',done.has(id));
  $('board').querySelector('[data-pin="'+id+'"]').classList.toggle('visited',done.has(id));
  updateMapCount();
}
function showAtlas(reset=false){
  atlasMap??=makeMap($('board'),choosePin);
  const [, ,types,extra]=mapGroups.find(([key])=>key===$('group').value);
  const terms=normalize($('map-search').value).split(/\s+/);
  shownPins=PLACES.filter(p=>{
    if(!included(p)||!types.includes(p.type)||(extra&&!extra(p))||($('hide-pins').checked&&done.has(p.id)))return false;
    const name=normalize([p.title,p.area,p.near,locationTypes[p.type]].join(' '));
    return terms.every(t=>name.includes(t));
  });
  if(reset||!shownPins.some(p=>p.id===selectedPin))selectedPin=shownPins[0]?.id||null;
  const list=$('pinlist');
  list.innerHTML=shownPins.map(pinRow).join('')||'<div class="empty"><h3>No matching locations</h3><button class="plain" data-reset-map="1">Clear filters</button></div>';
  if(reset)list.scrollTop=0;
  updateMapCount();
  atlasMap.setPins(shownPins,byId.get(selectedPin),shownPins.length===0?1:shownPins.length===1?8:3.2);
}
function bindAtlas(){
  $('group').innerHTML=mapGroups.map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('');
  $('map-search').oninput=()=>{
    if($('map-search').value.trim())$('group').value='all';
    opened.clear();showAtlas(true);
  };
  $('group').onchange=$('hide-pins').onchange=()=>{opened.clear();showAtlas(true)};
  $('pinlist').onclick=e=>{
    const button=e.target.closest('button');
    if(button?.dataset.select)choosePin(button.dataset.select);
    if(button?.dataset.resetMap){
      $('map-search').value='';$('group').value='banks';$('hide-pins').checked=false;
      opened.clear();showAtlas(true);
    }
  };
}
