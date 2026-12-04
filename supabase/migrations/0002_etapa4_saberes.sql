-- YBY versus — Etapa 4: Base de Saberes no Supabase (publicar, comentar, salvar, apreciar, notificar)
-- Executar no SQL Editor do Supabase em projeto de teste ou ramo antes de produção.

-- 1. FEATURE ACCESS (chaves por usuária de teste; reaproveitada na Etapa 4A)
create table if not exists public.feature_access (
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature text not null check (feature in ('publicarSaberes', 'comentar', 'citarNaPraca')),
  created_at timestamptz not null default now(),
  primary key (user_id, feature)
);

-- 2. POSTS (já preparada para Etapa 4A com origin, allow_citations, deleted_at, hidden_at)
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  image_path text,
  link_url text check (link_url is null or link_url ~ '^https?://'),
  axis text not null check (char_length(trim(axis)) between 2 and 60),
  cw_text text,
  license text not null default 'CC BY-NC-SA' check (license in (
    'CC BY-NC-SA',
    'CC BY',
    'CC0',
    'Todos os direitos reservados'
  )),
  origin text not null default 'praca',
  allow_citations boolean not null default true,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  hidden_at timestamptz
);

create index if not exists idx_posts_feed_order
  on public.posts (created_at desc, id desc)
  where deleted_at is null and hidden_at is null;

create index if not exists idx_posts_author_day
  on public.posts (author_id, created_at);

-- 3. COMMENTS
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  hidden_at timestamptz
);

create index if not exists idx_comments_post_order
  on public.comments (post_id, created_at asc)
  where deleted_at is null and hidden_at is null;

-- 4. SAVED POSTS (privado: só a dona lê e altera)
create table if not exists public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

-- 5. APPRECIATIONS ("Apreciar" — coração privado sem contador público)
create table if not exists public.appreciations (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

-- 6. NOTIFICATIONS (sem push; lista em Presença -> Minha atividade)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('comentario')),
  post_id uuid references public.posts(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists idx_notifications_user
  on public.notifications (user_id, created_at desc);

-- =====================================================================
-- GATILHOS DE VALIDAÇÃO NO SERVIDOR
-- =====================================================================

-- 7. Validação de criação e edição/soft-delete de POSTS
create or replace function public.validate_post_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_obs_until timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_daily_limit integer;
  v_count_today integer;
  v_has_access boolean;
begin
  v_uid := auth.uid();

  if tg_op = 'INSERT' then
    if v_uid is null then
      raise exception 'AUTH_REQUIRED: Faça login para publicar.' using errcode = 'P0001';
    end if;
    if new.author_id is distinct from v_uid then
      raise exception 'FORBIDDEN_AUTHOR: Autor inválido.' using errcode = 'P0001';
    end if;

    select exists (
      select 1 from public.feature_access
      where user_id = v_uid and feature = 'publicarSaberes'
    ) into v_has_access;
    if not v_has_access then
      raise exception 'FEATURE_DISABLED: Publicação de Saberes ainda não liberada para esta conta.' using errcode = 'P0001';
    end if;

    perform pg_advisory_xact_lock(hashtext('post:' || v_uid::text));

    select observation_until into v_obs_until from public.profiles where id = v_uid;
    if v_obs_until is null then
      raise exception 'PROFILE_REQUIRED: Complete seu BioPerfil antes de publicar.' using errcode = 'P0001';
    end if;

    v_daily_limit := case when v_obs_until > now() then 2 else 5 end;
    v_day_start := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    v_day_end := v_day_start + interval '1 day';

    select count(*) into v_count_today
    from public.posts
    where author_id = v_uid
      and created_at >= v_day_start
      and created_at < v_day_end;

    if v_count_today >= v_daily_limit then
      raise exception 'DAILY_POST_LIMIT: Limite diário de % postagens atingido.', v_daily_limit using errcode = 'P0001';
    end if;

    new.origin := 'praca';
    new.edited_at := null;
    new.deleted_at := null;
    new.hidden_at := null;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if v_uid is null then
      return new;
    end if;

    if public.is_admin() then
      return new;
    end if;

    if old.author_id is distinct from v_uid then
      raise exception 'FORBIDDEN_EDIT: Apenas a autora pode alterar esta postagem.' using errcode = 'P0001';
    end if;

    -- Impedir manipulação manual de campos protegidos
    new.author_id := old.author_id;
    new.origin := old.origin;
    new.created_at := old.created_at;
    new.hidden_at := old.hidden_at;

    -- Se está editando conteúdo (não apenas marcando deleted_at), exigir janela de 15 min
    if (
      new.body is distinct from old.body
      or new.axis is distinct from old.axis
      or new.link_url is distinct from old.link_url
      or new.image_path is distinct from old.image_path
      or new.cw_text is distinct from old.cw_text
      or new.license is distinct from old.license
    ) then
      if old.deleted_at is not null then
        raise exception 'POST_DELETED: Postagem apagada não pode ser editada.' using errcode = 'P0001';
      end if;
      if now() > (old.created_at + interval '15 minutes') then
        raise exception 'EDIT_WINDOW_EXPIRED: O prazo de 15 minutos para editar já terminou.' using errcode = 'P0001';
      end if;
      new.edited_at := now();
    else
      new.edited_at := old.edited_at;
    end if;

    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_post_mutation on public.posts;
create trigger trg_validate_post_mutation
before insert or update on public.posts
for each row execute function public.validate_post_mutation();

-- 8. Validação de criação de COMMENTS + geração de notificação
create or replace function public.validate_comment_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_has_access boolean;
  v_post_author uuid;
  v_post_deleted timestamptz;
  v_post_hidden timestamptz;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_count_today integer;
begin
  v_uid := auth.uid();

  if tg_op = 'INSERT' then
    if v_uid is null then
      raise exception 'AUTH_REQUIRED: Faça login para comentar.' using errcode = 'P0001';
    end if;
    if new.author_id is distinct from v_uid then
      raise exception 'FORBIDDEN_AUTHOR: Autor inválido.' using errcode = 'P0001';
    end if;

    select exists (
      select 1 from public.feature_access
      where user_id = v_uid and feature = 'comentar'
    ) into v_has_access;
    if not v_has_access then
      raise exception 'FEATURE_DISABLED: Comentários ainda não liberados para esta conta.' using errcode = 'P0001';
    end if;

    select author_id, deleted_at, hidden_at
    into v_post_author, v_post_deleted, v_post_hidden
    from public.posts where id = new.post_id;

    if v_post_author is null or v_post_deleted is not null or v_post_hidden is not null then
      raise exception 'POST_UNAVAILABLE: Esta postagem não está disponível para comentários.' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from public.blocks b
      where (b.blocker_id = v_post_author and b.blocked_id = v_uid)
         or (b.blocker_id = v_uid and b.blocked_id = v_post_author)
    ) then
      raise exception 'BLOCKED: Não é possível comentar devido a bloqueio entre os perfis.' using errcode = 'P0001';
    end if;

    perform pg_advisory_xact_lock(hashtext('comment:' || v_uid::text));

    v_day_start := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    v_day_end := v_day_start + interval '1 day';

    select count(*) into v_count_today
    from public.comments
    where author_id = v_uid
      and created_at >= v_day_start
      and created_at < v_day_end;

    if v_count_today >= 30 then
      raise exception 'DAILY_COMMENT_LIMIT: Limite diário de 30 comentários atingido.' using errcode = 'P0001';
    end if;

    new.deleted_at := null;
    new.hidden_at := null;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if v_uid is not null and not public.is_admin() then
      if old.author_id is distinct from v_uid then
        raise exception 'FORBIDDEN_EDIT: Apenas a autora pode alterar este comentário.' using errcode = 'P0001';
      end if;
      new.author_id := old.author_id;
      new.post_id := old.post_id;
      new.created_at := old.created_at;
      new.hidden_at := old.hidden_at;
    end if;
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_comment_mutation on public.comments;
create trigger trg_validate_comment_mutation
before insert or update on public.comments
for each row execute function public.validate_comment_mutation();

create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post_author uuid;
begin
  select author_id into v_post_author from public.posts where id = new.post_id;
  if v_post_author is not null and v_post_author <> new.author_id then
    insert into public.notifications (user_id, type, post_id, actor_id)
    values (v_post_author, 'comentario', new.post_id, new.author_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_on_comment on public.comments;
create trigger trg_notify_on_comment
after insert on public.comments
for each row execute function public.notify_on_comment();

-- 9. Auto-ocultar post/comment ao atingir 3 denúncias pendentes
create or replace function public.auto_hide_on_reports()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pending integer;
begin
  if new.target_type not in ('post', 'comment') then
    return new;
  end if;

  select count(*) into v_pending
  from public.reports
  where target_type = new.target_type
    and target_id = new.target_id
    and status = 'pendente';

  if v_pending >= 3 then
    if new.target_type = 'post' then
      update public.posts set hidden_at = coalesce(hidden_at, now())
      where id = new.target_id::uuid;
    elsif new.target_type = 'comment' then
      update public.comments set hidden_at = coalesce(hidden_at, now())
      where id = new.target_id::uuid;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_auto_hide_on_reports on public.reports;
create trigger trg_auto_hide_on_reports
after insert on public.reports
for each row execute function public.auto_hide_on_reports();

-- 10. Funções SECURITY DEFINER expostas ao cliente (seguindo regras obrigatórias)
create or replace function public.get_my_post_appreciation_count(p_post_id uuid)
returns integer
language plpgsql
security definer
stable
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_owner uuid;
  v_total integer;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'AUTH_REQUIRED: Autenticação necessária.' using errcode = 'P0001';
  end if;

  select author_id into v_owner from public.posts where id = p_post_id;
  if v_owner is null or v_owner <> v_uid then
    raise exception 'FORBIDDEN: Apenas a autora da postagem pode consultar o total privado.' using errcode = 'P0001';
  end if;

  select count(*) into v_total from public.appreciations where post_id = p_post_id;
  return coalesce(v_total, 0);
end;
$$;

revoke all on function public.get_my_post_appreciation_count(uuid) from public, anon;
grant execute on function public.get_my_post_appreciation_count(uuid) to authenticated;

create or replace function public.admin_moderate_target(p_report_id uuid, p_action text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_rep record;
begin
  v_uid := auth.uid();
  if v_uid is null or not public.is_admin() then
    raise exception 'FORBIDDEN_ADMIN: Apenas a Administração pode executar esta ação.' using errcode = 'P0001';
  end if;

  if p_action not in ('ocultar', 'restaurar', 'rejeitar') then
    raise exception 'INVALID_ACTION: Ação inválida.' using errcode = 'P0001';
  end if;

  select * into v_rep from public.reports where id = p_report_id;
  if v_rep is null then
    return false;
  end if;

  if p_action = 'ocultar' then
    if v_rep.target_type = 'post' then
      update public.posts set hidden_at = now() where id = v_rep.target_id::uuid;
    elsif v_rep.target_type = 'comment' then
      update public.comments set hidden_at = now() where id = v_rep.target_id::uuid;
    end if;
    update public.reports set status = 'resolvida' where id = p_report_id;
  elsif p_action = 'restaurar' then
    if v_rep.target_type = 'post' then
      update public.posts set hidden_at = null where id = v_rep.target_id::uuid;
    elsif v_rep.target_type = 'comment' then
      update public.comments set hidden_at = null where id = v_rep.target_id::uuid;
    end if;
    update public.reports set status = 'descartada' where id = p_report_id;
  elsif p_action = 'rejeitar' then
    update public.reports set status = 'descartada' where id = p_report_id;
  end if;

  return true;
end;
$$;

revoke all on function public.admin_moderate_target(uuid, text) from public, anon;
grant execute on function public.admin_moderate_target(uuid, text) to authenticated;

-- =====================================================================
-- RLS LIGADO EM TODAS AS TABELAS NOVAS
-- =====================================================================
alter table public.feature_access enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.saved_posts enable row level security;
alter table public.appreciations enable row level security;
alter table public.notifications enable row level security;

-- FEATURE ACCESS: cada usuária lê apenas as próprias chaves; admin lê/gerencia todas
create policy "feature_access_select_own_or_admin"
on public.feature_access for select
using (auth.uid() = user_id or public.is_admin());

-- POSTS: leitura pública quando não apagado/oculto e sem bloqueio bilateral; dona vê próprias não-apagadas
create policy "posts_select_visible"
on public.posts for select
using (
  (
    deleted_at is null
    and hidden_at is null
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = posts.author_id and b.blocked_id = auth.uid())
         or (b.blocker_id = auth.uid() and b.blocked_id = posts.author_id)
    )
  )
  or public.is_admin()
);

create policy "posts_insert_own"
on public.posts for insert
with check (auth.uid() = author_id);

create policy "posts_update_own_or_admin"
on public.posts for update
using (auth.uid() = author_id or public.is_admin())
with check (auth.uid() = author_id or public.is_admin());

-- COMMENTS: leitura pública quando comentário e post não estão apagados/ocultos e sem bloqueio
create policy "comments_select_visible"
on public.comments for select
using (
  (
    deleted_at is null
    and hidden_at is null
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id
        and p.deleted_at is null
        and p.hidden_at is null
        and not exists (
          select 1 from public.blocks b
          where (b.blocker_id = p.author_id and b.blocked_id = auth.uid())
             or (b.blocker_id = auth.uid() and b.blocked_id = p.author_id)
        )
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = comments.author_id and b.blocked_id = auth.uid())
         or (b.blocker_id = auth.uid() and b.blocked_id = comments.author_id)
    )
  )
  or public.is_admin()
);

create policy "comments_insert_own"
on public.comments for insert
with check (auth.uid() = author_id);

create policy "comments_update_own_or_admin"
on public.comments for update
using (auth.uid() = author_id or public.is_admin())
with check (auth.uid() = author_id or public.is_admin());

-- SAVED POSTS: totalmente privado
create policy "saved_posts_select_own"
on public.saved_posts for select
using (auth.uid() = user_id);

create policy "saved_posts_insert_own"
on public.saved_posts for insert
with check (auth.uid() = user_id);

create policy "saved_posts_delete_own"
on public.saved_posts for delete
using (auth.uid() = user_id);

-- APPRECIATIONS: cada pessoa lê/insere/remove apenas as próprias (nunca de terceiros)
create policy "appreciations_select_own"
on public.appreciations for select
using (auth.uid() = user_id);

create policy "appreciations_insert_own"
on public.appreciations for insert
with check (auth.uid() = user_id);

create policy "appreciations_delete_own"
on public.appreciations for delete
using (auth.uid() = user_id);

-- NOTIFICATIONS: apenas a destinatária lê e marca como lida
create policy "notifications_select_own"
on public.notifications for select
using (auth.uid() = user_id);

create policy "notifications_update_own"
on public.notifications for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- =====================================================================
-- STORAGE: bucket post-images (leitura pública, escrita só em {uid}/, até 5MB)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'post-images',
  'post-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "post_images_public_read"
on storage.objects for select
using (bucket_id = 'post-images');

create policy "post_images_insert_own_folder"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'post-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "post_images_delete_own_folder"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'post-images'
  and (storage.foldername(name))[1] = auth.uid()::text
);
