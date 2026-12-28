import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = (file, enc='utf8') => readFileSync(new URL('./src/'+file,import.meta.url), enc).replace(/\r\n?/g,'\n');
const image = name => 'data:image/webp;base64,' + read('assets/'+name+'.webp','base64');
const data = file => JSON.stringify(JSON.parse(read(file))).replaceAll('<','\\u003c');
const parts = {
  DOMAIN: read('domain.js'), PLAYERS: read('players.js'), SYNC: read('sync.js'),
  CATALOG: data('catalog.json'), TRACKING: read('tracking.js'), TOOLS: read('tools.js'), LOGBOOK: read('logbook.js'),
  CSS: read('style.css'), MODEL: read('model.js'), APP: read('app.js'), MAP: read('map.js'),
  RECORDS: read('records.js'), SAVES: read('saves.js'), PLANNER: read('planner.js'),
  GUIDE: data('guide.json'), PLACES: data('places.json'),
  BANNER:image('sunset'), COVERS:image('chapters'), LOGO:image('vi'), MAPART:image('leonida'),
  FONT:'data:font/woff2;base64,'+read('assets/roboto.woff2','base64'), LICENSE:read('assets/OFL.txt')
};
const resolve = (_,key) => {
  if (!(key in parts)) throw new Error('Missing asset '+key);
  return parts[key];
};
let html=read('layout.html');
for(let i=0;i<2;i++) html=html.replace(/@@(\w+)@@/g,resolve);
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if(scripts.length!==1||!html.includes('sha256-SCRIPT_HASH'))throw Error('Expected one script and its CSP placeholder');
const hash=createHash('sha256').update(scripts[0][1]).digest('base64');
html=html.replace('sha256-SCRIPT_HASH','sha256-'+hash);
writeFileSync(new URL('./index.html',import.meta.url),html);
