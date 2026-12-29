// Conti → Mutuo: piano, rimborso anticipato, detrazione 730, mutuo contro PAC
import { useMemo } from 'react';
import { Home, Calculator } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { rateScaduteDalla } from '../../utils/date';
import DivisioneMutuoCard from '../DivisioneMutuoCard';
import VersamentoCapitaleDivisione from '../VersamentoCapitaleDivisione';
import Detrazione730Banner from '../Detrazione730Banner';
import MutuoVsPacCard from '../MutuoVsPacCard';

export function VistaMutuo({
  abbattimento, chiVersa, cointestati, divisioneMutuo, mutuoConfig, nascondiDati, opzioneRiduzione,
  quotaDetrazione, salvaConfigMutuo, setAbbattimento, setChiVersa, setDivisioneMutuo,
  setOpzioneRiduzione, speseRicorrenti
}) {
  // Calcolo matematico piano di ammortamento alla francese a partire dalla data di stipula
  const calcoloMutuo = useMemo(() => {
    const capIniziale = parseFloat(mutuoConfig.capitaleIniziale) || 140000;
    const tan = parseFloat(mutuoConfig.tan) || 2.83;
    const R = parseFloat(mutuoConfig.rataAttuale) || 567.50;
    const anniIniziali = parseFloat(mutuoConfig.durataAnni) || 30;
    const totRateIniziali = Math.round(anniIniziali * 12);
    const E = parseFloat(abbattimento) || 0;

    if (capIniziale <= 0 || tan <= 0 || R <= 0) return null;

    const i = (tan / 100) / 12; // tasso mensile

    // Calcolo mesi trascorsi dalla stipula reale a oggi
    const dataInizio = new Date(mutuoConfig.dataStipula || '2025-04-28');
    const oggi = new Date();
    // Rate già scadute (conta anche il giorno: prima del giorno della rata quella del mese non è pagata)
    const mesiTrascorsi = rateScaduteDalla(dataInizio, oggi);

    // Calcolo ammortamento storico mese per mese
    let debito = capIniziale;
    let capitaleGiaRimborsato = 0;
    let interessiGiaPagati = 0;

    for (let m = 1; m <= mesiTrascorsi; m++) {
      const quotaInteressi = debito * i;
      const quotaCapitale = Math.max(0, R - quotaInteressi);
      debito -= quotaCapitale;
      interessiGiaPagati += quotaInteressi;
      capitaleGiaRimborsato += quotaCapitale;
      if (debito <= 0) break;
    }

    const debitoResiduoOggi = Math.max(0, debito);
    const rateRimanentiAttuali = Math.max(1, totRateIniziali - mesiTrascorsi);
    const anniRimanentiAttuali = (rateRimanentiAttuali / 12).toFixed(1).replace('.', ',');
    const interessiFuturiAttuali = Math.max(0, (rateRimanentiAttuali * R) - debitoResiduoOggi);

    if (E <= 0 || E >= debitoResiduoOggi) {
      return {
        capIniziale,
        mesiTrascorsi,
        rateRimanentiAttuali,
        anniRimanentiAttuali,
        capitaleGiaRimborsato: Math.round(capitaleGiaRimborsato),
        interessiGiaPagati: Math.round(interessiGiaPagati),
        debitoResiduoOggi: Math.round(debitoResiduoOggi),
        interessiFuturiAttuali: Math.round(interessiFuturiAttuali),
        simulazioneAttiva: false
      };
    }

    const D_nuovo = debitoResiduoOggi - E;

    // Opzione 1: Riduci Durata (rata invariata R)
    // Se la rata non copre nemmeno gli interessi la formula darebbe NaN: niente simulazione
    if (R <= i * D_nuovo) {
      return {
        capIniziale,
        mesiTrascorsi,
        rateRimanentiAttuali,
        anniRimanentiAttuali,
        capitaleGiaRimborsato: Math.round(capitaleGiaRimborsato),
        interessiGiaPagati: Math.round(interessiGiaPagati),
        debitoResiduoOggi: Math.round(debitoResiduoOggi),
        interessiFuturiAttuali: Math.round(interessiFuturiAttuali),
        simulazioneAttiva: false,
        rataInsufficiente: true
      };
    }
    const n_nuovo = -Math.log(1 - (i * D_nuovo) / R) / Math.log(1 + i);
    const rateRisparmiate = Math.max(0, Math.round(rateRimanentiAttuali - n_nuovo));
    const anniRisparmiati = (rateRisparmiate / 12).toFixed(1).replace('.', ',');
    const interessiFuturiNuoviDurata = Math.max(0, (n_nuovo * R) - D_nuovo);
    const interessiRisparmiatiDurata = Math.max(0, Math.round(interessiFuturiAttuali - interessiFuturiNuoviDurata));

    // Opzione 2: Riduci Rata Mensile (durata invariata)
    const R_nuova = D_nuovo * (i / (1 - Math.pow(1 + i, -rateRimanentiAttuali)));
    const risparmioRataMensile = Math.max(0, Math.round((R - R_nuova) * 100) / 100);
    const interessiFuturiNuoviRata = Math.max(0, (rateRimanentiAttuali * R_nuova) - D_nuovo);
    const interessiRisparmiatiRata = Math.max(0, Math.round(interessiFuturiAttuali - interessiFuturiNuoviRata));

    return {
      capIniziale,
      mesiTrascorsi,
      rateRimanentiAttuali,
      anniRimanentiAttuali,
      capitaleGiaRimborsato: Math.round(capitaleGiaRimborsato),
      interessiGiaPagati: Math.round(interessiGiaPagati),
      debitoResiduoOggi: Math.round(debitoResiduoOggi),
      interessiFuturiAttuali: Math.round(interessiFuturiAttuali),
      simulazioneAttiva: true,
      rateRisparmiate,
      anniRisparmiati,
      interessiRisparmiatiDurata,
      R_nuova: R_nuova.toFixed(2),
      risparmioRataMensile,
      interessiRisparmiatiRata
    };
  }, [mutuoConfig, abbattimento]);

  return (
    <>
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-5 shadow-xl animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-3">
        <div>
          <h3 className="font-bold text-lg text-white flex items-center gap-2">
            <Home className="w-5 h-5 shrink-0 text-amber-400" />
            Calcolatore rimborso anticipato mutuo
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Valuta il risparmio reale in interessi bancari e anni di debito con un abbattimento straordinario
          </p>
        </div>
      </div>

      {/* DIVISIONE CON IL/LA PARTNER (quote diverse, rata intera a chi resta) */}
      <DivisioneMutuoCard
        mutuoConfig={mutuoConfig}
        nomePartnerSuggerito={Object.values(cointestati).find(c => c.partner)?.partner || ''}
        nascondiDati={nascondiDati}
        onCambia={setDivisioneMutuo}
      />

      {/* RIEPILOGO STATO ATTUALE DEL MUTUO */}
      {calcoloMutuo && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-500 font-bold">Debito residuo oggi</span>
            <p className="text-base font-extrabold text-white mt-0.5">{formatCurrency(calcoloMutuo.debitoResiduoOggi, nascondiDati)}</p>
            <span className="text-[11px] text-zinc-500">Iniziale: {formatCurrency(calcoloMutuo.capIniziale, nascondiDati)}</span>
          </div>
          <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-500 font-bold">Durata residua</span>
            <p className="text-base font-extrabold text-amber-400 mt-0.5">~{calcoloMutuo.anniRimanentiAttuali} anni</p>
            <span className="text-[11px] text-zinc-500">{calcoloMutuo.rateRimanentiAttuali} rate rimaste</span>
          </div>
          <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-500 font-bold">Capitale restituito</span>
            <p className="text-base font-extrabold text-emerald-400 mt-0.5">{formatCurrency(calcoloMutuo.capitaleGiaRimborsato, nascondiDati)}</p>
            <span className="text-[11px] text-zinc-500">{calcoloMutuo.mesiTrascorsi} rate già pagate</span>
          </div>
          <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
            <span className="text-[11px] text-zinc-500 font-bold">Interessi già versati</span>
            <p className="text-base font-extrabold text-zinc-300 mt-0.5">{formatCurrency(calcoloMutuo.interessiGiaPagati, nascondiDati)}</p>
            <span className="text-[11px] text-zinc-500">Alla banca</span>
          </div>
        </div>
      )}

      {/* RIMBORSO 730 STIMATO SUGLI INTERESSI DELL'ANNO */}
      <Detrazione730Banner
        mutuoConfig={mutuoConfig}
        quota={quotaDetrazione}
        onQuota={q => salvaConfigMutuo('quotaDetrazione', q)}
        nascondiDati={nascondiDati}
      />

      {/* PARAMETRI MUTUO CONFIGURABILI (Capitale, Data stipula, Durata, Tasso, Rata) */}
      <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-2xl space-y-3 overflow-hidden">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-zinc-300 block">
            Dati del contratto di mutuo
          </span>
          <span className="text-[11px] text-zinc-500">I dati si aggiornano automaticamente</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 overflow-hidden">
          <div className="min-w-0 overflow-hidden">
            <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Capitale iniziale finanziato (€)</label>
            <input
              type="text"
              value={mutuoConfig.capitaleIniziale || '140000'}
              onChange={e => salvaConfigMutuo('capitaleIniziale', e.target.value)}
              className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="min-w-0 overflow-hidden">
            <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Data di stipula alla firma</label>
            <input
              type="date"
              value={mutuoConfig.dataStipula || '2025-04-28'}
              onChange={e => salvaConfigMutuo('dataStipula', e.target.value)}
              className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="min-w-0 overflow-hidden">
            <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Rata mensile attuale (€)</label>
            <input
              type="text"
              value={mutuoConfig.rataAttuale || '567.50'}
              onChange={e => salvaConfigMutuo('rataAttuale', e.target.value)}
              className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="min-w-0 overflow-hidden">
            <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Durata iniziale alla firma (anni)</label>
            <input
              type="text"
              value={mutuoConfig.durataAnni || '30'}
              onChange={e => salvaConfigMutuo('durataAnni', e.target.value)}
              className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="min-w-0 sm:col-span-2 md:col-span-1 overflow-hidden">
            <label className="text-[11px] text-zinc-400 block mb-1 font-medium">Tasso di interesse (% TAN/TAEG)</label>
            <input
              type="text"
              value={mutuoConfig.tan || '2.83'}
              onChange={e => salvaConfigMutuo('tan', e.target.value)}
              className="w-full min-w-0 max-w-full box-border bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>
      </div>

      {/* SIMULAZIONE ABBATTIMENTO STRAORDINARIO */}
      <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-blue-400" />
              Quota straordinaria da versare
            </span>
            <p className="text-[11px] text-zinc-500 mt-0.5">Seleziona o digita quanto vorresti estinguere</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[1000, 5000, 10000, 50000].map(val => (
              <button
                key={val}
                type="button"
                onClick={() => setAbbattimento(String(val))}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  abbattimento === String(val) ? 'bg-blue-600 text-white' : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white'
                }`}
              >
                +{val / 1000}k€
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <input
            type="text"
            value={abbattimento}
            onChange={e => setAbbattimento(e.target.value)}
            placeholder="es. 5000"
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-blue-500"
          />

          {/* Selettore Opzione: Riduci Durata vs Riduci Rata */}
          <div className="grid grid-cols-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setOpzioneRiduzione('durata')}
              className={`py-1.5 rounded-lg transition ${opzioneRiduzione === 'durata' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
            >
              Riduci gli anni
            </button>
            <button
              type="button"
              onClick={() => setOpzioneRiduzione('rata')}
              className={`py-1.5 rounded-lg transition ${opzioneRiduzione === 'rata' ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'}`}
            >
              Riduci rata mensile
            </button>
          </div>
        </div>

        {calcoloMutuo?.rataInsufficiente && (
          <p className="text-xs text-amber-400">
            La rata indicata non copre gli interessi mensili: controlla rata e tasso nei dati del contratto.
          </p>
        )}

        {/* RISULTATO SIMULAZIONE */}
        {calcoloMutuo && calcoloMutuo.simulazioneAttiva && (
          <div className="pt-2 border-t border-zinc-800/80 space-y-3">
            {opzioneRiduzione === 'durata' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl">
                  <span className="text-[11px] font-bold text-emerald-400">Interessi risparmiati alla banca</span>
                  <p className="text-2xl font-black text-emerald-300 mt-0.5">
                    {formatCurrency(calcoloMutuo.interessiRisparmiatiDurata, nascondiDati)}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">Interessi che non dovrai mai più pagare</p>
                </div>

                <div className="p-3.5 bg-blue-500/10 border border-blue-500/25 rounded-2xl">
                  <span className="text-[11px] font-bold text-blue-400">Tempo risparmiato</span>
                  <p className="text-2xl font-black text-blue-300 mt-0.5">
                    {calcoloMutuo.anniRisparmiati} anni
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Finisci di pagare {calcoloMutuo.rateRisparmiate} mesi prima
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 rounded-2xl">
                  <span className="text-[11px] font-bold text-emerald-400">Nuova rata mensile più leggera</span>
                  <p className="text-2xl font-black text-emerald-300 mt-0.5">
                    {calcoloMutuo.R_nuova} € / mese
                  </p>
                  <p className="text-[11px] text-emerald-400 font-semibold mt-1">
                    Risparmi {calcoloMutuo.risparmioRataMensile} € ogni singolo mese!
                  </p>
                </div>

                <div className="p-3.5 bg-blue-500/10 border border-blue-500/25 rounded-2xl">
                  <span className="text-[11px] font-bold text-blue-400">Interessi totali risparmiati</span>
                  <p className="text-2xl font-black text-blue-300 mt-0.5">
                    {formatCurrency(calcoloMutuo.interessiRisparmiatiRata, nascondiDati)}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-1">Mantenendo la scadenza invariata</p>
                </div>
              </div>
            )}

            {/* Mutuo diviso: effetto del versamento sulle quote di ciascuno */}
            {divisioneMutuo?.attiva && (
              <VersamentoCapitaleDivisione
                divisione={divisioneMutuo}
                rataIntera={parseFloat(String(mutuoConfig.rataAttuale ?? '').replace(',', '.')) || 567.5}
                importo={parseFloat(String(abbattimento).replace(',', '.')) || 0}
                opzione={opzioneRiduzione}
                interessiRisparmiati={opzioneRiduzione === 'durata' ? calcoloMutuo.interessiRisparmiatiDurata : calcoloMutuo.interessiRisparmiatiRata}
                rataNuova={Number(calcoloMutuo.R_nuova)}
                chiVersa={chiVersa}
                onChiVersa={setChiVersa}
                nascondiDati={nascondiDati}
              />
            )}
          </div>
        )}
      </div>

      {/* CONVIENE IL PAC O ANTICIPARE IL MUTUO? */}
      <MutuoVsPacCard
        calcoloMutuo={calcoloMutuo}
        mutuoConfig={mutuoConfig}
        divisioneMutuo={divisioneMutuo}
        speseRicorrenti={speseRicorrenti}
        quotaDetrazione={quotaDetrazione}
        nascondiDati={nascondiDati}
      />
    </div>
    </>
  );
}
