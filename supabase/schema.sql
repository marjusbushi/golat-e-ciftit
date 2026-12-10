-- Golat e çiftit: skema e bazës së të dhënave (Supabase / Postgres).
-- Ekzekutoje një herë te Supabase > SQL Editor. Mund të ekzekutohet sërish pa dëm.

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  created_at timestamptz not null default now()
);

-- Një përdorues i përket vetëm një familjeje.
create table if not exists public.members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- Të gjitha të dhënat e aplikacionit: një rresht për çdo dokument.
-- col: config | incomes | moves | goals | checkins
create table if not exists public.docs (
  household_id uuid not null references public.households (id) on delete cascade,
  col text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (household_id, col, id)
);

create or replace function public.is_member(h uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where household_id = h and user_id = auth.uid());
$$;

alter table public.households enable row level security;
alter table public.members enable row level security;
alter table public.docs enable row level security;

drop policy if exists households_read on public.households;
create policy households_read on public.households for select to authenticated using (public.is_member(id));

drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (public.is_member(household_id));

drop policy if exists docs_all on public.docs;
create policy docs_all on public.docs for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

-- Krijon familjen, e bën thirrësin anëtar dhe vendos rregullat fillestare.
create or replace function public.create_household(p_me text, p_partner text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'Duhet të jesh i kyçur'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'Je tashmë në një familje'; end if;
  insert into households (name) values (coalesce(nullif(trim(p_me), ''), 'Familja')) returning id into h;
  insert into members (household_id, user_id) values (h, auth.uid());
  insert into docs (household_id, col, id, data) values (h, 'config', 'main', jsonb_build_object(
    'people', jsonb_build_array(
      jsonb_build_object('id', 'm', 'name', coalesce(nullif(trim(p_me), ''), 'Unë'), 'income', 0, 'uid', auth.uid()),
      jsonb_build_object('id', 'a', 'name', coalesce(nullif(trim(p_partner), ''), 'Partneri'), 'income', 0)),
    'fixed', jsonb_build_array(),
    'accounts', jsonb_build_array(
      jsonb_build_object('id', 'lllf', 'name', 'Liria financiare (LLLF)', 'pct', 35, 'shared', true),
      jsonb_build_object('id', 'qs', 'name', 'Qefe afatshkurtra', 'pct', 15, 'shared', false),
      jsonb_build_object('id', 'qg', 'name', 'Qefe afatgjata', 'pct', 10, 'shared', true),
      jsonb_build_object('id', 'ush', 'name', 'Ushqime', 'pct', 15, 'shared', true),
      jsonb_build_object('id', 'sp', 'name', 'Shpenzime të përditshme', 'pct', 25, 'shared', true))));
  return h;
end $$;

-- Partneri bashkohet me kodin e ftesës. Një familje ka më së shumti dy anëtarë.
create or replace function public.join_household(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'Duhet të jesh i kyçur'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'Je tashmë në një familje'; end if;
  select id into h from households where invite_code = lower(trim(p_code)) for update;
  if h is null then raise exception 'Kodi nuk u gjet'; end if;
  if (select count(*) from members where household_id = h) >= 2 then raise exception 'Kjo familje ka tashmë dy anëtarë'; end if;
  insert into members (household_id, user_id) values (h, auth.uid());
  return h;
end $$;

revoke all on function public.create_household(text, text) from public, anon;
revoke all on function public.join_household(text) from public, anon;
grant execute on function public.create_household(text, text) to authenticated;
grant execute on function public.join_household(text) to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant select on public.households, public.members to authenticated;
grant select, insert, update on public.docs to authenticated;

-- Sinkronizim i drejtpërdrejtë mes dy telefonave.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;
