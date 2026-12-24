// Ambiente finto dell'anteprima (solo `npm run dev`, mai nella build di produzione: anteprima.html non è
// un ingresso di Vite build). DEVE essere il primo import di main.jsx: prima che qualunque modulo dell'app
// legga localStorage o usi Supabase.
//
// 1. localStorage in memoria: le preferenze finte non toccano quelle vere del dispositivo e la
//    sincronizzazione non può mai caricarle nel cloud.
// 2. Supabase finto: nessuna richiesta parte verso il progetto reale; letture vuote, scritture rifiutate.
import { supabase } from '../supabaseClient';

function memoria() {
  const m = new Map();
  return {
    get length() { return m.size; },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: k => { m.delete(String(k)); },
    clear: () => m.clear()
  };
}
Object.defineProperty(window, 'localStorage', { value: memoria(), configurable: true });
Object.defineProperty(window, 'sessionStorage', { value: memoria(), configurable: true });

const SCRITTURE = new Set(['insert', 'update', 'upsert', 'delete']);
const erroreScrittura = { message: 'Anteprima: le modifiche non vengono salvate', code: 'ANTEPRIMA' };

function consulta() {
  let scrittura = false;
  let singola = false;
  const esito = () => (scrittura
    ? { data: null, error: erroreScrittura, count: null }
    : { data: singola ? null : [], error: null, count: 0 });
  const builder = new Proxy({}, {
    get(_, prop) {
      if (prop === 'then') return (ok, ko) => Promise.resolve(esito()).then(ok, ko);
      if (prop === 'catch' || prop === 'finally') return fn => Promise.resolve(esito())[prop](fn);
      return (..._args) => {
        if (SCRITTURE.has(prop)) scrittura = true;
        if (prop === 'single' || prop === 'maybeSingle') singola = true;
        return builder;
      };
    }
  });
  return builder;
}

supabase.from = () => consulta();
supabase.rpc = async () => ({ data: null, error: erroreScrittura });
supabase.auth.getSession = async () => ({ data: { session: null }, error: null });
supabase.auth.getUser = async () => ({ data: { user: null }, error: null });
supabase.auth.onAuthStateChange = () => ({ data: { subscription: { unsubscribe() {} } } });
supabase.auth.stopAutoRefresh?.();

// Niente rete verso servizi esterni (Yahoo, Gemini, cambi): risposte vuote immediate
const fetchVero = window.fetch.bind(window);
window.fetch = (url, opzioni) => {
  const u = String(url?.url || url);
  if (u.startsWith('/') && !u.startsWith('/api/')) return fetchVero(url, opzioni); // file del server di sviluppo
  return Promise.resolve(new Response(JSON.stringify({ error: 'anteprima' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
};
