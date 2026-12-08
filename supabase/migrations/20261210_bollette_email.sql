-- ============================================================
-- Bollette lette dalle email (Google Apps Script → /api/bollette).
--   bollette        : una riga per fattura (id = fornitore + numero: la stessa email inviata due volte non duplica)
--   token_bollette  : impronta SHA-256 del codice segreto dello script (il codice in chiaro non è mai salvato)
--   paga_bolletta   : "prenota" la bolletta e registra il movimento in UN'UNICA transazione
--                     (due dispositivi insieme non registrano mai due volte lo stesso addebito)
--
-- Da eseguire UNA volta nel SQL Editor di Supabase. Idempotente (si può rieseguire).
-- Finché non viene eseguita, l'app funziona normalmente e la sezione "Bollette da email" lo segnala.
-- ============================================================

create table if not exists public.bollette (
  id text not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fornitore text not null,
  fornitura text not null default 'altro',
  numero text,
  data_emissione date,
  importo numeric(12, 2) not null check (importo > 0),
  scadenza date not null,
  domiciliata boolean not null default false,
  pagata_il timestamptz,
  -- true = scadenza precedente all'attivazione: considerata già registrata a mano, nessun movimento
  storica boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists bollette_da_pagare on public.bollette (user_id, scadenza) where pagata_il is null;

alter table public.bollette enable row level security;
drop policy if exists "bollette_owner" on public.bollette;
create policy "bollette_owner" on public.bollette
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.token_bollette (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

alter table public.token_bollette enable row level security;
drop policy if exists "token_bollette_owner" on public.token_bollette;
create policy "token_bollette_owner" on public.token_bollette
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.bollette from anon;
revoke all on public.token_bollette from anon;
grant select, insert, update, delete on public.bollette to authenticated;
grant select, insert, update, delete on public.token_bollette to authenticated;

-- La funzione server usa la chiave service_role: salta la RLS ma ha bisogno dei GRANT
grant usage on schema public to service_role;
grant select, insert on public.bollette to service_role;
grant select on public.token_bollette to service_role;

-- ------------------------------------------------------------
-- paga_bolletta: segna pagata la bolletta (solo se non lo era già) e registra i movimenti.
-- Ritorna false se era già pagata (es. da un altro dispositivo): in quel caso non scrive nulla.
-- ------------------------------------------------------------
create or replace function public.paga_bolletta(
  p_id text,
  p_transazioni jsonb default '[]'::jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.bollette
     set pagata_il = now()
   where user_id = auth.uid()
     and id = p_id
     and pagata_il is null;

  if not found then
    return false;
  end if;

  perform public.registra_movimenti(p_transazioni, true, null, 0, '[]'::jsonb);
  return true;
end;
$$;

revoke execute on function public.paga_bolletta(text, jsonb) from anon;
revoke execute on function public.paga_bolletta(text, jsonb) from public;
grant execute on function public.paga_bolletta(text, jsonb) to authenticated;

notify pgrst, 'reload schema';
