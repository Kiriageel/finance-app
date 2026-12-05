// Mock minimale: registra le chiamate e simula un DB in memoria
export const db = { transazioni: new Map(), conti: new Map(), obiettivi: new Map(), impostazioni: null };
export const log = [];
export const ctl = { rpcMode: 'ok', failNext: null, impMancante: false };
function res(data, error = null) { return { data, error }; }
function builder(table) {
  const st = { table, op: 'select', filters: [], payload: null, opts: {} };
  const b = {
    select() { return b; }, order() { return b; }, range() { return b; },
    eq(c, v) { st.filters.push([c, v]); return b; }, in(c, v) { st.filters.push([c, v]); return b; },
    insert(p) { st.op = 'insert'; st.payload = p; return b; },
    upsert(p, o) { st.op = 'upsert'; st.payload = p; st.opts = o || {}; return b; },
    update(p) { st.op = 'update'; st.payload = p; return b; },
    delete() { st.op = 'delete'; return b; },
    maybeSingle() { st.single = true; return b; }, single() { st.single = true; return b; },
    then(resolve, reject) { try { resolve(exec(st)); } catch (e) { reject(e); } }
  };
  return b;
}
function exec(st) {
  log.push(`${st.op}:${st.table}`);
  if (st.table === 'impostazioni_utente') {
    if (ctl.impMancante) return res(null, { code: 'PGRST205', message: "Could not find the table 'public.impostazioni_utente'" });
    if (st.op === 'select') return res(db.impostazioni);
    if (st.op === 'upsert') { db.impostazioni = { dati: st.payload.dati }; return res(null); }
  }
  const t = db[st.table];
  if (st.op === 'upsert') {
    const rows = [].concat(st.payload); const ins = [];
    for (const r of rows) if (!t.has(r.id)) { t.set(r.id, { ...r }); ins.push({ ...r }); }
    return res(ins);
  }
  if (st.op === 'select') {
    const [c, v] = st.filters[0] || [];
    const rows = [...t.values()].filter(r => !c || (Array.isArray(v) ? v.includes(r[c]) : r[c] === v));
    return res(st.single ? rows[0] || null : rows);
  }
  if (st.op === 'update') {
    const [c, v] = st.filters[0]; const r = [...t.values()].find(x => x[c] === v); if (r) Object.assign(r, st.payload);
    return res(r ? [r] : []);
  }
  if (st.op === 'delete') { const [, ids] = st.filters[0]; ids.forEach(id => t.delete(id)); return res(null); }
  return res(null);
}
export const supabase = {
  from: builder,
  async rpc(name, params) {
    log.push(`rpc:${name}`);
    if (ctl.failNext) { const e = ctl.failNext; ctl.failNext = null; if (e === 'net') throw new TypeError('Failed to fetch'); return res(null, { code: 'P0001', message: e }); }
    if (ctl.rpcMode === 'missing') return res(null, { code: 'PGRST202', message: 'Could not find the function' });
    if (name === 'registra_movimenti') {
      const ins = [];
      for (const r of params.p_transazioni) if (!db.transazioni.has(r.id)) { db.transazioni.set(r.id, r); ins.push(r); }
      if (!(params.p_transazioni.length && !ins.length) && params.p_aggiorna_saldi)
        for (const r of ins) { const c = db.conti.get(r.conto_id); if (c) c.saldo_iniziale += r.importo; }
      return res(ins);
    }
    return res(null);
  }
};
