-- YBY versus — Etapa 4A: "Citar na Praça"
-- Executar no SQL Editor do Supabase após 0002_etapa4_saberes.sql.

-- 1. Preferência de citação no perfil + colunas de citação em posts
alter table public.profiles
  add column if not exists allow_citations boolean not null default true;

alter table public.posts
  add column if not exists cited_post_id uuid references public.posts(id) on delete set null,
  add column if not exists cited_detached_at timestamptz;

create index if not exists idx_posts_cited_post
  on public.posts (cited_post_id)
  where cited_post_id is not null;

-- 2. Ampliar CHECKs de reports e notifications para suportar citações
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type in ('profile', 'post', 'recado', 'comment', 'citation'));

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('comentario', 'citacao'));

-- 3. Atualizar validate_post_mutation() com regras completas de citação na Praça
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
  v_orig_author uuid;
  v_orig_origin text;
  v_orig_allow boolean;
  v_orig_author_allow boolean;
  v_orig_cited_id uuid;
  v_orig_cw text;
  v_orig_deleted timestamptz;
  v_orig_hidden timestamptz;
  v_clean_body text;
  v_words integer;
begin
  v_uid := auth.uid();

  if tg_op = 'INSERT' then
    if v_uid is null then
      raise exception 'AUTH_REQUIRED: Faça login para publicar.' using errcode = 'P0001';
    end if;
    if new.author_id is distinct from v_uid then
      raise exception 'FORBIDDEN_AUTHOR: Autor inválido.' using errcode = 'P0001';
    end if;

    select observation_until into v_obs_until from public.profiles where id = v_uid;
    if v_obs_until is null then
      raise exception 'PROFILE_REQUIRED: Complete seu BioPerfil antes de publicar.' using errcode = 'P0001';
    end if;

    v_day_start := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
    v_day_end := v_day_start + interval '1 day';

    if new.cited_post_id is not null then
      -- Regra 11: chave feature_access 'citarNaPraca'
      select exists (
        select 1 from public.feature_access
        where user_id = v_uid and feature = 'citarNaPraca'
      ) into v_has_access;
      if not v_has_access then
        raise exception 'FEATURE_DISABLED: Citar na Praça ainda não liberado para esta conta.' using errcode = 'P0001';
      end if;

      perform pg_advisory_xact_lock(hashtext('cite:' || v_uid::text));

      -- Regra 1: 1 citação/dia nos primeiros 7 dias (observation_until); 3/dia depois
      v_daily_limit := case when v_obs_until > now() then 1 else 3 end;
      select count(*) into v_count_today
      from public.posts
      where author_id = v_uid
        and cited_post_id is not null
        and created_at >= v_day_start
        and created_at < v_day_end;

      if v_count_today >= v_daily_limit then
        raise exception 'DAILY_CITATION_LIMIT: Limite diário de % citação(ões) atingido.', v_daily_limit using errcode = 'P0001';
      end if;

      -- Regra 2, 4, 5, 6: verificar postagem original
      select p.author_id, p.origin, p.allow_citations, p.cited_post_id, p.cw_text, p.deleted_at, p.hidden_at, pr.allow_citations
      into v_orig_author, v_orig_origin, v_orig_allow, v_orig_cited_id, v_orig_cw, v_orig_deleted, v_orig_hidden, v_orig_author_allow
      from public.posts p
      join public.profiles pr on pr.id = p.author_id
      where p.id = new.cited_post_id;

      if v_orig_author is null or v_orig_deleted is not null or v_orig_hidden is not null then
        raise exception 'POST_UNAVAILABLE: A postagem original não está mais disponível.' using errcode = 'P0001';
      end if;

      if v_orig_origin is distinct from 'praca' then
        raise exception 'CITATION_ORIGIN_INVALID: Apenas postagens da Praça podem ser citadas.' using errcode = 'P0001';
      end if;

      if v_orig_cited_id is not null then
        raise exception 'CITATION_CHAIN_FORBIDDEN: Não é possível citar outra citação.' using errcode = 'P0001';
      end if;

      if v_orig_author = v_uid then
        raise exception 'CITATION_SELF_FORBIDDEN: Você não pode citar a própria postagem.' using errcode = 'P0001';
      end if;

      if not coalesce(v_orig_allow, true) or not coalesce(v_orig_author_allow, true) then
        raise exception 'CITATION_DISABLED_BY_AUTHOR: A autora não permite citações nesta postagem.' using errcode = 'P0001';
      end if;

      if exists (
        select 1 from public.blocks b
        where (b.blocker_id = v_orig_author and b.blocked_id = v_uid)
           or (b.blocker_id = v_uid and b.blocked_id = v_orig_author)
      ) then
        raise exception 'BLOCKED: Não é possível citar devido a bloqueio entre os perfis.' using errcode = 'P0001';
      end if;

      -- Regra 3: mínimo 4 palavras e 40 caracteres sem contar links e emojis
      v_clean_body := regexp_replace(coalesce(new.body, ''), 'https?://\S+', ' ', 'gi');
      v_clean_body := regexp_replace(v_clean_body, E'[\\U0001F000-\\U0001FAFF\\u2600-\\u27BF\\uFE0F\\u200D]+', '', 'g');
      v_clean_body := trim(regexp_replace(v_clean_body, '\s+', ' ', 'g'));
      v_words := coalesce(array_length(regexp_split_to_array(nullif(v_clean_body, ''), '\s+'), 1), 0);

      if char_length(v_clean_body) < 40 or v_words < 4 then
        raise exception 'CITATION_TOO_SHORT: A reflexão deve ter pelo menos 4 palavras e 40 caracteres (sem contar links e emojis).' using errcode = 'P0001';
      end if;

      -- Regra 6: copiar aviso de conteúdo (CW) da original
      if v_orig_cw is not null and length(trim(v_orig_cw)) > 0 then
        new.cw_text := coalesce(nullif(trim(new.cw_text), ''), v_orig_cw);
      end if;

      new.cited_detached_at := null;
    else
      -- Postagem normal (Etapa 4)
      select exists (
        select 1 from public.feature_access
        where user_id = v_uid and feature = 'publicarSaberes'
      ) into v_has_access;
      if not v_has_access then
        raise exception 'FEATURE_DISABLED: Publicação de Saberes ainda não liberada para esta conta.' using errcode = 'P0001';
      end if;

      perform pg_advisory_xact_lock(hashtext('post:' || v_uid::text));

      v_daily_limit := case when v_obs_until > now() then 2 else 5 end;
      select count(*) into v_count_today
      from public.posts
      where author_id = v_uid
        and cited_post_id is null
        and created_at >= v_day_start
        and created_at < v_day_end;

      if v_count_today >= v_daily_limit then
        raise exception 'DAILY_POST_LIMIT: Limite diário de % postagens atingido.', v_daily_limit using errcode = 'P0001';
      end if;
    end if;

    new.origin := 'praca';
    new.edited_at := null;
    new.deleted_at := null;
    new.hidden_at := null;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if v_uid is null or public.is_admin() then
      return new;
    end if;

    if old.author_id is distinct from v_uid then
      raise exception 'FORBIDDEN_EDIT: Apenas a autora pode alterar esta postagem.' using errcode = 'P0001';
    end if;

    new.author_id := old.author_id;
    new.origin := old.origin;
    new.created_at := old.created_at;
    new.hidden_at := old.hidden_at;
    new.cited_post_id := old.cited_post_id;
    new.cited_detached_at := old.cited_detached_at;

    if (
      new.body is distinct from old.body
      or new.axis is distinct from old.axis
      or new.link_url is distinct from old.link_url
      or new.image_path is distinct from old.image_path
      or new.cw_text is distinct from old.cw_text
      or new.license is distinct from old.license
      or new.allow_citations is distinct from old.allow_citations
    ) then
      if old.deleted_at is not null then
        raise exception 'POST_DELETED: Postagem apagada não pode ser editada.' using errcode = 'P0001';
      end if;
      if now() > (old.created_at + interval '15 minutes') then
        raise exception 'EDIT_WINDOW_EXPIRED: O prazo de 15 minutos para editar já terminou.' using errcode = 'P0001';
      end if;
      if old.cited_post_id is not null and new.body is distinct from old.body then
        v_clean_body := regexp_replace(coalesce(new.body, ''), 'https?://\S+', ' ', 'gi');
        v_clean_body := regexp_replace(v_clean_body, E'[\\U0001F000-\\U0001FAFF\\u2600-\\u27BF\\uFE0F\\u200D]+', '', 'g');
        v_clean_body := trim(regexp_replace(v_clean_body, '\s+', ' ', 'g'));
        v_words := coalesce(array_length(regexp_split_to_array(nullif(v_clean_body, ''), '\s+'), 1), 0);
        if char_length(v_clean_body) < 40 or v_words < 4 then
          raise exception 'CITATION_TOO_SHORT: A reflexão deve ter pelo menos 4 palavras e 40 caracteres (sem contar links e emojis).' using errcode = 'P0001';
        end if;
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

-- 4. Notificação discreta para a autora original quando citada
create or replace function public.notify_on_citation()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_orig_author uuid;
begin
  if new.cited_post_id is null then
    return new;
  end if;

  select author_id into v_orig_author from public.posts where id = new.cited_post_id;
  if v_orig_author is not null and v_orig_author <> new.author_id then
    insert into public.notifications (user_id, type, post_id, actor_id)
    values (v_orig_author, 'citacao', new.id, new.author_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_on_citation on public.posts;
create trigger trg_notify_on_citation
after insert on public.posts
for each row execute function public.notify_on_citation();

-- 5. RPC para autora original retirar uma citação (cited_detached_at)
create or replace function public.detach_my_citation(p_citation_post_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid;
  v_orig_author uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'AUTH_REQUIRED: Autenticação necessária.' using errcode = 'P0001';
  end if;

  select orig.author_id into v_orig_author
  from public.posts cit
  join public.posts orig on orig.id = cit.cited_post_id
  where cit.id = p_citation_post_id;

  if v_orig_author is null or v_orig_author <> v_uid then
    raise exception 'FORBIDDEN: Apenas a autora da postagem original pode retirar esta citação.' using errcode = 'P0001';
  end if;

  update public.posts
  set cited_detached_at = coalesce(cited_detached_at, now())
  where id = p_citation_post_id;

  return true;
end;
$$;

revoke all on function public.detach_my_citation(uuid) from public, anon;
grant execute on function public.detach_my_citation(uuid) to authenticated;

-- 6. Atualizar auto_hide_on_reports() e admin_moderate_target() para suportar 'citation'
create or replace function public.auto_hide_on_reports()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pending integer;
begin
  if new.target_type not in ('post', 'comment', 'citation') then
    return new;
  end if;

  select count(*) into v_pending
  from public.reports
  where target_type = new.target_type
    and target_id = new.target_id
    and status = 'pendente';

  if v_pending >= 3 then
    if new.target_type in ('post', 'citation') then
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
    if v_rep.target_type in ('post', 'citation') then
      update public.posts set hidden_at = now() where id = v_rep.target_id::uuid;
    elsif v_rep.target_type = 'comment' then
      update public.comments set hidden_at = now() where id = v_rep.target_id::uuid;
    end if;
    update public.reports set status = 'resolvida' where id = p_report_id;
  elsif p_action = 'restaurar' then
    if v_rep.target_type in ('post', 'citation') then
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
