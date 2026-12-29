// Home → obiettivi: card con anello e striscia del loro colore
import { COLORI_OBIETTIVI } from '../../utils/aspetto';
import { leggiDateObiettivi, pianoObiettivo } from '../../utils/obiettivi';
import { formatEuroIntero, Anello } from '../dashboard/GraficiHome';

export function ObiettiviHome({
  nascondiDati, obiettivi
}) {
  const date = leggiDateObiettivi();
  return (
    <>
    <div className="pt-3">
      <div className="flex items-center justify-between mb-2 px-1">
        <h3 className="text-[17px] font-medium">Obiettivi</h3>
      </div>
      <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-4 px-4 lg:mx-0 lg:px-0 snap-x">
        {obiettivi.map((o, i) => {
          const target = Number(o.importo_target) || 0;
          const attuale = Number(o.importo_attuale) || 0;
          const perc = target > 0 ? Math.min(100, (attuale / target) * 100) : 0;
          const colore = COLORI_OBIETTIVI[i % COLORI_OBIETTIVI.length];
          const alMese = date[o.id] ? pianoObiettivo({ obiettivo: o, data: date[o.id] }).alMese : null;
          return (
            <div key={o.id} className="relative overflow-hidden shrink-0 w-40 rounded-2xl p-4 bg-zinc-900 border border-white/[0.08] snap-start">
              <span className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: colore }} aria-hidden="true" />
              <Anello perc={perc} colore={colore} />
              <p className="text-sm font-medium leading-snug mt-3 line-clamp-2">{o.nome}</p>
              <p className="text-xs text-zinc-500 mt-1 cifra whitespace-nowrap">
                {formatEuroIntero(attuale, nascondiDati)} di {formatEuroIntero(target, nascondiDati)}
              </p>
              {alMese && <p className="text-xs text-zinc-300 mt-0.5 whitespace-nowrap">Servono {formatEuroIntero(alMese, nascondiDati)} al mese</p>}
            </div>
          );
        })}
      </div>
    </div>
    </>
  );
}
