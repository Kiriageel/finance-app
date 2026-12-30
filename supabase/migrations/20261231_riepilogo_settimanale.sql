-- Riepilogo della settimana: notifica la domenica sera con le spese degli ultimi 7 giorni e cosa scade nei prossimi 7.
-- Il server (/api/notifiche) legge dei movimenti solo le colonne che servono ai totali: MAI le note.
-- Senza questa migrazione tutto il resto continua a funzionare: manca solo il riepilogo.
-- Idempotente: si può eseguire più volte nel SQL Editor di Supabase.

alter table public.push_iscrizioni add column if not exists riepilogo_settimanale boolean not null default true;

grant usage on schema public to service_role;
grant select (user_id, data, importo, categoria_id, conto_id) on public.transazioni to service_role;
grant select (id, user_id, nome) on public.categorie to service_role;

notify pgrst, 'reload schema';
