// Maniglia dei pannelli su mobile: trascinandola verso il basso il pannello si chiude.
// Va messa come PRIMO figlio del pannello (che ha padding p-6): il pannello da spostare è il suo genitore.
// Su schermi larghi (md+) i pannelli sono finestre centrate e la maniglia non compare.
import React, { useEffect, useRef } from 'react';
import { useTrascinaPerChiudere } from '../utils/useTrascinaPerChiudere';

export default function ManigliaFoglio({ onClose }) {
  const { foglioRef, maniglia } = useTrascinaPerChiudere(onClose);
  const ref = useRef(null);
  useEffect(() => {
    foglioRef.current = ref.current?.parentElement || null;
  }, [foglioRef]);
  return (
    <div
      ref={ref}
      {...maniglia}
      className="md:hidden -mx-6 -mt-6 pt-3 pb-2 flex justify-center cursor-grab"
      aria-hidden="true"
    >
      <div className="w-10 h-1.5 rounded-full bg-zinc-600" />
    </div>
  );
}
