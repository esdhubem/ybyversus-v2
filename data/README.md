# Arquivos de Dados (`/data`)

Estes arquivos alimentam o aplicativo **YBY VersuS** de forma transparente e versionada.

## `config.json`
Controla recursos visíveis e limites de entrada da Praça:
- `flags.chipFediverso` (`boolean`): exibe ou oculta o filtro `Fediverso`.
- `flags.chipSeguindo` (`boolean`): exibe ou oculta o filtro `Seguindo`.
- `limites.postsPorDiaColaborador` (`number`): máximo de postagens diárias por colaborador.
- `limites.postsPorDiaContaFediverso` (`number`): máximo de postagens diárias por conta do Fediverso.
- `limites.recadosPorDiaObservacao` (`number`): limite diário de Recados no período de observação.
- `limites.diasObservacao` (`number`): duração (em dias) do período de observação.
- `limites.denunciasParaOcultar` (`number`): quantidade de denúncias pendentes que ocultam um item automaticamente até revisão.
- `maxImageSizeMB` (`number`): tamanho máximo de imagem para envio (em MB).

## `documentos.json`
Lista de documentos e páginas oficiais:
```json
{
  "id": "identificador",
  "titulo": "Título exibido no app",
  "url": "https://...",
  "versao": "1.0",
  "data": "AAAA-MM-DD",
  "menuTopo": true
}
```
Itens com `"menuTopo": true` aparecem no menu `☰` do cabeçalho (`Sobre o YBY`, `Manifesto`, `Blog`). Todos os itens aparecem em **Presença → Configurações e atividade → Documentos**.

## `fediverso.json`
Configuração de leitura do Fediverso (ativada na Etapa 3):
- `idioma`: idioma padrão (`"pt"`).
- `instancias`: lista de instâncias permitidas.
- `hashtagsPermitidas`: hashtags dos eixos temáticos (sem `#`).
- `instanciasBloqueadas` e `contasBloqueadas`: listas de bloqueio.

## `posts.json`
Lista cronológica de postagens da Praça:
```json
{
  "id": "post-001",
  "authorHandle": "@pessoa",
  "authorName": "Nome Público",
  "origin": "praça",
  "originLabel": "Da Praça",
  "originUrl": "",
  "title": "Título opcional",
  "body": "Texto do saber ou pensamento",
  "createdAt": "2026-12-03T12:00:00Z"
}
```
