// Links limpos no Cloudflare Pages (preparado 16/12/2026): config
// _redirects/_headers/_routes.json + funcao da vitrine /<slug>.
// Nada aqui troca DNS nem hospedagem; GitHub Pages ignora os arquivos.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequest, shopSeo, injectSeo } from '../functions/_middleware.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

// _redirects: rotas fixas 200, antigos 301, sem regra generica de slug
const redirects = read('_redirects');
for (const rule of [
  '/painel /master.html 200', '/empresa /admin.html 200',
  '/entrar /index.html 200',
  '/index.html / 301', '/master.html /painel 301',
  '/admin.html /empresa 301',
  'https://www.koraagenda.com.br/* https://koraagenda.com.br/:splat 301',
]) { assert.ok(redirects.includes(rule), rule); ok(); }
assert.ok(!/^\/:slug/m.test(redirects), 'sem regra generica roubando arquivo'); ok();
assert.ok(!redirects.includes('/cliente.html /'), 'cliente.html antigo intacto'); ok();
// /vendas (25/12/2026): regra 302 de um sentido so para a pagina
// principal. Sem regra de volta (/tx-studio/ -> /vendas), que era o
// ERR_TOO_MANY_REDIRECTS de 16/12.
assert.ok(redirects.includes('/vendas /kora/ 302'), 'vendas redireciona'); ok();
assert.ok(!/^\/tx-studio\/?\s+\/vendas/m.test(redirects), 'sem volta para vendas'); ok();
// Privacidade: mesma regra de /vendas, Pages serve o .html no limpo;
// pagina entra no build, fora da funcao, linkada nos rodapes.
assert.ok(!/^\/privacidade(\/|\.html)?\s/m.test(redirects), 'sem regra /privacidade'); ok();
const privacidadeSrc = read('privacidade.html');
for (const trecho of ['Política de privacidade', 'CPF (opcional)', 'mascarado',
  'Entrar com Google', 'Supabase', 'Cloudflare', 'Resend', 'Asaas',
  'suporte@koraagenda.com.br', 'LGPD', 'somente os clientes dela']) {
  assert.ok(privacidadeSrc.includes(trecho), trecho); ok();
}
// CNPJ so o do pagador na cobranca Asaas (17/12/2026); nenhum CNPJ
// da Kora/TX inventado na pagina.
assert.ok(privacidadeSrc.includes('CPF ou CNPJ que você informar'),
  'CNPJ do pagador explicado'); ok();
assert.ok(!/CNPJ[: ]+\d/.test(privacidadeSrc), 'sem numero de CNPJ'); ok();
assert.ok(read('scripts/build-cloudflare.sh').includes('privacidade.html'), 'build inclui privacidade'); ok();
assert.ok(read('vendas.html').includes('url=/kora/'), 'vendas e stub de redirecionamento'); ok();
assert.ok(read('cliente.html').includes('href="privacidade"'), 'rodape vitrine linka privacidade'); ok();
// Vitrine entregue direto em /<slug> le o slug do caminho.
const clienteSrc = read('cliente.html');
assert.ok(clienteSrc.includes(
  'resolveRoute(location.pathname, location.hostname)?.slug'),
  'cliente le slug do pathname'); ok();

// _headers: seguranca em tudo, noindex painel, cache versionado longo
const headers = read('_headers');
for (const line of [
  'Strict-Transport-Security:', 'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY', 'Referrer-Policy:', 'Permissions-Policy:',
  'Content-Security-Policy:', "frame-ancestors 'none'",
  'https://challenges.cloudflare.com',
  'https://cfnozjnnuuastjevghlf.supabase.co',
  '/painel\n  X-Robots-Tag: noindex, nofollow',
  '/empresa\n  X-Robots-Tag: noindex, nofollow',
  '/js/*\n  Cache-Control: public, max-age=31536000, immutable',
]) { assert.ok(headers.includes(line), line); ok(); }

// _routes.json: funcao nao roda em asset nem tela fixa
const routes = JSON.parse(read('_routes.json'));
assert.deepEqual(routes.include, ['/*']); ok();
for (const excluded of ['/', '/painel', '/empresa', '/vendas', '/privacidade', '/privacidade.html',
  '/assets/*', '/js/*', '/css/*', '/robots.txt', '/sitemap.xml']) {
  assert.ok(routes.exclude.includes(excluded), excluded); ok();
}

// SEO da empresa: titulo, descricao, imagem, canonical, escape
const seo = shopSeo({
  name: 'BHRISA "Loja"', slug: 'bhrisa', mode: 'catalogo',
  city: 'Natal/RN', description: 'Moda feminina.',
  cover_url: 'https://exemplo.com/capa.jpg',
}, 'https://koraagenda.com.br');
assert.equal(seo.canonical, 'https://koraagenda.com.br/bhrisa'); ok();
assert.equal(seo.image, 'https://exemplo.com/capa.jpg'); ok();
const html = injectSeo(
  '<head><title>Agendar horário</title>'
  + '<meta name="description" content="x">'
  + '<meta property="og:title" content="x">'
  + '<meta property="og:description" content="x">'
  + '<meta property="og:image" content="x">'
  + '<meta name="twitter:title" content="x">'
  + '<meta name="twitter:description" content="x">'
  + '<meta name="twitter:image" content="x"></head><body></body>', seo);
assert.ok(html.includes('<title>BHRISA &quot;Loja&quot;')); ok();
assert.ok(html.includes('property="og:image" content="https://exemplo.com/capa.jpg"')); ok();
assert.ok(html.includes('rel="canonical" href="https://koraagenda.com.br/bhrisa"')); ok();
assert.ok(!html.includes('<title>Agendar')); ok();

// Funcao: empresa existe 200 com OG, inexistente 404, demo noindex,
// reservado/aninhado passa adiante, banco fora entrega tela generica
const clienteHtml = '<head><title>Agendar horário</title></head><body>vitrine</body>';
const context = (path, fetchImpl) => {
  globalThis.fetch = fetchImpl;
  return {
    request: new Request(`https://koraagenda.com.br${path}`),
    env: {
      ASSETS: {
        fetch: async req => new Response(
          new URL(req.url).pathname === '/404.html'
            ? '<body>nao encontrada</body>' : clienteHtml),
      },
    },
    next: async () => new Response('next', { status: 404 }),
  };
};
const shopFetch = async () => new Response(JSON.stringify([{
  name: 'Marcos Barbearia', slug: 'marcos-barbearia', mode: 'agenda',
  city: 'Serra/ES', description: '', cover_url: '',
}]), { headers: { 'content-type': 'application/json' } });
let res = await onRequest(context('/marcos-barbearia', shopFetch));
assert.equal(res.status, 200); ok();
assert.ok((await res.text()).includes('<title>Marcos Barbearia')); ok();
assert.equal(res.headers.get('x-frame-options'), 'DENY'); ok();

res = await onRequest(context('/nao-existe',
  async () => new Response('[]', { headers: { 'content-type': 'application/json' } })));
assert.equal(res.status, 404); ok();
const notFoundBody = await res.text();
assert.ok(notFoundBody.includes('Página não encontrada')); ok();
// Regressao: corpo 404 nao pode ser o roteador do GitHub Pages,
// senao o script manda /<slug> para cliente.html e perde o 404.
assert.ok(!notFoundBody.includes('kora-clean-route')); ok();
assert.ok(!notFoundBody.includes('cliente.html')); ok();

res = await onRequest(context('/demo-a', async () => { throw new Error('sem rede'); }));
assert.equal(res.status, 200); ok();
assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow'); ok();

res = await onRequest(context('/api', shopFetch));
assert.equal(await res.text(), 'next'); ok();
res = await onRequest(context('/a/b', shopFetch));
assert.equal(await res.text(), 'next'); ok();
res = await onRequest(context('/robots.txt', shopFetch));
assert.equal(await res.text(), 'next'); ok();

res = await onRequest(context('/bhrisa', async () => { throw new Error('banco fora'); }));
assert.equal(res.status, 200); ok();
assert.ok((await res.text()).includes('vitrine')); ok();

// Regressao watchdog 16/12 noite: catch de loja invalida nao pode
// referenciar customer/openAccount (TDZ, declarados depois), senao
// falha transitoria do banco vira "A pagina nao carregou".
const clienteHtmlM = read('cliente.html');
assert.ok(!clienteHtmlM.includes('customerProfileIncomplete(customer)) openAccount')); ok();
assert.ok(clienteHtmlM.includes('}, 15000);')); ok();
assert.ok(clienteHtmlM.includes('v=20261220f')); ok();

console.log(`links-limpos: ${n}/${n}`);
