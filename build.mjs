import { readFileSync, writeFileSync } from 'node:fs';
const read = (file, enc='utf8') => readFileSync(new URL('./src/'+file,import.meta.url), enc);
const image = name => 'data:image/webp;base64,' + read('assets/'+name+'.webp','base64');
const data = file => JSON.stringify(JSON.parse(read(file))).replaceAll('<','\\u003c');
const parts = {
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
writeFileSync(new URL('./index.html',import.meta.url),html);
