// Casa Olimpia Decoracao real em captura (19/12/2026):
// migration segura, kit premium gateado pelo slug, previa
// bonita com noindex e nenhum dado inventado (preco vigente,
// Pix, taxa de envio, cargo). WhatsApp publico unico da bio
// e horarios da bio entram, porque sao da propria loja.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { onRequest, shopSeo } from '../functions/_middleware.js';
import { publicShop, priceLabelFromCents } from '../js/core.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const sql = read('supabase/migrations/20261219130000_casa_olimpia_real.sql');
assert.match(sql, /'Casa Olímpia Decoração', 'casa-olimpia', 'catalogo',\s+'America\/Sao_Paulo', '5547997104484'/); ok();
assert.match(sql, /seokora@koraagenda\.com\.br/); ok();
assert.match(sql, /raise exception 'Master seokora nao encontrado'/); ok();
// Slug ocupado para com erro, nunca sobrescreve.
assert.match(sql, /Slug casa-olimpia ja existe/); ok();
assert.ok(!/on conflict \(slug\) do update/.test(sql)); ok();
assert.match(sql, /'teste', 'Mensal', current_date \+ 30, 12490, true/); ok();
// Pagamento desligado nas tres travas, Pix nulo, entrega desligada.
assert.match(sql, /false, false, false,\s+null, null, null, null,\s+false, false/); ok();
assert.match(sql, /'casaolimpiadecoracao', '#414630', 'cormorant-garamond', 'dm-sans'/); ok();
assert.match(sql, /Rua Praia Grande, 61, Comasa, Joinville\/SC/); ok();
// Horarios da bio no texto (schema sem intervalo de almoco).
assert.match(sql, /Seg a Sex, 9h ao 12h e 13h30 às 18h30\. Sábado, 9h ao 12h/); ok();
assert.match(sql, /"catalog":true,"services":false,"booking":false/); ok();
assert.match(sql, /"unavailable":true/); ok();
assert.match(sql, /Sua casa, nosso aconchego/); ok();
assert.match(sql, /Enviamos para você/); ok();
// Composicoes reais, Consultar valor (price_cents 0), sem
// preco na descricao e sem chamar a Neiva Sandra de dona.
for (const peca of ['Oliveiras em cachepôs de madeira',
  'Cachorrinhos de Natal com laço', 'Vasos âmbar com flores secas',
  'Guaxinim com bandeja e vasos de terracota',
  'Ursos lendo com vaso de vidro', 'Cervo branco e dourado',
  'Patinhos na mesa posta', 'Casal de cervos de parede']) {
  assert.ok(sql.includes(peca), peca); ok();
}
assert.match(sql, /insert into public\.products/); ok();
assert.ok(!/R\$/.test(sql)); ok();
assert.ok(!/dona|propriet/i.test(sql)); ok();
assert.ok(!/insert into public\.(clients|appointments|orders|promo_codes|subscriptions|shop_professionals|barbers|club_plans|services)/.test(sql)); ok();
assert.match(sql, /generate_series\(0, 6\) d/); ok();
// Midia so do prefixo permitido, sempre casa-olimpia.
for (const m of sql.matchAll(/https:\/\/[^\s'"]+/g)) {
  assert.ok(m[0].startsWith('https://koraagenda.com.br/assets/brand/casa-olimpia-'), m[0]); ok();
}
// 19 composicoes, 1 indisponivel (cervos vendidos, embaixo).
assert.equal((sql.match(/casa-olimpia-prod-/g) || []).length, 19); ok();
assert.match(sql, /já foi vendido[\s\S]*false, false\)/); ok();

// Consultar valor no nucleo: preco zero nunca vira R$ 0,00.
assert.equal(priceLabelFromCents(0), 'Consultar valor'); ok();
const pub = publicShop({
  shops: [{ id: 's1', slug: 'casa-olimpia', name: 'Casa Olímpia Decoração',
    mode: 'catalogo', visibility: { catalog: true, unavailable: true } }],
  barbers: [], services: [], clubPlans: [], hours: [],
  products: [
    { id: 'p1', shopId: 's1', name: 'Oliveiras', priceCents: 0, available: true, photos: [] },
    { id: 'p2', shopId: 's1', name: 'Cervos', priceCents: 0, available: false, photos: [] },
  ],
}, 's1');
assert.equal(pub.products[0].priceLabel, 'Consultar valor'); ok();
assert.equal(pub.products[0].available, true); ok();
assert.equal(pub.products[1].available, false); ok(); // vendido embaixo

const cliente = read('cliente.html');
assert.ok(cliente.includes("avuadoSlug === 'casa-olimpia'")); ok();
assert.ok(cliente.includes('css/casa-olimpia.css')); ok();
assert.ok(cliente.includes("import('./js/casa-olimpia.js?v=20261220f')")); ok();
assert.ok(cliente.includes("const isCasaOlimpia = pub.slug === 'casa-olimpia'")); ok();
assert.ok(cliente.includes('Sua casa, nosso aconchego')); ok();
assert.ok(cliente.includes('Cantinhos cheios de encanto')); ok();
assert.ok(cliente.includes('Como comprar')); ok();
assert.ok(cliente.includes('Rua Praia Grande, 61, Comasa, Joinville/SC')); ok();
assert.ok(cliente.includes('suporte@koraagenda.com.br')
  || cliente.includes('footerSupportHtml')); ok();
// Sem travessao nas secoes novas da loja.
const coSection = cliente.split('Casa Olimpia Decoracao premium (19/12/2026)')[1]
  .split('const avuadoTopHtml')[0];
assert.ok(!coSection.includes('—')); ok();
assert.ok(!coSection.includes('Neiva')); ok();
// Versao unica nova em todas as paginas.
for (const page of ['cliente.html', 'index.html', 'admin.html',
  'master.html', 'profissional.html']) {
  const src = read(page);
  assert.ok(!src.includes('20261219a'), page); ok();
  assert.ok(src.includes('20261220f'), page); ok();
}

// Assets e vendor existem e sao leves.
const assets = readdirSync(new URL('../assets/brand/', import.meta.url))
  .filter(f => f.startsWith('casa-olimpia-') && f.endsWith('.webp'));
assert.equal(assets.length, 29); ok();
for (const f of ['assets/brand/casa-olimpia-capa.webp',
  'assets/brand/casa-olimpia-logo.webp', 'assets/brand/casa-olimpia-fundo.webp',
  'assets/brand/casa-olimpia-loja.webp', 'assets/brand/casa-olimpia-envio.webp',
  'assets/brand/casa-olimpia-banner-oliveiras.webp',
  'assets/brand/casa-olimpia-banner-natal.webp',
  'assets/brand/casa-olimpia-prod-oliveiras.webp',
  'assets/brand/casa-olimpia-prod-cervos-parede.webp',
  'css/casa-olimpia.css', 'js/casa-olimpia.js',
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
const coJs = read('js/casa-olimpia.js');
for (const lib of ['splide.min.js', 'atropos.min.js', 'aos.js',
  'photoswipe-lightbox.esm.min.js', 'prefers-reduced-motion']) {
  assert.ok(coJs.includes(lib), lib); ok();
}
assert.ok(!/gsap|three/i.test(coJs)); ok();
const coCss = read('css/casa-olimpia.css');
assert.ok(coCss.includes('.co-whats-float')); ok();
assert.ok(coCss.includes('width: 46px; height: 46px;')); ok();
// Fora do sitemap.
assert.ok(!read('sitemap.xml').includes('casa-olimpia')); ok();

// Middleware: previa bonita + noindex, 404 se nao existir no banco.
const seo = shopSeo({ slug: 'casa-olimpia', name: 'Casa Olímpia Decoração',
  mode: 'catalogo', city: 'Joinville/SC', description: 'x',
  cover_url: 'https://koraagenda.com.br/assets/brand/casa-olimpia-capa.webp' },
  'https://koraagenda.com.br');
assert.equal(seo.title,
  'Casa Olímpia Decoração | Sua casa, nosso aconchego em Joinville/SC'); ok();
assert.ok(seo.image.endsWith('casa-olimpia-capa.webp')); ok();
const context = fetchImpl => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request('https://koraagenda.com.br/casa-olimpia'),
    env: { ASSETS: { fetch: async () => new Response(
      '<head><title>Agendar horário</title></head><body>vitrine</body>') } },
    next: async () => new Response('next', { status: 404 }),
  };
};
let res = await onRequest(context(async () => new Response(JSON.stringify([{
  name: 'Casa Olímpia Decoração', slug: 'casa-olimpia', mode: 'catalogo',
  city: 'Joinville/SC', description: 'Decoração curada.',
  cover_url: 'https://koraagenda.com.br/assets/brand/casa-olimpia-capa.webp',
}]), { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();
assert.ok((await res.text()).includes('Casa Olímpia Decoração | Sua casa')); ok();
res = await onRequest(context(async () => new Response('[]',
  { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();

console.log(`casa-olimpia-real ok (${n})`);
