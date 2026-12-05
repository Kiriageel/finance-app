import React, { useState, useMemo, useDeferredValue, useEffect } from 'react';
import {
  RefreshCw, Settings, Eye, EyeOff, Search, ArrowLeftRight, TrendingUp, Trash2, Pencil, X, Copy,
  ArrowUpRight, ArrowDownRight, Filter, ChevronDown, PiggyBank, RotateCcw, Calendar, Tag, Users, CheckCircle, Shield, Clock
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { formatCurrency, formatDateIT } from '../utils/format';
import { assertOk, parseDecimal } from '../utils/db';
import { importoMensile } from '../utils/date';

export default function DashboardTab({
  conti, categorie, transazioni, obiettivi, speseRicorrenti = [], saldoConti, valoreFisici, valoreETF, patrimonioNetto,
  nascondiDati, setNascondiDati, onRefresh, loading, primoCaricamento = false, notify, onOpenSettings
}) {
  const [ricerca, setRicerca] = useState('');
  const [editTx, setEditTx] = useState(null);

  // Filtri avanzati
  const [showFiltri, setShowFiltri] = useState(false);
  const [filtroConto, setFiltroConto] = useState('tutti');
  const [filtroCategoria, setFiltroCategoria] = useState('tutti');
  const [filtroTipo, setFiltroTipo] = useState('tutti'); // 'tutti' | 'entrate' | 'uscite' | 'giroconti'
  const [filtroMese, setFiltroMese] = useState('tutti'); // 'tutti' | 'YYYY-MM'
  const [filtroTagAttivo, setFiltroTagAttivo] = useState(null);

  // Estrazione automatica di tutti i #tag presenti nelle note transazioni
  const listaTagDisponibili = useMemo(() => {
    const conteggi = {};
    const tagRegex = /#([\w\u00C0-\u017F]+)/g;
    transazioni.forEach(t => {
      if (!t.nota) return;
      let match;
      while ((match = tagRegex.exec(t.nota)) !== null) {
        const tag = `#${match[1]}`;
        conteggi[tag] = (conteggi[tag] || 0) + 1;
      }
    });
    return Object.entries(conteggi)
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count }));
  }, [transazioni]);

  // Paginazione
  const [limiteVisibili, setLimiteVisibili] = useState(15);

  // Calcolo Liquidità Libera (Safe to Spend): esclude le spese ricorrenti rimanenti nel mese corrente
  const speseRimanentiMese = useMemo(() => {
    const oggi = new Date();
    const fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0, 23, 59, 59);

    return (speseRicorrenti || [])
      .filter(s => {
        const imp = Number(s.importo || 0);
        if (imp <= 0) return false;
        if (!s.data_prossima_scadenza) return false;
        const dt = new Date(s.data_prossima_scadenza);
        return dt >= oggi && dt <= fineMese;
      })
      .reduce((tot, s) => tot + Number(s.importo || 0), 0);
  }, [speseRicorrenti]);

  const liquiditaLibera = saldoConti - speseRimanentiMese;

  // Modello di Cash Flow Operativo e Budget Giornaliero Sostenibile (esclude outlier come auto da 22.000€)
  const stimaBudgetOperativo = useMemo(() => {
    const oggi = new Date();
    const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    const fineMese = new Date(oggi.getFullYear(), oggi.getMonth() + 1, 0).getDate();
    const giorniRimanenti = Math.max(1, fineMese - oggi.getDate() + 1);

    // 1. Costi fissi totali (mutuo, bollette, fibra, pac ETF) escludendo giroconti tra propri conti
    const impegniFissi = (speseRicorrenti || []).filter(s => !s.conto_destinazione_id);
    // Normalizzati al mese: una spesa annuale da 600€ pesa 50€/mese, non 600€
    const costiFissiMese = impegniFissi.reduce((tot, s) => tot + importoMensile(s), 0);

    // 2. Entrate ordinarie correnti e media storica knowledge base (escludendo entrate straordinarie)
    const stipendioBase = parseFloat(localStorage.getItem('finance_app_monthly_salary')) || 2180;
    const SOGLIA_ENTRATA_EXTRA = Math.max(3500, stipendioBase * 1.6);
    const PAROLE_EXTRA = ['vendita auto', 'eredit', 'tfr', 'liquidazione', 'rimborso 730'];

    let entrateOrdinarieCorrenti = 0;
    const entrateOrdinariePassate = {};

    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      if (imp <= 0) return;

      const notaLower = (t.nota || '').toLowerCase();
      const isExtra = imp >= SOGLIA_ENTRATA_EXTRA || PAROLE_EXTRA.some(p => notaLower.includes(p));
      if (isExtra) return; // Esclude entrate straordinarie dal budget operativo quotidiano!

      const ym = t.data.substring(0, 7);
      if (t.data.startsWith(meseCorrenteYM)) {
        entrateOrdinarieCorrenti += imp;
      } else {
        entrateOrdinariePassate[ym] = (entrateOrdinariePassate[ym] || 0) + imp;
      }
    });

    const listaPassata = Object.values(entrateOrdinariePassate);
    const mediaPassata = listaPassata.length > 0
      ? listaPassata.reduce((a, b) => a + b, 0) / listaPassata.length
      : 0;

    const stipendioGiaArrivato = entrateOrdinarieCorrenti >= (stipendioBase * 0.75);
    const entrateMesePreviste = stipendioGiaArrivato
      ? entrateOrdinarieCorrenti
      : (mediaPassata >= 1000 ? mediaPassata : stipendioBase);

    // 3. Spese ordinarie correnti del mese ESCLUDENDO outlier eccezionali (es. acquisto auto da 22.000€)
    const SOGLIA_OUTLIER_EXTRA = 1500;
    let speseOrdinarieCorrenti = 0;
    let speseExtraUnaTantum = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.data.startsWith(meseCorrenteYM) || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      if (imp < 0) {
        const absVal = Math.abs(imp);
        if (absVal >= SOGLIA_OUTLIER_EXTRA) {
          speseExtraUnaTantum += absVal;
        } else {
          speseOrdinarieCorrenti += absVal;
        }
      }
    });

    // 4. Budget operativo residuo e quota giornaliera sostenibile
    const budgetResiduoMese = entrateMesePreviste > 0
      ? (entrateMesePreviste - costiFissiMese - speseOrdinarieCorrenti)
      : Math.max(0, liquiditaLibera - speseOrdinarieCorrenti);

    const budgetGiornaliero = budgetResiduoMese > 0
      ? budgetResiduoMese / giorniRimanenti
      : 0;

    return {
      entrateMesePreviste,
      costiFissiMese,
      speseOrdinarieCorrenti,
      speseExtraUnaTantum,
      budgetResiduoMese,
      budgetGiornaliero,
      giorniRimanenti,
      isSurplus: budgetResiduoMese >= 0
    };
  }, [transazioni, speseRicorrenti, liquiditaLibera]);

  // Riepilogo settimanale rapido (ultimi 7 giorni vs 7 giorni precedenti)
  const digestSettimanale = useMemo(() => {
    const oggi = new Date();
    const setteGiorniFa = new Date(oggi);
    setteGiorniFa.setDate(oggi.getDate() - 7);
    const quattordiciGiorniFa = new Date(oggi);
    quattordiciGiorniFa.setDate(oggi.getDate() - 14);

    let spesa7gg = 0;
    let spesa14gg = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.categoria_id) return;
      const imp = Number(t.importo || 0);
      if (imp >= 0) return;
      const dt = new Date(t.data);
      if (dt >= setteGiorniFa && dt <= oggi) {
        spesa7gg += Math.abs(imp);
      } else if (dt >= quattordiciGiorniFa && dt < setteGiorniFa) {
        spesa14gg += Math.abs(imp);
      }
    });

    const deltaPerc = spesa14gg > 0 ? ((spesa7gg - spesa14gg) / spesa14gg) * 100 : null;
    return { spesa7gg, spesa14gg, deltaPerc };
  }, [transazioni]);

  // Calcolo mesi autonomia Fondo di Emergenza
  const mesiFondoEmergenza = useMemo(() => {
    const costoMensileStimato = Math.max(500, stimaBudgetOperativo.costiFissiMese + stimaBudgetOperativo.speseOrdinarieCorrenti);
    return (saldoConti / costoMensileStimato).toFixed(1);
  }, [saldoConti, stimaBudgetOperativo]);

  // Spese anticipate da farsi rimborsare (#rimborsabile)
  const creditiDaRiscuotere = useMemo(() => {
    return transazioni
      .filter(t => (t.nota || '').toLowerCase().includes('#rimborsabile'))
      .map(t => ({
        ...t,
        importoAssoluto: Math.abs(Number(t.importo || 0))
      }));
  }, [transazioni]);

  const totaleCrediti = useMemo(() => {
    return creditiDaRiscuotere.reduce((s, t) => s + t.importoAssoluto, 0);
  }, [creditiDaRiscuotere]);

  async function segnaComeRimborsato(tx) {
    try {
      const nuovaNota = (tx.nota || '').replace(/#rimborsabile/gi, '#rimborsato').trim();
      assertOk(await supabase.from('transazioni').update({ nota: nuovaNota }).eq('id', tx.id));
      notify('Segnato come rimborsato!');
      onRefresh();
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  // Alert scadenze spese ricorrenti nei prossimi 7 giorni
  const speseInScadenza = useMemo(() => {
    const oggi = new Date();
    const limite7gg = new Date(oggi);
    limite7gg.setDate(oggi.getDate() + 7);

    return (speseRicorrenti || [])
      .filter(s => {
        const imp = Number(s.importo || 0);
        if (imp <= 0 || !s.data_prossima_scadenza) return false;
        const dt = new Date(s.data_prossima_scadenza);
        return dt >= oggi && dt <= limite7gg;
      })
      .map(s => {
        const dt = new Date(s.data_prossima_scadenza);
        const diffDays = Math.ceil((dt - oggi) / (1000 * 60 * 60 * 24));
        return {
          ...s,
          diffDays,
          labelDiff: diffDays === 0 ? 'Oggi' : diffDays === 1 ? 'Domani' : `Tra ${diffDays} giorni`
        };
      })
      .sort((a, b) => a.diffDays - b.diffDays);
  }, [speseRicorrenti]);

  const mappaConti = useMemo(() => Object.fromEntries(conti.map(c => [c.id, c])), [conti]);
  const mappaCat = useMemo(() => Object.fromEntries(categorie.map(c => [c.id, c])), [categorie]);

  // Lista di tutti i mesi disponibili nelle transazioni per il selettore
  const listaMesi = useMemo(() => {
    const setMesi = new Set();
    transazioni.forEach(t => {
      if (t.data) {
        const ym = t.data.substring(0, 7);
        setMesi.add(ym);
      }
    });
    return Array.from(setMesi).sort().reverse();
  }, [transazioni]);

  // Calcolo Riepilogo Mensile (Mese Corrente)
  const riepilogoMese = useMemo(() => {
    const oggi = new Date();
    const meseCorrenteYM = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`;
    
    let entrate = 0;
    let uscite = 0;

    transazioni.forEach(t => {
      if (!t.data || !t.data.startsWith(meseCorrenteYM)) return;
      if (!t.categoria_id) return; // Esclude giroconti e versamenti obiettivi dal cashflow puro
      const imp = Number(t.importo) || 0;
      if (imp > 0) {
        entrate += imp;
      } else if (imp < 0) {
        uscite += Math.abs(imp);
      }
    });

    const risparmio = entrate - uscite;
    const savingRate = entrate > 0 ? (risparmio / entrate) * 100 : null;

    return {
      entrate,
      uscite,
      risparmio,
      savingRate,
      nomeMese: oggi.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })
    };
  }, [transazioni]);

  // La lista si aggiorna con priorità bassa: la digitazione nella ricerca resta fluida anche con migliaia di movimenti
  const ricercaDeferred = useDeferredValue(ricerca);
  const ricercaAttiva = ricercaDeferred.trim().length > 0;

  // Indice testuale costruito una sola volta (non ad ogni tasto premuto)
  const indiceRicerca = useMemo(() => {
    if (!ricercaAttiva) return null;
    const idx = new Map();
    for (const t of transazioni) {
      const catNome = mappaCat[t.categoria_id]?.nome || 'giroconto';
      const contoNome = mappaConti[t.conto_id]?.nome || '';
      idx.set(t.id, `${catNome}\u0000${contoNome}\u0000${t.nota || ''}\u0000${formatDateIT(t.data)}`.toLowerCase());
    }
    return idx;
  }, [ricercaAttiva, transazioni, mappaCat, mappaConti]);

  // Filtro transazioni
  const transazioniFiltrateTutte = useMemo(() => {
    const q = ricercaDeferred.trim().toLowerCase();
    const tagRegex = filtroTagAttivo
      ? new RegExp(`${filtroTagAttivo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w\\u00C0-\\u017F])`, 'i')
      : null;

    return transazioni.filter(t => {
      // Ricerca testo
      if (q && indiceRicerca && !indiceRicerca.get(t.id)?.includes(q)) return false;

      // Filtro Conto
      if (filtroConto !== 'tutti' && t.conto_id !== filtroConto) return false;

      // Filtro Categoria
      if (filtroCategoria !== 'tutti') {
        if (filtroCategoria === 'giroconto') {
          if (t.categoria_id) return false;
        } else if (t.categoria_id !== filtroCategoria) {
          return false;
        }
      }

      // Filtro Tipo
      if (filtroTipo === 'entrate' && (!t.categoria_id || Number(t.importo) <= 0)) return false;
      if (filtroTipo === 'uscite' && (!t.categoria_id || Number(t.importo) >= 0)) return false;
      if (filtroTipo === 'giroconti' && t.categoria_id) return false;

      // Filtro Mese
      if (filtroMese !== 'tutti' && (!t.data || !t.data.startsWith(filtroMese))) return false;

      // Filtro per #Tag
      // (match esatto: "#casa" non deve includere "#casalinghi")
      if (tagRegex && !tagRegex.test(t.nota || '')) return false;

      return true;
    });
  }, [transazioni, ricercaDeferred, indiceRicerca, filtroConto, filtroCategoria, filtroTipo, filtroMese, filtroTagAttivo]);

  const txVisibili = useMemo(() => {
    return transazioniFiltrateTutte.slice(0, limiteVisibili);
  }, [transazioniFiltrateTutte, limiteVisibili]);

  const filtriAttiviCount = useMemo(() => {
    let count = 0;
    if (filtroConto !== 'tutti') count++;
    if (filtroCategoria !== 'tutti') count++;
    if (filtroTipo !== 'tutti') count++;
    if (filtroMese !== 'tutti') count++;
    return count;
  }, [filtroConto, filtroCategoria, filtroTipo, filtroMese]);

  function resetFiltri() {
    setRicerca('');
    setFiltroTagAttivo(null);
    setFiltroConto('tutti');
    setFiltroCategoria('tutti');
    setFiltroTipo('tutti');
    setFiltroMese('tutti');
    setLimiteVisibili(15);
  }

  async function duplicaTx(tx) {
    try {
      const imp = Number(tx.importo || 0);
      assertOk(await supabase.from('transazioni').insert({
        conto_id: tx.conto_id,
        categoria_id: tx.categoria_id,
        importo: imp,
        data: new Date().toISOString(),
        nota: tx.nota ? `${tx.nota}` : ''
      }));

      // Aggiorna saldo conto se presente
      const c = conti.find(x => x.id === tx.conto_id);
      if (c) {
        assertOk(await supabase.from('conti').update({
          saldo_iniziale: Number(c.saldo_iniziale || 0) + imp
        }).eq('id', c.id));
      }

      notify('Transazione duplicata a oggi!');
      onRefresh();
    } catch (err) {
      notify(err.message || 'Errore durante la duplicazione', 'error');
    }
  }

  async function eliminaTx(tx) {
    const isVersamentoObiettivo = !tx.categoria_id && tx.nota?.startsWith('Versamento: ');
    const gemellaGiroconto = !tx.categoria_id && !isVersamentoObiettivo
      ? transazioni.find(other =>
          other.id !== tx.id &&
          !other.categoria_id &&
          other.conto_id !== tx.conto_id &&
          other.data === tx.data &&
          Math.abs(Number(other.importo) + Number(tx.importo)) < 0.0001
        )
      : null;

    const msg = gemellaGiroconto
      ? 'Eliminare entrambe le parti di questo giroconto e ripristinare i saldi dei due conti?'
      : 'Eliminare questa transazione e ripristinare il saldo del conto?';
    if (!confirm(msg)) return;

    try {
      if (tx.conto_id && mappaConti[tx.conto_id]) {
        const nuovoSaldo = Number(mappaConti[tx.conto_id].saldo_iniziale) - Number(tx.importo);
        assertOk(await supabase.from('conti').update({ saldo_iniziale: nuovoSaldo }).eq('id', tx.conto_id));
      }
      assertOk(await supabase.from('transazioni').delete().eq('id', tx.id));

      if (gemellaGiroconto) {
        if (gemellaGiroconto.conto_id && mappaConti[gemellaGiroconto.conto_id]) {
          const saldoGemella = Number(mappaConti[gemellaGiroconto.conto_id].saldo_iniziale) - Number(gemellaGiroconto.importo);
          assertOk(await supabase.from('conti').update({ saldo_iniziale: saldoGemella }).eq('id', gemellaGiroconto.conto_id));
        }
        assertOk(await supabase.from('transazioni').delete().eq('id', gemellaGiroconto.id));
      }

      if (isVersamentoObiettivo && obiettivi?.length) {
        const nomeOb = tx.nota.replace(/^Versamento:\s*/, '').trim();
        const ob = obiettivi.find(o => o.nome === nomeOb);
        if (ob) {
          const nuovoOb = Math.max(0, Number(ob.importo_attuale) - Math.abs(Number(tx.importo)));
          assertOk(await supabase.from('obiettivi').update({ importo_attuale: nuovoOb }).eq('id', ob.id));
        }
      }

      notify(gemellaGiroconto ? 'Giroconto eliminato' : 'Transazione eliminata');
      onRefresh();
    } catch (err) {
      notify(err.message || 'Errore durante eliminazione', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* HEADER DASHBOARD */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Dashboard</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition"
            title="Aggiorna dati e prezzi"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-400' : 'text-zinc-300'}`} />
          </button>
          <button
            onClick={onOpenSettings}
            className="p-2.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 transition"
            title="Backup & Impostazioni"
          >
            <Settings className="w-4 h-4 text-zinc-300" />
          </button>
        </div>
      </div>

      {/* CARD PATRIMONIO NETTO */}
      <div className="bg-gradient-to-br from-zinc-900 to-zinc-900/60 border border-zinc-800 rounded-3xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-zinc-400">Patrimonio Netto</span>
          <button
            onClick={() => setNascondiDati(!nascondiDati)}
            className="p-2 rounded-xl hover:bg-zinc-800 text-blue-400 transition"
            title={nascondiDati ? 'Mostra importi' : 'Nascondi importi'}
          >
            {nascondiDati ? <EyeOff className="w-5 h-5 text-zinc-400" /> : <Eye className="w-5 h-5" />}
          </button>
        </div>
        {primoCaricamento ? (
          <div className="h-10 md:h-12 w-56 my-2 rounded-xl bg-zinc-800/80 animate-pulse" aria-label="Caricamento" />
        ) : (
          <div className={`text-4xl md:text-5xl font-extrabold tracking-tight my-2 ${patrimonioNetto < 0 ? 'text-red-400' : 'text-white'}`}>
            {formatCurrency(patrimonioNetto, nascondiDati)}
          </div>
        )}
        <div className="border-t border-zinc-800 my-4" />
        <div className="grid grid-cols-3 gap-2 text-xs md:text-sm">
          <div>
            <p className="text-zinc-400">Liquidità</p>
            <p className="font-bold mt-0.5">{formatCurrency(saldoConti, nascondiDati)}</p>
            {speseRimanentiMese > 0 && (
              <p className="text-[10px] text-zinc-500 mt-0.5">
                Safe: <span className="text-emerald-400 font-medium">{formatCurrency(liquiditaLibera, nascondiDati)}</span>
              </p>
            )}
            <p className="text-[9px] text-blue-400/90 mt-0.5 font-semibold" title={`Disponibilità residua mese: ${formatCurrency(stimaBudgetOperativo.budgetResiduoMese, nascondiDati)}`}>
              {stimaBudgetOperativo.isSurplus
                ? `${formatCurrency(stimaBudgetOperativo.budgetGiornaliero, nascondiDati)}/gg (${stimaBudgetOperativo.giorniRimanenti}gg)`
                : `Budget esaurito (${stimaBudgetOperativo.giorniRimanenti}gg)`}
            </p>
            <p className="text-[9px] text-emerald-400/80 mt-0.5 font-medium" title="Copertura spese impreviste in assenza di entrate">
              🛡️ {mesiFondoEmergenza} mesi cuscinetto
            </p>
          </div>
          <div className="text-center">
            <p className="text-zinc-400">Collezioni</p>
            <p className="font-bold mt-0.5">{formatCurrency(valoreFisici, nascondiDati)}</p>
          </div>
          <div className="text-right">
            <p className="text-zinc-400">Finanza (ETF)</p>
            <p className="font-bold mt-0.5">{formatCurrency(valoreETF, nascondiDati)}</p>
          </div>
        </div>
      </div>

      {/* MINI-CARD RIEPILOGO MENSILE (ENTRATE / USCITE / RISPARMIO NETTO) */}
      <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
            <PiggyBank className="w-4 h-4 text-blue-400" />
            Riepilogo {riepilogoMese.nomeMese}
          </span>
          {riepilogoMese.savingRate !== null && (
            <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
              riepilogoMese.savingRate >= 20
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                : riepilogoMese.savingRate >= 0
                ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20'
                : 'bg-red-500/15 text-red-400 border border-red-500/20'
            }`}>
              {riepilogoMese.savingRate >= 0 ? '+' : ''}{riepilogoMese.savingRate.toFixed(1)}% Saving Rate
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center md:text-left">
          {/* Entrate */}
          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1 justify-center md:justify-start">
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> Entrate
            </p>
            <p className="font-bold text-sm md:text-base text-emerald-400 mt-1">
              +{formatCurrency(riepilogoMese.entrate, nascondiDati)}
            </p>
          </div>

          {/* Uscite */}
          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1 justify-center md:justify-start">
              <ArrowDownRight className="w-3.5 h-3.5 text-red-400 shrink-0" /> Uscite
            </p>
            <p className="font-bold text-sm md:text-base text-red-400 mt-1">
              -{formatCurrency(riepilogoMese.uscite, nascondiDati)}
            </p>
          </div>

          {/* Risparmio Netto */}
          <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1 justify-center md:justify-start">
              <TrendingUp className="w-3.5 h-3.5 text-blue-400 shrink-0" /> Risparmio
            </p>
            <p className={`font-bold text-sm md:text-base mt-1 ${
              riepilogoMese.risparmio >= 0 ? 'text-emerald-300' : 'text-red-400'
            }`}>
              {riepilogoMese.risparmio >= 0 ? '+' : ''}{formatCurrency(riepilogoMese.risparmio, nascondiDati)}
            </p>
          </div>
        </div>

        {/* RIEPILOGO SETTIMANALE RAPIDO (WEEKLY DIGEST) */}
        <div className="mt-3 p-2.5 rounded-xl bg-zinc-950/60 border border-zinc-800/60 flex items-center justify-between gap-2 text-xs">
          <span className="text-zinc-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-blue-400" />
            Ultimi 7 giorni: <strong className="text-white">{formatCurrency(digestSettimanale.spesa7gg, nascondiDati)}</strong>
          </span>
          {digestSettimanale.deltaPerc !== null ? (
            <span className={`text-[11px] font-bold ${digestSettimanale.deltaPerc <= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {digestSettimanale.deltaPerc > 0 ? '+' : ''}{digestSettimanale.deltaPerc.toFixed(0)}% vs settimana prec.
            </span>
          ) : (
            <span className="text-[11px] text-zinc-500">Prima settimana</span>
          )}
        </div>

        {/* Barra di avanzamento Risparmio vs Uscite */}
        {riepilogoMese.entrate > 0 && (
          <div className="mt-3 pt-2 border-t border-zinc-800/60">
            <div className="w-full bg-zinc-800/80 h-2 rounded-full overflow-hidden flex">
              <div
                className="bg-red-500/80 h-full transition-all"
                style={{ width: `${Math.min(100, (riepilogoMese.uscite / riepilogoMese.entrate) * 100)}%` }}
                title={`Speso: ${((riepilogoMese.uscite / riepilogoMese.entrate) * 100).toFixed(0)}%`}
              />
              <div
                className="bg-emerald-500/90 h-full transition-all"
                style={{ width: `${Math.max(0, Math.min(100, (riepilogoMese.risparmio / riepilogoMese.entrate) * 100))}%` }}
                title={`Risparmiato: ${Math.max(0, riepilogoMese.savingRate || 0).toFixed(0)}%`}
              />
            </div>
            <div className="flex justify-between items-center text-[10px] text-zinc-400 mt-1">
              <span>Speso: {((riepilogoMese.uscite / riepilogoMese.entrate) * 100).toFixed(0)}%</span>
              <span>Risparmiato: {Math.max(0, riepilogoMese.savingRate || 0).toFixed(0)}%</span>
            </div>
          </div>
        )}
      </div>

      {/* WIDGET CREDITI DA RISCUOTERE (SPESE ANTICIPATE) */}
      {totaleCrediti > 0 && (
        <div className="p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 space-y-2.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-indigo-400" />
              Crediti da Riscuotere (Spese Anticipate)
            </span>
            <span className="text-xs font-extrabold text-indigo-200 bg-indigo-500/20 px-2.5 py-0.5 rounded-full">
              {formatCurrency(totaleCrediti, nascondiDati)}
            </span>
          </div>
          <div className="divide-y divide-indigo-500/15 text-xs">
            {creditiDaRiscuotere.map(t => (
              <div key={t.id} className="py-2 first:pt-1 last:pb-0 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-200 truncate">{t.nota.replace(/#rimborsabile/gi, '').trim() || 'Anticipo per altri'}</p>
                  <p className="text-[10px] text-zinc-500">{formatDateIT(t.data)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-bold text-indigo-300">{formatCurrency(t.importoAssoluto, nascondiDati)}</span>
                  <button
                    type="button"
                    onClick={() => segnaComeRimborsato(t)}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600/25 hover:bg-indigo-600/40 text-indigo-200 text-[10px] font-bold border border-indigo-500/30 transition active:scale-95"
                    title="Segna come incassato/rimborsato"
                  >
                    Rimborsato ✓
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ALERT SCADENZE PROSSIMI 7 GIORNI */}
      {speseInScadenza.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2.5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-amber-400" />
              Spese Fisse in Scadenza (Prossimi 7 giorni)
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">
              {speseInScadenza.length} {speseInScadenza.length === 1 ? 'spesa' : 'spese'}
            </span>
          </div>
          <div className="space-y-1.5 pt-1 divide-y divide-amber-500/10">
            {speseInScadenza.map(s => (
              <div key={s.id} className="pt-1.5 first:pt-0 flex items-center justify-between text-xs">
                <span className="text-zinc-200 font-medium">{s.nome}</span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-amber-400/80 font-medium">{s.labelDiff}</span>
                  <span className="font-bold text-white">{formatCurrency(s.importo, nascondiDati)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BARRA DI RICERCA & FILTRI */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={ricerca}
              onChange={e => {
                setRicerca(e.target.value);
                setLimiteVisibili(15);
              }}
              placeholder="Cerca spesa, nota, conto o data..."
              className="w-full bg-zinc-900 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
            {ricerca && (
              <button
                onClick={() => setRicerca('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={() => setShowFiltri(!showFiltri)}
            className={`px-3.5 py-3 rounded-2xl border flex items-center gap-1.5 text-sm font-medium transition ${
              filtriAttiviCount > 0 || showFiltri
                ? 'bg-blue-600/15 border-blue-500/30 text-blue-400'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:bg-zinc-800'
            }`}
            title="Filtri avanzati"
          >
            <Filter className="w-4 h-4" />
            <span className="hidden sm:inline">Filtri</span>
            {filtriAttiviCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                {filtriAttiviCount}
              </span>
            )}
          </button>
        </div>

        {/* CAROSELLO #TAG TRASVERSALI */}
        {listaTagDisponibili.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-none pt-0.5">
            <span className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
              <Tag className="w-3 h-3 text-blue-400" /> Tag:
            </span>
            {filtroTagAttivo && (
              <button
                type="button"
                onClick={() => setFiltroTagAttivo(null)}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white shrink-0 flex items-center gap-1 text-[11px] font-medium transition"
              >
                <X className="w-3 h-3" /> Resetta tag
              </button>
            )}
            {listaTagDisponibili.map(({ tag, count }) => {
              const active = filtroTagAttivo === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => { setFiltroTagAttivo(active ? null : tag); setLimiteVisibili(15); }}
                  className={`px-2.5 py-1 rounded-xl shrink-0 text-[11px] font-semibold flex items-center gap-1.5 transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                      : 'bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <span>{tag}</span>
                  <span className={`text-[9px] px-1.5 py-0.2 rounded-full ${active ? 'bg-blue-700 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* PANNELLO FILTRI ESPANDIBILE */}
        {showFiltri && (
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl p-4 space-y-3 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-800">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Filtra Movimenti</span>
              {filtriAttiviCount > 0 && (
                <button
                  onClick={resetFiltri}
                  className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3 h-3" /> Resetta
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {/* Conto */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Conto</label>
                <select
                  value={filtroConto}
                  onChange={e => {
                    setFiltroConto(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutti i conti</option>
                  {conti.map(c => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>

              {/* Categoria */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Categoria</label>
                <select
                  value={filtroCategoria}
                  onChange={e => {
                    setFiltroCategoria(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutte le categorie</option>
                  <option value="giroconto">Solo Giroconti</option>
                  {categorie.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.is_entrata ? '🟢' : '🔴'} {cat.nome}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tipo */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Tipo Movimento</label>
                <select
                  value={filtroTipo}
                  onChange={e => {
                    setFiltroTipo(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutti i tipi</option>
                  <option value="uscite">Solo Uscite (Spese)</option>
                  <option value="entrate">Solo Entrate</option>
                  <option value="giroconti">Solo Giroconti</option>
                </select>
              </div>

              {/* Mese */}
              <div>
                <label className="text-[11px] text-zinc-400 block mb-1">Mese</label>
                <select
                  value={filtroMese}
                  onChange={e => {
                    setFiltroMese(e.target.value);
                    setLimiteVisibili(15);
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-2 text-xs focus:outline-none focus:border-blue-500"
                >
                  <option value="tutti">Tutto lo storico</option>
                  {listaMesi.map(ym => {
                    const [y, m] = ym.split('-');
                    const dateObj = new Date(parseInt(y), parseInt(m) - 1, 1);
                    const label = dateObj.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });
                    return (
                      <option key={ym} value={ym}>{label}</option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* LISTA TRANSAZIONI */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-blue-500" />
            {ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Movimenti Filtrati' : 'Ultime Transazioni'}
          </h3>
          <span className="text-xs text-zinc-400">
            {transazioniFiltrateTutte.length} {transazioniFiltrateTutte.length === 1 ? 'operazione' : 'operazioni'}
          </span>
        </div>

        {transazioniFiltrateTutte.length === 0 ? (
          <div className="text-center py-12 bg-zinc-900/40 border border-zinc-800/60 rounded-2xl text-zinc-500 text-sm space-y-2">
            <p>{ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo ? 'Nessun risultato con i filtri correnti.' : 'Nessuna transazione registrata.'}</p>
            {(ricerca.trim() || filtriAttiviCount > 0 || filtroTagAttivo) && (
              <button
                onClick={resetFiltri}
                className="text-xs text-blue-400 hover:underline font-semibold"
              >
                Ripristina tutti i filtri
              </button>
            )}
          </div>
        ) : (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-800/70 shadow-lg">
            {txVisibili.map(tx => {
              const cat = mappaCat[tx.categoria_id];
              const conto = mappaConti[tx.conto_id];
              const isGiroconto = !tx.categoria_id;
              const isPositivo = Number(tx.importo) >= 0;

              return (
                <div key={tx.id} className="p-4 flex items-center justify-between gap-3 hover:bg-zinc-800/40 transition">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                      isGiroconto ? 'bg-blue-500/15 text-blue-400' : isPositivo ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
                    }`}>
                      {isGiroconto ? <ArrowLeftRight className="w-5 h-5" /> : <TrendingUp className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">
                        {isGiroconto ? (tx.nota?.startsWith('Versamento:') ? 'Obiettivo' : 'Giroconto') : (cat?.nome || 'Senza Categoria')}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">
                        {formatDateIT(tx.data)} • {conto?.nome || 'Conto'}
                      </p>
                      {tx.nota && <p className="text-xs text-zinc-500 truncate mt-0.5">{tx.nota}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`font-bold text-sm mr-1 ${
                      isGiroconto ? 'text-zinc-200' : isPositivo ? 'text-emerald-400' : 'text-zinc-100'
                    }`}>
                      {isPositivo && !nascondiDati ? '+' : ''}{formatCurrency(tx.importo, nascondiDati)}
                    </span>
                    {!isGiroconto && (
                      <button
                        onClick={() => duplicaTx(tx)}
                        className="p-1.5 text-zinc-500 hover:text-emerald-400 transition"
                        title="Duplica a oggi"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    )}
                    {!isGiroconto && (
                      <button
                        onClick={() => setEditTx(tx)}
                        className="p-1.5 text-zinc-500 hover:text-blue-400 transition"
                        title="Modifica"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => eliminaTx(tx)}
                      className="p-1.5 text-zinc-500 hover:text-red-400 transition"
                      title="Elimina"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* BARRA PAGINAZIONE / MOSTRA ALTRE */}
            {transazioniFiltrateTutte.length > txVisibili.length && (
              <div className="p-4 bg-zinc-950/40 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-400 border-t border-zinc-800">
                <span>
                  Visualizzate <strong className="text-zinc-200">{txVisibili.length}</strong> di <strong className="text-zinc-200">{transazioniFiltrateTutte.length}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setLimiteVisibili(prev => prev + 15)}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-xl font-medium transition"
                  >
                    Mostra altre (+15)
                  </button>
                  <button
                    onClick={() => setLimiteVisibili(transazioniFiltrateTutte.length)}
                    className="px-3 py-2 text-blue-400 hover:text-blue-300 font-medium transition"
                  >
                    Mostra tutte ({transazioniFiltrateTutte.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {editTx && (
        <EditTransazioneModal
          tx={editTx}
          conti={conti}
          categorie={categorie}
          onClose={() => setEditTx(null)}
          onSaved={() => {
            setEditTx(null);
            onRefresh();
            notify('Transazione aggiornata!');
          }}
          notify={notify}
        />
      )}
    </div>
  );
}

function EditTransazioneModal({ tx, conti, categorie, onClose, onSaved, notify }) {
  const [importo, setImporto] = useState(String(Math.abs(Number(tx.importo) || 0)));
  const dataOriginale = new Date(tx.data).toISOString().split('T')[0];
  const [data, setData] = useState(dataOriginale);
  const [nota, setNota] = useState(tx.nota || '');
  const [contoId, setContoId] = useState(tx.conto_id || '');
  const [categoriaId, setCategoriaId] = useState(tx.categoria_id || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleSave(e) {
    e.preventDefault();
    const val = Math.abs(parseDecimal(importo, 0));
    if (val <= 0) return notify('Inserisci un importo valido', 'error');

    const cat = categorie.find(c => c.id === categoriaId);
    const nuovoConto = conti.find(c => c.id === contoId);
    if (!cat || !nuovoConto) return notify('Seleziona conto e categoria', 'error');

    const vecchioImporto = Number(tx.importo) || 0;
    const nuovoImporto = cat.is_entrata ? val : -val;
    setSaving(true);

    try {
      assertOk(await supabase.from('transazioni').update({
        importo: nuovoImporto,
        // Se la data non è stata toccata manteniamo l'orario originale (ordine dei movimenti invariato)
        data: data === dataOriginale ? tx.data : new Date(data).toISOString(),
        nota,
        conto_id: nuovoConto.id,
        categoria_id: cat.id
      }).eq('id', tx.id));

      if (tx.conto_id === nuovoConto.id) {
        const diff = nuovoImporto - vecchioImporto;
        if (Math.abs(diff) > 0.0001) {
          const nuovoSaldo = Number(nuovoConto.saldo_iniziale) + diff;
          assertOk(await supabase.from('conti').update({ saldo_iniziale: nuovoSaldo }).eq('id', nuovoConto.id));
        }
      } else {
        const vecchioConto = conti.find(c => c.id === tx.conto_id);
        if (vecchioConto) {
          const saldoVecchio = Number(vecchioConto.saldo_iniziale) - vecchioImporto;
          assertOk(await supabase.from('conti').update({ saldo_iniziale: saldoVecchio }).eq('id', vecchioConto.id));
        }
        const saldoNuovo = Number(nuovoConto.saldo_iniziale) + nuovoImporto;
        assertOk(await supabase.from('conti').update({ saldo_iniziale: saldoNuovo }).eq('id', nuovoConto.id));
      }

      onSaved();
    } catch (err) {
      notify(err.message || 'Errore salvataggio', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl animate-in zoom-in-95">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <h3 className="font-bold text-lg">Modifica Transazione</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-zinc-800 text-zinc-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="text-xs text-zinc-400 block mb-1">Importo (€)</label>
            <input
              type="text"
              inputMode="decimal"
              value={importo}
              onChange={e => setImporto(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-lg font-bold focus:outline-none focus:border-blue-500"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Data</label>
              <input
                type="date"
                value={data}
                onChange={e => setData(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400 block mb-1">Conto</label>
              <select
                value={contoId}
                onChange={e => setContoId(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
                required
              >
                {conti.map(c => (
                  <option key={c.id} value={c.id}>{c.nome}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Categoria</label>
            <select
              value={categoriaId}
              onChange={e => setCategoriaId(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
              required
            >
              {categorie.map(c => (
                <option key={c.id} value={c.id}>
                  {c.is_entrata ? '🟢 Entrata' : '🔴 Uscita'} • {c.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-xs text-zinc-400 block mb-1">Nota (opzionale)</label>
            <input
              type="text"
              value={nota}
              onChange={e => setNota(e.target.value)}
              placeholder="Aggiungi una nota..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-3 rounded-xl border border-zinc-800 text-zinc-300 hover:bg-zinc-800 font-semibold text-sm transition"
            >
              Annulla
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-sm shadow-lg shadow-blue-600/25 transition disabled:opacity-50"
            >
              {saving ? 'Salvataggio...' : 'Salva Modifiche'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
