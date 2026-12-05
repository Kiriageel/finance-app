-- Registro degli errori dell'app (diagnostica): l'app salva qui gli errori imprevisti di ogni dispositivo,
-- così si possono leggere da Impostazioni → Diagnostica invece di doverli descrivere a voce.
-- Ogni utente vede e cancella solo i propri; le righe più vecchie di 60 giorni si cancellano da sole.
-- Idempotente: si può eseguire più volte nel SQL Editor di Supabase.

create table if not exists public.errori_app (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  creato_il timestamptz not null default now(),
  origine text not null default 'globale',  -- schermata | globale | promessa | console
  messaggio text not null check (char_length(messaggio) <= 1000),
  dettagli text check (char_length(dettagli) <= 6000),
  pagina text,
  versione text,
  dispositivo text
);

create index if not exists errori_app_user_data_idx on public.errori_app (user_id, creato_il desc);

alter table public.errori_app enable row level security;

drop policy if exists errori_app_owner on public.errori_app;
create policy errori_app_owner on public.errori_app
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.errori_app from anon;
grant select, insert, delete on public.errori_app to authenticated;

-- Pulizia automatica a ogni inserimento: niente crescita illimitata sul piano gratuito
create or replace function public.pulisci_errori_app()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  delete from public.errori_app
  where user_id = new.user_id and creato_il < now() - interval '60 days';
  return null;
end;
$$;

revoke all on function public.pulisci_errori_app() from anon;
grant execute on function public.pulisci_errori_app() to authenticated;

drop trigger if exists errori_app_pulizia on public.errori_app;
create trigger errori_app_pulizia
  after insert on public.errori_app
  for each row execute function public.pulisci_errori_app();

notify pgrst, 'reload schema';
