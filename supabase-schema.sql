create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'Member'
    check (role in ('Member', 'Tutor', 'Management')),
  phone text unique,
  qr_token_hash text unique,
  created_at timestamptz not null default now(),
  check (phone is null or phone ~ '^\+?[0-9][0-9 ()-]{6,24}$'),
  check ((phone is null) = (qr_token_hash is null))
);

alter table public.profiles
  drop constraint if exists profiles_qr_token_hash_check;
alter table public.profiles
  add constraint profiles_qr_token_hash_check
  check (qr_token_hash is null or length(qr_token_hash) in (60, 64));

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
revoke select (role, qr_token_hash),
  insert (role, qr_token_hash),
  update (role, qr_token_hash)
  on public.profiles from public, anon, authenticated;
grant select (id, email, full_name, phone, created_at) on public.profiles to authenticated;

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
    'Member'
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
  'Member'
from auth.users
where email is not null
on conflict (id) do nothing;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.workspace_role_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('Tutor', 'Management')),
  granted_at timestamptz not null default now()
);

-- Provision elevated access in the trusted Supabase SQL Editor using a verified auth.users.id:
-- insert into public.workspace_role_grants (user_id, role)
-- values ('<verified-user-uuid>', 'Management')
-- on conflict (user_id) do update set role = excluded.role, granted_at = now();
alter table public.workspace_role_grants enable row level security;
revoke all on public.workspace_role_grants from public, anon, authenticated;

create or replace function public.current_workspace_role()
returns text
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(
    (select role from public.workspace_role_grants where user_id = auth.uid()),
    'Member'
  );
$$;

revoke all on function public.current_workspace_role() from public, anon;
grant execute on function public.current_workspace_role() to authenticated;

create table if not exists public.workspace_admin_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  verified_at timestamptz not null,
  expires_at timestamptz not null
);

alter table public.workspace_admin_verifications enable row level security;
revoke all on public.workspace_admin_verifications from public, anon, authenticated;

create table if not exists public.workspace_passcode_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  locked_until timestamptz
);

alter table public.workspace_passcode_attempts enable row level security;
revoke all on public.workspace_passcode_attempts from public, anon, authenticated;

create or replace function public.workspace_admin_is_verified()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select public.current_workspace_role() = 'Management'
    and exists (
      select 1
      from public.workspace_admin_verifications
      where user_id = auth.uid()
        and expires_at > now()
    );
$$;

revoke all on function public.workspace_admin_is_verified() from public, anon;
grant execute on function public.workspace_admin_is_verified() to authenticated;

create or replace function public.verify_workspace_passcode(
  requested_passcode text,
  requested_purpose text default 'access'
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  verification_time timestamptz := clock_timestamp();
  stored_hash text;
  granted_role text;
  attempts public.workspace_passcode_attempts%rowtype;
  passcode_valid boolean := false;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if requested_purpose not in ('access', 'management', 'rotation') then
    raise exception 'Invalid passcode verification purpose';
  end if;

  insert into public.workspace_passcode_attempts (user_id)
  values (current_user_id)
  on conflict (user_id) do nothing;

  select *
  into attempts
  from public.workspace_passcode_attempts
  where user_id = current_user_id
  for update;

  if attempts.locked_until is not null and attempts.locked_until > verification_time then
    raise exception 'Too many failed passcode attempts. Try again after the lock expires.';
  end if;

  if attempts.window_started_at < verification_time - interval '15 minutes' then
    attempts.attempt_count := 0;
    attempts.window_started_at := verification_time;
    attempts.locked_until := null;
  end if;

  if attempts.attempt_count >= 5 then
    update public.workspace_passcode_attempts
    set locked_until = verification_time + interval '15 minutes'
    where user_id = current_user_id;
    raise exception 'Too many failed passcode attempts. Try again after the lock expires.';
  end if;

  select qr_token_hash
  into stored_hash
  from public.profiles
  where id = current_user_id;

  select role
  into granted_role
  from public.workspace_role_grants
  where user_id = current_user_id;

  if requested_purpose = 'management' and granted_role is distinct from 'Management' then
    return false;
  end if;

  if stored_hash is not null
    and requested_passcode is not null
    and length(requested_passcode) between 1 and 256 then
    if length(stored_hash) = 64 then
      passcode_valid :=
        encode(digest(requested_passcode, 'sha256'), 'hex') = stored_hash;
    elsif requested_passcode ~ '^[0-9]{12}$' then
      passcode_valid := crypt(requested_passcode, stored_hash) = stored_hash;
    end if;
  end if;

  if not passcode_valid then
    attempts.attempt_count := attempts.attempt_count + 1;
    update public.workspace_passcode_attempts
    set window_started_at = attempts.window_started_at,
        attempt_count = attempts.attempt_count,
        locked_until = case
          when attempts.attempt_count >= 5 then verification_time + interval '15 minutes'
          else null
        end
    where user_id = current_user_id;
    return false;
  end if;

  if length(stored_hash) = 64 and requested_passcode ~ '^[0-9]{12}$' then
    update public.profiles
    set qr_token_hash = crypt(requested_passcode, gen_salt('bf', 12))
    where id = current_user_id;
  end if;

  update public.workspace_passcode_attempts
  set window_started_at = verification_time,
      attempt_count = 0,
      locked_until = null
  where user_id = current_user_id;

  if requested_purpose = 'management' then
    insert into public.workspace_admin_verifications (user_id, verified_at, expires_at)
    values (current_user_id, verification_time, verification_time + interval '5 minutes')
    on conflict (user_id) do update
    set verified_at = excluded.verified_at,
        expires_at = excluded.expires_at;
  end if;

  return true;
end;
$$;

revoke all on function public.verify_workspace_passcode(text, text) from public, anon, authenticated;
grant execute on function public.verify_workspace_passcode(text, text) to authenticated;

create or replace function public.revoke_workspace_admin_verification()
returns void
language sql
security definer
set search_path = public, auth, pg_temp
as $$
  delete from public.workspace_admin_verifications
  where user_id = auth.uid();
$$;

revoke all on function public.revoke_workspace_admin_verification() from public, anon, authenticated;
grant execute on function public.revoke_workspace_admin_verification() to authenticated;

drop function if exists public.register_workspace_phone(text, text);
drop function if exists public.rotate_workspace_qr_token(text);

create or replace function public.register_workspace_phone_secure(
  requested_phone text,
  requested_passcode text
)
returns void
language plpgsql
security definer
set search_path = public, extensions, auth, pg_temp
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

  if requested_passcode !~ '^[0-9]{12}$' then
    raise exception 'Invalid workspace passcode';
  end if;

  update public.profiles
  set phone = btrim(requested_phone),
      qr_token_hash = crypt(requested_passcode, gen_salt('bf', 12))
  where id = current_user_id
    and phone is null
    and qr_token_hash is null;

  if not found then
    raise exception 'Phone number and QR pass can only be registered once';
  end if;
end;
$$;

revoke all on function public.register_workspace_phone_secure(text, text) from public, anon, authenticated;
grant execute on function public.register_workspace_phone_secure(text, text) to authenticated;

create or replace function public.rotate_workspace_passcode_secure(
  requested_current_passcode text,
  requested_new_passcode text
)
returns void
language plpgsql
security definer
set search_path = public, extensions, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  if requested_new_passcode !~ '^[0-9]{12}$' then
    raise exception 'New workspace passcode must contain exactly 12 digits';
  end if;

  if not public.verify_workspace_passcode(requested_current_passcode, 'rotation') then
    raise exception 'Current workspace passcode did not match';
  end if;

  update public.profiles
  set qr_token_hash = crypt(requested_new_passcode, gen_salt('bf', 12))
  where id = current_user_id
    and phone is not null;

  if not found then
    raise exception 'Register a phone number before rotating your workspace passcode';
  end if;

  delete from public.workspace_admin_verifications
  where user_id = current_user_id;
end;
$$;

revoke all on function public.rotate_workspace_passcode_secure(text, text) from public, anon, authenticated;
grant execute on function public.rotate_workspace_passcode_secure(text, text) to authenticated;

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
    public.current_workspace_role() = 'Management'
    and public.workspace_admin_is_verified()
    and author_role = 'Management'
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and full_name = author_name
    )
  );

create policy "Management can delete workspace posts"
  on public.workspace_posts for delete
  to authenticated
  using (
    public.current_workspace_role() = 'Management'
    and public.workspace_admin_is_verified()
  );

create table if not exists public.workspace_tasks (
  id uuid primary key default gen_random_uuid(),
  task_type text not null check (task_type in ('personal', 'assignment')),
  title text not null check (length(btrim(title)) between 1 and 160),
  details text not null default '' check (length(details) <= 10000),
  due_at date,
  is_complete boolean not null default false,
  created_by uuid not null references auth.users(id) on delete cascade,
  assigned_to uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (task_type = 'assignment' or assigned_to is null)
);

create index if not exists workspace_tasks_type_created_idx
  on public.workspace_tasks (task_type, created_at desc);

alter table public.workspace_tasks enable row level security;
revoke all on public.workspace_tasks from anon, authenticated;
grant select, insert, update, delete on public.workspace_tasks to authenticated;

drop policy if exists "Users can read visible workspace tasks" on public.workspace_tasks;
drop policy if exists "Users manage their personal tasks" on public.workspace_tasks;
drop policy if exists "Tutors and management manage assignments" on public.workspace_tasks;
drop policy if exists "Tutors and verified management manage assignments" on public.workspace_tasks;

create policy "Users can read visible workspace tasks"
  on public.workspace_tasks for select
  to authenticated
  using (
    (task_type = 'personal' and created_by = auth.uid())
    or (task_type = 'assignment' and (assigned_to is null or assigned_to = auth.uid()))
  );

create policy "Users manage their personal tasks"
  on public.workspace_tasks for all
  to authenticated
  using (task_type = 'personal' and created_by = auth.uid())
  with check (
    task_type = 'personal'
    and created_by = auth.uid()
    and assigned_to is null
  );

create policy "Tutors and verified management manage assignments"
  on public.workspace_tasks for all
  to authenticated
  using (
    task_type = 'assignment'
    and created_by = auth.uid()
    and (
      public.current_workspace_role() = 'Tutor'
      or (
        public.current_workspace_role() = 'Management'
        and public.workspace_admin_is_verified()
      )
    )
  )
  with check (
    task_type = 'assignment'
    and created_by = auth.uid()
    and (
      public.current_workspace_role() = 'Tutor'
      or (
        public.current_workspace_role() = 'Management'
        and public.workspace_admin_is_verified()
      )
    )
  );

create table if not exists public.workspace_task_progress (
  task_id uuid not null references public.workspace_tasks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_complete boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

alter table public.workspace_task_progress enable row level security;
revoke all on public.workspace_task_progress from anon, authenticated;
grant select, insert, update, delete on public.workspace_task_progress to authenticated;

drop policy if exists "Users manage their own assignment progress" on public.workspace_task_progress;
create policy "Users manage their own assignment progress"
  on public.workspace_task_progress for all
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.workspace_tasks
      where id = task_id
        and task_type = 'assignment'
        and (assigned_to is null or assigned_to = auth.uid())
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.workspace_tasks
      where id = task_id
        and task_type = 'assignment'
        and (assigned_to is null or assigned_to = auth.uid())
    )
  );

create or replace function public.workspace_assignment_completions(requested_task_ids uuid[])
returns table (task_id uuid, student_name text, completed_at timestamptz)
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  caller_role text := public.current_workspace_role();
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if caller_role not in ('Tutor', 'Management')
    or (caller_role = 'Management' and not public.workspace_admin_is_verified()) then
    raise exception 'Tutor or verified Management access is required';
  end if;

  return query
  select progress_row.task_id, profile_row.full_name, progress_row.updated_at
  from public.workspace_task_progress as progress_row
  join public.workspace_tasks as task_row on task_row.id = progress_row.task_id
  join public.profiles as profile_row on profile_row.id = progress_row.user_id
  where progress_row.task_id = any(coalesce(requested_task_ids, array[]::uuid[]))
    and progress_row.is_complete
    and task_row.task_type = 'assignment'
    and task_row.created_by = auth.uid()
  order by progress_row.updated_at desc;
end;
$$;

revoke all on function public.workspace_assignment_completions(uuid[]) from public, anon, authenticated;
grant execute on function public.workspace_assignment_completions(uuid[]) to authenticated;

create table if not exists public.workspace_rooms (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 100),
  room_type text not null check (room_type in ('meeting', 'class')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists workspace_rooms_created_idx
  on public.workspace_rooms (created_at desc);

alter table public.workspace_rooms enable row level security;
revoke all on public.workspace_rooms from anon, authenticated;
grant select, insert, delete on public.workspace_rooms to authenticated;

drop policy if exists "Authenticated users can view workspace rooms" on public.workspace_rooms;
drop policy if exists "Users create allowed workspace rooms" on public.workspace_rooms;
drop policy if exists "Creators can close workspace rooms" on public.workspace_rooms;
create policy "Authenticated users can view workspace rooms"
  on public.workspace_rooms for select
  to authenticated
  using (true);

create policy "Users create allowed workspace rooms"
  on public.workspace_rooms for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and (
      room_type = 'meeting'
      or (
        room_type = 'class'
        and (
          public.current_workspace_role() = 'Tutor'
          or (
            public.current_workspace_role() = 'Management'
            and public.workspace_admin_is_verified()
          )
        )
      )
    )
  );

create policy "Creators can close workspace rooms"
  on public.workspace_rooms for delete
  to authenticated
  using (
    created_by = auth.uid()
    and (
      public.current_workspace_role() <> 'Management'
      or public.workspace_admin_is_verified()
    )
  );

create table if not exists public.workspace_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  content text not null default '' check (length(content) <= 20000),
  attachment_path text,
  attachment_name text,
  created_at timestamptz not null default now(),
  check (
    (attachment_path is null and attachment_name is null)
    or (
      attachment_path is not null
      and attachment_name is not null
      and length(attachment_name) <= 255
    )
  ),
  check (length(btrim(content)) > 0 or attachment_path is not null)
);

create index if not exists workspace_notes_user_created_idx
  on public.workspace_notes (user_id, created_at desc);

alter table public.workspace_notes enable row level security;
revoke all on public.workspace_notes from anon, authenticated;
grant select, insert, update, delete on public.workspace_notes to authenticated;

drop policy if exists "Users manage their private workspace notes" on public.workspace_notes;
create policy "Users manage their private workspace notes"
  on public.workspace_notes for all
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      attachment_path is null
      or split_part(attachment_path, '/', 1) = auth.uid()::text
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'workspace-notes',
  'workspace-notes',
  false,
  10485760,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'text/plain'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users read their workspace note files" on storage.objects;
drop policy if exists "Users upload their workspace note files" on storage.objects;
drop policy if exists "Users update their workspace note files" on storage.objects;
drop policy if exists "Users delete their workspace note files" on storage.objects;

create policy "Users read their workspace note files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'workspace-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users upload their workspace note files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'workspace-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users update their workspace note files"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'workspace-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'workspace-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users delete their workspace note files"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'workspace-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
