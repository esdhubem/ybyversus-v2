-- YBY versus — Etapa 2: Perfis, BioPerfil, Relacionamentos, Denúncias e RLS
-- Executar no SQL Editor do Supabase.

-- 1. TABELA DE PERFIS (nunca expõe e-mail, que permanece em auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9_]{3,30}$'),
  display_name text not null check (char_length(trim(display_name)) between 2 and 60),
  photo_path text,
  bio text default '' check (char_length(bio) <= 160),
  tags text[] default '{}' check (coalesce(array_length(tags, 1), 0) <= 3),
  role text not null default 'colaborador' check (role in ('colaborador', 'admin')),
  observation_until timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

-- Função de administração (lê role apenas no servidor)
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- Trigger para impedir que o cliente defina/altere role ou observation_until
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.role := 'colaborador';
    new.observation_until := now() + interval '7 days';
  elsif tg_op = 'UPDATE' then
    -- Apenas chamadas privilegiadas (SQL direto / service_role sem auth.uid()) ou admin podem alterar role/observation_until
    if auth.uid() is not null and not public.is_admin() then
      new.role := old.role;
      new.observation_until := old.observation_until;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_sensitive_columns on public.profiles;
create trigger trg_protect_profile_sensitive_columns
before insert or update on public.profiles
for each row execute function public.protect_profile_sensitive_columns();

-- 2. LINKS DO BIOPERFIL (máximo 8; verified só servidor altera)
create table if not exists public.profile_links (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 50),
  url text not null check (url ~ '^https?://'),
  position integer not null default 0,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.enforce_profile_links_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  total_links integer;
begin
  if tg_op = 'INSERT' then
    select count(*) into total_links from public.profile_links where profile_id = new.profile_id;
    if total_links >= 8 then
      raise exception 'Limite máximo de 8 links por BioPerfil atingido.';
    end if;
    new.verified := false;
  elsif tg_op = 'UPDATE' then
    if auth.uid() is not null then
      new.verified := old.verified;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_profile_links_rules on public.profile_links;
create trigger trg_enforce_profile_links_rules
before insert or update on public.profile_links
for each row execute function public.enforce_profile_links_rules();

-- 3. CONTATOS DO BIOPERFIL
create table if not exists public.profile_contacts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'telefone', 'email', 'site')),
  value text not null check (char_length(trim(value)) between 1 and 120),
  visible boolean not null default false,
  unique (profile_id, channel)
);

-- 4. ACEITE DE TERMOS
create table if not exists public.terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  doc_version text not null,
  accepted_at timestamptz not null default now()
);

-- 5. SEGUIR, BLOQUEAR E SILENCIAR
create table if not exists public.follows (
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);

create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.mutes (
  muter_id uuid not null references public.profiles(id) on delete cascade,
  muted_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (muter_id, muted_id),
  check (muter_id <> muted_id)
);

-- 6. DENÚNCIAS
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('profile', 'post', 'recado', 'comment')),
  target_id text not null,
  category text not null check (category in (
    'conteúdo ilegal',
    'assédio',
    'violência',
    'nudez/intimidade sem consentimento',
    'golpe',
    'desinformação em saúde',
    'direitos autorais',
    'outro'
  )),
  details text default '',
  status text not null default 'pendente' check (status in ('pendente', 'em_analise', 'resolvida', 'descartada')),
  created_at timestamptz not null default now()
);

-- =====================================================================
-- RLS (Row Level Security) ATIVADO EM TODAS AS TABELAS
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.profile_links enable row level security;
alter table public.profile_contacts enable row level security;
alter table public.terms_acceptances enable row level security;
alter table public.follows enable row level security;
alter table public.blocks enable row level security;
alter table public.mutes enable row level security;
alter table public.reports enable row level security;

-- PROFILES: leitura pública exceto se o dono bloqueou quem consulta; escrita apenas própria
create policy "profiles_select_not_blocked"
on public.profiles for select
using (
  auth.uid() = id
  or not exists (
    select 1 from public.blocks b
    where b.blocker_id = profiles.id and b.blocked_id = auth.uid()
  )
);

create policy "profiles_insert_own"
on public.profiles for insert
with check (auth.uid() = id);

create policy "profiles_update_own"
on public.profiles for update
using (auth.uid() = id)
with check (auth.uid() = id);

-- PROFILE_LINKS: leitura pública se não bloqueado; escrita apenas própria
create policy "profile_links_select_not_blocked"
on public.profile_links for select
using (
  auth.uid() = profile_id
  or not exists (
    select 1 from public.blocks b
    where b.blocker_id = profile_links.profile_id and b.blocked_id = auth.uid()
  )
);

create policy "profile_links_insert_own"
on public.profile_links for insert
with check (auth.uid() = profile_id);

create policy "profile_links_update_own"
on public.profile_links for update
using (auth.uid() = profile_id)
with check (auth.uid() = profile_id);

create policy "profile_links_delete_own"
on public.profile_links for delete
using (auth.uid() = profile_id);

-- PROFILE_CONTACTS: dono vê tudo; público vê apenas visible = true e se não bloqueado
create policy "profile_contacts_select"
on public.profile_contacts for select
using (
  auth.uid() = profile_id
  or (
    visible = true
    and not exists (
      select 1 from public.blocks b
      where b.blocker_id = profile_contacts.profile_id and b.blocked_id = auth.uid()
    )
  )
);

create policy "profile_contacts_insert_own"
on public.profile_contacts for insert
with check (auth.uid() = profile_id);

create policy "profile_contacts_update_own"
on public.profile_contacts for update
using (auth.uid() = profile_id)
with check (auth.uid() = profile_id);

create policy "profile_contacts_delete_own"
on public.profile_contacts for delete
using (auth.uid() = profile_id);

-- TERMS_ACCEPTANCES: usuário insere e lê os próprios; admin lê todos
create policy "terms_insert_own"
on public.terms_acceptances for insert
with check (auth.uid() = user_id);

create policy "terms_select_own_or_admin"
on public.terms_acceptances for select
using (auth.uid() = user_id or public.is_admin());

-- FOLLOWS: usuário lê/insere/apaga apenas os próprios; não segue quem o bloqueou
create policy "follows_select_own"
on public.follows for select
using (auth.uid() = follower_id);

create policy "follows_insert_own_not_blocked"
on public.follows for insert
with check (
  auth.uid() = follower_id
  and not exists (
    select 1 from public.blocks b
    where b.blocker_id = follows.following_id and b.blocked_id = auth.uid()
  )
);

create policy "follows_delete_own"
on public.follows for delete
using (auth.uid() = follower_id);

-- BLOCKS: usuário lê/insere/apaga apenas os próprios
create policy "blocks_select_own"
on public.blocks for select
using (auth.uid() = blocker_id);

create policy "blocks_insert_own"
on public.blocks for insert
with check (auth.uid() = blocker_id);

create policy "blocks_delete_own"
on public.blocks for delete
using (auth.uid() = blocker_id);

-- MUTES: usuário lê/insere/apaga apenas os próprios
create policy "mutes_select_own"
on public.mutes for select
using (auth.uid() = muter_id);

create policy "mutes_insert_own"
on public.mutes for insert
with check (auth.uid() = muter_id);

create policy "mutes_delete_own"
on public.mutes for delete
using (auth.uid() = muter_id);

-- REPORTS: qualquer usuário autenticado insere; apenas admin lê e atualiza
create policy "reports_insert_authenticated"
on public.reports for insert
with check (auth.uid() = reporter_id);

create policy "reports_select_admin_only"
on public.reports for select
using (public.is_admin());

create policy "reports_update_admin_only"
on public.reports for update
using (public.is_admin())
with check (public.is_admin());

-- =====================================================================
-- STORAGE: bucket avatars (leitura pública, escrita apenas em {uid}/)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "avatars_public_read"
on storage.objects for select
using (bucket_id = 'avatars');

create policy "avatars_insert_own_folder"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "avatars_update_own_folder"
on storage.objects for update
to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "avatars_delete_own_folder"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);
