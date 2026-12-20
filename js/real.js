// Camada Kora real (15/12/2026): traduz as linhas do banco (Supabase,
// com RLS) para o mesmo formato que as telas e o nucleo (core.js) ja
// usam, e grava de volta por diferenca. Assim o painel, a vitrine e o
// Master reaproveitam a interface testada, mas lendo/gravando no banco
// de verdade. A demonstracao (store.js/localStorage) continua separada
// e etiquetada: nenhum dado real entra nela e vice-versa.
//
// Empresas reais nesta etapa (decisao do Lucas em 15/12/2026): somente
// TX Studio e BHRISA. Marcos e Barbearia RA seguem so na demonstracao.
import {
  COMPANY_SESSION_KEY, CUSTOMER_SESSION_KEY, PROFESSIONAL_SESSION_KEY,
  ensureSession, signIn,
  signUpCustomer, signOut, selectRows, insertRows, updateRows,
  deleteRows, rpc, rest, uploadMedia, isUuid, friendlyError, updatePassword, selectPage,
  mfaStatus, enrollMfa, verifyMfa, unenrollMfa,
  googleOAuthUrl, captureOAuthCustomerSession,
} from './supabase.js?v=20261220b';
import { validateOptionalCpf, normalizePriceFields, formatBRL } from './core.js?v=20261220b';

export const REAL_COMPANY_TOKEN = 'kora-real-company';
export const REAL_MASTER_TOKEN = 'kora-real-master';
export const REAL_CUSTOMER_TOKEN = 'kora-real-customer';
// Empresa escolhida no Master para abrir no painel do dono (so vale
// se o Master tambem for o dono dela; conferido no banco abaixo).
export const MASTER_OPEN_SHOP_KEY = 'kora-master-open-shop';

const arr = v => (Array.isArray(v) ? v : []);
const str = v => (typeof v === 'string' ? v : '');
const hhmm = v => (v ? String(v).slice(0, 5) : null);

// ---------- Linhas do banco -> formato das telas ----------
export function shopFromRow(row, { publicView = false } = {}) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    mode: row.mode === 'catalogo' ? 'catalogo' : 'agenda',
    whatsapp: str(row.whatsapp),
    segment: str(row.segment),
    city: str(row.city),
    description: str(row.description),
    promoTitle: str(row.promo_title),
    promoText: str(row.promo_text),
    heroTitle: str(row.hero_title),
    benefits: arr(row.benefits),
    instagram: str(row.instagram),
    brandColor: row.brand_color || '#6D28D9',
    headingFont: row.heading_font || 'kora',
    bodyFont: row.body_font || 'kora',
    sameFont: row.same_font !== false,
    coverImage: str(row.cover_url),
    logoImage: str(row.logo_url),
    backgroundImage: str(row.background_url),
    backgroundEnabled: row.background_enabled === true,
    backgroundIntensity: Number.isFinite(Number(row.background_intensity))
      ? Math.min(100, Math.max(0, Math.round(Number(row.background_intensity)))) : 35,
    carouselEnabled: row.carousel_enabled === true,
    carouselPosition: ['topo','meio','baixo'].includes(row.carousel_position) ? row.carousel_position : 'topo',
    carouselMotion: row.carousel_motion === 'clique' ? 'clique' : 'automatico',
    banners: arr(row.banners),
    units: arr(row.units),
    customTextTitle: str(row.custom_text_title),
    customText: str(row.custom_text),
    visibility: row.visibility && typeof row.visibility === 'object'
      ? row.visibility : {},
    // Pagamento pelo site so aparece na vitrine se a Kora liberou a
    // empresa (payment_enabled true no banco). Ausente/desconhecido =
    // desligado: nada de Pix/CPF para depois dizer que esta em teste.
    paymentEnabled: row.payment_enabled === true,
    // Alavanca Sim/Nao do dono (17/12/2026). Na leitura publica a
    // view ja entrega payment_enabled efetivo (liberacao da Kora E
    // alavanca do dono); na base, payment_enabled e so a liberacao.
    sitePaymentOwnerEnabled: row.site_payment_owner_enabled === true,
    // Pix direto da empresa: dono/Master leem a configuracao inteira
    // (inclusive rascunho desligado); na leitura publica a view ja
    // entrega null com pix_enabled falso, e aqui reforca o corte.
    pixEnabled: row.pix_enabled === true,
    pixKeyType: (!publicView || row.pix_enabled === true)
      ? str(row.pix_key_type) : '',
    pixKey: (!publicView || row.pix_enabled === true)
      ? str(row.pix_key) : '',
    pixReceiverName: (!publicView || row.pix_enabled === true)
      ? str(row.pix_receiver_name) : '',
    pixReceiverCity: (!publicView || row.pix_enabled === true)
      ? str(row.pix_receiver_city) : '',
    // Entrega/frete da loja (17/12/2026): configuracao publica da
    // oferta. Ausente/desligado = sem entrega configurada, checkout
    // combina pelo WhatsApp como antes. Frete so vale com entrega
    // ligada e valor inteiro; resto vira null (nunca inventado).
    pickupEnabled: row.pickup_enabled === true,
    pickupInfoText: str(row.pickup_info_text),
    deliveryEnabled: row.delivery_enabled === true
      && Number.isInteger(row.delivery_fee_cents)
      && row.delivery_fee_cents >= 0,
    deliveryFeeCents: Number.isInteger(row.delivery_fee_cents)
      && row.delivery_fee_cents >= 0 ? row.delivery_fee_cents : null,
    freeShippingAboveCents: Number.isInteger(row.free_shipping_above_cents)
      && row.free_shipping_above_cents > 0
      ? row.free_shipping_above_cents : null,
    deliveryEstimateText: str(row.delivery_estimate_text),
    deliveryAreaText: str(row.delivery_area_text),
    active: publicView ? true : row.active !== false,
    ownerId: row.owner_id || '',
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
    subscription: publicView
      ? { status: 'ativa', plan: '', trialEndsAt: null, dueAt: null, monthlyCents: 0 }
      : {
          status: row.subscription_status || 'ativa',
          plan: row.subscription_plan || '',
          trialEndsAt: row.trial_ends_at || null,
          dueAt: row.subscription_due_at || null,
          monthlyCents: row.subscription_monthly_cents ?? 12490,
        },
  };
}

export const barberFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name, active: r.active !== false,
  updatedAt: r.updated_at || null,
});

export const serviceFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name,
  durationMin: r.duration_min,
  ...normalizePriceFields({ priceCents: r.price_cents ?? null,
    priceFrom: r.price_from === true,
    priceLabel: r.price_cents == null ? r.price_label : undefined }),
  description: str(r.description),
  photos: arr(r.photos), videoUrl: str(r.video_url),
  active: r.active !== false, updatedAt: r.updated_at || null,
});

export const productFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name,
  category: str(r.category), description: str(r.description),
  priceCents: r.price_cents ?? 0,
  priceLabel: formatBRL(r.price_cents ?? 0),
  colors: arr(r.colors), sizes: arr(r.sizes),
  photoUrl: str(r.photo_url), photos: arr(r.photos),
  videoUrl: str(r.video_url),
  available: r.available !== false, featured: r.featured === true,
  stockQty: Number.isInteger(r.stock_qty) ? r.stock_qty : null,
  createdAt: r.created_at || null, updatedAt: r.updated_at || null,
});

export const hourFromRow = r => ({
  shopId: r.shop_id, weekday: r.weekday,
  open: hhmm(r.open), close: hhmm(r.close),
  updatedAt: r.updated_at || null,
});

export const blockFromRow = r => ({
  id: r.id, shopId: r.shop_id, barberId: r.barber_id || null,
  date: r.date, from: hhmm(r.from_time), to: hhmm(r.to_time),
  updatedAt: r.updated_at || null,
});

export const clientFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name, phone: r.phone || '',
  email: str(r.email),
  address: r.address && typeof r.address === 'object' ? r.address : null,
  cpfLast3: str(r.cpf_last3).replace(/\D/g, '').slice(-3),
  notes: str(r.notes), customerAccountId: r.customer_user_id || null,
  updatedAt: r.updated_at || null,
});

export function appointmentFromRow(r, products = []) {
  return {
    id: r.id, shopId: r.shop_id, barberId: r.barber_id,
    serviceId: r.service_id, clientId: r.client_id,
    customerAccountId: r.customer_user_id || null,
    date: r.date, time: hhmm(r.time), durationMin: r.duration_min,
    status: r.status,
    promoCode: str(r.promo_code),
    subtotalCents: r.subtotal_cents || 0,
    discountCents: r.discount_cents || 0,
    finalTotalCents: r.final_total_cents ?? null,
    paymentStatus: r.payment_status || 'pendente',
    products: products.map(p => ({
      productId: p.product_id, name: p.name, size: p.size || '',
      qty: p.qty, priceCents: p.price_cents,
      subtotalCents: p.subtotal_cents,
    })),
    productsTotalCents: products.reduce((n, p) => n + (p.subtotal_cents || 0), 0),
    createdAt: r.created_at || null, updatedAt: r.updated_at || null,
  };
}

export const clubPlanFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name,
  description: str(r.description), imageUrl: str(r.image_url),
  ...normalizePriceFields({ priceCents: r.price_cents ?? null,
    priceFrom: r.price_from === true,
    priceLabel: r.price_cents == null ? r.price_label : undefined }),
  active: r.active !== false, updatedAt: r.updated_at || null,
});

export const subscriptionFromRow = r => ({
  id: r.id, shopId: r.shop_id, planId: r.plan_id, clientId: r.client_id,
  status: r.status, notes: str(r.notes), createdAt: r.created_at || null,
  updatedAt: r.updated_at || null,
});

export const promoFromRow = r => ({
  id: r.id, shopId: r.shop_id, code: r.code,
  ownerName: str(r.owner_name),
  discountType: r.discount_type,
  discountPercent: Number(r.discount_percent) || 0,
  discountAmountCents: r.discount_amount_cents || 0,
  expiresAt: r.expires_at || null,
  usageLimit: r.usage_limit ?? null,
  onePerCustomer: r.one_per_customer === true,
  firstPurchase: r.first_purchase === true,
  active: r.active !== false,
  createdAt: r.created_at || '', updatedAt: r.updated_at || '',
});

export const promoUseFromRow = r => ({
  id: r.id, shopId: r.shop_id, promoId: r.promo_id, code: r.code,
  ownerName: str(r.owner_name), kind: r.kind,
  refId: r.order_id || r.appointment_id || '',
  customerName: str(r.customer_name), customerPhone: str(r.customer_phone),
  customerAccountId: r.customer_user_id || null,
  subtotalCents: r.subtotal_cents || 0,
  discountCents: r.discount_cents || 0,
  finalCents: r.final_cents || 0,
  createdAt: r.created_at || '',
});

export const orderFromRow = r => ({
  id: r.id, shopId: r.shop_id,
  customerAccountId: r.customer_user_id || null,
  customerName: str(r.customer_name), customerPhone: str(r.customer_phone),
  customerCpfMasked: str(r.customer_cpf_masked),
  items: arr(r.items),
  subtotalCents: r.subtotal_cents || 0,
  discountCents: r.discount_cents || 0,
  totalCents: r.total_cents || 0,
  promoCode: str(r.promo_code),
  // Snapshot da entrega: endereco so vem para dono da empresa e o
  // proprio cliente (RLS de orders); publico nunca le esta tabela.
  fulfillmentType: str(r.fulfillment_type),
  deliveryFeeCents: r.delivery_fee_cents || 0,
  deliveryAddress: r.delivery_address && typeof r.delivery_address === 'object'
    ? r.delivery_address : null,
  deliveryEstimateText: str(r.delivery_estimate_text),
  status: r.status,
  paymentStatus: r.payment_status || 'pendente',
  shippedAt: r.shipped_at || null,
  statusUpdatedAt: r.status_updated_at || null,
  createdAt: r.created_at || '', updatedAt: r.updated_at || null,
});

// ---------- Formato das telas -> linhas do banco ----------
const digits = v => String(v || '').replace(/\D/g, '');

export function shopToRow(shop, { master = false } = {}) {
  const row = {
    name: shop.name, slug: shop.slug, mode: shop.mode,
    whatsapp: digits(shop.whatsapp),
    segment: shop.segment || '', city: shop.city || '',
    description: shop.description || '',
    promo_title: shop.promoTitle || '', promo_text: shop.promoText || '',
    hero_title: shop.heroTitle || '',
    benefits: arr(shop.benefits), instagram: shop.instagram || '',
    brand_color: shop.brandColor || '#6D28D9',
    heading_font: shop.headingFont || 'kora',
    body_font: shop.sameFont ? (shop.headingFont || 'kora') : (shop.bodyFont || 'kora'),
    same_font: shop.sameFont !== false,
    cover_url: shop.coverImage || '', logo_url: shop.logoImage || '',
    background_url: shop.backgroundImage || '',
    background_enabled: shop.backgroundEnabled === true,
    background_intensity: Number.isFinite(Number(shop.backgroundIntensity))
      ? Math.min(100, Math.max(0, Math.round(Number(shop.backgroundIntensity)))) : 35,
    carousel_enabled: shop.carouselEnabled === true,
    carousel_position: shop.carouselPosition || 'topo',
    carousel_motion: shop.carouselMotion === 'clique' ? 'clique' : 'automatico',
    banners: arr(shop.banners), units: arr(shop.units),
    custom_text_title: shop.customTextTitle || '',
    custom_text: shop.customText || '',
    visibility: shop.visibility || {},
    // Pix direto e do dono: grava na linha base (dono e Master).
    // Vazio vira null, como as constraints do banco esperam.
    // payment_enabled NUNCA entra aqui: liberacao e so da Kora.
    // A alavanca do dono entra: Sim/Nao dele, sem liberar sozinha.
    site_payment_owner_enabled: shop.sitePaymentOwnerEnabled === true,
    pix_enabled: shop.pixEnabled === true,
    pix_key_type: shop.pixKeyType || null,
    pix_key: shop.pixKey || null,
    pix_receiver_name: shop.pixReceiverName || null,
    pix_receiver_city: shop.pixReceiverCity || null,
    // Entrega/frete e do dono: grava na linha base. Vazio vira null.
    pickup_enabled: shop.pickupEnabled === true,
    pickup_info_text: shop.pickupInfoText || null,
    delivery_enabled: shop.deliveryEnabled === true,
    delivery_fee_cents: Number.isInteger(shop.deliveryFeeCents)
      ? shop.deliveryFeeCents : null,
    free_shipping_above_cents: Number.isInteger(shop.freeShippingAboveCents)
      ? shop.freeShippingAboveCents : null,
    delivery_estimate_text: shop.deliveryEstimateText || null,
    delivery_area_text: shop.deliveryAreaText || null,
  };
  if (master) {
    const sub = shop.subscription || {};
    row.active = shop.active !== false;
    row.subscription_status = sub.status || 'ativa';
    row.subscription_plan = sub.plan || '';
    row.trial_ends_at = sub.trialEndsAt || null;
    row.subscription_due_at = sub.dueAt || null;
    row.subscription_monthly_cents = sub.status === 'permanente'
      ? 0 : (sub.monthlyCents ?? 12490);
  }
  return row;
}

const COLLECTIONS = {
  barbers: {
    table: 'barbers', fromRow: barberFromRow,
    toRow: x => ({ shop_id: x.shopId, name: x.name, active: x.active !== false }),
  },
  services: {
    table: 'services', fromRow: serviceFromRow,
    toRow: x => ({
      shop_id: x.shopId, name: x.name, duration_min: x.durationMin,
      price_label: normalizePriceFields(x).priceLabel,
      price_cents: normalizePriceFields(x).priceCents,
      price_from: normalizePriceFields(x).priceFrom,
      description: x.description || '',
      photos: arr(x.photos), video_url: x.videoUrl || '',
      active: x.active !== false,
    }),
  },
  products: {
    table: 'products', fromRow: productFromRow,
    toRow: x => ({
      shop_id: x.shopId, name: x.name, category: x.category || '',
      description: x.description || '', price_cents: x.priceCents || 0,
      colors: arr(x.colors), sizes: arr(x.sizes),
      photo_url: x.photoUrl || arr(x.photos)[0] || '',
      photos: arr(x.photos), video_url: x.videoUrl || '',
      available: x.available !== false, featured: x.featured === true,
      stock_qty: Number.isInteger(x.stockQty) ? x.stockQty : null,
    }),
  },
  clients: {
    table: 'clients', fromRow: clientFromRow,
    toRow: x => ({
      shop_id: x.shopId, name: x.name, phone: x.phone || '',
      email: x.email || '',
      address: x.address && typeof x.address === 'object' ? x.address : null,
      cpf_last3: String(x.cpfLast3 || '').replace(/\D/g, '').slice(-3),
      notes: x.notes || '',
    }),
  },
  clubPlans: {
    table: 'club_plans', fromRow: clubPlanFromRow,
    toRow: x => ({
      shop_id: x.shopId, name: x.name, description: x.description || '',
      image_url: x.imageUrl || '',
      price_label: normalizePriceFields(x).priceLabel,
      price_cents: normalizePriceFields(x).priceCents,
      price_from: normalizePriceFields(x).priceFrom,
      active: x.active !== false,
    }),
  },
  subscriptions: {
    table: 'subscriptions', fromRow: subscriptionFromRow,
    toRow: x => ({
      shop_id: x.shopId, plan_id: x.planId, client_id: x.clientId,
      status: x.status || 'ativa', notes: x.notes || '',
    }),
  },
  promoCodes: {
    table: 'promo_codes', fromRow: promoFromRow,
    toRow: x => ({
      shop_id: x.shopId, code: x.code, owner_name: x.ownerName || '',
      discount_type: x.discountType,
      discount_percent: x.discountPercent || 0,
      discount_amount_cents: x.discountAmountCents || 0,
      expires_at: x.expiresAt || null, usage_limit: x.usageLimit ?? null,
      one_per_customer: x.onePerCustomer === true,
      first_purchase: x.firstPurchase === true,
      active: x.active !== false,
    }),
  },
  blocks: {
    table: 'blocks', fromRow: blockFromRow,
    toRow: x => ({
      shop_id: x.shopId, barber_id: x.barberId || null, date: x.date,
      from_time: x.from, to_time: x.to,
    }),
  },
};

// ---------- Paginacao (16/12/2026) ----------
// Empresa pequena continua abrindo de uma vez; empresa grande nao
// baixa historico inteiro no login. Toda lista grande nasce com uma
// pagina limitada, ordenacao estavel (id no desempate) e metadados em
// db.pagination["<shopId>:<colecao>"] para o botao Carregar mais.
// Item ainda nao lido NAO entra no snapshot: a sincronizacao so apaga
// o que estava confirmado e sumiu da tela, nunca o que faltou ler.
export const PAGE_SIZES = {
  barbers: 100, services: 100, products: 60, hours: 7, blocks: 100,
  clients: 60, appointments: 60, clubPlans: 100, subscriptions: 60,
  promoCodes: 100, promoUses: 60, orders: 60, accountCustomers: 60,
  auditLog: 60,
};

const PAGE_CONFIG = {
  barbers: { table: 'barbers', fromRow: barberFromRow,
    order: 'name.asc,id.asc', search: ['name'] },
  services: { table: 'services', fromRow: serviceFromRow,
    order: 'name.asc,id.asc', search: ['name', 'description'] },
  products: { table: 'products', fromRow: productFromRow,
    order: 'featured.desc,available.desc,created_at.desc,id.desc',
    search: ['name', 'category', 'description'] },
  hours: { table: 'hours', fromRow: hourFromRow, order: 'weekday.asc' },
  blocks: { table: 'blocks', fromRow: blockFromRow,
    order: 'date.desc,from_time.desc,id.desc' },
  clients: { table: 'clients', fromRow: clientFromRow,
    order: 'name.asc,id.asc', search: ['name', 'phone'] },
  appointments: { table: 'appointments', fromRow: appointmentFromRow,
    order: 'date.desc,time.desc,id.desc', search: ['status', 'promo_code'] },
  clubPlans: { table: 'club_plans', fromRow: clubPlanFromRow,
    order: 'name.asc,id.asc', search: ['name'] },
  subscriptions: { table: 'subscriptions', fromRow: subscriptionFromRow,
    order: 'created_at.desc,id.desc', search: ['status', 'notes'] },
  promoCodes: { table: 'promo_codes', fromRow: promoFromRow,
    order: 'created_at.desc,id.desc', search: ['code', 'owner_name'] },
  promoUses: { table: 'promo_uses', fromRow: promoUseFromRow,
    order: 'created_at.desc,id.desc',
    search: ['code', 'customer_name', 'customer_phone'] },
  orders: { table: 'orders', fromRow: orderFromRow,
    order: 'created_at.desc,id.desc',
    search: ['customer_name', 'customer_phone', 'status', 'promo_code'] },
};

export const paginationKey = (shopId, collection) => `${shopId}:${collection}`;

// Termo de busca seguro para o filtro or= do PostgREST: sem virgula,
// parenteses ou curingas digitados virando sintaxe.
export function searchFilter(fields, term) {
  const clean = String(term || '').trim().replace(/[%_,()*\\]/g, ' ')
    .replace(/\s+/g, ' ').slice(0, 80);
  if (!clean || !arr(fields).length) return '';
  const encoded = encodeURIComponent(`*${clean}*`);
  return `&or=(${fields.map(f => `${f}.ilike.${encoded}`).join(',')})`;
}

function setPageMeta(db, shopId, collection, page, search = '') {
  db.pagination = db.pagination || {};
  db.pagination[paginationKey(shopId, collection)] = {
    offset: page.nextOffset, limit: page.limit, hasMore: page.hasMore,
    loaded: arr(db[collection]).filter(x => x.shopId === shopId).length,
    search: String(search || ''),
  };
  return db.pagination[paginationKey(shopId, collection)];
}

export function pageMeta(db, shopId, collection) {
  return db?.pagination?.[paginationKey(shopId, collection)]
    || { offset: 0, limit: PAGE_SIZES[collection] || 60, hasMore: false,
      loaded: 0, search: '' };
}

// Junta pagina nova sem duplicar e sem sobrescrever edicao local ainda
// nao salva: id ja presente fica como esta na tela.
export function mergePageItems(existing, incoming) {
  const seen = new Set(arr(existing).map(x => x.id).filter(Boolean));
  const added = [];
  for (const item of arr(incoming)) {
    if (item?.id && seen.has(item.id)) continue;
    if (item?.id) seen.add(item.id);
    added.push(item);
  }
  return { items: [...arr(existing), ...added], added };
}

async function fetchCollectionPage(session, shopId, collection,
  { offset = 0, limit, search = '' } = {}, deps = {}) {
  const cfg = PAGE_CONFIG[collection];
  if (!cfg) throw new Error('Lista desconhecida.');
  const pageFn = deps.selectPage || selectPage;
  const query = `select=*&shop_id=eq.${shopId}&order=${cfg.order}`
    + searchFilter(cfg.search, search);
  const page = await pageFn(cfg.table, query, session,
    { offset, limit: limit || PAGE_SIZES[collection] || 60 });
  return { ...page, items: page.rows.map(cfg.fromRow) };
}

async function enrichAppointments(db, session, appointments, deps = {}) {
  if (!appointments.length) return appointments;
  const selectFn = deps.selectRows || selectRows;
  const ids = appointments.map(a => a.id).filter(isUuid);
  const products = ids.length ? await selectFn('appointment_products',
    `select=*&appointment_id=in.(${ids.join(',')})`, session) : [];
  // Cliente do agendamento pode estar fora da pagina de clientes:
  // busca so os ids desta pagina, tambem limitado.
  const clientIds = [...new Set(appointments.map(a => a.clientId)
    .filter(id => isUuid(id)
      && !arr(db.clients).some(c => c.id === id)))];
  let extraClients = [];
  if (clientIds.length) {
    const rows = await selectFn('clients',
      `select=*&id=in.(${clientIds.join(',')})&limit=${clientIds.length}`,
      session);
    extraClients = rows.map(clientFromRow);
    db.clients = mergePageItems(db.clients, extraClients).items;
  }
  return appointments.map(a => {
    const withProducts = {
      ...a,
      products: products.filter(p => p.appointment_id === a.id).map(p => ({
        productId: p.product_id, name: p.name, size: p.size || '',
        qty: p.qty, priceCents: p.price_cents,
        subtotalCents: p.subtotal_cents,
      })),
    };
    withProducts.productsTotalCents = withProducts.products
      .reduce((n, p) => n + (p.subtotalCents || 0), 0);
    const client = arr(db.clients).find(c => c.id === a.clientId);
    withProducts.clientName = client?.name || a.clientName || 'Cliente';
    withProducts.clientPhone = client?.phone || a.clientPhone || '';
    return withProducts;
  });
}

function emptyDb() {
  return {
    demo: false, real: true,
    users: [], shops: [], barbers: [], services: [], products: [],
    hours: [], blocks: [], clients: [], appointments: [], clubPlans: [],
    subscriptions: [], promoCodes: [], promoUses: [], orders: [],
    customerAccounts: [], accountCustomers: [], accountCustomersError: '',
    sessions: [], auditLog: [], pagination: {},
  };
}

async function loadAccountCustomersPage(db, session, shopId,
  { offset = 0, limit, search = '' } = {}, deps = {}) {
  const rpcFn = deps.rpc || rpc;
  const size = limit || PAGE_SIZES.accountCustomers;
  let rows;
  try {
    rows = await rpcFn('shop_account_customers', {
      p_shop: shopId, p_limit: size + 1, p_offset: offset,
      p_search: String(search || '').trim().slice(0, 80),
    }, session);
  } catch (err) {
    // Banco ainda sem a migration de paginacao: usa a RPC antiga uma
    // vez, limitada na tela, sem quebrar o painel.
    if (offset > 0 || search) throw err;
    // Fallback antigo so quando a funcao paginada nao existe; erro de
    // permissao/MFA nao tenta de novo nem vira "nao ativada".
    if (!isMissingRpcError(err)) throw err;
    rows = await rpcFn('shop_account_customers', { p_shop: shopId }, session);
    rows = arr(rows).slice(0, size);
    return { rows, hasMore: false, nextOffset: rows.length, limit: size };
  }
  const list = arr(rows);
  return {
    rows: list.slice(0, size), hasMore: list.length > size,
    nextOffset: offset + Math.min(list.length, size), limit: size,
  };
}

export const isMissingRpcError = err => /PGRST202|42883|does not exist|not find the function|could not find/i
  .test(`${err?.code || ''} ${err?.message || err || ''}`);
export function accountCustomersErrorMessage(err) {
  const text = `${err?.code || ''} ${err?.message || err || ''}`;
  if (/sem permissao|permission denied|42501/i.test(text)) {
    return 'Sem permissão para ver esta lista nesta sessão. '
      + 'Saia e entre de novo na empresa; se você ativou as duas '
      + 'etapas, confirme o código do autenticador.';
  }
  if (isMissingRpcError(err)) {
    return 'A lista de clientes com conta ainda não foi ativada no '
      + 'banco. O restante do painel funciona normal.';
  }
  const code = String(err?.code || '').trim();
  return 'Não foi possível carregar os clientes com conta agora. '
    + 'Confira a conexão e recarregue o painel.'
    + (code ? ` (código ${code})` : '');
}
const accountCustomerFromRow = (shopId, r) => ({
  shopId, customerUserId: r.customer_user_id || null,
  name: r.name || 'Cliente', email: r.email || '',
  phone: r.phone || '', cpfMasked: r.cpf_masked || '',
  lastInteractionAt: r.last_interaction_at || null,
  interactions: r.interactions || 0,
  linkedAt: r.linked_at || null, linkSource: r.link_source || '',
});

async function loadShopData(db, session, shopIds, deps = {}) {
  const collections = Object.keys(PAGE_CONFIG);
  for (const collection of collections) db[collection] = arr(db[collection]);
  db.pagination = db.pagination || {};
  // Uma pagina por empresa e colecao. Master com muitas empresas nao
  // baixa o historico inteiro de todas; dono ve a primeira pagina e
  // carrega mais na aba.
  await Promise.all(shopIds.flatMap(shopId => collections.map(
    async collection => {
      const page = await fetchCollectionPage(
        session, shopId, collection, {}, deps);
      db[collection] = mergePageItems(db[collection], page.items).items;
      setPageMeta(db, shopId, collection, page);
    })));
  db.appointments = await enrichAppointments(
    db, session, db.appointments, deps);
  // Clientes com conta via RPC segura paginada: so dono/master + MFA.
  db.accountCustomers = arr(db.accountCustomers);
  db.accountCustomersError = '';
  try {
    await Promise.all(shopIds.map(async shopId => {
      const page = await loadAccountCustomersPage(db, session, shopId, {}, deps);
      const items = page.rows.map(r => accountCustomerFromRow(shopId, r));
      db.accountCustomers = mergePageItems(
        db.accountCustomers,
        items.map(x => ({ ...x, id: `${shopId}:${x.customerUserId}` }))).items;
      setPageMeta(db, shopId, 'accountCustomers', page);
    }));
  } catch (err) {
    db.accountCustomersError = accountCustomersErrorMessage(err);
  }
  // Totais exatos por empresa (a lista em tela e paginada). Banco
  // antigo sem a RPC nao quebra: a tela mostra o carregado.
  db.counts = db.counts || { totals: {}, byShop: {} };
  await Promise.all(shopIds.map(async shopId => {
    try {
      const counts = await (deps.rpc || rpc)(
        'shop_dashboard_counts', { p_shop: shopId }, session);
      if (counts && typeof counts === 'object') {
        db.counts.byShop[shopId] = counts;
        if (shopIds.length === 1) db.counts.totals = counts;
      }
    } catch { /* contagem agregada ainda nao ativada */ }
  }));
  return db;
}

// Recarrega a primeira pagina de clientes com conta (17/12/2026):
// abrir a aba Clientes nao pode ficar preso num erro antigo da
// abertura do painel (ex.: migration aplicada com a tela aberta).
export async function refreshAccountCustomers(db, shopId, deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  try {
    const page = await loadAccountCustomersPage(db, session, shopId, {}, deps);
    const items = page.rows.map(r => ({
      ...accountCustomerFromRow(shopId, r),
      id: `${shopId}:${r.customer_user_id || ''}`,
    }));
    db.accountCustomers = [
      ...arr(db.accountCustomers).filter(c => c.shopId !== shopId),
      ...items,
    ];
    db.accountCustomersError = '';
    setPageMeta(db, shopId, 'accountCustomers', page);
    return items;
  } catch (err) {
    db.accountCustomersError = accountCustomersErrorMessage(err);
    throw err;
  }
}

// Exportacao para PDF (17/12/2026): busca TODOS os clientes da
// empresa pagina por pagina (200 por vez) na RPC segura de
// exportacao. So dono/Master com MFA satisfeito; endereco vem do
// pedido de entrega mais recente e CPF so com 3 ultimos digitos.
// Pagina repetida ou erro no meio aborta: PDF parcial silencioso
// seria pior que nao baixar.
export async function fetchAllCustomersForPdf(shopId, deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(
      deps.sessionKey || COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  const rpcFn = deps.rpc || rpc;
  const pageSize = 200;
  const all = [];
  const seenPages = new Set();
  for (let offset = 0; ; offset += pageSize) {
    const rows = arr(await rpcFn('shop_account_customers_export', {
      p_shop: shopId, p_limit: pageSize, p_offset: offset,
    }, session));
    const signature = JSON.stringify(rows.map(r => [
      r.customer_user_id || '', r.name || '', r.email || '', r.phone || '',
    ]));
    if (rows.length && seenPages.has(signature)) {
      throw new Error('A lista de clientes repetiu uma página. '
        + 'Tente baixar de novo.');
    }
    seenPages.add(signature);
    for (const r of rows) {
      all.push({
        customerUserId: r.customer_user_id || null,
        name: r.name || 'Cliente',
        email: r.email || '',
        phone: r.phone || '',
        address: r.address && typeof r.address === 'object' ? r.address : null,
        // Defesa em profundidade: mesmo se o banco um dia mandar
        // mais, aqui so ficam os 3 ultimos digitos.
        cpfLast3: String(r.cpf_last3 || '').replace(/\D/g, '').slice(-3),
      });
    }
    if (rows.length < pageSize) break;
  }
  return all;
}

// Carregar mais / buscar no servidor. Busca nova recomeca do zero e
// troca so os itens daquela empresa na colecao; itens editados e ainda
// nao salvos de outra busca nao somem: quem chama salva antes ou a
// tela avisa. Retorna { added, hasMore, loaded }.
export async function loadMoreRealCollection(db, collection, shopId,
  { search = null, limit } = {}, deps = {}) {
  const session = deps.public ? null : (deps.session
    || await (deps.ensureSession || ensureSession)(COMPANY_SESSION_KEY));
  if (!deps.public && !session) throw new Error('Sessão expirada. Entre de novo.');
  const meta = pageMeta(db, shopId, collection);
  const searching = search !== null && String(search) !== String(meta.search || '');
  const term = searching ? String(search || '') : (meta.search || '');
  const offset = searching ? 0 : meta.offset;
  if (!searching && !meta.hasMore && meta.offset > 0) {
    return { added: [], hasMore: false, loaded: meta.loaded };
  }
  let items;
  let page;
  if (collection === 'accountCustomers') {
    page = await loadAccountCustomersPage(db, session, shopId,
      { offset, limit, search: term }, deps);
    items = page.rows.map(r => ({
      ...accountCustomerFromRow(shopId, r),
      id: `${shopId}:${r.customer_user_id || ''}`,
    }));
  } else {
    page = await fetchCollectionPage(session, shopId, collection,
      { offset, limit, search: term }, deps);
    items = page.items;
    if (collection === 'appointments') {
      items = await enrichAppointments(db, session, items, deps);
    }
  }
  // Busca NAO substitui a colecao: substituir pareceria exclusao para
  // a sincronizacao e apagaria item fora do resultado. Resultado novo
  // entra por merge; a tela filtra pelo termo.
  const merged = mergePageItems(db[collection], items);
  db[collection] = merged.items;
  const nextMeta = setPageMeta(db, shopId, collection, page, term);
  return { added: merged.added, hasMore: nextMeta.hasMore,
    loaded: nextMeta.loaded };
}

// Depois de carregar pagina nova, o snapshot confirmado recebe os
// mesmos itens: eles vieram do banco, nao sao edicao pendente.
export function mergeLoadedIntoSnapshot(snap, db, collection, shopId) {
  if (!snap || !Array.isArray(snap[collection])) return snap;
  const loaded = arr(db[collection]).filter(x => !shopId || x.shopId === shopId);
  snap[collection] = mergePageItems(snap[collection],
    JSON.parse(JSON.stringify(loaded))).items;
  return snap;
}

export async function myProfile(session) {
  const rows = await selectRows('profiles',
    `select=role&user_id=eq.${session.user.id}`, session);
  return rows[0]?.role || 'customer';
}

// Login real da empresa/Master. Devolve { role, session } ou lanca com
// mensagem amigavel. Conta de cliente nao entra por esta porta.
export async function realCompanyLogin(email, password, captchaToken = '') {
  const session = await signIn(COMPANY_SESSION_KEY, email, password, captchaToken);
  const role = await myProfile(session);
  if (role !== 'master' && role !== 'owner') {
    await signOut(COMPANY_SESSION_KEY);
    throw new Error('Esta entrada é da empresa. Cliente entra pelo link da vitrine.');
  }
  // Duas etapas: quem ativou precisa confirmar o codigo do autenticador
  // antes de abrir painel. Quem nao ativou entra como sempre.
  // Fail-closed (16/12/2026): se a conferencia falhar, a entrada para
  // aqui com mensagem clara e a sessao recem-criada e descartada, em
  // vez de abrir o painel sem saber se a conta tem duas etapas.
  let mfa;
  try {
    mfa = await mfaStatus(COMPANY_SESSION_KEY);
  } catch (err) {
    await signOut(COMPANY_SESSION_KEY);
    throw err;
  }
  return { role, session, needsMfa: mfa.needsMfa, mfaFactorId: mfa.factorId };
}

// Duas etapas da conta da empresa/Master (tela em js/mfa-ui.js).
export const realMfaStatus = () => mfaStatus(COMPANY_SESSION_KEY);
export const realEnrollMfa = () => enrollMfa(COMPANY_SESSION_KEY, 'Kora');
export const realVerifyMfa = (factorId, code) =>
  verifyMfa(COMPANY_SESSION_KEY, factorId, code);
export const realUnenrollMfa = factorId =>
  unenrollMfa(COMPANY_SESSION_KEY, factorId);

// Sessao salva sem o codigo confirmado nao abre painel: devolve
// needsMfa para a tela mandar a pessoa entrar de novo confirmando.
// Fail-closed (16/12/2026): erro ao conferir sobe como erro e o
// painel nao abre (nem cai na demonstracao); quem nao ativou e
// conferido como enabled false e passa normalmente.
async function mfaGate() {
  const mfa = await mfaStatus(COMPANY_SESSION_KEY);
  return mfa.needsMfa ? mfa : null;
}

// Painel do dono. Dono comum abre a propria empresa. O Master que
// tambem e dono de uma empresa (Lucas e dono da Kora e da TX Studio)
// abre o painel dela com a mesma sessao, sem senha de novo: a busca e
// sempre por owner_id = conta logada, entao empresa de outro dono
// (BHRISA) nunca abre aqui, nem mexendo no navegador.
export async function loadRealOwner() {
  const session = await ensureSession(COMPANY_SESSION_KEY);
  if (!session) return null;
  const role = await myProfile(session);
  if (role !== 'owner' && role !== 'master') return null;
  const gate = await mfaGate();
  if (gate) return { role, session, db: null, needsMfa: true, mfaFactorId: gate.factorId };
  const shops = await selectRows('shops',
    `select=*&owner_id=eq.${session.user.id}&order=created_at.asc`, session);
  if (!shops.length) {
    if (role === 'master') return { role, session, db: null, viaMaster: true };
    throw new Error('Conta sem empresa vinculada. Fale com a Kora.');
  }
  let wanted = '';
  try { wanted = sessionStorage.getItem(MASTER_OPEN_SHOP_KEY) || ''; } catch {}
  const row = shops.find(r => r.slug === wanted || r.id === wanted) || shops[0];
  const shop = shopFromRow(row);
  const db = emptyDb();
  db.users = [{ id: session.user.id, email: session.user.email, role: 'owner' }];
  db.shops = [shop];
  db.sessions = [{
    token: REAL_COMPANY_TOKEN, userId: session.user.id, shopId: shop.id,
    role: 'owner', expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  }];
  await loadShopData(db, session, [shop.id]);
  return { role, session, db, shop, viaMaster: role === 'master' };
}

export async function loadRealMaster(deps = {}) {
  const session = await (deps.ensureSession || ensureSession)(COMPANY_SESSION_KEY);
  if (!session) return null;
  const role = await myProfile(session);
  if (role !== 'master') return { role, session, db: null };
  const gate = await mfaGate();
  if (gate) return { role, session, db: null, needsMfa: true, mfaFactorId: gate.factorId };
  const selectPageFn = deps.selectPage || selectPage;
  const [shopPage, auditPage] = await Promise.all([
    selectPageFn('shops', 'select=*&order=created_at.asc,id.asc', session,
      { offset: 0, limit: 200 }),
    selectPageFn('audit_log', 'select=*&order=created_at.desc,id.desc', session,
      { offset: 0, limit: PAGE_SIZES.auditLog }),
  ]);
  const db = emptyDb();
  db.users = [{ id: session.user.id, email: session.user.email, role: 'master' }];
  db.shops = shopPage.rows.map(r => shopFromRow(r));
  db.pagination[paginationKey('master', 'shops')] = {
    offset: shopPage.nextOffset, limit: shopPage.limit,
    hasMore: shopPage.hasMore, loaded: db.shops.length, search: '',
  };
  db.sessions = [{
    token: REAL_MASTER_TOKEN, userId: session.user.id, shopId: null,
    role: 'master', expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  }];
  const auditFromRow = a => ({
    id: a.id, action: a.action, shopId: a.shop_id,
    details: a.details || '', at: a.created_at, createdAt: a.created_at,
    actorId: a.actor_id,
  });
  db.auditLog = auditPage.rows.map(auditFromRow);
  db.pagination[paginationKey('master', 'auditLog')] = {
    offset: auditPage.nextOffset, limit: auditPage.limit,
    hasMore: auditPage.hasMore, loaded: db.auditLog.length, search: '',
  };
  if (db.shops.length) {
    await loadShopData(db, session, db.shops.map(s => s.id), deps);
  }
  // Totais exatos agregados no banco, sem baixar perfis/historico.
  // Banco antigo sem a RPC: totais caem para o carregado, sem quebrar.
  try {
    const counts = await (deps.rpc || rpc)('master_dashboard_counts', {}, session);
    const row = arr(counts)[0] || counts || {};
    db.counts = {
      totals: row.totals || {},
      byShop: row.by_shop || row.byShop || {},
    };
    db.customerAccounts = []; // total exato vem de db.counts.totals
  } catch {
    db.counts = null;
    db.customerAccounts = [];
  }
  return { role, session, db };
}

export async function loadMoreRealShops(db, { search = null } = {}, deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  const meta = pageMeta(db, 'master', 'shops');
  const searching = search !== null && String(search) !== String(meta.search || '');
  const term = searching ? String(search || '') : (meta.search || '');
  if (!searching && !meta.hasMore && meta.offset > 0) {
    return { added: [], hasMore: false, loaded: meta.loaded };
  }
  const page = await (deps.selectPage || selectPage)('shops',
    'select=*&order=created_at.asc,id.asc'
      + searchFilter(['name', 'slug', 'segment', 'city'], term),
    session, { offset: searching ? 0 : meta.offset, limit: 200 });
  const items = page.rows.map(r => shopFromRow(r));
  const merged = mergePageItems(db.shops, items);
  db.shops = merged.items;
  if (merged.added.length) {
    await loadShopData(db, session, merged.added.map(x => x.id), deps);
  }
  db.pagination[paginationKey('master', 'shops')] = {
    offset: page.nextOffset, limit: page.limit, hasMore: page.hasMore,
    loaded: db.shops.length, search: term,
  };
  return { added: merged.added, hasMore: page.hasMore,
    loaded: db.shops.length };
}

export async function loadMoreRealAudit(db, { search = null } = {}, deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  const meta = pageMeta(db, 'master', 'auditLog');
  const searching = search !== null && String(search) !== String(meta.search || '');
  const term = searching ? String(search || '') : (meta.search || '');
  if (!searching && !meta.hasMore && meta.offset > 0) {
    return { added: [], hasMore: false, loaded: meta.loaded };
  }
  const page = await (deps.selectPage || selectPage)('audit_log',
    'select=*&order=created_at.desc,id.desc'
      + searchFilter(['action', 'details'], term),
    session, { offset: searching ? 0 : meta.offset, limit: PAGE_SIZES.auditLog });
  const items = page.rows.map(a => ({
    id: a.id, action: a.action, shopId: a.shop_id,
    details: a.details || '', at: a.created_at, createdAt: a.created_at,
    actorId: a.actor_id,
  }));
  if (searching) db.auditLog = [];
  const merged = mergePageItems(db.auditLog, items);
  db.auditLog = merged.items;
  db.pagination[paginationKey('master', 'auditLog')] = {
    offset: page.nextOffset, limit: page.limit, hasMore: page.hasMore,
    loaded: db.auditLog.length, search: term,
  };
  return { added: merged.added, hasMore: page.hasMore,
    loaded: db.auditLog.length };
}

// Vitrine publica pelo banco: public_shops + tabelas publicas com RLS.
// Slug que nao existe no banco real devolve null (a tela cai para a
// demonstracao etiquetada, se o slug for de empresa demo).
export async function loadRealPublicShop(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return null;
  const rows = await selectRows('public_shops',
    `select=*&slug=eq.${encodeURIComponent(clean)}`);
  if (!rows.length) return null;
  const shop = shopFromRow(rows[0], { publicView: true });
  const db = emptyDb();
  db.shops = [shop];
  await Promise.all(['barbers', 'services', 'products', 'hours', 'clubPlans']
    .map(async collection => {
      const page = await fetchCollectionPage(null, shop.id, collection, {});
      db[collection] = page.items;
      setPageMeta(db, shop.id, collection, page);
    }));
  return { db, shop };
}

// Produto do carrinho salvo pode estar fora da primeira pagina:
// busca somente os ids guardados no aparelho, limitado e publico.
export async function loadRealPublicProductsByIds(db, shopId, ids, deps = {}) {
  const wanted = [...new Set(arr(ids).filter(isUuid))].slice(0, 100);
  const missing = wanted.filter(id => !arr(db.products).some(p => p.id === id));
  if (!missing.length) return [];
  const rows = await (deps.selectRows || selectRows)('products',
    `select=*&shop_id=eq.${shopId}&id=in.(${missing.join(',')})&limit=${missing.length}`);
  const items = arr(rows).map(productFromRow);
  db.products = mergePageItems(db.products, items).items;
  return items;
}

// ---------- Gravacao por diferenca (painel do dono / Master) ----------
// Sincronizacao segura (16/12/2026):
// - o envio e congelado no inicio; editar durante a gravacao nao entra
//   no snapshot confirmado nem some;
// - cada operacao so entra no confirmado depois da resposta do banco;
// - falha parcial devolve erro com confirmedSnapshot + targetSnapshot,
//   para a tela guardar a fila e tentar de novo sem perder edicao;
// - item novo ganha UUID antes da primeira tentativa: se a resposta se
//   perder, a repeticao reconhece a mesma linha em vez de duplicar;
// - update/delete carregam updated_at esperado: outra tela que salvou
//   antes gera conflito visivel, nunca sobrescrita silenciosa.
export const snapshotDb = db => JSON.parse(JSON.stringify({
  shops: db.shops, barbers: db.barbers, services: db.services,
  products: db.products, hours: db.hours, blocks: db.blocks,
  clients: db.clients, appointments: db.appointments,
  clubPlans: db.clubPlans, subscriptions: db.subscriptions,
  promoCodes: db.promoCodes, orders: db.orders, auditLog: db.auditLog,
}));

const clone = value => JSON.parse(JSON.stringify(value ?? null));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export class SyncConflictError extends Error {
  constructor(collection, id) {
    super('Outra tela alterou este item enquanto você editava. '
      + 'Sua alteração ficou pendente e nada foi sobrescrito. '
      + 'Recarregue o painel para ver a versão atual antes de salvar de novo.');
    this.name = 'SyncConflictError';
    this.code = 'SYNC_CONFLICT';
    this.collection = collection;
    this.itemId = id;
  }
}

export const nextSyncDelay = attempt =>
  Math.min(30000, 1000 * (2 ** Math.min(5, Math.max(0, attempt))));

function syncDeps(deps = {}) {
  return {
    ensureSession: deps.ensureSession || ensureSession,
    selectRows: deps.selectRows || selectRows,
    insertRows: deps.insertRows || insertRows,
    updateRows: deps.updateRows || updateRows,
    deleteRows: deps.deleteRows || deleteRows,
    rest: deps.rest || rest,
    uploadMedia: deps.uploadMedia || uploadMedia,
    randomUUID: deps.randomUUID
      || (() => globalThis.crypto?.randomUUID?.()
        || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
          const r = Math.random() * 16 | 0;
          return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
        })),
  };
}

function attachSyncProgress(err, confirmed, target) {
  if (err && typeof err === 'object') {
    err.confirmedSnapshot = clone(confirmed);
    err.targetSnapshot = clone(target);
    err.pendingSync = true;
  }
  return err;
}

const normalizeCompare = value => {
  if (typeof value === 'string' && /^\d{2}:\d{2}:\d{2}$/.test(value)) {
    return value.slice(0, 5);
  }
  return value;
};

function rowMatchesDesired(row, desired) {
  return Object.entries(desired).every(([key, value]) => {
    if (key === 'visibility' && row.visibility && value) {
      return Object.entries(value).every(([k, v]) => row.visibility[k] === v);
    }
    return same(normalizeCompare(row[key]), normalizeCompare(value));
  });
}

async function fetchRow(deps, table, id, session) {
  const rows = await deps.selectRows(table,
    `select=*&id=eq.${encodeURIComponent(id)}&limit=1`, session);
  return arr(rows)[0] || null;
}

async function updateConditional(deps, {
  table, collection, id, row, expectedUpdatedAt, session,
}) {
  const query = `id=eq.${encodeURIComponent(id)}`
    + (expectedUpdatedAt
      ? `&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}` : '');
  const rows = await deps.updateRows(table, query, row, session);
  if (Array.isArray(rows) && rows.length === 1) return rows[0];
  const current = await fetchRow(deps, table, id, session);
  if (!current) throw new SyncConflictError(collection, id);
  // Resposta perdida depois de gravar: a linha ja esta como desejado.
  if (rowMatchesDesired(current, row)) return current;
  if (expectedUpdatedAt && current.updated_at !== expectedUpdatedAt) {
    throw new SyncConflictError(collection, id);
  }
  throw new Error('O banco não confirmou a gravação. Nada foi salvo, tente de novo.');
}

async function insertOrVerify(deps, {
  table, collection, id, row, session,
}) {
  try {
    const rows = await deps.insertRows(table, [{ id, ...row }], session);
    if (Array.isArray(rows) && rows[0]) return rows[0];
    throw new Error('O banco não confirmou a gravação. Nada foi salvo, tente de novo.');
  } catch (err) {
    const duplicate = err?.code === '23505'
      || /duplicate key|already exists|unique/i.test(err?.message || '');
    if (!duplicate) throw err;
    const current = await fetchRow(deps, table, id, session);
    if (!current || (row.shop_id && current.shop_id !== row.shop_id)) throw err;
    if (rowMatchesDesired(current, row)) return current;
    // Mesmo UUID predeterminedo e edicao mais nova na fila: atualiza
    // condicionado a versao encontrada, sem duplicar.
    return updateConditional(deps, {
      table, collection, id, row,
      expectedUpdatedAt: current.updated_at || null, session,
    });
  }
}

async function deleteConditional(deps, {
  table, collection, id, expectedUpdatedAt, session,
}) {
  const query = `id=eq.${encodeURIComponent(id)}`
    + (expectedUpdatedAt
      ? `&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}` : '');
  const rows = await deps.deleteRows(table, query, session);
  if (Array.isArray(rows) && rows.length === 1) return true;
  const current = await fetchRow(deps, table, id, session);
  if (!current) return true; // ja apagado numa tentativa anterior
  if (expectedUpdatedAt && current.updated_at !== expectedUpdatedAt) {
    throw new SyncConflictError(collection, id);
  }
  throw new Error('O banco não confirmou a exclusão. Nada foi apagado, tente de novo.');
}

// Foto/video escolhido no aparelho chega como data URL: sobe para o
// bucket da empresa e grava a URL publica (o banco recusa host estranho
// e base64). URL ja publica passa direto.
async function resolveMedia(deps, session, shopId, value) {
  const v = str(value);
  const m = v.match(/^data:([^;]+);base64,(.+)$/s);
  if (!m) return v;
  const [, type, b64] = m;
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  return deps.uploadMedia(session, shopId, new Blob([bytes], { type }), ext);
}

async function resolveItemMedia(deps, session, item) {
  const shopId = item.shopId;
  for (const field of ['coverImage', 'logoImage', 'backgroundImage', 'imageUrl']) {
    if (item[field] !== undefined) {
      item[field] = await resolveMedia(deps, session, shopId || item.id, item[field]);
    }
  }
  if (Array.isArray(item.banners)) {
    for (const b of item.banners) {
      b.image = await resolveMedia(deps, session, shopId || item.id, b.image);
    }
  }
  if (Array.isArray(item.photos)) {
    item.photos = await Promise.all(
      item.photos.map(p => resolveMedia(deps, session, shopId, p)));
    if (item.photoUrl !== undefined) item.photoUrl = item.photos[0] || '';
  }
  if (item.videoUrl) {
    item.videoUrl = await resolveMedia(deps, session, shopId, item.videoUrl);
  }
}

function remapId(db, oldId, newId) {
  for (const key of Object.keys(db)) {
    if (!Array.isArray(db[key])) continue;
    for (const item of db[key]) {
      if (!item || typeof item !== 'object') continue;
      for (const field of ['id', 'shopId', 'barberId', 'serviceId',
        'clientId', 'planId', 'promoId']) {
        if (item[field] === oldId) item[field] = newId;
      }
    }
  }
}

function upsertConfirmed(confirmed, collection, item) {
  confirmed[collection] = arr(confirmed[collection]);
  const at = confirmed[collection].findIndex(x => x.id === item.id);
  const copy = clone(item);
  if (at >= 0) confirmed[collection][at] = copy;
  else confirmed[collection].push(copy);
}

function removeConfirmed(confirmed, collection, id) {
  confirmed[collection] = arr(confirmed[collection])
    .filter(x => x.id !== id);
}

function propagateConfirmedToLive(liveDb, collection, targetItem, serverRow) {
  const live = arr(liveDb[collection]).find(x => x.id === targetItem.id);
  if (live && serverRow?.updated_at) live.updatedAt = serverRow.updated_at;
  if (live && collection === 'shops' && serverRow?.visibility) {
    // Nao sobrescreve edicao nova da tela; so registra a versao.
    live.updatedAt = serverRow.updated_at || live.updatedAt;
  }
}

async function syncCollection(ctx, key) {
  const { deps, session, liveDb, target, confirmed, base } = ctx;
  const cfg = COLLECTIONS[key];
  const before = new Map(arr(base[key]).map(x => [x.id, x]));
  const targetIds = new Set();
  for (const item of arr(target[key])) {
    const originalMedia = clone(item);
    await resolveItemMedia(deps, session, item);
    // URL resolvida volta para a tela somente se ela ainda mostra o
    // mesmo data URL; edicao mais nova nao e sobrescrita.
    const live = arr(liveDb[key]).find(x => x.id === item.id);
    if (live) {
      for (const field of ['coverImage', 'logoImage', 'backgroundImage',
        'photoUrl', 'videoUrl', 'imageUrl']) {
        if (live[field] === originalMedia[field]) live[field] = item[field];
      }
      if (same(live.photos, originalMedia.photos)) live.photos = clone(item.photos);
      if (same(live.banners, originalMedia.banners)) live.banners = clone(item.banners);
    }
    const row = cfg.toRow(item);
    targetIds.add(item.id);
    const old = before.get(item.id);
    if (old) {
      if (!same(cfg.toRow(old), row)) {
        const saved = await updateConditional(deps, {
          table: cfg.table, collection: key, id: item.id, row,
          expectedUpdatedAt: old.updatedAt || null, session,
        });
        item.updatedAt = saved.updated_at || item.updatedAt || null;
        propagateConfirmedToLive(liveDb, key, item, saved);
      }
      upsertConfirmed(confirmed, key, item);
    } else {
      const saved = await insertOrVerify(deps, {
        table: cfg.table, collection: key, id: item.id, row, session,
      });
      item.updatedAt = saved.updated_at || item.updatedAt || null;
      if (saved.created_at && !item.createdAt) item.createdAt = saved.created_at;
      propagateConfirmedToLive(liveDb, key, item, saved);
      upsertConfirmed(confirmed, key, item);
    }
  }
  for (const old of arr(base[key])) {
    if (!targetIds.has(old.id)) {
      await deleteConditional(deps, {
        table: cfg.table, collection: key, id: old.id,
        expectedUpdatedAt: old.updatedAt || null, session,
      });
      removeConfirmed(confirmed, key, old.id);
    }
  }
}

function prepareTargetIds(deps, liveDb, target, base) {
  for (const key of Object.keys(COLLECTIONS)) {
    for (const item of arr(target[key])) {
      if (!isUuid(item.id)) {
        const oldId = item.id;
        item.id = deps.randomUUID();
        remapId(target, oldId, item.id);
        remapId(liveDb, oldId, item.id);
      }
    }
  }
  for (const entry of arr(target.auditLog)) {
    if (!isUuid(entry.id)
      && !arr(base.auditLog).some(x => x.id === entry.id)) {
      const oldId = entry.id;
      entry.id = deps.randomUUID();
      const live = arr(liveDb.auditLog).find(x => x.id === oldId);
      if (live) live.id = entry.id;
    }
  }
}

export function hasPendingSync(db, snap) {
  if (!snap) return true;
  const target = snapshotDb(db);
  const baseShop = arr(snap.shops)[0];
  const shop = arr(target.shops)[0];
  if (shop && (!baseShop || !same(shopToRow(baseShop), shopToRow(shop)))) {
    return true;
  }
  for (const key of Object.keys(COLLECTIONS)) {
    const cfg = COLLECTIONS[key];
    const before = new Map(arr(snap[key]).map(x => [x.id, x]));
    if (arr(target[key]).length !== arr(snap[key]).length) return true;
    for (const item of arr(target[key])) {
      const old = before.get(item.id);
      if (!old || !same(cfg.toRow(old), cfg.toRow(item))) return true;
    }
  }
  const beforeHours = new Map(arr(snap.hours).map(h => [h.weekday, h]));
  for (const h of arr(target.hours)) {
    const old = beforeHours.get(h.weekday);
    if (!old || old.open !== h.open || old.close !== h.close) return true;
  }
  for (const key of ['appointments', 'orders']) {
    const before = new Map(arr(snap[key]).map(x => [x.id, x]));
    for (const item of arr(target[key])) {
      const old = before.get(item.id);
      if (old && old.status !== item.status) return true;
    }
  }
  return false;
}

// Fila persistente da tela: base confirmada + alvo pendente. Guardar
// so no aparelho do dono, por empresa/usuario; nunca dado de outra
// empresa. A tela limpa a fila somente apos confirmacao completa.
export function serializePendingSync({ shopId, userId, base, target }) {
  return JSON.stringify({
    version: 1, shopId, userId, queuedAt: new Date().toISOString(),
    base: clone(base), target: clone(target),
  });
}

export function parsePendingSync(raw, { shopId, userId } = {}) {
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || data.version !== 1 || !data.base || !data.target) return null;
    if (shopId && data.shopId !== shopId) return null;
    if (userId && data.userId !== userId) return null;
    return data;
  } catch { return null; }
}

// Reaplica a fila sobre a leitura fresca sem apagar item novo que
// outra tela criou: upsert do alvo, remocao so do que estava na base
// e foi excluido na fila. updatedAt da base preserva o conflito.
export function mergePendingSync(db, pending) {
  if (!pending?.base || !pending?.target) return db;
  const { base, target } = pending;
  for (const shop of arr(target.shops)) {
    const at = db.shops.findIndex(s => s.id === shop.id);
    if (at >= 0) db.shops[at] = clone(shop);
    else db.shops.push(clone(shop));
  }
  const collections = [...Object.keys(COLLECTIONS),
    'appointments', 'orders'];
  for (const key of collections) {
    const targetIds = new Set(arr(target[key]).map(x => x.id));
    for (const old of arr(base[key])) {
      if (!targetIds.has(old.id)) {
        db[key] = arr(db[key]).filter(x => x.id !== old.id);
      }
    }
    for (const item of arr(target[key])) {
      const at = arr(db[key]).findIndex(x => x.id === item.id);
      if (at >= 0) db[key][at] = clone(item);
      else db[key].push(clone(item));
    }
  }
  if (arr(target.hours).length) db.hours = clone(target.hours);
  for (const entry of arr(target.auditLog)) {
    if (!arr(db.auditLog).some(x => x.id === entry.id)) {
      db.auditLog.push(clone(entry));
    }
  }
  return db;
}

export async function syncRealOwner(db, snap, depsInput = {}) {
  const deps = syncDeps(depsInput);
  const session = depsInput.session
    || await deps.ensureSession(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  const base = clone(snap);
  const target = snapshotDb(db);
  const confirmed = clone(base);
  prepareTargetIds(deps, db, target, base);
  const ctx = { deps, session, liveDb: db, target, confirmed, base };
  try {
    const shop = target.shops[0];
    const originalShop = clone(shop);
    await resolveItemMedia(deps, session, shop);
    const liveShop = db.shops.find(s => s.id === shop.id);
    if (liveShop) {
      for (const field of ['coverImage', 'logoImage', 'backgroundImage']) {
        if (liveShop[field] === originalShop[field]) liveShop[field] = shop[field];
      }
      if (same(liveShop.banners, originalShop.banners)) {
        liveShop.banners = clone(shop.banners);
      }
    }
    const beforeShop = arr(base.shops).find(s => s.id === shop.id);
    if (!beforeShop || !same(shopToRow(beforeShop), shopToRow(shop))) {
      const saved = await updateConditional(deps, {
        table: 'shops', collection: 'shops', id: shop.id,
        row: shopToRow(shop),
        expectedUpdatedAt: beforeShop?.updatedAt || null, session,
      });
      shop.updatedAt = saved.updated_at || shop.updatedAt || null;
      if (liveShop && saved.updated_at) liveShop.updatedAt = saved.updated_at;
    }
    upsertConfirmed(confirmed, 'shops', shop);
    for (const key of ['barbers', 'clients', 'clubPlans', 'services',
      'products', 'promoCodes', 'blocks', 'subscriptions']) {
      await syncCollection(ctx, key);
    }
    // Horarios condicionados a versao lida.
    const beforeHours = new Map(arr(base.hours).map(h => [h.weekday, h]));
    confirmed.hours = clone(base.hours);
    for (const h of arr(target.hours)) {
      const old = beforeHours.get(h.weekday);
      if (!old || old.open !== h.open || old.close !== h.close) {
        const row = {
          shop_id: shop.id, weekday: h.weekday, open: h.open, close: h.close,
        };
        let saved;
        if (old) {
          const query = `shop_id=eq.${encodeURIComponent(shop.id)}`
            + `&weekday=eq.${h.weekday}`
            + (old.updatedAt
              ? `&updated_at=eq.${encodeURIComponent(old.updatedAt)}` : '');
          const rows = await deps.updateRows('hours', query, row, session);
          if (Array.isArray(rows) && rows.length === 1) saved = rows[0];
          else {
            const currentRows = await deps.selectRows('hours',
              `select=*&shop_id=eq.${encodeURIComponent(shop.id)}&weekday=eq.${h.weekday}&limit=1`,
              session);
            const current = arr(currentRows)[0];
            if (!current) throw new SyncConflictError('hours', h.weekday);
            if (hhmm(current.open) === h.open && hhmm(current.close) === h.close) {
              saved = current;
            } else if (old.updatedAt && current.updated_at !== old.updatedAt) {
              throw new SyncConflictError('hours', h.weekday);
            } else {
              throw new Error('O banco não confirmou a gravação. Nada foi salvo, tente de novo.');
            }
          }
        } else {
          try {
            const rows = await deps.insertRows('hours', [row], session);
            saved = arr(rows)[0];
          } catch (err) {
            if (!/duplicate|unique/i.test(err?.message || '')) throw err;
            const currentRows = await deps.selectRows('hours',
              `select=*&shop_id=eq.${encodeURIComponent(shop.id)}&weekday=eq.${h.weekday}&limit=1`,
              session);
            const current = arr(currentRows)[0];
            if (!current) throw err;
            const rows = await deps.updateRows('hours',
              `shop_id=eq.${encodeURIComponent(shop.id)}&weekday=eq.${h.weekday}`
                + (current.updated_at
                  ? `&updated_at=eq.${encodeURIComponent(current.updated_at)}` : ''),
              row, session);
            saved = arr(rows)[0];
          }
        }
        if (!saved) {
          throw new Error('O banco não confirmou a gravação. Nada foi salvo, tente de novo.');
        }
        h.updatedAt = saved.updated_at || h.updatedAt || null;
        const liveHour = arr(db.hours).find(x => x.weekday === h.weekday);
        if (liveHour && saved.updated_at) liveHour.updatedAt = saved.updated_at;
      }
      const at = confirmed.hours.findIndex(x => x.weekday === h.weekday);
      if (at >= 0) confirmed.hours[at] = clone(h);
      else confirmed.hours.push(clone(h));
    }
    for (const key of ['appointments', 'orders']) {
      for (const item of arr(target[key])) {
        const old = arr(base[key]).find(x => x.id === item.id);
        if (old && old.status !== item.status && isUuid(item.id)) {
          const saved = await updateConditional(deps, {
            table: key, collection: key, id: item.id,
            row: { status: item.status },
            expectedUpdatedAt: old.updatedAt || null, session,
          });
          item.updatedAt = saved.updated_at || item.updatedAt || null;
          propagateConfirmedToLive(db, key, item, saved);
        }
        if (old) upsertConfirmed(confirmed, key, item);
      }
    }
    confirmed.auditLog = clone(base.auditLog);
    return confirmed;
  } catch (err) {
    throw attachSyncProgress(err, confirmed, target);
  }
}

export async function syncRealMaster(db, snap, depsInput = {}) {
  const deps = syncDeps(depsInput);
  const session = depsInput.session
    || await deps.ensureSession(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  const base = clone(snap);
  const target = snapshotDb(db);
  const confirmed = clone(base);
  prepareTargetIds(deps, db, target, base);
  try {
    for (const shop of target.shops) {
      if (!isUuid(shop.id)) continue;
      const before = arr(base.shops).find(s => s.id === shop.id);
      if (before && !same(shopToRow(before, { master: true }),
        shopToRow(shop, { master: true }))) {
        const saved = await updateConditional(deps, {
          table: 'shops', collection: 'shops', id: shop.id,
          row: shopToRow(shop, { master: true }),
          expectedUpdatedAt: before.updatedAt || null, session,
        });
        shop.updatedAt = saved.updated_at || shop.updatedAt || null;
        propagateConfirmedToLive(db, 'shops', shop, saved);
      }
      if (before) upsertConfirmed(confirmed, 'shops', shop);
    }
    const known = new Set(arr(base.auditLog).map(a => a.id));
    confirmed.auditLog = clone(base.auditLog);
    for (const entry of arr(target.auditLog)) {
      if (known.has(entry.id)) continue;
      const saved = await insertOrVerify(deps, {
        table: 'audit_log', collection: 'auditLog', id: entry.id,
        row: {
          actor_id: session.user.id, action: entry.action,
          shop_id: isUuid(entry.shopId) ? entry.shopId : null,
          details: entry.details || '',
        },
        session,
      });
      entry.createdAt = saved.created_at || entry.createdAt;
      entry.at = entry.createdAt;
      upsertConfirmed(confirmed, 'auditLog', entry);
    }
    return confirmed;
  } catch (err) {
    throw attachSyncProgress(err, confirmed, target);
  }
}

// ---------- Cliente final real (vitrine) ----------
export async function realCustomer() {
  const session = await ensureSession(CUSTOMER_SESSION_KEY);
  if (!session) return null;
  const role = await myProfile(session).catch(() => null);
  if (!['customer', 'professional'].includes(role)) return null;
  const rows = await selectRows('customer_profiles',
    `select=name,phone&user_id=eq.${session.user.id}`, session);
  return {
    session,
    profile: {
      id: session.user.id, email: session.user.email,
      name: rows[0]?.name || '', phone: rows[0]?.phone || '',
    },
  };
}

export async function realLinkCustomerToShop(shopId, source = 'vitrine', deps = {}) {
  if (!shopId) return false;
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(CUSTOMER_SESSION_KEY);
  if (!session) return false;
  await (deps.rpc || rpc)('link_customer_to_shop',
    { p_shop: shopId, p_source: source }, session);
  return true;
}
const linkQuietly = (shopId, source) =>
  realLinkCustomerToShop(shopId, source).catch(() => false);
export async function realCustomerRegister({ name, phone, email, password, cpf, captchaToken, shopId }) {
  const cpfCheck = validateOptionalCpf(cpf);
  if (!cpfCheck.ok) return { ok: false, error: cpfCheck.error };
  const { session, needsEmailConfirm } = await signUpCustomer(
    email, password, { name, phone, cpf: cpfCheck.cpf, captchaToken });
  if (needsEmailConfirm) {
    // Conta criada aguardando confirmacao nao e erro: kind 'info'
    // pinta a caixa de verde/neutro na tela (prints 16/12/2026).
    // Continua ok:false porque a pessoa ainda nao esta logada.
    return {
      ok: false,
      kind: 'info',
      error: 'Conta criada. Confirme seu e-mail pelo link que enviamos e depois toque em “Já tenho conta” para finalizar.',
    };
  }
  await linkQuietly(shopId, 'cadastro');
  const me = await realCustomer();
  return { ok: true, token: REAL_CUSTOMER_TOKEN, customer: me?.profile };
}

export async function realCustomerLogin(email, password, captchaToken = '', shopId = null) {
  await signIn(CUSTOMER_SESSION_KEY, email, password, captchaToken);
  const me = await realCustomer();
  if (!me) {
    await signOut(CUSTOMER_SESSION_KEY);
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }
  await linkQuietly(shopId, 'login');
  return { ok: true, token: REAL_CUSTOMER_TOKEN, customer: me.profile };
}


export const customerProfileIncomplete = profile => !profile
  || !String(profile.name || '').trim() || profile.name === 'Cliente'
  || String(profile.phone || '').replace(/\D/g, '').length < 10
  || /^0+$/.test(String(profile.phone || '').replace(/\D/g, ''));
export function realCustomerGoogleUrl(redirectTo) { return googleOAuthUrl(redirectTo); }
export async function realCaptureGoogleReturn(hash, search, shopId = null) {
  const { session, error } = await captureOAuthCustomerSession(hash, search);
  if (error || !session) return { ok: false, error };
  const me = await realCustomer();
  if (!me) { await signOut(CUSTOMER_SESSION_KEY);
    return { ok: false, error: 'Esta conta não é de cliente. Entre com outra conta Google.' }; }
  // Nome do Google completa perfil generico criado pelo trigger.
  if ((me.profile.name === 'Cliente' || !me.profile.name) && session.user.name) {
    await updateRows('customer_profiles', `user_id=eq.${session.user.id}`,
      { name: String(session.user.name).slice(0, 80) }, session).catch(() => null);
    me.profile.name = session.user.name;
  }
  await linkQuietly(shopId, 'google');
  return { ok: true, token: REAL_CUSTOMER_TOKEN, customer: me.profile,
    needsProfile: customerProfileIncomplete(me.profile) };
}
export async function realCompleteCustomerProfile({ name, phone }) {
  const session = await ensureSession(CUSTOMER_SESSION_KEY);
  if (!session) return { ok: false, error: 'Sua sessão expirou. Entre de novo.' };
  const cleanName = String(name || '').trim().slice(0, 80);
  const cleanPhone = String(phone || '').trim().slice(0, 30);
  if (cleanName.length < 2) return { ok: false, error: 'Digite seu nome.' };
  if (cleanPhone.replace(/\D/g, '').length < 10)
    return { ok: false, error: 'Digite seu WhatsApp com DDD.' };
  const rows = await updateRows('customer_profiles',
    `user_id=eq.${session.user.id}`, { name: cleanName, phone: cleanPhone }, session);
  if (!rows?.length) {
    await insertRows('customer_profiles',
      [{ user_id: session.user.id, name: cleanName, phone: cleanPhone }], session);
  }
  const me = await realCustomer();
  return { ok: true, token: REAL_CUSTOMER_TOKEN, customer: me?.profile,
    needsProfile: customerProfileIncomplete(me?.profile) };
}

export async function realCustomerLogout() {
  await signOut(CUSTOMER_SESSION_KEY);
}

// Ver CPF completo: RPC separada no banco exige dono/master logado,
// duas etapas satisfeitas (AAL2), registra auditoria sem o CPF e tem
// limite por hora. A tela ainda pede digitar CONFIRMAR antes daqui.
export async function realRevealCustomerCpf(shopId, customerUserId) {
  const session = await ensureSession(COMPANY_SESSION_KEY);
  if (!session) throw new Error('sem permissao');
  const cpf = await rpc('reveal_customer_cpf',
    { p_shop: shopId, p_customer: customerUserId }, session);
  return { cpf: String(cpf || '') };
}

export async function realAvailability(shopId, barberId, serviceId, dateISO) {
  const rows = await rpc('public_availability', {
    p_shop: shopId, p_barber: barberId, p_service: serviceId, p_date: dateISO,
  });
  return arr(rows).map(r => hhmm(r.slot || r)).filter(Boolean);
}

export async function realPreviewPromo(shopId, code, baseCents) {
  const me = await realCustomer().catch(() => null);
  const rows = await rpc('preview_promo_code', {
    p_shop: shopId, p_code: code, p_base_cents: baseCents,
  }, me?.session || null);
  const row = arr(rows)[0];
  // Previa nova retorna ok/error (recusa generica + freio sem rollback
  // do registro da tentativa). Linha antiga sem ok continua aceita.
  if (row && row.ok === false) {
    throw new Error(row.error
      || 'Esse código não está disponível nesta empresa. Confira se digitou certo.');
  }
  return row ? { code: row.code, discountCents: row.discount_cents } : null;
}

// Quantidade validada aqui, antes do RPC: inteiro de 1 a 10 por item
// (ausente vale 1). Texto/fracionario/zero/negativo/acima de 10 barra
// com mensagem em portugues, sem chegar ao banco e vazar o erro
// tecnico em ingles do cast (bateria 15/12/2026: qty "abc"/1.5).
export const INVALID_QTY_MESSAGE =
  'Quantidade inválida: escolha de 1 a 10 por item e tente de novo.';
export function validatedProductItems(items) {
  return arr(items).map(item => {
    const raw = item?.qty;
    const qty = raw === undefined || raw === null ? 1
      : typeof raw === 'string' && /^\d+$/.test(raw.trim())
        ? Number(raw.trim()) : raw;
    if (!Number.isInteger(qty) || qty < 1 || qty > 10) {
      throw new Error(INVALID_QTY_MESSAGE);
    }
    return {
      product_id: item?.productId || item?.id,
      size: item?.size || '', qty,
    };
  });
}

// Total que vale para Pix/pagamento e o total REGISTRADO no banco,
// nao o total que a tela calculou ao abrir a pagina: preco, codigo
// ou frete podem mudar entre abrir a vitrine e finalizar. Os RPCs
// devolvem so o id, entao logo depois da criacao lemos a linha que o
// banco gravou (RLS: so o proprio cliente le) e devolvemos o total
// dela. Se essa leitura falhar, o pedido/agendamento continua
// registrado: devolvemos o id com totalKnown false e total null,
// para a tela NUNCA cair de volta no valor velho da tela (o Asaas
// confirma ao gerar a cobranca; o Pix espera o total do perfil).
// finalTotalCents null com totalKnown true e servico "Consultar
// valor": nao ha valor fechado para cobrar.
async function recordedRow(deps, table, columns, id, session) {
  try {
    const rows = await (deps.selectRows || selectRows)(table,
      `select=${columns}&id=eq.${encodeURIComponent(id)}`, session);
    return arr(rows)[0] || null;
  } catch { return null; }
}

export async function realBook(
  { shopId, barberId, serviceId, date, time, products, promoCode },
  deps = {},
) {
  const validatedProducts = validatedProductItems(products);
  const me = await (deps.realCustomer || realCustomer)();
  if (!me) throw new Error('Entre ou crie sua conta para finalizar.');
  const id = await (deps.rpc || rpc)('book_appointment', {
    p_shop: shopId, p_barber: barberId, p_service: serviceId,
    p_date: date, p_time: time,
    p_products: validatedProducts,
    p_promo_code: promoCode || null,
  }, me.session);
  const row = await recordedRow(deps, 'appointments',
    'id,subtotal_cents,discount_cents,final_total_cents,status,payment_status',
    id, me.session);
  if (!row) {
    return { id, totalKnown: false, finalTotalCents: null,
      subtotalCents: null, discountCents: null,
      status: '', paymentStatus: '' };
  }
  const appt = appointmentFromRow(row);
  return { id, totalKnown: true, finalTotalCents: appt.finalTotalCents,
    subtotalCents: appt.subtotalCents, discountCents: appt.discountCents,
    status: appt.status, paymentStatus: appt.paymentStatus };
}

export async function realCreateOrder(
  { shopId, items, promoCode, customerName, customerPhone, fulfillment = null },
  deps = {},
) {
  const validatedItems = validatedProductItems(items);
  const me = await (deps.realCustomer || realCustomer)();
  if (!me) throw new Error('Entre ou crie sua conta para finalizar.');
  const key = `kora-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  const id = await (deps.rpc || rpc)('create_catalog_order', {
    p_shop: shopId,
    p_items: validatedItems,
    p_promo_code: promoCode || null,
    p_customer_name: customerName || me.profile.name || '',
    p_customer_phone: customerPhone || me.profile.phone || '',
    p_idempotency_key: key,
    // Retirada/entrega: o banco recalcula o frete da configuracao da
    // loja e valida o endereco; valor de frete da tela nunca entra.
    p_fulfillment_type: fulfillment?.type || '',
    p_delivery_address: fulfillment?.type === 'entrega'
      ? (fulfillment.address || null) : null,
  }, me.session);
  const row = await recordedRow(deps, 'orders',
    'id,subtotal_cents,discount_cents,total_cents,delivery_fee_cents,status,payment_status',
    id, me.session);
  if (!row) {
    return { id, totalKnown: false, totalCents: null,
      subtotalCents: null, discountCents: null, deliveryFeeCents: null,
      status: '', paymentStatus: '' };
  }
  const order = orderFromRow(row);
  return { id, totalKnown: true, totalCents: order.totalCents,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    deliveryFeeCents: order.deliveryFeeCents,
    status: order.status, paymentStatus: order.paymentStatus };
}

export async function realMyAppointments(shopId, { offset = 0, limit = 60 } = {}) {
  const me = await realCustomer();
  if (!me) return [];
  const rows = await selectRows('appointments',
    `select=*&shop_id=eq.${shopId}&customer_user_id=eq.${me.session.user.id}&order=date.desc,time.desc,id.desc&limit=${Math.min(200, Math.max(1, limit))}&offset=${Math.max(0, offset)}`,
    me.session);
  if (!rows.length) return [];
  const products = await selectRows('appointment_products',
    `select=*&appointment_id=in.(${rows.map(r => r.id).join(',')})`, me.session);
  return rows.map(r => appointmentFromRow(
    r, products.filter(p => p.appointment_id === r.id)));
}

export async function realMyOrders(shopId, { offset = 0, limit = 60 } = {}) {
  const me = await realCustomer();
  if (!me) return [];
  const rows = await selectRows('orders',
    `select=*&shop_id=eq.${shopId}&customer_user_id=eq.${me.session.user.id}&order=created_at.desc,id.desc&limit=${Math.min(200, Math.max(1, limit))}&offset=${Math.max(0, offset)}`,
    me.session);
  return rows.map(orderFromRow);
}

export async function realMyPromoUses(shopId, { offset = 0, limit = 60 } = {}) {
  const me = await realCustomer();
  if (!me) return [];
  const rows = await selectRows('promo_uses',
    `select=*&shop_id=eq.${shopId}&customer_user_id=eq.${me.session.user.id}&order=created_at.desc,id.desc&limit=${Math.min(200, Math.max(1, limit))}&offset=${Math.max(0, offset)}`,
    me.session);
  return rows.map(promoUseFromRow);
}

export async function realCancelAppointment(appointmentId) {
  const me = await realCustomer();
  if (!me) throw new Error('Entre na sua conta para cancelar.');
  await rpc('cancel_my_appointment', { p_appointment: appointmentId }, me.session);
}

// Alterar a senha da conta da empresa (Configuracoes do painel do dono).
// Primeiro acesso com senha inicial definida pela Kora: a dona troca
// aqui pela senha so dela. A senha real nunca e exibida na tela.
export async function realChangeOwnerPassword(current, next, confirm, options = {}) {
  return updatePassword(COMPANY_SESSION_KEY, current, next, confirm, options);
}

// ---------- Profissional (17/12/2026) ----------
// Login proprio, sessao separada do dono e do cliente. O dono cria o
// convite; o profissional cria a conta com o mesmo e-mail e aceita.
// A tela nunca recebe configuracao/assinatura: contexto e acoes vem
// de RPC que confere o vinculo ativo na empresa.
export const professionalFromRow = r => ({
  id: r.id, shopId: r.shop_id, userId: r.user_id || null,
  barberId: r.barber_id || null, name: r.name, email: r.email,
  status: r.status, inviteExpiresAt: r.invite_expires_at || null,
  createdAt: r.created_at || null, updatedAt: r.updated_at || null,
});
export const professionalShiftFromRow = r => ({
  id: r.id, shopId: r.shop_id, professionalId: r.professional_id,
  weekday: r.weekday, open: hhmm(r.open), close: hhmm(r.close),
  active: r.active !== false,
});
export function professionalContextFromRow(r) {
  return {
    professionalId: r.professional_id,
    professionalName: r.professional_name || 'Profissional',
    barberId: r.barber_id || null,
    shop: {
      id: r.shop_id, name: r.shop_name, slug: r.shop_slug,
      mode: r.shop_mode === 'catalogo' ? 'catalogo' : 'agenda',
      pixEnabled: r.pix_enabled === true,
      pixKeyType: r.pix_enabled === true ? str(r.pix_key_type) : '',
      pixKey: r.pix_enabled === true ? str(r.pix_key) : '',
      pixReceiverName: r.pix_enabled === true
        ? str(r.pix_receiver_name) : '',
      pixReceiverCity: r.pix_enabled === true
        ? str(r.pix_receiver_city) : '',
      // Contexto do profissional: payment_enabled ja vem efetivo da
      // RPC (liberacao da Kora E alavanca do dono em Sim).
      paymentEnabled: r.payment_enabled === true,
    },
  };
}
export function professionalInviteUrl(token, origin = '') {
  const clean = String(token || '').trim();
  const base = String(origin || '').replace(/\/+$/, '');
  return `${base}/profissional?convite=${encodeURIComponent(clean)}`;
}

async function professionalSession(deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(
      PROFESSIONAL_SESSION_KEY);
  if (!session) throw new Error('Sua sessão expirou. Entre de novo.');
  return session;
}

export async function realProfessionalLogin(email, password,
  captchaToken = '', deps = {}) {
  const session = await (deps.signIn || signIn)(
    PROFESSIONAL_SESSION_KEY, email, password, captchaToken);
  let mfa;
  try {
    mfa = await (deps.mfaStatus || mfaStatus)(PROFESSIONAL_SESSION_KEY);
  } catch (err) {
    await (deps.signOut || signOut)(PROFESSIONAL_SESSION_KEY);
    throw err;
  }
  return { session, needsMfa: mfa.needsMfa, mfaFactorId: mfa.factorId };
}
export async function realProfessionalRegister(
  { name, email, password, captchaToken = '', emailRedirectTo = '' },
  deps = {}) {
  return (deps.signUpCustomer || signUpCustomer)(email, password, {
    name, captchaToken, sessionKey: PROFESSIONAL_SESSION_KEY,
    emailRedirectTo,
  });
}
export const realProfessionalVerifyMfa = (factorId, code) =>
  verifyMfa(PROFESSIONAL_SESSION_KEY, factorId, code);
export async function realProfessionalLogout(deps = {}) {
  await (deps.signOut || signOut)(PROFESSIONAL_SESSION_KEY);
}
export async function realAcceptProfessionalInvite(token, deps = {}) {
  const session = await professionalSession(deps);
  const rows = arr(await (deps.rpc || rpc)(
    'accept_professional_invite', { p_token: String(token || '').trim() },
    session));
  return rows[0] || null;
}

const PROFESSIONAL_COLLECTIONS = [
  'barbers', 'services', 'products', 'hours', 'blocks',
  'clients', 'appointments', 'orders',
];
export async function loadRealProfessional(shopId = '', deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(
      PROFESSIONAL_SESSION_KEY);
  if (!session) return null;
  const mfa = await (deps.mfaStatus || mfaStatus)(
    PROFESSIONAL_SESSION_KEY);
  if (mfa.needsMfa) {
    return { session, needsMfa: true, mfaFactorId: mfa.factorId,
      contexts: [], context: null, db: null };
  }
  const rows = arr(await (deps.rpc || rpc)(
    'professional_context', {}, session));
  const contexts = rows.map(professionalContextFromRow);
  const context = contexts.find(c => c.shop.id === shopId) || contexts[0]
    || null;
  if (!context) return { session, contexts, context: null, db: null };
  const db = emptyDb();
  db.shops = [context.shop];
  db.users = [{ id: session.user.id, email: session.user.email,
    role: 'professional' }];
  await Promise.all(PROFESSIONAL_COLLECTIONS.map(async collection => {
    const page = await fetchCollectionPage(
      session, context.shop.id, collection, { limit: 200 }, deps);
    db[collection] = page.items;
    setPageMeta(db, context.shop.id, collection, page);
  }));
  // Agenda: próximos dias primeiro (a página padrão vem do futuro mais
  // longe para trás e o dia de hoje podia ficar fora dos 200).
  const since = new Date(Date.now() - 30 * 86400000)
    .toISOString().slice(0, 10);
  const upcoming = await (deps.selectRows || selectRows)('appointments',
    `select=*&shop_id=eq.${context.shop.id}&date=gte.${since}`
    + '&order=date.asc,time.asc&limit=200', session)
    .then(rows => arr(rows).map(r => rowToLocal('appointments', r)))
    .catch(() => []);
  const apptById = new Map(db.appointments.map(a => [a.id, a]));
  for (const a of upcoming) apptById.set(a.id, a);
  db.appointments = [...apptById.values()];
  // Retirada pendente antiga nunca some da lista.
  const pickups = await (deps.selectRows || selectRows)('orders',
    `select=*&shop_id=eq.${context.shop.id}&fulfillment_type=eq.retirada`
    + '&status=neq.entregue&order=created_at.asc&limit=200', session)
    .then(rows => arr(rows).map(r => rowToLocal('orders', r)))
    .catch(() => []);
  const orderById = new Map(db.orders.map(o => [o.id, o]));
  for (const o of pickups) orderById.set(o.id, o);
  db.orders = [...orderById.values()];
  db.appointments = await enrichAppointments(
    db, session, db.appointments, deps);
  const shiftRows = arr(await (deps.selectRows || selectRows)(
    'professional_shifts',
    `select=*&professional_id=eq.${context.professionalId}`
      + '&order=weekday.asc', session));
  db.professionalShifts = shiftRows.map(professionalShiftFromRow);
  return { session, contexts, context, db };
}

export async function professionalRegisterClient(shopId, client, deps = {}) {
  const session = await professionalSession(deps);
  return (deps.rpc || rpc)('professional_register_client', {
    p_shop: shopId,
    p_name: String(client?.name || '').trim(),
    p_email: String(client?.email || '').trim(),
    p_phone: String(client?.phone || '').trim(),
    p_cpf: String(client?.cpf || '').replace(/\D/g, ''),
    p_address: client?.address || null,
  }, session);
}
export async function professionalSetProductStock(
  shopId, productId, qty, deps = {}) {
  const session = await professionalSession(deps);
  const rows = arr(await (deps.rpc || rpc)(
    'professional_set_product_stock', {
      p_shop: shopId, p_product: productId,
      p_qty: qty === null || qty === '' ? null : Number(qty),
    }, session));
  return rows[0] || null;
}
export async function professionalBookAppointment(shopId, booking, deps = {}) {
  const session = await professionalSession(deps);
  return (deps.rpc || rpc)('professional_book_appointment', {
    p_shop: shopId, p_client: booking.clientId,
    p_barber: booking.barberId, p_service: booking.serviceId,
    p_date: booking.date, p_time: booking.time,
    p_products: validatedProductItems(booking.products || []),
  }, session);
}
export async function professionalCancelAppointment(
  shopId, appointmentId, deps = {}) {
  const session = await professionalSession(deps);
  return (deps.rpc || rpc)('professional_cancel_appointment', {
    p_shop: shopId, p_appointment: appointmentId,
  }, session);
}
export async function professionalConfirmPickup(shopId, orderId, deps = {}) {
  const session = await professionalSession(deps);
  return (deps.rpc || rpc)('professional_confirm_pickup', {
    p_shop: shopId, p_order: orderId,
  }, session);
}

// Dono: listar/criar convite/desativar e montar escala, sempre com a
// sessao da empresa. Token limpo so volta na criacao do convite.
async function ownerSession(deps = {}) {
  const session = deps.session
    || await (deps.ensureSession || ensureSession)(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sua sessão expirou. Entre de novo.');
  return session;
}
export async function ownerListProfessionals(shopId, deps = {}) {
  const session = await ownerSession(deps);
  const [people, shifts] = await Promise.all([
    (deps.selectRows || selectRows)('shop_professionals',
      `select=id,shop_id,user_id,barber_id,name,email,status,`
        + `invite_expires_at,created_at,updated_at`
        + `&shop_id=eq.${shopId}&order=name.asc,id.asc`, session),
    (deps.selectRows || selectRows)('professional_shifts',
      `select=*&shop_id=eq.${shopId}&order=weekday.asc`, session),
  ]);
  return {
    professionals: arr(people).map(professionalFromRow),
    shifts: arr(shifts).map(professionalShiftFromRow),
  };
}
export async function ownerCreateProfessionalInvite(
  shopId, { name, email, barberId = null }, deps = {}) {
  const session = await ownerSession(deps);
  const rows = arr(await (deps.rpc || rpc)(
    'owner_create_professional_invite', {
      p_shop: shopId, p_name: String(name || '').trim(),
      p_email: String(email || '').trim(),
      p_barber: barberId || null,
    }, session));
  const row = rows[0] || {};
  return {
    id: row.professional_id, name: row.name, email: row.email,
    status: row.status, inviteToken: row.invite_token || '',
    inviteExpiresAt: row.invite_expires_at || null,
  };
}
export async function ownerSetProfessionalStatus(
  shopId, professionalId, status, deps = {}) {
  if (!['active', 'disabled'].includes(status)) {
    throw new Error('Status de profissional inválido.');
  }
  const session = await ownerSession(deps);
  const rows = arr(await (deps.updateRows || updateRows)(
    'shop_professionals',
    `id=eq.${professionalId}&shop_id=eq.${shopId}`,
    { status, updated_at: new Date().toISOString() }, session));
  if (!rows.length) throw new Error('Profissional não encontrado.');
  return professionalFromRow(rows[0]);
}
export async function ownerCancelProfessionalInvite(
  shopId, professionalId, deps = {}) {
  const session = await ownerSession(deps);
  return (deps.rpc || rpc)('owner_cancel_professional_invite', {
    p_shop: shopId, p_professional: professionalId,
  }, session);
}
export async function ownerSaveProfessionalShift(
  shopId, { professionalId, weekday, open, close }, deps = {}) {
  const session = await ownerSession(deps);
  const existing = arr(await (deps.selectRows || selectRows)(
    'professional_shifts',
    `select=id&professional_id=eq.${professionalId}`
      + `&weekday=eq.${Number(weekday)}`, session));
  const patch = {
    shop_id: shopId, professional_id: professionalId,
    weekday: Number(weekday),
    open: open || null, close: close || null,
    active: Boolean(open && close),
    updated_at: new Date().toISOString(),
  };
  const rows = existing.length
    ? arr(await (deps.updateRows || updateRows)(
      'professional_shifts', `id=eq.${existing[0].id}`, patch, session))
    : arr(await (deps.insertRows || insertRows)(
      'professional_shifts', [patch], session));
  return rows[0] ? professionalShiftFromRow(rows[0]) : null;
}

export { friendlyError };
