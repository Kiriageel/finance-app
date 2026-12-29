-- Notifica 7 giorni prima delle scadenze del calendario (auto, condominio…): il controllo giornaliero di
-- /api/notifiche legge i piani, che stanno tra le preferenze sincronizzate (tabella impostazioni_utente).
-- Solo lettura e solo per la chiave segreta del server; la funzione chiede unicamente la voce dei piani.
-- Senza questa migrazione tutto il resto continua a funzionare: manca solo la notifica.
-- Idempotente: si può eseguire più volte nel SQL Editor di Supabase.

grant usage on schema public to service_role;
grant select on public.impostazioni_utente to service_role;

notify pgrst, 'reload schema';
