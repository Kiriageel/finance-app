// Operazioni sui movimenti di denaro: UNICO punto da usare per scrivere transazioni e saldi.
//
// Percorso principale: funzioni RPC Postgres (supabase/migrations/20261205_operazioni_atomiche.sql)
// che scrivono transazioni + saldi + obiettivi + lotti ETF in un'unica transazione (tutto o niente).
// Se la migrazione non è stata ancora eseguita su Supabase si passa automaticamente alla
// modalità compatibile client-side (più passaggi, ma con saldi riletti freschi dal DB).
//
// Gli id delle nuove righe sono generati qui (crypto.randomUUID): registrare due volte la stessa
// operazione (coda offline, risposta di rete persa) NON crea duplicati né sposta due volte i saldi.
//
// Ogni funzione ritorna una "patch" che l'app applica subito allo stato locale (UI istantanea)
// prima di riallineare in background le tabelle coinvolte (vedi applicaPatch in App.jsx).

import { supabase } from '../supabaseClient';
import { assertOk } from './db';

let rpcNonDisponibile = false;

export function nuovoId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // Fallback per browser datati (UUID v4)
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function isFunzioneMancante(error) {
  if (!error) return false;
  return error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message || '');
}

/** true se l'errore è dovuto alla rete (offline, timeout, DNS) e non a una risposta del server. */
export function isErroreRete(err) {
  if (!err) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(err.message || err);
  return err.name === 'TypeError' || /failed to fetch|networkerror|load failed|network request failed/i.test(msg);
}

async function chiamaRpc(nome, params) {
  if (rpcNonDisponibile) return { mancante: true };
  const res = await supabase.rpc(nome, params);
  if (isFunzioneMancante(res.error)) {
    rpcNonDisponibile = true;
    console.warn(`[operazioni] Funzione ${nome} non trovata su Supabase: uso la modalità compatibile. Esegui la migrazione SQL.`);
    return { mancante: true };
  }
  return { data: assertOk(res) };
}

export function rpcAttive() {
  return !rpcNonDisponibile;
}

function deltaPerConto(righe, segno = 1) {
  const mappa = {};
  for (const r of righe) {
    if (!r.conto_id) continue;
    mappa[r.conto_id] = (mappa[r.conto_id] || 0) + segno * Number(r.importo || 0);
  }
  return mappa;
}

// --- Modalità compatibile: rilegge il valore attuale dal DB subito prima di aggiornarlo ---
async function applicaDeltaConti(mappa) {
  for (const [id, delta] of Object.entries(mappa)) {
    if (!delta) continue;
    const row = assertOk(await supabase.from('conti').select('saldo_iniziale').eq('id', id).maybeSingle());
    if (!row) continue;
    assertOk(await supabase.from('conti').update({ saldo_iniziale: Number(row.saldo_iniziale || 0) + delta }).eq('id', id));
  }
}

async function applicaDeltaObiettivo(id, delta) {
  if (!id || !delta) return;
  const row = assertOk(await supabase.from('obiettivi').select('importo_attuale').eq('id', id).maybeSingle());
  if (!row) return;
  const nuovo = Math.max(0, Number(row.importo_attuale || 0) + delta);
  assertOk(await supabase.from('obiettivi').update({ importo_attuale: nuovo }).eq('id', id));
}

function normalizzaTransazioni(transazioni) {
  return (transazioni || []).map(t => ({
    id: t.id || nuovoId(),
    importo: Math.round(Number(t.importo) * 100) / 100,
    data: t.data || new Date().toISOString(),
    nota: t.nota || '',
    conto_id: t.conto_id || null,
    categoria_id: t.categoria_id || null
  }));
}

function normalizzaMovimentiEtf(movimenti) {
  return (movimenti || []).map(m => ({ id: m.id || nuovoId(), ...m }));
}

/**
 * Prepara un'operazione: assegna gli id una volta sola, così può essere ritentata
 * (anche dopo giorni, dalla coda offline) senza creare duplicati.
 */
export function preparaOperazione({ transazioni = [], aggiornaSaldi = true, obiettivoId = null, obiettivoDelta = 0, movimentiEtf = [] }) {
  return {
    transazioni: normalizzaTransazioni(transazioni),
    aggiornaSaldi,
    obiettivoId: obiettivoId || null,
    obiettivoDelta: Number(obiettivoDelta) || 0,
    movimentiEtf: normalizzaMovimentiEtf(movimentiEtf)
  };
}

/** Patch per lo stato locale corrispondente a un'operazione di registrazione. */
export function patchRegistrazione(op, inserite = op.transazioni) {
  return {
    transazioniAggiunte: inserite,
    deltaConti: op.aggiornaSaldi ? deltaPerConto(inserite) : {},
    deltaObiettivi: op.obiettivoId && op.obiettivoDelta ? { [op.obiettivoId]: op.obiettivoDelta } : {},
    tabelle: [
      'transazioni', 'conti',
      ...(op.obiettivoId ? ['obiettivi'] : []),
      ...(op.movimentiEtf.length ? ['investimenti_finanziari'] : [])
    ]
  };
}

/**
 * Registra movimenti in modo atomico e idempotente.
 * @param {object} operazione  {transazioni, aggiornaSaldi, obiettivoId, obiettivoDelta, movimentiEtf}
 * @returns {Promise<object>} patch per lo stato locale
 */
export async function registraMovimenti(operazione) {
  const op = operazione.transazioni?.every?.(t => t.id) && operazione.movimentiEtf?.every?.(m => m.id)
    ? operazione
    : preparaOperazione(operazione);
  let inserite;

  const rpc = await chiamaRpc('registra_movimenti', {
    p_transazioni: op.transazioni,
    p_aggiorna_saldi: op.aggiornaSaldi,
    p_obiettivo_id: op.obiettivoId,
    p_obiettivo_delta: op.obiettivoDelta,
    p_movimenti_etf: op.movimentiEtf
  });

  if (!rpc.mancante) {
    inserite = rpc.data || [];
  } else {
    // upsert + ignoreDuplicates = "on conflict do nothing": ritorna SOLO le righe nuove
    inserite = op.transazioni.length
      ? assertOk(await supabase.from('transazioni').upsert(op.transazioni, { onConflict: 'id', ignoreDuplicates: true }).select()) || []
      : [];
    const giaRegistrata = op.transazioni.length > 0 && inserite.length === 0;
    if (!giaRegistrata) {
      if (op.movimentiEtf.length) {
        assertOk(await supabase.from('movimenti_etf').upsert(op.movimentiEtf, { onConflict: 'id', ignoreDuplicates: true }));
      }
      if (op.aggiornaSaldi) await applicaDeltaConti(deltaPerConto(inserite));
      await applicaDeltaObiettivo(op.obiettivoId, op.obiettivoDelta);
    }
  }

  // Le righe già presenti (re-invio) restano comunque nello stato locale
  const idsInserite = new Set(inserite.map(t => t.id));
  const tutte = [...inserite, ...op.transazioni.filter(t => !idsInserite.has(t.id))];
  const patch = patchRegistrazione(op, tutte);
  if (op.transazioni.length > 0 && inserite.length === 0) {
    patch.deltaConti = {};
    patch.deltaObiettivi = {};
  }
  return patch;
}

/** Elimina transazioni ripristinando i saldi (ed eventualmente un obiettivo). */
export async function eliminaMovimenti({ transazioni = [], obiettivoId = null, obiettivoDelta = 0 }) {
  const ids = transazioni.map(t => t.id);
  if (ids.length === 0) return null;

  const rpc = await chiamaRpc('elimina_movimenti', {
    p_ids: ids,
    p_obiettivo_id: obiettivoId,
    p_obiettivo_delta: obiettivoDelta || 0
  });

  if (rpc.mancante) {
    // Rilegge le righe dal DB: i saldi si ripristinano sui valori reali, non su quelli in memoria
    const reali = assertOk(await supabase.from('transazioni').select('id, conto_id, importo').in('id', ids)) || [];
    assertOk(await supabase.from('transazioni').delete().in('id', ids));
    await applicaDeltaConti(deltaPerConto(reali, -1));
    await applicaDeltaObiettivo(obiettivoId, obiettivoDelta);
  }

  return {
    transazioniRimosse: ids,
    deltaConti: deltaPerConto(transazioni, -1),
    deltaObiettivi: obiettivoId && obiettivoDelta ? { [obiettivoId]: obiettivoDelta } : {},
    tabelle: ['transazioni', 'conti', ...(obiettivoId ? ['obiettivi'] : [])]
  };
}

/** Modifica una transazione spostando correttamente i saldi tra vecchio e nuovo conto. */
export async function modificaTransazione(vecchia, { importo, data, nota, conto_id, categoria_id }) {
  let aggiornata;
  const rpc = await chiamaRpc('modifica_transazione', {
    p_id: vecchia.id,
    p_importo: Number(importo),
    p_data: data,
    p_nota: nota || '',
    p_conto_id: conto_id,
    p_categoria_id: categoria_id
  });

  if (!rpc.mancante) {
    aggiornata = rpc.data;
  } else {
    const reale = assertOk(await supabase.from('transazioni').select('conto_id, importo').eq('id', vecchia.id).maybeSingle());
    if (!reale) throw new Error('Transazione non trovata');
    aggiornata = assertOk(
      await supabase.from('transazioni')
        .update({ importo: Number(importo), data, nota: nota || '', conto_id, categoria_id })
        .eq('id', vecchia.id).select().single()
    );
    const delta = {};
    if (reale.conto_id) delta[reale.conto_id] = (delta[reale.conto_id] || 0) - Number(reale.importo);
    if (conto_id) delta[conto_id] = (delta[conto_id] || 0) + Number(importo);
    await applicaDeltaConti(delta);
  }

  const deltaConti = {};
  if (vecchia.conto_id) deltaConti[vecchia.conto_id] = -Number(vecchia.importo);
  if (conto_id) deltaConti[conto_id] = (deltaConti[conto_id] || 0) + Number(importo);

  return {
    transazioniModificate: aggiornata ? [aggiornata] : [],
    deltaConti,
    tabelle: ['transazioni', 'conti']
  };
}

/**
 * Processa UNA occorrenza di una spesa ricorrente: prenota la scadenza (compare-and-swap)
 * e registra i movimenti. Ritorna false se un altro dispositivo l'ha già processata.
 */
export async function processaScadenza({ spesaId, scadenzaAttesa, prossima, transazioni = [], obiettivoId = null, obiettivoDelta = 0, movimentiEtf = [] }) {
  const op = preparaOperazione({ transazioni, obiettivoId, obiettivoDelta, movimentiEtf });
  const rpc = await chiamaRpc('processa_scadenza', {
    p_spesa_id: spesaId,
    p_scadenza_attesa: scadenzaAttesa,
    p_prossima: prossima,
    p_transazioni: op.transazioni,
    p_obiettivo_id: op.obiettivoId,
    p_obiettivo_delta: op.obiettivoDelta,
    p_movimenti_etf: op.movimentiEtf
  });
  if (!rpc.mancante) return Boolean(rpc.data);

  const claimed = assertOk(
    await supabase.from('spese_ricorrenti')
      .update({ data_prossima_scadenza: prossima })
      .eq('id', spesaId)
      .eq('data_prossima_scadenza', scadenzaAttesa)
      .select('id')
  );
  if (!claimed || claimed.length === 0) return false;
  await registraMovimenti(op);
  return true;
}

/**
 * Paga una bolletta letta dalle email (tabella bollette): la segna pagata e registra i movimenti
 * in un'unica transazione SQL. Se era già pagata (altro dispositivo) non scrive nulla.
 * Non usa chiamaRpc: una migrazione bollette mancante non deve spegnere le altre RPC.
 * @returns {Promise<{eseguita: boolean, patch: object|null}>}
 */
export async function pagaBolletta(id, transazioni) {
  const op = preparaOperazione({ transazioni });
  const res = await supabase.rpc('paga_bolletta', { p_id: id, p_transazioni: op.transazioni });
  if (isFunzioneMancante(res.error)) {
    throw new Error('Esegui su Supabase la migrazione 20261210_bollette_email.sql');
  }
  const eseguita = Boolean(assertOk(res));
  return { eseguita, patch: eseguita ? patchRegistrazione(op) : null };
}

/**
 * Stipendio letto dalla busta paga: segna registrata la busta del mese e scrive l'entrata in un'unica
 * transazione (RPC registra_busta_paga). eseguita = false se era già registrata/ignorata altrove.
 */
export async function registraBustaPaga(mese, transazioni) {
  const op = preparaOperazione({ transazioni });
  const res = await supabase.rpc('registra_busta_paga', { p_mese: mese, p_transazioni: op.transazioni });
  if (isFunzioneMancante(res.error)) {
    throw new Error('Esegui su Supabase la migrazione 20261220_buste_paga_email.sql');
  }
  const eseguita = Boolean(assertOk(res));
  return { eseguita, patch: eseguita ? patchRegistrazione(op) : null };
}

// ============================================================
// CODA OFFLINE
// Le nuove operazioni inserite senza rete vengono salvate sul dispositivo e inviate
// automaticamente al ritorno della connessione. Grazie agli id fissi il re-invio è sicuro.
// ============================================================
const CHIAVE_CODA = 'finance_app_coda_offline';

export function leggiCoda() {
  try {
    const v = JSON.parse(localStorage.getItem(CHIAVE_CODA) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function scriviCoda(coda) {
  if (coda.length) localStorage.setItem(CHIAVE_CODA, JSON.stringify(coda));
  else localStorage.removeItem(CHIAVE_CODA);
}

/** Patch locale delle operazioni in coda: le transazioni sono marcate _inAttesa. */
export function patchCoda(coda = leggiCoda()) {
  return coda.map(op => patchRegistrazione(op, op.transazioni.map(t => ({ ...t, _inAttesa: true }))));
}

/**
 * Registra subito se possibile; senza rete mette l'operazione in coda.
 * @returns {Promise<{patch: object, inCoda: boolean}>}
 */
export async function registraOAccoda(operazione) {
  const op = preparaOperazione(operazione);
  const accoda = () => {
    scriviCoda([...leggiCoda(), { ...op, accodataIl: new Date().toISOString() }]);
    return { patch: patchCoda([op])[0], inCoda: true };
  };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return accoda();
  try {
    return { patch: await registraMovimenti(op), inCoda: false };
  } catch (err) {
    if (isErroreRete(err)) return accoda();
    throw err;
  }
}

let svuotamentoInCorso = null;

/**
 * Invia al server le operazioni in coda, in ordine. Si ferma al primo errore di rete.
 * Le operazioni rifiutate dal server (es. conto eliminato) vengono scartate e riportate.
 * @returns {Promise<{inviate: number, scartate: Array, rimaste: number}>}
 */
export function svuotaCoda() {
  if (svuotamentoInCorso) return svuotamentoInCorso;
  svuotamentoInCorso = (async () => {
    let inviate = 0;
    const scartate = [];
    let coda = leggiCoda();
    while (coda.length) {
      const [op] = coda;
      try {
        await registraMovimenti(op);
        inviate++;
      } catch (err) {
        if (isErroreRete(err)) break;
        console.error('[coda offline] operazione scartata', err, op);
        scartate.push({ op, errore: err.message || String(err) });
      }
      coda = leggiCoda().filter(x => x.transazioni?.[0]?.id !== op.transazioni?.[0]?.id || x.accodataIl !== op.accodataIl);
      scriviCoda(coda);
    }
    return { inviate, scartate, rimaste: coda.length };
  })().finally(() => { svuotamentoInCorso = null; });
  return svuotamentoInCorso;
}
