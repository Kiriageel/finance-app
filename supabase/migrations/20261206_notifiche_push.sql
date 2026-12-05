-- Notifiche push: un'iscrizione per dispositivo (iPhone, iPad, PC…), con le preferenze dell'utente.
-- Le notifiche le invia la funzione Vercel /api/notifiche (cron giornaliero) con la chiave service_role.
-- Idempotente: si può eseguire più volte nel SQL Editor di Supabase.

create table if not exists public.push_iscrizioni (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  scadenze boolean not null default true,        -- promemoria il giorno prima di un addebito automatico
  report_mensile boolean not null default true,  -- il primo del mese: "il report del mese è pronto"
  dispositivo text,
  creato_il timestamptz not null default now(),
  aggiornato_il timestamptz not null default now()
);

create index if not exists push_iscrizioni_user_idx on public.push_iscrizioni (user_id);

alter table public.push_iscrizioni enable row level security;

drop policy if exists push_iscrizioni_owner on public.push_iscrizioni;
create policy push_iscrizioni_owner on public.push_iscrizioni
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.push_iscrizioni from anon;
grant select, insert, update, delete on public.push_iscrizioni to authenticated;
-- Server delle notifiche (chiave segreta): vedi anche 20261207_permessi_server_notifiche.sql
grant usage on schema public to service_role;
grant select, insert, update, delete on public.push_iscrizioni to service_role;
grant select on public.spese_ricorrenti to service_role;

notify pgrst, 'reload schema';
