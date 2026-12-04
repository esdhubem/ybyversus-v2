const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { translateDbError, extractYouTubeId } = require('../js/saberes.js');

const rootDir = path.join(__dirname, '..');

// 1. Verificar migration 0002_etapa4_saberes.sql
const sqlPath = path.join(rootDir, 'supabase', 'migrations', '0002_etapa4_saberes.sql');
assert.ok(fs.existsSync(sqlPath), '0002_etapa4_saberes.sql deve existir');
const sql = fs.readFileSync(sqlPath, 'utf8');

[
  'feature_access',
  'posts',
  'comments',
  'saved_posts',
  'appreciations',
  'notifications'
].forEach((tbl) => {
  assert.ok(
    new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`, 'i').test(sql),
    `RLS deve estar ligado em ${tbl}`
  );
});

assert.ok(
  /origin text NOT NULL DEFAULT 'praca'/i.test(sql) &&
    /allow_citations boolean NOT NULL DEFAULT true/i.test(sql) &&
    /deleted_at timestamptz/i.test(sql) &&
    /hidden_at timestamptz/i.test(sql),
  'Tabela posts deve conter origin, allow_citations, deleted_at e hidden_at (preparo Etapa 4A)'
);

assert.ok(
  /REVOKE ALL ON FUNCTION public\.get_my_post_appreciation_count\(uuid\) FROM public, anon;/i.test(sql) &&
    /GRANT EXECUTE ON FUNCTION public\.get_my_post_appreciation_count\(uuid\) TO authenticated;/i.test(sql),
  'RPC get_my_post_appreciation_count deve revogar public/anon e conceder apenas a authenticated'
);

assert.ok(
  /REVOKE ALL ON FUNCTION public\.admin_moderate_target\(uuid, text\) FROM public, anon;/i.test(sql) &&
    /GRANT EXECUTE ON FUNCTION public\.admin_moderate_target\(uuid, text\) TO authenticated;/i.test(sql),
  'RPC admin_moderate_target deve revogar public/anon e conceder apenas a authenticated'
);

assert.ok(
  /post-images/i.test(sql),
  'Migration deve configurar o bucket post-images'
);

// 2. Verificar documentação SECURITY DEFINER
const secDocPath = path.join(rootDir, 'supabase', 'security-definer.md');
assert.ok(fs.existsSync(secDocPath), 'supabase/security-definer.md deve existir');
const secDoc = fs.readFileSync(secDocPath, 'utf8');
assert.ok(secDoc.includes('get_my_post_appreciation_count'), 'security-definer.md deve documentar get_my_post_appreciation_count');
assert.ok(secDoc.includes('admin_moderate_target'), 'security-definer.md deve documentar admin_moderate_target');

// 3. Verificar data/config.json
const config = JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'config.json'), 'utf8'));
assert.strictEqual(config.flags.publicarSaberes, false, 'publicarSaberes deve iniciar desligado (false)');
assert.strictEqual(config.flags.comentar, false, 'comentar deve iniciar desligado (false)');
assert.ok(Array.isArray(config.eixos) && config.eixos.length === 8, 'config.json deve conter 8 eixos');
assert.strictEqual(config.limites.minutosEdicao, 15, 'limite de edição deve ser 15 minutos');

// 4. Testar helpers de js/saberes.js
assert.strictEqual(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
assert.strictEqual(extractYouTubeId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
assert.strictEqual(extractYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
assert.strictEqual(extractYouTubeId('https://example.com/artigo'), null);
assert.strictEqual(extractYouTubeId('javascript:alert(1)'), null);

assert.ok(
  translateDbError({ message: 'DAILY_POST_LIMIT' }).includes('limite diário'),
  'translateDbError deve traduzir DAILY_POST_LIMIT'
);
assert.ok(
  translateDbError({ message: 'EDIT_WINDOW_EXPIRED' }).includes('15 minutos'),
  'translateDbError deve traduzir EDIT_WINDOW_EXPIRED'
);
assert.ok(
  translateDbError({ message: 'FEATURE_DISABLED' }).includes('testes'),
  'translateDbError deve traduzir FEATURE_DISABLED'
);
assert.ok(
  translateDbError({ message: 'new row violates row-level security policy' }).includes('permissão'),
  'translateDbError deve traduzir erro genérico de RLS'
);

console.log('test_etapa4.js: todos os testes passaram.');
