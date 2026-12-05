-- Permessi per la funzione server /api/notifiche (chiave segreta = ruolo service_role).
-- service_role ignora la Row Level Security ma ha comunque bisogno dei GRANT sulle tabelle:
-- senza, l'invio fallisce con "permission denied for table push_iscrizioni".
-- Idempotente: si può eseguire più volte nel SQL Editor di Supabase.

grant usage on schema public to service_role;
grant select, insert, update, delete on public.push_iscrizioni to service_role;  -- legge e ripulisce le iscrizioni scadute
grant select on public.spese_ricorrenti to service_role;                          -- addebiti di domani (cron giornaliero)

notify pgrst, 'reload schema';
