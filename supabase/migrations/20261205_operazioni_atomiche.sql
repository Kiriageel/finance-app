-- ============================================================
-- FinanceApp - Migrazione 2026-12-05
-- 1. Operazioni atomiche sui movimenti: transazioni + saldi conti + obiettivi + lotti ETF
--    vengono scritti in UN'UNICA transazione Postgres (tutto o niente).
-- 2. Tabella impostazioni_utente: preferenze sincronizzate tra dispositivi.
--
-- Da eseguire UNA volta nel SQL Editor di Supabase. È idempotente (si può rieseguire).
-- Le funzioni sono SECURITY INVOKER: la Row Level Security resta pienamente attiva.
-- Finché non viene eseguita, l'app usa automaticamente la modalità compatibile (client-side).
-- ============================================================

-- ------------------------------------------------------------
-- registra_movimenti: inserisce transazioni (e lotti ETF), aggiorna saldi e obiettivo
-- p_transazioni:   [{importo, data, nota, conto_id, categoria_id}]
-- p_movimenti_etf: [{etf_id, data, importo_investito, prezzo_eseguito, quantita_comprata}]
-- Ritorna le transazioni inserite (jsonb array).
-- ------------------------------------------------------------
create or replace function public.registra_movimenti(
  p_transazioni jsonb default '[]'::jsonb,
  p_aggiorna_saldi boolean default true,
  p_obiettivo_id uuid default null,
  p_obiettivo_delta double precision default 0,
  p_movimenti_etf jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_inserite jsonb;
  v_richieste integer;
  v_n integer;
begin
  v_richieste := jsonb_array_length(coalesce(p_transazioni, '[]'::jsonb));

  -- IDEMPOTENTE: gli id arrivano dal client; un secondo invio della stessa operazione
  -- (coda offline, risposta di rete persa) non inserisce nulla e non tocca i saldi.
  with ins as (
    insert into public.transazioni (id, importo, data, nota, conto_id, categoria_id)
    select coalesce(x.id, gen_random_uuid()), x.importo, coalesce(x.data, now()), coalesce(x.nota, ''), x.conto_id, x.categoria_id
    from jsonb_to_recordset(coalesce(p_transazioni, '[]'::jsonb))
      as x(id uuid, importo double precision, data timestamptz, nota text, conto_id uuid, categoria_id uuid)
    on conflict (id) do nothing
    returning *
  )
  select coalesce(jsonb_agg(to_jsonb(ins)), '[]'::jsonb) into v_inserite from ins;

  v_n := jsonb_array_length(v_inserite);

  -- Operazione già registrata in precedenza: niente da fare
  if v_richieste > 0 and v_n = 0 then
    return v_inserite;
  end if;

  if p_aggiorna_saldi then
    update public.conti c
       set saldo_iniziale = c.saldo_iniziale + d.delta
      from (
        select x.conto_id, sum(x.importo) as delta
          from jsonb_to_recordset(v_inserite) as x(importo double precision, conto_id uuid)
         where x.conto_id is not null
         group by x.conto_id
      ) d
     where c.id = d.conto_id;
  end if;

  if p_obiettivo_id is not null and coalesce(p_obiettivo_delta, 0) <> 0 then
    update public.obiettivi
       set importo_attuale = greatest(0, importo_attuale + p_obiettivo_delta)
     where id = p_obiettivo_id;
  end if;

  insert into public.movimenti_etf (id, etf_id, data, importo_investito, prezzo_eseguito, quantita_comprata)
  select coalesce(x.id, gen_random_uuid()), x.etf_id, coalesce(x.data, now()), x.importo_investito, x.prezzo_eseguito, x.quantita_comprata
    from jsonb_to_recordset(coalesce(p_movimenti_etf, '[]'::jsonb))
      as x(id uuid, etf_id uuid, data timestamptz, importo_investito double precision,
           prezzo_eseguito double precision, quantita_comprata double precision)
  on conflict (id) do nothing;

  return v_inserite;
end;
$$;

-- ------------------------------------------------------------
-- elimina_movimenti: elimina transazioni e ripristina i saldi (ed eventualmente l'obiettivo)
-- ------------------------------------------------------------
create or replace function public.elimina_movimenti(
  p_ids uuid[],
  p_obiettivo_id uuid default null,
  p_obiettivo_delta double precision default 0
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_count integer;
begin
  with del as (
    delete from public.transazioni where id = any(p_ids) returning conto_id, importo
  ), agg as (
    select conto_id, sum(importo) as delta, count(*) as n from del group by conto_id
  ), upd as (
    update public.conti c
       set saldo_iniziale = c.saldo_iniziale - agg.delta
      from agg
     where c.id = agg.conto_id
    returning 1
  )
  select coalesce(sum(n), 0)::integer into v_count from agg;

  if p_obiettivo_id is not null and coalesce(p_obiettivo_delta, 0) <> 0 then
    update public.obiettivi
       set importo_attuale = greatest(0, importo_attuale + p_obiettivo_delta)
     where id = p_obiettivo_id;
  end if;

  return v_count;
end;
$$;

-- ------------------------------------------------------------
-- modifica_transazione: aggiorna una transazione spostando correttamente i saldi
-- ------------------------------------------------------------
create or replace function public.modifica_transazione(
  p_id uuid,
  p_importo double precision,
  p_data timestamptz,
  p_nota text,
  p_conto_id uuid,
  p_categoria_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old public.transazioni%rowtype;
  v_new public.transazioni%rowtype;
begin
  select * into v_old from public.transazioni where id = p_id for update;
  if not found then
    raise exception 'Transazione non trovata';
  end if;

  update public.conti set saldo_iniziale = saldo_iniziale - v_old.importo where id = v_old.conto_id;

  update public.transazioni
     set importo = p_importo, data = p_data, nota = coalesce(p_nota, ''),
         conto_id = p_conto_id, categoria_id = p_categoria_id
   where id = p_id
  returning * into v_new;

  update public.conti set saldo_iniziale = saldo_iniziale + p_importo where id = p_conto_id;

  return to_jsonb(v_new);
end;
$$;

-- ------------------------------------------------------------
-- processa_scadenza: "prenota" una scadenza ricorrente e registra i movimenti in modo atomico.
-- Se un altro dispositivo l'ha già processata (data diversa) ritorna false e non scrive nulla.
-- ------------------------------------------------------------
create or replace function public.processa_scadenza(
  p_spesa_id uuid,
  p_scadenza_attesa timestamptz,
  p_prossima timestamptz,
  p_transazioni jsonb default '[]'::jsonb,
  p_obiettivo_id uuid default null,
  p_obiettivo_delta double precision default 0,
  p_movimenti_etf jsonb default '[]'::jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update public.spese_ricorrenti
     set data_prossima_scadenza = p_prossima
   where id = p_spesa_id
     and data_prossima_scadenza = p_scadenza_attesa;

  if not found then
    return false;
  end if;

  perform public.registra_movimenti(p_transazioni, true, p_obiettivo_id, p_obiettivo_delta, p_movimenti_etf);
  return true;
end;
$$;

revoke execute on function public.registra_movimenti(jsonb, boolean, uuid, double precision, jsonb) from anon;
revoke execute on function public.elimina_movimenti(uuid[], uuid, double precision) from anon;
revoke execute on function public.modifica_transazione(uuid, double precision, timestamptz, text, uuid, uuid) from anon;
revoke execute on function public.processa_scadenza(uuid, timestamptz, timestamptz, jsonb, uuid, double precision, jsonb) from anon;

grant execute on function public.registra_movimenti(jsonb, boolean, uuid, double precision, jsonb) to authenticated;
grant execute on function public.elimina_movimenti(uuid[], uuid, double precision) to authenticated;
grant execute on function public.modifica_transazione(uuid, double precision, timestamptz, text, uuid, uuid) to authenticated;
grant execute on function public.processa_scadenza(uuid, timestamptz, timestamptz, jsonb, uuid, double precision, jsonb) to authenticated;

-- ------------------------------------------------------------
-- IMPOSTAZIONI UTENTE (sincronizzate tra PC e smartphone)
-- ------------------------------------------------------------
create table if not exists public.impostazioni_utente (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  dati jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.impostazioni_utente enable row level security;
grant select, insert, update, delete on public.impostazioni_utente to authenticated;

drop policy if exists "impostazioni_utente_owner" on public.impostazioni_utente;
create policy "impostazioni_utente_owner" on public.impostazioni_utente
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Aggiorna la cache dello schema di PostgREST (le nuove funzioni diventano subito visibili)
notify pgrst, 'reload schema';
