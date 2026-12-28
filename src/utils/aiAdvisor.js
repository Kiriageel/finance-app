// Servizio di Consulenza Finanziaria Avanzata basato su Google Gemini AI
import { importoMensile, rateScaduteDalla } from './date';
import { analisiBollette, testoBollette } from './bollette';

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
  const ratePagate = rateScaduteDalla(inizio, oggi);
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
  mutuoConfig = {},
  bollette = []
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

  // Bollette luce e gas lette dalle email: confronti stagionali (stesso mese dell'anno prima, 12 mesi)
  const primoDelMesePrima = new Date(oggi.getFullYear(), oggi.getMonth() - 1, 1);
  const meseConcluso = `${primoDelMesePrima.getFullYear()}-${String(primoDelMesePrima.getMonth() + 1).padStart(2, '0')}`;
  const testoUtenze = testoBollette(analisiBollette(bollette, { mese: meseConcluso }), v => `${Math.round(v)}€`);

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

${testoUtenze ? `--- BOLLETTE LUCE E GAS (fatture lette dalle email, importi interi della casa; "nel mese" = ultimo mese concluso) ---
${testoUtenze}

` : ''}--- EVENTI STRAORDINARI / OUTLIER MEMORIZZATI ---
${outliersEventi.length > 0 ? outliersEventi.join('\n') : 'Nessuna spesa o entrata anomala da segnalare.'}

ISTRUZIONI DI VALUTAZIONE:
1. Valuta oggettivamente la situazione finanziaria:
   - Sostenibilità Mutuo (DTI): rata di ${mutuo.rata.toFixed(2)}€ su ${fmt(stipendioNetto)}€ di stipendio = ~${dti.toFixed(0)}% (soglia bancaria prudenziale < 33%).
   - Fondo di Emergenza: liquidità di ${fmt(saldoLiquidoTotale)}€ contro un fabbisogno fisso di ~${fmt(fabbisognoMensile)}€/mese = ~${mesiAutonomia.toFixed(1)} mesi (riferimento canonico: 6 mesi; integra con la spesa ordinaria storica sopra).
   - Disciplina di Risparmio & PAC: ${fmt(pacMensile)}€/mese di PAC su ${fmt(stipendioNetto)}€ = saving rate strutturale ~${savingRatePac.toFixed(0)}%.
   - Diversificazione Patrimonio: valuta il peso di liquidità, ETF e collezionismo sul patrimonio netto.
2. Considera che i primi giorni del mese mostrano solo entrate provvisorie; basati sul reddito contrattuale consolidato.
3. Riconosci le entrate o uscite eccezionali come una tantum senza distorcere la gestione ordinaria.${testoUtenze ? `
4. Se ci sono dati sulle bollette, commenta in uno dei consigli se luce e gas stanno costando di più o di meno (in aumento, in diminuzione o stabili secondo l’andamento per periodi di 12 mesi): il gas è stagionale, quindi confronta solo con lo stesso mese dell’anno prima o tra periodi di 12 mesi; se lo storico non basta, dillo senza inventare.` : ''}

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

  // 5. Chiamata a Gemini; il risultato resta in cache per la consultazione offline immediata
  const parsed = await chiamaGeminiJSON(promptKnowledgeBase, apiKey);
  parsed.dataCheckup = new Date().toISOString();
  localStorage.setItem('finance_app_ai_checkup', JSON.stringify(parsed));
  return parsed;
}

const MODELLI_GEMINI = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'];

function leggiChiaveGemini() {
  const apiKey = (localStorage.getItem('finance_app_gemini_api_key') || '').trim();
  if (!apiKey) throw new Error('Chiave API Google Gemini non configurata. Inseriscila nelle Impostazioni.');
  return apiKey;
}

// Senza limiti una richiesta appesa (rete che cade, iPhone bloccato a metà) farebbe girare il pulsante all'infinito
const ATTESA_TENTATIVO = 30000;
const ATTESA_TOTALE = 70000;

/** Esegue `azione(signal)` e la interrompe dopo `ms`, lettura della risposta compresa. */
async function conLimite(ms, azione) {
  const controllo = new AbortController();
  let timer;
  const scaduto = new Promise((_, rifiuta) => {
    timer = setTimeout(() => {
      controllo.abort();
      const e = new Error('Gemini non ha risposto in tempo. Riprova tra poco.');
      e.scaduto = true;
      rifiuta(e);
    }, ms);
  });
  try {
    return await Promise.race([azione(controllo.signal), scaduto]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Invia un prompt a Gemini e ritorna la risposta come oggetto JSON.
 * Prova più modelli (con un nuovo tentativo sugli errori transitori 429/503); un modello che non risponde
 * in tempo non si riprova, si passa al successivo. Termina sempre entro `attesaTotale`.
 * La chiave va nell'header, non nell'URL: non finisce in cronologia, log di rete o proxy.
 */
export async function chiamaGeminiJSON(prompt, apiKey = leggiChiaveGemini(), { temperature = 0.2, attesa = ATTESA_TENTATIVO, attesaTotale = ATTESA_TOTALE } = {}) {
  const scadenza = Date.now() + attesaTotale;
  let lastError = null;
  for (const model of MODELLI_GEMINI) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const resta = scadenza - Date.now();
      if (resta <= 0) throw lastError || new Error('Gemini non ha risposto in tempo. Riprova tra poco.');
      try {
        const { res, errText, json } = await conLimite(Math.min(attesa, resta), async signal => {
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            signal,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature, responseMimeType: 'application/json' }
            })
          });
          return res.ok ? { res, json: await res.json() } : { res, errText: await res.text() };
        });
        if (!res.ok) {
          if ((res.status === 503 || res.status === 429) && attempt === 0) {
            await new Promise(r => setTimeout(r, 1200));
            continue;
          }
          // Chiave errata o non autorizzata: inutile provare altri modelli
          if (res.status === 400 || res.status === 401 || res.status === 403) {
            const e = new Error(`Chiave API Gemini non valida o non autorizzata (${res.status}).`);
            e.definitivo = true;
            throw e;
          }
          throw new Error(`Errore API Gemini (${res.status}): ${errText.slice(0, 200)}`);
        }
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) throw new Error('Risposta vuota da Gemini AI.');
        const parsed = JSON.parse(rawText.replace(/```json|```/gi, '').trim());
        parsed.modelloUsato = model;
        return parsed;
      } catch (err) {
        if (err.definitivo) throw err;
        lastError = err;
        console.warn(`Tentativo con modello ${model} (tentativo ${attempt + 1}) fallito:`, err);
        if (err.scaduto) break;
        if (attempt === 0) await new Promise(r => setTimeout(r, 800));
      }
    }
  }
  throw lastError || new Error('Gemini non ha risposto. Riprova tra poco.');
}

// ============================================================
// Valutazione AI dello Smart Rebalancing PAC
// ============================================================
const CHIAVE_REBALANCING = 'finance_app_ai_rebalancing';

/**
 * Impronta dei dati di input (PAC reale e portafoglio): se cambia, la valutazione è da aggiornare.
 * Non include i pesi target, perché è Gemini stesso a compilarli.
 */
export function improntaRebalancing({ allocazioni = [], pacMese = 0 }) {
  return JSON.stringify([Math.round(pacMese), ...allocazioni.map(a => [a.simbolo, Math.round(a.pacAttuale || 0), Math.round(a.pesoAttuale)])]);
}

/** Normalizza pesi interi che sommano esattamente a 100 (metodo dei resti maggiori). */
function normalizzaPesi(pesi) {
  const tot = pesi.reduce((t, p) => t + p.peso, 0);
  if (!(tot > 0)) return [];
  const grezzi = pesi.map(p => ({ ...p, esatto: (p.peso / tot) * 100 }));
  const base = grezzi.map(p => ({ ...p, peso: Math.floor(p.esatto) }));
  let resto = 100 - base.reduce((t, p) => t + p.peso, 0);
  [...base].sort((a, b) => (b.esatto - Math.floor(b.esatto)) - (a.esatto - Math.floor(a.esatto)))
    .forEach(p => { if (resto > 0) { base.find(x => x.simbolo === p.simbolo).peso += 1; resto--; } });
  return base.map(({ simbolo, peso, motivo }) => ({ simbolo, peso, motivo }));
}

export function getUltimaValutazioneRebalancing() {
  try {
    return JSON.parse(localStorage.getItem(CHIAVE_REBALANCING) || 'null');
  } catch {
    return null;
  }
}

/**
 * Chiede a Gemini una valutazione della ripartizione target e del prossimo versamento.
 * @param {object} p
 * @param {Array} p.allocazioni  [{simbolo, nome, valore, pesoAttuale, pesoTarget, quotaPac, pmc, prezzo, rendimentoPerc}]
 * @param {number} p.pacMese     importo mensile del PAC
 * @param {boolean} p.pacStimato true se il PAC è un importo d'esempio
 */
export async function valutaRebalancingAI({ allocazioni = [], pacMese = 0, pacStimato = false }) {
  const apiKey = leggiChiaveGemini();
  const fmt = (v) => Number(v || 0).toLocaleString('it-IT', { maximumFractionDigits: 2 });
  const valoreTot = allocazioni.reduce((s, a) => s + Number(a.valore || 0), 0);

  const righe = allocazioni.map(a =>
    `- ${a.simbolo} (${a.nome || 'n.d.'}): valore ${fmt(a.valore)} €, peso attuale ${fmt(a.pesoAttuale)}%, peso target ${fmt(a.pesoTarget)}%, ` +
    `prezzo medio di carico ${fmt(a.pmc)} €, prezzo attuale ${fmt(a.prezzo)} €, rendimento ${fmt(a.rendimentoPerc)}%, ` +
    `PAC ATTUALE su questo ETF ${fmt(a.pacAttuale)} €/mese`
  ).join('\n');

  const prompt = `Sei un consulente indipendente esperto di ETF e piani di accumulo per un investitore italiano (tassazione 26%, orizzonte lungo, strategia passiva).

PORTAFOGLIO ETF ATTUALE (valore totale ${fmt(valoreTot)} €):
${righe}

PAC MENSILE TOTALE ATTUALE: ${fmt(pacMese)} €${pacStimato ? ' (importo indicativo: nessun PAC automatico collegato agli ETF)' : ''}.
Il PAC è un versamento mensile automatico; non si vendono quote.

COMPITI:
1. Valuta il PAC ATTUALE: com'è diviso oggi tra gli ETF, diversificazione geografica e settoriale, sovrapposizioni (es. un ETF globale che contiene già l'S&P 500), concentrazione del rischio, coerenza con un portafoglio passivo di lungo periodo. Riconosci gli ETF dal ticker se possibile; se non li riconosci dillo senza inventare.
2. Proponi i PESI TARGET del portafoglio (percentuali intere che sommano a 100, un peso per ogni ticker elencato; 0 se un ETF andrebbe abbandonato).
3. Proponi la NUOVA DIVISIONE MENSILE del PAC tra gli ETF per avvicinarti ai pesi target tenendo conto dei pesi attuali. Stesso totale: la somma DEVE essere esattamente ${fmt(pacMese)} €, ogni importo >= 0, solo i ticker elencati. Se il PAC attuale va già bene, confermalo.
4. Segnala avvisi concreti (ETF ridondanti, concentrazione eccessiva, ETF senza PAC). Nessun consiglio su singole azioni o market timing.

Rispondi in italiano, ESCLUSIVAMENTE con un oggetto JSON valido con questa struttura:
{
  "giudizio": "Buono",
  "sintesi": "Massimo 3 frasi sulla qualità del PAC attuale.",
  "pesiTarget": [ { "simbolo": "TICKER", "peso": 0, "motivo": "frase breve" } ],
  "versamento": [ { "simbolo": "TICKER", "importo": 0, "motivo": "frase breve" } ],
  "avvisi": [ "avviso concreto" ],
  "consigli": [ "consiglio pratico" ]
}`;

  const r = await chiamaGeminiJSON(prompt, apiKey);

  // Validazione: solo ticker noti, importi >= 0, somma riportata esattamente al PAC
  const simboli = new Set(allocazioni.map(a => a.simbolo));
  let versamento = (Array.isArray(r.versamento) ? r.versamento : [])
    .filter(v => simboli.has(v?.simbolo))
    .map(v => ({ simbolo: v.simbolo, importo: Math.max(0, Number(v.importo) || 0), motivo: String(v.motivo || '') }));
  const somma = versamento.reduce((s, v) => s + v.importo, 0);
  if (somma > 0 && pacMese > 0) {
    versamento = versamento.map(v => ({ ...v, importo: Math.round((v.importo / somma) * pacMese * 100) / 100 }));
    const scarto = Math.round((pacMese - versamento.reduce((s, v) => s + v.importo, 0)) * 100) / 100;
    if (scarto && versamento.length) versamento[0].importo = Math.round((versamento[0].importo + scarto) * 100) / 100;
  } else {
    versamento = [];
  }

  const pesiTarget = normalizzaPesi(
    allocazioni.map(a => {
      const p = (Array.isArray(r.pesiTarget) ? r.pesiTarget : []).find(x => x?.simbolo === a.simbolo);
      return { simbolo: a.simbolo, peso: Math.max(0, Number(p?.peso) || 0), motivo: String(p?.motivo || '') };
    })
  );

  const risultato = {
    giudizio: String(r.giudizio || ''),
    pesiTarget,
    sintesi: String(r.sintesi || ''),
    versamento,
    avvisi: (Array.isArray(r.avvisi) ? r.avvisi : []).map(String).slice(0, 5),
    consigli: (Array.isArray(r.consigli) ? r.consigli : []).map(String).slice(0, 5),
    data: new Date().toISOString(),
    modelloUsato: r.modelloUsato,
    impronta: improntaRebalancing({ allocazioni, pacMese })
  };
  localStorage.setItem(CHIAVE_REBALANCING, JSON.stringify(risultato));
  return risultato;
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
