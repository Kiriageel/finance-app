// Riga sulla carta di un conto remunerato: interessi netti stimati per il mese in corso (utils/interessi.js)
import { useMemo, useState } from 'react';
import { formatCurrency } from '../../utils/format';
import { leggiConfigInteressi, stimaInteressiMese } from '../../utils/interessi';
import { useTassiBCE } from '../../utils/useTassiBCE';

export function StimaInteressi({ conto, transazioni, speseRicorrenti, nascondiDati }) {
  const [voce] = useState(() => leggiConfigInteressi()[conto.id]);
  const attivo = Boolean(voce?.attivo);
  const serveBCE = attivo && voce.tipo !== 'fisso';
  const tassi = useTassiBCE(serveBCE);

  const stima = useMemo(() => (attivo && (!serveBCE || tassi?.length)
    ? stimaInteressiMese({
      voce, contoId: conto.id, saldoAttuale: conto.saldo_iniziale, transazioni,
      ricorrenti: speseRicorrenti, tassi: tassi || []
    })
    : null), [attivo, serveBCE, tassi, voce, conto.id, conto.saldo_iniziale, transazioni, speseRicorrenti]);

  if (!attivo) return null;
  const mese = new Date().toLocaleDateString('it-IT', { month: 'long' });
  const inArrivo = serveBCE && tassi === null;
  return (
    <p className="text-xs font-medium mt-1">
      Interessi di {mese}: {stima ? `circa ${formatCurrency(stima.netto, nascondiDati)}` : inArrivo ? '…' : 'tasso non disponibile'}
    </p>
  );
}
