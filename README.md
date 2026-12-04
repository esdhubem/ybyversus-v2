# YBY VersuS v2 (Base Limpa)

Reconstrução modular e enxuta do aplicativo **YBY VersuS**.

## Estrutura
- `index.html` — Página inicial limpa (Praça, Tempo, Presença).
- `css/styles.css` — Estilos com suporte a tema claro/escuro.
- `js/app.js` — Lógica modular inicial.
- `assets/` — Logotipos oficiais.

## Regras desta base inicial
1. **Cidadão(ã) & Colaborador(a):** Quem entra é **Cidadão(ã)** (lê todos os conteúdos). Ao preencher o BioPerfil com foto e redes sociais, torna-se **Colaborador(a)** para postar em Saberes, gravar vídeos instantâneos (24h) e comentar.
2. **Vídeos Instantâneos (24h):** Na Rede de Conexão aparecem apenas `"Seu saber"` e os vídeos instantâneos de pessoas que você segue.
3. **Saberes e Pensamentos:** Todas as postagens são públicas para todos e exibidas em **ordem cronológica**.

## Checklist antes da divulgação pública
- [ ] Configurar **Custom SMTP** no Supabase (Resend ou Brevo) com remetente **YBY versus** (`noreply@ybyversus.org`).
- [ ] Traduzir o template de e-mail (*Magic Link*) no Supabase para português (evitando o agrupamento `•••` no Gmail).
- [ ] Promover conta administradora via SQL (`update public.profiles set role = 'admin' where slug = 'silviane';`).
