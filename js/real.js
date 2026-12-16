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
  COMPANY_SESSION_KEY, CUSTOMER_SESSION_KEY, ensureSession, signIn,
  signUpCustomer, signOut, selectRows, insertRows, updateRows,
  deleteRows, rpc, uploadMedia, isUuid, friendlyError, updatePassword,
  mfaStatus, enrollMfa, verifyMfa, unenrollMfa,
} from './supabase.js?v=20261216j';
import { validateOptionalCpf, normalizePriceFields, formatBRL } from './core.js?v=20261216j';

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
    carouselPosition: row.carousel_position || 'topo',
    banners: arr(row.banners),
    units: arr(row.units),
    customTextTitle: str(row.custom_text_title),
    customText: str(row.custom_text),
    visibility: row.visibility && typeof row.visibility === 'object'
      ? row.visibility : {},
    active: publicView ? true : row.active !== false,
    ownerId: row.owner_id || '',
    createdAt: row.created_at || null,
    subscription: publicView
      ? { status: 'ativa', plan: '', trialEndsAt: null, dueAt: null, monthlyCents: 0 }
      : {
          status: row.subscription_status || 'ativa',
          plan: row.subscription_plan || '',
          trialEndsAt: row.trial_ends_at || null,
          dueAt: row.subscription_due_at || null,
          monthlyCents: row.subscription_monthly_cents ?? 11990,
        },
  };
}

export const barberFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name, active: r.active !== false,
});

export const serviceFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name,
  durationMin: r.duration_min,
  ...normalizePriceFields({ priceCents: r.price_cents ?? null,
    priceFrom: r.price_from === true,
    priceLabel: r.price_cents == null ? r.price_label : undefined }),
  description: str(r.description),
  photos: arr(r.photos), videoUrl: str(r.video_url),
  active: r.active !== false,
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
  createdAt: r.created_at || null,
});

export const hourFromRow = r => ({
  shopId: r.shop_id, weekday: r.weekday,
  open: hhmm(r.open), close: hhmm(r.close),
});

export const blockFromRow = r => ({
  id: r.id, shopId: r.shop_id, barberId: r.barber_id || null,
  date: r.date, from: hhmm(r.from_time), to: hhmm(r.to_time),
});

export const clientFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name, phone: r.phone,
  notes: str(r.notes), customerAccountId: r.customer_user_id || null,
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
    createdAt: r.created_at || null,
  };
}

export const clubPlanFromRow = r => ({
  id: r.id, shopId: r.shop_id, name: r.name,
  description: str(r.description),
  ...normalizePriceFields({ priceCents: r.price_cents ?? null,
    priceFrom: r.price_from === true,
    priceLabel: r.price_cents == null ? r.price_label : undefined }),
  active: r.active !== false,
});

export const subscriptionFromRow = r => ({
  id: r.id, shopId: r.shop_id, planId: r.plan_id, clientId: r.client_id,
  status: r.status, notes: str(r.notes), createdAt: r.created_at || null,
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
  status: r.status,
  paymentStatus: r.payment_status || 'pendente',
  shippedAt: r.shipped_at || null,
  statusUpdatedAt: r.status_updated_at || null,
  createdAt: r.created_at || '',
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
    banners: arr(shop.banners), units: arr(shop.units),
    custom_text_title: shop.customTextTitle || '',
    custom_text: shop.customText || '',
    visibility: shop.visibility || {},
  };
  if (master) {
    const sub = shop.subscription || {};
    row.active = shop.active !== false;
    row.subscription_status = sub.status || 'ativa';
    row.subscription_plan = sub.plan || '';
    row.trial_ends_at = sub.trialEndsAt || null;
    row.subscription_due_at = sub.dueAt || null;
    row.subscription_monthly_cents = sub.status === 'permanente'
      ? 0 : (sub.monthlyCents ?? 11990);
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
    }),
  },
  clients: {
    table: 'clients', fromRow: clientFromRow,
    toRow: x => ({
      shop_id: x.shopId, name: x.name, phone: x.phone, notes: x.notes || '',
    }),
  },
  clubPlans: {
    table: 'club_plans', fromRow: clubPlanFromRow,
    toRow: x => ({
      shop_id: x.shopId, name: x.name, description: x.description || '',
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
      updated_at: new Date().toISOString(),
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

function emptyDb() {
  return {
    demo: false, real: true,
    users: [], shops: [], barbers: [], services: [], products: [],
    hours: [], blocks: [], clients: [], appointments: [], clubPlans: [],
    subscriptions: [], promoCodes: [], promoUses: [], orders: [],
    customerAccounts: [], accountCustomers: [], accountCustomersError: '',
    sessions: [], auditLog: [],
  };
}

async function loadShopData(db, session, shopIds) {
  const inList = `in.(${shopIds.join(',')})`;
  const q = table => selectRows(table, `select=*&shop_id=${inList}`, session);
  const [barbers, services, products, hours, blocks, clients, appointments,
    apptProducts, clubPlans, subscriptions, promoCodes, promoUses, orders] =
    await Promise.all([
      q('barbers'), q('services'), q('products'), q('hours'), q('blocks'),
      q('clients'), q('appointments'), q('appointment_products'),
      q('club_plans'), q('subscriptions'), q('promo_codes'),
      q('promo_uses'), q('orders'),
    ]);
  db.barbers = barbers.map(barberFromRow);
  db.services = services.map(serviceFromRow);
  db.products = products.map(productFromRow);
  db.hours = hours.map(hourFromRow);
  db.blocks = blocks.map(blockFromRow);
  db.clients = clients.map(clientFromRow);
  db.appointments = appointments.map(a => {
    const appt = appointmentFromRow(
      a, apptProducts.filter(p => p.appointment_id === a.id));
    const client = db.clients.find(c => c.id === a.client_id);
    appt.clientName = client?.name || 'Cliente';
    appt.clientPhone = client?.phone || '';
    return appt;
  });
  db.clubPlans = clubPlans.map(clubPlanFromRow);
  db.subscriptions = subscriptions.map(subscriptionFromRow);
  db.promoCodes = promoCodes.map(promoFromRow);
  db.promoUses = promoUses.map(promoUseFromRow);
  db.orders = orders.map(orderFromRow);
  // Clientes com conta (nome/e-mail/telefone) via RPC segura: so dono
  // da loja ou master, com duas etapas. Se a migration ainda nao foi
  // aplicada, o painel abre igual e a aba mostra aviso amigavel.
  db.accountCustomers = [];
  db.accountCustomersError = '';
  try {
    const perShop = await Promise.all(shopIds.map(async shopId => {
      const rows = await rpc('shop_account_customers', { p_shop: shopId }, session);
      return (rows || []).map(r => ({
        shopId, customerUserId: r.customer_user_id || null,
        name: r.name || 'Cliente', email: r.email || '',
        phone: r.phone || '', cpfMasked: r.cpf_masked || '',
        lastInteractionAt: r.last_interaction_at || null,
        interactions: r.interactions || 0,
      }));
    }));
    db.accountCustomers = perShop.flat();
  } catch {
    db.accountCustomersError = 'A lista de clientes com conta ainda não '
      + 'foi ativada no banco. O restante do painel funciona normal.';
  }
  return db;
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

export async function loadRealMaster() {
  const session = await ensureSession(COMPANY_SESSION_KEY);
  if (!session) return null;
  const role = await myProfile(session);
  if (role !== 'master') return { role, session, db: null };
  const gate = await mfaGate();
  if (gate) return { role, session, db: null, needsMfa: true, mfaFactorId: gate.factorId };
  const [shops, profiles, audit] = await Promise.all([
    selectRows('shops', 'select=*&order=created_at.asc', session),
    selectRows('profiles', 'select=user_id,role', session),
    selectRows('audit_log', 'select=*&order=created_at.asc', session),
  ]);
  const db = emptyDb();
  db.users = [
    { id: session.user.id, email: session.user.email, role: 'master' },
    ...profiles.filter(p => p.user_id !== session.user.id)
      .map(p => ({ id: p.user_id, email: '', role: p.role })),
  ];
  db.shops = shops.map(r => shopFromRow(r));
  db.sessions = [{
    token: REAL_MASTER_TOKEN, userId: session.user.id, shopId: null,
    role: 'master', expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  }];
  db.auditLog = audit.map(a => ({
    id: a.id, action: a.action, shopId: a.shop_id,
    details: a.details || '', at: a.created_at, createdAt: a.created_at,
    actorId: a.actor_id,
  }));
  if (db.shops.length) {
    await loadShopData(db, session, db.shops.map(s => s.id));
  }
  // Contas de cliente para o total do CEO (sem dado pessoal).
  db.customerAccounts = profiles.filter(p => p.role === 'customer')
    .map(p => ({ id: p.user_id }));
  return { role, session, db };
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
  const q = table => selectRows(table, `select=*&shop_id=eq.${shop.id}`);
  const [barbers, services, products, hours, clubPlans] = await Promise.all([
    q('barbers'), q('services'), q('products'), q('hours'), q('club_plans'),
  ]);
  db.barbers = barbers.map(barberFromRow);
  db.services = services.map(serviceFromRow);
  db.products = products.map(productFromRow);
  db.hours = hours.map(hourFromRow);
  db.clubPlans = clubPlans.map(clubPlanFromRow);
  return { db, shop };
}

// ---------- Gravacao por diferenca (painel do dono / Master) ----------
export const snapshotDb = db => JSON.parse(JSON.stringify({
  shops: db.shops, barbers: db.barbers, services: db.services,
  products: db.products, hours: db.hours, blocks: db.blocks,
  clients: db.clients, appointments: db.appointments,
  clubPlans: db.clubPlans, subscriptions: db.subscriptions,
  promoCodes: db.promoCodes, orders: db.orders, auditLog: db.auditLog,
}));

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// UPDATE que o banco barra por permissao volta vazio sem erro: tratar
// como falha, nunca como salvo.
async function updateChecked(table, query, row, session) {
  const rows = await updateRows(table, query, row, session);
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('O banco não confirmou a gravação. Nada foi salvo, tente de novo.');
  }
  return rows;
}

// Foto/video escolhido no aparelho chega como data URL: sobe para o
// bucket da empresa e grava a URL publica (o banco recusa host estranho
// e base64). URL ja publica passa direto.
async function resolveMedia(session, shopId, value) {
  const v = str(value);
  const m = v.match(/^data:([^;]+);base64,(.+)$/s);
  if (!m) return v;
  const [, type, b64] = m;
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
  return uploadMedia(session, shopId, new Blob([bytes], { type }), ext);
}

async function resolveItemMedia(session, item) {
  const shopId = item.shopId;
  if (item.coverImage !== undefined) {
    item.coverImage = await resolveMedia(session, shopId || item.id, item.coverImage);
  }
  if (item.logoImage !== undefined) {
    item.logoImage = await resolveMedia(session, shopId || item.id, item.logoImage);
  }
  if (item.backgroundImage !== undefined) {
    item.backgroundImage = await resolveMedia(session, shopId || item.id, item.backgroundImage);
  }
  if (Array.isArray(item.banners)) {
    for (const b of item.banners) {
      b.image = await resolveMedia(session, shopId || item.id, b.image);
    }
  }
  if (Array.isArray(item.photos)) {
    item.photos = await Promise.all(
      item.photos.map(p => resolveMedia(session, shopId, p)));
    if (item.photoUrl !== undefined) item.photoUrl = item.photos[0] || '';
  }
  if (item.videoUrl) item.videoUrl = await resolveMedia(session, shopId, item.videoUrl);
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

async function syncCollection(db, snap, key, session) {
  const cfg = COLLECTIONS[key];
  const before = new Map(arr(snap[key]).map(x => [x.id, x]));
  const nowIds = new Set();
  for (const item of arr(db[key])) {
    await resolveItemMedia(session, item);
    const row = cfg.toRow(item);
    if (isUuid(item.id) && before.has(item.id)) {
      nowIds.add(item.id);
      if (!same(cfg.toRow(before.get(item.id)), row)) {
        await updateChecked(cfg.table, `id=eq.${item.id}`, row, session);
      }
    } else if (!isUuid(item.id)) {
      const [created] = await insertRows(cfg.table, [row], session);
      const oldId = item.id;
      remapId(db, oldId, created.id);
      nowIds.add(created.id);
    } else {
      nowIds.add(item.id);
    }
  }
  for (const old of arr(snap[key])) {
    if (isUuid(old.id) && !nowIds.has(old.id)
      && !arr(db[key]).some(x => x.id === old.id)) {
      await deleteRows(cfg.table, `id=eq.${old.id}`, session);
    }
  }
}

export async function syncRealOwner(db, snap) {
  const session = await ensureSession(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  const shop = db.shops[0];
  await resolveItemMedia(session, shop);
  const beforeShop = snap.shops.find(s => s.id === shop.id);
  if (!beforeShop || !same(shopToRow(beforeShop), shopToRow(shop))) {
    await updateChecked('shops', `id=eq.${shop.id}`, shopToRow(shop), session);
  }
  // Ordem importa para FK: profissionais/clientes/planos antes de
  // assinaturas; servicos/produtos/codigos/bloqueios em seguida.
  for (const key of ['barbers', 'clients', 'clubPlans', 'services',
    'products', 'promoCodes', 'blocks', 'subscriptions']) {
    await syncCollection(db, snap, key, session);
  }
  // Horarios: upsert por (shop_id, weekday).
  const beforeHours = new Map(arr(snap.hours).map(h => [h.weekday, h]));
  for (const h of arr(db.hours)) {
    const old = beforeHours.get(h.weekday);
    if (!old || old.open !== h.open || old.close !== h.close) {
      await rest('hours?on_conflict=shop_id,weekday', {
        method: 'POST', session,
        body: [{
          shop_id: shop.id, weekday: h.weekday,
          open: h.open, close: h.close,
        }],
        prefer: 'resolution=merge-duplicates,return=minimal',
      });
    }
  }
  // Agendamento/pedido: dono so muda status (o banco trava o resto).
  for (const a of arr(db.appointments)) {
    const old = arr(snap.appointments).find(x => x.id === a.id);
    if (old && old.status !== a.status && isUuid(a.id)) {
      await updateChecked('appointments', `id=eq.${a.id}`,
        { status: a.status }, session);
    }
  }
  for (const o of arr(db.orders)) {
    const old = arr(snap.orders).find(x => x.id === o.id);
    if (old && old.status !== o.status && isUuid(o.id)) {
      await updateChecked('orders', `id=eq.${o.id}`,
        { status: o.status }, session);
    }
  }
  return snapshotDb(db);
}

export async function syncRealMaster(db, snap) {
  const session = await ensureSession(COMPANY_SESSION_KEY);
  if (!session) throw new Error('Sessão expirada. Entre de novo.');
  for (const shop of db.shops) {
    if (!isUuid(shop.id)) continue; // empresa nova real nasce fora daqui
    const before = snap.shops.find(s => s.id === shop.id);
    if (before && !same(shopToRow(before, { master: true }),
      shopToRow(shop, { master: true }))) {
      await updateChecked('shops', `id=eq.${shop.id}`,
        shopToRow(shop, { master: true }), session);
    }
  }
  const known = new Set(arr(snap.auditLog).map(a => a.id));
  for (const entry of arr(db.auditLog)) {
    if (known.has(entry.id) || isUuid(entry.id)) continue;
    const [created] = await insertRows('audit_log', [{
      actor_id: session.user.id, action: entry.action,
      shop_id: isUuid(entry.shopId) ? entry.shopId : null,
      details: entry.details || '',
    }], session);
    entry.id = created.id;
  }
  return snapshotDb(db);
}

// ---------- Cliente final real (vitrine) ----------
export async function realCustomer() {
  const session = await ensureSession(CUSTOMER_SESSION_KEY);
  if (!session) return null;
  const role = await myProfile(session).catch(() => null);
  if (role !== 'customer') return null;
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

export async function realCustomerRegister({ name, phone, email, password, cpf, captchaToken }) {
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
  const me = await realCustomer();
  return { ok: true, token: REAL_CUSTOMER_TOKEN, customer: me?.profile };
}

export async function realCustomerLogin(email, password, captchaToken = '') {
  await signIn(CUSTOMER_SESSION_KEY, email, password, captchaToken);
  const me = await realCustomer();
  if (!me) {
    await signOut(CUSTOMER_SESSION_KEY);
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }
  return { ok: true, token: REAL_CUSTOMER_TOKEN, customer: me.profile };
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

export async function realBook({ shopId, barberId, serviceId, date, time, products, promoCode }) {
  const validatedProducts = validatedProductItems(products);
  const me = await realCustomer();
  if (!me) throw new Error('Entre ou crie sua conta para finalizar.');
  const id = await rpc('book_appointment', {
    p_shop: shopId, p_barber: barberId, p_service: serviceId,
    p_date: date, p_time: time,
    p_products: validatedProducts,
    p_promo_code: promoCode || null,
  }, me.session);
  return id;
}

export async function realCreateOrder({ shopId, items, promoCode, customerName, customerPhone }) {
  const validatedItems = validatedProductItems(items);
  const me = await realCustomer();
  if (!me) throw new Error('Entre ou crie sua conta para finalizar.');
  const key = `kora-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  const id = await rpc('create_catalog_order', {
    p_shop: shopId,
    p_items: validatedItems,
    p_promo_code: promoCode || null,
    p_customer_name: customerName || me.profile.name || '',
    p_customer_phone: customerPhone || me.profile.phone || '',
    p_idempotency_key: key,
  }, me.session);
  return id;
}

export async function realMyAppointments(shopId) {
  const me = await realCustomer();
  if (!me) return [];
  const rows = await selectRows('appointments',
    `select=*&shop_id=eq.${shopId}&customer_user_id=eq.${me.session.user.id}&order=date.asc,time.asc`,
    me.session);
  if (!rows.length) return [];
  const products = await selectRows('appointment_products',
    `select=*&appointment_id=in.(${rows.map(r => r.id).join(',')})`, me.session);
  return rows.map(r => appointmentFromRow(
    r, products.filter(p => p.appointment_id === r.id)));
}

export async function realMyOrders(shopId) {
  const me = await realCustomer();
  if (!me) return [];
  const rows = await selectRows('orders',
    `select=*&shop_id=eq.${shopId}&customer_user_id=eq.${me.session.user.id}&order=created_at.desc`,
    me.session);
  return rows.map(orderFromRow);
}

export async function realMyPromoUses(shopId) {
  const me = await realCustomer();
  if (!me) return [];
  const rows = await selectRows('promo_uses',
    `select=*&shop_id=eq.${shopId}&customer_user_id=eq.${me.session.user.id}&order=created_at.desc`,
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

export { friendlyError };
