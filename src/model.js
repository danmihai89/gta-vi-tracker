function tally(rows, done) {
  const count = rows.reduce((n, r) => n + Number(done.has(r.id)), 0);
  const total = rows.length;
  const percent = total && count === total ? 100 : Math.min(99, Math.round(100 * count / (total || 1)));
  return {count, total, percent};
}

function validateBackup(data, allowed) {
  if (!data || data.format !== 'vi-tracker' || data.version !== 1 ||
      !Array.isArray(data.done) || data.done.length > allowed.size ||
      new Set(data.done).size !== data.done.length ||
      data.done.some(id => !allowed.has(id)) || typeof data.ultimate !== 'boolean') {
    throw new Error('Choose a valid backup from this version of GTA VI Tracker.');
  }
  return {done: data.done, ultimate: data.ultimate};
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
