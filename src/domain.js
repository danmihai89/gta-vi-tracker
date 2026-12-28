for(const item of ITEMS)item.type='collectible';
const byId = new Map([...GUIDE,...PLACES].map(r=>[r.id,r]));
const allowed = new Set(byId.keys());
for(const p of ITEMS)byId.set(p.id,p);
const missIds = new Set(GUIDE.filter(r=>r.missable).map(r=>r.id));
const validPlayerName = name => isText(name,40) && name===name.trim() && !!normalize(name);
