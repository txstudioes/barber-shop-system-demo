// Persistencia local da DEMONSTRACAO (dados ficticios no navegador).
// Em producao, esta camada e trocada pelo banco com RLS (ver sql/schema.sql);
// as regras de isolamento continuam as mesmas, reforcadas no banco.
import {
  seedDemo, hashPassword, DEMO_BENEFITS, demoSubscription,
  BHRISA_PRODUCTS, BHRISA_DEMO_EMAIL, BHRISA_DEMO_PASSWORD, bhrisaShop,
  permanentSubscription, DEFAULT_BRAND_COLOR, BHRISA_BRAND_COLOR,
  DEMO_BOOKING_PRODUCTS, BHRISA_BANNERS,
} from './core.js?v=20261214n';

const KEY = 'kora-demo-v2';

// Migra dados salvos por versoes anteriores (sem slug/whatsapp/clube/master)
// sem apagar o que ja foi testado no navegador.
async function migrate(db) {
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
    // Remodelacao 14/12/2026: campos da vitrine editavel pelo dono.
    // Empresa antiga ganha padrao vazio, sem apagar o que ja existia.
    for (const f of ['segment', 'city', 'description', 'promoTitle', 'promoText', 'instagram', 'coverImage', 'logoImage', 'heroTitle']) {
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
    if (!Array.isArray(shop.banners)) {
      shop.banners = (shop.slug === 'bhrisa' || shop.id === 'shop_bhrisa')
        ? BHRISA_BANNERS.map(b => ({ ...b })) : [];
    }
    // Cor da vitrine (14/12/2026): empresa antiga sem cor ganha o padrao
    // (BHRISA nasce com o vermelho dela, #9B0C0C). Escolha ja feita pela
    // dona/dono nunca e sobrescrita.
    if (shop.brandColor === undefined || shop.brandColor === null || shop.brandColor === '') {
      shop.brandColor = (shop.slug === 'bhrisa' || shop.id === 'shop_bhrisa')
        ? BHRISA_BRAND_COLOR : DEFAULT_BRAND_COLOR;
    }
    // Vitrine premium 14/12/2026: beneficios editaveis. Empresa real
    // comeca vazia (nada inventado); a demonstracao ganha os exemplos
    // factuais do sistema, que o dono edita ou remove na aba Vitrine.
    if (!Array.isArray(shop.benefits)) {
      shop.benefits = String(shop.id).startsWith('shop_demo')
        ? DEMO_BENEFITS.map(b => ({ ...b })) : [];
    }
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
      slug: 'barbearia-ra', whatsapp: '', active: true, subscription: demoSubscription(), ownerId: ownerRA.id,
      segment: 'Barbearia', city: '', instagram: '', coverImage: '', carouselEnabled: false, carouselPosition: 'topo', banners: [], logoImage: '', brandColor: DEFAULT_BRAND_COLOR,
      description: 'Demonstração de como a vitrine da Barbearia RA fica na Kora. O dono edita tudo na janela da empresa.',
      promoTitle: '', promoText: '', heroTitle: '',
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
  addIfMissing(db.services, { id: 'serv_ra1', shopId: shopRA.id, name: 'Corte (demonstração)', durationMin: 40, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.services, { id: 'serv_ra2', shopId: shopRA.id, name: 'Barba (demonstração)', durationMin: 30, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.services, { id: 'serv_ra3', shopId: shopRA.id, name: 'Corte + Barba (demonstração)', durationMin: 70, priceLabel: 'Consultar valor', active: true });
  addIfMissing(db.clubPlans, { id: 'plan_ra1', shopId: shopRA.id, name: 'Clube Demonstração', description: 'Plano de exemplo, fictício de demonstração.', priceLabel: 'Consultar valor', active: true });
  for (let d = 0; d <= 6; d++) {
    if (!db.hours.some(h => h.shopId === shopRA.id && h.weekday === d)) {
      db.hours.push({ shopId: shopRA.id, weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00' });
    }
  }

  // BHRISA (presente permanente, 14/12/2026): garante a empresa de
  // catalogo com os 19 produtos reais dela em navegadores que ja tem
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
  return db;
}

export async function loadDb() {
  const raw = localStorage.getItem(KEY);
  if (raw) { try { return await migrate(JSON.parse(raw)); } catch { /* recria abaixo */ } }
  const db = await seedDemo();
  saveDb(db);

  return db;
}

export function saveDb(db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}
