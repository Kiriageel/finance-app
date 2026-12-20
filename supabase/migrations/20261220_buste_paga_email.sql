-- ============================================================
-- Busta paga letta dalle email (script Google Apps Script → /api/stipendi).
-- Lo script legge il PDF nell'account Google dell'utente e invia SOLO mese, netto, data valuta e tredicesima.
--   buste_paga             : una riga per mese di paga (la stessa busta inviata due volte non duplica)
--   registra_busta_paga    : segna registrata la busta e scrive l'entrata in UN'UNICA transazione
--                            (due dispositivi insieme non registrano mai due volte lo stesso stipendio)
-- Usa lo stesso codice segreto delle bollette (token_bollette, migrazione 20261210_bollette_email.sql).
--
-- Da eseguire UNA volta nel SQL Editor di Supabase, DOPO 20261210_bollette_email.sql. Idempotente.
-- Finché non viene eseguita, l'app funziona normalmente (le buste paga semplicemente non compaiono).
-- ============================================================

create table if not exists public.buste_paga (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mese text not null check (mese ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  netto numeric(12, 2) not null check (netto > 0),
  data_valuta date not null,
  tredicesima boolean not null default false,
  registrata_il timestamptz,
  -- true = l'utente l'aveva già inserita a mano: nessun movimento
  ignorata boolean not null default false,
  -- true = valuta precedente al collegamento: considerata già registrata a mano, nessun movimento
  storica boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, mese)
);

alter table public.buste_paga enable row level security;
drop policy if exists "buste_paga_owner" on public.buste_paga;
create policy "buste_paga_owner" on public.buste_paga
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.buste_paga from anon;
grant select, insert, update, delete on public.buste_paga to authenticated;

-- La funzione server usa la chiave service_role: salta la RLS ma ha bisogno dei GRANT
grant usage on schema public to service_role;
grant select, insert on public.buste_paga to service_role;
grant select on public.token_bollette to service_role;

-- ------------------------------------------------------------
-- registra_busta_paga: segna registrata la busta (solo se ancora in attesa) e scrive i movimenti.
-- Ritorna false se era già registrata o ignorata (es. da un altro dispositivo): in quel caso non scrive nulla.
-- ------------------------------------------------------------
create or replace function public.registra_busta_paga(
  p_mese text,
  p_transazioni jsonb default '[]'::jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.buste_paga
     set registrata_il = now()
   where user_id = auth.uid()
     and mese = p_mese
     and registrata_il is null
     and not ignorata;

  if not found then
    return false;
  end if;

  perform public.registra_movimenti(p_transazioni, true, null, 0, '[]'::jsonb);
  return true;
end;
$$;

revoke execute on function public.registra_busta_paga(text, jsonb) from anon;
revoke execute on function public.registra_busta_paga(text, jsonb) from public;
grant execute on function public.registra_busta_paga(text, jsonb) to authenticated;

notify pgrst, 'reload schema';
