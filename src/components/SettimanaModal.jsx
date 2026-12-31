// Analisi → Riepilogo → La tua settimana (si apre anche toccando la notifica della domenica: /?settimana=1)
import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import Pannello from './Pannello';
import ManigliaFoglio from './ManigliaFoglio';
import BadgeCategoria from './BadgeCategoria';
import CommentoGemini from './CommentoGemini';
import { RigheScadenze } from './dashboard/ScadenzeHome';
import { formatCurrency } from '../utils/format';
import { leggiPiani } from '../utils/scadenzeIrregolari';
import { leggiBudget, leggiRiporto } from '../utils/budget';
import { contestoSettimana, generaCommentoSettimana, improntaSettimana, leggiCommentoSettimana } from '../utils/commentoSettimana';
import { calcolaSettimana, scadenzeVicine } from '../utils/settimana';

const giornoMese = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

export default function SettimanaModal({ transazioni, categorie, speseRicorrenti, bollette, nascondiDati, notify, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const settimana = useMemo(() => calcolaSettimana(transazioni, new Date()), [transazioni]);
  const inArrivo = useMemo(
    () => scadenzeVicine({ speseRicorrenti, piani: leggiPiani(), bollette, oggi: new Date() }),
    [speseRicorrenti, bollette]
  );
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);
  const { differenza } = settimana;
  const [salvato, setSalvato] = useState(() => leggiCommentoSettimana(settimana));

  function chiediCommento() {
    const contesto = contestoSettimana({ settimana, transazioni, budget: leggiBudget(), riporto: leggiRiporto() });
    const nomi = Object.fromEntries(categorie.map(c => [c.id, c.nome]));
    return generaCommentoSettimana({ settimana, contesto, inArrivo, nomi });
  }

  return (
    <Pannello onSfondo={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="La tua settimana"
        className="bg-zinc-900 border border-zinc-800 rounded-t-3xl md:rounded-3xl p-6 w-full max-w-md space-y-5 max-h-[92vh] overflow-y-auto overscroll-contain pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] md:pb-6 animate-in slide-in-from-bottom"
      >
        <ManigliaFoglio onClose={onClose} />
        <div className="flex justify-between items-center">
          <div>
            <h3 className="font-bold text-lg">La tua settimana</h3>
            <p className="text-xs text-zinc-400 mt-0.5">Dal {giornoMese(settimana.dal)} a oggi</p>
          </div>
          <button type="button" onClick={onClose} className="p-2.5 -m-2 rounded-xl hover:bg-zinc-800 text-zinc-400" aria-label="Chiudi"><X className="w-5 h-5" /></button>
        </div>

        <div>
          <p className="cifra text-[28px] leading-none font-medium whitespace-nowrap">{formatCurrency(settimana.speso, nascondiDati)}</p>
          {differenza !== null && (
            <p className={`text-[13px] mt-2 ${differenza > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {differenza === 0 ? 'Come i 7 giorni prima' : `${formatCurrency(Math.abs(differenza), nascondiDati)} in ${differenza > 0 ? 'più' : 'meno'} dei 7 giorni prima`}
            </p>
          )}
        </div>

        {settimana.categorie.length > 0 ? (
          <div className="divide-y divide-white/5">
            {settimana.categorie.map(({ id, totale }) => (
              <div key={id} className="py-2.5 flex items-center gap-3">
                <BadgeCategoria categoria={mappaCat[id]} dimensione="piccolo" />
                <span className="flex-1 min-w-0 text-[15px] truncate">{mappaCat[id]?.nome || 'Senza nome'}</span>
                <span className="cifra text-[15px] font-medium whitespace-nowrap">{formatCurrency(totale, nascondiDati)}</span>
              </div>
            ))}
          </div>
        ) : <p className="text-sm text-zinc-400">Nessuna spesa negli ultimi 7 giorni.</p>}

        <div className="pt-4 border-t border-white/[0.08]">
          <h4 className="text-[15px] font-medium">Prossimi 7 giorni</h4>
          {inArrivo.length > 0
            ? <RigheScadenze scadenze={inArrivo} mappaCat={mappaCat} nascondiDati={nascondiDati} />
            : <p className="text-sm text-zinc-400 mt-1">Nessuna scadenza.</p>}
        </div>

        {(settimana.speso > 0 || salvato) && (
          <CommentoGemini
            salvato={salvato}
            superato={Boolean(salvato) && salvato.impronta !== improntaSettimana(settimana)}
            avvisoSuperato={salvato && salvato.al !== settimana.al
              ? `Riguarda i 7 giorni fino al ${giornoMese(salvato.al)}: aggiornalo.`
              : 'Dopo questo commento le spese sono cambiate: aggiornalo.'}
            invito="Gemini confronta la settimana con le tue abitudini e i budget, e ti dice cosa tenere d'occhio."
            genera={chiediCommento}
            onGenerato={setSalvato}
            notify={notify}
          />
        )}
      </div>
    </Pannello>
  );
}
