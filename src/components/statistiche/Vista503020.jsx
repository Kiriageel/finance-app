// Analisi → 50/30/20: bisogni, desideri e risparmio
import { useMemo } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import { formatCurrency } from '../../utils/format';

export function Vista503020({
  categorie, nascondiDati, transazioni
}) {
  // Analisi knowledge base e stima reddito ordinario mensile (escludendo entrate straordinarie es. vendita auto)
  const dati503020 = useMemo(() => {
    const oggi = new Date();
    const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const bisogniRegex = /alimentar|spesa|supermercat|bollett|utenz|casa|affitt|mutuo|trasport|carburant|auto|salut|farmac|medic|assicurazion|tass/i;

    const stipendioConfigurato = parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 2180;
    const SOGLIA_ENTRATA_STRAORDINARIA = Math.max(3500, stipendioConfigurato * 1.6);
    const PAROLE_STRAORDINARIE = ['vendita auto', 'eredit', 'tfr', 'liquidazione', 'rimborso 730'];

    // 1. Analisi knowledge base: raggruppa le entrate ordinarie storiche mese per mese
    const entrateOrdinarieMesiPassati = {};
    let entrateOrdinarieCorrenti = 0;
    let entrateStraordinarieCorrenti = 0;
    let bisogniTot = 0;
    let desideriTot = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      const isMeseCorrente = t.data.startsWith(meseCorrenteYM);
      const ym = t.data.substring(0, 7);
      const notaLower = (t.nota || '').toLowerCase();

      if (imp > 0) {
        // Riconoscimento ed esclusione entrate straordinarie una tantum (es. vendita auto da 15.000€)
        const isUnaTantum = imp >= SOGLIA_ENTRATA_STRAORDINARIA || PAROLE_STRAORDINARIE.some(p => notaLower.includes(p));

        if (isMeseCorrente) {
          if (isUnaTantum) entrateStraordinarieCorrenti += imp;
          else entrateOrdinarieCorrenti += imp;
        } else if (!isUnaTantum) {
          entrateOrdinarieMesiPassati[ym] = (entrateOrdinarieMesiPassati[ym] || 0) + imp;
        }
      } else if (isMeseCorrente) {
        const cat = categorie.find(c => c.id === t.categoria_id);
        const catNome = (cat?.nome || '').toLowerCase();
        if (bisogniRegex.test(catNome)) {
          bisogniTot += Math.abs(imp);
        } else {
          desideriTot += Math.abs(imp);
        }
      }
    });

    // Calcolo media storica entrate ordinarie passate
    const listaEntratePassate = Object.values(entrateOrdinarieMesiPassati);
    const mediaEntratePassate = listaEntratePassate.length > 0
      ? listaEntratePassate.reduce((a, b) => a + b, 0) / listaEntratePassate.length
      : 0;

    // Se nel mese corrente lo stipendio ordinario è già entrato, usa quello;
    // altrimenti usa la media storica della knowledge base (o stipendio configurato se la storia è breve)
    const stipendioGiaAccreditato = entrateOrdinarieCorrenti >= (stipendioConfigurato * 0.75);
    const redditoOrdinarioRiferimento = stipendioGiaAccreditato
      ? entrateOrdinarieCorrenti
      : (mediaEntratePassate >= 1000 ? mediaEntratePassate : stipendioConfigurato);

    const spesaTotale = bisogniTot + desideriTot;
    const risparmioTot = Math.max(0, redditoOrdinarioRiferimento - spesaTotale);
    const base = redditoOrdinarioRiferimento;

    const percBisogni = (bisogniTot / base) * 100;
    const percDesideri = (desideriTot / base) * 100;
    const percRisparmio = (risparmioTot / base) * 100;

    return {
      entrateTot: redditoOrdinarioRiferimento,
      entrateOrdinarieCorrenti,
      entrateStraordinarieCorrenti,
      mediaEntratePassate,
      stipendioGiaAccreditato,
      bisogniTot,
      desideriTot,
      risparmioTot,
      percBisogni,
      percDesideri,
      percRisparmio,
      targetBisogni: base * 0.5,
      targetDesideri: base * 0.3,
      targetRisparmio: base * 0.2,
      meseNome: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    };
  }, [transazioni, categorie]);

  return (
    <>
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 shrink-0 text-blue-400" />
              Regola 50/30/20
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5 first-letter:uppercase">{dati503020.meseNome}</p>
          </div>
          <div className="flex flex-col sm:flex-row items-end gap-1.5 shrink-0">
            <span className="whitespace-nowrap text-xs px-2.5 py-1 rounded-full bg-blue-500/15 text-blue-300 font-bold">
              Reddito: {formatCurrency(dati503020.entrateTot, nascondiDati)}
            </span>
            {dati503020.entrateStraordinarieCorrenti > 0 && (
              <span className="whitespace-nowrap text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-bold">
                +{formatCurrency(dati503020.entrateStraordinarieCorrenti, nascondiDati)} straordinarie
              </span>
            )}
          </div>
        </div>

        {/* BARRA MULTI-SEGMENTO VISIVA */}
        <div className="space-y-1.5">
          <div className="h-4 w-full bg-zinc-950 rounded-full overflow-hidden flex border border-zinc-800">
            <div
              style={{ width: `${Math.min(dati503020.percBisogni, 100)}%` }}
              className="bg-blue-500 h-full transition duration-500"
              title={`Bisogni: ${dati503020.percBisogni.toFixed(1).replace('.', ',')}%`}
            />
            <div
              style={{ width: `${Math.min(dati503020.percDesideri, 100)}%` }}
              className="bg-amber-500 h-full transition duration-500"
              title={`Desideri: ${dati503020.percDesideri.toFixed(1).replace('.', ',')}%`}
            />
            <div
              style={{ width: `${Math.min(dati503020.percRisparmio, 100)}%` }}
              className="bg-emerald-500 h-full transition duration-500"
              title={`Risparmio: ${dati503020.percRisparmio.toFixed(1).replace('.', ',')}%`}
            />
          </div>
          <div className="flex justify-between text-[11px] text-zinc-400 font-medium pt-0.5">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span> Bisogni ({dati503020.percBisogni.toFixed(0)}%)</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> Desideri ({dati503020.percDesideri.toFixed(0)}%)</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Risparmio ({dati503020.percRisparmio.toFixed(0)}%)</span>
          </div>
        </div>

        {/* 3 CARD DETTAGLIATE BISOGNI, DESIDERI, RISPARMIO */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          {/* BISOGNI 50% */}
          <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-blue-400 font-bold">50% Bisogni</p>
                <p className="text-[11px] text-zinc-500">Spesa, casa, utenze, auto</p>
              </div>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                dati503020.percBisogni <= 50 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
              }`}>
                {dati503020.percBisogni <= 50 ? 'In target' : 'Sopra 50%'}
              </span>
            </div>
            <p className="text-xl font-bold text-white">{formatCurrency(dati503020.bisogniTot, nascondiDati)}</p>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/60 flex justify-between">
              <span>Target ideale:</span>
              <span className="font-semibold text-zinc-200">{formatCurrency(dati503020.targetBisogni, nascondiDati)}</span>
            </div>
          </div>

          {/* DESIDERI 30% */}
          <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-amber-400 font-bold">30% Desideri</p>
                <p className="text-[11px] text-zinc-500">Ristoranti, svago, shopping</p>
              </div>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                dati503020.percDesideri <= 30 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
              }`}>
                {dati503020.percDesideri <= 30 ? 'In target' : 'Sopra 30%'}
              </span>
            </div>
            <p className="text-xl font-bold text-white">{formatCurrency(dati503020.desideriTot, nascondiDati)}</p>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/60 flex justify-between">
              <span>Target ideale:</span>
              <span className="font-semibold text-zinc-200">{formatCurrency(dati503020.targetDesideri, nascondiDati)}</span>
            </div>
          </div>

          {/* RISPARMIO 20% */}
          <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-2xl p-4 space-y-2">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs text-emerald-400 font-bold">20% Risparmio</p>
                <p className="text-[11px] text-zinc-500">Investimenti, PAC & fondo</p>
              </div>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                dati503020.percRisparmio >= 20 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
              }`}>
                {dati503020.percRisparmio >= 20 ? 'Eccellente' : 'Migliorabile'}
              </span>
            </div>
            <p className="text-xl font-bold text-emerald-400">{formatCurrency(dati503020.risparmioTot, nascondiDati)}</p>
            <div className="text-[11px] text-zinc-400 pt-1 border-t border-zinc-800/60 flex justify-between">
              <span>Target ideale:</span>
              <span className="font-semibold text-zinc-200">{formatCurrency(dati503020.targetRisparmio, nascondiDati)}</span>
            </div>
          </div>
        </div>

        {/* INSIGHT SUGGERIMENTO FINANZIARIO */}
        <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300 flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 shrink-0 text-blue-400" />
          <span>
            {dati503020.percRisparmio >= 20
              ? `Stai destinando il ${dati503020.percRisparmio.toFixed(0)}% del tuo reddito al risparmio e agli investimenti, superando la soglia aurea del 20%.`
              : `Suggerimento: riducendo le uscite voluttuarie nei desideri puoi avvicinare il tuo tasso di risparmio all'obiettivo ottimale del 20%.`}
          </span>
        </div>
      </div>
    </div>
    </>
  );
}
