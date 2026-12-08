// Bollette dalle email: riceve i messaggi dallo script Google Apps Script dell'utente e salva le bollette.
//   POST /api/bollette   Authorization: Bearer <codice dello script>
//   body: { messaggi: [{ id, mittente, oggetto, data, testo }] }   (al massimo 30 per chiamata)
//   → { ok: true, registrate: n, gia_presenti: n, scartate: [{ id, oggetto, motivo }] }
//
// Il codice dello script identifica l'utente: nel database c'è solo la sua impronta SHA-256 (token_bollette).
// Il riconoscimento del testo è in _bollette.js: aggiornarlo non richiede di reincollare lo script.

import { createHash } from 'node:crypto';
import { clientAdmin } from './_admin.js';
import { leggiBolletta } from './_bollette.js';

const MAX_MESSAGGI = 30;
const MAX_TESTO = 50_000;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, errore: 'Usa POST' });

  const codice = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!/^[a-f0-9]{64}$/.test(codice)) return res.status(401).json({ ok: false, errore: 'Codice mancante o non valido' });

  let corpo = req.body;
  if (typeof corpo === 'string') {
    try { corpo = JSON.parse(corpo); } catch { return res.status(400).json({ ok: false, errore: 'JSON non valido' }); }
  }
  const messaggi = Array.isArray(corpo?.messaggi) ? corpo.messaggi.slice(0, MAX_MESSAGGI) : null;
  if (!messaggi) return res.status(400).json({ ok: false, errore: 'Manca l\'elenco "messaggi"' });

  try {
    const db = clientAdmin();
    const impronta = createHash('sha256').update(codice).digest('hex');
    const { data: tok, error: errTok } = await db.from('token_bollette').select('user_id, created_at').eq('token_hash', impronta).maybeSingle();
    if (errTok) throw errTok;
    if (!tok) return res.status(401).json({ ok: false, errore: 'Codice non riconosciuto: rigeneralo dall\'app e reincolla lo script' });

    // Le bollette scadute prima dell'attivazione sono considerate già registrate a mano (niente doppioni)
    const attivazione = String(tok.created_at).slice(0, 10);
    const scartate = [];
    const righe = new Map();
    for (const m of messaggi) {
      const esito = leggiBolletta({
        id: String(m?.id || '').slice(0, 100),
        mittente: String(m?.mittente || '').slice(0, 300),
        oggetto: String(m?.oggetto || '').slice(0, 500),
        testo: String(m?.testo || '').slice(0, MAX_TESTO)
      });
      if (!esito.ok) {
        scartate.push({ id: m?.id || null, oggetto: String(m?.oggetto || '').slice(0, 120), motivo: esito.motivo });
        continue;
      }
      const b = esito.bolletta;
      const storica = b.scadenza < attivazione;
      righe.set(b.id, { ...b, user_id: tok.user_id, storica, pagata_il: storica ? tok.created_at : null });
    }

    let registrate = 0;
    if (righe.size) {
      // ignoreDuplicates: una bolletta già salvata (anche già pagata) non viene mai sovrascritta
      const { data, error } = await db.from('bollette')
        .upsert([...righe.values()], { onConflict: 'user_id,id', ignoreDuplicates: true })
        .select('id');
      if (error) throw error;
      registrate = data?.length || 0;
    }

    return res.status(200).json({ ok: true, registrate, gia_presenti: righe.size - registrate, scartate });
  } catch (err) {
    console.error('[bollette]', err);
    const msg = err?.message || 'Errore del server';
    const nonConfigurato = /relation .*(bollette|token_bollette).* does not exist|PGRST205|Could not find the table/i.test(msg);
    return res.status(nonConfigurato ? 503 : 500).json({
      ok: false,
      errore: nonConfigurato ? 'Migrazione 20261210_bollette_email.sql non ancora eseguita su Supabase' : msg
    });
  }
}
