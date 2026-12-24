import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Lock, Delete, LogOut, ShieldCheck, ScanFace } from 'lucide-react';
import { authenticateWithBiometrics, isBiometricsEnabled } from '../utils/biometrics';
import { triggerHaptic } from '../utils/haptics';

export async function hashPin(pin) {
  const enc = new TextEncoder();
  const data = enc.encode(pin + 'finance_salt_2026');
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  const hashArr = Array.from(new Uint8Array(hashBuf));
  return hashArr.map(b => b.toString(16).padStart(2, '0')).join('');
}

export default function PinLockScreen({ onUnlock, onSignOut }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [hasBiometrics] = useState(() => isBiometricsEnabled());

  // onUnlock può cambiare a ogni render di App: tenuto in un ref, così le funzioni qui sotto restano
  // stabili e gli effetti partono solo quando devono (Face ID una volta all'avvio, PIN a 4 cifre)
  const onUnlockRef = useRef(onUnlock);
  useEffect(() => { onUnlockRef.current = onUnlock; }, [onUnlock]);

  const provaSbloccoBiometrico = useCallback(async () => {
    setChecking(true);
    const ok = await authenticateWithBiometrics();
    if (ok) {
      triggerHaptic('success');
      onUnlockRef.current();
    } else {
      setChecking(false);
    }
  }, []);

  const verificaPin = useCallback(async (entered) => {
    setChecking(true);
    const storedHash = localStorage.getItem('finance_app_pin_hash');
    if (!storedHash) {
      triggerHaptic('success');
      onUnlockRef.current();
      return;
    }

    const hashed = await hashPin(entered);
    if (hashed === storedHash) {
      triggerHaptic('success');
      onUnlockRef.current();
    } else {
      triggerHaptic('error');
      setError(true);
      setTimeout(() => {
        setPin('');
        setError(false);
        setChecking(false);
      }, 700);
    }
  }, []);

  useEffect(() => {
    // Tenta lo sblocco automatico immediato con Face ID all'avvio
    if (hasBiometrics) {
      provaSbloccoBiometrico();
    }
  }, [hasBiometrics, provaSbloccoBiometrico]);

  useEffect(() => {
    if (pin.length === 4) {
      verificaPin(pin);
    }
  }, [pin, verificaPin]);

  // Supporto tastiera fisica (PC / tablet con tastiera): cifre, Backspace, Escape
  useEffect(() => {
    function onKey(e) {
      if (/^\d$/.test(e.key)) handleDigit(e.key);
      else if (e.key === 'Backspace') handleDelete();
      else if (e.key === 'Escape' && !checking) setPin('');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });


  function handleDigit(d) {
    if (pin.length < 4 && !checking) {
      triggerHaptic('light');
      setPin(prev => prev + d);
    }
  }

  function handleDelete() {
    if (pin.length > 0 && !checking) {
      triggerHaptic('light');
      setPin(prev => prev.slice(0, -1));
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-zinc-950 flex flex-col items-center justify-between p-6 select-none animate-in fade-in duration-200">
      <div className="w-full flex justify-between items-center max-w-sm pt-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <Lock className="w-4 h-4" />
          </div>
          <span className="font-bold text-sm tracking-wide">FinanceApp</span>
        </div>
        {onSignOut && (
          <button
            onClick={onSignOut}
            className="text-xs text-zinc-500 hover:text-red-400 flex items-center gap-1 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Esci
          </button>
        )}
      </div>

      <div className="flex flex-col items-center space-y-6 max-w-xs text-center my-auto">
        <div className={`w-16 h-16 rounded-full flex items-center justify-center transition ${
          error ? 'bg-red-500/20 border border-red-500/40 text-red-400 animate-bounce' : 'bg-zinc-900 border border-zinc-800 text-blue-400'
        }`}>
          {hasBiometrics ? <ScanFace className="w-8 h-8 text-blue-400" /> : <ShieldCheck className="w-8 h-8 text-blue-400" />}
        </div>

        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white">App protetta</h2>
          <p className="text-xs text-zinc-400">
            {error
              ? 'PIN errato, riprova'
              : hasBiometrics
              ? 'Usa Face ID o inserisci il PIN'
              : 'Inserisci il PIN per sbloccare i tuoi dati'}
          </p>
        </div>

        {/* 4 PUNTINI INDICATORI PIN */}
        <div className="flex items-center gap-4 py-2">
          {[0, 1, 2, 3].map(idx => {
            const isFilled = pin.length > idx;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full transition duration-200 ${
                  error
                    ? 'bg-red-500 scale-110'
                    : isFilled
                    ? 'bg-blue-500 scale-110'
                    : 'bg-zinc-800 border border-zinc-700'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* TASTIERINO NUMERICO 0-9 CON FACE ID */}
      <div className="w-full max-w-xs pb-6">
        <div className="grid grid-cols-3 gap-3 text-center">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(String(num))}
              className="h-16 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 active:bg-blue-600/30 text-2xl font-semibold border border-zinc-800/80 text-white transition active:scale-95 shadow"
            >
              {num}
            </button>
          ))}

          {/* PULSANTE SINISTRA: FACE ID OPPURE TASTO CLEAR */}
          {hasBiometrics ? (
            <button
              type="button"
              onClick={provaSbloccoBiometrico}
              className="h-16 rounded-2xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-400 font-semibold text-xs flex flex-col items-center justify-center gap-1 active:scale-95 transition"
              aria-label="Sblocca con Face ID"
            >
              <ScanFace className="w-6 h-6" />
              <span className="text-[10px]">Face ID</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { triggerHaptic('light'); setPin(''); }}
              className="h-16 rounded-2xl bg-zinc-900/40 text-xs font-semibold text-zinc-400 hover:text-white transition flex items-center justify-center active:scale-95"
            >
              C
            </button>
          )}

          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-16 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 active:bg-blue-600/30 text-2xl font-semibold border border-zinc-800/80 text-white transition active:scale-95 shadow"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="h-16 rounded-2xl bg-zinc-900/40 text-zinc-400 hover:text-white transition flex items-center justify-center active:scale-95"
            aria-label="Cancella cifra"
          >
            <Delete className="w-6 h-6" />
          </button>
        </div>
      </div>
    </div>
  );
}
