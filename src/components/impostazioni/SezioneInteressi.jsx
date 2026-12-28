// Impostazioni → Interessi sui conti: accredito automatico mensile (tasso BCE o fisso), calcoli in utils/interessi.js
import { useEffect, useMemo, useState } from 'react';
import { Percent } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import SelettoreCategoria from '../SelettoreCategoria';
import { assertOk, parseDecimal } from '../../utils/db';
import { formatCurrency } from '../../utils/format';
import { meseCorrenteYM } from '../../utils/date';
import { salvaImpostazione } from '../../utils/impostazioni';
import { leggiCointestati } from '../../utils/cointestato';
import { giornoISO } from '../../utils/cruscotto';
import { CHIAVE_INTERESSI, leggiConfigInteressi, tassiBCERecenti, calcolaInteressi, stimaInteressiMese } from '../../utils/interessi';

const percento = v => `${Number(v).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

export function SezioneInteressi({ conti, categorie, transazioni, speseRicorrenti = [], onRefresh, notify }) {
  const [config, setConfig] = useState(leggiConfigInteressi);
  const [tassi, setTassi] = useState(null); // null = in arrivo, [] = BCE non raggiungibile
  const [creazione, setCreazione] = useState(false);
  const cointestati = useMemo(() => leggiCointestati(), []);
  const contiPersonali = conti.filter(c => !cointestati[c.id]);
  const entrate = categorie.filter(c => c.is_entrata);
  const oggi = new Date();

  useEffect(() => {
    let attivo = true;
    tassiBCERecenti().then(t => attivo && setTassi(t), () => attivo && setTassi([]));
    return () => { attivo = false; };
  }, []);

  // Riparte sempre dalla configurazione salvata: nel frattempo App può aver aggiornato ultimoMese
  function salva(contoId, modifiche) {
    const attuale = leggiConfigInteressi();
    const nuova = { ...attuale, [contoId]: { ...attuale[contoId], ...modifiche } };
    salvaImpostazione(CHIAVE_INTERESSI, JSON.stringify(nuova));
    setConfig(nuova);
  }

  async function attiva(conto) {
    const voce = config[conto.id] || {};
    let categoriaId = entrate.some(c => c.id === voce.categoria_id) ? voce.categoria_id : entrate.find(c => /interess/i.test(c.nome))?.id;
    if (!categoriaId) {
      setCreazione(true);
      try {
        const nuova = assertOk(await supabase.from('categorie')
          .insert({ nome: 'Interessi', is_entrata: true, icona: 'arrow.down.circle.fill', colore_hex: '#45DE9C' })
          .select().single());
        categoriaId = nuova.id;
        onRefresh();
      } catch (err) {
        notify(err.message, 'error');
        return;
      } finally {
        setCreazione(false);
      }
    }
    // Riattivando si riparte dal mese in corso: i mesi in pausa non vengono recuperati
    salva(conto.id, {
      attivo: true, tipo: voce.tipo || 'bce', tasso: voce.tasso || '', ritenuta: voce.ritenuta !== false,
      categoria_id: categoriaId, dalMese: meseCorrenteYM()
    });
    notify(`Interessi attivi su ${conto.nome}: primo accredito il mese prossimo.`);
  }

  const tassoBCE = tassi?.length ? tassi.filter(t => t.dal <= giornoISO(oggi)).at(-1)?.tasso : null;
  const nomeMese = oggi.toLocaleDateString('it-IT', { month: 'long' });
  const accredito = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 1).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
      <div>
        <h3 className="font-bold flex items-center gap-2 text-base">
          <Percent className="w-5 h-5 text-emerald-400" />
          Interessi sui conti
        </h3>
        <p className="text-xs text-zinc-400 mt-1">
          Il primo del mese l'app registra gli interessi maturati ogni giorno sul saldo del mese precedente.
          {tassoBCE != null && <> Tasso BCE di oggi: <span className="text-zinc-200 font-semibold">{percento(tassoBCE)}</span>.</>}
        </p>
      </div>

      <div className="space-y-3">
        {contiPersonali.map(conto => {
          const voce = config[conto.id];
          const attivo = Boolean(voce?.attivo);
          const maturato = attivo && (voce.tipo === 'fisso' || tassi?.length)
            ? calcolaInteressi({
              voce, contoId: conto.id, saldoAttuale: conto.saldo_iniziale, transazioni,
              ym: meseCorrenteYM(oggi), tassi: tassi || [], finoA: giornoISO(oggi)
            })
            : null;
          const stima = maturato && stimaInteressiMese({
            voce, contoId: conto.id, saldoAttuale: conto.saldo_iniziale, transazioni,
            ricorrenti: speseRicorrenti, tassi: tassi || [], oggi
          });
          return (
            <div key={conto.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 space-y-3">
              <label className="flex items-center gap-3 min-h-[40px] cursor-pointer">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-zinc-200 truncate">{conto.nome}</span>
                  <span className="block text-xs text-zinc-500">{formatCurrency(conto.saldo_iniziale)}</span>
                </span>
                <input
                  type="checkbox"
                  checked={attivo}
                  disabled={creazione}
                  onChange={e => (e.target.checked ? attiva(conto) : salva(conto.id, { attivo: false }))}
                  className="w-5 h-5 accent-blue-600 shrink-0"
                  aria-label={`Accredito automatico degli interessi su ${conto.nome}`}
                />
              </label>

              {attivo && (
                <div className="space-y-3 pt-3 border-t border-zinc-800/80">
                  <div className="flex gap-2">
                    {[['bce', 'Tasso BCE'], ['fisso', 'Tasso fisso']].map(([tipo, nome]) => (
                      <button
                        key={tipo}
                        type="button"
                        aria-pressed={voce.tipo === tipo}
                        onClick={() => salva(conto.id, { tipo })}
                        className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${voce.tipo === tipo ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}
                      >
                        {nome}
                      </button>
                    ))}
                  </div>
                  {voce.tipo === 'fisso' && (
                    <label className="block text-xs text-zinc-400">
                      Tasso annuo lordo (%)
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="es. 2,50"
                        defaultValue={voce.tasso ? String(voce.tasso).replace('.', ',') : ''}
                        onBlur={e => salva(conto.id, { tasso: parseDecimal(e.target.value) || '' })}
                        className="mt-1 w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white"
                      />
                    </label>
                  )}
                  <label className="flex items-center gap-3 min-h-[40px] cursor-pointer">
                    <span className="flex-1 text-xs text-zinc-300">
                      Togli la ritenuta del 26%
                      <span className="block text-zinc-500">Spegnila se la banca ti accredita l'importo lordo.</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={voce.ritenuta !== false}
                      onChange={e => salva(conto.id, { ritenuta: e.target.checked })}
                      className="w-5 h-5 accent-blue-600 shrink-0"
                    />
                  </label>
                  <SelettoreCategoria
                    categorie={entrate}
                    valore={voce.categoria_id}
                    onChange={id => salva(conto.id, { categoria_id: id })}
                    titolo="Categoria degli interessi"
                  />
                  {maturato ? (
                    <p className="text-xs text-zinc-400">
                      {stima && (
                        <span className="block text-sm text-zinc-200 mb-1">
                          Stima di {nomeMese}: <span className="text-emerald-400 font-semibold">{formatCurrency(stima.netto)}</span>
                          {stima.ritenuta > 0 && ` netti (${formatCurrency(stima.lordo)} lordi)`}
                        </span>
                      )}
                      Maturato finora questo mese: <span className="text-emerald-400 font-semibold">{formatCurrency(maturato.netto)}</span>
                      {maturato.ritenuta > 0 && ` netti (${formatCurrency(maturato.lordo)} lordi)`}, su una giacenza media di {formatCurrency(maturato.giacenzaMedia)}. Accredito il {accredito}.
                    </p>
                  ) : (
                    <p className="text-xs text-zinc-500">
                      {voce.tipo === 'fisso' ? 'Inserisci il tasso per vedere la stima.' : tassi === null ? 'Leggo il tasso della BCE…' : 'Tasso BCE non raggiungibile ora: l\'accredito riprova da solo.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-500">
        La stima del mese usa il saldo di oggi, le automazioni ancora previste e il tasso attuale: cambia se fai altri movimenti. L'importo può differire di qualche centesimo da quello della banca: in quel caso tocca il movimento e correggilo. Se modifichi il saldo di un conto a mano, i giorni passati del mese usano il saldo corretto.
        {contiPersonali.length < conti.length && ' I conti cointestati sono esclusi.'}
      </p>
    </div>
  );
}
