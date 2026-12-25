// Fila de verificacao final 17/12/2026 (itens sem decisao do Lucas):
// selo/credencial demo fora das telas reais, privacidade cobrindo
// pagamento do cliente/Pix direto/Asaas, OG sem mascote, vendas em
// validacao honesta, schema consolidado e MFA nas Edge Functions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  assertMfaSatisfied, mfaSatisfied, PaymentError,
} from '../supabase/functions/_shared/payment-core.mjs';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
let n = 0; const ok = () => { n++; };
const has = (text, trecho) => { assert.ok(text.includes(trecho), trecho); ok(); };
const lacks = (text, trecho) => { assert.ok(!text.includes(trecho), trecho); ok(); };

// 1) Telas reais sem selo KORA REAL e sem credencial demo visivel;
// demo so com ?demo=1, etiquetada, e selo so no painel demo.
for (const page of ['index.html', 'admin.html', 'master.html', 'cliente.html']) {
  lacks(read(page), 'KORA REAL');
}
for (const page of ['index.html', 'admin.html', 'master.html']) {
  const html = read(page);
  has(html, 'id="demoHint"');
  has(html, "get('demo') === '1'");
  assert.match(html, /class="[^"]*hidden" id="demoHint"/, page); ok();
  lacks(html, 'placeholder="dono@demo-a.local"');
  lacks(html, 'placeholder="master@kora.demo"');
}
for (const page of ['admin.html', 'master.html']) {
  const html = read(page);
  has(html, "classList.toggle('hidden', realMode)");
  has(html, '<span class="demo-pill hidden" id="modePillSide">DEMONSTRAÇÃO</span>');
}

// 2) Privacidade: Pix direto, pagamento pelo site/Asaas e CPF da
// cobranca nao guardado na Kora.
const privacidade = read('privacidade.html');
for (const trecho of [
  'Pix direto na chave da empresa',
  'sem passar pela Kora',
  'Pagamento pelo site (quando a empresa tem esse recurso liberado)',
  'não fica guardado no banco da Kora',
  'dados do cartão são informados na página do Asaas',
  'A Kora não guarda número de cartão',
]) has(privacidade, trecho);

// 3) OG: arquivo 1200x630 (dimensao do SOF do JPEG), mesma URL.
const og = readFileSync(new URL('../assets/brand/og-kora.jpg', import.meta.url));
assert.equal(og[0], 0xff); assert.equal(og[1], 0xd8); ok();
let dims = null;
for (let i = 2; i + 9 < og.length;) {
  if (og[i] !== 0xff) break;
  const marker = og[i + 1];
  const len = og.readUInt16BE(i + 2);
  if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4
      && marker !== 0xc8 && marker !== 0xcc) {
    dims = [og.readUInt16BE(i + 7), og.readUInt16BE(i + 5)];
    break;
  }
  i += 2 + len;
}
assert.deepEqual(dims, [1200, 630]); ok();

// 5) Vendas (25/12/2026): redireciona para a pagina principal com
// os planos atuais; sem lista de espera nem preco divergente.
const vendas = read('vendas.html');
for (const trecho of [
  'url=/kora/',
  'Essencial R$ 124,90/mês',
  'implantação a partir de R$ 349',
]) has(vendas, trecho);
lacks(vendas, 'lista de espera');
lacks(vendas, '1.124,90');
lacks(vendas, 'quero%20assinar');

// 6) Schema consolidado: pagamento/Pix/frete/MFA presentes, na ordem
// Asaas -> liberado -> Pix -> frete (view publica final com tudo).
const schema = read('sql/schema.sql');
for (const trecho of [
  'create table if not exists public.payment_charges',
  'public.kora_apply_asaas_event',
  'new.payment_status is distinct from old.payment_status',
  'add column if not exists payment_enabled boolean not null default false;',
  'new.payment_enabled is distinct from old.payment_enabled',
  'add column if not exists pix_enabled boolean not null default false,',
  'case when pix_enabled then pix_key end as pix_key,',
  "add column if not exists fulfillment_type text not null default ''",
  'new.fulfillment_type is distinct from old.fulfillment_type',
  'new.delivery_address is distinct from old.delivery_address',
  'p_fulfillment_type text default \'\'',
  'public.mfa_satisfied()',
]) has(schema, trecho);
const ordem = [
  'create table if not exists public.payment_charges',
  'add column if not exists payment_enabled',
  'add column if not exists pix_enabled',
  'add column if not exists pickup_enabled',
].map(t => schema.indexOf(t));
assert.ok(ordem.every((v, i) => v >= 0 && (i === 0 || v > ordem[i - 1])),
  'ordem da consolidacao'); ok();

// 7) MFA nas Edge Functions: regra pura espelha mfa_satisfied.
const totp = [{ factor_type: 'totp', status: 'verified' }];
assert.equal(mfaSatisfied({ aal: 'aal1', factors: undefined }), true); ok();
assert.equal(mfaSatisfied({ aal: 'aal1', factors: [] }), true); ok();
assert.equal(mfaSatisfied({ aal: 'aal1', factors: totp }), false); ok();
assert.equal(mfaSatisfied({ aal: 'aal2', factors: totp }), true); ok();
assert.equal(mfaSatisfied({ aal: 'aal2', factors: 'quebrado' }), false); ok();
assert.equal(mfaSatisfied({
  aal: 'aal1', factors: [{ factor_type: 'totp', status: 'unverified' }],
}), true); ok();
assert.throws(() => assertMfaSatisfied({ aal: 'aal1', factors: totp }),
  err => err instanceof PaymentError && err.code === 'mfa_required'); ok();
const create = read('supabase/functions/kora-payment-create/index.ts');
has(create, "normalizeKind(body.kind) === 'kora_subscription'");
has(create, 'assertMfaSatisfied(user)');
const status = read('supabase/functions/kora-payment-status/index.ts');
has(status, "profile?.role || 'customer') !== 'customer'");
has(status, 'assertMfaSatisfied(user)');
const server = read('supabase/functions/_shared/server.ts');
has(server, 'factors: user.factors');

console.log(`fila-final-17-12: ${n} ok`);
