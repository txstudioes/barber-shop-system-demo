// Pagina do profissional (17/12/2026): login separado, convite do
// dono, permissoes operacionais e nenhuma porta para configuracao ou
// financeiro do dono.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  professionalContextFromRow, professionalInviteUrl,
  professionalRegisterClient, professionalSetProductStock,
  professionalBookAppointment, professionalCancelAppointment,
  professionalConfirmPickup, ownerCreateProfessionalInvite,
  fetchAllCustomersForPdf,
} from '../js/real.js';
import { resolveRoute, RESERVED_ROUTES } from '../js/routes.js';
import { PROFESSIONAL_SESSION_KEY } from '../js/supabase.js';

let n = 0; const ok = () => { n++; };
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const session = { access_token: 'x', user: { id: 'prof-1', email: 'p@e.com' } };
const shopId = '11111111-1111-4111-8111-111111111111';

// Rota limpa reservada: nenhuma empresa rouba /profissional.
assert.ok(RESERVED_ROUTES.includes('profissional')); ok();
assert.deepEqual(resolveRoute('/profissional'),
  { screen: 'profissional.html', clean: 'profissional', base: '/' }); ok();
assert.equal(resolveRoute('/profissional.html').clean, 'profissional'); ok();
assert.ok(read('_redirects').includes('/profissional /profissional.html 200')); ok();
assert.ok(read('scripts/build-cloudflare.sh').includes('profissional.html')); ok();
assert.ok(!JSON.parse(read('_routes.json')).exclude.includes('/bhrisa'), 'bhrisa passa pelo middleware'); ok();
assert.ok(read('functions/_middleware.js').includes("'profissional'")); ok();
assert.ok(read('404.html').includes("rest === 'profissional'")); ok();
assert.ok(read('index.html').includes('href="profissional"')); ok();

// Convite: link limpo com token codificado, sem guardar token no cliente.
assert.equal(professionalInviteUrl('a b+c', 'https://koraagenda.com.br/'),
  'https://koraagenda.com.br/profissional?convite=a%20b%2Bc'); ok();

// Contexto nao vaza Pix desligado nem assinatura/financeiro.
const ctx = professionalContextFromRow({
  professional_id: 'p1', professional_name: 'Ana', barber_id: null,
  shop_id: shopId, shop_name: 'Loja', shop_slug: 'loja',
  shop_mode: 'catalogo', pix_enabled: false, pix_key: 'segredo',
  pix_receiver_name: 'Loja', payment_enabled: false,
  subscription_monthly_cents: 12490,
});
assert.equal(ctx.shop.pixKey, ''); ok();
assert.equal(ctx.shop.pixReceiverName, ''); ok();
assert.ok(!('subscription' in ctx.shop)); ok();
assert.ok(!JSON.stringify(ctx).includes('12490')); ok();

// Acoes chamam as RPC certas com a sessao do profissional.
const calls = [];
const rpc = async (name, args, sess) => {
  calls.push({ name, args, sess });
  if (name === 'owner_create_professional_invite') {
    return [{ professional_id: 'p1', name: args.p_name,
      email: args.p_email, status: 'invited',
      invite_token: 'token-limpo', invite_expires_at: '2026-12-24' }];
  }
  if (name === 'shop_account_customers_export') return [];
  return [{ product_id: args.p_product, stock_qty: args.p_qty,
    available: args.p_qty > 0 }];
};
const deps = { session, rpc };
await professionalRegisterClient(shopId, {
  name: ' Cliente ', email: 'c@e.com', phone: '27999998888',
  cpf: '529.982.247-25', address: { street: 'Rua A', number: '10' },
}, deps);
assert.equal(calls.at(-1).name, 'professional_register_client'); ok();
assert.equal(calls.at(-1).args.p_cpf, '52998224725'); ok();
assert.equal(calls.at(-1).args.p_address.street, 'Rua A'); ok();
const stock = await professionalSetProductStock(shopId, 'prod-1', 0, deps);
assert.equal(stock.available, false); ok();
assert.equal(calls.at(-1).args.p_qty, 0); ok();
await professionalBookAppointment(shopId, {
  clientId: 'c1', barberId: 'b1', serviceId: 's1',
  date: '2026-12-18', time: '10:00',
  products: [{ productId: 'prod-1', qty: 2 }],
}, deps);
assert.equal(calls.at(-1).name, 'professional_book_appointment'); ok();
assert.deepEqual(calls.at(-1).args.p_products,
  [{ product_id: 'prod-1', size: '', qty: 2 }]); ok();
await professionalCancelAppointment(shopId, 'a1', deps);
assert.equal(calls.at(-1).name, 'professional_cancel_appointment'); ok();
await professionalConfirmPickup(shopId, 'o1', deps);
assert.equal(calls.at(-1).name, 'professional_confirm_pickup'); ok();
const invite = await ownerCreateProfessionalInvite(shopId,
  { name: 'Ana', email: 'ana@e.com', barberId: 'b1' }, deps);
assert.equal(invite.inviteToken, 'token-limpo'); ok();

// PDF usa a sessao do profissional quando pedido.
let pdfSessionKey = '';
await fetchAllCustomersForPdf(shopId, {
  ensureSession: async key => { pdfSessionKey = key; return session; },
  rpc, sessionKey: PROFESSIONAL_SESSION_KEY,
});
assert.equal(pdfSessionKey, PROFESSIONAL_SESSION_KEY); ok();

// Tela: todas as permissoes pedidas, sem aba de configuracao/financeiro.
const page = read('profissional.html');
for (const trecho of ['Cadastrar cliente', 'E-mail (opcional)', 'CPF (opcional)',
  'Endereço (opcional)', 'Baixar PDF dos clientes', 'Quantidade em estoque',
  'Agendar horário', 'Desmarcar', 'Confirmar retirada', 'Cobrança',
  'Pix direto da loja', 'Minha escala', 'seu login de profissional',
  'PROFESSIONAL_SESSION_KEY', 'v=20261220f']) {
  assert.ok(page.includes(trecho), trecho); ok();
}
for (const proibido of ['Configurações da conta', 'Pagar assinatura',
  'Pix direto da sua loja', 'Entrega e frete da sua loja',
  'subscription', 'monthlyCents']) {
  assert.ok(!page.includes(proibido), proibido); ok();
}

// Dono cria convite, desativa e monta escala na aba Profissionais,
// inclusive em catalogo (sem esconder a aba).
const admin = read('admin.html');
for (const trecho of ['Acesso do profissional', 'Convidar profissional',
  'Criar convite', 'Escala de trabalho', 'koraagenda.com.br/profissional',
  'Quantidade em estoque']) {
  assert.ok(admin.includes(trecho), trecho); ok();
}
assert.ok(!admin.includes(
  "['agenda', 'services', 'barbers', 'club', 'hours']")); ok();

// Banco: vinculo, convite com hash, escala, estoque, CPF so 3 ultimos,
// RPCs travadas e nenhuma policy profissional em shops/config.
const migration = read('supabase/migrations/20261217100000_profissional.sql');
for (const trecho of ['shop_professionals', 'professional_shifts',
  'invite_token_hash', "encode(sha256(v_token::bytea), 'hex')",
  'is_shop_professional', 'owner_create_professional_invite',
  'accept_professional_invite', 'professional_context',
  'professional_register_client', 'professional_set_product_stock',
  'professional_book_appointment', 'professional_cancel_appointment',
  'professional_confirm_pickup', 'stock_qty', 'cpf_last3',
  "right(v_cpf, 3)", 'shop_account_customers_export',
  'not public.is_shop_professional(p_shop)']) {
  assert.ok(migration.includes(trecho), trecho); ok();
}
assert.ok(!/create policy professional[^\n]*on public\.shops/.test(migration)); ok();
assert.ok(!migration.includes('create policy professional_read on public.promo_codes')); ok();
assert.ok(!migration.includes('create policy professional_read on public.club_plans')); ok();
assert.ok(migration.includes(
  "kind in ('order', 'appointment')")); ok();
assert.ok(read('sql/schema.sql').includes(
  'migration 20261217100000')); ok();

// Cobranca pelo site: profissional so pedido/agendamento da empresa
// dele; assinatura continua dono/Master.
const create = read('supabase/functions/kora-payment-create/index.ts');
assert.ok(create.includes("role !== 'customer' && role !== 'professional'")); ok();
assert.ok(create.includes('isShopProfessional(user.id, order.shop_id)')); ok();
assert.ok(create.includes('isShopProfessional(user.id, appt.shop_id)')); ok();
assert.ok(create.includes("role !== 'master' && shop.owner_id !== user.id")); ok();
const status = read('supabase/functions/kora-payment-status/index.ts');
assert.ok(status.includes("['order', 'appointment'].includes(charge.kind)")); ok();


// Revisao 17/12: furos de fluxo corrigidos.
{
  const mig = read('supabase/migrations/20261217100000_profissional.sql');
  const prof = read('profissional.html');
  const admin = read('admin.html');
  const real = read('js/real.js');
  const core = read('js/core.js');
  const create = read('supabase/functions/kora-payment-create/index.ts');
  const status = read('supabase/functions/kora-payment-status/index.ts');
  ok(mig.includes('clients_shop_id_phone_key'),
    'constraint antiga de telefone cai pelo nome real');
  ok(mig.includes('on delete set null (barber_id)'),
    'apagar barbeiro vinculado nao quebra FK composta');
  ok(mig.includes('owner_cancel_professional_invite')
    && admin.includes('Cancelar convite'),
    'dono cancela convite pendente');
  ok(mig.includes('email_confirmed_at is not null'),
    'aceite exige e-mail confirmado');
  ok(prof.includes('kora-professional-invite')
    && prof.includes('emailRedirectTo')
    && prof.includes('resolveRecoverySession'),
    'convite sobrevive confirmacao e recuperacao volta ao profissional');
  ok(prof.includes('missingTarget')
    && !prof.includes('chargeTarget = options[0]?.value || \'\';\n  }\n  const target'),
    'cobrar item pago nao troca de alvo em silencio');
  ok(real.includes("['customer', 'professional'].includes(role)"),
    'profissional continua cliente na vitrine');
  ok(create.includes('assertShopChargeable')
    && create.includes('normalizeTaxId(body.taxId)')
    && create.includes("status=in.(pendente,analise,autorizado,vencido)")
    && create.includes('crypto.randomUUID()'),
    'edge confere empresa/pagamento, CPF, duplicada e retry');
  ok(status.includes('payment_not_enabled'),
    'status profissional confere pagamento liberado');
  ok(core.includes("'profissional', 'privacidade'"),
    'slugs profissional/privacidade reservados no nucleo');
  ok(mig.includes('telefone e e-mail sao de clientes diferentes')
    && mig.includes('v_customer')
    && mig.includes('horario ja pago'),
    'cadastro sem fundir, agendamento liga conta, pago nao desmarca');
}

console.log(`profissional: ${n} ok`);
