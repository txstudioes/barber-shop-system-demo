// Espaco Simone Postal real em captura (19/12/2026): migration
// segura, kit premium gateado pelo slug, previa bonita com
// noindex, logo da foto de perfil (logo da loja, regra do Lucas
// de 19/12/2026) e nenhum dado inventado (preco, Pix, duracao,
// profissional). Dois WhatsApp confirmados, um por unidade:
// botoes rotulados e nenhum flutuante.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { onRequest, shopSeo } from '../functions/_middleware.js';
import { publicShop } from '../js/core.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

const sql = read('supabase/migrations/20261219150000_espaco_simone_postal_real.sql');
assert.match(sql, /'Espaço Simone Postal', 'espaco-simone-postal', 'agenda',\s+'America\/Sao_Paulo', ''/); ok();
assert.match(sql, /seokora@koraagenda\.com\.br/); ok();
assert.match(sql, /raise exception 'Master seokora nao encontrado'/); ok();
// Slug ocupado para com erro, nunca sobrescreve.
assert.match(sql, /Slug espaco-simone-postal ja existe/); ok();
assert.ok(!/on conflict \(slug\) do update/.test(sql)); ok();
assert.match(sql, /'teste', 'Mensal', current_date \+ 30, 12490, true/); ok();
// Pagamento desligado nas tres travas, Pix nulo, entrega desligada.
assert.match(sql, /false, false, false,\s+null, null, null, null,\s+false, false/); ok();
assert.match(sql, /'espacopostal', '#A87C2A', 'playfair-display', 'inter'/); ok();
// Logo da vitrine e a foto de perfil, que e a logo da loja.
assert.match(sql, /espaco-simone-postal-logo\.webp/); ok();
assert.match(sql, /Rua São Luís, 560, Santana, Porto Alegre\/RS/); ok();
assert.match(sql, /Av\. da Azenha, 998, Azenha, Porto Alegre\/RS/); ok();
assert.match(sql, /Sua beleza e autoestima são nossa missão/); ok();
assert.match(sql, /"catalog":false,"services":true,"booking":false,"professionals":false/); ok();
assert.match(sql, /"unavailable":true/); ok();
// Servicos reais da bio, Consultar valor, sem preco no banco.
for (const servico of ['Cabelo e mechas', 'Penteado',
  'Unhas e esmaltação', 'Alongamento de unhas', 'Maquiagem',
  'Cílios', 'Depilação', 'Podologia']) {
  assert.ok(sql.includes(`('${servico}'`), servico); ok();
}
assert.match(sql, /insert into public\.services/); ok();
assert.match(sql, /60, 'Consultar valor', null, false/); ok();
assert.ok(!/R\$/.test(sql)); ok();
// Telefone nao entra no banco: campo unico nao representa as
// duas unidades, botoes rotulados vivem na secao gateada.
assert.ok(!/99964|99697/.test(sql)); ok();
assert.ok(!/insert into public\.(clients|appointments|orders|promo_codes|subscriptions|shop_professionals|barbers|club_plans|products)/.test(sql)); ok();
assert.match(sql, /generate_series\(0, 6\) d/); ok();
// Midia so do prefixo permitido, sempre espaco-simone-postal.
for (const m of sql.matchAll(/https:\/\/[^\s'"]+/g)) {
  assert.ok(m[0].startsWith('https://koraagenda.com.br/assets/brand/espaco-simone-postal-'), m[0]); ok();
}
assert.equal((sql.match(/espaco-simone-postal-serv-/g) || []).length, 8); ok();
assert.equal((sql.match(/espaco-simone-postal-banner-/g) || []).length, 5); ok();

// Nucleo: servico ativo em Consultar valor, indisponivel embaixo
// e escondido quando o dono desliga unavailable.
const pub = publicShop({
  shops: [{ id: 's1', slug: 'espaco-simone-postal', name: 'Espaço Simone Postal',
    mode: 'agenda', visibility: { services: true, unavailable: true } }],
  barbers: [], clubPlans: [], hours: [], products: [],
  services: [
    { id: 'a', shopId: 's1', name: 'Penteado', durationMin: 60, priceCents: null, active: true, photos: [] },
    { id: 'b', shopId: 's1', name: 'Encerrado', durationMin: 60, priceCents: null, active: false, photos: [] },
  ],
}, 's1');
assert.equal(pub.services[0].priceLabel, 'Consultar valor'); ok();
assert.equal(pub.services[0].active, true); ok();
assert.equal(pub.services[1].active, false); ok();

const cliente = read('cliente.html');
assert.ok(cliente.includes("avuadoSlug === 'espaco-simone-postal'")); ok();
assert.ok(cliente.includes('css/espaco-simone-postal.css')); ok();
assert.ok(cliente.includes("import('./js/espaco-simone-postal.js?v=20261220f')")); ok();
assert.ok(cliente.includes("const isEspacoSimonePostal = pub.slug === 'espaco-simone-postal'")); ok();
assert.ok(cliente.includes('Santana e Azenha · Porto Alegre/RS')); ok();
assert.ok(cliente.includes('Como agendar')); ok();
assert.ok(cliente.includes('suporte@koraagenda.com.br')
  || cliente.includes('footerSupportHtml')); ok();
// Sem travessao nas secoes novas; WhatsApp so rotulado por
// unidade, sem flutuante (numero unico nao existe aqui).
const espSection = cliente.split('Espaco Simone Postal premium (19/12/2026)')[1]
  .split('const avuadoTopHtml')[0];
assert.ok(!espSection.includes('—')); ok();
assert.ok(espSection.includes('wa.me/5551999643254')); ok();
assert.ok(espSection.includes('wa.me/5551996979341')); ok();
assert.ok(espSection.includes('WhatsApp da Santana')); ok();
assert.ok(espSection.includes('WhatsApp da Azenha')); ok();
assert.ok(!/whats-float|esp-float/.test(espSection)); ok();
assert.ok(!/celular/.test(espSection)); ok();
// Versao unica nova em todas as paginas.
for (const page of ['cliente.html', 'index.html', 'admin.html',
  'master.html', 'profissional.html']) {
  const src = read(page);
  assert.ok(!src.includes('20261219c'), page); ok();
  assert.ok(src.includes('20261220f'), page); ok();
}

// Assets e vendor existem.
const assets = readdirSync(new URL('../assets/brand/', import.meta.url))
  .filter(f => f.startsWith('espaco-simone-postal-') && f.endsWith('.webp'));
assert.equal(assets.length, 21); ok();
for (const f of ['assets/brand/espaco-simone-postal-capa.webp',
  'assets/brand/espaco-simone-postal-logo.webp',
  'assets/brand/espaco-simone-postal-fundo.webp',
  'assets/brand/espaco-simone-postal-salao.webp',
  'assets/brand/espaco-simone-postal-fachada.webp',
  'assets/brand/espaco-simone-postal-noiva.webp',
  'assets/brand/espaco-simone-postal-banner-penteado.webp',
  'assets/brand/espaco-simone-postal-serv-cabelo.webp',
  'assets/brand/espaco-simone-postal-serv-podologia.webp',
  'css/espaco-simone-postal.css', 'js/espaco-simone-postal.js',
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
const espJs = read('js/espaco-simone-postal.js');
for (const lib of ['splide.min.js', 'atropos.min.js', 'aos.js',
  'photoswipe-lightbox.esm.min.js', 'prefers-reduced-motion']) {
  assert.ok(espJs.includes(lib), lib); ok();
}
assert.ok(!/gsap|three/i.test(espJs)); ok();
const espCss = read('css/espaco-simone-postal.css');
assert.ok(espCss.includes('.esp-announce')); ok();
assert.ok(espCss.includes('html.espaco-simone-postal-premium .service-card')); ok();
// Fora do sitemap.
assert.ok(!read('sitemap.xml').includes('espaco-simone-postal')); ok();

// Middleware: previa bonita + noindex, 404 se nao existir no banco.
const seo = shopSeo({ slug: 'espaco-simone-postal', name: 'Espaço Simone Postal',
  mode: 'agenda', city: 'Porto Alegre/RS', description: 'x',
  cover_url: 'https://koraagenda.com.br/assets/brand/espaco-simone-postal-capa.webp' },
  'https://koraagenda.com.br');
assert.equal(seo.title, 'Espaço Simone Postal | Salão de beleza em Porto Alegre/RS'); ok();
assert.ok(seo.image.endsWith('espaco-simone-postal-capa.webp')); ok();
const context = fetchImpl => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request('https://koraagenda.com.br/espaco-simone-postal'),
    env: { ASSETS: { fetch: async () => new Response(
      '<head><title>Agendar horário</title></head><body>vitrine</body>') } },
    next: async () => new Response('next', { status: 404 }),
  };
};
let res = await onRequest(context(async () => new Response(JSON.stringify([{
  name: 'Espaço Simone Postal', slug: 'espaco-simone-postal', mode: 'agenda',
  city: 'Porto Alegre/RS', description: 'Salão de beleza.',
  cover_url: 'https://koraagenda.com.br/assets/brand/espaco-simone-postal-capa.webp',
}]), { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();
assert.ok((await res.text()).includes('Espaço Simone Postal | Salão de beleza')); ok();
res = await onRequest(context(async () => new Response('[]',
  { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();

console.log(`espaco-simone-postal-real ok (${n})`);
