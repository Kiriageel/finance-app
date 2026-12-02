/**
 * Verifica che una query Supabase non abbia restituito error; altrimenti lancia Error.
 */
export function assertOk(result, fallbackMessage = 'Errore durante il salvataggio dei dati') {
  if (result?.error) {
    throw new Error(result.error.message || fallbackMessage);
  }
  return result?.data;
}

export function parseDecimal(value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const parsed = parseFloat(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : fallback;
}
