// Icona di una categoria nel suo riquadro colorato: la stessa della griglia di scelta e delle righe dei
// movimenti, così una categoria si riconosce a colpo d'occhio in tutta l'app.
import { iconaCategoria, coloreCategoria, sfondoTenue } from '../utils/aspetto';

const DIMENSIONI = {
  piccolo: { box: 'w-6 h-6 rounded-md', icona: 'w-3.5 h-3.5' },
  medio: { box: 'w-8 h-8 rounded-lg', icona: 'w-4 h-4' }
};

export default function BadgeCategoria({ categoria, dimensione = 'medio' }) {
  const Icona = iconaCategoria(categoria);
  const colore = coloreCategoria(categoria);
  const d = DIMENSIONI[dimensione] || DIMENSIONI.medio;
  return (
    <span className={`${d.box} flex items-center justify-center shrink-0`} style={{ backgroundColor: sfondoTenue(colore, 0.16) }} aria-hidden="true">
      <Icona className={d.icona} style={{ color: colore }} />
    </span>
  );
}
