const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { translateDbError, validateCitationReflection } = require('../js/saberes.js');

const rootDir = path.join(__dirname, '..');

// 1. Verificar migration 0003_etapa4a_citar.sql
const sqlPath = path.join(rootDir, 'supabase', 'migrations', '0003_etapa4a_citar.sql');
assert.ok(fs.existsSync(sqlPath), '0003_etapa4a_citar.sql deve existir');
const sql = fs.readFileSync(sqlPath, 'utf8');

assert.ok(/allow_citations boolean not null default true/i.test(sql), 'profiles deve ter allow_citations');
assert.ok(/cited_post_id uuid/i.test(sql), 'posts deve ter cited_post_id');
assert.ok(/cited_detached_at timestamptz/i.test(sql), 'posts deve ter cited_detached_at');
assert.ok(/'citation'/.test(sql), 'reports.target_type deve aceitar citation');
assert.ok(/'citacao'/.test(sql), 'notifications.type deve aceitar citacao');
assert.ok(
  /REVOKE ALL ON FUNCTION public\.detach_my_citation\(uuid\) FROM public, anon;/i.test(sql) &&
    /GRANT EXECUTE ON FUNCTION public\.detach_my_citation\(uuid\) TO authenticated;/i.test(sql),
  'RPC detach_my_citation deve revogar public/anon e conceder apenas a authenticated'
);

// 2. Verificar security-definer.md
const secDoc = fs.readFileSync(path.join(rootDir, 'supabase', 'security-definer.md'), 'utf8');
assert.ok(secDoc.includes('detach_my_citation'), 'security-definer.md deve documentar detach_my_citation');
assert.ok(secDoc.includes('notify_on_citation'), 'security-definer.md deve documentar notify_on_citation');

// 3. Verificar config.json
const config = JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'config.json'), 'utf8'));
assert.strictEqual(config.flags.citarNaPraca, false, 'citarNaPraca deve iniciar desligado (false)');
assert.strictEqual(config.limites.citacoesPorDiaObservacao, 1, 'citacoesPorDiaObservacao deve ser 1');
assert.strictEqual(config.limites.citacoesPorDiaColaborador, 3, 'citacoesPorDiaColaborador deve ser 3');
assert.strictEqual(config.limites.minPalavrasCitacao, 4, 'minPalavrasCitacao deve ser 4');
assert.strictEqual(config.limites.minCaracteresCitacao, 40, 'minCaracteresCitacao deve ser 40');

// 4. Testar validação de reflexão (sem contar links e emojis)
assert.strictEqual(validateCitationReflection('Concordo muito!', 4, 40).ok, false, 'Deve recusar texto curto');
assert.strictEqual(
  validateCitationReflection('Veja https://exemplo.com/artigo-muito-longo-com-muitas-palavras 🔥🔥🔥', 4, 40).ok,
  false,
  'Links e emojis não devem contar para o mínimo de palavras/caracteres'
);
assert.strictEqual(
  validateCitationReflection('Essa experiência na horta escolar mostra como a agroecologia fortalece a comunidade local.', 4, 40).ok,
  true,
  'Reflexão com >= 4 palavras e >= 40 caracteres deve passar'
);

// 5. Tradução de erros de citação
assert.ok(
  translateDbError({ message: 'CITATION_CHAIN_FORBIDDEN' }).includes('outra citação'),
  'translateDbError deve traduzir CITATION_CHAIN_FORBIDDEN'
);
assert.ok(
  translateDbError({ message: 'DAILY_CITATION_LIMIT' }).includes('citações'),
  'translateDbError deve traduzir DAILY_CITATION_LIMIT'
);

// 6. UI deve usar "Citar na Praça" e nunca "Repost"
const appJs = fs.readFileSync(path.join(rootDir, 'js', 'app.js'), 'utf8');
assert.ok(appJs.includes('Citar na Praça'), 'UI deve conter botão Citar na Praça');
assert.ok(appJs.includes('O que isto te fez pensar?'), 'UI deve conter placeholder O que isto te fez pensar?');
assert.ok(appJs.includes('Postagem original indisponível'), 'UI deve conter estado Postagem original indisponível');
assert.ok(!/\brepost\b/i.test(appJs), 'UI não deve usar o termo Repost');

console.log('test_etapa4a.js: todos os testes passaram.');
