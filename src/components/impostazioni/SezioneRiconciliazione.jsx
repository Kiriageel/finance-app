// Impostazioni → Riconciliazione saldi: confronto con il saldo della banca
import { Database } from 'lucide-react';
import { formatCurrency } from '../../utils/format';

export function SezioneRiconciliazione({
  conti, invFinanziari, invFisici, transazioni
}) {
  return (
    <>
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-4 shadow-lg">
        <div>
          <h3 className="font-bold flex items-center gap-2 text-base">
            <Database className="w-5 h-5 text-indigo-400" />
            Diagnostica dati & riconciliazione saldi
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            Verifica l'integrità del database e la corrispondenza tra saldi dei conti e transazioni collegate.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">Conti</p>
            <p className="font-bold text-sm text-white mt-0.5">{conti.length}</p>
          </div>
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">Transazioni</p>
            <p className="font-bold text-sm text-white mt-0.5">{transazioni.length}</p>
          </div>
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">Collezione</p>
            <p className="font-bold text-sm text-white mt-0.5">{invFisici.length}</p>
          </div>
          <div className="p-3 bg-zinc-950 rounded-xl border border-zinc-800/80">
            <p className="text-zinc-500 text-[10px]">ETF & Titoli</p>
            <p className="font-bold text-sm text-white mt-0.5">{invFinanziari.length}</p>
          </div>
        </div>

        <div className="bg-zinc-950 border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 text-xs">
          {conti.map(c => {
            const movs = transazioni.filter(t => t.conto_id === c.id);
            const sommaMov = movs.reduce((s, t) => s + Number(t.importo || 0), 0);
            return (
              <div key={c.id} className="p-3 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-zinc-200">{c.nome}</p>
                  <p className="text-[10px] text-zinc-500">{movs.length} transazioni collegate</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-white">Saldo: {formatCurrency(c.saldo_iniziale)}</p>
                  <p className="text-[10px] text-zinc-400">Movimenti: {sommaMov >= 0 ? '+' : ''}{formatCurrency(sommaMov)}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
