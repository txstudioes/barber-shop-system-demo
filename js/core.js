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
  const shopA = { id: 'shop_demo_a', name: 'Barbearia Demonstração A', slug: 'demo-a', whatsapp: '', active: true, ownerId: ownerA.id };
  const shopB = { id: 'shop_demo_b', name: 'Salão de Beleza Demonstração B', slug: 'demo-b', whatsapp: '', active: true, ownerId: ownerB.id };
  const shopRA = { id: 'shop_demo_ra', name: 'Barbearia RA (demonstração)', slug: 'barbearia-ra', whatsapp: '', active: true, ownerId: ownerRA.id };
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
  if (shop.active === false) return { ok: false, error: 'Empresa desativada. Fale com a Kora.' };
  const session = {
    token: uid('tok'), userId: user.id, shopId: shop.id, role,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  };
  db.sessions.push(session);
  return { ok: true, token: session.token, role, shopName: shop.name };
}

export function logout(db, token) {
  db.sessions = db.sessions.filter(s => s.token !== token);
}

// Resolve a sessao da EMPRESA ou lanca. E a unica porta do painel do dono.
// Sessao master nao entra aqui (shopId nulo): master usa as funcoes master*.
function requireSession(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || !s.shopId) throw new Error('NAO_AUTORIZADO');
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop || shop.active === false) throw new Error('NAO_AUTORIZADO');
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

// Dados da propria empresa, incluindo o link do cliente.
export function adminShop(db, token) {
  const s = requireSession(db, token);
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  return {
    id: shop.id, name: shop.name, slug: shop.slug, whatsapp: shop.whatsapp || '',
    clientPath: `cliente.html?loja=${encodeURIComponent(shop.slug)}`,
  };
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Dono edita a propria empresa: nome, link (slug) e WhatsApp da loja.
// Nunca alcanca outra empresa: o alvo vem sempre da sessao.
export function adminUpdateShop(db, token, { name, slug, whatsapp } = {}) {
  const s = requireSession(db, token);
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  if (name !== undefined) {
    const n = String(name).trim();
    if (n.length < 2) throw new Error('NOME_INVALIDO');
    shop.name = n;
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
  return adminShop(db, token);
}

export function adminUpsert(db, token, collection, item) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'clients', 'blocks', 'clubPlans', 'subscriptions'];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const clean = { ...item, shopId: s.shopId }; // shopId da tela e ignorado de proposito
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
    activeShops: db.shops.filter(s => s.active !== false).length,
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
    whatsapp: shop.whatsapp || '', active: shop.active !== false,
    ownerEmail: db.users.find(u => u.id === shop.ownerId)?.email || '',
    clientPath: `cliente.html?loja=${encodeURIComponent(shop.slug)}`,
    professionals: db.barbers.filter(b => b.shopId === shop.id).length,
    clients: db.clients.filter(c => c.shopId === shop.id).length,
    appointments: db.appointments.filter(a => a.shopId === shop.id).length,
    subscriptions: (db.subscriptions || []).filter(s => s.shopId === shop.id).length,
  }));
}

export async function masterCreateShop(db, token, { name, slug, ownerEmail, ownerPassword, whatsapp = '' } = {}) {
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
  if (db.users.some(u => u.email === email)) throw new Error('EMAIL_EM_USO');
  if (password.length < 8) throw new Error('SENHA_FRACA');
  if (digits && (digits.length < 10 || digits.length > 13)) throw new Error('WHATSAPP_INVALIDO');
  const salt = uid('salt');
  const owner = {
    id: uid('usr'), email, role: 'owner', salt,
    passwordHash: await hashPassword(password, salt),
  };
  const shop = { id: uid('shop'), name: n, slug: sl, whatsapp: digits, active: true, ownerId: owner.id };
  db.users.push(owner);
  db.shops.push(shop);
  for (let d = 0; d <= 6; d++) {
    db.hours.push({ shopId: shop.id, weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00' });
  }
  audit(db, 'criar_empresa', shop.id, sl);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

export function masterSetShopActive(db, token, shopId, active) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  shop.active = Boolean(active);
  if (!shop.active) {
    // Desativar derruba as sessoes da empresa na hora.
    db.sessions = db.sessions.filter(s => s.shopId !== shop.id);
  }
  audit(db, shop.active ? 'ativar_empresa' : 'desativar_empresa', shop.id, shop.slug);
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
  // Empresa desativada pelo master: vitrine e agendamento fora do ar.
  if (!shop || shop.active === false) throw new Error('NAO_ENCONTRADO');
  return {
    id: shop.id,
    name: shop.name,
    slug: shop.slug,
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

// Agendamento publico: revalida tudo no ato (nao confia no que a tela mostrou).
export function publicBook(db, { shopId, barberId, serviceId, date, time, clientName, clientPhone }, now = new Date()) {
  const name = String(clientName || '').trim();
  const phone = String(clientPhone || '').replace(/\D/g, '');
  if (name.length < 2) return { ok: false, error: 'Informe seu nome.' };
  if (phone.length < 10 || phone.length > 13) return { ok: false, error: 'Informe um telefone válido com DDD.' };
  let slots;
  try { slots = publicAvailability(db, shopId, barberId, serviceId, date, now); }
  catch { return { ok: false, error: 'Barbearia, barbeiro ou serviço não encontrado.' }; }
  if (!slots.includes(time)) return { ok: false, error: 'Esse horário acabou de ser ocupado. Escolha outro.' };
  const service = db.services.find(s => s.id === serviceId && s.shopId === shopId);
  let client = db.clients.find(c => c.shopId === shopId && c.phone.replace(/\D/g, '') === phone);
  if (!client) {
    client = { id: uid('cli'), shopId, name, phone: clientPhone, notes: '' };
    db.clients.push(client);
  }
  const appt = {
    id: uid('appt'), shopId, barberId, serviceId, clientId: client.id,
    clientName: name, clientPhone, date, time,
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
