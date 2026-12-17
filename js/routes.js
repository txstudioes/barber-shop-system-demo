// Links limpos da Kora (aprovado pelo Lucas em 15/12/2026):
//   koraagenda.com.br/            entrada
//   koraagenda.com.br/painel      Kora Master
//   koraagenda.com.br/empresa     painel do dono
//   koraagenda.com.br/profissional pagina do profissional
//   koraagenda.com.br/vendas      pagina de vendas da Kora
//   koraagenda.com.br/privacidade politica de privacidade
//   koraagenda.com.br/<slug>      vitrine de qualquer empresa
// GitHub Pages e estatico: quem interpreta o caminho e o 404.html, que
// guarda a rota e manda para a tela certa; a tela devolve a URL limpa
// com history.replaceState. Links antigos (cliente.html?loja=, admin.html,
// master.html, index.html) continuam funcionando e sao limpos na barra.
export const KORA_ORIGIN = 'https://koraagenda.com.br';
export const ROUTE_KEY = 'kora-clean-route';
export const RESERVED_ROUTES = [
  'painel', 'empresa', 'profissional', 'entrar', 'master', 'admin', 'cliente',
  'index', 'api', 'kora', 'loja', 'vitrine', 'vendas', 'privacidade', 'modelos',
];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Base do site: raiz no dominio proprio; /<repo>/ no github.io.
export function siteBase(hostname = '', pathname = '/') {
  if (/\.github\.io$/i.test(hostname)) {
    const first = String(pathname).split('/').filter(Boolean)[0];
    return first ? `/${first}/` : '/';
  }
  return '/';
}

// Interpreta o caminho (sem a base) e devolve a tela destino ou null.
export function resolveRoute(pathname = '/', hostname = '') {
  const base = siteBase(hostname, pathname);
  let rest = String(pathname || '/');
  if (base !== '/' && rest.startsWith(base)) rest = rest.slice(base.length);
  rest = rest.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!rest || rest === 'index.html' || rest === 'entrar') {
    return { screen: 'index.html', clean: '', base };
  }
  if (rest === 'painel' || rest === 'master.html') {
    return { screen: 'master.html', clean: 'painel', base };
  }
  if (rest === 'empresa' || rest === 'admin.html') {
    return { screen: 'admin.html', clean: 'empresa', base };
  }
  if (rest === 'profissional' || rest === 'profissional.html') {
    return { screen: 'profissional.html', clean: 'profissional', base };
  }
  if (rest === 'vendas' || rest === 'vendas.html') {
    return { screen: 'vendas.html', clean: 'vendas', base };
  }
  if (rest === 'modelos' || rest === 'modelos.html') {
    return { screen: 'modelos.html', clean: 'modelos', base };
  }
  if (rest === 'privacidade' || rest === 'privacidade.html') {
    return { screen: 'privacidade.html', clean: 'privacidade', base };
  }
  if (rest === 'cliente.html') return { screen: 'cliente.html', clean: null, base };
  if (SLUG_RE.test(rest) && !RESERVED_ROUTES.includes(rest)) {
    return { screen: 'cliente.html', clean: rest, slug: rest, base };
  }
  return null;
}

export function cleanShopPath(slug) {
  return String(slug || '').trim().toLowerCase();
}

export function cleanShopUrl(slug, origin = KORA_ORIGIN) {
  return `${String(origin).replace(/\/+$/, '')}/${cleanShopPath(slug)}`;
}

// Na tela destino: le a rota guardada pelo 404.html (se houver) e deixa
// a barra de endereco no formato limpo, sem recarregar.
export function applyCleanUrl(clean, loc = globalThis.location, hist = globalThis.history) {
  try {
    if (!loc || !hist?.replaceState) return '';
    const base = siteBase(loc.hostname, loc.pathname);
    const target = `${base}${clean || ''}${loc.search || ''}${loc.hash || ''}`;
    if (`${loc.pathname}${loc.search || ''}${loc.hash || ''}` !== target) {
      hist.replaceState(null, '', target);
    }
    return target;
  } catch { return ''; }
}

export function takeStoredRoute(storage = globalThis.sessionStorage) {
  try {
    const raw = storage?.getItem(ROUTE_KEY);
    if (!raw) return null;
    storage.removeItem(ROUTE_KEY);
    const route = JSON.parse(raw);
    return route && typeof route === 'object' ? route : null;
  } catch { return null; }
}
