// Kora v1 - nucleo de regras
// Regras de seguranca embutidas aqui:
// - O painel nunca aceita barbearia_id vindo da tela: ele vem da sessao.
// - Toda leitura/escrita do dono e filtrada pela barbearia da sessao.
// - A parte publica nunca recebe dado de cliente (nome/telefone de quem agendou).
// - Senha nunca e guardada em texto: so hash com sal (SHA-256 via WebCrypto).
// Em producao, estas mesmas regras sao reforcadas no banco (RLS, ver sql/schema.sql).

export const DEMO_LABEL = 'DEMONSTRACAO';

function uid(prefix) {
  const r = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '');
  return `${prefix}_${r.slice(0, 16)}`;
}

export async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await globalThis.crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Beneficios de exemplo da demonstracao: so fatos do proprio sistema
// (agendamento pelo link), editaveis/removiveis pelo dono na aba Vitrine.
// Nenhuma promessa comercial inventada.
export const DEMO_BENEFITS = [
  { title: 'Agendamento online', text: 'Escolha serviço, profissional, dia e horário pelo link da empresa.' },
  { title: 'Horário garantido na agenda', text: 'O horário escolhido fica reservado para você na agenda do profissional.' },
  { title: 'Sem precisar ligar', text: 'Agende a qualquer hora, direto do celular.' },
];

// ---------- Assinatura da empresa na Kora ----------
// Empresa NAO se cadastra sozinha: a conta nasce so pelo Kora Master, ao
// fechar a assinatura. Status possiveis: ativa, teste (com fim), atrasada
// (entra com aviso), bloqueada e cancelada (nao entra, vitrine fora do ar).
export const SUBSCRIPTION_STATUSES = ['ativa', 'teste', 'atrasada', 'bloqueada', 'cancelada'];

export function demoSubscription() {
  return { status: 'ativa', plan: 'Demonstração', trialEndsAt: null, dueAt: null };
}

export function subscriptionOf(shop) {
  const sub = shop?.subscription || {};
  const status = SUBSCRIPTION_STATUSES.includes(sub.status)
    ? sub.status : (shop?.active === false ? 'bloqueada' : 'ativa');
  return {
    status,
    plan: String(sub.plan || '').trim(),
    trialEndsAt: sub.trialEndsAt || null,
    dueAt: sub.dueAt || null,
  };
}

// Estado efetivo hoje: teste vencido vira 'teste_vencido' e barra igual a
// bloqueada. Atrasada entra (com aviso) e a vitrine continua no ar.
export function subscriptionState(shop, now = new Date()) {
  const sub = subscriptionOf(shop);
  const today = now.toISOString().slice(0, 10);
  const trialExpired = sub.status === 'teste' && sub.trialEndsAt && sub.trialEndsAt < today;
  const effective = trialExpired ? 'teste_vencido' : sub.status;
  const blocked = shop?.active === false
    || ['bloqueada', 'cancelada', 'teste_vencido'].includes(effective);
  let warning = '';
  if (effective === 'atrasada') {
    warning = 'Sua assinatura da Kora está atrasada. Regularize com a Kora para não perder o acesso.';
  } else if (effective === 'teste' && sub.trialEndsAt) {
    warning = `Você está no período de teste da Kora até ${sub.trialEndsAt.split('-').reverse().join('/')}.`;
  }
  return { ...sub, effective, canLogin: !blocked, canPublic: !blocked, warning };
}

function validateSubscriptionFields({ status, plan, trialEndsAt, dueAt } = {}, current = {}) {
  const next = { ...subscriptionOf({ subscription: current }) };
  if (status !== undefined) {
    if (!SUBSCRIPTION_STATUSES.includes(status)) throw new Error('STATUS_ASSINATURA_INVALIDO');
    next.status = status;
  }
  if (plan !== undefined) next.plan = String(plan).trim().slice(0, 60);
  for (const [field, value] of [['trialEndsAt', trialEndsAt], ['dueAt', dueAt]]) {
    if (value !== undefined) {
      const v = value ? String(value).trim() : null;
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('DATA_INVALIDA');
      next[field] = v;
    }
  }
  if (next.status === 'teste' && !next.trialEndsAt) throw new Error('FIM_TESTE_OBRIGATORIO');
  return next;
}

// ---------- Banco de demonstracao (ficticio, etiquetado) ----------
export async function seedDemo() {
  const mkUser = async (email, password, role) => {
    const salt = uid('salt');
    return { id: uid('usr'), email, role, salt, passwordHash: await hashPassword(password, salt) };
  };
  // Kora Master: conta ficticia de demonstracao, etiquetada.
  // Nenhuma credencial real neste projeto.
  const master = await mkUser('master@kora.demo', 'demo-master-123', 'master');
  const ownerA = await mkUser('dono@demo-a.local', 'demo-a-123', 'owner');
  const ownerB = await mkUser('dono@demo-b.local', 'demo-b-123', 'owner');
  // MVP do Rodrigo: conta ficticia de demonstracao (ver README). Na versao
  // real, ele tera e-mail real e senha propria definida por ele.
  const ownerRA = await mkUser('rodrigo@barbeariara.demo', 'ra-kora-742', 'owner');
  // slug = link proprio da empresa para clientes (cliente.html?loja=<slug>).
  // whatsapp da loja vazio na demonstracao: nenhum numero real e usado.
  const shopA = {
    id: 'shop_demo_a', name: 'Barbearia Demonstração A', slug: 'demo-a', whatsapp: '', active: true, subscription: demoSubscription(), ownerId: ownerA.id,
    segment: 'Barbearia', city: '', instagram: '', coverImage: '', logoImage: '',
    description: 'Barbearia de demonstração da Kora. Edite esta descrição na janela da empresa, aba Vitrine.',
    promoTitle: '', promoText: '', heroTitle: '',
    benefits: DEMO_BENEFITS.map(b => ({ ...b })),
    units: [{ name: 'Unidade Demonstração', address: 'Endereço de demonstração' }],
  };
  const shopB = {
    id: 'shop_demo_b', name: 'Salão de Beleza Demonstração B', slug: 'demo-b', whatsapp: '', active: true, subscription: demoSubscription(), ownerId: ownerB.id,
    segment: 'Salão de beleza', city: '', instagram: '', coverImage: '', logoImage: '',
    description: 'Salão de beleza de demonstração da Kora. Edite esta descrição na janela da empresa, aba Vitrine.',
    promoTitle: '', promoText: '', heroTitle: '',
    benefits: DEMO_BENEFITS.map(b => ({ ...b })),
    units: [{ name: 'Unidade Demonstração', address: 'Endereço de demonstração' }],
  };
  const shopRA = {
    id: 'shop_demo_ra', name: 'Barbearia RA (demonstração)', slug: 'barbearia-ra', whatsapp: '', active: true, subscription: demoSubscription(), ownerId: ownerRA.id,
    segment: 'Barbearia', city: '', instagram: '', coverImage: '', logoImage: '',
    description: 'Demonstração de como a vitrine da Barbearia RA fica na Kora. O dono edita tudo na janela da empresa.',
    promoTitle: '', promoText: '', heroTitle: '',
    benefits: DEMO_BENEFITS.map(b => ({ ...b })),
    units: [
      { name: 'Torre (demonstração)', address: '' },
      { name: 'Cordeiro (demonstração)', address: '' },
      { name: 'Madalena (demonstração)', address: '' },
    ],
  };
  const hours = () => [0, 1, 2, 3, 4, 5, 6].map(d => ({
    weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00',
  }));
  return {
    demo: true,
    users: [master, ownerA, ownerB, ownerRA],
    auditLog: [],
    shops: [shopA, shopB, shopRA],
    barbers: [
      { id: 'barb_a1', shopId: shopA.id, name: 'Barbeiro Demo 1', active: true },
      { id: 'barb_a2', shopId: shopA.id, name: 'Barbeiro Demo 2', active: true },
      { id: 'barb_b1', shopId: shopB.id, name: 'Cabeleireira Demo', active: true },
      { id: 'barb_ra1', shopId: shopRA.id, name: 'Profissional 1', active: true },
      { id: 'barb_ra2', shopId: shopRA.id, name: 'Profissional 2', active: true },
    ],
    services: [
      { id: 'serv_a1', shopId: shopA.id, name: 'Corte (demonstração)', durationMin: 40, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_a2', shopId: shopA.id, name: 'Barba (demonstração)', durationMin: 30, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_b1', shopId: shopB.id, name: 'Escova (demonstração)', durationMin: 50, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_ra1', shopId: shopRA.id, name: 'Corte (demonstração)', durationMin: 40, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_ra2', shopId: shopRA.id, name: 'Barba (demonstração)', durationMin: 30, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_ra3', shopId: shopRA.id, name: 'Corte + Barba (demonstração)', durationMin: 70, priceLabel: 'Consultar valor', active: true },
    ],
    hours: [
      ...hours().map(h => ({ ...h, shopId: shopA.id })),
      ...hours().map(h => ({ ...h, shopId: shopB.id })),
      ...hours().map(h => ({ ...h, shopId: shopRA.id })),
    ],
    blocks: [],
    clients: [
      { id: 'cli_a1', shopId: shopA.id, name: 'Cliente Demonstração', phone: '(00) 00000-0000', notes: '' },
    ],
    appointments: [],
    // Clube/Assinatura: nesta etapa so estrutura e cadastro, sem cobranca
    // automatica real. Plano ficticio etiquetado, sem preco real inventado.
    clubPlans: [
      { id: 'plan_a1', shopId: shopA.id, name: 'Clube Demonstração', description: 'Plano fictício de demonstração.', priceLabel: 'Consultar valor', active: true },
      { id: 'plan_b1', shopId: shopB.id, name: 'Clube Demonstração B', description: 'Plano fictício de demonstração.', priceLabel: 'Consultar valor', active: true },
      { id: 'plan_ra1', shopId: shopRA.id, name: 'Clube Demonstração', description: 'Plano de exemplo, fictício de demonstração.', priceLabel: 'Consultar valor', active: true },
    ],
    subscriptions: [
      { id: 'sub_a1', shopId: shopA.id, planId: 'plan_a1', clientId: 'cli_a1', status: 'ativa', notes: 'Assinante fictício de demonstração.' },
    ],
    // Conta do CLIENTE final: separada da conta da empresa e do master.
    // O cliente so cria/entrar nela no passo final do agendamento.
    customerAccounts: [],
    sessions: [],
  };
}

// ---------- Autenticacao ----------
export async function login(db, email, password) {
  const user = db.users.find(u => u.email === String(email || '').trim().toLowerCase());
  // Mesma resposta para e-mail inexistente e senha errada (nao vaza quem existe).
  if (!user) return { ok: false, error: 'E-mail ou senha incorretos.' };
  const hash = await hashPassword(String(password || ''), user.salt);
  if (!timingSafeEqual(hash, user.passwordHash)) return { ok: false, error: 'E-mail ou senha incorretos.' };
  const role = user.role || 'owner';
  // Esta porta e SO da empresa/master. Conta de cliente nunca entra aqui.
  if (role !== 'master' && role !== 'owner') {
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }
  if (role === 'master') {
    const session = {
      token: uid('tok'), userId: user.id, shopId: null, role,
      expiresAt: Date.now() + 8 * 60 * 60 * 1000,
    };
    db.sessions.push(session);
    return { ok: true, token: session.token, role };
  }
  const shop = db.shops.find(s => s.ownerId === user.id);
  if (!shop) return { ok: false, error: 'Conta sem empresa vinculada.' };
  const subState = subscriptionState(shop);
  if (!subState.canLogin) {
    return { ok: false, error: 'Sua assinatura da Kora está pausada. Fale com a Kora para reativar sua empresa.' };
  }
  const session = {
    token: uid('tok'), userId: user.id, shopId: shop.id, role,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  };
  db.sessions.push(session);
  return {
    ok: true, token: session.token, role, shopName: shop.name,
    subscription: subState, subscriptionWarning: subState.warning,
  };
}

export function logout(db, token) {
  db.sessions = db.sessions.filter(s => s.token !== token);
}

// ---------- Conta do cliente final ----------
// Separada da empresa: papel 'customer', sessao sem shopId. Cliente logado
// nao abre painel de empresa nem master (requireSession/requireMaster
// exigem papel e vinculo proprios) e so enxerga os agendamentos dele.
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function customerAccounts(db) {
  db.customerAccounts = db.customerAccounts || [];
  return db.customerAccounts;
}

function publicCustomer(account) {
  return { id: account.id, name: account.name, phone: account.phone, email: account.email };
}

function startCustomerSession(db, account) {
  const session = {
    token: uid('tok'), userId: account.id, shopId: null, role: 'customer',
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  db.sessions.push(session);
  return { ok: true, token: session.token, role: 'customer', customer: publicCustomer(account) };
}

export async function registerCustomer(db, { name, phone, email, password } = {}) {
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const phoneDigits = cleanPhone.replace(/\D/g, '');
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');
  if (cleanName.length < 2) return { ok: false, error: 'Informe seu nome.' };
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    return { ok: false, error: 'Informe um WhatsApp válido com DDD.' };
  }
  if (!EMAIL_RE.test(cleanEmail)) return { ok: false, error: 'Informe um e-mail válido.' };
  if (cleanPassword.length < 8) return { ok: false, error: 'Crie uma senha com pelo menos 8 caracteres.' };
  // Um e-mail, uma conta: nao mistura cliente com empresa/master.
  if (customerAccounts(db).some(a => a.email === cleanEmail)
    || db.users.some(u => u.email === cleanEmail)) {
    return { ok: false, error: 'Esse e-mail já tem conta. Use “Já tenho conta”.' };
  }
  const salt = uid('salt');
  const account = {
    id: uid('cus'), name: cleanName.slice(0, 80), phone: cleanPhone,
    email: cleanEmail, salt,
    passwordHash: await hashPassword(cleanPassword, salt),
    createdAt: new Date().toISOString(),
  };
  customerAccounts(db).push(account);
  return startCustomerSession(db, account);
}

export async function loginCustomer(db, email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const account = customerAccounts(db).find(a => a.email === cleanEmail);
  // Mesma resposta para e-mail inexistente e senha errada.
  if (!account) return { ok: false, error: 'E-mail ou senha incorretos.' };
  const hash = await hashPassword(String(password || ''), account.salt);
  if (!timingSafeEqual(hash, account.passwordHash)) {
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }
  return startCustomerSession(db, account);
}

function requireCustomer(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || s.role !== 'customer') throw new Error('NAO_AUTORIZADO');
  const account = customerAccounts(db).find(a => a.id === s.userId);
  if (!account) throw new Error('NAO_AUTORIZADO');
  return { session: s, account };
}

export function customerProfile(db, token) {
  return publicCustomer(requireCustomer(db, token).account);
}

// Agendamentos do proprio cliente, so naquela empresa. Nunca o de outro.
export function customerAppointments(db, token, shopId) {
  const { account } = requireCustomer(db, token);
  return db.appointments
    .filter(a => a.shopId === shopId && a.customerAccountId === account.id)
    .sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`))
    .map(a => ({
      id: a.id, shopId: a.shopId, date: a.date, time: a.time,
      durationMin: a.durationMin, status: a.status,
      serviceName: db.services.find(s => s.id === a.serviceId)?.name || 'Serviço',
      barberName: db.barbers.find(b => b.id === a.barberId)?.name || 'Profissional',
    }));
}

export function cancelCustomerAppointment(db, token, appointmentId) {
  const { account } = requireCustomer(db, token);
  const appt = db.appointments.find(a => a.id === appointmentId
    && a.customerAccountId === account.id);
  if (!appt) throw new Error('NAO_ENCONTRADO');
  if (appt.status === 'cancelado') return { ok: true, status: appt.status };
  if (appt.status !== 'confirmado') throw new Error('STATUS_INVALIDO');
  appt.status = 'cancelado';
  return { ok: true, status: appt.status };
}

// Resolve a sessao da EMPRESA ou lanca. E a unica porta do painel do dono.
// Sessao master nao entra aqui (shopId nulo): master usa as funcoes master*.
function requireSession(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || s.role !== 'owner' || !s.shopId) throw new Error('NAO_AUTORIZADO');
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop || !subscriptionState(shop).canLogin) throw new Error('NAO_AUTORIZADO');
  return s;
}

// Resolve a sessao KORA MASTER ou lanca. Conta de empresa nunca passa.
function requireMaster(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || s.role !== 'master') throw new Error('NAO_AUTORIZADO');
  return s;
}

function audit(db, action, shopId, details = '') {
  db.auditLog = db.auditLog || [];
  db.auditLog.push({ at: new Date().toISOString(), actor: 'master', action, shopId, details });
}

// ---------- Painel do dono (tudo filtrado pela barbearia da sessao) ----------
export function adminList(db, token, collection) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'hours', 'blocks', 'clients', 'appointments', 'clubPlans', 'subscriptions'];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  return db[collection].filter(item => item.shopId === s.shopId);
}

// Agenda de um profissional especifico da propria empresa.
export function adminBarberAgenda(db, token, barberId) {
  const s = requireSession(db, token);
  const barber = db.barbers.find(b => b.id === barberId && b.shopId === s.shopId);
  if (!barber) throw new Error('NAO_ENCONTRADO');
  return db.appointments
    .filter(a => a.shopId === s.shopId && a.barberId === barberId)
    .sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`));
}

// ---------- Vitrine da empresa (o que o cliente ve) ----------
// Tudo que aparece na pagina do cliente sai destes campos, editados pelo
// dono na janela da empresa, aba Vitrine. Empresa antiga (sem os campos)
// recebe padrao vazio na migracao e aqui, sem apagar nada.
export const VITRINE_TEXT_FIELDS = [
  'segment', 'city', 'description', 'promoTitle', 'promoText', 'heroTitle',
];

export function vitrineOf(shop) {
  return {
    segment: shop.segment || '',
    city: shop.city || '',
    description: shop.description || '',
    promoTitle: shop.promoTitle || '',
    promoText: shop.promoText || '',
    heroTitle: shop.heroTitle || '',
    benefits: sanitizeBenefits(shop.benefits, { lenient: true }),
    instagram: shop.instagram || '',
    coverImage: shop.coverImage || '',
    logoImage: shop.logoImage || '',
    units: Array.isArray(shop.units)
      ? shop.units.map(u => ({ name: u.name || '', address: u.address || '' }))
      : [],
  };
}

// Imagem da vitrine: so foto de verdade (data:image raster da demonstracao
// local ou URL https na versao com banco). SVG/javascript: barrados (XSS).
export function isSafeImage(value) {
  const v = String(value || '').trim();
  if (!v) return true;
  if (v.length > 1_600_000) return false;
  return /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(v)
    || /^https:\/\/[^\s"'<>]+$/i.test(v);
}

// Instagram: aceita @usuario, usuario ou URL; guarda so o usuario.
export function normalizeInstagram(value) {
  let v = String(value || '').trim();
  if (!v) return '';
  v = v.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[a-z0-9._]{1,30}$/i.test(v) ? v.toLowerCase() : null;
}

// Beneficios da vitrine: ate 4 itens titulo+texto, texto do dono.
// Na leitura publica (lenient) dado estranho vira lista vazia, sem quebrar
// a pagina; na escrita do dono, formato invalido e recusado.
function sanitizeBenefits(benefits, { lenient = false } = {}) {
  if (!Array.isArray(benefits)) {
    if (lenient) return [];
    throw new Error('BENEFICIOS_INVALIDOS');
  }
  return benefits
    .map(b => ({
      title: String(b?.title || '').trim().slice(0, 60),
      text: String(b?.text || '').trim().slice(0, 160),
    }))
    .filter(b => b.title || b.text)
    .slice(0, 4);
}

function sanitizeUnits(units) {
  if (!Array.isArray(units)) throw new Error('UNIDADES_INVALIDAS');
  return units.slice(0, 10)
    .map(u => ({
      name: String(u?.name || '').trim().slice(0, 80),
      address: String(u?.address || '').trim().slice(0, 200),
    }))
    .filter(u => u.name || u.address);
}

// Dados da propria empresa, incluindo vitrine e link do cliente.
export function adminShop(db, token) {
  const s = requireSession(db, token);
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  return {
    id: shop.id, name: shop.name, slug: shop.slug, whatsapp: shop.whatsapp || '',
    subscription: subscriptionState(shop),
    ...vitrineOf(shop),
    clientPath: `cliente.html?loja=${encodeURIComponent(shop.slug)}`,
  };
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Dono edita TUDO da propria empresa num lugar so: nome, link, WhatsApp e
// a vitrine inteira (descricao, capa, logo, promocao, unidades, Instagram).
// Nunca alcanca outra empresa: o alvo vem sempre da sessao.
export function adminUpdateShop(db, token, fields = {}) {
  const s = requireSession(db, token);
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  const { name, slug, whatsapp, instagram, coverImage, logoImage, units, benefits } = fields;
  if (name !== undefined) {
    const n = String(name).trim();
    if (n.length < 2) throw new Error('NOME_INVALIDO');
    shop.name = n.slice(0, 80);
  }
  if (slug !== undefined) {
    const sl = String(slug).trim().toLowerCase();
    if (!SLUG_RE.test(sl)) throw new Error('LINK_INVALIDO');
    if (db.shops.some(x => x.id !== shop.id && x.slug === sl)) throw new Error('LINK_EM_USO');
    shop.slug = sl;
  }
  if (whatsapp !== undefined) {
    const digits = String(whatsapp).replace(/\D/g, '');
    if (digits && (digits.length < 10 || digits.length > 13)) throw new Error('WHATSAPP_INVALIDO');
    shop.whatsapp = digits;
  }
  for (const f of VITRINE_TEXT_FIELDS) {
    if (fields[f] !== undefined) shop[f] = String(fields[f]).trim().slice(0, f === 'description' ? 600 : 160);
  }
  if (instagram !== undefined) {
    const ig = normalizeInstagram(instagram);
    if (ig === null) throw new Error('INSTAGRAM_INVALIDO');
    shop.instagram = ig;
  }
  if (coverImage !== undefined) {
    if (!isSafeImage(coverImage)) throw new Error('IMAGEM_INVALIDA');
    shop.coverImage = String(coverImage).trim();
  }
  if (logoImage !== undefined) {
    if (!isSafeImage(logoImage)) throw new Error('IMAGEM_INVALIDA');
    shop.logoImage = String(logoImage).trim();
  }
  if (units !== undefined) shop.units = sanitizeUnits(units);
  if (benefits !== undefined) shop.benefits = sanitizeBenefits(benefits);
  return adminShop(db, token);
}

export function adminUpsert(db, token, collection, item) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'clients', 'blocks', 'clubPlans', 'subscriptions'];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const clean = { ...item, shopId: s.shopId }; // shopId da tela e ignorado de proposito
  // Vinculo com a conta do cliente so nasce no agendamento dele; o painel
  // nao forja nem transfere esse vinculo editando a lista de clientes.
  if (collection === 'clients') delete clean.customerAccountId;
  // Assinatura so pode ligar plano e cliente da propria empresa.
  if (collection === 'subscriptions') {
    const plan = db.clubPlans.find(p => p.id === clean.planId && p.shopId === s.shopId);
    const client = db.clients.find(c => c.id === clean.clientId && c.shopId === s.shopId);
    if (!plan || !client) throw new Error('NAO_ENCONTRADO');
    if (!['ativa', 'pausada', 'cancelada'].includes(clean.status)) clean.status = 'ativa';
  }
  if (clean.id) {
    const idx = db[collection].findIndex(x => x.id === clean.id && x.shopId === s.shopId);
    if (idx === -1) throw new Error('NAO_ENCONTRADO'); // item de outra barbearia = nao existe
    db[collection][idx] = { ...db[collection][idx], ...clean };
    if (collection === 'clients' && db[collection][idx].customerAccountId === undefined) {
      delete db[collection][idx].customerAccountId;
    }
    return db[collection][idx];
  }
  clean.id = uid(collection.slice(0, 4));
  db[collection].push(clean);
  return clean;
}

export function adminDelete(db, token, collection, id) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'clients', 'blocks', 'appointments', 'clubPlans', 'subscriptions'];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const before = db[collection].length;
  db[collection] = db[collection].filter(x => !(x.id === id && x.shopId === s.shopId));
  if (db[collection].length === before) throw new Error('NAO_ENCONTRADO');
  return { ok: true };
}

export function adminSetHours(db, token, weekday, open, close) {
  const s = requireSession(db, token);
  const row = db.hours.find(h => h.shopId === s.shopId && h.weekday === weekday);
  if (!row) throw new Error('NAO_ENCONTRADO');
  row.open = open || null;
  row.close = close || null;
  return row;
}

export function adminSetAppointmentStatus(db, token, id, status) {
  const s = requireSession(db, token);
  if (!['confirmado', 'cancelado', 'concluido'].includes(status)) throw new Error('STATUS_INVALIDO');
  const appt = db.appointments.find(a => a.id === id && a.shopId === s.shopId);
  if (!appt) throw new Error('NAO_ENCONTRADO');
  appt.status = status;
  return appt;
}

// ---------- Kora Master (acima das empresas) ----------
// So a conta master chama estas funcoes. Empresa e cliente publico nao
// enxergam o painel master nem sabem que ele existe nas suas telas.
// Toda acao master fica registrada no auditLog (auditoria).
export function masterTotals(db, token) {
  requireMaster(db, token);
  return {
    shops: db.shops.length,
    activeShops: db.shops.filter(s => subscriptionState(s).canLogin).length,
    trialShops: db.shops.filter(s => subscriptionState(s).effective === 'teste').length,
    overdueShops: db.shops.filter(s => subscriptionState(s).effective === 'atrasada').length,
    blockedShops: db.shops.filter(s => !subscriptionState(s).canLogin).length,
    professionals: db.barbers.length,
    clients: db.clients.length,
    appointments: db.appointments.length,
    subscriptions: (db.subscriptions || []).length,
  };
}

export function masterListShops(db, token) {
  requireMaster(db, token);
  return db.shops.map(shop => ({
    id: shop.id, name: shop.name, slug: shop.slug,
    whatsapp: shop.whatsapp || '', active: subscriptionState(shop).canLogin,
    segment: shop.segment || '', city: shop.city || '',
    subscription: subscriptionState(shop),
    ownerEmail: db.users.find(u => u.id === shop.ownerId)?.email || '',
    clientPath: `cliente.html?loja=${encodeURIComponent(shop.slug)}`,
    professionals: db.barbers.filter(b => b.shopId === shop.id).length,
    clients: db.clients.filter(c => c.shopId === shop.id).length,
    appointments: db.appointments.filter(a => a.shopId === shop.id).length,
    subscriptions: (db.subscriptions || []).filter(s => s.shopId === shop.id).length,
  }));
}

export async function masterCreateShop(db, token, {
  name, slug, ownerEmail, ownerPassword, whatsapp = '',
  segment = '', city = '', plan = '', status = 'ativa', trialEndsAt = null, dueAt = null,
} = {}) {
  requireMaster(db, token);
  const n = String(name || '').trim();
  const sl = String(slug || '').trim().toLowerCase();
  const email = String(ownerEmail || '').trim().toLowerCase();
  const password = String(ownerPassword || '');
  const digits = String(whatsapp).replace(/\D/g, '');
  if (n.length < 2) throw new Error('NOME_INVALIDO');
  if (!SLUG_RE.test(sl)) throw new Error('LINK_INVALIDO');
  if (db.shops.some(s => s.slug === sl)) throw new Error('LINK_EM_USO');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('EMAIL_INVALIDO');
  if (db.users.some(u => u.email === email) || customerAccounts(db).some(a => a.email === email)) throw new Error('EMAIL_EM_USO');
  if (password.length < 8) throw new Error('SENHA_FRACA');
  if (digits && (digits.length < 10 || digits.length > 13)) throw new Error('WHATSAPP_INVALIDO');
  const subscription = validateSubscriptionFields({ status, plan, trialEndsAt, dueAt });
  const salt = uid('salt');
  const owner = {
    id: uid('usr'), email, role: 'owner', salt,
    passwordHash: await hashPassword(password, salt),
  };
  const shop = {
    id: uid('shop'), name: n, slug: sl, whatsapp: digits,
    active: !['bloqueada', 'cancelada'].includes(subscription.status),
    subscription, ownerId: owner.id,
    segment: String(segment).trim().slice(0, 60), city: String(city).trim().slice(0, 80),
    instagram: '', coverImage: '', logoImage: '',
    description: '', promoTitle: '', promoText: '', heroTitle: '',
    benefits: DEMO_BENEFITS.map(b => ({ ...b })), units: [],
  };
  db.users.push(owner);
  db.shops.push(shop);
  for (let d = 0; d <= 6; d++) {
    db.hours.push({ shopId: shop.id, weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00' });
  }
  audit(db, 'criar_empresa', shop.id, `${sl} · assinatura ${subscription.status}${subscription.plan ? ` · plano ${subscription.plan}` : ''}`);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

export function masterSetShopActive(db, token, shopId, active) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  shop.active = Boolean(active);
  shop.subscription = {
    ...subscriptionOf(shop),
    status: shop.active ? 'ativa' : 'bloqueada',
  };
  if (!shop.active) {
    // Desativar derruba as sessoes da empresa na hora.
    db.sessions = db.sessions.filter(s => s.shopId !== shop.id);
  }
  audit(db, shop.active ? 'ativar_empresa' : 'desativar_empresa', shop.id, shop.slug);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

// Master muda a assinatura da empresa (ativar, teste, atrasada,
// pausar/bloquear, cancelar, reativar). Empresa comum nunca chama isto:
// requireMaster barra, e o painel do dono nao tem caminho para o status.
export function masterSetSubscription(db, token, shopId, fields = {}) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  shop.subscription = validateSubscriptionFields(fields, shop.subscription);
  shop.active = !['bloqueada', 'cancelada'].includes(shop.subscription.status);
  if (!subscriptionState(shop).canLogin) {
    // Bloqueio derruba as sessoes da empresa na hora.
    db.sessions = db.sessions.filter(s => s.shopId !== shop.id);
  }
  const sub = shop.subscription;
  audit(db, `assinatura_${sub.status}`, shop.id,
    `${shop.slug}${sub.plan ? ` · plano ${sub.plan}` : ''}`
    + `${sub.trialEndsAt ? ` · fim do teste ${sub.trialEndsAt}` : ''}`
    + `${sub.dueAt ? ` · vencimento ${sub.dueAt}` : ''}`);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

export async function masterResetOwnerPassword(db, token, shopId, newPassword) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  const owner = db.users.find(u => u.id === shop.ownerId);
  if (!owner) throw new Error('NAO_ENCONTRADO');
  const password = String(newPassword || '');
  if (password.length < 8) throw new Error('SENHA_FRACA');
  owner.salt = uid('salt');
  owner.passwordHash = await hashPassword(password, owner.salt);
  db.sessions = db.sessions.filter(s => s.userId !== owner.id);
  audit(db, 'redefinir_senha_dono', shop.id, shop.slug);
  return { ok: true };
}

export function masterAuditLog(db, token) {
  requireMaster(db, token);
  return [...(db.auditLog || [])].reverse();
}

// ---------- Parte publica (sem dado de cliente) ----------
// Vitrine de uma empresa: so o que o cliente pode ver. Nunca clientes,
// assinantes, telefones de clientes nem agenda de ninguem.
export function publicShop(db, shopId) {
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  // Assinatura bloqueada/cancelada/teste vencido: vitrine fora do ar.
  // Erro proprio para a tela mostrar indisponivel sem expor o motivo.
  if (!subscriptionState(shop).canPublic) throw new Error('EMPRESA_INDISPONIVEL');
  return {
    id: shop.id,
    name: shop.name,
    slug: shop.slug,
    ...vitrineOf(shop),
    // WhatsApp da LOJA e contato publico que o proprio dono cadastrou
    // para a vitrine. Telefone de CLIENTE nunca entra aqui.
    whatsapp: String(shop.whatsapp || '').replace(/\D/g, ''),
    hasWhatsapp: Boolean(String(shop.whatsapp || '').replace(/\D/g, '')),
    barbers: db.barbers.filter(b => b.shopId === shopId && b.active).map(b => ({ id: b.id, name: b.name })),
    services: db.services.filter(s => s.shopId === shopId && s.active)
      .map(s => ({ id: s.id, name: s.name, durationMin: s.durationMin, priceLabel: s.priceLabel })),
    clubPlans: (db.clubPlans || []).filter(p => p.shopId === shopId && p.active)
      .map(p => ({ id: p.id, name: p.name, description: p.description || '', priceLabel: p.priceLabel })),
    hours: db.hours.filter(h => h.shopId === shopId),
  };
}

// Entrada do cliente pelo link proprio da empresa: cliente.html?loja=<slug>
export function publicShopBySlug(db, slug) {
  const shop = db.shops.find(s => s.slug === String(slug || '').trim().toLowerCase());
  if (!shop) throw new Error('NAO_ENCONTRADO');
  return publicShop(db, shop.id);
}

// ---------- SEO por empresa (skill seo-tx) ----------
// Titulo unico (negocio + servico + cidade), meta description ate 160
// caracteres com chamada para acao, Open Graph completo e schema
// LocalBusiness so com dados que o dono cadastrou na vitrine (dado nao
// confirmado nao entra). Na demonstracao estatica a pagina monta isso no
// navegador; na versao com banco/dominio, o servidor gera o mesmo conteudo
// no HTML de cada empresa, para Google e WhatsApp lerem sem JavaScript.
const SCHEMA_TYPE_BY_SEGMENT = [
  [/barbearia|barber/i, 'BarberShop'],
  [/sal[aã]o|cabelo|beleza/i, 'HairSalon'],
  [/est[eé]tica|spa/i, 'BeautySalon'],
  [/pet|veterin/i, 'PetStore'],
  [/cl[ií]nica|odonto|sa[uú]de/i, 'MedicalClinic'],
  [/tatuagem|tattoo|piercing/i, 'TattooParlor'],
];
const SCHEMA_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function buildSeo(pub, pageUrl = '') {
  const serviceNames = (pub.services || []).map(s => s.name.replace(/\s*\(demonstração\)\s*/gi, '').trim());
  const mainService = serviceNames[0] || 'Agendamento online';
  const place = pub.city ? ` em ${pub.city}` : '';
  const title = `${pub.name} | ${mainService}${place}`;
  const baseDesc = pub.description
    || `${pub.name}: ${serviceNames.slice(0, 3).join(', ') || 'serviços com horário marcado'}${place}.`;
  let description = `${baseDesc.replace(/\s+/g, ' ').trim()} Agende seu horário online.`;
  if (description.length > 160) description = `${description.slice(0, 157).trimEnd()}...`;
  const image = /^https:\/\//i.test(pub.coverImage || '') ? pub.coverImage : '';
  const schemaType = SCHEMA_TYPE_BY_SEGMENT.find(([re]) => re.test(pub.segment || ''))?.[1] || 'LocalBusiness';
  const schema = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    name: pub.name,
    description: baseDesc,
    url: pageUrl || undefined,
    image: image || undefined,
    telephone: pub.whatsapp ? `+${pub.whatsapp.length <= 11 ? '55' : ''}${pub.whatsapp}` : undefined,
    sameAs: pub.instagram ? [`https://www.instagram.com/${pub.instagram}/`] : undefined,
    address: pub.units?.[0]?.address
      ? { '@type': 'PostalAddress', streetAddress: pub.units[0].address, addressLocality: pub.city || undefined }
      : undefined,
    openingHoursSpecification: (pub.hours || [])
      .filter(h => h.open && h.close)
      .map(h => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: SCHEMA_DAYS[h.weekday], opens: h.open, closes: h.close,
      })),
    makesOffer: serviceNames.map(name => ({
      '@type': 'Offer', itemOffered: { '@type': 'Service', name },
    })),
  };
  return {
    title,
    description,
    canonical: pageUrl,
    og: {
      'og:title': title,
      'og:description': description,
      'og:type': 'website',
      'og:url': pageUrl,
      'og:image': image,
      'og:locale': 'pt_BR',
    },
    schema,
  };
}

// Link wa.me com resumo pre-preenchido para o WhatsApp da loja.
// Sem WhatsApp cadastrado (ou invalido), retorna null e a tela so confirma.
export function buildWhatsAppLink(whatsapp, summary) {
  let digits = String(whatsapp || '').replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.length < 12 || digits.length > 13) return null;
  const dateBR = String(summary.date || '').split('-').reverse().join('/');
  const text = [
    `Olá, ${summary.shopName}! Acabei de agendar pelo site.`,
    `Nome: ${summary.clientName}`,
    `Serviço: ${summary.serviceName}`,
    `Profissional: ${summary.barberName}`,
    `Data: ${dateBR} às ${summary.time}`,
  ].join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function toMin(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
function toHHMM(min) { return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }

// Horarios livres de um barbeiro num dia. Retorna so horarios, nunca quem agendou.
export function publicAvailability(db, shopId, barberId, serviceId, dateISO, now = new Date()) {
  const pub = publicShop(db, shopId);
  const service = pub.services.find(s => s.id === serviceId);
  const barber = pub.barbers.find(b => b.id === barberId);
  if (!service || !barber) throw new Error('NAO_ENCONTRADO');
  const date = new Date(`${dateISO}T12:00:00`);
  const dayHours = pub.hours.find(h => h.weekday === date.getDay());
  if (!dayHours?.open) return [];
  const open = toMin(dayHours.open), close = toMin(dayHours.close);
  const busy = [
    ...db.appointments
      .filter(a => a.shopId === shopId && a.barberId === barberId && a.date === dateISO && a.status !== 'cancelado')
      .map(a => [toMin(a.time), toMin(a.time) + a.durationMin]),
    ...db.blocks
      .filter(b => b.shopId === shopId && b.date === dateISO && (!b.barberId || b.barberId === barberId))
      .map(b => [toMin(b.from), toMin(b.to)]),
  ];
  const slots = [];
  for (let t = open; t + service.durationMin <= close; t += 30) {
    const end = t + service.durationMin;
    if (busy.some(([bs, be]) => t < be && bs < end)) continue;
    const slotDate = new Date(`${dateISO}T${toHHMM(t)}:00`);
    if (slotDate <= now) continue;
    slots.push(toHHMM(t));
  }
  return slots;
}

// Agendamento: o cliente ve tudo e escolhe livremente sem login, mas so
// FINALIZA logado na conta de cliente dele. Sem sessao de cliente valida,
// nada e gravado. Nome/telefone vem da conta, nunca de campo solto da tela.
export function publicBook(db, { shopId, barberId, serviceId, date, time, customerToken }, now = new Date()) {
  let account;
  try { account = requireCustomer(db, customerToken).account; }
  catch {
    return { ok: false, error: 'Entre ou crie sua conta de cliente para confirmar o agendamento.' };
  }
  const name = account.name;
  const phone = account.phone.replace(/\D/g, '');
  let slots;
  try { slots = publicAvailability(db, shopId, barberId, serviceId, date, now); }
  catch (e) {
    if (e.message === 'EMPRESA_INDISPONIVEL') {
      return { ok: false, error: 'Agendamentos temporariamente indisponíveis nesta empresa.' };
    }
    return { ok: false, error: 'Empresa, profissional ou serviço não encontrado.' };
  }
  if (!slots.includes(time)) return { ok: false, error: 'Esse horário acabou de ser ocupado. Escolha outro.' };
  const service = db.services.find(s => s.id === serviceId && s.shopId === shopId);
  // Cliente da empresa vinculado a conta: reaproveita o cadastro daquela
  // empresa (inclusive um antigo sem conta, pelo telefone) e atualiza
  // nome/telefone. Cadastro ligado a OUTRA conta nunca e tomado.
  let client = db.clients.find(c => c.shopId === shopId && c.customerAccountId === account.id)
    || db.clients.find(c => c.shopId === shopId && !c.customerAccountId
      && c.phone.replace(/\D/g, '') === phone);
  if (!client) {
    client = { id: uid('cli'), shopId, name, phone: account.phone, notes: '' };
    db.clients.push(client);
  }
  client.name = name;
  client.phone = account.phone;
  client.customerAccountId = account.id;
  const appt = {
    id: uid('appt'), shopId, barberId, serviceId, clientId: client.id,
    customerAccountId: account.id,
    clientName: name, clientPhone: account.phone, date, time,
    durationMin: service.durationMin, status: 'confirmado',
    createdAt: new Date().toISOString(),
  };
  db.appointments.push(appt);
  const shop = db.shops.find(s => s.id === shopId);
  const barber = db.barbers.find(b => b.id === barberId && b.shopId === shopId);
  const summary = {
    shopName: shop.name, serviceName: service.name, barberName: barber.name,
    clientName: name, date, time,
  };
  return {
    ok: true, appointmentId: appt.id, summary,
    whatsappUrl: buildWhatsAppLink(shop.whatsapp, summary),
  };
}
