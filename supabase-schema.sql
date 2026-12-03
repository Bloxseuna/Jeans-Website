create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'Member'
    check (role in ('Member', 'Tutor', 'Management')),
  phone text unique,
  qr_token_hash text unique
    check (qr_token_hash is null or qr_token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  check (phone is null or phone ~ '^\+?[0-9][0-9 ()-]{6,24}$'),
  check ((phone is null) = (qr_token_hash is null))
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

drop policy if exists "Users can read own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can read own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

create or replace function public.create_workspace_profile()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  normalized_email text := lower(coalesce(new.email, ''));
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    normalized_email,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(normalized_email, '@', 1)
    ),
    case
      when normalized_email in (
        'bloxseuna@gmail.com',
        'jean.dommisse@gmail.com'
      ) then 'Management'
      else 'Member'
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_workspace_profile() from public, anon, authenticated;
drop trigger if exists create_workspace_profile_after_signup on auth.users;
create trigger create_workspace_profile_after_signup
  after insert on auth.users
  for each row execute function public.create_workspace_profile();

insert into public.profiles (id, email, full_name, role)
select
  id,
  lower(email),
  coalesce(
    nullif(btrim(raw_user_meta_data ->> 'full_name'), ''),
    split_part(lower(email), '@', 1)
  ),
  case
    when lower(email) in (
      'bloxseuna@gmail.com',
      'jean.dommisse@gmail.com'
    ) then 'Management'
    else 'Member'
  end
from auth.users
where email is not null
on conflict (id) do update
set role = excluded.role
where public.profiles.email in (
  'bloxseuna@gmail.com',
  'jean.dommisse@gmail.com'
);

create or replace function public.register_workspace_phone(
  requested_phone text,
  requested_qr_token_hash text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if requested_phone !~ '^\+?[0-9][0-9 ()-]{6,24}$' then
    raise exception 'Enter a valid phone number with country code';
  end if;

  if requested_qr_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid workspace QR token';
  end if;

  update public.profiles
  set phone = btrim(requested_phone),
      qr_token_hash = requested_qr_token_hash
  where id = current_user_id
    and phone is null
    and qr_token_hash is null;

  if not found then
    raise exception 'Phone number and QR pass can only be registered once';
  end if;
end;
$$;

revoke all on function public.register_workspace_phone(text, text) from public, anon;
grant execute on function public.register_workspace_phone(text, text) to authenticated;

create or replace function public.rotate_workspace_qr_token(
  requested_qr_token_hash text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if requested_qr_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid workspace QR token';
  end if;

  update public.profiles
  set qr_token_hash = requested_qr_token_hash
  where id = current_user_id
    and phone is not null;

  if not found then
    raise exception 'Register a phone number before creating a QR pass';
  end if;
end;
$$;

revoke all on function public.rotate_workspace_qr_token(text) from public, anon;
grant execute on function public.rotate_workspace_qr_token(text) to authenticated;

create table if not exists public.workspace_posts (
  id uuid primary key default gen_random_uuid(),
  category text not null
    check (category in ('Announcement', 'Task', 'Info', 'Note')),
  title text not null check (length(btrim(title)) between 1 and 160),
  body text not null check (length(btrim(body)) between 1 and 10000),
  author_name text not null,
  author_role text not null check (author_role in ('Management')),
  created_at timestamptz not null default now()
);

alter table public.workspace_posts enable row level security;
revoke all on public.workspace_posts from anon, authenticated;
grant select, insert, delete on public.workspace_posts to authenticated;

drop policy if exists "Authenticated users can read workspace posts" on public.workspace_posts;
drop policy if exists "Management can insert workspace posts" on public.workspace_posts;
drop policy if exists "Management can delete workspace posts" on public.workspace_posts;
create policy "Authenticated users can read workspace posts"
  on public.workspace_posts for select
  to authenticated
  using (true);

create policy "Management can insert workspace posts"
  on public.workspace_posts for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'Management'
        and full_name = author_name
        and role = author_role
    )
  );

create policy "Management can delete workspace posts"
  on public.workspace_posts for delete
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'Management'
    )
  );

-- Assign Tutor roles from the Supabase SQL Editor, for example:
-- update public.profiles set role = 'Tutor' where email = 'tutor@example.com';
