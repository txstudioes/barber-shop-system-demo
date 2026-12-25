// Maison Julie Douceur real em captura (19/12/2026):
// migration segura, kit premium gateado pelo slug, previa
// bonita com noindex e nenhum dado inventado (preco vigente,
// Pix, entrega). WhatsApp publico unico da bio e horario da
// bio entram, porque sao da propria loja. Preco so datado na
// descricao, quando ela publicou.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { onRequest, shopSeo } from '../functions/_middleware.js';
import { publicShop, priceLabelFromCents } from '../js/core.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const sql = read('supabase/migrations/20261219160000_maison_julie_douceur_real.sql');
assert.match(sql, /'Maison Julie Douceur', 'maison-julie-douceur', 'catalogo',\s+'America\/Sao_Paulo', '5584999088786'/); ok();
assert.match(sql, /seokora@koraagenda\.com\.br/); ok();
assert.match(sql, /raise exception 'Master seokora nao encontrado'/); ok();
// Slug ocupado para com erro, nunca sobrescreve.
assert.match(sql, /Slug maison-julie-douceur ja existe/); ok();
assert.ok(!/on conflict \(slug\) do update/.test(sql)); ok();
assert.match(sql, /'teste', 'Mensal', current_date \+ 30, 12490, true/); ok();
// Pagamento desligado nas tres travas, Pix nulo, entrega desligada.
assert.match(sql, /false, false, false,\s+null, null, null, null,\s+false, false/); ok();
assert.match(sql, /'maisonjuliedouceur', '#A84E68', 'fraunces', 'nunito'/); ok();
assert.match(sql, /Shopping Del Mar, lojas 17 e 18, Rua das Perdizes, 50, Pitimbu, Natal\/RN/); ok();
// Horario da bio no texto, domingo fora de dezembro sem cravar.
assert.match(sql, /Domingo a domingo, 12h às 20h30 na bio\. Em dezembro, abertos todos os domingos/); ok();
assert.match(sql, /"catalog":true,"services":false,"booking":false/); ok();
assert.match(sql, /"unavailable":true/); ok();
assert.match(sql, /Uma Maison para chamar de sua/); ok();
assert.match(sql, /delícias da Vó Marileide/); ok();
// Itens reais, Consultar valor (price_cents 0), preco so
// datado nos dois combos que ela publicou.
for (const item of ['Combo da Semana', 'Croissant Maison',
  'Taça Brownie', 'Risoto de filé', 'Bolo de morango',
  'Pavlova', 'Empada de camarão', 'Combo da Pantera Cor de Rosa']) {
  assert.ok(sql.includes(item), item); ok();
}
assert.match(sql, /insert into public\.products/); ok();
assert.equal((sql.match(/R\$ 38,90/g) || []).length, 3); ok(); // cabecalho + 2 descricoes datadas
assert.ok(!/R\$ (?!38,90)/.test(sql)); ok();
assert.match(sql, /04\/12\/2026[\s\S]{0,220}R\$ 38,90 na publicação/); ok();
assert.ok(!/insert into public\.(clients|appointments|orders|promo_codes|subscriptions|shop_professionals|barbers|club_plans|services)/.test(sql)); ok();
assert.match(sql, /generate_series\(0, 6\) d/); ok();
// Midia so do prefixo permitido, sempre maison-julie-douceur.
for (const m of sql.matchAll(/https:\/\/[^\s'"]+/g)) {
  assert.ok(m[0].startsWith('https://koraagenda.com.br/assets/brand/maison-julie-douceur-'), m[0]); ok();
}
// 24 itens, 1 indisponivel (combo do festival encerrado).
assert.equal((sql.match(/maison-julie-douceur-prod-/g) || []).length, 24); ok();
assert.match(sql, /Festival já encerrado[\s\S]*false, false\)/); ok();

// Consultar valor no nucleo: preco zero nunca vira R$ 0,00.
assert.equal(priceLabelFromCents(0), 'Consultar valor'); ok();
const pub = publicShop({
  shops: [{ id: 's1', slug: 'maison-julie-douceur', name: 'Maison Julie Douceur',
    mode: 'catalogo', visibility: { catalog: true, unavailable: true } }],
  barbers: [], services: [], clubPlans: [], hours: [],
  products: [
    { id: 'p1', shopId: 's1', name: 'Combo da Semana', priceCents: 0, available: true, photos: [] },
    { id: 'p2', shopId: 's1', name: 'Combo da Pantera', priceCents: 0, available: false, photos: [] },
  ],
}, 's1');
assert.equal(pub.products[0].priceLabel, 'Consultar valor'); ok();
assert.equal(pub.products[0].available, true); ok();
assert.equal(pub.products[1].available, false); ok(); // festival embaixo

const cliente = read('cliente.html');
assert.ok(cliente.includes("avuadoSlug === 'maison-julie-douceur'")); ok();
assert.ok(cliente.includes('css/maison-julie-douceur.css')); ok();
assert.ok(cliente.includes("import('./js/maison-julie-douceur.js?v=20261220f')")); ok();
assert.ok(cliente.includes("const isMaisonJulie = pub.slug === 'maison-julie-douceur'")); ok();
assert.ok(cliente.includes('Uma Maison para chamar de sua')); ok();
assert.ok(cliente.includes('Cardápio da Maison')); ok();
assert.ok(cliente.includes('Como pedir')); ok();
assert.ok(cliente.includes('Shopping Del Mar, lojas 17 e 18')); ok();
assert.ok(cliente.includes('suporte@koraagenda.com.br')
  || cliente.includes('footerSupportHtml')); ok();
// Sem travessao nem texto de celular nas secoes novas.
const mjSection = cliente.split('Maison Julie Douceur premium (19/12/2026)')[1]
  .split('const avuadoTopHtml')[0];
assert.ok(!mjSection.includes('—')); ok();
assert.ok(!/celular/.test(mjSection)); ok();
assert.ok(mjSection.includes('mj-float-wa')); ok();
// Versao unica nova em todas as paginas.
for (const page of ['cliente.html', 'index.html', 'admin.html',
  'master.html', 'profissional.html']) {
  const src = read(page);
  assert.ok(!src.includes('20261219d'), page); ok();
  assert.ok(src.includes('20261220f'), page); ok();
}

// Assets e vendor existem e sao leves.
const assets = readdirSync(new URL('../assets/brand/', import.meta.url))
  .filter(f => f.startsWith('maison-julie-douceur-') && f.endsWith('.webp'));
assert.equal(assets.length, 36); ok();
for (const f of ['assets/brand/maison-julie-douceur-capa.webp',
  'assets/brand/maison-julie-douceur-logo.webp', 'assets/brand/maison-julie-douceur-fundo.webp',
  'assets/brand/maison-julie-douceur-loja.webp', 'assets/brand/maison-julie-douceur-mesa.webp',
  'assets/brand/maison-julie-douceur-banner-loja.webp',
  'assets/brand/maison-julie-douceur-banner-bolo.webp',
  'assets/brand/maison-julie-douceur-prod-combo-semana.webp',
  'assets/brand/maison-julie-douceur-prod-combo-pantera.webp',
  'css/maison-julie-douceur.css', 'js/maison-julie-douceur.js',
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
const mjJs = read('js/maison-julie-douceur.js');
for (const lib of ['splide.min.js', 'atropos.min.js', 'aos.js',
  'photoswipe-lightbox.esm.min.js', 'prefers-reduced-motion']) {
  assert.ok(mjJs.includes(lib), lib); ok();
}
assert.ok(!/gsap|three/i.test(mjJs)); ok();
const mjCss = read('css/maison-julie-douceur.css');
assert.ok(mjCss.includes('.mj-float-wa')); ok();
assert.ok(mjCss.includes('width: 46px; height: 46px;')); ok();
// Fora do sitemap.
assert.ok(!read('sitemap.xml').includes('maison-julie-douceur')); ok();

// Middleware: previa bonita + noindex, 404 se nao existir no banco.
const seo = shopSeo({ slug: 'maison-julie-douceur', name: 'Maison Julie Douceur',
  mode: 'catalogo', city: 'Natal/RN', description: 'x',
  cover_url: 'https://koraagenda.com.br/assets/brand/maison-julie-douceur-capa.webp' },
  'https://koraagenda.com.br');
assert.equal(seo.title,
  'Maison Julie Douceur | Confeitaria e casa de chá em Natal/RN'); ok();
assert.ok(seo.image.endsWith('maison-julie-douceur-capa.webp')); ok();
const context = fetchImpl => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request('https://koraagenda.com.br/maison-julie-douceur'),
    env: { ASSETS: { fetch: async () => new Response(
      '<head><title>Agendar horário</title></head><body>vitrine</body>') } },
    next: async () => new Response('next', { status: 404 }),
  };
};
let res = await onRequest(context(async () => new Response(JSON.stringify([{
  name: 'Maison Julie Douceur', slug: 'maison-julie-douceur', mode: 'catalogo',
  city: 'Natal/RN', description: 'Casa de chá.',
  cover_url: 'https://koraagenda.com.br/assets/brand/maison-julie-douceur-capa.webp',
}]), { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();
assert.ok((await res.text()).includes('Maison Julie Douceur | Confeitaria')); ok();
res = await onRequest(context(async () => new Response('[]',
  { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();

console.log(`maison-julie-douceur-real ok (${n})`);
