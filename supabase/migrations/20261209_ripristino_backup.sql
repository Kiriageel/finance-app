-- Ripristino del backup in un'unica transazione: o vengono sostituiti tutti i dati, o non cambia nulla
-- (se la rete cade o un dato non è valido, i dati attuali restano intatti).
-- Il client (utils/backup.js → preparaRipristino) prepara già le righe con id e collegamenti risolti.
-- security invoker: valgono le policy RLS, quindi si cancellano e si scrivono solo i dati dell'utente.
-- Idempotente: si può eseguire più volte nel SQL Editor di Supabase.

create or replace function public.ripristina_backup(p_dati jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Utente non autenticato' using errcode = '28000';
  end if;
  if jsonb_typeof(p_dati) is distinct from 'object' then
    raise exception 'Dati di ripristino non validi' using errcode = '22023';
  end if;

  -- 1. Via i dati attuali (prima chi punta ad altre tabelle)
  delete from public.spese_ricorrenti where user_id = v_uid;
  delete from public.transazioni where user_id = v_uid;
  delete from public.movimenti_etf where user_id = v_uid;
  delete from public.storico_valori_fisici where user_id = v_uid;
  delete from public.investimenti_finanziari where user_id = v_uid;
  delete from public.investimenti_fisici where user_id = v_uid;
  delete from public.categorie_investimento where user_id = v_uid;
  delete from public.obiettivi where user_id = v_uid;
  delete from public.conti where user_id = v_uid;
  delete from public.categorie where user_id = v_uid;

  -- 2. Dati del backup (user_id dal default auth.uid())
  insert into public.conti (id, nome, saldo_iniziale)
    select id, nome, coalesce(saldo_iniziale, 0)
    from jsonb_populate_recordset(null::public.conti, coalesce(p_dati->'conti', '[]'::jsonb));

  insert into public.categorie (id, nome, is_entrata, icona, colore_hex)
    select id, nome, coalesce(is_entrata, false), coalesce(icona, 'tag'), coalesce(colore_hex, '#3B82F6')
    from jsonb_populate_recordset(null::public.categorie, coalesce(p_dati->'categorie', '[]'::jsonb));

  insert into public.obiettivi (id, nome, importo_target, importo_attuale)
    select id, nome, coalesce(importo_target, 0), coalesce(importo_attuale, 0)
    from jsonb_populate_recordset(null::public.obiettivi, coalesce(p_dati->'obiettivi', '[]'::jsonb));

  insert into public.categorie_investimento (id, nome)
    select id, nome
    from jsonb_populate_recordset(null::public.categorie_investimento, coalesce(p_dati->'categorie_investimento', '[]'::jsonb));

  insert into public.investimenti_fisici (id, nome, categoria, prezzo_acquisto, data_acquisto, valore_stimato, is_venduto)
    select id, nome, coalesce(categoria, 'Collezionismo'), coalesce(prezzo_acquisto, 0), coalesce(data_acquisto, now()),
           coalesce(valore_stimato, 0), coalesce(is_venduto, false)
    from jsonb_populate_recordset(null::public.investimenti_fisici, coalesce(p_dati->'investimenti_fisici', '[]'::jsonb));

  insert into public.storico_valori_fisici (id, investimento_id, data, valore)
    select id, investimento_id, coalesce(data, now()), coalesce(valore, 0)
    from jsonb_populate_recordset(null::public.storico_valori_fisici, coalesce(p_dati->'storico_valori_fisici', '[]'::jsonb));

  insert into public.investimenti_finanziari (id, simbolo, nome)
    select id, simbolo, nome
    from jsonb_populate_recordset(null::public.investimenti_finanziari, coalesce(p_dati->'investimenti_finanziari', '[]'::jsonb));

  insert into public.movimenti_etf (id, etf_id, data, importo_investito, prezzo_eseguito, quantita_comprata)
    select id, etf_id, coalesce(data, now()), coalesce(importo_investito, 0), coalesce(prezzo_eseguito, 0), coalesce(quantita_comprata, 0)
    from jsonb_populate_recordset(null::public.movimenti_etf, coalesce(p_dati->'movimenti_etf', '[]'::jsonb));

  insert into public.transazioni (id, importo, data, nota, tags, conto_id, categoria_id)
    select id, importo, coalesce(data, now()), coalesce(nota, ''), coalesce(tags, '{}'), conto_id, categoria_id
    from jsonb_populate_recordset(null::public.transazioni, coalesce(p_dati->'transazioni', '[]'::jsonb));

  insert into public.spese_ricorrenti (id, nome, importo, frequenza, data_prossima_scadenza, conto_id, categoria_id,
                                       conto_destinazione_id, etf_collegato_id, obiettivo_collegato_id)
    select id, nome, coalesce(importo, 0), coalesce(frequenza, 'Mensile'), coalesce(data_prossima_scadenza, now()), conto_id,
           categoria_id, conto_destinazione_id, etf_collegato_id, obiettivo_collegato_id
    from jsonb_populate_recordset(null::public.spese_ricorrenti, coalesce(p_dati->'spese_ricorrenti', '[]'::jsonb));

  return jsonb_build_object(
    'conti', (select count(*) from public.conti where user_id = v_uid),
    'transazioni', (select count(*) from public.transazioni where user_id = v_uid),
    'automazioni', (select count(*) from public.spese_ricorrenti where user_id = v_uid)
  );
end;
$$;

revoke all on function public.ripristina_backup(jsonb) from public, anon;
grant execute on function public.ripristina_backup(jsonb) to authenticated;

notify pgrst, 'reload schema';
