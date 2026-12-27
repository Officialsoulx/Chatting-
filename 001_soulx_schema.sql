create extension if not exists pgcrypto;

create table if not exists public.soulx_profiles (
  uid text primary key,
  email text not null,
  username text not null unique,
  display_name text not null default '',
  photo_url text,
  about text not null default '',
  discoverable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists soulx_profiles_username_idx on public.soulx_profiles (lower(username));

create table if not exists public.soulx_account_policy (
  id integer primary key check (id = 1),
  default_limit integer not null default 2 check (default_limit between 1 and 20),
  updated_by text,
  updated_at timestamptz not null default now()
);
insert into public.soulx_account_policy(id, default_limit) values (1,2) on conflict (id) do nothing;

create table if not exists public.soulx_email_policy (
  email text primary key,
  account_limit integer check (account_limit between 0 and 20),
  updated_by text,
  updated_at timestamptz not null default now()
);
create table if not exists public.soulx_email_accounts (
  uid text primary key,
  email text not null,
  created_at timestamptz not null default now()
);
create index if not exists soulx_email_accounts_email_idx on public.soulx_email_accounts(lower(email));

create table if not exists public.soulx_conversations (
  id uuid primary key default gen_random_uuid(),
  created_by text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.soulx_conversation_members (
  conversation_id uuid not null references public.soulx_conversations(id) on delete cascade,
  uid text not null,
  joined_at timestamptz not null default now(),
  primary key(conversation_id, uid)
);
create table if not exists public.soulx_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.soulx_conversations(id) on delete cascade,
  sender_uid text not null,
  body text not null default '',
  media_url text,
  message_type text not null default 'text' check (message_type in ('text','image','video','audio','file')),
  created_at timestamptz not null default now()
);
create index if not exists soulx_messages_conversation_time_idx on public.soulx_messages(conversation_id, created_at desc);

alter table public.soulx_profiles enable row level security;
alter table public.soulx_account_policy enable row level security;
alter table public.soulx_email_policy enable row level security;
alter table public.soulx_email_accounts enable row level security;
alter table public.soulx_conversations enable row level security;
alter table public.soulx_conversation_members enable row level security;
alter table public.soulx_messages enable row level security;
-- Browser clients receive no direct table access. The Edge Function uses the service-role key.
revoke all on public.soulx_profiles, public.soulx_account_policy, public.soulx_email_policy,
  public.soulx_email_accounts, public.soulx_conversations, public.soulx_conversation_members,
  public.soulx_messages from anon, authenticated;

drop function if exists public.soulx_register_account(text,text,text,text);
create or replace function public.soulx_register_account(
  p_uid text, p_email text, p_username text, p_display_name text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  normalized_email text := lower(trim(p_email));
  normalized_username text := lower(trim(p_username));
  cap integer;
  used_count integer;
begin
  if p_uid is null or p_uid = '' or normalized_email !~ '^[^@]+@[^@]+\.[^@]+$' then
    raise exception 'INVALID_ACCOUNT';
  end if;
  if normalized_username !~ '^[a-z0-9_\.]{3,24}$' then raise exception 'INVALID_USERNAME'; end if;
  select coalesce((select account_limit from soulx_email_policy where email=normalized_email),
                  (select default_limit from soulx_account_policy where id=1), 2) into cap;
  if cap = 0 then raise exception 'EMAIL_NOT_ALLOWED'; end if;
  perform pg_advisory_xact_lock(hashtext(normalized_email));
  select count(*) into used_count from soulx_email_accounts where lower(email)=normalized_email;
  if not exists(select 1 from soulx_email_accounts where uid=p_uid) and used_count >= cap then
    raise exception 'ACCOUNT_LIMIT_REACHED';
  end if;
  insert into soulx_email_accounts(uid,email) values(p_uid,normalized_email)
    on conflict(uid) do update set email=excluded.email;
  insert into soulx_profiles(uid,email,username,display_name)
    values(p_uid,normalized_email,normalized_username,coalesce(p_display_name,''))
    on conflict(uid) do update set email=excluded.email, username=excluded.username,
      display_name=excluded.display_name, updated_at=now();
  return jsonb_build_object('ok',true,'uid',p_uid,'username',normalized_username,'accountLimit',cap,'accountsUsed',used_count+1);
end; $$;
revoke all on function public.soulx_register_account(text,text,text,text) from public, anon, authenticated;
grant execute on function public.soulx_register_account(text,text,text,text) to service_role;
