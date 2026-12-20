// Controllo lato server delle buste paga inviate dallo script Google (la lettura del PDF avviene nello script:
// qui arrivano solo mese, netto, data valuta, tredicesima e, se c'è, il versamento al fondo pensione). Puro, testato in test-busta-paga.mjs.

/**
 * @param {object} b  { mese: 'YYYY-MM', netto: number, data_valuta: 'YYYY-MM-DD', tredicesima: boolean }
 * @returns {{ ok: true, busta } | { ok: false, motivo }}
 */
export function validaBusta(b) {
  const mese = String(b?.mese || '');
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(mese)) return { ok: false, motivo: 'mese non valido' };
  const netto = Number(b?.netto);
  if (!Number.isFinite(netto) || netto < 100 || netto > 50000) return { ok: false, motivo: 'netto non valido' };
  const dv = String(b?.data_valuta || '');
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(dv)) return { ok: false, motivo: 'data valuta non valida' };
  const [a, m] = mese.split('-').map(Number);
  const [da, dm, dg] = dv.split('-').map(Number);
  const ms = Date.UTC(da, dm - 1, dg);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== da || d.getUTCMonth() !== dm - 1 || d.getUTCDate() !== dg) return { ok: false, motivo: 'data valuta inesistente' };
  if (ms < Date.UTC(a, m - 1, 1) - 10 * 86400000 || ms > Date.UTC(a, m, 0) + 31 * 86400000) {
    return { ok: false, motivo: 'data valuta lontana dal mese di paga' };
  }
  const busta = { mese, netto: Math.round(netto * 100) / 100, data_valuta: dv, tredicesima: b?.tredicesima === true };
  return { ok: true, busta, fondo: validaFondo(b?.fondo, busta.netto) };
}

/**
 * Versamento al fondo pensione del cedolino (facoltativo): null se assente o non plausibile.
 * Non fa mai scartare la busta.
 */
export function validaFondo(f, netto) {
  if (!f || typeof f !== 'object') return null;
  const tfr = Number(f.tfr);
  const contributi = Number(f.contributi);
  const ded = f.deducibile === null || f.deducibile === undefined ? null : Number(f.deducibile);
  if (!Number.isFinite(tfr) || !Number.isFinite(contributi) || tfr < 0 || contributi < 0) return null;
  if (tfr > 10000 || contributi > 10000 || (Number(netto) > 0 && (tfr >= netto || contributi >= netto))) return null;
  if (ded !== null && (!Number.isFinite(ded) || ded < 0 || ded > contributi + 0.01)) return null;
  const r = (n) => Math.round(n * 100) / 100;
  return { tfr: r(tfr), contributi: r(contributi), deducibile: ded === null ? null : r(ded) };
}
