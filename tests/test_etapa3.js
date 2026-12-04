const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { sanitizeFediverseHtml, filterAndNormalizeStatuses } = require('../js/fediverso.js');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;

// 1. Verificar DOMPurify vendorizado e JSONs da Etapa 3
assert(fs.existsSync(path.join(ROOT, 'vendor/purify.min.js')), 'vendor/purify.min.js ausente');
const fediCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fediverso.json'), 'utf8'));
assert(Array.isArray(fediCfg.hashtagsPermitidas) && fediCfg.hashtagsPermitidas.length > 0);
assert(Array.isArray(fediCfg.perfisNoticias) && fediCfg.perfisNoticias.length > 0);
JSON.parse(fs.readFileSync(path.join(ROOT, 'data/noticias-yby.json'), 'utf8'));
JSON.parse(fs.readFileSync(path.join(ROOT, 'data/secoes.json'), 'utf8'));
passed++;
console.log('✅ PASS: DOMPurify vendorizado e JSONs da Etapa 3 válidos');

// 2. Sanitização de HTML externo
const dirty = '<p>Olá</p><script>alert(1)</script><img src="x" onerror="alert(2)">';
const clean = sanitizeFediverseHtml(dirty);
assert(!/<script/i.test(clean), 'Script deve ser removido');
assert(!/onerror=/i.test(clean), 'Handlers inline devem ser removidos');
passed++;
console.log('✅ PASS: Sanitização remove scripts e eventos inline');

// 3. Filtros de entrada do Fediverso (sem boosts/respostas, bloqueios, idioma, limite diário)
const sample = [
  { id: '1', visibility: 'public', language: 'pt', created_at: '2026-12-03T10:00:00Z', account: { acct: 'ana@mastodon.social', display_name: 'Ana' }, content: '<p>Post 1</p>', spoiler_text: 'Política', sensitive: true, url: 'https://mastodon.social/@ana/1' },
  { id: '2', visibility: 'public', language: 'pt', created_at: '2026-12-03T11:00:00Z', account: { acct: 'ana@mastodon.social', display_name: 'Ana' }, content: '<p>Post 2</p>' },
  { id: '3', visibility: 'public', language: 'pt', created_at: '2026-12-03T12:00:00Z', account: { acct: 'ana@mastodon.social', display_name: 'Ana' }, content: '<p>Post 3</p>' },
  { id: '4', visibility: 'public', language: 'pt', created_at: '2026-12-03T13:00:00Z', account: { acct: 'ana@mastodon.social', display_name: 'Ana' }, content: '<p>Post 4 (excede limite 3/dia)</p>' },
  { id: '5', visibility: 'public', language: 'pt', reblog: { id: '99' }, created_at: '2026-12-03T14:00:00Z', account: { acct: 'beto@mastodon.social' }, content: '<p>Boost</p>' },
  { id: '6', visibility: 'public', language: 'pt', in_reply_to_id: '88', created_at: '2026-12-03T14:05:00Z', account: { acct: 'beto@mastodon.social' }, content: '<p>Resposta</p>' },
  { id: '7', visibility: 'public', language: 'en', created_at: '2026-12-03T14:10:00Z', account: { acct: 'carol@mastodon.social' }, content: '<p>English post</p>' },
  { id: '8', visibility: 'public', language: 'pt', created_at: '2026-12-03T14:15:00Z', account: { acct: 'spam@instancia.bloqueada' }, content: '<p>Bloqueado</p>' }
];

const normalized = filterAndNormalizeStatuses(sample, {
  instance: 'mastodon.social',
  idioma: 'pt',
  instanciasBloqueadas: ['instancia.bloqueada'],
  contasBloqueadas: [],
  maxPerDay: 3
});

assert.strictEqual(normalized.length, 3, 'Apenas os 3 primeiros posts públicos em PT da Ana devem entrar');
assert.strictEqual(normalized[0].spoilerText, 'Política');
assert.strictEqual(normalized[0].sensitive, true);
assert.strictEqual(normalized[0].originUrl, 'https://mastodon.social/@ana/1');
passed++;
console.log('✅ PASS: Filtros de boosts, respostas, idioma, bloqueios, CW e limite 3/dia funcionam');

console.log(`\nRESULTADO ETAPA 3: ${passed} passaram, 0 falharam.`);
