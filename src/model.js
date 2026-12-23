function tally(rows, done) {
  const count = rows.reduce((n, r) => n + Number(done.has(r.id)), 0);
  const total = rows.length;
  const percent = total && count === total ? 100 : Math.min(99, Math.round(100 * count / (total || 1)));
  return {count, total, percent};
}

function validateBackup(data, allowed, missIds = new Set()) {
  if (!data || data.format !== 'vi-tracker' || data.version !== 1 ||
      !Array.isArray(data.done) || data.done.length > allowed.size ||
      new Set(data.done).size !== data.done.length ||
      data.done.some(id => !allowed.has(id)) || typeof data.ultimate !== 'boolean') {
    throw new Error('Choose a valid backup from this version of GTA VI Tracker.');
  }
  const review = data.review === undefined ? {} : data.review;
  if (!review || typeof review !== 'object' || Array.isArray(review) ||
      Object.entries(review).some(([id,value]) => !missIds.has(id) || data.done.includes(id) ||
        !['open','missed'].includes(value))) {
    throw new Error('Invalid missable decisions. Your progress has not changed.');
  }
  return {done: data.done, ultimate: data.ultimate, review,
    ...(data.records===undefined?{}:{records:validateRecords(data.records)})};
}

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').trim();
}

function checkpoints(rows, done) {
  const warnings = new Map();
  for (const r of rows) {
    if (!r.before || done.has(r.id)) continue;
    if (!warnings.has(r.before)) warnings.set(r.before, []);
    warnings.get(r.before).push(r);
  }
  return warnings;
}

// The original playthrough always uses the keys written by the first release.
function runKey(run, key) {
  return run === 'main' ? key : '@run/' + run + '/' + key;
}

function decodeRun(data, run, allowed, missIds) {
  const has = key => data.get(runKey(run, key)) === true;
  const done = new Set(), review = new Map();
  for (const id of allowed) if (has(id)) done.add(id);
  for (const id of missIds) {
    const value = data.get(runKey(run, '@review/' + id));
    if (!done.has(id) && (value === 'open' || value === 'missed')) review.set(id,value);
  }
  return {done, review, ultimate:has('edition')};
}

// Only replace keys owned by this version of this playthrough. null means delete.
function restoreEdits(run, copy, allowed, missIds) {
  const done = new Set(copy.done);
  const edits = [[runKey(run,'edition'),copy.ultimate || null]];
  for (const id of allowed) edits.push([runKey(run,id),done.has(id) || null]);
  for (const id of missIds) edits.push([runKey(run,'@review/'+id),copy.review?.[id] || null]);
  return edits;
}

// Guide order proposes checks for review. Parallel jobs may be unfinished.
function completionPlan(rows, done, id) {
  const index = rows.findIndex(r=>r.id===id);
  if(index<1 || rows[index].type!=='story' || done.has(id))return null;
  const story = rows.slice(0,index).filter(r=>r.type==='story' && !r.missable && !done.has(r.id));
  if(!story.length)return null;
  // During-mission pickups are listed just after their parent in the guide.
  const missables = rows.filter((r,i)=>r.missable && (i<index || r.before===id));
  return {story,missables};
}

// Order suggests what to try next. It cannot prove a parallel mission expired.
function planRoute(rows, done, review) {
  const index = new Map(rows.map((r,i)=>[r.id,i]));
  const story = rows.filter(r=>r.type==='story');
  const checked = story.filter(r=>done.has(r.id));
  const latest = checked.at(-1);
  const current = latest?.chapter ?? 0;
  const last = latest ? index.get(latest.id) : -1;
  const next = story.find(r=>!r.missable && index.get(r.id)>last) || null;
  const cutoffs = new Map(story.filter(r=>r.cutoff && done.has(r.id)).map(r=>[r.chapter,index.get(r.id)]));
  const get = id=>rows[index.get(id)];
  const passed = r => r && (done.has(r.id) || (r.type==='story' &&
    (r.chapter<current || index.get(r.id)<cutoffs.get(r.chapter))));
  const reached = id => done.has(id) || (get(id)?.type==='story' && !get(id).missable && index.get(id)<=last);
  // A cutoff can close earlier windows even if their story boxes were skipped.
  const beforeCutoff = (deadline,cutoff) => cutoff?.cutoff && deadline?.type==='story' &&
    deadline.chapter===cutoff.chapter && index.get(deadline.id)<index.get(cutoff.id);
  const states = new Map();
  const missables = rows.filter(r=>r.missable);
  // Compute optional jobs first so their pickups inherit the same window.
  const jobs = missables.filter(r=>r.window!=='during');
  const pickups = missables.filter(r=>r.window==='during');
  for (const r of [...jobs,...pickups]) {
    const deadline = get(r.before);
    const manual = review.get(r.id);
    const confirmed = manual==='missed';
    const direct = !!deadline && done.has(deadline.id);
    const during = r.window==='during';
    const parent = during && states.get(r.before);
    const choice = r.window==='choice';
    const prerequisitesMet = (r.after||[]).every(reached);
    const ready = r.chapter<=current && prerequisitesMet;
    const imminent = next && (next.id===r.before || beforeCutoff(deadline,next));
    let status;
    if (done.has(r.id)) status='completed';
    else if (confirmed) status='missed';
    else if (manual==='open') status='available';
    else if (parent && !direct) status=parent.status;
    else if (!choice && passed(deadline)) status='missed';
    else if (imminent || (ready && r.window==='timed')) status='risk';
    else if (during) {
      const parentReady = deadline?.type==='side' && deadline.chapter<=current &&
        (deadline.after||[]).every(reached);
      status=parentReady?'available':'upcoming';
    } else status=ready?'available':'upcoming';
    // Keep an imminent warning even if the player must finish another job first.
    const blocked=manual!=='open'&&(!prerequisitesMet||!!parent?.blocked);
    states.set(r.id,{status,confirmed,manual,direct,deadline,blocked,estimated:!!r.estimated,
      parentMissed:parent?.status==='missed'});
  }
  const pending = missables.filter(r=>!done.has(r.id) && !done.has(r.before) &&
    states.get(r.id).status!=='missed');
  const alerts = checkpoints(pending,done);
  for (const cutoff of story.filter(r=>r.cutoff&&!done.has(r.id))) {
    const earlier=pending.filter(r=>beforeCutoff(get(r.before),cutoff));
    if(earlier.length)alerts.set(cutoff.id,[...(alerts.get(cutoff.id)||[]),...earlier]);
  }
  const candidates = missables.filter(r=>{
    const state=states.get(r.id);
    return !state.blocked&&['risk','available'].includes(state.status);
  });
  const priority = r => r.before===next?.id && next ? 0 :
    states.get(r.id).status==='risk' ? 1 : r.window==='event'||r.window==='during' ? 3 : 2;
  candidates.sort((a,b)=>priority(a)-priority(b) ||
    (index.get(a.before)??Infinity)-(index.get(b.before)??Infinity));
  const suggestions=candidates.slice(0,Math.max(4,candidates.filter(r=>priority(r)===0).length));
  if(next) suggestions.push(next);
  return {next,current,states,alerts,suggestions};
}

function reportFor(rows, done, states) {
  const completed=[], remaining=[], missed=[];
  let confirmed=0;
  for (const r of rows) {
    if (done.has(r.id)) completed.push(r);
    else if (states.get(r.id)?.status==='missed') {
      missed.push(r);
      if (states.get(r.id).confirmed) confirmed++;
    } else remaining.push(r);
  }
  return {total:rows.length,completed,remaining,missed,confirmed};
}
