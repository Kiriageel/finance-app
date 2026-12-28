// Tassi BCE per le stime a schermo: null = in arrivo, [] = BCE non raggiungibile. Non scarica niente se non serve.
import { useEffect, useState } from 'react';
import { tassiBCERecenti } from './interessi';

export function useTassiBCE(serve) {
  const [tassi, setTassi] = useState(null);
  useEffect(() => {
    if (!serve) return undefined;
    let montato = true;
    tassiBCERecenti().then(t => montato && setTassi(t), () => montato && setTassi([]));
    return () => { montato = false; };
  }, [serve]);
  return tassi;
}
