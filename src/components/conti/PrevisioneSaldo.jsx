// Conti → Saldi: previsione del saldo a 30/60 giorni con entrate e uscite attese (utils/previsione.js)
import { useMemo, useState } from 'react';
import { TrendingUp, AlertTriangle, ShieldCheck } from 'lucide-react';
import { formatCurrency } from '../../utils/format';
import { prevediSaldo, stipendioAbituale, stipendiPrevisti, spesaQuotidiana, interessiPrevisti } from '../../utils/previsione';
import { leggiConfigBollette } from '../../utils/bollette';
import { configStipendio } from '../../utils/bustaPaga';
import { leggiConfigInteressi } from '../../utils/interessi';
import { useTassiBCE } from '../../utils/useTassiBCE';

const COLORI_VOCI = {
  stipendio: '#45DE9C', interessi: '#4FC7AC', giroconti: '#6AA2FF', automazioni: '#ABA9FF',
  bollette: '#F5D565', scadenze: '#D08CF7', quotidiane: '#FFB06B'
};

// Saldo giorno per giorno: SVG puro, il punto segna il giorno più basso. Solo decorativo: i numeri sono sotto.
function CurvaSaldo({ serie, giornoMinimo, rischio }) {
  const max = Math.max(...serie, 0);
  const min = Math.min(...serie, 0);
  const ampiezza = max - min || 1;
  const y = v => 4 + (1 - (v - min) / ampiezza) * 56;
  const x = i => (i / (serie.length - 1)) * 300;
  const linea = serie.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const colore = rischio ? '#FF7A6B' : '#ABA9FF';
  return (
    <div className="relative" aria-hidden="true">
      <svg viewBox="0 0 300 64" preserveAspectRatio="none" className="w-full h-16 block">
        <path d={`${linea}L300 ${y(0)}L0 ${y(0)}Z`} fill={colore} opacity="0.12" />
        <line x1="0" x2="300" y1={y(0)} y2={y(0)} stroke="#4A4F6A" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
        <path d={linea} fill="none" stroke={colore} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span
        className="absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full border-2 border-zinc-900"
        style={{ left: `${(giornoMinimo / (serie.length - 1)) * 100}%`, top: `${(y(serie[giornoMinimo]) / 64) * 100}%`, backgroundColor: colore }}
      />
    </div>
  );
}

export function PrevisioneSaldo({
  bollette, bustePaga, categorie, cointestati, conti, contoSelezionatoId, nascondiDati, orizzonteGiorni,
  pianiIrregolari, setContoSelezionatoId, setOrizzonteGiorni, speseRicorrenti, transazioni
}) {
  const [configInteressi] = useState(leggiConfigInteressi);
  const [configBollette] = useState(leggiConfigBollette);
  const serveBCE = Object.values(configInteressi).some(v => v?.attivo && v.tipo !== 'fisso');
  const tassi = useTassiBCE(serveBCE);

  // Parti che non dipendono dal conto scelto: si ricalcolano solo se cambiano i dati
  const entrate = useMemo(() => {
    const oggi = new Date();
    const stipendio = stipendioAbituale({ transazioni, categoriaId: configStipendio(configBollette, conti, categorie).categoria_id, oggi });
    return {
      stipendi: stipendiPrevisti({ stipendio, buste: bustePaga, oggi, giorni: orizzonteGiorni }),
      interessi: interessiPrevisti({
        config: configInteressi, conti, cointestati, transazioni, ricorrenti: speseRicorrenti, tassi: tassi || [], oggi, giorni: orizzonteGiorni
      })
    };
  }, [transazioni, configBollette, conti, categorie, bustePaga, orizzonteGiorni, configInteressi, cointestati, speseRicorrenti, tassi]);

  const spesaGiornaliera = useMemo(
    () => spesaQuotidiana({ transazioni, contoId: contoSelezionatoId === 'tutti' ? null : contoSelezionatoId, cointestati }),
    [transazioni, contoSelezionatoId, cointestati]
  );

  const p = useMemo(() => prevediSaldo({
    conti, contoId: contoSelezionatoId, ricorrenti: speseRicorrenti, piani: pianiIrregolari, bollette,
    contoBollette: configBollette.conto_id, ...entrate, spesaGiornaliera, giorni: orizzonteGiorni
  }), [conti, contoSelezionatoId, speseRicorrenti, pianiIrregolari, bollette, configBollette, entrate, spesaGiornaliera, orizzonteGiorni]);

  const fc = v => formatCurrency(v, nascondiDati);
  const segno = v => (v > 0 && !nascondiDati ? '+' : '');
  const giornoBasso = p.dataMinimo.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 md:p-6 space-y-4 shadow-xl">
      <div className="space-y-3">
        <div className="flex justify-between items-start gap-2">
          <div>
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-blue-400 shrink-0" />
              Previsione saldo
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">Entrate e uscite attese, più le spese di tutti i giorni</p>
          </div>
          <div className="flex bg-zinc-950 border border-zinc-800 p-0.5 rounded-xl text-xs font-semibold shrink-0">
            {[30, 60].map(g => (
              <button
                key={g}
                type="button"
                aria-pressed={orizzonteGiorni === g}
                onClick={() => setOrizzonteGiorni(g)}
                className={`px-3 min-h-[36px] rounded-lg transition ${orizzonteGiorni === g ? 'bg-blue-600 text-white' : 'text-zinc-400'}`}
              >
                {g} gg
              </button>
            ))}
          </div>
        </div>
        <select
          value={contoSelezionatoId}
          onChange={e => setContoSelezionatoId(e.target.value)}
          aria-label="Conto della previsione"
          className="w-full sm:w-auto bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-zinc-200"
        >
          <option value="tutti">Tutti i conti (liquidità complessiva)</option>
          {conti.map(c => <option key={c.id} value={c.id}>{c.nome} ({fc(c.saldo_iniziale)})</option>)}
        </select>
      </div>

      {!nascondiDati && <CurvaSaldo serie={p.serie} giornoMinimo={p.giornoMinimo} rischio={p.rischioScoperto} />}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="col-span-2 sm:col-span-1 p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80">
          <span className="text-[11px] text-zinc-400">Saldo di oggi</span>
          <p className="text-lg font-bold text-white mt-0.5">{fc(p.saldoPartenza)}</p>
        </div>
        <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80 min-w-0">
          <span className="text-[11px] text-zinc-400">Tra {orizzonteGiorni} giorni</span>
          <p className={`text-lg font-bold mt-0.5 ${p.deltaNetto >= 0 ? 'text-emerald-400' : 'text-zinc-100'}`}>{fc(p.saldoFinale)}</p>
          <span className="text-[11px] text-zinc-500">{segno(p.deltaNetto)}{fc(p.deltaNetto)}</span>
        </div>
        <div className="p-3.5 bg-zinc-950 rounded-2xl border border-zinc-800/80 min-w-0">
          <span className="text-[11px] text-zinc-400">Punto più basso</span>
          <p className={`text-lg font-bold mt-0.5 ${p.rischioScoperto ? 'text-red-400' : 'text-zinc-100'}`}>{fc(p.saldoMinimo)}</p>
          <span className="text-[11px] text-zinc-500">{p.giornoMinimo > 0 ? giornoBasso : 'Oggi'}</span>
        </div>
      </div>

      {p.voci.length > 0 && (
        <ul className="text-xs divide-y divide-zinc-800/60">
          {p.voci.map(v => (
            <li key={v.chiave} className="flex items-center justify-between gap-3 py-2">
              <span className="flex items-center gap-2 text-zinc-300 min-w-0">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORI_VOCI[v.chiave] }} />
                {v.nome}
              </span>
              <span className={`tabular-nums font-semibold whitespace-nowrap ${v.totale > 0 ? 'text-emerald-400' : 'text-zinc-100'}`}>{segno(v.totale)}{fc(v.totale)}</span>
            </li>
          ))}
        </ul>
      )}

      <div className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${p.rischioScoperto ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'}`}>
        {p.rischioScoperto ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <ShieldCheck className="w-4 h-4 shrink-0" />}
        <span>
          {p.rischioScoperto
            ? `Attenzione: il ${giornoBasso} il saldo potrebbe scendere a ${fc(p.saldoMinimo)}.`
            : `Il saldo dovrebbe restare positivo per i prossimi ${orizzonteGiorni} giorni.`}
        </span>
      </div>

      <p className="text-[11px] text-zinc-500">
        Le spese di tutti i giorni sono una stima dagli ultimi 90 giorni. Tredicesima e spese fuori dal comune non sono comprese.
        {entrate.stipendi.length === 0 && ' Nessuno stipendio atteso nel periodo.'}
        {p.daDefinire > 0 && ` ${p.daDefinire === 1 ? 'Una scadenza è senza importo e non è contata' : `${p.daDefinire} scadenze sono senza importo e non sono contate`}.`}
      </p>
    </div>
  );
}
