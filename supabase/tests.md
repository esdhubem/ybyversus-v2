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
