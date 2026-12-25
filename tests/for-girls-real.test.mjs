// For Girl's real em captura (19/12/2026): migration segura,
// kit premium gateado pelo slug, previa bonita com noindex e
// nenhum dado inventado (preco vigente, horario, telefone, Pix).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { onRequest, shopSeo } from '../functions/_middleware.js';
import { publicShop, priceLabelFromCents } from '../js/core.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const sql = read('supabase/migrations/20261219120000_for_girls_real.sql');
assert.match(sql, /'For Girl''s', 'for-girls', 'catalogo', 'America\/Sao_Paulo', ''/); ok();
assert.match(sql, /seokora@koraagenda\.com\.br/); ok();
assert.match(sql, /raise exception 'Master seokora nao encontrado'/); ok();
// Slug ocupado para com erro, nunca sobrescreve.
assert.match(sql, /Slug for-girls ja existe/); ok();
assert.ok(!/on conflict \(slug\) do update/.test(sql)); ok();
assert.match(sql, /'teste', 'Mensal', current_date \+ 30, 12490, true/); ok();
// Pagamento desligado nas tres travas, Pix nulo, entrega desligada.
assert.match(sql, /false, false, false,\s+null, null, null, null,\s+false, false/); ok();
assert.match(sql, /'byforgirls', '#9B2C4F', 'playfair-display', 'dm-sans'/); ok();
assert.match(sql, /Avenida Saramenha, 1577, Guarani, Belo Horizonte\/MG/); ok();
assert.match(sql, /"catalog":true,"services":false,"booking":false/); ok();
assert.match(sql, /"unavailable":true/); ok();
assert.match(sql, /A roupa certa te transforma/); ok();
// Produtos reais, Consultar valor (price_cents 0), preco so
// datado na descricao, nenhum telefone dos dois divergentes.
for (const peca of ['Macaquinho leve e fluido', 'Conjunto leve e fluido',
  'Macacão pantalona tomara que caia', 'Calça balloon',
  'Blusa de alfaiataria', 'Conjunto de crochê', 'Vestido de tule',
  'Blusa frente única de tricô modal']) {
  assert.ok(sql.includes(peca), peca); ok();
}
assert.match(sql, /insert into public\.products/); ok();
assert.ok(!/98477|98682|3198/.test(sql)); ok();
assert.ok(!/insert into public\.(clients|appointments|orders|promo_codes|subscriptions|shop_professionals|barbers|club_plans|services)/.test(sql)); ok();
assert.match(sql, /generate_series\(0, 6\) d/); ok();
// Midia so do prefixo permitido, sempre for-girls.
for (const m of sql.matchAll(/https:\/\/[^\s'"]+/g)) {
  assert.ok(m[0].startsWith('https://koraagenda.com.br/assets/brand/for-girls-'), m[0]); ok();
}
// Uma peca indisponivel (embaixo de tudo), resto disponivel.
assert.equal((sql.match(/false, false\)/g) || []).length >= 1, true); ok();

// Consultar valor no nucleo: preco zero nunca vira R$ 0,00.
assert.equal(priceLabelFromCents(0), 'Consultar valor'); ok();
const pub = publicShop({
  shops: [{ id: 's1', slug: 'for-girls', name: "For Girl's", mode: 'catalogo',
    visibility: { catalog: true, unavailable: true } }],
  barbers: [], services: [], clubPlans: [], hours: [],
  products: [
    { id: 'p1', shopId: 's1', name: 'Macaquinho', priceCents: 0, available: true, photos: [] },
    { id: 'p2', shopId: 's1', name: 'Frente única', priceCents: 0, available: false, photos: [] },
  ],
}, 's1');
assert.equal(pub.products[0].priceLabel, 'Consultar valor'); ok();
assert.equal(pub.products[0].available, true); ok();
assert.equal(pub.products[1].available, false); ok(); // esgotado embaixo

const cliente = read('cliente.html');
assert.ok(cliente.includes("avuadoSlug === 'for-girls'")); ok();
assert.ok(cliente.includes('css/for-girls.css')); ok();
assert.ok(cliente.includes("import('./js/for-girls.js?v=20261220f')")); ok();
assert.ok(cliente.includes("const isForGirls = pub.slug === 'for-girls'")); ok();
assert.ok(cliente.includes('Peça nova toda semana')); ok();
assert.ok(cliente.includes('Vestiu, tá pronta')); ok();
assert.ok(cliente.includes('Como comprar')); ok();
assert.ok(cliente.includes('suporte@koraagenda.com.br')
  || cliente.includes('footerSupportHtml')); ok();
assert.ok(!cliente.includes('98477') && !cliente.includes('98682')); ok();
// Sem travessao nas secoes novas da loja.
const fgSection = cliente.split("For Girl's premium (19/12/2026)")[1]
  .split('// Clubes visiveis')[0];
assert.ok(!fgSection.includes('—')); ok();
// Versao unica nova em todas as paginas.
for (const page of ['cliente.html', 'index.html', 'admin.html',
  'master.html', 'profissional.html']) {
  const src = read(page);
  assert.ok(!src.includes('20261218a'), page); ok();
  assert.ok(src.includes('20261220f'), page); ok();
}

// Assets e vendor existem e sao leves.
for (const f of ['assets/brand/for-girls-capa.webp',
  'assets/brand/for-girls-logo-perfil.webp', 'assets/brand/for-girls-fundo.webp',
  'assets/brand/for-girls-loja.webp', 'assets/brand/for-girls-cuidado.webp',
  'assets/brand/for-girls-banner-jeans.webp',
  'assets/brand/for-girls-banner-macaquinho.webp',
  'assets/brand/for-girls-prod-macaquinho.webp',
  'assets/brand/for-girls-prod-frente-unica.webp',
  'css/for-girls.css', 'js/for-girls.js',
  'js/vendor/atropos.min.js', 'js/vendor/splide.min.js',
  'js/vendor/aos.js', 'js/vendor/photoswipe.esm.min.js',
  'js/vendor/photoswipe-lightbox.esm.min.js',
  'css/vendor/atropos.min.css', 'css/vendor/splide.min.css',
  'css/vendor/aos.css', 'css/vendor/photoswipe.css',
  'js/vendor/licenses/atropos-LICENSE.txt',
  'js/vendor/licenses/splide-LICENSE.txt',
  'js/vendor/licenses/aos-LICENSE.txt',
  'js/vendor/licenses/photoswipe-LICENSE.txt',
  'js/vendor/licenses/lucide-LICENSE.txt']) {
  assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f); ok();
}
const fgJs = read('js/for-girls.js');
for (const lib of ['splide.min.js', 'atropos.min.js', 'aos.js',
  'photoswipe-lightbox.esm.min.js', 'prefers-reduced-motion']) {
  assert.ok(fgJs.includes(lib), lib); ok();
}
assert.ok(!/gsap|three/i.test(fgJs)); ok();
// Fora do sitemap.
assert.ok(!read('sitemap.xml').includes('for-girls')); ok();

// Middleware: previa bonita + noindex, 404 se nao existir no banco.
const seo = shopSeo({ slug: 'for-girls', name: "For Girl's", mode: 'catalogo',
  city: 'Belo Horizonte/MG', description: 'x',
  cover_url: 'https://koraagenda.com.br/assets/brand/for-girls-capa.webp' },
  'https://koraagenda.com.br');
assert.equal(seo.title, "For Girl's | Moda feminina no Guarani, Belo Horizonte/MG"); ok();
assert.ok(seo.image.endsWith('for-girls-capa.webp')); ok();
const context = fetchImpl => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request('https://koraagenda.com.br/for-girls'),
    env: { ASSETS: { fetch: async () => new Response(
      '<head><title>Agendar horário</title></head><body>vitrine</body>') } },
    next: async () => new Response('next', { status: 404 }),
  };
};
let res = await onRequest(context(async () => new Response(JSON.stringify([{
  name: "For Girl's", slug: 'for-girls', mode: 'catalogo',
  city: 'Belo Horizonte/MG', description: 'Moda feminina.',
  cover_url: 'https://koraagenda.com.br/assets/brand/for-girls-capa.webp',
}]), { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();
assert.ok((await res.text()).includes("For Girl's | Moda feminina")); ok();
res = await onRequest(context(async () => new Response('[]',
  { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();

console.log(`for-girls-real ok (${n})`);
