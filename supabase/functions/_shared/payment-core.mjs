// Nucleo puro do pagamento Kora/Asaas (15/12/2026).
// Sem rede e sem segredo: as Edge Functions importam daqui e os testes
// locais rodam este mesmo arquivo no Node. A chave do Asaas nunca entra
// neste modulo; ela vive so nos secrets do Supabase.

export const PAYMENT_KINDS = ['kora_subscription', 'order', 'appointment'];
export const BILLING_TYPES = ['PIX', 'BOLETO', 'CREDIT_CARD', 'UNDEFINED'];
export const RECURRING_BILLING_TYPES = ['PIX', 'BOLETO', 'UNDEFINED'];
export const DEFAULT_ALLOWED_SHOP_SLUGS = ['tx-studio'];
export const KORA_MONTHLY_CENTS = 12490;

export class PaymentError extends Error {
  constructor(message, status = 400, code = 'payment_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const truthy = value => ['1', 'true', 'yes', 'sim'].includes(
  String(value || '').trim().toLowerCase());

export function paymentConfig(env = {}) {
  const environment = String(env.ASAAS_ENV || 'sandbox').trim().toLowerCase();
  if (!['sandbox', 'production'].includes(environment)) {
    throw new PaymentError('Ambiente de pagamento inválido no servidor.', 500,
      'payment_environment_invalid');
  }
  const allowedShopSlugs = String(
    env.KORA_PAYMENT_ALLOWED_SHOP_SLUGS || DEFAULT_ALLOWED_SHOP_SLUGS.join(','))
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  return {
    enabled: truthy(env.KORA_PAYMENT_ENABLED),
    environment,
    productionApproved: truthy(env.KORA_PAYMENT_PRODUCTION_APPROVED),
    allowedShopSlugs,
    apiBaseUrl: environment === 'production'
      ? 'https://api.asaas.com/v3'
      : 'https://api-sandbox.asaas.com/v3',
    hasApiKey: Boolean(String(env.ASAAS_API_KEY || '').trim()),
    hasWebhookToken: Boolean(String(env.ASAAS_WEBHOOK_TOKEN || '').trim()),
  };
}

export function assertPaymentReady(config) {
  if (!config.enabled) {
    throw new PaymentError(
      'Pagamento pelo site ainda não foi ligado. Finalize pelo WhatsApp da empresa.',
      503, 'payment_disabled');
  }
  if (!config.hasApiKey) {
    throw new PaymentError(
      'Pagamento pelo site ainda não foi configurado no servidor.',
      503, 'payment_key_missing');
  }
  if (config.environment === 'production' && !config.productionApproved) {
    throw new PaymentError(
      'Pagamento real ainda não foi aprovado para produção.',
      503, 'production_not_approved');
  }
  return config;
}

export function assertShopAllowed(config, shopSlug) {
  const slug = String(shopSlug || '').trim().toLowerCase();
  if (!config.allowedShopSlugs.includes(slug)) {
    throw new PaymentError(
      'Pagamento pelo site ainda está em teste e não foi liberado para esta empresa.',
      403, 'shop_not_allowed');
  }
}

// Conta Asaas pessoa fisica do Lucas: recebe a assinatura da Kora e,
// nesta primeira etapa, pagamentos da propria TX Studio. Dinheiro de
// outra empresa (ex.: BHRISA) nao entra na conta pessoal dele: isso so
// abre com subconta (CNPJ) ou conta propria da empresa.
export function assertRecipientAllowed({ kind, shopSlug }) {
  if (kind === 'kora_subscription') return;
  if (String(shopSlug || '').toLowerCase() === 'tx-studio') return;
  throw new PaymentError(
    'Pagamento direto para esta empresa ainda não foi liberado. '
    + 'Ele abre com conta própria da empresa ou subconta, sem misturar '
    + 'o dinheiro dela na conta pessoal da Kora.',
    403, 'recipient_not_allowed');
}

// Duas etapas nas Edge Functions (17/12/2026): espelho da regra do
// banco (mfa_satisfied). Quem NAO ativou o autenticador passa com
// sessao comum (aal1); quem ativou (fator TOTP verificado) so passa
// com sessao forte aal2. Sem isso, sessao so de senha de dono/Master
// criaria/consultaria cobranca pela service role, furando a trava
// que o banco impoe nas tabelas. Cliente final e isento, igual a
// policy payment_charges_read (mfa_satisfied or is_customer): quem
// chama decide a isencao pelo papel, aqui so a regra da sessao.
// factors ausente = nunca ativou (o Auth omite); factors em formato
// inesperado = conferencia falhou, nunca libera (fail-closed).
export function mfaSatisfied({ aal, factors } = {}) {
  if (factors !== undefined && !Array.isArray(factors)) return false;
  const hasVerifiedTotp = (factors || []).some(f =>
    (f?.factor_type === 'totp' || f?.type === 'totp')
    && f?.status === 'verified');
  return !hasVerifiedTotp || aal === 'aal2';
}

export function assertMfaSatisfied(user) {
  if (!mfaSatisfied(user || {})) {
    throw new PaymentError(
      'Sua conta tem verificação em duas etapas. Entre de novo e '
      + 'confirme o código do autenticador para pagar pelo site.',
      403, 'mfa_required');
  }
}

export function normalizeBillingType(value, { recurring = false } = {}) {
  const billingType = String(value || 'PIX').trim().toUpperCase();
  const allowed = recurring ? RECURRING_BILLING_TYPES : BILLING_TYPES;
  if (!allowed.includes(billingType)) {
    throw new PaymentError(recurring
      ? 'Assinatura recorrente aceita Pix, boleto ou escolha na fatura. '
        + 'Cartão recorrente entra depois, com o cartão salvo pelo Asaas.'
      : 'Forma de pagamento inválida. Escolha Pix, boleto ou cartão.',
    400, 'billing_type_invalid');
  }
  return billingType;
}

export function normalizeKind(value) {
  const kind = String(value || '').trim().toLowerCase();
  if (!PAYMENT_KINDS.includes(kind)) {
    throw new PaymentError('Tipo de pagamento inválido.', 400, 'kind_invalid');
  }
  return kind;
}

export function centsToValue(cents) {
  if (!Number.isInteger(cents) || cents <= 0) {
    throw new PaymentError(
      'Este item ainda não tem valor fechado para pagar pelo site.',
      422, 'amount_missing');
  }
  return Math.round(cents) / 100;
}

export function valueToCents(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export function dueDateISO(now = new Date(), billingType = 'PIX') {
  const days = billingType === 'BOLETO' ? 3 : billingType === 'CREDIT_CARD' ? 1 : 1;
  const d = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export function externalReferenceFor(chargeId) {
  return `kora:${chargeId}`;
}

export function parseExternalReference(value) {
  const m = String(value || '').match(
    /^kora:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);
  return m ? m[1].toLowerCase() : null;
}

// CPF/CNPJ so passa pela Edge Function para cadastrar o pagador no
// Asaas. Nao e gravado no banco da Kora nem devolvido para a tela.
export function normalizeTaxId(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (![11, 14].includes(digits.length) || /^(\d)\1+$/.test(digits)) {
    throw new PaymentError('Digite um CPF ou CNPJ válido para gerar a cobrança.',
      400, 'tax_id_invalid');
  }
  const check = (nums, weights) => {
    const sum = nums.reduce((acc, n, i) => acc + n * weights[i], 0);
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  const nums = digits.split('').map(Number);
  let ok;
  if (digits.length === 11) {
    ok = check(nums.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) === nums[9]
      && check(nums.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === nums[10];
  } else {
    ok = check(nums.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === nums[12]
      && check(nums.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === nums[13];
  }
  if (!ok) {
    throw new PaymentError('Digite um CPF ou CNPJ válido para gerar a cobrança.',
      400, 'tax_id_invalid');
  }
  return digits;
}

export function buildCustomerPayload({ name, email, phone, taxId, externalReference }) {
  const cleanName = String(name || '').trim().slice(0, 100);
  if (cleanName.length < 2) {
    throw new PaymentError('Informe o nome de quem vai pagar.', 400, 'payer_name_missing');
  }
  const payload = {
    name: cleanName,
    cpfCnpj: normalizeTaxId(taxId),
    externalReference: String(externalReference || '').slice(0, 100),
    notificationDisabled: false,
  };
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) payload.email = cleanEmail;
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  if (cleanPhone.length >= 10 && cleanPhone.length <= 13) {
    payload.mobilePhone = cleanPhone;
  }
  return payload;
}

export function buildPaymentPayload({
  customerId, billingType, amountCents, dueDate, description, externalReference,
}) {
  return {
    customer: customerId,
    billingType: normalizeBillingType(billingType),
    value: centsToValue(amountCents),
    dueDate,
    description: String(description || 'Pagamento Kora').slice(0, 500),
    externalReference,
  };
}

export function buildSubscriptionPayload({
  customerId, billingType, amountCents, nextDueDate, description, externalReference,
}) {
  return {
    customer: customerId,
    billingType: normalizeBillingType(billingType, { recurring: true }),
    value: centsToValue(amountCents),
    nextDueDate,
    cycle: 'MONTHLY',
    description: String(description || 'Assinatura Kora').slice(0, 500),
    externalReference,
  };
}

const STATUS_BY_EVENT = {
  PAYMENT_CREATED: 'pendente',
  PAYMENT_UPDATED: 'pendente',
  PAYMENT_AWAITING_RISK_ANALYSIS: 'analise',
  PAYMENT_APPROVED_BY_RISK_ANALYSIS: 'pendente',
  PAYMENT_REPROVED_BY_RISK_ANALYSIS: 'recusado',
  PAYMENT_AUTHORIZED: 'autorizado',
  PAYMENT_CONFIRMED: 'pago',
  PAYMENT_RECEIVED: 'pago',
  PAYMENT_CREDIT_CARD_CAPTURE_REFUSED: 'recusado',
  PAYMENT_OVERDUE: 'vencido',
  PAYMENT_DELETED: 'cancelado',
  PAYMENT_RESTORED: 'pendente',
  PAYMENT_REFUNDED: 'estornado',
  PAYMENT_PARTIALLY_REFUNDED: 'estornado_parcial',
  PAYMENT_CHARGEBACK_REQUESTED: 'contestacao',
  PAYMENT_CHARGEBACK_DISPUTE: 'contestacao',
  PAYMENT_AWAITING_CHARGEBACK_REVERSAL: 'contestacao',
};

const STATUS_BY_PROVIDER = {
  PENDING: 'pendente',
  AWAITING_RISK_ANALYSIS: 'analise',
  AUTHORIZED: 'autorizado',
  CONFIRMED: 'pago',
  RECEIVED: 'pago',
  RECEIVED_IN_CASH: 'pago',
  OVERDUE: 'vencido',
  REFUNDED: 'estornado',
  REFUND_REQUESTED: 'estorno_solicitado',
  CHARGEBACK_REQUESTED: 'contestacao',
  CHARGEBACK_DISPUTE: 'contestacao',
  AWAITING_CHARGEBACK_REVERSAL: 'contestacao',
  DUNNING_REQUESTED: 'vencido',
  DUNNING_RECEIVED: 'pago',
  BANK_SLIP_CANCELLED: 'vencido',
  DELETED: 'cancelado',
};

export function paymentStatusFromEvent(event, providerStatus = '') {
  return STATUS_BY_EVENT[String(event || '').toUpperCase()]
    || STATUS_BY_PROVIDER[String(providerStatus || '').toUpperCase()]
    || 'pendente';
}

export function paymentStatusFromProvider(providerStatus) {
  return STATUS_BY_PROVIDER[String(providerStatus || '').toUpperCase()] || 'pendente';
}

// Status nunca anda para tras por aviso fora de ordem: pago nao volta
// para pendente/vencido; estornado/contestacao sao finais para a tela.
const STATUS_RANK = {
  pendente: 1, analise: 2, autorizado: 3, vencido: 4, recusado: 5,
  cancelado: 6, pago: 7, estorno_solicitado: 8, estornado_parcial: 9,
  contestacao: 10, estornado: 11,
};

export function shouldApplyStatus(current, next) {
  if (!next || current === next) return false;
  if (!current) return true;
  return (STATUS_RANK[next] || 0) >= (STATUS_RANK[current] || 0);
}

export function constantTimeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  let diff = left.length ^ right.length;
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i++) {
    diff |= (left.charCodeAt(i % Math.max(left.length, 1)) || 0)
      ^ (right.charCodeAt(i % Math.max(right.length, 1)) || 0);
  }
  return diff === 0 && left.length > 0;
}

export function sanitizeCharge(row = {}) {
  return {
    id: row.id || '',
    kind: row.kind || '',
    shopId: row.shop_id || row.shopId || '',
    orderId: row.order_id || row.orderId || null,
    appointmentId: row.appointment_id || row.appointmentId || null,
    amountCents: row.amount_cents ?? row.amountCents ?? 0,
    billingType: row.billing_type || row.billingType || '',
    status: row.status || 'pendente',
    environment: row.environment || 'sandbox',
    dueDate: row.due_date || row.dueDate || null,
    invoiceUrl: row.invoice_url || row.invoiceUrl || '',
    bankSlipUrl: row.bank_slip_url || row.bankSlipUrl || '',
    boletoLine: row.boleto_line || row.boletoLine || '',
    pixPayload: row.pix_payload || row.pixPayload || '',
    pixQrImage: row.pix_qr_image || row.pixQrImage || '',
    paidAt: row.paid_at || row.paidAt || null,
    createdAt: row.created_at || row.createdAt || null,
  };
}

export function chargeFromAsaasPayment(payment = {}, extra = {}) {
  return {
    asaas_payment_id: payment.id || null,
    asaas_subscription_id: payment.subscription || extra.asaasSubscriptionId || null,
    status: paymentStatusFromProvider(payment.status),
    provider_status: String(payment.status || ''),
    invoice_url: String(payment.invoiceUrl || ''),
    bank_slip_url: String(payment.bankSlipUrl || ''),
    due_date: payment.dueDate || extra.dueDate || null,
    paid_at: ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'].includes(payment.status)
      ? (payment.paymentDate || payment.clientPaymentDate || new Date().toISOString())
      : null,
  };
}

export function idempotencyKeyFor({ kind, targetId, billingType, recurring = false }) {
  return [kind, targetId, billingType, recurring ? 'recorrente' : 'avulso']
    .join(':').toLowerCase();
}
