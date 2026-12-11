-- PixelLab: esquema inicial, seguridad y reglas del muro.
-- Se puede ejecutar de nuevo en un proyecto limpio.

create schema if not exists pixellab_private;
revoke all on schema pixellab_private from public, anon, authenticated;

create or replace function pixellab_private.palette_color(p_index text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select case lower(p_index)
    when '0' then '#000000'
    when '1' then '#ffffff'
    when '2' then '#7f7f7f'
    when '3' then '#c3c3c3'
    when '4' then '#e81416'
    when '5' then '#ffa500'
    when '6' then '#faeb36'
    when '7' then '#79c314'
    when '8' then '#00a86b'
    when '9' then '#487de7'
    when 'a' then '#4b369d'
    when 'b' then '#70369d'
    when 'c' then '#ff69b4'
    when 'd' then '#8b4513'
    when 'e' then '#00ffff'
    when 'f' then '#3ecf8e'
    else null
  end;
$$;

create or replace function pixellab_private.is_palette_color(p_color text)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select lower(p_color) = any (array[
    '#000000', '#ffffff', '#7f7f7f', '#c3c3c3',
    '#e81416', '#ffa500', '#faeb36', '#79c314',
    '#00a86b', '#487de7', '#4b369d', '#70369d',
    '#ff69b4', '#8b4513', '#00ffff', '#3ecf8e'
  ]::text[]);
$$;

create or replace function pixellab_private.is_valid_stencil(p_stencil jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  row_value text;
begin
  if p_stencil is null or jsonb_typeof(p_stencil) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(p_stencil) <> 16 then
    return false;
  end if;

  for row_value in
    select value #>> '{}'
    from jsonb_array_elements(p_stencil) as stencil_values(value)
  loop
    if row_value is null or length(row_value) <> 16 or row_value !~ '^[0-9a-f.]{16}$' then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

create table if not exists public.pixels (
  x integer not null check (x between 0 and 255),
  y integer not null check (y between 0 and 255),
  color text not null check (pixellab_private.is_palette_color(color)),
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  primary key (x, y)
);

create table if not exists public.players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  charges integer not null default 10 check (charges between 0 and 10),
  last_refill timestamptz not null default now(),
  pixels_placed integer not null default 0 check (pixels_placed >= 0)
);

create table if not exists public.rounds (
  id bigserial primary key,
  theme text not null,
  critic text,
  zone_x integer not null check (zone_x between 0 and 240 and zone_x % 16 = 0),
  zone_y integer not null check (zone_y between 0 and 240 and zone_y % 16 = 0),
  size integer not null default 16 check (size = 16),
  stencil jsonb not null check (pixellab_private.is_valid_stencil(stencil)),
  status text not null default 'active' check (status in ('active', 'judged')),
  score integer check (score between 0 and 100),
  mvp text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null
);

-- Este registro conserva cada aporte correcto para que el MVP no dependa
-- únicamente del último color guardado en la tabla pixels.
create table if not exists pixellab_private.round_contributions (
  id bigserial primary key,
  round_id bigint not null references public.rounds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  x integer not null check (x between 0 and 255),
  y integer not null check (y between 0 and 255),
  placed_at timestamptz not null default now()
);

create index if not exists round_contributions_round_user_idx
  on pixellab_private.round_contributions (round_id, user_id);

alter table public.pixels enable row level security;
alter table public.players enable row level security;
alter table public.rounds enable row level security;
alter table pixellab_private.round_contributions enable row level security;

revoke all on function pixellab_private.palette_color(text) from public, anon, authenticated;
revoke all on function pixellab_private.is_palette_color(text) from public, anon, authenticated;
revoke all on function pixellab_private.is_valid_stencil(jsonb) from public, anon, authenticated;

drop policy if exists "El muro se puede leer públicamente" on public.pixels;
create policy "El muro se puede leer públicamente"
  on public.pixels for select to anon, authenticated using (true);

drop policy if exists "Las rondas se pueden leer públicamente" on public.rounds;
create policy "Las rondas se pueden leer públicamente"
  on public.rounds for select to anon, authenticated using (true);

drop policy if exists "Cada pintor ve su propio estado" on public.players;
create policy "Cada pintor ve su propio estado"
  on public.players for select to authenticated
  using ((select auth.uid()) = user_id);

grant usage on schema public to anon, authenticated, service_role;
grant select on public.pixels, public.rounds to anon, authenticated;
grant select on public.players to authenticated;
grant all on public.pixels, public.players, public.rounds to service_role;
grant usage, select on sequence public.rounds_id_seq to service_role;
revoke insert, update, delete, truncate, references, trigger
  on public.pixels, public.players, public.rounds
  from anon, authenticated;

create or replace function public.place_pixel(p_x integer, p_y integer, p_color text)
returns json
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_player public.players%rowtype;
  v_round public.rounds%rowtype;
  v_refills integer;
  v_charges integer;
  v_next_in integer;
  v_stencil_id text;
  v_bonus boolean := false;
begin
  if v_user_id is null then
    return json_build_object('ok', false, 'error', 'authentication_required', 'charges', 0);
  end if;
  if p_x is null or p_y is null or p_x not between 0 and 255 or p_y not between 0 and 255 then
    return json_build_object('ok', false, 'error', 'pixel_out_of_bounds');
  end if;
  if p_color is null or not pixellab_private.is_palette_color(p_color) then
    return json_build_object('ok', false, 'error', 'invalid_palette_color');
  end if;

  insert into public.players (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  select * into v_player
  from public.players
  where user_id = v_user_id
  for update;

  v_refills := greatest(
    0,
    floor(extract(epoch from (v_now - v_player.last_refill)) / 15)::integer
  );
  v_charges := least(10, v_player.charges + v_refills);
  if v_charges >= 10 then
    v_player.last_refill := v_now;
  else
    v_player.last_refill := v_player.last_refill + make_interval(secs => v_refills * 15);
  end if;

  select * into v_round
  from public.rounds
  where status = 'active' and starts_at <= v_now and ends_at > v_now
  order by id desc
  limit 1;

  if found
    and p_x >= v_round.zone_x and p_x < v_round.zone_x + v_round.size
    and p_y >= v_round.zone_y and p_y < v_round.zone_y + v_round.size
  then
    v_stencil_id := substr(
      v_round.stencil ->> (p_y - v_round.zone_y),
      (p_x - v_round.zone_x) + 1,
      1
    );
    v_bonus := coalesce(
      v_stencil_id <> '.'
        and pixellab_private.palette_color(v_stencil_id) = lower(p_color),
      false
    );
  end if;

  if v_charges < 1 and not v_bonus then
    v_next_in := greatest(
      0,
      ceil(extract(epoch from (v_player.last_refill + interval '15 seconds' - v_now)))::integer
    );
    update public.players
    set charges = v_charges, last_refill = v_player.last_refill
    where user_id = v_user_id;
    return json_build_object('ok', false, 'charges', 0, 'next_in', v_next_in, 'bonus', false);
  end if;

  insert into public.pixels (x, y, color, user_id, updated_at)
  values (p_x, p_y, lower(p_color), v_user_id, v_now)
  on conflict (x, y) do update
    set color = excluded.color,
        user_id = excluded.user_id,
        updated_at = excluded.updated_at;

  if v_round.id is not null
    and v_stencil_id is not null
    and v_stencil_id <> '.'
    and pixellab_private.palette_color(v_stencil_id) = lower(p_color)
  then
    insert into pixellab_private.round_contributions (round_id, user_id, x, y, placed_at)
    values (v_round.id, v_user_id, p_x, p_y, v_now);
  end if;

  if not v_bonus and v_charges >= 10 then
    v_player.last_refill := v_now;
  end if;
  if v_bonus then
    v_charges := v_charges;
  else
    v_charges := v_charges - 1;
  end if;

  update public.players
  set charges = v_charges,
      last_refill = v_player.last_refill,
      pixels_placed = pixels_placed + 1
  where user_id = v_user_id;

  if v_charges >= 10 then
    v_next_in := 0;
  else
    v_next_in := greatest(
      0,
      ceil(extract(epoch from (v_player.last_refill + interval '15 seconds' - v_now)))::integer
    );
  end if;

  return json_build_object(
    'ok', true,
    'charges', v_charges,
    'next_in', v_next_in,
    'bonus', v_bonus
  );
end;
$$;

create or replace function public.my_status()
returns json
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_player public.players%rowtype;
  v_refills integer;
  v_charges integer;
  v_next_in integer;
begin
  if v_user_id is null then
    return json_build_object('charges', 0, 'next_in', 0, 'pixels_placed', 0);
  end if;

  insert into public.players (user_id) values (v_user_id)
  on conflict (user_id) do nothing;

  select * into v_player
  from public.players
  where user_id = v_user_id
  for update;

  v_refills := greatest(
    0,
    floor(extract(epoch from (v_now - v_player.last_refill)) / 15)::integer
  );
  v_charges := least(10, v_player.charges + v_refills);
  if v_charges >= 10 then
    v_player.last_refill := v_now;
    v_next_in := 0;
  else
    v_player.last_refill := v_player.last_refill + make_interval(secs => v_refills * 15);
    v_next_in := greatest(
      0,
      ceil(extract(epoch from (v_player.last_refill + interval '15 seconds' - v_now)))::integer
    );
  end if;

  update public.players
  set charges = v_charges, last_refill = v_player.last_refill
  where user_id = v_user_id;

  return json_build_object(
    'charges', v_charges,
    'next_in', v_next_in,
    'pixels_placed', v_player.pixels_placed
  );
end;
$$;

create or replace function public.get_board()
returns json
language sql
stable
set search_path = pg_catalog
as $$
  select coalesce(
    json_agg(json_build_array(p.x, p.y, p.color) order by p.y, p.x),
    '[]'::json
  )
  from public.pixels as p;
$$;

create or replace function public.leaderboard(p_limit integer default 10)
returns table(player text, pixels integer)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_role text := auth.jwt() ->> 'role';
begin
  if coalesce(v_role, '') not in ('anon', 'authenticated', 'service_role')
    or (v_role = 'authenticated' and auth.uid() is null)
  then
    raise exception 'No autorizado';
  end if;

  return query
  select
    'Pintor-' || left(p.user_id::text, 4) as player,
    p.pixels_placed as pixels
  from public.players as p
  order by p.pixels_placed desc, p.user_id
  limit least(greatest(coalesce(p_limit, 10), 1), 20);
end;
$$;

create or replace function public.round_score(p_round_id bigint)
returns json
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  v_role text := auth.jwt() ->> 'role';
  v_round public.rounds%rowtype;
  v_total integer;
  v_matched integer;
  v_mvp text;
begin
  if v_role <> 'service_role' or auth.uid() is not null then
    raise exception 'No autorizado';
  end if;

  select * into v_round
  from public.rounds
  where id = p_round_id;
  if not found then
    return json_build_object('error', 'round_not_found');
  end if;

  select
    (count(*) filter (where cells.stencil_id <> '.'))::integer,
    (count(*) filter (
      where cells.stencil_id <> '.'
        and lower(p.color) = pixellab_private.palette_color(cells.stencil_id)
    ))::integer
  into v_total, v_matched
  from generate_series(0, 15) as stencil_rows(row_index)
  cross join generate_series(0, 15) as stencil_columns(column_index)
  cross join lateral (
    select substr(
      v_round.stencil ->> stencil_rows.row_index,
      stencil_columns.column_index + 1,
      1
    ) as stencil_id
  ) as cells
  left join public.pixels as p
    on p.x = v_round.zone_x + stencil_columns.column_index
   and p.y = v_round.zone_y + stencil_rows.row_index;

  select 'Pintor-' || left(contributions.user_id::text, 4)
  into v_mvp
  from pixellab_private.round_contributions as contributions
  where contributions.round_id = p_round_id
  group by contributions.user_id
  order by count(*) desc, contributions.user_id
  limit 1;

  return json_build_object(
    'score', case when v_total = 0 then 0 else round((v_matched::numeric * 100) / v_total)::integer end,
    'matched', coalesce(v_matched, 0),
    'total', coalesce(v_total, 0),
    'mvp', v_mvp
  );
end;
$$;

revoke all on function public.place_pixel(integer, integer, text) from public, anon;
revoke all on function public.my_status() from public, anon;
revoke all on function public.get_board() from public;
revoke all on function public.leaderboard(integer) from public;
revoke all on function public.round_score(bigint) from public, anon, authenticated;

grant execute on function public.place_pixel(integer, integer, text) to authenticated;
grant execute on function public.my_status() to authenticated;
grant execute on function public.get_board() to anon, authenticated;
grant execute on function public.leaderboard(integer) to anon, authenticated;
grant execute on function public.round_score(bigint) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'pixels'
    ) then
      execute 'alter publication supabase_realtime add table public.pixels';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'rounds'
    ) then
      execute 'alter publication supabase_realtime add table public.rounds';
    end if;
  end if;
end;
$$;
