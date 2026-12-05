import React, { useState, useMemo } from 'react';
import { Upload, X, FileText, CheckCircle, AlertCircle, ArrowDownRight, ArrowUpRight, HelpCircle, Sparkles } from 'lucide-react';
import { autoCategorizeTransaction } from '../utils/categorizer';
import { supabase } from '../supabaseClient';
import { assertOk } from '../utils/db';
import { formatCurrency, formatDateIT } from '../utils/format';

const chiaveDuplicato = (data, importo, nota) =>
  `${String(data || '').substring(0, 10)}|${Number(importo).toFixed(2)}|${String(nota || '').trim().toLowerCase()}`;

export default function ImportCSVModal({ conti = [], categorie = [], transazioni = [], onClose, onImported, notify }) {
  const categorieEntrata = useMemo(() => categorie.filter(c => c.is_entrata), [categorie]);
  const categorieUscita = useMemo(() => categorie.filter(c => !c.is_entrata), [categorie]);
  // Categoria "jolly" (Altro / Varie) per i movimenti non riconosciuti: senza categoria verrebbero
  // trattati come giroconti ed esclusi da entrate, uscite e statistiche.
  const reJolly = /^(altr|vari|generic|extra|non categ)/i;
  const fallbackEntrata = categorieEntrata.find(c => reJolly.test(c.nome)) || null;
  const fallbackUscita = categorieUscita.find(c => reJolly.test(c.nome)) || null;

  const [contoId, setContoId] = useState(conti[0]?.id || '');
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parsedRows, setParsedRows] = useState([]);
  const [aggiornaSaldo, setAggiornaSaldo] = useState(true);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  function parseCSVLine(line, delimiter) {
    const values = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (c === delimiter && !inQuotes) {
        values.push(cur.trim());
        cur = '';
      } else {
        cur += c;
      }
    }
    values.push(cur.trim());
    return values;
  }

  function detectDelimiter(text) {
    const firstLines = text.split(/\r?\n/).slice(0, 5).join('\n');
    const semicolons = (firstLines.match(/;/g) || []).length;
    const commas = (firstLines.match(/,/g) || []).length;
    const tabs = (firstLines.match(/\t/g) || []).length;
    if (semicolons > commas && semicolons > tabs) return ';';
    if (tabs > commas && tabs > semicolons) return '\t';
    return ',';
  }

  function parseDateString(str) {
    if (!str) return null;
    str = str.trim().replace(/^"|"$/g, '');
    
    // Check ISO YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const d = new Date(str);
      if (!isNaN(d.getTime())) return d.toISOString();
    }

    // Check DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    const dmy = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})(?:\s+(\d{1,2}):(\d{1,2}))?/);
    if (dmy) {
      const day = parseInt(dmy[1], 10);
      const month = parseInt(dmy[2], 10) - 1;
      const year = parseInt(dmy[3], 10);
      const hour = dmy[4] ? parseInt(dmy[4], 10) : 12;
      const min = dmy[5] ? parseInt(dmy[5], 10) : 0;
      const d = new Date(Date.UTC(year, month, day, hour, min));
      if (!isNaN(d.getTime())) return d.toISOString();
    }

    const fallback = new Date(str);
    return isNaN(fallback.getTime()) ? new Date().toISOString() : fallback.toISOString();
  }

  function parseAmount(str) {
    if (!str) return 0;
    str = str.trim().replace(/^"|"$/g, '').replace(/[^0-9,\.\+\-]/g, '');
    if (!str) return 0;

    // Se contiene virgola e punto: es. 1.250,50 oppure 1,250.50
    if (str.includes(',') && str.includes('.')) {
      if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
        // Formato italiano 1.250,50
        str = str.replace(/\./g, '').replace(',', '.');
      } else {
        // Formato anglosassone 1,250.50
        str = str.replace(/,/g, '');
      }
    } else if (str.includes(',')) {
      // Solo virgola decimale 50,20
      str = str.replace(',', '.');
    }

    const val = parseFloat(str);
    return isNaN(val) ? 0 : val;
  }

  async function handleFileChange(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setFileName(f.name);
    setErrorMsg('');
    setParsing(true);

    try {
      const text = await f.text();
      const delimiter = detectDelimiter(text);
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);

      if (lines.length < 2) {
        throw new Error('Il file CSV sembra vuoto o non contiene righe di dati.');
      }

      // Analyze header row
      const headers = parseCSVLine(lines[0], delimiter).map(h => h.toLowerCase().trim().replace(/^"|"$/g, ''));
      
      let dateIdx = headers.findIndex(h => h.includes('date') || h.includes('data'));
      let descIdx = headers.findIndex(h => h.includes('desc') || h.includes('causale') || h.includes('dettagli') || h.includes('beneficiario') || h.includes('name'));
      let amountIdx = headers.findIndex(h => h.includes('amount') || h.includes('importo') || h.includes('totale'));

      // Check specific bank columns (Dare / Avere)
      let dareIdx = headers.findIndex(h => h.includes('dare') || h.includes('uscite'));
      let avereIdx = headers.findIndex(h => h.includes('avere') || h.includes('entrate'));

      if (dateIdx === -1) dateIdx = 0;
      if (descIdx === -1) descIdx = 1;
      if (amountIdx === -1 && (dareIdx === -1 || avereIdx === -1)) amountIdx = 2;

      const rows = [];
      for (let i = 1; i < lines.length; i++) {
        const cols = parseCSVLine(lines[i], delimiter);
        if (cols.length <= 1) continue;

        let dateStr = cols[dateIdx] || '';
        let desc = cols[descIdx] || 'Transazione importata';
        let amount = 0;

        if (dareIdx !== -1 && avereIdx !== -1) {
          const dare = Math.abs(parseAmount(cols[dareIdx] || '0'));
          const avere = Math.abs(parseAmount(cols[avereIdx] || '0'));
          amount = avere > 0 ? avere : -dare;
        } else if (amountIdx !== -1) {
          amount = parseAmount(cols[amountIdx] || '0');
        }

        // Righe a importo zero (saldi, movimenti annullati, intestazioni ripetute) non sono transazioni
        if (!amount) continue;

        const isoDate = parseDateString(dateStr);
        // Solo categorie del segno giusto: una spesa non può finire in "Stipendio" e viceversa
        const catDelSegno = amount > 0 ? categorieEntrata : categorieUscita;
        const autoCat = autoCategorizeTransaction(desc, catDelSegno) || (amount > 0 ? fallbackEntrata : fallbackUscita);
        rows.push({
          data: isoDate,
          nota: desc,
          importo: amount,
          categoria_id: autoCat?.id || null,
          categoria_nome: autoCat?.nome || null
        });
      }

      if (rows.length === 0) {
        throw new Error('Nessuna transazione valida riconosciuta nel file.');
      }

      setParsedRows(rows);
    } catch (err) {
      console.error(err);
      setErrorMsg(err.message || 'Errore durante la lettura del CSV');
      setParsedRows([]);
    } finally {
      setParsing(false);
    }
  }

  async function eseguiImportazione() {
    if (!contoId) return notify('Seleziona un conto di destinazione', 'error');
    if (righeDaImportare.length === 0) {
      return notify(parsedRows.length > 0 ? 'Tutti i movimenti risultano già importati su questo conto' : 'Nessuna riga da importare', 'error');
    }

    setImporting(true);
    let deltaInserito = 0;
    let inserite = 0;
    try {
      const records = righeDaImportare.map(r => ({
        conto_id: contoId,
        data: r.data,
        importo: r.importo,
        nota: r.nota,
        categoria_id: r.categoria_id || null
      }));

      // Inserimento a lotti
      const CHUNK_SIZE = 200;
      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);
        assertOk(await supabase.from('transazioni').insert(chunk));
        inserite += chunk.length;
        deltaInserito += chunk.reduce((s, r) => s + r.importo, 0);
      }

      notify(`Importate ${inserite} transazioni${duplicati > 0 ? ` (${duplicati} già presenti, saltate)` : ''}!`);
      onImported();
      onClose();
    } catch (err) {
      console.error(err);
      notify(
        `${err.message || 'Errore durante il salvataggio delle transazioni'}${inserite > 0 ? ` — importate ${inserite} di ${righeDaImportare.length}` : ''}`,
        'error'
      );
      if (inserite > 0) onImported();
    } finally {
      // Il saldo viene allineato a ciò che è stato EFFETTIVAMENTE inserito, anche se l'import si è interrotto
      if (aggiornaSaldo && inserite > 0) {
        const targetConto = conti.find(c => c.id === contoId);
        if (targetConto) {
          const nuovoSaldo = Number(targetConto.saldo_iniziale || 0) + deltaInserito;
          const res = await supabase.from('conti').update({ saldo_iniziale: nuovoSaldo }).eq('id', contoId);
          if (res.error) notify(`Saldo non aggiornato: ${res.error.message}`, 'error');
        }
      }
      setImporting(false);
    }
  }

  // Scarta i movimenti già presenti sul conto scelto (stessa data, importo e descrizione):
  // reimportare lo stesso estratto conto non crea più doppioni.
  const { righeDaImportare, duplicati } = useMemo(() => {
    if (parsedRows.length === 0) return { righeDaImportare: [], duplicati: 0 };
    const esistenti = new Set(
      transazioni.filter(t => t.conto_id === contoId).map(t => chiaveDuplicato(t.data, t.importo, t.nota))
    );
    const righe = parsedRows.filter(r => !esistenti.has(chiaveDuplicato(r.data, r.importo, r.nota)));
    return { righeDaImportare: righe, duplicati: parsedRows.length - righe.length };
  }, [parsedRows, transazioni, contoId]);

  const totaleImporto = righeDaImportare.reduce((s, r) => s + r.importo, 0);
  const senzaCategoria = righeDaImportare.filter(r => !r.categoria_id).length;
  const targetContoNome = conti.find(c => c.id === contoId)?.nome || 'Conto';

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 w-full max-w-lg space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center">
              <Upload className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-white">Importa Estratto Conto</h3>
              <p className="text-xs text-zinc-400">CSV da Revolut, Banche italiane, carte di credito</p>
            </div>
          </div>
          <button onClick={onClose}><X className="w-5 h-5 text-zinc-400" /></button>
        </div>

        {/* SELEZIONE CONTO DESTINAZIONE */}
        <div className="space-y-1">
          <label className="text-xs text-zinc-400 block font-medium">Conto di Destinazione</label>
          <select
            value={contoId}
            onChange={e => setContoId(e.target.value)}
            className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-white"
          >
            {conti.map(c => (
              <option key={c.id} value={c.id}>{c.nome} ({formatCurrency(c.saldo_iniziale)})</option>
            ))}
          </select>
        </div>

        {/* CARICAMENTO FILE */}
        <div className="border-2 border-dashed border-zinc-800 hover:border-zinc-700 rounded-2xl p-6 text-center transition">
          <input
            type="file"
            accept=".csv, .txt"
            id="csv-file-input"
            onChange={handleFileChange}
            className="hidden"
          />
          <label htmlFor="csv-file-input" className="cursor-pointer space-y-2 block">
            <div className="w-12 h-12 rounded-2xl bg-zinc-800/80 text-blue-400 mx-auto flex items-center justify-center">
              <FileText className="w-6 h-6" />
            </div>
            {fileName ? (
              <div>
                <p className="text-sm font-semibold text-white">{fileName}</p>
                <p className="text-xs text-blue-400 font-medium mt-1">Clicca per sostituire file</p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-semibold text-zinc-200">Seleziona o trascina il file CSV</p>
                <p className="text-xs text-zinc-500 mt-1">Compatibile con Revolut, BPM, Fineco, Intesa e formati standard</p>
              </div>
            )}
          </label>
        </div>

        {parsing && (
          <p className="text-center text-xs text-zinc-400">Analisi file in corso...</p>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* ANTEPRIMA RIGHE RICONOSCIUTE */}
        {parsedRows.length > 0 && (
          <div className="space-y-3">
            <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-between">
              <div>
                <p className="text-xs text-zinc-400 font-medium">Rilevate con successo</p>
                <p className="text-base font-bold text-white">{righeDaImportare.length} Transazioni</p>
                {duplicati > 0 && <p className="text-[10px] text-amber-400 mt-0.5">{duplicati} già presenti sul conto: verranno saltate</p>}
                {senzaCategoria > 0 && <p className="text-[10px] text-zinc-500 mt-0.5">{senzaCategoria} senza categoria riconosciuta (modificabili dopo)</p>}
              </div>
              <div className="text-right">
                <p className="text-xs text-zinc-400 font-medium">Delta Totale</p>
                <p className={`text-base font-bold ${totaleImporto >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {totaleImporto >= 0 ? '+' : ''}{formatCurrency(totaleImporto)}
                </p>
              </div>
            </div>

            {/* TABELLA ANTEPRIMA PRIMI 5 MOVIMENTI */}
            <div className="space-y-1">
              <p className="text-[11px] font-bold text-zinc-400">Anteprima prime 5 transazioni:</p>
              <div className="bg-zinc-950 border border-zinc-800/80 rounded-xl divide-y divide-zinc-800/80 text-xs overflow-hidden">
                {righeDaImportare.slice(0, 5).map((r, idx) => (
                  <div key={idx} className="p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-zinc-200 truncate">{r.nota}</p>
                        {r.categoria_nome && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 font-semibold shrink-0 flex items-center gap-0.5">
                            <Sparkles className="w-2.5 h-2.5" /> {r.categoria_nome}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-zinc-500">{formatDateIT(r.data)}</p>
                    </div>
                    <span className={`font-bold shrink-0 ${r.importo >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {r.importo >= 0 ? '+' : ''}{formatCurrency(r.importo)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* CHECKBOX AGGIORNAMENTO SALDO */}
            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={aggiornaSaldo}
                onChange={e => setAggiornaSaldo(e.target.checked)}
                className="w-4 h-4 rounded text-blue-600 bg-zinc-900 border-zinc-700"
              />
              <span className="text-zinc-300">
                Aggiorna il saldo di <strong>{targetContoNome}</strong> sommando il totale delle transazioni importate ({totaleImporto >= 0 ? '+' : ''}{formatCurrency(totaleImporto)})
              </span>
            </label>

            <button
              type="button"
              disabled={importing}
              onClick={eseguiImportazione}
              className="w-full py-3 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition"
            >
              <CheckCircle className="w-4 h-4" />
              {importing ? 'Importazione in corso...' : `Conferma e Importa ${righeDaImportare.length} Movimenti`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
