-- ============================================================
-- Fondo pensione: versamenti mensili letti dal cedolino (script Google → /api/stipendi).
--   fondo_versamenti : una riga per mese (TFR destinato al fondo, totale contributi aderente+azienda,
--                      quota deducibile). Inviare di nuovo lo stesso mese non duplica e non sovrascrive.
-- La posizione ufficiale (controvalore, quote...) NON sta qui: l'utente la copia dall'area riservata del fondo
-- e resta nelle impostazioni sincronizzate (finance_app_fondo_pensione).
--
-- Da eseguire UNA volta nel SQL Editor di Supabase. Idempotente.
-- Finché non viene eseguita, buste paga e app funzionano normalmente (i versamenti al fondo vengono ignorati).
-- ============================================================

create table if not exists public.fondo_versamenti (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mese text not null check (mese ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  tfr numeric(12, 2) not null check (tfr >= 0),
  contributi numeric(12, 2) not null check (contributi >= 0),
  deducibile numeric(12, 2) check (deducibile >= 0),
  created_at timestamptz not null default now(),
  primary key (user_id, mese)
);

alter table public.fondo_versamenti enable row level security;
drop policy if exists "fondo_versamenti_owner" on public.fondo_versamenti;
create policy "fondo_versamenti_owner" on public.fondo_versamenti
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.fondo_versamenti from anon;
-- L'utente legge e può cancellare un mese letto male (verrà riletto dal cedolino al prossimo recupero)
grant select, delete on public.fondo_versamenti to authenticated;

-- La funzione server usa la chiave service_role: salta la RLS ma ha bisogno dei GRANT
grant usage on schema public to service_role;
grant select, insert on public.fondo_versamenti to service_role;

notify pgrst, 'reload schema';
