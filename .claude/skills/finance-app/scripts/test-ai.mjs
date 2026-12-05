// Test della validazione delle risposte Gemini (fetch simulato, nessuna chiamata reale).
// Uso: node --import ./register.mjs test-ai.mjs file:///C:/Progetti/finance-app/src/utils/aiAdvisor.js
import assert from 'node:assert/strict';
localStorage.setItem('finance_app_gemini_api_key', 'K');
const urls = [];
globalThis.fetch = async (url) => {
  urls.push(url);
  return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({
    giudizio: 'Buono', sintesi: 'ok',
    pesiTarget: [{ simbolo: 'VWCE.MI', peso: 61 }, { simbolo: 'EIMI.MI', peso: 21 }, { simbolo: 'INVENTATO', peso: 50 }],
    versamento: [{ simbolo: 'VWCE.MI', importo: 300 }, { simbolo: 'INVENTATO', importo: 100 }, { simbolo: 'EIMI.MI', importo: -50 }, { simbolo: 'SXR8.DE', importo: 200 }],
    avvisi: ['sovrapposizione'], consigli: []
  }) }] } }] }) };
};
const ai = await import(process.argv[2]);
const alloc = [
  { simbolo: 'VWCE.MI', valore: 7000, pesoAttuale: 70, pesoTarget: 60, pacAttuale: 300 },
  { simbolo: 'EIMI.MI', valore: 1000, pesoAttuale: 10, pesoTarget: 20, pacAttuale: 0 },
  { simbolo: 'SXR8.DE', valore: 2000, pesoAttuale: 20, pesoTarget: 20, pacAttuale: 125 }
];
const r = await ai.valutaRebalancingAI({ allocazioni: alloc, pacMese: 425 });
assert.equal(Math.round(r.versamento.reduce((t, v) => t + v.importo, 0) * 100) / 100, 425);
assert.ok(r.versamento.every(v => v.importo >= 0 && v.simbolo !== 'INVENTATO'));
console.log('✓ versamento: somma = PAC, ticker inventati e importi negativi scartati');
assert.equal(r.pesiTarget.reduce((t, p) => t + p.peso, 0), 100);
assert.deepEqual(r.pesiTarget.map(p => p.simbolo), ['VWCE.MI', 'EIMI.MI', 'SXR8.DE']);
assert.equal(r.pesiTarget.find(p => p.simbolo === 'SXR8.DE').peso, 0);
console.log('✓ pesi target: interi, somma 100, un peso per ogni ETF (mancante = 0)');
// l'impronta non dipende dai pesi target (li compila Gemini stesso)
assert.equal(ai.improntaRebalancing({ allocazioni: alloc, pacMese: 425 }),
  ai.improntaRebalancing({ allocazioni: alloc.map(a => ({ ...a, pesoTarget: 1 })), pacMese: 425 }));
assert.ok(!urls[0].includes('key='));
console.log('✓ impronta indipendente dai pesi target; chiave mai nell\'URL');
