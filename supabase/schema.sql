-- The app's copy of its data folder. Nothing here is reachable except through the three functions below,
-- and each of them refuses a caller who does not send the app's secret (only its SHA-256 is kept).
-- The warnings Supabase shows for "security definer function callable by anon" are meant: the secret is the lock.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.studio_secret (hash bytea primary key);
create table private.studio_pieces (
  path text not null,
  i int not null check (i >= 0),
  n int not null check (n >= 1),
  v text not null,
  data bytea not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (path, i)
);
alter table private.studio_secret enable row level security;
alter table private.studio_pieces enable row level security;

create function private.check_secret(secret text) returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from private.studio_secret s where s.hash = sha256(convert_to(coalesce(secret, ''), 'UTF8'))) then
    raise exception 'wrong database secret' using errcode = '28000';
  end if;
end $$;

-- guard 'none': always write. 'new': only if the piece does not exist. 'same': only if unchanged since `p_expect`.
create function public.studio_put(secret text, p_path text, p_i int, p_n int, p_v text, p_data text, p_guard text default 'none', p_expect timestamptz default null)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare written timestamptz;
begin
  perform private.check_secret(secret);
  if p_guard = 'new' then
    insert into private.studio_pieces (path, i, n, v, data) values (p_path, p_i, p_n, p_v, decode(p_data, 'base64'))
    on conflict (path, i) do nothing returning updated_at into written;
  elsif p_guard = 'same' then
    update private.studio_pieces set n = p_n, v = p_v, data = decode(p_data, 'base64'), updated_at = clock_timestamp()
    where path = p_path and i = p_i and updated_at = p_expect returning updated_at into written;
  elsif p_guard = 'none' then
    insert into private.studio_pieces (path, i, n, v, data) values (p_path, p_i, p_n, p_v, decode(p_data, 'base64'))
    on conflict (path, i) do update set n = excluded.n, v = excluded.v, data = excluded.data, updated_at = clock_timestamp()
    returning updated_at into written;
  end if;
  if written is null then
    raise exception 'the record was changed by another copy of the app' using errcode = '40001';
  end if;
  return written;
end $$;

create function public.studio_get(secret text, p_path text, p_i int)
returns table (v text, updated_at timestamptz) language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(secret);
  return query select s.v, s.updated_at from private.studio_pieces s where s.path = p_path and s.i = p_i;
end $$;

create function public.studio_list(secret text, p_offset int default 0, p_limit int default 5)
returns table (path text, i int, n int, v text, data text, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(secret);
  return query select s.path, s.i, s.n, s.v, encode(s.data, 'base64'), s.updated_at
    from private.studio_pieces s order by s.path, s.i offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 20);
end $$;

-- What is stored, without the bytes: the app starts from this and fetches a picture or film when it is asked for.
-- One jsonb value, so the API's limit on the number of rows cannot cut it short.
create function public.studio_index(secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(secret);
  return coalesce((select jsonb_agg(jsonb_build_object('path', s.path, 'i', s.i, 'n', s.n, 'v', s.v, 'updated_at', s.updated_at) order by s.path, s.i)
    from private.studio_pieces s), '[]'::jsonb);
end $$;

create function public.studio_piece(secret text, p_path text, p_i int) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(secret);
  return (select encode(s.data, 'base64') from private.studio_pieces s where s.path = p_path and s.i = p_i);
end $$;

revoke all on function public.studio_index(text) from public, authenticated;
revoke all on function public.studio_piece(text, text, int) from public, authenticated;
grant execute on function public.studio_index(text) to anon;
grant execute on function public.studio_piece(text, text, int) to anon;

-- The hosted app's secrets (OPENROUTER_API_KEY, MAX_SPEND_USD, CONTACT), so the host only needs DB_SECRET.
create table private.studio_config (name text primary key check (name ~ '^[A-Z_]+$'), value text not null);
alter table private.studio_config enable row level security;

create function public.studio_config(secret text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_secret(secret);
  return coalesce((select jsonb_object_agg(c.name, c.value) from private.studio_config c), '{}'::jsonb);
end $$;

create function public.studio_config_set(secret text, p_values jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare written int;
begin
  perform private.check_secret(secret);
  insert into private.studio_config (name, value) select e.key, e.value from jsonb_each_text(p_values) e
  on conflict (name) do update set value = excluded.value;
  get diagnostics written = row_count;
  return written;
end $$;

revoke all on function public.studio_config(text) from public, authenticated;
revoke all on function public.studio_config_set(text, jsonb) from public, authenticated;
grant execute on function public.studio_config(text) to anon;
grant execute on function public.studio_config_set(text, jsonb) to anon;

revoke all on function private.check_secret(text) from public, anon, authenticated;
revoke all on function public.studio_put(text, text, int, int, text, text, text, timestamptz) from public, authenticated;
revoke all on function public.studio_get(text, text, int) from public, authenticated;
revoke all on function public.studio_list(text, int, int) from public, authenticated;
grant execute on function public.studio_put(text, text, int, int, text, text, text, timestamptz) to anon;
grant execute on function public.studio_get(text, text, int) to anon;
grant execute on function public.studio_list(text, int, int) to anon;
