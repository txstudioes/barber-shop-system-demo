// Vitrine /<slug> no Cloudflare Pages (preparado 16/12/2026).
// Resolve o que o GitHub Pages nao consegue: status 200 de verdade,
// 404 de verdade para slug inexistente e previa (titulo, descricao,
// Open Graph) de cada empresa no HTML, sem o robo precisar rodar JS.
// So roda nas rotas nao excluidas em _routes.json (assets e telas
// fixas nao gastam cota de funcao). Chave usada e a publica anon,
// a mesma do site; quem protege dado e o RLS. Variaveis de ambiente
// SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY, se definidas no painel,
// vencem os valores publicos abaixo.
const RESERVED = new Set([
  'painel', 'empresa', 'profissional', 'entrar', 'master', 'admin', 'cliente',
  'index', 'api', 'kora', 'loja', 'vitrine', 'vendas', 'privacidade', 'modelos', 'tx-studio',
]);
const DEMO_SLUGS = new Set(['demo-a','demo-b','barbearia-ra','modelo-loja','modelo-barbearia','modelo-salao','modelo-lava-jato','modelo-mecanico','modelo-academia','modelo-estetica','modelo-pet','modelo-restaurante','modelo-clinica']);
// Captura discreta (18/12/2026): empresa real em apresentacao a casa.
// Previa de link bonita (OG com foto e slogan), mas noindex para nao
// entrar no Google antes de fechar. Fora do sitemap tambem.
const CAPTURE_SLUGS = new Set(['avuado', 'for-girls', 'casa-olimpia', 'farmvet', 'espaco-simone-postal', 'maison-julie-douceur', 'meu-bem-imoveis']);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SECURITY_HEADERS = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'cross-origin-opener-policy': 'same-origin',
  'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' https://cfnozjnnuuastjevghlf.supabase.co wss://cfnozjnnuuastjevghlf.supabase.co https://challenges.cloudflare.com https://viacep.com.br; frame-src https://challenges.cloudflare.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
};

const escapeHtml = value => String(value || '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

export function shopSeo(shop, origin) {
  if (shop.slug === 'avuado') {
    return {
      title: 'Avuado Restaurante | Peixe na brasa em Belém/PA',
      description: 'Peixe Nobre com Sabor Selvagem no Umarizal, em Belém. '
        + 'Cardápio com os 12 clássicos, encomendas, confraternizações '
        + 'e Avuado na sua casa.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/avuado-capa.webp`,
      canonical: `${origin}/avuado`,
    };
  }
  if (shop.slug === 'for-girls') {
    return {
      title: "For Girl's | Moda feminina no Guarani, Belo Horizonte/MG",
      description: 'A roupa certa te transforma. Moda feminina casual '
        + 'e elegante no Guarani, em Belo Horizonte. Peça nova toda '
        + 'semana, pouco de cada modelo.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/for-girls-capa.webp`,
      canonical: `${origin}/for-girls`,
    };
  }
  if (shop.slug === 'casa-olimpia') {
    return {
      title: 'Casa Olímpia Decoração | Sua casa, nosso aconchego em Joinville/SC',
      description: 'Sua casa, nosso aconchego. Decoração curada com afeto '
        + 'no Comasa, em Joinville/SC. Vasos, plantas, composições e Natal. '
        + 'Enviamos para você.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/casa-olimpia-capa.webp`,
      canonical: `${origin}/casa-olimpia`,
    };
  }
  if (shop.slug === 'farmvet') {
    return {
      title: 'Farmvet Pet Store | SPA PET em Brasília/DF',
      description: 'Seu pet merece mais que um banho. SPA PET, '
        + 'estética, boutique pet e hotel na Asa Norte e no Terraço '
        + 'Shopping, em Brasília/DF.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/farmvet-capa.webp`,
      canonical: `${origin}/farmvet`,
    };
  }
  if (shop.slug === 'espaco-simone-postal') {
    return {
      title: 'Espaço Simone Postal | Salão de beleza em Porto Alegre/RS',
      description: 'Unhas, cabelo, maquiagem, cílios, depilação e '
        + 'podologia no Santana e na Azenha, em Porto Alegre/RS. '
        + 'Sua beleza e autoestima são nossa missão.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/espaco-simone-postal-capa.webp`,
      canonical: `${origin}/espaco-simone-postal`,
    };
  }
  if (shop.slug === 'maison-julie-douceur') {
    return {
      title: 'Maison Julie Douceur | Confeitaria e casa de chá em Natal/RN',
      description: 'Uma Maison para chamar de sua. Café, doce, '
        + 'delicadeza e casa de chá no Shopping Del Mar, em Natal/RN, '
        + 'com as delícias da Vó Marileide.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/maison-julie-douceur-capa.webp`,
      canonical: `${origin}/maison-julie-douceur`,
    };
  }
  if (shop.slug === 'meu-bem-imoveis') {
    return {
      title: 'Meu Bem Imóveis | Imobiliária em Porto Velho/RO',
      description: 'Seu novo lar começa aqui. Comprar, alugar '
        + 'e lançamentos em Porto Velho/RO, com mais de 200 negócios '
        + 'realizados por ano.',
      image: /^https:\/\//.test(shop.cover_url || '')
        ? shop.cover_url
        : `${origin}/assets/brand/meu-bem-imoveis-capa.webp`,
      canonical: `${origin}/meu-bem-imoveis`,
    };
  }
  const catalog = shop.mode === 'catalogo';
  const place = shop.city ? ` em ${shop.city}` : '';
  let title = `${shop.name} | ${catalog ? 'Catálogo' : 'Agendamento online'}${place}`;
  if (title.length > 65) title = `${shop.name}${place}`;
  let description = String(shop.description || '').replace(/\s+/g, ' ').trim()
    || `${shop.name}${place}: ${catalog
      ? 'veja os produtos e peça pelo WhatsApp.'
      : 'agende seu horário online.'}`;
  if (description.length > 160) {
    description = `${description.slice(0, 157).replace(/\s+\S*$/, '').trimEnd()}...`;
  }
  const image = /^https:\/\//.test(shop.cover_url || '')
    ? shop.cover_url
    : `${origin}/assets/brand/og-kora.jpg`;
  return { title, description, image, canonical: `${origin}/${shop.slug}` };
}

export function injectSeo(html, seo) {
  const swap = (pattern, replacement) => {
    html = pattern.test(html)
      ? html.replace(pattern, replacement)
      : html.replace('</head>', `${replacement}</head>`);
  };
  swap(/<title>[^<]*<\/title>/, `<title>${escapeHtml(seo.title)}</title>`);
  swap(/<meta name="description" content="[^"]*">/,
    `<meta name="description" content="${escapeHtml(seo.description)}">`);
  swap(/<meta property="og:title" content="[^"]*">/,
    `<meta property="og:title" content="${escapeHtml(seo.title)}">`);
  swap(/<meta property="og:description" content="[^"]*">/,
    `<meta property="og:description" content="${escapeHtml(seo.description)}">`);
  swap(/<meta property="og:image" content="[^"]*">/,
    `<meta property="og:image" content="${escapeHtml(seo.image)}">`);
  swap(/<meta name="twitter:title" content="[^"]*">/,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}">`);
  swap(/<meta name="twitter:description" content="[^"]*">/,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}">`);
  swap(/<meta name="twitter:image" content="[^"]*">/,
    `<meta name="twitter:image" content="${escapeHtml(seo.image)}">`);
  html = html.replace('</head>',
    `<link rel="canonical" href="${escapeHtml(seo.canonical)}">`
    + `<meta property="og:url" content="${escapeHtml(seo.canonical)}"></head>`);
  return html;
}

async function asset(context, path) {
  const url = new URL(path, context.request.url);
  return context.env.ASSETS.fetch(new Request(url, { method: 'GET' }));
}

function respond(body, status, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=0, must-revalidate',
      ...SECURITY_HEADERS,
      ...extra,
    },
  });
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const slug = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  // Qualquer coisa que nao seja slug simples (arquivo, caminho
  // aninhado, reservado) segue o fluxo normal e cai no 404.html
  // com status 404 de verdade.
  if (!SLUG_RE.test(slug) || RESERVED.has(slug)) return context.next();
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    return context.next();
  }
  const page = await asset(context, '/cliente.html');
  const html = await page.text();
  if (DEMO_SLUGS.has(slug)) {
    return respond(html, 200, { 'x-robots-tag': 'noindex, nofollow' });
  }
  try {
    const base = context.env.SUPABASE_URL
      || 'https://cfnozjnnuuastjevghlf.supabase.co';
    const key = context.env.SUPABASE_PUBLISHABLE_KEY
      || 'sb_publishable_gifSvGMOXJhU3mqKfvPDvQ_4YRQLj0B';
    const query = 'select=name,slug,mode,city,description,cover_url'
      + `&slug=eq.${encodeURIComponent(slug)}&limit=1`;
    const res = await fetch(`${base}/rest/v1/public_shops?${query}`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
      cf: { cacheTtl: 60, cacheEverything: true },
    });
    if (!res.ok) throw new Error(`public_shops ${res.status}`);
    const rows = await res.json();
    if (!rows.length) {
      // Nao reusar o 404.html: ele e o roteador do GitHub Pages e o
      // script dele mandaria /<slug> para cliente.html, perdendo o
      // 404. Corpo estatico proprio, sem script de rota.
      return respond('<!DOCTYPE html><html lang="pt-BR"><head>'
        + '<meta charset="utf-8"><meta name="viewport" '
        + 'content="width=device-width, initial-scale=1">'
        + '<title>Página não encontrada | Kora</title>'
        + '<meta name="robots" content="noindex"></head>'
        + '<body style="margin:0;min-height:100vh;display:flex;'
        + 'align-items:center;justify-content:center;background:#0b0b0f;'
        + 'color:#f4f1fa;font-family:system-ui,sans-serif;'
        + 'text-align:center;padding:20px"><main><h1>Kora</h1>'
        + '<p>Página não encontrada. '
        + '<a href="/" style="color:#a78bfa">Ir para a entrada da Kora</a>'
        + '</p></main></body></html>', 404,
        { 'x-robots-tag': 'noindex, nofollow' });
    }
    return respond(injectSeo(html, shopSeo(rows[0], url.origin)), 200,
      CAPTURE_SLUGS.has(slug) ? { 'x-robots-tag': 'noindex, nofollow' } : {});
  } catch {
    // Banco fora do ar nao derruba a vitrine: entrega a tela generica
    // e o navegador resolve a empresa como hoje (fail open).
    return respond(html, 200);
  }
}
