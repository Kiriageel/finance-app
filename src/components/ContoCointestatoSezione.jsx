// Sezione "Cointestato" del tab Conti: quali conti sono condivisi (e la tua quota), riepilogo dei
// versamenti di ciascuno, spese di casa per categoria e registrazione dei versamenti del/della partner.
// Logica pura in utils/cointestato.js; le scritture di denaro passano da registraOAccoda.
import React, { useEffect, useMemo, useState } from 'react';
import { Users, ShieldCheck, AlertTriangle, Plus, Info, Check } from 'lucide-react';
import { formatCurrency } from '../utils/format';
import { parseDecimal } from '../utils/db';
import { registraOAccoda } from '../utils/operazioni';
import { salvaImpostazione } from '../utils/impostazioni';
import {
  CHIAVE_COINTESTATI, leggiCointestati, riepilogoCointestato, notaVersamentoPartner, isEntrataPartner, mensilitaCoperte
} from '../utils/cointestato';
import BadgeCategoria from './BadgeCategoria';

const oggiYMD = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const BOZZA_VUOTA = { attivo: false, quota: '50', partner: '', mensile: '500', dalMese: '' };

const nomeMeseYM = v => {
  if (!v) return '—';
  const [a, m] = v.split('-').map(Number);
  return new Date(a, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
};

const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];

/**
 * Primo mese dovuto ('AAAA-MM' o '' = automatico) con due menu mese/anno: <input type="month">
 * non esiste in Firefox e Safari desktop (diventa testo libero e il valore andava perso).
 */
function SelettoreMese({ valore, onChange }) {
  const [anno, mese] = valore ? valore.split('-') : ['', ''];
  const annoCorrente = new Date().getFullYear();
  const anni = [];
  for (let a = annoCorrente + 1; a >= annoCorrente - 10; a--) anni.push(String(a));
  if (anno && !anni.includes(anno)) anni.push(anno);
  const classe = 'min-w-0 bg-zinc-950 border border-zinc-800 rounded-xl px-2 py-2 text-sm text-white';
  return (
    <div className="col-span-2 text-[11px] text-zinc-400 space-y-1">
      <span>Primo mese dovuto</span>
      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="Mese"
          value={mese}
          onChange={e => onChange(e.target.value ? `${anno || annoCorrente}-${e.target.value}` : '')}
          className={classe}
        >
          <option value="">Automatico</option>
          {MESI.map((nome, i) => <option key={nome} value={String(i + 1).padStart(2, '0')}>{nome}</option>)}
        </select>
        <select
          aria-label="Anno"
          value={anno}
          disabled={!mese}
          onChange={e => onChange(`${e.target.value}-${mese}`)}
          className={`${classe} disabled:opacity-40`}
        >
          {!anno && <option value="">—</option>}
          {anni.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>
    </div>
  );
}

/** Riga "Coperto fino a …" con l'anticipo o i mesi mancanti rispetto al mese corrente. */
function Copertura({ c, nascondiDati }) {
  if (!c) return null;
  const { anticipo } = c;
  const stato = anticipo > 0
    ? { testo: `+${anticipo} ${anticipo === 1 ? 'mese' : 'mesi'} in anticipo`, colore: 'text-emerald-400' }
    : anticipo === 0
      ? { testo: 'in pari', colore: 'text-emerald-400' }
      : { testo: `${-anticipo === 1 ? 'manca 1 mese' : `mancano ${-anticipo} mesi`}`, colore: 'text-amber-400' };
  return (
    <div className="mt-1.5 pt-1.5 border-t border-zinc-800/80 space-y-0.5">
      <p className="text-[10px] text-zinc-400">Coperto fino a <span className="text-white font-semibold capitalize">{nomeMeseYM(c.ultimoMese)}</span></p>
      <p className={`text-[10px] font-semibold ${stato.colore}`}>{stato.testo}</p>
      {c.resto > 0 && <p className="text-[10px] text-zinc-500">+{formatCurrency(c.resto, nascondiDati)} verso il mese dopo</p>}
    </div>
  );
}

export default function ContoCointestatoSezione({
  conti, transazioni, categorie, cointestati, onCambiaCointestati, nascondiDati, onPatch, notify
}) {
  // Bozza dei campi (stringhe mentre si scrive); si salva solo ciò che è valido
  const [bozza, setBozza] = useState(() => {
    const b = {};
    for (const c of conti) {
      const v = cointestati[c.id];
      b[c.id] = { ...BOZZA_VUOTA, attivo: !!v, quota: v ? String(v.quota) : '50', partner: v?.partner || '', mensile: String(v?.mensile ?? 500), dalMese: v?.dalMese || '' };
    }
    return b;
  });

  // Salvataggio automatico a ogni modifica: conferma visibile per 2 s
  const [salvato, setSalvato] = useState(0);
  useEffect(() => {
    if (!salvato) return undefined;
    const t = setTimeout(() => setSalvato(0), 2000);
    return () => clearTimeout(t);
  }, [salvato]);

  function aggiorna(contoId, campo, valore) {
    const next = { ...bozza, [contoId]: { ...(bozza[contoId] || BOZZA_VUOTA), [campo]: valore } };
    setBozza(next);
    const daSalvare = {};
    for (const [id, v] of Object.entries(next)) {
      const quota = parseDecimal(v.quota);
      if (!(v.attivo && quota > 0 && quota < 100)) continue;
      const voce = { quota, partner: v.partner.trim() };
      const mensile = parseDecimal(v.mensile);
      if (mensile > 0) voce.mensile = mensile;
      if (/^\d{4}-\d{2}$/.test(v.dalMese)) voce.dalMese = v.dalMese;
      daSalvare[id] = voce;
    }
    salvaImpostazione(CHIAVE_COINTESTATI, Object.keys(daSalvare).length ? JSON.stringify(daSalvare) : null);
    onCambiaCointestati(leggiCointestati());
    setSalvato(Date.now());
  }

  const contiCointestati = conti.filter(c => cointestati[c.id]);

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-4 shadow-xl">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-lg text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-pink-400" />
              Conti cointestati
            </h3>
            {salvato > 0 && (
              <span className="text-[11px] text-emerald-400 flex items-center gap-1 animate-in fade-in" role="status">
                <Check className="w-3.5 h-3.5" /> Salvato
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">
            Patrimonio, liquidità, statistiche, budget e report contano solo la tua quota di questi conti.
            Saldi e lista movimenti restano quelli reali. Le modifiche si salvano da sole.
          </p>
        </div>

        {conti.length === 0 ? (
          <p className="text-sm text-zinc-500">Nessun conto presente.</p>
        ) : (
          <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-2xl">
            {conti.map(c => {
              const v = bozza[c.id] || BOZZA_VUOTA;
              const quotaNum = parseDecimal(v.quota);
              const quotaNonValida = v.attivo && !(quotaNum > 0 && quotaNum < 100);
              return (
                <div key={c.id} className="p-3 space-y-2.5">
                  <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                    <span className="font-semibold text-sm">{c.nome}</span>
                    <span className="flex items-center gap-2 text-xs text-zinc-400">
                      Cointestato
                      <input
                        type="checkbox"
                        checked={v.attivo}
                        onChange={e => aggiorna(c.id, 'attivo', e.target.checked)}
                        className="w-5 h-5 accent-pink-500"
                      />
                    </span>
                  </label>
                  {v.attivo && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[11px] text-zinc-400 space-y-1">
                        <span>La tua quota (%)</span>
                        <input
                          inputMode="decimal"
                          value={v.quota}
                          onChange={e => aggiorna(c.id, 'quota', e.target.value)}
                          className={`w-full bg-zinc-950 border rounded-xl px-3 py-2 text-sm text-white ${quotaNonValida ? 'border-red-500/60' : 'border-zinc-800'}`}
                        />
                      </label>
                      <label className="text-[11px] text-zinc-400 space-y-1">
                        <span>Condiviso con</span>
                        <input
                          value={v.partner}
                          placeholder="Nome"
                          onChange={e => aggiorna(c.id, 'partner', e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white"
                        />
                      </label>
                      {quotaNonValida && <p className="col-span-2 text-[11px] text-red-400">La quota deve essere tra 0 e 100 (esclusi).</p>}
                      <label className="col-span-2 text-[11px] text-zinc-400 space-y-1">
                        <span>Versamento mensile a testa (€)</span>
                        <input
                          inputMode="decimal"
                          value={v.mensile}
                          onChange={e => aggiorna(c.id, 'mensile', e.target.value)}
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white"
                        />
                      </label>
                      <SelettoreMese
                        valore={v.dalMese}
                        onChange={val => aggiorna(c.id, 'dalMese', val)}
                      />
                      <p className="col-span-2 text-[10px] text-zinc-500">
                        Servono a calcolare fino a quale mese ognuno ha già versato. Senza primo mese si parte da quello del primo versamento.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {contiCointestati.map(conto => (
        <RiepilogoConto
          key={conto.id}
          conto={conto}
          impostazione={cointestati[conto.id]}
          transazioni={transazioni}
          categorie={categorie}
          nascondiDati={nascondiDati}
          onPatch={onPatch}
          notify={notify}
        />
      ))}
    </div>
  );
}

function RiepilogoConto({ conto, impostazione, transazioni, categorie, nascondiDati, onPatch, notify }) {
  const partner = impostazione.partner || 'partner';
  const quotaMia = impostazione.quota / 100;
  const saldo = Number(conto.saldo_iniziale || 0);
  const r = useMemo(() => riepilogoCointestato({ contoId: conto.id, transazioni }), [conto.id, transazioni]);
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  // Mensilità coperte da ciascuno (conta quante quote mensili ha versato, non quando)
  const mensile = impostazione.mensile || 500;
  const dalMese = impostazione.dalMese || r.primoVersamento;
  const coperturaMia = useMemo(() => mensilitaCoperte({ versato: r.versatoMio, mensile, dalMese }), [r.versatoMio, mensile, dalMese]);
  const coperturaPartner = useMemo(() => mensilitaCoperte({ versato: r.versatoPartner, mensile, dalMese }), [r.versatoPartner, mensile, dalMese]);

  // Importo proposto: l'ultimo versamento del/della partner su questo conto (o la quota mensile)
  const ultimoVersamento = useMemo(() => {
    let ultimo = null;
    for (const t of transazioni) {
      if (t.conto_id === conto.id && isEntrataPartner(t) && (!ultimo || t.data > ultimo.data)) ultimo = t;
    }
    return ultimo;
  }, [transazioni, conto.id]);
  const [importo, setImporto] = useState(() => String(ultimoVersamento ? Number(ultimoVersamento.importo) : mensile));
  const [data, setData] = useState(oggiYMD);
  const [salvataggio, setSalvataggio] = useState(false);

  async function registraVersamento(e) {
    e.preventDefault();
    const val = parseDecimal(importo);
    if (!(val > 0)) {
      notify('Inserisci un importo valido', 'error');
      return;
    }
    setSalvataggio(true);
    try {
      // Oggi: ora attuale (ordina bene la lista); altro giorno: mezzogiorno locale
      const dataISO = data === oggiYMD() ? new Date().toISOString() : new Date(`${data}T12:00:00`).toISOString();
      const { patch, inCoda } = await registraOAccoda({
        transazioni: [{ importo: val, data: dataISO, nota: notaVersamentoPartner(impostazione.partner), conto_id: conto.id, categoria_id: null }]
      });
      onPatch(patch);
      notify(inCoda ? 'Sei offline: versamento salvato sul dispositivo, verrà inviato appena torna la rete.' : `Versamento di ${partner} registrato`);
    } catch (err) {
      notify(err.message || 'Errore durante il salvataggio', 'error');
    } finally {
      setSalvataggio(false);
    }
  }

  const coperturaNegativa = r.copertura < 0;
  const maxCategoria = r.categorie[0]?.mediaMensile || 1;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-5 md:p-6 space-y-4 shadow-xl">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-base text-white truncate">{conto.nome}</h3>
          <p className="text-xs text-zinc-400">Con {partner} · tua quota {impostazione.quota.toLocaleString('it-IT')}%</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[10px] text-zinc-500 uppercase font-bold">Saldo</p>
          <p className="text-lg font-extrabold text-white">{formatCurrency(saldo, nascondiDati)}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
          <span className="text-[10px] text-zinc-500 uppercase font-bold">Tua parte del saldo</span>
          <p className="text-base font-extrabold text-blue-400 mt-0.5">{formatCurrency(saldo * quotaMia, nascondiDati)}</p>
        </div>
        <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
          <span className="text-[10px] text-zinc-500 uppercase font-bold">Parte di {partner}</span>
          <p className="text-base font-extrabold text-pink-400 mt-0.5">{formatCurrency(saldo * (1 - quotaMia), nascondiDati)}</p>
        </div>
        <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
          <span className="text-[10px] text-zinc-500 uppercase font-bold">Versato da te</span>
          <p className="text-base font-extrabold text-white mt-0.5">{formatCurrency(r.versatoMio, nascondiDati)}</p>
          <span className="text-[10px] text-zinc-500">Questo mese: {formatCurrency(r.versatoMioMese, nascondiDati)}</span>
          <Copertura c={coperturaMia} nascondiDati={nascondiDati} />
        </div>
        <div className="p-3 bg-zinc-950 rounded-2xl border border-zinc-800/80">
          <span className="text-[10px] text-zinc-500 uppercase font-bold">Versato da {partner}</span>
          <p className="text-base font-extrabold text-white mt-0.5">{formatCurrency(r.versatoPartner, nascondiDati)}</p>
          <span className="text-[10px] text-zinc-500">Questo mese: {formatCurrency(r.versatoPartnerMese, nascondiDati)}</span>
          <Copertura c={coperturaPartner} nascondiDati={nascondiDati} />
        </div>
      </div>

      {dalMese && (
        <p className="text-[10px] text-zinc-500 -mt-1">
          Mensilità da {formatCurrency(mensile, nascondiDati)} contate da <span className="text-zinc-300 font-semibold">{nomeMeseYM(dalMese)}</span>
          {impostazione.dalMese
            ? ' (primo mese dovuto impostato).'
            : ' (mese del primo versamento registrato). Se i versamenti valgono per il mese successivo o lo storico parte più tardi, imposta il "Primo mese dovuto" qui sopra.'}
        </p>
      )}

      {r.mesiConDati > 0 && (
        <div className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${coperturaNegativa ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'}`}>
          {coperturaNegativa ? <AlertTriangle className="w-4 h-4 shrink-0 mt-px" /> : <ShieldCheck className="w-4 h-4 shrink-0 mt-px" />}
          <span>
            Negli ultimi {r.mesiConDati} {r.mesiConDati === 1 ? 'mese' : 'mesi'}: versamenti medi {formatCurrency(r.mediaVersamentiMensili, nascondiDati)},
            uscite medie {formatCurrency(r.mediaUsciteMensili, nascondiDati)} al mese.{' '}
            {coperturaNegativa
              ? `Mancano ${formatCurrency(-r.copertura, nascondiDati)} al mese: il conto si sta svuotando.`
              : `Avanzano ${formatCurrency(r.copertura, nascondiDati)} al mese.`}
          </span>
        </div>
      )}

      {r.categorie.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] text-zinc-400 font-semibold">Spese medie al mese per categoria</p>
          {r.categorie.map(c => {
            const cat = mappaCat[c.categoria_id];
            return (
              <div key={c.categoria_id} className="flex items-center gap-2.5 text-xs">
                <BadgeCategoria categoria={cat} dimensione="piccolo" />
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between gap-2">
                    <span className="text-zinc-200 truncate">{cat?.nome || 'Categoria eliminata'}</span>
                    <span className="text-zinc-300 font-semibold tabular-nums shrink-0">{formatCurrency(c.mediaMensile, nascondiDati)}</span>
                  </div>
                  <div className="h-1.5 bg-zinc-800 rounded-full mt-1 overflow-hidden">
                    <div className="h-full rounded-full bg-pink-500/70" style={{ width: `${Math.max(2, (c.mediaMensile / maxCategoria) * 100)}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
          <p className="text-[10px] text-zinc-500">Questo mese finora: {formatCurrency(r.usciteMese, nascondiDati)} di uscite.</p>
        </div>
      )}

      <form onSubmit={registraVersamento} className="pt-3 border-t border-zinc-800 space-y-2">
        <p className="text-[11px] text-zinc-400 font-semibold">Registra un versamento di {partner}</p>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <input
            inputMode="decimal"
            value={importo}
            onChange={e => setImporto(e.target.value)}
            aria-label="Importo"
            className="min-w-0 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm"
          />
          <input
            type="date"
            value={data}
            onChange={e => setData(e.target.value)}
            aria-label="Data"
            className="min-w-0 bg-zinc-950 border border-zinc-800 rounded-xl px-2 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={salvataggio}
            className="bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white font-semibold rounded-xl px-3 text-sm flex items-center gap-1"
          >
            <Plus className="w-4 h-4" /> Aggiungi
          </button>
        </div>
        <p className="text-[10px] text-zinc-500 flex items-start gap-1">
          <Info className="w-3 h-3 shrink-0 mt-px" />
          Sul conto cointestato i giroconti dai tuoi conti sono i tuoi versamenti; ogni altra entrata (anche con categoria,
          es. "Versamento {partner}") è contata come versamento di {partner} e non finisce nelle tue entrate.
        </p>
      </form>
    </div>
  );
}
