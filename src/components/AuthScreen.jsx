import React, { useState } from 'react';
import { supabase } from '../supabaseClient';

export default function AuthScreen({ notify }) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (data?.session) {
          notify('Account creato! Accesso effettuato.');
        } else {
          notify('Account creato! Controlla la tua email per confermare la registrazione.');
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Errore di autenticazione');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-zinc-950 p-4">
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-8 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <img src="/icon-192.png" alt="Logo" className="w-20 h-20 rounded-2xl shadow-lg mb-4" />
          <h1 className="text-2xl font-bold">FinanceApp Cloud</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Il tuo patrimonio sincronizzato su iPhone e PC
          </p>
        </div>

        <div className="grid grid-cols-2 bg-zinc-800 p-1 rounded-xl mb-6 text-sm font-medium">
          <button
            type="button"
            onClick={() => setIsLogin(true)}
            className={`py-2 rounded-lg transition ${isLogin ? 'bg-zinc-950 text-white shadow' : 'text-zinc-400'}`}
          >
            Accedi
          </button>
          <button
            type="button"
            onClick={() => setIsLogin(false)}
            className={`py-2 rounded-lg transition ${!isLogin ? 'bg-zinc-950 text-white shadow' : 'text-zinc-400'}`}
          >
            Registrati
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="tuo@email.it"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1">Password (min. 6 caratteri)</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-xl shadow-lg shadow-blue-600/25 transition"
          >
            {loading ? 'Attendere...' : isLogin ? 'Entra nel Portafoglio' : 'Crea il tuo Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
