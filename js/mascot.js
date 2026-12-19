// Mascote da Kora por empresa (pedido do Lucas, 15/12/2026).
// Padrao: mostrar. Se a empresa desligar visibility.mascot no painel,
// some do login da empresa, do painel, da vitrine e do perfil/ficha do
// cliente daquela empresa. A escolha oficial fica no banco/demo; este
// modulo guarda no aparelho apenas a ultima preferencia conhecida para
// a tela generica de login (antes de saber qual empresa vai entrar)
// respeitar a empresa que a pessoa usa naquele aparelho.
export const MASCOT_PREFERENCE_KEY = 'kora-mascot-by-shop';
export const MASCOT_LAST_SHOP_KEY = 'kora-mascot-last-shop';

const VARIANTS = {
  main: ['assets/brand/mascot-main.webp', 506, 572],
  happy: ['assets/brand/mascot-happy.webp', 408, 344],
  sleep: ['assets/brand/mascot-sleep.webp', 598, 216],
  laptop: ['assets/brand/mascot-laptop-work.webp', 555, 435],
  lying: ['assets/brand/mascot-lying.webp?v=20261219e', 760, 422],
};

const cleanSlug = slug => String(slug || '').trim().toLowerCase()
  .replace(/[^a-z0-9-]/g, '').slice(0, 80);

function storageOrNull(storage) {
  if (storage) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

function readPreferences(storage) {
  const store = storageOrNull(storage);
  if (!store) return {};
  try {
    const parsed = JSON.parse(store.getItem(MASCOT_PREFERENCE_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed)
      .filter(([slug, visible]) => cleanSlug(slug) && typeof visible === 'boolean')
      .map(([slug, visible]) => [cleanSlug(slug), visible]));
  } catch { return {}; }
}

export function mascotVisibleForShop(shop) {
  return shop?.visibility?.mascot !== false;
}

export function rememberMascotPreference(slug, visible, storage) {
  const clean = cleanSlug(slug);
  const store = storageOrNull(storage);
  if (!clean || !store) return false;
  try {
    const preferences = readPreferences(store);
    preferences[clean] = visible !== false;
    store.setItem(MASCOT_PREFERENCE_KEY, JSON.stringify(preferences));
    store.setItem(MASCOT_LAST_SHOP_KEY, clean);
    return true;
  } catch { return false; }
}

export function rememberedMascotVisible(slug, storage) {
  const store = storageOrNull(storage);
  if (!store) return true;
  const clean = cleanSlug(slug);
  const preferences = readPreferences(store);
  if (clean) return preferences[clean] !== false;
  try {
    const last = cleanSlug(store.getItem(MASCOT_LAST_SHOP_KEY));
    return !last || preferences[last] !== false;
  } catch { return true; }
}

export function applyMascotPreference(visible, root = globalThis.document) {
  if (!root?.querySelectorAll) return 0;
  const nodes = root.querySelectorAll('[data-kora-mascot]');
  nodes.forEach(node => { node.hidden = visible === false; });
  return nodes.length;
}

export function mascotStickerHtml(variant = 'happy', className = '') {
  const [src, width, height] = VARIANTS[variant] || VARIANTS.happy;
  const extra = String(className || '').replace(/[^a-zA-Z0-9 _-]/g, '').trim();
  return `<img class="kora-mascot kora-mascot-sticker${extra ? ` ${extra}` : ''}"`
    + ` data-kora-mascot data-img-fallback="hide" src="${src}" width="${width}" height="${height}"`
    + ' alt="" aria-hidden="true" loading="lazy" decoding="async">';
}
