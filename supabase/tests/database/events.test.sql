-- pgTAP: the server's collection log (migration events_log).
-- Runs in one transaction that is rolled back: the users and events below never persist.
-- Run with: pnpm db:test (each TAP line is collected in `tap`, returned at the end).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

create temp table tap (at timestamptz not null default clock_timestamp(), line text);
grant insert on tap to anon, authenticated;

insert into tap (line) select plan(19);

insert into auth.users (id, email)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner-a@test.invalid'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'owner-b@test.invalid');

-- A schema-valid copy.added event (as packages/protocol builds it), with overrides.
create function pg_temp.ev(n integer, overrides jsonb default '{}')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'schemaVersion', 1,
    'id', format('00000000-0000-4000-8000-%s', lpad(n::text, 12, '0')),
    'at', '2026-12-03T12:00:00.000Z',
    'type', 'copy.added',
    'copyId', format('00000000-0000-4000-9000-%s', lpad(n::text, 12, '0')),
    'printingId', 'e8a3b8d1-6b0e-4d0c-9a52-5b6f7f2a1c3d',
    'attributes', jsonb_build_object('finish', 'nonfoil', 'condition', 'NM', 'language', 'en'),
    'to', jsonb_build_object('kind', 'unfiled')
  ) || overrides
$$;
grant execute on function pg_temp.ev(integer, jsonb) to anon, authenticated;

-- Signed out ------------------------------------------------------------------
set local role anon;
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(1))) $$,
  '42501', null, 'a signed-out visitor cannot push'
);
insert into tap (line) select throws_ok($$ select count(*) from public.events $$, '42501', null, 'a signed-out visitor cannot read events');
reset role;

-- Owner A ---------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "role": "authenticated"}';

insert into tap (line) select is(public.push_events(jsonb_build_array(pg_temp.ev(1), pg_temp.ev(2))), 2, 'pushing two new events stores two');
insert into tap (line) select is(
  public.push_events(jsonb_build_array(pg_temp.ev(1), pg_temp.ev(2), pg_temp.ev(3))), 1,
  'pushing them again stores only the new one (rule 11)'
);
insert into tap (line) select is(
  public.push_events(jsonb_build_array(pg_temp.ev(4), pg_temp.ev(4))), 1,
  'a repeated id within one push is stored once'
);
insert into tap (line) select results_eq(
  $$ select owner_seq, id::text from public.events order by owner_seq $$,
  $$ values (1::bigint, '00000000-0000-4000-8000-000000000001'),
            (2::bigint, '00000000-0000-4000-8000-000000000002'),
            (3::bigint, '00000000-0000-4000-8000-000000000003'),
            (4::bigint, '00000000-0000-4000-8000-000000000004') $$,
  'owner_seq is gap-free and in push order'
);
insert into tap (line) select is(
  (select body from public.events where owner_seq = 1), pg_temp.ev(1),
  'the stored body is the event exactly as pushed'
);

insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(5, '{"type": "copy.lost"}'))) $$,
  '22023', null, 'an unknown event type is rejected'
);
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(5, '{"schemaVersion": 2}'))) $$,
  '22023', null, 'an unknown schemaVersion is rejected'
);
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(5, '{"extra": true}'))) $$,
  '22023', null, 'an unknown field is rejected'
);
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(5, '{"printingId": "Sol Ring"}'))) $$,
  '22023', null, 'a card name instead of a printing id is rejected (rule 10)'
);
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(
       pg_temp.ev(5, '{"attributes": {"finish": "shiny", "condition": "NM", "language": "en"}}'))) $$,
  '22023', null, 'an unknown finish is rejected'
);
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(5, '{"at": "2026-02-30T12:00:00Z"}'))) $$,
  '22008', null, 'an impossible date is rejected'
);
insert into tap (line) select throws_ok(
  $$ select public.push_events(jsonb_build_array(pg_temp.ev(5), pg_temp.ev(6, '{"to": {"kind": "binder"}}'))) $$,
  '22023', null, 'one invalid event rejects the whole push'
);
insert into tap (line) select is((select count(*) from public.events), 4::bigint, 'nothing from the rejected pushes was stored');

insert into tap (line) select throws_ok(
  $$ insert into public.events (owner_id, owner_seq, id, schema_version, type, body)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 99, gen_random_uuid(), 1, 'copy.added', '{}') $$,
  '42501', null, 'events cannot be inserted directly, only pushed'
);
insert into tap (line) select throws_ok(
  $$ delete from public.events $$,
  '42501', null, 'events cannot be deleted: the log is append-only (rule 8)'
);

-- Owner B ---------------------------------------------------------------------
set local request.jwt.claims to '{"sub": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "role": "authenticated"}';

insert into tap (line) select is((select count(*) from public.events), 0::bigint, 'another user cannot read owner A''s events (RLS)');
insert into tap (line) select is(
  public.push_events(jsonb_build_array(pg_temp.ev(1))), 1,
  'another user''s events are their own, even with the same event id'
);

reset role;
insert into tap (line) select * from finish();
select line from tap order by at;
rollback;
