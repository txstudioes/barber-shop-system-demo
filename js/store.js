// Persistencia local da DEMONSTRACAO (dados ficticios no navegador).
// Em producao, esta camada e trocada pelo banco com RLS (ver sql/schema.sql);
// as regras de isolamento continuam as mesmas, reforcadas no banco.
import { seedDemo } from './core.js';

const KEY = 'barber-shop-system-demo-v1';

export async function loadDb() {
  const raw = localStorage.getItem(KEY);
  if (raw) { try { return JSON.parse(raw); } catch { /* recria abaixo */ } }
  const db = await seedDemo();
  saveDb(db);
  return db;
}

export function saveDb(db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}
