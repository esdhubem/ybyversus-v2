const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { parseLinksText } = require('../js/bioperfil.js');

const ROOT = path.resolve(__dirname, '..');
let passed = 0;

// 1. Verificar bibliotecas vendorizadas
assert(fs.existsSync(path.join(ROOT, 'vendor/supabase.min.js')), 'vendor/supabase.min.js ausente');
assert(fs.existsSync(path.join(ROOT, 'vendor/qrcode.min.js')), 'vendor/qrcode.min.js ausente');
passed++;
console.log('✅ PASS: Bibliotecas Supabase e QRCode vendorizadas localmente');

// 2. Garantir ausência da chave service_role no repositório
const scanFiles = [
  'index.html',
  'css/styles.css',
  'js/app.js',
  'js/supabase-client.js',
  'js/bioperfil.js',
  'data/config.json',
  'sw.js'
];
for (const rel of scanFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert(!/service_role/i.test(txt), `service_role encontrado em ${rel}`);
}
passed++;
console.log('✅ PASS: Nenhuma chave service_role presente no código ou config');

// 3. Verificar RLS habilitado em todas as tabelas da migração 0001
const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/0001_etapa2_schema.sql'), 'utf8');
const tables = [
  'profiles',
  'profile_links',
  'profile_contacts',
  'terms_acceptances',
  'follows',
  'blocks',
  'mutes',
  'reports'
];
for (const t of tables) {
  const rx = new RegExp(`alter table public\\.${t} enable row level security`, 'i');
  assert(rx.test(sql), `RLS não habilitado para tabela ${t}`);
}
assert(/create or replace function public\.is_admin\(\)/i.test(sql), 'Função is_admin() ausente');
passed++;
console.log('✅ PASS: RLS habilitado em todas as 8 tabelas + função is_admin()');

// 4. Testar parser de links (máx 8 e apenas http/https)
const rawLinks = Array.from({ length: 10 }, (_, i) => `Link ${i + 1} | https://exemplo.org/${i + 1}`).join('\n') +
  '\nInvalido | javascript:alert(1)';
const parsed = parseLinksText(rawLinks);
assert.strictEqual(parsed.length, 8, 'Deve limitar a 8 links');
assert(parsed.every((l) => /^https?:\/\//.test(l.url)), 'Deve aceitar apenas http/https');
passed++;
console.log('✅ PASS: Parser de links limita a 8 e filtra URLs inválidas');

console.log(`\nRESULTADO ETAPA 2: ${passed} passaram, 0 falharam.`);
