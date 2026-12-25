// Meu Bem Imoveis real em captura (20/12/2026): migration
// segura, kit premium gateado pelo slug no padrao normal das
// outras lojas da caca, sem 3D (decisao do Lucas em
// 20/12/2026 depois de testar casinha e predio clicavel),
// previa bonita com noindex
// e nenhum dado inventado (preco vigente, horario, Pix).
// WhatsApp publico unico confirmado entra. Preco so datado
// na descricao, quando ela publicou. Ja alugado embaixo.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { onRequest, shopSeo } from '../functions/_middleware.js';
import { publicShop, priceLabelFromCents } from '../js/core.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const sql = read('supabase/migrations/20261220120000_meu_bem_imoveis_real.sql');
assert.match(sql, /'Meu Bem Imóveis', 'meu-bem-imoveis', 'catalogo',\s+'America\/Sao_Paulo', '5569999907000'/); ok();
assert.match(sql, /seokora@koraagenda\.com\.br/); ok();
assert.match(sql, /raise exception 'Master seokora nao encontrado'/); ok();
assert.match(sql, /Slug meu-bem-imoveis ja existe/); ok();
assert.ok(!/on conflict \(slug\) do update/.test(sql)); ok();
assert.match(sql, /'teste', 'Mensal', current_date \+ 30, 12490, true/); ok();
assert.match(sql, /false, false, false,\s+null, null, null, null,\s+false, false/); ok();
assert.match(sql, /'imobiliariameubem', '#80312C', 'playfair-display', 'inter'/); ok();
assert.match(sql, /Avenida Calama, 2666, Liberdade, Porto Velho\/RO/); ok();
assert.match(sql, /"catalog":true,"services":false,"booking":false/); ok();
assert.match(sql, /"unavailable":true/); ok();
assert.match(sql, /Seu novo lar começa aqui/); ok();
assert.match(sql, /Mais de 200 negócios por ano/); ok();
// Horario nao confirmado: hours nulos, sem horario cravado.
assert.match(sql, /generate_series\(0, 6\) d/); ok();
assert.ok(!/\d{1,2}h às \d{1,2}h/.test(sql)); ok();
// Imoveis reais, Consultar valor, preco so datado.
for (const item of ['Sobrado no São João Bosco',
  'Casa no Total Ville 1, Aeroclube',
  'Sala comercial no Medical Center, Areal',
  'Casas no Condomínio Valença, Nova Esperança',
  'Casa no Condomínio Terra Brasil, Nova Esperança',
  'Apartamento no Varandas do Madeira',
  'Apartamento mobiliado no Industrial',
  'Salas comerciais em Pedrinhas']) {
  assert.ok(sql.includes(item), item); ok();
}
assert.match(sql, /insert into public\.products/); ok();
assert.match(sql, /19\/08\/2026[\s\S]{0,260}R\$ 480\.000,00/); ok();
assert.match(sql, /código 5129[\s\S]{0,320}R\$ 395\.000,00/); ok();
assert.ok(!/insert into public\.(clients|appointments|orders|promo_codes|subscriptions|shop_professionals|barbers|club_plans|services)/.test(sql)); ok();
for (const m of sql.matchAll(/https:\/\/[^\s'"]+/g)) {
  assert.ok(m[0].startsWith('https://koraagenda.com.br/assets/brand/meu-bem-imoveis-'), m[0]); ok();
}
// 12 imoveis, 2 indisponiveis (ja alugados, palavras dela).
assert.equal((sql.match(/meu-bem-imoveis-prod-/g) || []).length, 12); ok();
assert.equal((sql.match(/false, false\)/g) || []).length, 2); ok();
assert.match(sql, /ja foi alugado, entra como indisponível/); ok();
assert.match(sql, /ja alugamos todas, entra como indisponível/); ok();

assert.equal(priceLabelFromCents(0), 'Consultar valor'); ok();
const pub = publicShop({
  shops: [{ id: 's1', slug: 'meu-bem-imoveis', name: 'Meu Bem Imóveis',
    mode: 'catalogo', visibility: { catalog: true, unavailable: true } }],
  barbers: [], services: [], clubPlans: [], hours: [],
  products: [
    { id: 'p1', shopId: 's1', name: 'Sobrado', priceCents: 0, available: true, photos: [] },
    { id: 'p2', shopId: 's1', name: 'Industrial', priceCents: 0, available: false, photos: [] },
  ],
}, 's1');
assert.equal(pub.products[0].priceLabel, 'Consultar valor'); ok();
assert.equal(pub.products[1].available, false); ok();

const cliente = read('cliente.html');
assert.ok(cliente.includes("avuadoSlug === 'meu-bem-imoveis'")); ok();
assert.ok(cliente.includes('css/meu-bem-imoveis.css')); ok();
assert.ok(cliente.includes("import('./js/meu-bem-imoveis.js?v=20261220f')")); ok();
assert.ok(cliente.includes("const isMeuBemImoveis = pub.slug === 'meu-bem-imoveis'")); ok();
assert.ok(cliente.includes('Seu novo lar começa aqui')); ok();
assert.ok(cliente.includes('Imóveis da Meu Bem')); ok();
assert.ok(cliente.includes('mb-splide')); ok();
assert.ok(cliente.includes('mb-quick" data-cat="Comprar"')); ok();
assert.ok(cliente.includes('mb-quick" data-cat="Alugar"')); ok();
assert.ok(cliente.includes('Avenida Calama, 2666, Liberdade, Porto Velho/RO')); ok();
assert.ok(cliente.includes('footerSupportHtml')); ok();
const mbSection = cliente.split('Meu Bem Imoveis premium (20/12/2026)')[1]
  .split('// Maison Julie Douceur premium')[0];
assert.ok(!mbSection.includes('—')); ok();
assert.ok(!/celular/.test(mbSection)); ok();
assert.ok(mbSection.includes('mb-float-wa')); ok();
// Sem 3D: nada de pilha, casinha, card Atropos ou tilt.
for (const gone of ['mb-stack', 'mb-float-chip', 'mb-house',
  'mb-room', 'mb-atropos', 'data-atropos-offset', 'mb-feature3d',
  'Entre na casinha']) {
  assert.ok(!mbSection.includes(gone), gone); ok();
}
assert.ok(mbSection.includes('mb-highlight-card')); ok();
assert.ok(mbSection.includes('WhatsApp da imobiliária')); ok();
for (const page of ['cliente.html', 'index.html', 'admin.html',
  'master.html', 'profissional.html']) {
  const src = read(page);
  assert.ok(!src.includes('20261220a'), page); ok();
  assert.ok(src.includes('20261220f'), page); ok();
}

const assets = readdirSync(new URL('../assets/brand/', import.meta.url))
  .filter(f => f.startsWith('meu-bem-imoveis-') && f.endsWith('.webp'));
assert.equal(assets.length, 22); ok();
for (const f of ['assets/brand/meu-bem-imoveis-capa.webp',
  'assets/brand/meu-bem-imoveis-logo.webp', 'assets/brand/meu-bem-imoveis-fundo.webp',
  'assets/brand/meu-bem-imoveis-destaque.webp', 'assets/brand/meu-bem-imoveis-predio.webp',
  'assets/brand/meu-bem-imoveis-banner-sobrado.webp',
  'assets/brand/meu-bem-imoveis-prod-sobrado.webp',
  'assets/brand/meu-bem-imoveis-prod-pedrinhas.webp',
  'css/meu-bem-imoveis.css', 'js/meu-bem-imoveis.js',
  'js/vendor/splide.min.js',
  'js/vendor/aos.js', 'js/vendor/photoswipe.esm.min.js',
  'js/vendor/photoswipe-lightbox.esm.min.js',
  'css/vendor/splide.min.css',
  'css/vendor/aos.css', 'css/vendor/photoswipe.css',
  'js/vendor/licenses/splide-LICENSE.txt',
  'js/vendor/licenses/aos-LICENSE.txt',
  'js/vendor/licenses/photoswipe-LICENSE.txt',
  'js/vendor/licenses/lucide-LICENSE.txt']) {
  assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f); ok();
}
const mbJs = read('js/meu-bem-imoveis.js');
for (const lib of ['splide.min.js', 'aos.js',
  'photoswipe-lightbox.esm.min.js', 'prefers-reduced-motion',
  'mb-splide', 'mb-gallery']) {
  assert.ok(mbJs.includes(lib), lib); ok();
}
for (const gone of ['atropos', 'initTiltCards', 'initHouseTilt',
  'rotateTouch', 'perspective(']) {
  assert.ok(!mbJs.toLowerCase().includes(gone), gone); ok();
}
assert.ok(!/from 'gsap'|from "gsap"|three\.min|three\.module/i.test(mbJs)); ok();
const mbCss = read('css/meu-bem-imoveis.css');
assert.ok(mbCss.includes('.mb-float-wa')); ok();
assert.ok(mbCss.includes('width: 46px; height: 46px;')); ok();
assert.ok(mbCss.includes('.mb-highlight-card')); ok();
assert.ok(mbCss.includes('.mb-quick')); ok();
for (const gone of ['translateZ', 'perspective:', '.mb-glare',
  '.mb-house', '.mb-room', '.mb-stack', '.mb-atropos',
  'preserve-3d', 'rotateX(', 'rotateY(']) {
  assert.ok(!mbCss.includes(gone), gone); ok();
}
assert.ok(!read('sitemap.xml').includes('meu-bem-imoveis')); ok();

const seo = shopSeo({ slug: 'meu-bem-imoveis', name: 'Meu Bem Imóveis',
  mode: 'catalogo', city: 'Porto Velho/RO', description: 'x',
  cover_url: 'https://koraagenda.com.br/assets/brand/meu-bem-imoveis-capa.webp' },
  'https://koraagenda.com.br');
assert.equal(seo.title, 'Meu Bem Imóveis | Imobiliária em Porto Velho/RO'); ok();
assert.ok(seo.image.endsWith('meu-bem-imoveis-capa.webp')); ok();
const context = fetchImpl => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request('https://koraagenda.com.br/meu-bem-imoveis'),
    env: { ASSETS: { fetch: async () => new Response(
      '<head><title>Agendar horário</title></head><body>vitrine</body>') } },
    next: async () => new Response('next', { status: 404 }),
  };
};
let res = await onRequest(context(async () => new Response(JSON.stringify([{
  name: 'Meu Bem Imóveis', slug: 'meu-bem-imoveis', mode: 'catalogo',
  city: 'Porto Velho/RO', description: 'Seu novo lar.',
  cover_url: 'https://koraagenda.com.br/assets/brand/meu-bem-imoveis-capa.webp',
}]), { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();
assert.ok((await res.text()).includes('Meu Bem Imóveis | Imobiliária')); ok();
res = await onRequest(context(async () => new Response('[]',
  { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();

console.log(`meu-bem-imoveis-real ok (${n})`);
