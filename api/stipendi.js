// Busta paga dalle email: riceve dallo script Google Apps Script dell'utente i dati già letti dal cedolino.
//   POST /api/stipendi   Authorization: Bearer <codice dello script> (lo stesso delle bollette)
//   body: { buste: [{ mese: 'YYYY-MM', netto, data_valuta: 'YYYY-MM-DD', tredicesima, fondo?: { tfr, contributi, deducibile } }] }   (al massimo 12)
//   → { ok: true, registrate: n, gia_presenti: n, fondo: n, scartate: [{ mese, motivo }] }
// "fondo" (versamento al fondo pensione del mese) va nella tabella fondo_versamenti: facoltativo, e se la
// migrazione del fondo non è ancora stata eseguita viene ignorato senza far fallire le buste.
//
// Il PDF non arriva mai qui: lo script lo legge nell'account Google e manda solo questi dati.
// L'entrata NON viene scritta qui: l'app la propone e l'utente la conferma (registra_busta_paga).

import { createHash } from 'node:crypto';
import { clientAdmin } from './_admin.js';
import { validaBusta } from './_stipendi.js';

const MAX_BUSTE = 12;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, errore: 'Usa POST' });

  const codice = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!/^[a-f0-9]{64}$/.test(codice)) return res.status(401).json({ ok: false, errore: 'Codice mancante o non valido' });

  let corpo = req.body;
  if (typeof corpo === 'string') {
    try { corpo = JSON.parse(corpo); } catch { return res.status(400).json({ ok: false, errore: 'JSON non valido' }); }
  }
  const buste = Array.isArray(corpo?.buste) ? corpo.buste.slice(0, MAX_BUSTE) : null;
  if (!buste) return res.status(400).json({ ok: false, errore: 'Manca l\'elenco "buste"' });

  try {
    const db = clientAdmin();
    const impronta = createHash('sha256').update(codice).digest('hex');
    const { data: tok, error: errTok } = await db.from('token_bollette').select('user_id, created_at').eq('token_hash', impronta).maybeSingle();
    if (errTok) throw errTok;
    if (!tok) return res.status(401).json({ ok: false, errore: 'Codice non riconosciuto: rigeneralo dall\'app e reincolla lo script' });

    // Gli stipendi accreditati prima del collegamento sono considerati già registrati a mano (niente doppioni)
    const attivazione = String(tok.created_at).slice(0, 10);
    const scartate = [];
    const righe = new Map();
    const fondo = new Map();
    for (const b of buste) {
      const esito = validaBusta(b);
      if (!esito.ok) {
        scartate.push({ mese: String(b?.mese || '').slice(0, 7), motivo: esito.motivo });
        continue;
      }
      const v = esito.busta;
      const storica = v.data_valuta < attivazione;
      righe.set(v.mese, { ...v, user_id: tok.user_id, storica, registrata_il: storica ? tok.created_at : null });
      if (esito.fondo) fondo.set(v.mese, { ...esito.fondo, mese: v.mese, user_id: tok.user_id });
    }

    let registrate = 0;
    if (righe.size) {
      // ignoreDuplicates: una busta già salvata (anche già registrata) non viene mai sovrascritta
      const { data, error } = await db.from('buste_paga')
        .upsert([...righe.values()], { onConflict: 'user_id,mese', ignoreDuplicates: true })
        .select('mese');
      if (error) throw error;
      registrate = data?.length || 0;
    }

    let versamentiFondo = 0;
    if (fondo.size) {
      const { data, error } = await db.from('fondo_versamenti')
        .upsert([...fondo.values()], { onConflict: 'user_id,mese', ignoreDuplicates: true })
        .select('mese');
      if (error) console.warn('[stipendi] fondo pensione non salvato:', error.message);
      else versamentiFondo = data?.length || 0;
    }

    return res.status(200).json({ ok: true, registrate, gia_presenti: righe.size - registrate, fondo: versamentiFondo, scartate });
  } catch (err) {
    console.error('[stipendi]', err);
    const msg = err?.message || 'Errore del server';
    const nonConfigurato = /relation .*(buste_paga|token_bollette).* does not exist|PGRST205|Could not find the table/i.test(msg);
    return res.status(nonConfigurato ? 503 : 500).json({
      ok: false,
      errore: nonConfigurato ? 'Migrazione 20261220_buste_paga_email.sql non ancora eseguita su Supabase' : msg
    });
  }
}
