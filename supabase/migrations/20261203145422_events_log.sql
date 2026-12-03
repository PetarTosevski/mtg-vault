-- The collection log on the server (rule 8): every event, per owner, in the
-- order the server received it. The app never writes this table directly. It
-- pushes through public.push_events(), which validates each event against the
-- same rules as the protocol's zod schemas (rule 6) and stores it once (rule 11).
-- It reads its own rows only (row level security), in owner_seq order.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.events (
  owner_id uuid not null references auth.users (id) on delete cascade,
  -- Gap-free per owner, assigned under a per-owner lock: a client that pulled
  -- up to N never misses an event that commits later with a smaller number.
  owner_seq bigint not null check (owner_seq > 0),
  id uuid not null,
  schema_version integer not null,
  type text not null,
  body jsonb not null,
  received_at timestamptz not null default now(),
  primary key (owner_id, owner_seq),
  unique (owner_id, id)
);

comment on table public.events is
  'Append-only collection log per owner. Written only by push_events(); read by owners via RLS.';

alter table public.events enable row level security;

create policy "owners read their own events"
  on public.events for select
  to authenticated
  using (owner_id = (select auth.uid()));

-- Reads only: no insert, update or delete through the Data API (rule 8).
revoke all on table public.events from public, anon, authenticated;
grant select on table public.events to authenticated;

-- Mirrors packages/protocol (VaultEvent, schemaVersion 1). Change both together:
-- an event the server accepts must always parse in the app.
create function private.check_vault_event(e jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  uuid_re constant text :=
    '^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}'
    '|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$';
  at_re constant text := '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?Z$';
  attributes jsonb;
  destination jsonb;
begin
  if jsonb_typeof(e) is distinct from 'object' then
    raise exception 'an event must be an object' using errcode = '22023';
  end if;
  if pg_column_size(e) > 8192 then
    raise exception 'event % is too large', e ->> 'id' using errcode = '22023';
  end if;
  if e -> 'schemaVersion' is distinct from '1'::jsonb then
    raise exception 'event % has an unsupported schemaVersion', e ->> 'id' using errcode = '22023';
  end if;
  if jsonb_typeof(e -> 'id') is distinct from 'string' or (e ->> 'id') !~ uuid_re then
    raise exception 'event id must be a uuid' using errcode = '22023';
  end if;
  if jsonb_typeof(e -> 'at') is distinct from 'string' or (e ->> 'at') !~ at_re then
    raise exception 'event % has an invalid time', e ->> 'id' using errcode = '22023';
  end if;
  perform (e ->> 'at')::timestamptz; -- rejects impossible dates such as 2026-02-30

  case e ->> 'type'
    when 'copy.added' then
      if (select count(*) from jsonb_object_keys(e)) <> 8
        or not (e ?& array['schemaVersion', 'id', 'at', 'type', 'copyId', 'printingId', 'attributes', 'to']) then
        raise exception 'event % must have exactly the copy.added fields', e ->> 'id' using errcode = '22023';
      end if;
      if jsonb_typeof(e -> 'copyId') is distinct from 'string' or (e ->> 'copyId') !~ uuid_re
        or jsonb_typeof(e -> 'printingId') is distinct from 'string' or (e ->> 'printingId') !~ uuid_re then
        raise exception 'event % needs uuid copyId and printingId', e ->> 'id' using errcode = '22023';
      end if;

      attributes := e -> 'attributes';
      if jsonb_typeof(attributes) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(attributes)) <> 3
        or not (attributes ?& array['finish', 'condition', 'language'])
        or jsonb_typeof(attributes -> 'finish') is distinct from 'string'
        or (attributes ->> 'finish') not in ('nonfoil', 'foil', 'etched')
        or jsonb_typeof(attributes -> 'condition') is distinct from 'string'
        or (attributes ->> 'condition') not in ('NM', 'LP', 'MP', 'HP', 'DMG')
        or jsonb_typeof(attributes -> 'language') is distinct from 'string'
        or (attributes ->> 'language') !~ '^[a-z]{2,3}$' then
        raise exception 'event % has invalid copy attributes', e ->> 'id' using errcode = '22023';
      end if;

      destination := e -> 'to';
      if jsonb_typeof(destination) is distinct from 'object'
        or destination is distinct from '{"kind": "unfiled"}'::jsonb then
        raise exception 'event % has an unknown location', e ->> 'id' using errcode = '22023';
      end if;
    else
      raise exception 'event % has an unknown type', e ->> 'id' using errcode = '22023';
  end case;
end;
$$;

-- Stores the caller's events in order, skipping ids they already pushed.
-- All or nothing: one invalid event rejects the whole batch.
-- Returns how many events were new.
create function public.push_events(events jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me constant uuid := auth.uid();
  e jsonb;
  last_seq bigint;
  stored integer := 0;
begin
  if me is null then
    raise exception 'sign in to push events' using errcode = '42501';
  end if;
  if jsonb_typeof(events) is distinct from 'array' then
    raise exception 'push an array of events' using errcode = '22023';
  end if;
  if jsonb_array_length(events) > 500 then
    raise exception 'push at most 500 events at a time' using errcode = '54000';
  end if;

  for e in select value from jsonb_array_elements(events) loop
    perform private.check_vault_event(e);
  end loop;

  -- One push per owner at a time keeps owner_seq gap-free and in commit order.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  select coalesce(max(owner_seq), 0) into last_seq from public.events where owner_id = me;

  for e in select value from jsonb_array_elements(events) with ordinality as t (value, n) order by n loop
    insert into public.events (owner_id, owner_seq, id, schema_version, type, body)
    values (me, last_seq + 1, (e ->> 'id')::uuid, 1, e ->> 'type', e)
    on conflict (owner_id, id) do nothing;
    if found then
      last_seq := last_seq + 1;
      stored := stored + 1;
    end if;
  end loop;

  return stored;
end;
$$;

revoke all on function public.push_events(jsonb) from public, anon;
grant execute on function public.push_events(jsonb) to authenticated;

-- Signed-in clients hear about their own new events (RLS applies) and pull.
alter publication supabase_realtime add table public.events;
