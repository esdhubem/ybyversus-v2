const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { sortPostsByDateDesc, groupConsecutivePosts } = require('../js/app.js');

const ROOT = path.resolve(__dirname, '..');

// 1. Verificar ausência de termos proibidos (papéis removidos / modo teste)
const FORBIDDEN = [
  /\bcurador(a)?\b/i,
  /\bcriador(a)?\b/i,
  /\bpesquisador(a)?\b/i,
  /guardi[aã]o/i,
  /soberano/i,
  /homologa[çc][aã]o/i,
  /chave de editora/i,
  /modo teste/i,
  /ybygram/i,
  /fedeverso/i,
  /yvyversus/i
];

const FILES_TO_SCAN = [
  'index.html',
  'css/styles.css',
  'js/app.js',
  'data/config.json',
  'data/documentos.json',
  'data/fediverso.json',
  'data/posts.json'
];

let passed = 0;

for (const rel of FILES_TO_SCAN) {
  const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const rx of FORBIDDEN) {
    assert(!rx.test(content), `Termo proibido ${rx} encontrado em ${rel}`);
  }
}
passed++;
console.log('✅ PASS: Nenhum termo proibido de papéis antigos ou marca incorreta');

// 2. Validar JSONs e configurações iniciais
const jsonFiles = [
  'manifest.json',
  'data/config.json',
  'data/documentos.json',
  'data/fediverso.json',
  'data/posts.json'
];

for (const rel of jsonFiles) {
  JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
}
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/config.json'), 'utf8'));
assert.strictEqual(typeof cfg.flags.chipFediverso, 'boolean', 'chipFediverso deve ser boolean');
assert.strictEqual(typeof cfg.flags.chipSeguindo, 'boolean', 'chipSeguindo deve ser boolean');
assert.strictEqual(cfg.limites.postsPorDiaColaborador, 5);
assert.strictEqual(cfg.limites.denunciasParaOcultar, 3);
passed++;
console.log('✅ PASS: JSONs válidos e flags/limites da Etapa 1 corretos');

// 3. Testar ordenação cronológica decrescente
const unsorted = [
  { id: '1', authorHandle: '@a', createdAt: '2026-12-03T10:00:00Z' },
  { id: '2', authorHandle: '@b', createdAt: '2026-12-03T12:00:00Z' },
  { id: '3', authorHandle: '@c', createdAt: '2026-12-03T11:00:00Z' }
];
const sorted = sortPostsByDateDesc(unsorted);
assert.deepStrictEqual(sorted.map((p) => p.id), ['2', '3', '1']);
passed++;
console.log('✅ PASS: Ordenação cronológica decrescente funciona corretamente');

// 4. Testar agrupamento de 3+ posts seguidos da mesma pessoa
const seq = [
  { id: '1', authorHandle: '@ana', createdAt: '2026-12-03T15:00:00Z' },
  { id: '2', authorHandle: '@ana', createdAt: '2026-12-03T14:00:00Z' },
  { id: '3', authorHandle: '@ana', createdAt: '2026-12-03T13:00:00Z' },
  { id: '4', authorHandle: '@beto', createdAt: '2026-12-03T12:00:00Z' },
  { id: '5', authorHandle: '@beto', createdAt: '2026-12-03T11:00:00Z' }
];
const grouped = groupConsecutivePosts(seq);
assert.strictEqual(grouped.length, 3, '1 grupo de 3 (@ana) + 2 individuais (@beto)');
assert.strictEqual(grouped[0].type, 'group');
assert.strictEqual(grouped[0].lead.id, '1');
assert.strictEqual(grouped[0].rest.length, 2);
assert.strictEqual(grouped[1].type, 'single');
assert.strictEqual(grouped[2].type, 'single');
passed++;
console.log('✅ PASS: Agrupamento de 3+ posts consecutivos funciona corretamente');

console.log(`\nRESULTADO ETAPA 1: ${passed} passaram, 0 falharam.`);
