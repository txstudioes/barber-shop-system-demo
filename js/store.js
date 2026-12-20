// Persistencia local da DEMONSTRACAO (dados ficticios no navegador).
// Em producao, esta camada e trocada pelo banco com RLS (ver sql/schema.sql);
// as regras de isolamento continuam as mesmas, reforcadas no banco.
import {
  seedDemo, hashPassword, DEMO_BENEFITS, demoSubscription,
  BHRISA_PRODUCTS, BHRISA_DEMO_EMAIL, BHRISA_DEMO_PASSWORD, bhrisaShop,
  permanentSubscription, DEFAULT_BRAND_COLOR, BHRISA_BRAND_COLOR,
  DEMO_BOOKING_PRODUCTS, BHRISA_BANNERS, normalizeBrandColor,
  sanitizeBanners, SUBSCRIPTION_STATUSES, DEFAULT_FONT_ID, normalizeFontId,
  DEMO_PROMO_CODES, normalizePromoCode, DEFAULT_MONTHLY_CENTS,
  normalizeMonthlyCents, TX_DEMO_EMAIL, TX_DEMO_PASSWORD, txStudioShop,
  TX_SERVICES, TX_HOURS, TX_BRAND_COLOR,
  MARCOS_DEMO_EMAIL, MARCOS_DEMO_PASSWORD, marcosBarbeariaShop,
  MARCOS_SERVICES, MARCOS_HOURS, MARCOS_BRAND_COLOR,
  VISIBILITY_KEYS, defaultVisibility, visibilityOf,
  DEFAULT_BACKGROUND_INTENSITY, normalizeBackgroundIntensity, isSafeImage, normalizePriceFields, formatBRL,
  NICHE_MODELS, nicheModelShop, nicheModelItems,
} from './core.js?v=20261220f';

const KEY = 'kora-demo-v2';

// Dados salvos por versoes antigas (ou parciais/corrompidos) NUNCA podem
// deixar a tela branca: qualquer formato estranho e saneado aqui, campo a
// campo, aproveitando o que der. So o que nao e objeto/lista utilizavel
// e descartado; o resto da demonstracao e recriado pela migracao abaixo.
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);
const strList = (v, max = 20) => (Array.isArray(v)
  ? v.filter(x => typeof x === 'string').slice(0, max) : []);
const COLLECTIONS = ['users', 'shops', 'barbers', 'services', 'hours',
  'clubPlans', 'subscriptions', 'auditLog', 'customerAccounts', 'products',
  'clients', 'appointments', 'sessions', 'blocks',
  'promoCodes', 'promoUses', 'orders'];

function sanitizeDb(db) {
  if (!isObj(db)) throw new Error('DB_INVALIDO');
  for (const k of COLLECTIONS) {
    db[k] = Array.isArray(db[k]) ? db[k].filter(isObj) : [];
  }
  db.users.forEach((u, i) => {
    if (typeof u.id !== 'string' || !u.id) u.id = `usr_migrado_${i}`;
    u.email = str(u.email).trim().toLowerCase();
    if (!['owner', 'master', 'customer'].includes(u.role)) u.role = 'owner';
    u.salt = str(u.salt); u.passwordHash = str(u.passwordHash);
  });
  db.shops.forEach((s, i) => {
    if (typeof s.id !== 'string' || !s.id) s.id = `shop_migrada_${i}`;
    s.name = str(s.name, 'Empresa') || 'Empresa';
    if (typeof s.slug !== 'string' || !/^[a-z0-9-]+$/.test(s.slug)) delete s.slug;
    for (const fld of ['segment', 'city', 'description', 'promoTitle',
      'promoText', 'instagram', 'coverImage', 'logoImage', 'backgroundImage', 'heroTitle',
      'customTextTitle', 'customText',
      'whatsapp']) s[fld] = str(s[fld]);
    // Interruptores de visibilidade (15/12/2026): so chave conhecida com
    // booleano sobrevive; o resto cai no padrao ligado na migracao, para
    // nada sumir sozinho. Escolha do dono (false de verdade) e preservada.
    if (isObj(s.visibility)) {
      const cleanVis = {};
      for (const key of VISIBILITY_KEYS) {
        if (typeof s.visibility[key] === 'boolean') cleanVis[key] = s.visibility[key];
      }
      s.visibility = cleanVis;
    } else {
      delete s.visibility;
    }
    s.units = (Array.isArray(s.units) ? s.units.filter(isObj) : [])
      .map(u => ({ name: str(u.name), address: str(u.address) }));
    s.benefits = Array.isArray(s.benefits)
      ? s.benefits.filter(isObj).map(b => ({ title: str(b.title), text: str(b.text) }))
      : undefined;
    s.banners = Array.isArray(s.banners) ? sanitizeBanners(s.banners, { lenient: true }) : undefined;
    s.backgroundImage = isSafeImage(s.backgroundImage) ? s.backgroundImage : '';
    if (typeof s.backgroundEnabled !== 'boolean') delete s.backgroundEnabled;
    s.backgroundIntensity = normalizeBackgroundIntensity(s.backgroundIntensity);
    s.brandColor = normalizeBrandColor(s.brandColor) || undefined;
    s.headingFont = normalizeFontId(s.headingFont) || undefined;
    s.bodyFont = normalizeFontId(s.bodyFont) || undefined;
    if (typeof s.sameFont !== 'boolean') delete s.sameFont;
    if (isObj(s.subscription) && !SUBSCRIPTION_STATUSES.includes(s.subscription.status)) {
      delete s.subscription;
    }
    if (isObj(s.subscription) && s.subscription.monthlyCents !== undefined
      && (!Number.isFinite(Number(s.subscription.monthlyCents))
        || Number(s.subscription.monthlyCents) < 0)) {
      delete s.subscription.monthlyCents; // nucleo aplica o padrao editavel
    }
    if (typeof s.createdAt !== 'string' || !s.createdAt) delete s.createdAt;
  });
  db.products.forEach((p, i) => {
    if (typeof p.id !== 'string' || !p.id) p.id = `prod_migrado_${i}`;
    p.shopId = str(p.shopId); p.name = str(p.name, 'Produto') || 'Produto';
    p.category = str(p.category); p.description = str(p.description);
    p.priceCents = Number.isFinite(p.priceCents) && p.priceCents >= 0
      ? Math.round(p.priceCents) : 0;
    p.priceLabel = formatBRL(p.priceCents);
    p.sizes = strList(p.sizes); p.colors = strList(p.colors);
    p.photos = strList(p.photos, 5);
    p.photoUrl = str(p.photoUrl) || p.photos[0] || '';
    p.videoUrl = str(p.videoUrl);
    if (typeof p.available !== 'boolean') p.available = true;
  });
  for (const k of ['barbers', 'services', 'clients', 'clubPlans']) {
    db[k].forEach((x, i) => {
      if (typeof x.id !== 'string' || !x.id) x.id = `${k}_migrado_${i}`;
      x.shopId = str(x.shopId); x.name = str(x.name);
      if (typeof x.active !== 'boolean') x.active = true;
      if (k === 'services' || k === 'clubPlans') {
        try { Object.assign(x, normalizePriceFields(x)); }
        catch { Object.assign(x, normalizePriceFields({})); }
      }
    });
  }
  // Codigos promocionais (14/12/2026): dado estranho e descartado ou
  // corrigido campo a campo, duplicado na mesma empresa fica so o
  // primeiro, e desconto invalido nunca vira desconto de verdade.
  const cents = v => (Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  const seenPromo = new Set();
  db.promoCodes = db.promoCodes.filter(p => {
    p.code = normalizePromoCode(p.code);
    p.shopId = str(p.shopId);
    if (!p.code || !p.shopId) return false;
    const key = `${p.shopId}|${p.code}`;
    if (seenPromo.has(key)) return false;
    seenPromo.add(key);
    return true;
  });
  db.promoCodes.forEach((p, i) => {
    if (typeof p.id !== 'string' || !p.id) p.id = `promo_migrado_${i}`;
    p.ownerName = str(p.ownerName).slice(0, 60);
    p.discountType = p.discountType === 'fixed' ? 'fixed' : 'percent';
    p.discountPercent = Number.isFinite(p.discountPercent)
      ? Math.min(100, Math.max(0, p.discountPercent)) : 0;
    p.discountAmountCents = cents(p.discountAmountCents);
    if (p.discountType === 'percent' && !(p.discountPercent > 0)) p.active = false;
    if (p.discountType === 'fixed' && !(p.discountAmountCents > 0)) p.active = false;
    p.expiresAt = typeof p.expiresAt === 'string'
      && /^\d{4}-\d{2}-\d{2}$/.test(p.expiresAt) ? p.expiresAt : null;
    p.usageLimit = Number.isFinite(p.usageLimit) && p.usageLimit >= 1
      ? Math.round(p.usageLimit) : null;
    if (typeof p.active !== 'boolean') p.active = true;
    // Codigo restrito: so true de verdade liga a restricao.
    p.onePerCustomer = p.onePerCustomer === true;
    p.firstPurchase = p.firstPurchase === true;
    p.usesCount = cents(p.usesCount);
    p.createdAt = str(p.createdAt);
  });
  db.promoUses.forEach((u, i) => {
    if (typeof u.id !== 'string' || !u.id) u.id = `puse_migrado_${i}`;
    u.shopId = str(u.shopId); u.promoId = str(u.promoId);
    u.code = normalizePromoCode(u.code) || '';
    u.ownerName = str(u.ownerName).slice(0, 60);
    u.kind = u.kind === 'agendamento' ? 'agendamento' : 'pedido';
    u.refId = str(u.refId);
    u.customerName = str(u.customerName).slice(0, 80);
    u.customerPhone = str(u.customerPhone).slice(0, 30);
    u.customerAccountId = str(u.customerAccountId) || null;
    u.subtotalCents = cents(u.subtotalCents);
    u.discountCents = Math.min(u.subtotalCents, cents(u.discountCents));
    u.finalCents = cents(u.finalCents);
    u.createdAt = str(u.createdAt);
  });
  db.orders.forEach((o, i) => {
    if (typeof o.id !== 'string' || !o.id) o.id = `ord_migrado_${i}`;
    o.shopId = str(o.shopId);
    o.items = Array.isArray(o.items) ? o.items.filter(isObj) : [];
    o.subtotalCents = cents(o.subtotalCents);
    o.discountCents = Math.min(o.subtotalCents, cents(o.discountCents));
    o.totalCents = cents(o.totalCents);
    o.promoCode = normalizePromoCode(o.promoCode) || '';
    o.customerName = str(o.customerName).slice(0, 80);
    o.customerPhone = str(o.customerPhone).slice(0, 30);
    o.customerAccountId = str(o.customerAccountId) || null;
    // Status antigo 'enviado_whatsapp' vira 'recebido' (fluxo novo:
    // recebido -> preparando -> enviado -> entregue).
    o.status = ['recebido', 'preparando', 'enviado', 'entregue'].includes(o.status)
      ? o.status : 'recebido';
    o.shippedAt = str(o.shippedAt) || null;
    o.createdAt = str(o.createdAt);
  });
  db.customerAccounts.forEach((a, i) => {
    if (typeof a.id !== 'string' || !a.id) a.id = `cus_migrado_${i}`;
    a.name = str(a.name).slice(0, 80); a.phone = str(a.phone).slice(0, 30);
    a.email = str(a.email).trim().toLowerCase();
    a.salt = str(a.salt); a.passwordHash = str(a.passwordHash);
  });
  for (const k of ['clients', 'appointments']) {
    db[k].forEach(x => {
      if (typeof x.customerAccountId !== 'string' || !x.customerAccountId) {
        delete x.customerAccountId;
      }
    });
  }
  db.hours = db.hours.filter(h => Number.isInteger(h.weekday)
    && h.weekday >= 0 && h.weekday <= 6 && typeof h.shopId === 'string');
  db.sessions = db.sessions.filter(s => typeof s.token === 'string' && s.token);
  return db;
}

export async function migrateDb(db) {
  // Colecao de codigos ainda nao existia (navegador antigo): ganha os
  // codigos demo etiquetados. Se ja existia, escolha do dono (inclusive
  // excluir o demo) nunca e sobrescrita.
  const promoIsNew = !isObj(db) || !Array.isArray(db.promoCodes);
  db = sanitizeDb(db);
  db.clubPlans = db.clubPlans || [];
  db.subscriptions = db.subscriptions || [];
  db.auditLog = db.auditLog || [];
  // Conta de cliente (14/12/2026): navegadores antigos ganham a colecao
  // vazia; clientes/agendamentos ja salvos ficam como estao, sem vinculo
  // inventado. O vinculo nasce quando o cliente agenda logado.
  db.customerAccounts = db.customerAccounts || [];
  db.products = db.products || [];
  db.clients = db.clients || [];
  db.appointments = db.appointments || [];
  db.sessions = db.sessions || [];
  for (const user of db.users || []) {
    if (!user.role) user.role = 'owner';
    // Rebrand 14/12/2026: Barber Shop System virou Kora.
    if (user.email === 'master@txstudio.demo') user.email = 'master@kora.demo';
  }
  for (const shop of db.shops || []) {
    if (shop.id === 'shop_demo_b' && shop.name === 'Barbearia Demonstração B') {
      shop.name = 'Salão de Beleza Demonstração B';
    }
    if (!shop.slug) shop.slug = shop.id.replace(/^shop_/, '').replace(/_/g, '-');
    if (shop.mode !== 'catalogo') shop.mode = 'agenda';
    if (shop.whatsapp === undefined) shop.whatsapp = '';
    if (shop.active === undefined) shop.active = true;
    // Assinatura Kora (14/12/2026): empresa antiga ganha assinatura ativa
    // de demonstracao (desativada vira bloqueada), sem apagar dados.
    if (!shop.subscription || typeof shop.subscription !== 'object') {
      shop.subscription = shop.active === false
        ? { status: 'bloqueada', plan: 'Demonstração', trialEndsAt: null, dueAt: null }
        : demoSubscription();
    }
    // Painel de CEO (14/12/2026): mensalidade da assinatura editavel
    // pelo master. Empresa antiga ganha o valor padrao da
    // assinatura (R$ 124,90) so onde falta; escolha ja feita pelo
    // master nunca e sobrescrita. Permanente (presente) e sempre R$ 0.
    if (isObj(shop.subscription)) {
      shop.subscription.monthlyCents = shop.subscription.status === 'permanente'
        ? 0
        : normalizeMonthlyCents(shop.subscription.monthlyCents, DEFAULT_MONTHLY_CENTS);
    }
    // Data de criacao para o grafico de crescimento do CEO: empresa de
    // demonstracao antiga (ficticia) ganha a data da migracao; empresa
    // criada pelo master ja nasce com a data real.
    if (!shop.createdAt && (String(shop.id).startsWith('shop_demo') || String(shop.id).startsWith('shop_modelo_')
      || shop.id === 'shop_bhrisa' || shop.id === 'shop_tx_studio'
      || shop.id === 'shop_marcos_barbearia')) {
      shop.createdAt = new Date().toISOString();
    }
    // Remodelacao 14/12/2026: campos da vitrine editavel pelo dono.
    // Empresa antiga ganha padrao vazio, sem apagar o que ja existia.
    for (const f of ['segment', 'city', 'description', 'promoTitle', 'promoText', 'instagram', 'coverImage', 'logoImage', 'backgroundImage', 'heroTitle']) {
      if (shop[f] === undefined) shop[f] = '';
    }
    if (!Array.isArray(shop.units)) shop.units = [];
    // Carrossel de banners (14/12/2026): opcao da empresa, DESLIGADO por
    // padrao. Empresa antiga ganha desligado e sem banners; a BHRISA
    // ganha os banners dela pre-carregados como sugestao, tambem
    // desligado, so se ainda nao tiver o campo (escolha dela, inclusive
    // apagar todos, nunca e sobrescrita).
    if (shop.carouselEnabled === undefined) shop.carouselEnabled = false;
    if (!['topo', 'meio', 'baixo'].includes(shop.carouselPosition)) {
      shop.carouselPosition = 'topo';
    }
    if (!['automatico', 'clique'].includes(shop.carouselMotion)) {
      shop.carouselMotion = 'automatico';
    }
    if (!Array.isArray(shop.banners)) {
      shop.banners = (shop.slug === 'bhrisa' || shop.id === 'shop_bhrisa')
        ? BHRISA_BANNERS.map(b => ({ ...b })) : [];
    }
    // Cor da vitrine (14/12/2026): empresa antiga sem cor ganha o padrao
    // (BHRISA nasce com o vermelho dela, #9B0C0C). Escolha ja feita pela
    // dona/dono nunca e sobrescrita.
    if (shop.brandColor === undefined || shop.brandColor === null || shop.brandColor === '') {
      shop.brandColor = (shop.slug === 'bhrisa' || shop.id === 'shop_bhrisa')
        ? BHRISA_BRAND_COLOR
        : (shop.slug === 'tx-studio' || shop.id === 'shop_tx_studio')
          ? TX_BRAND_COLOR
          : (shop.slug === 'marcos-barbearia' || shop.id === 'shop_marcos_barbearia')
            ? MARCOS_BRAND_COLOR : DEFAULT_BRAND_COLOR;
    }
    // Fontes da vitrine (14/12/2026): empresa antiga ganha a fonte atual
    // da Kora em titulos e textos, com "mesma fonte em tudo" ligado.
    // Escolha ja feita pela dona/dono nunca e sobrescrita.
    if (!shop.headingFont) shop.headingFont = DEFAULT_FONT_ID;
    if (!shop.bodyFont) shop.bodyFont = shop.sameFont === false ? DEFAULT_FONT_ID : shop.headingFont;
    if (typeof shop.sameFont !== 'boolean') shop.sameFont = shop.headingFont === shop.bodyFont;
    if (shop.sameFont) shop.bodyFont = shop.headingFont;
    // Vitrine premium 14/12/2026: beneficios editaveis. Empresa real
    // comeca vazia (nada inventado); a demonstracao ganha os exemplos
    // factuais do sistema, que o dono edita ou remove na aba Vitrine.
    if (!Array.isArray(shop.benefits)) {
      shop.benefits = String(shop.id).startsWith('shop_demo') || String(shop.id).startsWith('shop_modelo_')
        ? DEMO_BENEFITS.map(b => ({ ...b })) : [];
    }
    // Visibilidade da vitrine (15/12/2026): empresa antiga ganha tudo
    // ligado como hoje (carrossel segue o liga/desliga que ja tinha) e o
    // campo de texto livre vazio. Interruptor ja escolhido pelo dono
    // nunca e sobrescrito; chave que falta entra ligada.
    // Imagem de fundo (15/12/2026): empresa antiga nasce desligada e
    // sem imagem, sem mudar o tema branco/preto de sempre. Escolha ja
    // feita pelo dono nunca e sobrescrita.
    if (typeof shop.backgroundImage !== 'string') shop.backgroundImage = '';
    if (typeof shop.backgroundEnabled !== 'boolean') shop.backgroundEnabled = false;
    shop.backgroundIntensity = normalizeBackgroundIntensity(shop.backgroundIntensity);
    shop.visibility = visibilityOf(shop);
    if (typeof shop.customTextTitle !== 'string') shop.customTextTitle = '';
    if (typeof shop.customText !== 'string') shop.customText = '';
  }
  if (!(db.users || []).some(u => u.role === 'master')) {
    // Conta master ficticia de demonstracao (ver README). Sem credencial real.
    const salt = 'salt_demo_master';
    db.users.push({
      id: 'usr_demo_master', email: 'master@kora.demo', role: 'master',
      salt, passwordHash: await hashPassword('demo-master-123', salt),
    });
  }

  // MVP do Rodrigo (14/12/2026): garante a empresa de demonstracao
  // "Barbearia RA (demonstracao)" em navegadores que ja tem dados salvos,
  // sem apagar nada do que ja foi testado. Conta ficticia (ver README);
  // na versao real ele tera e-mail real e senha propria definida por ele.
  db.users = db.users || []; db.shops = db.shops || [];
  db.barbers = db.barbers || []; db.services = db.services || [];
  db.hours = db.hours || [];
  let ownerRA = db.users.find(u => u.email === 'rodrigo@barbeariara.demo');
  if (!ownerRA) {
    const saltRA = 'salt_demo_ra';
    ownerRA = {
      id: 'usr_demo_ra', email: 'rodrigo@barbeariara.demo', role: 'owner',
      salt: saltRA, passwordHash: await hashPassword('ra-kora-742', saltRA),
    };
    db.users.push(ownerRA);
  }
  let shopRA = db.shops.find(s => s.slug === 'barbearia-ra');
  if (!shopRA) {
    shopRA = {
      id: 'shop_demo_ra', name: 'Barbearia RA (demonstração)',
      slug: 'barbearia-ra', whatsapp: '', active: true, createdAt: new Date().toISOString(), subscription: demoSubscription(), ownerId: ownerRA.id,
      segment: 'Barbearia', city: 'Recife/PE', instagram: 'barbeariara', coverImage: 'https://koraagenda.com.br/assets/brand/ra-capa.webp', carouselEnabled: true, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [{ image: 'https://koraagenda.com.br/assets/brand/ra-banner-capa.webp', title: 'Barbearia RA · Recife' }, { image: 'https://koraagenda.com.br/assets/brand/ra-banner-clube.webp', title: 'RA Club · clube de assinatura' }, { image: 'https://koraagenda.com.br/assets/brand/ra-banner-kid.webp', title: 'RA Club Kid · clube infantil' }], logoImage: 'https://koraagenda.com.br/assets/brand/ra-logo.webp', backgroundImage: 'https://koraagenda.com.br/assets/brand/ra-fundo-exclusivo.webp', backgroundEnabled: true, backgroundIntensity: 35, brandColor: '#C9A227', headingFont: 'oswald', bodyFont: 'barlow', sameFont: false,
      description: 'Demonstração de como a vitrine da Barbearia RA fica na Kora. O dono edita tudo na janela da empresa.',
      promoTitle: '', promoText: '', heroTitle: 'Seu horário, do seu jeito',
      customTextTitle: '', customText: '', visibility: defaultVisibility(false),
      benefits: DEMO_BENEFITS.map(b => ({ ...b })),
      units: [
        { name: 'Torre (demonstração)', address: '' },
        { name: 'Cordeiro (demonstração)', address: '' },
        { name: 'Madalena (demonstração)', address: '' },
      ],
    };
    db.shops.push(shopRA);
  }
  const addIfMissing = (list, item) => {
    if (!list.some(x => x.id === item.id)) list.push(item);
  };
  addIfMissing(db.barbers, { id: 'barb_ra1', shopId: shopRA.id, name: 'Profissional 1', active: true });
  addIfMissing(db.barbers, { id: 'barb_ra2', shopId: shopRA.id, name: 'Profissional 2', active: true });
  addIfMissing(db.services, { id: 'serv_ra1', shopId: shopRA.id, name: 'Corte (demonstração)', durationMin: 40, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.services, { id: 'serv_ra2', shopId: shopRA.id, name: 'Barba (demonstração)', durationMin: 30, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.services, { id: 'serv_ra3', shopId: shopRA.id, name: 'Corte + Barba (demonstração)', durationMin: 70, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.clubPlans, { id: 'plan_ra1', shopId: shopRA.id, name: 'RA Club', imageUrl: 'https://koraagenda.com.br/assets/brand/ra-banner-clube.webp', description: 'Clube de assinatura da Barbearia RA: corte ilimitado no mês, desconto em outros serviços, preferência no agendamento e sorteios mensais, como divulgado no Instagram da loja. Valor a confirmar com a equipe.', priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.clubPlans, { id: 'plan_ra_kid', shopId: shopRA.id, name: 'RA Club Kid', imageUrl: 'https://koraagenda.com.br/assets/brand/ra-banner-kid.webp', description: 'Clube infantil da Barbearia RA. Benefícios, idade e valor a confirmar com a equipe.', priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true });
  for (let d = 0; d <= 6; d++) {
    if (!db.hours.some(h => h.shopId === shopRA.id && h.weekday === d)) {
      db.hours.push({ shopId: shopRA.id, weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00' });
    }
  }

  // BHRISA (presente permanente, 14/12/2026): garante a empresa de
  // catalogo com os 31 produtos reais dela em navegadores que ja tem
  // dados salvos, sem apagar nada e sem tocar na vitrine atual dela.
  // Produto ja editado pela dona nao e sobrescrito (so entra o que falta).
  let ownerBhrisa = db.users.find(u => u.email === BHRISA_DEMO_EMAIL);
  if (!ownerBhrisa) {
    const saltB = 'salt_demo_bhrisa';
    ownerBhrisa = {
      id: 'usr_demo_bhrisa', email: BHRISA_DEMO_EMAIL, role: 'owner',
      salt: saltB, passwordHash: await hashPassword(BHRISA_DEMO_PASSWORD, saltB),
    };
    db.users.push(ownerBhrisa);
  }
  let shopBhrisa = db.shops.find(s => s.slug === 'bhrisa');
  if (!shopBhrisa) {
    shopBhrisa = bhrisaShop(ownerBhrisa.id);
    db.shops.push(shopBhrisa);
  } else {
    // Presente permanente: garante modo catalogo e assinatura que nunca
    // vence, preservando o que a dona ja tiver editado na vitrine.
    shopBhrisa.mode = 'catalogo';
    shopBhrisa.active = true;
    shopBhrisa.subscription = permanentSubscription();
  }
  for (const product of BHRISA_PRODUCTS) {
    addIfMissing(db.products, { ...product, shopId: shopBhrisa.id });
  }
  // Produtos opcionais das empresas de agenda de demonstracao (ficticios,
  // etiquetados): garante nos navegadores antigos so nas empresas demo
  // que ja existem, sem inventar produto em empresa real.
  for (const product of DEMO_BOOKING_PRODUCTS) {
    if (db.shops.some(x => x.id === product.shopId)) {
      addIfMissing(db.products, { ...product });
    }
  }
  for (let d = 0; d <= 6; d++) {
    if (!db.hours.some(h => h.shopId === shopBhrisa.id && h.weekday === d)) {
      db.hours.push({ shopId: shopBhrisa.id, weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00' });
    }
  }

  // TX Studio dentro da Kora (teste, 14/12/2026): garante a empresa da
  // casa em navegadores que ja tem dados salvos, sem apagar nada e sem
  // tocar no site oficial da TX. Servicos/profissional/horarios so
  // nascem junto com a empresa; depois, escolha do dono (inclusive
  // excluir) nunca e sobrescrita.
  let ownerTx = db.users.find(u => u.email === TX_DEMO_EMAIL);
  if (!ownerTx) {
    const saltTx = 'salt_demo_tx';
    ownerTx = {
      id: 'usr_demo_tx', email: TX_DEMO_EMAIL, role: 'owner',
      salt: saltTx, passwordHash: await hashPassword(TX_DEMO_PASSWORD, saltTx),
    };
    db.users.push(ownerTx);
  }
  let shopTx = db.shops.find(s => s.slug === 'tx-studio');
  if (!shopTx) {
    shopTx = txStudioShop(ownerTx.id);
    db.shops.push(shopTx);
    addIfMissing(db.barbers, { id: 'barb_tx_lucas', shopId: shopTx.id, name: 'Lucas', active: true });
    for (const service of TX_SERVICES) addIfMissing(db.services, { ...service, shopId: shopTx.id });
    for (const h of TX_HOURS) db.hours.push({ ...h, shopId: shopTx.id });
  } else {
    // Empresa da casa: garante modo agenda e assinatura permanente R$ 0,
    // preservando o que o dono ja tiver editado na vitrine.
    shopTx.mode = 'agenda';
    shopTx.active = true;
    shopTx.subscription = permanentSubscription('Empresa da casa (permanente)');
  }
  // Marcos Barbearia dentro da Kora (teste, 15/12/2026): garante a
  // empresa em navegadores que ja tem dados salvos, sem apagar nada e
  // sem tocar no sistema atual do Marcos. Servicos/profissional/
  // horarios so nascem junto com a empresa; depois, escolha do dono
  // (inclusive excluir) nunca e sobrescrita.
  let ownerMarcos = db.users.find(u => u.email === MARCOS_DEMO_EMAIL);
  if (!ownerMarcos) {
    const saltMarcos = 'salt_demo_marcos';
    ownerMarcos = {
      id: 'usr_demo_marcos', email: MARCOS_DEMO_EMAIL, role: 'owner',
      salt: saltMarcos, passwordHash: await hashPassword(MARCOS_DEMO_PASSWORD, saltMarcos),
    };
    db.users.push(ownerMarcos);
  }
  let shopMarcos = db.shops.find(s => s.slug === 'marcos-barbearia');
  if (!shopMarcos) {
    shopMarcos = marcosBarbeariaShop(ownerMarcos.id);
    db.shops.push(shopMarcos);
    addIfMissing(db.barbers, { id: 'barb_marcos', shopId: shopMarcos.id, name: 'Marcos', active: true });
    for (const service of MARCOS_SERVICES) addIfMissing(db.services, { ...service, shopId: shopMarcos.id });
    for (const h of MARCOS_HOURS) db.hours.push({ ...h, shopId: shopMarcos.id });
  } else {
    // Teste permanente: garante modo agenda e assinatura permanente
    // R$ 0, preservando o que o dono ja tiver editado na vitrine.
    shopMarcos.mode = 'agenda';
    shopMarcos.active = true;
    shopMarcos.subscription = permanentSubscription('Teste (permanente)');
  }
  // Codigos promocionais demo (ficticios, etiquetados): so nas empresas
  // de demonstracao que ja existem, nunca na BHRISA (empresa real).
  if (promoIsNew) {
    for (const promo of DEMO_PROMO_CODES) {
      if (db.shops.some(x => x.id === promo.shopId)) {
        addIfMissing(db.promoCodes, { ...promo });
      }
    }
  }
  // Codigo restrito demo BEMVINDO15 (14/12/2026): navegador que ja tinha
  // codigos ganha o novo uma unica vez (flag), so nas empresas demo e
  // nunca na BHRISA. Se o dono excluir depois, nao ressuscita.
  if (!db.demoPromoBemVindoV1) {
    for (const promo of DEMO_PROMO_CODES.filter(x => x.code === 'BEMVINDO15')) {
      if (db.shops.some(x => x.id === promo.shopId)
        && !db.promoCodes.some(x => x.shopId === promo.shopId && x.code === promo.code)) {
        addIfMissing(db.promoCodes, { ...promo });
      }
    }
    db.demoPromoBemVindoV1 = true;
  }
  // Modelos por nicho (17/12/2026): navegador antigo ganha os 10 uma
  // vez; flag impede ressuscitar modelo que o dono apagar depois.
  if (!db.modelosNichosV1) {
    for (const model of NICHE_MODELS) {
      let owner = db.users.find(u => u.email === model.email);
      if (!owner) {
        const salt = `salt_modelo_${model.key}`;
        owner = { id:`usr_modelo_${model.key}`, email:model.email, role:'owner', salt,
          passwordHash: await hashPassword(model.password, salt) };
        db.users.push(owner);
      }
      let shop = db.shops.find(x => x.slug === model.slug);
      if (!shop) { shop = nicheModelShop(model, owner.id); db.shops.push(shop); }
      const items = nicheModelItems(model, shop.id);
      items.barbers.forEach(x=>addIfMissing(db.barbers,x));
      items.services.forEach(x=>addIfMissing(db.services,x));
      items.products.forEach(x=>addIfMissing(db.products,x));
      items.hours.forEach(h=>{ if(!db.hours.some(x=>x.shopId===shop.id&&x.weekday===h.weekday)) db.hours.push(h); });
    }
    db.modelosNichosV1 = true;
  }
  return db;
}

// Modelos publicos /modelo-*: demonstracao isolada e descartavel.
// Nao le nem grava localStorage, nao consulta banco real e nao mistura
// sessao real: cada abertura nasce do seed ficticio etiquetado. Assim
// funciona em aparelho novo, storage bloqueado/corrompido e mesmo com
// dono real logado, sem criar conta/loja real nem expor dado verdadeiro.
export async function loadFreshDemoDb() {
  return seedDemo();
}

export async function loadDb() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { /* sem storage: seed */ }
  if (raw) {
    try {
      const db = await migrateDb(JSON.parse(raw));
      saveDb(db); // regrava ja saneado/migrado
      return db;
    } catch { /* dado irrecuperavel: recria a demonstracao abaixo */ }
  }
  const db = await seedDemo();
  saveDb(db);
  return db;
}

export function saveDb(db) {
  // Cota cheia (fotos grandes) ou storage bloqueado nao pode derrubar a
  // pagina: a demonstracao segue em memoria nesta visita.
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { return false; }
}
