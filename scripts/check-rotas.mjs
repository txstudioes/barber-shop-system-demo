// Checagem de fumaça das rotas públicas da Kora (somente leitura).
// Uso: node scripts/check-rotas.mjs [base]
// Sai com código 1 se alguma rota obrigatória falhar.
const base = (process.argv[2] || 'https://koraagenda.com.br').replace(/\/$/, '');
const checks = [
  { path: '/', status: 200, includes: ['Kora'] },
  { path: '/kora/', status: 200, includes: ['R$ 124,90', 'R$ 179,90', 'R$ 249,90'], excludes: ['lista de espera', 'Mais escolhido'] },
  { path: '/tx-studio/', status: 200, includes: ['R$ 124,90'], excludes: ['lista de espera'] },
  { path: '/vendas', status: 200, includes: ['R$ 124,90'], excludes: ['lista de espera', 'R$ 1.124,90'] },
  { path: '/modelos', status: 200, includes: ['Barbearia Premium', 'R$ 00,00'], excludes: ['Drop urbano • drop urbano'] },
  { path: '/bhrisa', status: 200, includes: ['BHRISA'] },
  { path: '/marcos-barbearia', status: 200, includes: ['Marcos'] },
  { path: '/privacidade', status: 200, includes: ['Privacidade'] },
  { path: '/slug-que-nao-existe-kora', status: 404 },
];
let failed = 0;
for (const c of checks) {
  try {
    const res = await fetch(base + c.path, { redirect: 'follow' });
    const text = await res.text();
    const problems = [];
    if (res.status !== c.status) problems.push(`status ${res.status} != ${c.status}`);
    for (const t of c.includes || []) if (!text.includes(t)) problems.push(`faltou "${t}"`);
    for (const t of c.excludes || []) if (text.includes(t)) problems.push(`sobrou "${t}"`);
    console.log(`${problems.length ? 'FALHOU' : 'OK    '} ${c.path} (${res.status})${problems.length ? ' — ' + problems.join('; ') : ''}`);
    if (problems.length) failed++;
  } catch (err) {
    console.log(`FALHOU ${c.path} — ${err.message}`);
    failed++;
  }
}
process.exit(failed ? 1 : 0);
