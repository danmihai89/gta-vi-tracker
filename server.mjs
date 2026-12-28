// Optional, single-process LAN server. Only the tracker and its API are served.
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';

const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
const html = read('index.html').replace("connect-src 'none'", "connect-src 'self'")
  .replace('<html lang="en">','<html lang="en" data-home-server>');
if(!html.includes("connect-src 'self'") || !html.includes('data-home-server>'))
  throw Error('Rebuild index.html with node build.mjs before starting the server.');

// Run the same trusted model sources as the standalone build. Request data is
// passed only as function arguments, never included in the script.
const catalog = JSON.parse(read('src/catalog.json'));
const rules = runInNewContext(['domain','model','records','server-edits'].map(name=>read('src/'+name+'.js')).join('\n')+
  '\n;({normalize,validPlayerName,serverEdits})', {
  GUIDE:JSON.parse(read('src/guide.json')), PLACES:JSON.parse(read('src/places.json')),
  ITEMS:catalog.items, GOALS:catalog.goals, AWARDS:catalog.awards
});

const maxBytes = 80_000_000;
class RequestError extends Error {
  constructor(status,message){super(message);this.status=status}
}
async function readBody(req){
  if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new RequestError(415,'Expected JSON.');
  if(Number(req.headers['content-length'])>maxBytes)throw new RequestError(413,'Save too large.');
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    if((size+=chunk.length)>maxBytes)throw new RequestError(413,'Save too large.');
    chunks.push(chunk);
  }
  try{
    const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(body && typeof body==='object' && !Array.isArray(body))return body;
  }catch{}
  throw new RequestError(400,'Invalid request.');
}

export function trackerServer(file,publicOrigin){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const db=new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT UNIQUE NOT NULL,
    version TEXT NOT NULL, data TEXT NOT NULL DEFAULT '[]'
  )`);
  const add=db.prepare('INSERT INTO players (id,name,label,version) VALUES (?,?,?,?) ON CONFLICT DO NOTHING');
  add.run('main','Player 1',rules.normalize('Player 1'),randomUUID());
  const list=db.prepare('SELECT id,name,version FROM players ORDER BY rowid');
  const get=db.prepare('SELECT version,data FROM players WHERE id=?');
  const rename=db.prepare('UPDATE OR IGNORE players SET name=?,label=? WHERE id=? AND name=?');
  const update=db.prepare('UPDATE players SET data=?,version=? WHERE id=? AND version=?');
  const listeners=new Set();
  const directory=()=>'data: '+JSON.stringify(list.all())+'\n\n';
  const notify=()=>{
    const event=directory();
    for(const res of listeners)res.write(event);
  };
  const timer=setInterval(()=>{for(const res of listeners)res.write(': heartbeat\n\n')},15000);
  timer.unref();
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('X-Frame-Options','DENY');
    const json=(status,body)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(body));
    };
    try{
      const {url,method,headers}=req;
      // Refuse arbitrary DNS names, cross-origin writes and embedded clients.
      const host=headers.host||'';
      const literal=host.replace(/:\d+$/,'').replace(/^\[|\]$/g,'');
      const origin=publicOrigin||'http://'+host;
      if((!publicOrigin && literal!=='localhost' && !isIP(literal)) ||
        (publicOrigin && host!==new URL(publicOrigin).host) ||
        (headers.origin && headers.origin!==origin) ||
        (method!=='GET' && headers.origin!==origin) ||
        headers['sec-fetch-site']==='cross-site' && url.startsWith('/api/'))
        throw new RequestError(403,'Use the tracker on its own server address.');
      if(method==='GET' && (url==='/'||url==='/index.html')){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"frame-ancestors 'none'"});
        return res.end(html);
      }
      if(method==='GET' && url==='/api/events'){
        res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'});
        res.write('retry: 2000\n'+directory());
        listeners.add(res);
        res.on('close',()=>listeners.delete(res));
        return;
      }
      if(url==='/api/players' && method==='GET')return json(200,list.all());
      if(url==='/api/players' && method==='POST'){
        const {id,previous,name}=await readBody(req);
        if(!rules.validPlayerName(name))throw new RequestError(400,'Invalid player name.');
        if(id!==undefined && (typeof id!=='string'||!rules.validPlayerName(previous)))
          throw new RequestError(400,'Invalid rename.');
        const player=id??randomUUID();
        const result=id===undefined?add.run(player,name,rules.normalize(name),randomUUID()):
          rename.run(name,rules.normalize(name),player,previous);
        if(!result.changes)throw new RequestError(409,'Name taken or player changed. Check the list and retry.');
        json(200,{id:player,players:list.all()});
        return notify();
      }
      const id=url.match(/^\/api\/players\/(main|[a-f0-9-]{36})$/)?.[1];
      if(!id || !['GET','PATCH'].includes(method))throw new RequestError(404,'Not found.');
      const body=method==='PATCH' && await readBody(req);
      const row=get.get(id);
      if(!row)throw new RequestError(404,'Player not found.');
      if(!body)return json(200,{version:row.version,entries:JSON.parse(row.data)});
      if(row.version!==body.version)throw new RequestError(409,'Progress changed.');
      const data=new Map(JSON.parse(row.data));
      try{rules.serverEdits(data,body.run,body.edits)}
      catch{throw new RequestError(400,'Invalid progress update.')}
      const serialized=JSON.stringify([...data]);
      if(Buffer.byteLength(serialized)>maxBytes)throw new RequestError(413,'Player save too large.');
      const version=randomUUID();
      if(!update.run(serialized,version,id,row.version).changes)throw new RequestError(409,'Progress changed.');
      json(200,{version});
      notify();
    }catch(error){
      if(!(error instanceof RequestError))console.error(error);
      if(!res.headersSent)json(error.status||500,{error:error.status?error.message:'Storage error.'});
      else res.destroy();
    }
  });
  server.on('close',()=>{clearInterval(timer);db.close()});
  return server;
}

if(import.meta.main){
  process.umask(0o077);
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8080);
  const file=resolve(process.env.SAVE_FILE||'data/tracker.sqlite');
  const origin=process.env.PUBLIC_ORIGIN && new URL(process.env.PUBLIC_ORIGIN).origin;
  trackerServer(file,origin).listen(port,host,()=>console.log('Tracker listening on',host,port,'using',file));
}
