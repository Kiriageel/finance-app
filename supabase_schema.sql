-- ============================================================
-- FinanceApp - Schema PostgreSQL & RLS per Supabase
-- Da eseguire nel SQL Editor di Supabase (Run)
-- ============================================================

create extension if not exists "pgcrypto";

-- 1. CONTI
create table if not exists public.conti (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  saldo_iniziale double precision not null default 0,
  created_at timestamptz not null default now()
);

-- 2. CATEGORIE
create table if not exists public.categorie (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  is_entrata boolean not null default false,
  icona text default 'tag',
  colore_hex text default '#3B82F6',
  created_at timestamptz not null default now()
);

-- 3. TRANSAZIONI
create table if not exists public.transazioni (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  importo double precision not null,
  data timestamptz not null default now(),
  nota text default '',
  tags text[] not null default '{}',
  conto_id uuid references public.conti(id) on delete cascade,
  categoria_id uuid references public.categorie(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 4. CATEGORIE INVESTIMENTO (Collezionismo)
create table if not exists public.categorie_investimento (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  created_at timestamptz not null default now()
);

-- 5. INVESTIMENTI FISICI (Collezionismo)
create table if not exists public.investimenti_fisici (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  categoria text not null default 'Collezionismo',
  prezzo_acquisto double precision not null default 0,
  valore_stimato double precision not null default 0,
  data_acquisto timestamptz not null default now(),
  is_venduto boolean not null default false,
  created_at timestamptz not null default now()
);

-- 6. STORICO VALORI FISICI
create table if not exists public.storico_valori_fisici (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  investimento_id uuid not null references public.investimenti_fisici(id) on delete cascade,
  data timestamptz not null default now(),
  valore double precision not null default 0,
  created_at timestamptz not null default now()
);

-- 7. INVESTIMENTI FINANZIARI (ETF)
create table if not exists public.investimenti_finanziari (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  simbolo text not null,
  nome text not null,
  created_at timestamptz not null default now()
);

-- 8. MOVIMENTI ETF (Lotti / PAC)
create table if not exists public.movimenti_etf (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  etf_id uuid not null references public.investimenti_finanziari(id) on delete cascade,
  data timestamptz not null default now(),
  importo_investito double precision not null default 0,
  prezzo_eseguito double precision not null default 0,
  quantita_comprata double precision not null default 0,
  created_at timestamptz not null default now()
);

-- 9. OBIETTIVI
create table if not exists public.obiettivi (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  importo_target double precision not null default 0,
  importo_attuale double precision not null default 0,
  created_at timestamptz not null default now()
);

-- 10. SPESE RICORRENTI & AUTOMAZIONI
create table if not exists public.spese_ricorrenti (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  importo double precision not null default 0,
  frequenza text not null default 'Mensile',
  data_prossima_scadenza timestamptz not null default now(),
  conto_id uuid references public.conti(id) on delete cascade,
  categoria_id uuid references public.categorie(id) on delete set null,
  conto_destinazione_id uuid references public.conti(id) on delete cascade,
  etf_collegato_id uuid references public.investimenti_finanziari(id) on delete set null,
  obiettivo_collegato_id uuid references public.obiettivi(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Permessi base per utenti autenticati (RLS limita comunque ai propri record)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- Ogni utente autenticato vede e modifica solo i propri record
-- ============================================================
alter table public.conti enable row level security;
alter table public.categorie enable row level security;
alter table public.transazioni enable row level security;
alter table public.categorie_investimento enable row level security;
alter table public.investimenti_fisici enable row level security;
alter table public.storico_valori_fisici enable row level security;
alter table public.investimenti_finanziari enable row level security;
alter table public.movimenti_etf enable row level security;
alter table public.obiettivi enable row level security;
alter table public.spese_ricorrenti enable row level security;

drop policy if exists "conti_owner" on public.conti;
create policy "conti_owner" on public.conti for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "categorie_owner" on public.categorie;
create policy "categorie_owner" on public.categorie for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "transazioni_owner" on public.transazioni;
create policy "transazioni_owner" on public.transazioni for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "categorie_investimento_owner" on public.categorie_investimento;
create policy "categorie_investimento_owner" on public.categorie_investimento for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "investimenti_fisici_owner" on public.investimenti_fisici;
create policy "investimenti_fisici_owner" on public.investimenti_fisici for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "storico_valori_fisici_owner" on public.storico_valori_fisici;
create policy "storico_valori_fisici_owner" on public.storico_valori_fisici for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "investimenti_finanziari_owner" on public.investimenti_finanziari;
create policy "investimenti_finanziari_owner" on public.investimenti_finanziari for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "movimenti_etf_owner" on public.movimenti_etf;
create policy "movimenti_etf_owner" on public.movimenti_etf for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "obiettivi_owner" on public.obiettivi;
create policy "obiettivi_owner" on public.obiettivi for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "spese_ricorrenti_owner" on public.spese_ricorrenti;
create policy "spese_ricorrenti_owner" on public.spese_ricorrenti for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ============================================================
-- DOPO questo file eseguire, in ordine, gli script in supabase/migrations/
-- (operazioni atomiche sui saldi e impostazioni sincronizzate tra dispositivi).
-- ============================================================
