// Persistencia local da DEMONSTRACAO (dados ficticios no navegador).
// Em producao, esta camada e trocada pelo banco com RLS (ver sql/schema.sql);
// as regras de isolamento continuam as mesmas, reforcadas no banco.
import { seedDemo, hashPassword } from './core.js';

const KEY = 'barber-shop-system-demo-v1';

// Migra dados salvos por versoes anteriores (sem slug/whatsapp/clube/master)
// sem apagar o que ja foi testado no navegador.
async function migrate(db) {
  db.clubPlans = db.clubPlans || [];
  db.subscriptions = db.subscriptions || [];
  db.auditLog = db.auditLog || [];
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
    if (shop.whatsapp === undefined) shop.whatsapp = '';
    if (shop.active === undefined) shop.active = true;
  }
  if (!(db.users || []).some(u => u.role === 'master')) {
    // Conta master ficticia de demonstracao (ver README). Sem credencial real.
    const salt = 'salt_demo_master';
    db.users.push({
      id: 'usr_demo_master', email: 'master@kora.demo', role: 'master',
      salt, passwordHash: await hashPassword('demo-master-123', salt),
    });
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
