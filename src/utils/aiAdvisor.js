// Servizio di Consulenza Finanziaria Avanzata basato su Google Gemini AI
import { importoMensile } from './date';

const num = (v, fallback) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Stato reale dell'ammortamento alla francese ad oggi (stessa logica del calcolatore nel tab Conti)
function statoMutuo(cfg = {}) {
  const capitale = num(cfg.capitaleIniziale, 140000);
  const tan = num(cfg.tan, 2.83);
  const rata = num(cfg.rataAttuale, 567.5);
  const anni = num(cfg.durataAnni, 30);
  const dataStipula = cfg.dataStipula || '2025-04-28';
  const inizio = new Date(dataStipula);
  const oggi = new Date();
  const ratePagate = Math.max(0, (oggi.getFullYear() - inizio.getFullYear()) * 12 + (oggi.getMonth() - inizio.getMonth()));
  const i = tan / 100 / 12;
  let debito = capitale;
  for (let m = 0; m < ratePagate && debito > 0; m++) debito -= Math.max(0, rata - debito * i);
  const rateResidue = Math.max(0, Math.round(anni * 12) - ratePagate);
  return {
    capitale, tan, rata, anni,
    dataStipula: inizio.toLocaleDateString('it-IT'),
    ratePagate,
    debitoResiduo: Math.max(0, Math.round(debito)),
    rateResidue
  };
}

export async function generaCheckupFinanziarioAI({
  transazioni = [],
  conti = [],
  categorie = [],
  speseRicorrenti = [],
  patrimonioNetto = 0,
  valoreFisici = 0,
  valoreETF = 0,
  stipendioNetto = 2180,
  mutuoConfig = {}
}) {
  const apiKey = (localStorage.getItem('finance_app_gemini_api_key') || '').trim();
  if (!apiKey) {
    throw new Error('Chiave API Google Gemini non configurata. Inseriscila nelle Impostazioni.');
  }

  const oggi = new Date();
  const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;

  // 1. Dati Conti e Liquidità
  const saldoLiquidoTotale = conti.reduce((s, c) => s + Number(c.saldo_iniziale || 0), 0);

  // 2. Impegni Fissi e PAC
  const impegniFissi = (speseRicorrenti || []).filter(s => !s.conto_destinazione_id);
  const totaleCostiFissi = impegniFissi.reduce((s, x) => s + importoMensile(x), 0);
  const pacMensile = (speseRicorrenti || [])
    .filter(s => s.etf_collegato_id || (s.nome || '').toLowerCase().includes('pac') || (s.nome || '').toLowerCase().includes('trade republic'))
    .reduce((s, x) => s + importoMensile(x), 0) || 425;
  const mutuo = statoMutuo(mutuoConfig);
  const dti = stipendioNetto > 0 ? (mutuo.rata / stipendioNetto) * 100 : 0;
  const fabbisognoMensile = Math.max(500, totaleCostiFissi);
  const mesiAutonomia = saldoLiquidoTotale / fabbisognoMensile;
  const savingRatePac = stipendioNetto > 0 ? (pacMensile / stipendioNetto) * 100 : 0;
  const fmt = (v) => Math.round(v).toLocaleString('it-IT');

  // 3. Compilazione Knowledge Base Storica dei Mesi Passati
  const mesiPassatiMap = {};
  const outliersEventi = [];

  const SOGLIA_OUTLIER_ENTRATA = Math.max(3500, stipendioNetto * 1.6);
  const SOGLIA_OUTLIER_SPESA = 1500;

  transazioni.forEach(t => {
    if (!t.data || !t.categoria_id) return;
    const ym = t.data.substring(0, 7);
    const imp = Number(t.importo || 0);
    const nota = (t.nota || '').trim();

    // Rileva eventi straordinari
    if (imp > 0 && imp >= SOGLIA_OUTLIER_ENTRATA) {
      outliersEventi.push(`[${t.data.substring(0, 10)}] Entrata straordinaria una-tantum di +${imp}€: "${nota || 'Senza nota'}"`);
      return;
    }
    if (imp < 0 && Math.abs(imp) >= SOGLIA_OUTLIER_SPESA) {
      outliersEventi.push(`[${t.data.substring(0, 10)}] Spesa eccezionale una-tantum di ${imp}€: "${nota || 'Senza nota'}"`);
      return;
    }

    if (ym === meseCorrenteYM) return; // Isola il mese corrente incompleto

    if (!mesiPassatiMap[ym]) {
      mesiPassatiMap[ym] = { entrate: 0, uscite: 0, categorie: {} };
    }

    const cat = categorie.find(c => c.id === t.categoria_id);
    const catNome = cat?.nome || 'Altro';

    if (imp > 0) {
      mesiPassatiMap[ym].entrate += imp;
    } else {
      const spesa = Math.abs(imp);
      mesiPassatiMap[ym].uscite += spesa;
      mesiPassatiMap[ym].categorie[catNome] = (mesiPassatiMap[ym].categorie[catNome] || 0) + spesa;
    }
  });

  const storicoMesiTesto = Object.entries(mesiPassatiMap)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 6)
    .map(([ym, d]) => {
      const topCat = Object.entries(d.categorie)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([c, v]) => `${c}: ${Math.round(v)}€`)
        .join(', ');
      return `- Mese ${ym}: Entrate ordinarie ${Math.round(d.entrate)}€ | Uscite ordinarie ${Math.round(d.uscite)}€ (Top spese: ${topCat || 'n.d.'}) | Risparmio netto: ${Math.round(d.entrate - d.uscite)}€`;
    })
    .join('\n');

  // 4. Dossier Knowledge Base Completo per Gemini
  const promptKnowledgeBase = `
Sei un esperto Senior Wealth Advisor e Private Banking Auditor di massimo livello.
Analizza con estrema intelligenza e precisione finanziaria la seguente KNOWLEDGE BASE completa dell'utente e genera un Checkup della Salute Finanziaria personalizzato.

--- PROFILO CONTRATTUALE E LAVORATIVO DELL'UTENTE ---
- Inquadramento: Lavoratore dipendente bancario (CCNL Credito Bancario Area 3 Livello 2 con indennità pattuita).
- Stipendio Netto Contrattuale Ordinario: ${stipendioNetto} € / mese (orario 37,5 ore settimanali / ~160 ore mensili).
- Data del checkup: ${oggi.toLocaleDateString('it-IT')} (giorno ${oggi.getDate()} del mese; nota che lo stipendio contrattuale viene regolarmente accreditato verso il 27 del mese).

--- MUTUO PRIMA CASA & AMMORTAMENTO FRANCESE ---
- Capitale iniziale finanziato: ${fmt(mutuo.capitale)} € (stipulato il ${mutuo.dataStipula}, durata iniziale ${mutuo.anni} anni / ${Math.round(mutuo.anni * 12)} rate).
- Condizioni: Tasso ${mutuo.tan}% TAEG/TAN, Rata mensile fissa: ${mutuo.rata.toFixed(2)} € / mese.
- Stato ammortamento reale: ${mutuo.ratePagate} rate già versate, debito residuo attuale: ~${fmt(mutuo.debitoResiduo)} €, rate residue: ${mutuo.rateResidue} (~${(mutuo.rateResidue / 12).toFixed(1)} anni).

--- PATRIMONIO ATTUALE & ASSET ALLOCATION ---
- Liquidità disponibile nei conti correnti: ${saldoLiquidoTotale.toFixed(2)} € (in banche stabili).
- Investimenti Finanziari (PAC ETF Trade Republic): ${valoreETF.toFixed(2)} € (con versamento costante programmato di ${pacMensile} € / mese).
- Asset Fisici da Collezionismo: ${valoreFisici.toFixed(2)} €.
- Patrimonio Netto complessivo: ${patrimonioNetto.toFixed(2)} €.

--- IMPEGNI RICORRENTI FISSI ---
- Totale uscite fisse mensili (normalizzate al mese): ~${totaleCostiFissi.toFixed(2)} € / mese (inclusi rata mutuo, utenze/fibra, abbonamenti e ${fmt(pacMensile)} € di accumulo ETF).

--- KNOWLEDGE BASE STORICA TRANSAZIONI (MESI RECENTI) ---
${storicoMesiTesto || 'Dati storici ordinari stabili con entrate regolari e risparmio costante.'}

--- EVENTI STRAORDINARI / OUTLIER MEMORIZZATI ---
${outliersEventi.length > 0 ? outliersEventi.join('\n') : 'Nessuna spesa o entrata anomala da segnalare.'}

ISTRUZIONI DI VALUTAZIONE:
1. Valuta oggettivamente la situazione finanziaria:
   - Sostenibilità Mutuo (DTI): rata di ${mutuo.rata.toFixed(2)}€ su ${fmt(stipendioNetto)}€ di stipendio = ~${dti.toFixed(0)}% (soglia bancaria prudenziale < 33%).
   - Fondo di Emergenza: liquidità di ${fmt(saldoLiquidoTotale)}€ contro un fabbisogno fisso di ~${fmt(fabbisognoMensile)}€/mese = ~${mesiAutonomia.toFixed(1)} mesi (riferimento canonico: 6 mesi; integra con la spesa ordinaria storica sopra).
   - Disciplina di Risparmio & PAC: ${fmt(pacMensile)}€/mese di PAC su ${fmt(stipendioNetto)}€ = saving rate strutturale ~${savingRatePac.toFixed(0)}%.
   - Diversificazione Patrimonio: valuta il peso di liquidità, ETF e collezionismo sul patrimonio netto.
2. Considera che i primi giorni del mese mostrano solo entrate provvisorie; basati sul reddito contrattuale consolidato.
3. Riconosci le entrate o uscite eccezionali come una tantum senza distorcere la gestione ordinaria.

RISPONDI ESCLUSIVAMENTE con un oggetto JSON valido (senza testo prima o dopo, senza blocchi markdown) con questa struttura esatta:
{
  "score": 92,
  "giudizio": "Eccellente (A+)",
  "sintesi": "Breve commento narrativo chiaro e autorevole da private banker (massimo 3 frasi) sulla solidità complessiva.",
  "pilastri": [
    { "label": "Sostenibilità Mutuo (DTI)", "status": "Ottimo", "ok": true, "dettaglio": "Descrizione chiara del rapporto rata/reddito..." },
    { "label": "Cuscinetto Fondo Emergenza", "status": "Eccellente", "ok": true, "dettaglio": "Descrizione dell'autonomia garantita..." },
    { "label": "Tasso di Risparmio & PAC", "status": "Superiore al Target", "ok": true, "dettaglio": "Descrizione della capacità di accumulazione..." },
    { "label": "Diversificazione Patrimonio", "status": "Bilanciato", "ok": true, "dettaglio": "Descrizione dell'asset allocation..." }
  ],
  "consigliPratici": [
    "Primo consiglio strategico e concreto su misura...",
    "Secondo consiglio pratico...",
    "Terzo consiglio di ottimizzazione finanziaria..."
  ]
}
`;

  // 5. Chiamata alle API di Google Gemini (Modelli Flash 2026 attivi a costo zero)
  const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'];
  let lastError = null;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        // Chiave nell'header (non nell'URL): non finisce in cronologia, log di rete o proxy
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptKnowledgeBase }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json'
            }
          })
        });

        if (!res.ok) {
          const errText = await res.text();
          // Se 503 o 429 transitorio, riprova dopo breve pausa
          if ((res.status === 503 || res.status === 429) && attempt === 0) {
            await new Promise(r => setTimeout(r, 1200));
            continue;
          }
          throw new Error(`Errore API Gemini (${res.status}): ${errText}`);
        }

        const json = await res.json();
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) throw new Error('Risposta vuota da Gemini AI.');

        // Pulizia eventuale markdown
        const cleaned = rawText.replace(/```json|```/gi, '').trim();
        const parsed = JSON.parse(cleaned);

        // Aggiungi timestamp e modello
        parsed.dataCheckup = new Date().toISOString();
        parsed.modelloUsato = model;

        // Salva nel localStorage per accesso offline immediato a 0ms
        localStorage.setItem('finance_app_ai_checkup', JSON.stringify(parsed));

        return parsed;
      } catch (err) {
        lastError = err;
        console.warn(`Tentativo con modello ${model} (tentativo ${attempt + 1}) fallito:`, err);
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 800));
        }
      }
    }
  }

  throw lastError || new Error('Impossibile completare il checkup AI. Verifica la chiave API.');
}

export function getUltimoCheckupAI() {
  if (typeof localStorage === 'undefined') return null;
  try {
    const saved = localStorage.getItem('finance_app_ai_checkup');
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}
