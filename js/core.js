// Barber Shop System v1 - nucleo de regras (TX Studio)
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
  const mkOwner = async (email, password) => {
    const salt = uid('salt');
    return { id: uid('usr'), email, salt, passwordHash: await hashPassword(password, salt) };
  };
  const ownerA = await mkOwner('dono@demo-a.local', 'demo-a-123');
  const ownerB = await mkOwner('dono@demo-b.local', 'demo-b-123');
  const shopA = { id: 'shop_demo_a', name: 'Barbearia Demonstração A', ownerId: ownerA.id };
  const shopB = { id: 'shop_demo_b', name: 'Barbearia Demonstração B', ownerId: ownerB.id };
  const hours = () => [0, 1, 2, 3, 4, 5, 6].map(d => ({
    weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00',
  }));
  return {
    demo: true,
    users: [ownerA, ownerB],
    shops: [shopA, shopB],
    barbers: [
      { id: 'barb_a1', shopId: shopA.id, name: 'Barbeiro Demo 1', active: true },
      { id: 'barb_a2', shopId: shopA.id, name: 'Barbeiro Demo 2', active: true },
      { id: 'barb_b1', shopId: shopB.id, name: 'Barbeiro Demo 3', active: true },
    ],
    services: [
      { id: 'serv_a1', shopId: shopA.id, name: 'Corte (demonstração)', durationMin: 40, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_a2', shopId: shopA.id, name: 'Barba (demonstração)', durationMin: 30, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_b1', shopId: shopB.id, name: 'Corte (demonstração)', durationMin: 40, priceLabel: 'Consultar valor', active: true },
    ],
    hours: [
      ...hours().map(h => ({ ...h, shopId: shopA.id })),
      ...hours().map(h => ({ ...h, shopId: shopB.id })),
    ],
    blocks: [],
    clients: [
      { id: 'cli_a1', shopId: shopA.id, name: 'Cliente Demonstração', phone: '(00) 00000-0000', notes: '' },
    ],
    appointments: [],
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
  const shop = db.shops.find(s => s.ownerId === user.id);
  if (!shop) return { ok: false, error: 'Conta sem barbearia vinculada.' };
  const session = {
    token: uid('tok'), userId: user.id, shopId: shop.id,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  };
  db.sessions.push(session);
  return { ok: true, token: session.token, shopName: shop.name };
}

export function logout(db, token) {
  db.sessions = db.sessions.filter(s => s.token !== token);
}

// Resolve a sessao ou lanca. E a unica porta de entrada do painel.
function requireSession(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now()) throw new Error('NAO_AUTORIZADO');
  return s;
}

// ---------- Painel do dono (tudo filtrado pela barbearia da sessao) ----------
export function adminList(db, token, collection) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'hours', 'blocks', 'clients', 'appointments'];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  return db[collection].filter(item => item.shopId === s.shopId);
}

export function adminUpsert(db, token, collection, item) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'clients', 'blocks'];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const clean = { ...item, shopId: s.shopId }; // shopId da tela e ignorado de proposito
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
  const allowed = ['barbers', 'services', 'clients', 'blocks', 'appointments'];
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

// ---------- Parte publica (sem dado de cliente) ----------
export function publicShop(db, shopId) {
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  return {
    id: shop.id,
    name: shop.name,
    barbers: db.barbers.filter(b => b.shopId === shopId && b.active).map(b => ({ id: b.id, name: b.name })),
    services: db.services.filter(s => s.shopId === shopId && s.active)
      .map(s => ({ id: s.id, name: s.name, durationMin: s.durationMin, priceLabel: s.priceLabel })),
    hours: db.hours.filter(h => h.shopId === shopId),
  };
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
  return { ok: true, appointmentId: appt.id };
}
