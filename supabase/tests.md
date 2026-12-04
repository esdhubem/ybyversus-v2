# Roteiro de Testes de Segurança (RLS) — Duas Contas (A e B)

Execute este roteiro após rodar `supabase/migrations/0001_etapa2_schema.sql` no SQL Editor do Supabase.

## Preparação
1. Crie duas contas por e-mail no app (em navegadores/abas anônimas distintas):
   - **Conta A** (`@conta_a`) — Colaborador comum.
   - **Conta B** (`@conta_b`) — Colaborador comum.
2. Em **Conta A**, preencha:
   - 1 contato visível (`whatsapp`, `visible = true`)
   - 1 contato privado (`telefone`, `visible = false`)
3. Para testar o Painel da Administração, promova sua conta principal via SQL Editor (nunca pelo app):
   ```sql
   update public.profiles set role = 'admin' where slug = 'seu_slug';
   ```

## Casos de Teste

1. **Conta B não edita o perfil da Conta A:**
   - Logado como **Conta B**, tente rodar no console do navegador:
     `await window._ybyTest.sb.from('profiles').update({ bio: 'hack' }).eq('slug', 'conta_a')`
   - **Esperado:** 0 linhas atualizadas (bloqueado pela RLS `profiles_update_own`).

2. **Conta B não lê contatos marcados como privados da Conta A:**
   - Logado como **Conta B**, acesse `#/u/conta_a` e clique em **Contato**.
   - **Esperado:** aparece apenas o WhatsApp (`visible = true`); o telefone (`visible = false`) não é retornado pelo banco.

3. **Ninguém altera o próprio `role` pelo app:**
   - Logado como **Conta A**, tente rodar no console:
     `await window._ybyTest.sb.from('profiles').update({ role: 'admin' }).eq('slug', 'conta_a')`
   - **Esperado:** o trigger `protect_profile_sensitive_columns` mantém `role = 'colaborador'`.

4. **Conta bloqueada não vê quem a bloqueou nem consegue seguir:**
   - **Conta A** acessa `#/u/conta_b` e clica em **Bloquear**.
   - **Conta B** tenta abrir `#/u/conta_a` ou inserir em `follows` para `conta_a`.
   - **Esperado:** `#/u/conta_a` não é retornado para **Conta B** (`profiles_select_not_blocked`) e a inserção em `follows` falha pela política `follows_insert_own_not_blocked`.

5. **Somente a Administradora lê e atualiza denúncias:**
   - **Conta B** envia uma denúncia contra `conta_a`.
   - Logado como **Conta A** ou **Conta B**, consulte `reports`:
     `await window._ybyTest.sb.from('reports').select('*')`
   - **Esperado:** retorna lista vazia `[]` para contas comuns. Logado como **Admin**, lista todas as denúncias e permite alterar o `status`.

6. **Upload fora da própria pasta no Storage é negado:**
   - Logado como **Conta B**, tente enviar um arquivo para o caminho `{uuid_da_conta_a}/teste.jpg` no bucket `avatars`.
   - **Esperado:** erro de permissão RLS (`403` / `new row violates row-level security policy`).

---

# Roteiro de Testes — Etapa 4 (3 Contas A, B, C + Sessão Anônima)

Execute após rodar `supabase/migrations/0002_etapa4_saberes.sql` e liberar `publicarSaberes` e `comentar` apenas para as contas de teste em `public.feature_access`:
```sql
insert into public.feature_access (user_id, feature)
values ('<UUID_A>', 'publicarSaberes'), ('<UUID_A>', 'comentar'),
       ('<UUID_B>', 'publicarSaberes'), ('<UUID_B>', 'comentar');
```

1. **Conta A publica:** ok (aparece no feed "Tudo" e "Da Praça" em ordem do tempo).
2. **Conta C sem `feature_access`:** botão oculto no app; tentativa direta via API retorna `FEATURE_DISABLED`.
3. **Limites diários:** 3ª postagem de conta nova (`observation_until > now()`) no mesmo dia é negada (`DAILY_POST_LIMIT`); 6ª de conta antiga é negada; dois envios simultâneos no limite aprovam só 1 (`pg_advisory_xact_lock`).
4. **Comentário + notificação:** Conta B comenta na postagem de A → comentário aparece em ordem cronológica sem contador público e Conta A recebe notificação discreta em **Presença → Minha atividade**.
5. **Bloqueio bilateral:** Conta B bloqueia Conta A → A não vê postagens de B nem consegue comentar (`BLOCKED`).
6. **Silenciar:** Conta C silencia Conta A → postagens de A somem do feed de C.
7. **Edição (15 min) e Soft Delete:** Conta A edita aos 5 min → ok (exibe selo `editado`); aos 20 min → negado (`EDIT_WINDOW_EXPIRED`). Conta A apaga → some do feed, mas linha permanece no banco com `deleted_at`.
8. **Sessão anônima:** lê o feed normalmente; tentar publicar, comentar, salvar ou apreciar via API é negado pela RLS.
9. **Privacidade de Salvos e Apreciar:** Conta B tenta ler `saved_posts` ou `appreciations` de A → retorna vazio; Conta A vê apenas o próprio total via `get_my_post_appreciation_count(post_id)`.
10. **3 denúncias:** 3 contas denunciam uma postagem/comentário → `hidden_at` é preenchido automaticamente; Administradora restaura ou rejeita no Painel da Administração.
11. **Campos protegidos e Storage:** tentativa de enviar `author_id` de outro usuário, `hidden_at` ou `deleted_at` no INSERT é bloqueada; upload fora de `{uid}/` ou maior que 5MB no bucket `post-images` é negado.
