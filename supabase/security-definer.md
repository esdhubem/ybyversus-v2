# Funções `SECURITY DEFINER` — Auditoria de Segurança

Todas as funções `SECURITY DEFINER` do projeto seguem obrigatoriamente as 4 garantias:
- **(a)** `SET search_path = public, pg_temp` fixado e tabelas qualificadas (`public.*`).
- **(b)** Identidade da pessoa sempre obtida via `auth.uid()` no servidor, nunca por parâmetro do cliente.
- **(c)** Retornam apenas booleano, inteiro agregado da própria dona ou levantam erro; nunca vazam conteúdo oculto pela RLS.
- **(d)** `REVOKE ALL ... FROM public, anon` e `GRANT EXECUTE ... TO authenticated` apenas para quem precisa (gatilhos internos não recebem `EXECUTE` direto).

---

## Lista de Funções

### 1. `public.is_admin()` (Etapa 2)
- **O que faz:** Verifica se `auth.uid()` possui `role = 'admin'` em `public.profiles`.
- **Quem pode executar:** Políticas RLS e funções administrativas internas (`authenticated` via consultas RLS).
- **Por que é segura:** (a) `search_path` fixo; (b) usa apenas `auth.uid()`; (c) retorna apenas `boolean`; (d) não expõe dados de outros usuários.

### 2. `public.protect_profile_sensitive_columns()` (Etapa 2 — Trigger)
- **O que faz:** Garante que inserções sempre criam `role = 'colaborador'` e `observation_until = now() + 7 days`, e impede que clientes comuns alterem `role` ou `observation_until`.
- **Quem pode executar:** Apenas o trigger `trg_protect_profile_sensitive_columns` em `public.profiles`.
- **Por que é segura:** Não pode ser chamada diretamente por RPC; força `auth.uid()` e `public.is_admin()`.

### 3. `public.enforce_profile_links_rules()` (Etapa 2 — Trigger)
- **O que faz:** Limita `public.profile_links` a 8 links por perfil e impede alteração de `verified` pelo cliente.
- **Quem pode executar:** Apenas o trigger `trg_enforce_profile_links_rules`.
- **Por que é segura:** Execução restrita a trigger; não retorna linhas.

### 4. `public.validate_post_mutation()` (Etapa 4 — Trigger)
- **O que faz:** Valida `feature_access` (`publicarSaberes`), trava concorrente (`pg_advisory_xact_lock`), limite diário (`2/dia` nos primeiros 7 dias, `5/dia` depois no fuso `America/Sao_Paulo`), janela de edição de 15 min e imutabilidade de campos protegidos.
- **Quem pode executar:** Apenas o trigger `trg_validate_post_mutation` em `public.posts`.
- **Por que é segura:** (a) `search_path = public, pg_temp`; (b) identifica por `auth.uid()`; (c) só altera `new` ou levanta erro; (d) execução restrita a trigger.

### 5. `public.validate_comment_mutation()` (Etapa 4 — Trigger)
- **O que faz:** Valida `feature_access` (`comentar`), bloqueios bilaterais, disponibilidade do post, trava concorrente e limite de `30 comentários/dia` em `America/Sao_Paulo`.
- **Quem pode executar:** Apenas o trigger `trg_validate_comment_mutation` em `public.comments`.
- **Por que é segura:** Mesmas garantias (a)–(d); sem retorno de conteúdo.

### 6. `public.notify_on_comment()` (Etapa 4 — Trigger)
- **O que faz:** Cria registro discreto em `public.notifications` para a autora da postagem quando outra pessoa comenta.
- **Quem pode executar:** Apenas o trigger `trg_notify_on_comment` após `INSERT` em `public.comments`.
- **Por que é segura:** (a) `search_path` fixo; (b) usa `new.author_id` já validado por `auth.uid()`; (c) sem retorno; (d) trigger interno.

### 7. `public.auto_hide_on_reports()` (Etapa 4 — Trigger)
- **O que faz:** Oculta (`hidden_at = now()`) postagens ou comentários ao atingirem 3 denúncias com `status = 'pendente'`.
- **Quem pode executar:** Apenas o trigger `trg_auto_hide_on_reports` após `INSERT` em `public.reports`.
- **Por que é segura:** (a) `search_path` fixo; (b) não confia em parâmetros externos; (c) não expõe conteúdo; (d) trigger interno.

### 8. `public.get_my_post_appreciation_count(p_post_id uuid)` (Etapa 4 — RPC)
- **O que faz:** Retorna apenas o número total de apreciações (`appreciations`) de uma postagem para a **própria autora** da postagem.
- **Quem pode executar:** Apenas `authenticated` (`REVOKE ALL ... FROM public, anon; GRANT EXECUTE ... TO authenticated`).
- **Por que é segura:** (a) `search_path = public, pg_temp`; (b) checa `auth.uid()` e exige `posts.author_id = auth.uid()`, levantando erro caso contrário; (c) retorna apenas um `integer` agregado (nunca `user_id` de quem apreciou); (d) acesso anônimo revogado.

### 9. `public.admin_moderate_target(p_report_id uuid, p_action text)` (Etapa 4 / 4A — RPC)
- **O que faz:** Permite à Administração ocultar, restaurar (`hidden_at = null`) ou rejeitar denúncias de `post`, `comment` e `citation`.
- **Quem pode executar:** Apenas `authenticated` que passe em `public.is_admin()` (`REVOKE ALL ... FROM public, anon; GRANT EXECUTE ... TO authenticated`).
- **Por que é segura:** (a) `search_path = public, pg_temp`; (b) verifica `auth.uid()` + `public.is_admin()` no servidor; (c) retorna apenas `boolean`; (d) acesso anônimo revogado.

### 10. `public.notify_on_citation()` (Etapa 4A — Trigger)
- **O que faz:** Cria notificação discreta (`type = 'citacao'`) em `public.notifications` para a autora da postagem original quando outra pessoa cita sua postagem na Praça.
- **Quem pode executar:** Apenas o trigger `trg_notify_on_citation` após `INSERT` em `public.posts`.
- **Por que é segura:** (a) `search_path = public, pg_temp`; (b) usa `new.author_id` já validado por `auth.uid()`; (c) sem retorno; (d) trigger interno.

### 11. `public.detach_my_citation(p_citation_post_id uuid)` (Etapa 4A — RPC)
- **O que faz:** Permite à autora da postagem original retirar uma citação que a atinja (`cited_detached_at = now()`), mantendo apenas a reflexão de quem citou e exibindo `"Postagem original indisponível"` no cartão citado.
- **Quem pode executar:** Apenas `authenticated` (`REVOKE ALL ... FROM public, anon; GRANT EXECUTE ... TO authenticated`).
- **Por que é segura:** (a) `search_path = public, pg_temp`; (b) verifica `auth.uid()` e exige que `orig.author_id = auth.uid()`, levantando erro caso contrário; (c) retorna apenas `boolean`; (d) acesso anônimo revogado.
