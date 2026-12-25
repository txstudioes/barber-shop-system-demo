// Farmvet Pet Store real em captura (19/12/2026): migration
// segura, kit premium gateado pelo slug, previa bonita com
// noindex e nenhum dado inventado (preco, WhatsApp divergente,
// endereco completo, horario, profissional, Pix).
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { onRequest, shopSeo } from '../functions/_middleware.js';
import { publicShop } from '../js/core.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const sql = read('supabase/migrations/20261219140000_farmvet_real.sql');
assert.match(sql, /'Farmvet Pet Store', 'farmvet', 'agenda',\s+'America\/Sao_Paulo', ''/); ok();
assert.match(sql, /seokora@koraagenda\.com\.br/); ok();
assert.match(sql, /raise exception 'Master seokora nao encontrado'/); ok();
// Slug ocupado para com erro, nunca sobrescreve.
assert.match(sql, /Slug farmvet ja existe/); ok();
assert.ok(!/on conflict \(slug\) do update/.test(sql)); ok();
assert.match(sql, /'teste', 'Mensal', current_date \+ 30, 12490, true/); ok();
// Pagamento desligado nas tres travas, Pix nulo, entrega desligada.
assert.match(sql, /false, false, false,\s+null, null, null, null,\s+false, false/); ok();
assert.match(sql, /'farmvetpetstore', '#C6A15B', 'quicksand', 'nunito'/); ok();
assert.match(sql, /Asa Norte, Brasília\/DF/); ok();
assert.match(sql, /Terraço Shopping, Brasília\/DF/); ok();
assert.match(sql, /Seu pet merece mais que um banho/); ok();
assert.match(sql, /"catalog":false,"services":true,"booking":false,"professionals":false/); ok();
assert.match(sql, /"unavailable":true/); ok();
// Servicos reais, Consultar valor, sem preco nem telefone.
for (const servico of ['SPA Pet', 'Banho', 'Estética e tosa',
  'Boutique Pet', 'Hotel Pet', 'Combo Merry Christmas']) {
  assert.ok(sql.includes(`('${servico}'`), servico); ok();
}
assert.match(sql, /insert into public\.services/); ok();
assert.match(sql, /60, 'Consultar valor', null, false/); ok();
assert.ok(!/R\$/.test(sql)); ok();
assert.ok(!/3254|99172|3554/.test(sql)); ok();
assert.ok(!/insert into public\.(clients|appointments|orders|promo_codes|subscriptions|shop_professionals|barbers|club_plans|products)/.test(sql)); ok();
assert.match(sql, /generate_series\(0, 6\) d/); ok();
// Midia so do prefixo permitido, sempre farmvet.
for (const m of sql.matchAll(/https:\/\/[^\s'"]+/g)) {
  assert.ok(m[0].startsWith('https://koraagenda.com.br/assets/brand/farmvet-'), m[0]); ok();
}
assert.equal((sql.match(/farmvet-serv-/g) || []).length, 6); ok();
assert.equal((sql.match(/farmvet-banner-/g) || []).length, 5); ok();

// Nucleo: servico ativo em Consultar valor, indisponivel embaixo
// e escondido quando o dono desliga unavailable.
const pub = publicShop({
  shops: [{ id: 's1', slug: 'farmvet', name: 'Farmvet Pet Store',
    mode: 'agenda', visibility: { services: true, unavailable: true } }],
  barbers: [], clubPlans: [], hours: [], products: [],
  services: [
    { id: 'a', shopId: 's1', name: 'SPA Pet', durationMin: 60, priceCents: null, active: true, photos: [] },
    { id: 'b', shopId: 's1', name: 'Encerrado', durationMin: 60, priceCents: null, active: false, photos: [] },
  ],
}, 's1');
assert.equal(pub.services[0].priceLabel, 'Consultar valor'); ok();
assert.equal(pub.services[0].active, true); ok();
assert.equal(pub.services[1].active, false); ok();

const cliente = read('cliente.html');
assert.ok(cliente.includes("avuadoSlug === 'farmvet'")); ok();
assert.ok(cliente.includes('css/farmvet.css')); ok();
assert.ok(cliente.includes("import('./js/farmvet.js?v=20261220f')")); ok();
assert.ok(cliente.includes("const isFarmvet = pub.slug === 'farmvet'")); ok();
assert.ok(cliente.includes('Seu pet merece mais que um banho')); ok();
assert.ok(cliente.includes('O banho não é só banho. É uma experiência!')); ok();
assert.ok(cliente.includes('Como agendar')); ok();
assert.ok(cliente.includes('Asa Norte e Terraço Shopping')); ok();
assert.ok(cliente.includes('suporte@koraagenda.com.br')
  || cliente.includes('footerSupportHtml')); ok();
// Sem travessao, sem telefone e sem WhatsApp quebrado nas secoes novas.
const fvSection = cliente.split('Farmvet Pet Store premium (19/12/2026)')[1]
  .split('Espaco Simone Postal premium')[0];
assert.ok(!fvSection.includes('—')); ok();
assert.ok(!/wa\.me|3254|99172|3554/.test(fvSection)); ok();
// Versao unica nova em todas as paginas.
for (const page of ['cliente.html', 'index.html', 'admin.html',
  'master.html', 'profissional.html']) {
  const src = read(page);
  assert.ok(!src.includes('20261219c'), page); ok();
  assert.ok(src.includes('20261220f'), page); ok();
}

// Assets e vendor existem.
const assets = readdirSync(new URL('../assets/brand/', import.meta.url))
  .filter(f => f.startsWith('farmvet-') && f.endsWith('.webp'));
assert.equal(assets.length, 18); ok();
for (const f of ['assets/brand/farmvet-capa.webp',
  'assets/brand/farmvet-logo.webp', 'assets/brand/farmvet-fundo.webp',
  'assets/brand/farmvet-loja.webp', 'assets/brand/farmvet-cuidado.webp',
  'assets/brand/farmvet-unidades.webp', 'assets/brand/farmvet-gato.webp',
  'assets/brand/farmvet-banner-spa.webp',
  'assets/brand/farmvet-serv-spa.webp',
  'assets/brand/farmvet-serv-combo.webp',
  'css/farmvet.css', 'js/farmvet.js',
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
const fvJs = read('js/farmvet.js');
for (const lib of ['splide.min.js', 'atropos.min.js', 'aos.js',
  'photoswipe-lightbox.esm.min.js', 'prefers-reduced-motion']) {
  assert.ok(fvJs.includes(lib), lib); ok();
}
assert.ok(!/gsap|three/i.test(fvJs)); ok();
const fvCss = read('css/farmvet.css');
assert.ok(fvCss.includes('.fv-announce')); ok();
assert.ok(fvCss.includes('html.farmvet-premium .service-card')); ok();
// Fora do sitemap.
assert.ok(!read('sitemap.xml').includes('farmvet')); ok();

// Middleware: previa bonita + noindex, 404 se nao existir no banco.
const seo = shopSeo({ slug: 'farmvet', name: 'Farmvet Pet Store',
  mode: 'agenda', city: 'Brasília/DF', description: 'x',
  cover_url: 'https://koraagenda.com.br/assets/brand/farmvet-capa.webp' },
  'https://koraagenda.com.br');
assert.equal(seo.title, 'Farmvet Pet Store | SPA PET em Brasília/DF'); ok();
assert.ok(seo.image.endsWith('farmvet-capa.webp')); ok();
const context = fetchImpl => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request('https://koraagenda.com.br/farmvet'),
    env: { ASSETS: { fetch: async () => new Response(
      '<head><title>Agendar horário</title></head><body>vitrine</body>') } },
    next: async () => new Response('next', { status: 404 }),
  };
};
let res = await onRequest(context(async () => new Response(JSON.stringify([{
  name: 'Farmvet Pet Store', slug: 'farmvet', mode: 'agenda',
  city: 'Brasília/DF', description: 'SPA PET.',
  cover_url: 'https://koraagenda.com.br/assets/brand/farmvet-capa.webp',
}]), { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();
assert.ok((await res.text()).includes('Farmvet Pet Store | SPA PET')); ok();
res = await onRequest(context(async () => new Response('[]',
  { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();

console.log(`farmvet-real ok (${n})`);
