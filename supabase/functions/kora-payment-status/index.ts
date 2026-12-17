// Consulta status de uma cobranca da propria conta/empresa.
// Webhook e a fonte principal; esta funcao so relê o banco e, se ainda
// pendente, confere uma vez no Asaas para a tela nao ficar presa.
import {
  PaymentError, assertMfaSatisfied, assertPaymentReady,
  chargeFromAsaasPayment,
  paymentConfig, sanitizeCharge, shouldApplyStatus,
} from '../_shared/payment-core.mjs';
import {
  asaasFetch, authenticatedUser, corsHeaders, errorResponse, json,
  rpc, selectOne,
} from '../_shared/server.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Método inválido.' }, 405);
  try {
    const config = assertPaymentReady(paymentConfig({
      ASAAS_ENV: Deno.env.get('ASAAS_ENV'),
      ASAAS_API_KEY: Deno.env.get('ASAAS_API_KEY'),
      ASAAS_WEBHOOK_TOKEN: Deno.env.get('ASAAS_WEBHOOK_TOKEN'),
      KORA_PAYMENT_ENABLED: Deno.env.get('KORA_PAYMENT_ENABLED'),
      KORA_PAYMENT_PRODUCTION_APPROVED: Deno.env.get('KORA_PAYMENT_PRODUCTION_APPROVED'),
      KORA_PAYMENT_ALLOWED_SHOP_SLUGS: Deno.env.get('KORA_PAYMENT_ALLOWED_SHOP_SLUGS'),
    }));
    const user = await authenticatedUser(req);
    // Dono/Master consultando cobranca: mesma trava de duas etapas
    // do banco. Cliente consultando a propria cobranca e isento.
    const profile: any = await selectOne('profiles',
      `select=role&user_id=eq.${user.id}`);
    if ((profile?.role || 'customer') !== 'customer') {
      assertMfaSatisfied(user);
    }
    const body = await req.json().catch(() => ({}));
    const chargeId = String(body.chargeId || '').trim().toLowerCase();
    const shopId = String(body.shopId || '').trim().toLowerCase();
    let charge: any = null;
    if (/^[0-9a-f-]{36}$/.test(chargeId)) {
      charge = await selectOne('payment_charges', `select=*&id=eq.${chargeId}`);
    } else if (/^[0-9a-f-]{36}$/.test(shopId)) {
      charge = await selectOne('payment_charges',
        `select=*&shop_id=eq.${shopId}&kind=eq.kora_subscription&order=created_at.desc`);
      if (!charge) return json({ ok: true, charge: null });
    } else {
      throw new PaymentError('Cobrança inválida.', 400, 'charge_invalid');
    }
    if (!charge) throw new PaymentError('Cobrança não encontrada.', 404, 'charge_not_found');
    const shop: any = await selectOne('shops', `select=owner_id,active,subscription_status,trial_ends_at,payment_enabled&id=eq.${charge.shop_id}`);
    let professional = false;
    if (['order', 'appointment'].includes(charge.kind)) {
      const link: any = await selectOne('shop_professionals',
        `select=id&shop_id=eq.${charge.shop_id}&user_id=eq.${user.id}&status=eq.active`);
      professional = Boolean(link?.id);
      if (professional) assertMfaSatisfied(user);
    }
    const allowed = charge.payer_user_id === user.id
      || shop?.owner_id === user.id
      || profile?.role === 'master'
      || professional;
    if (!allowed) throw new PaymentError('Você não tem acesso a esta cobrança.', 403, 'charge_forbidden');
    if (professional && charge.payer_user_id !== user.id
        && shop?.owner_id !== user.id && profile?.role !== 'master') {
      const today = new Date().toISOString().slice(0, 10);
      const shopAllowed = shop?.active === true && (
        shop.subscription_status === 'permanente'
        || ['ativa', 'atrasada'].includes(shop.subscription_status)
        || (shop.subscription_status === 'teste'
            && String(shop.trial_ends_at || '') >= today));
      if (!shopAllowed || shop?.payment_enabled !== true) {
        throw new PaymentError('Pagamento pelo site não está liberado para esta empresa agora.', 422, 'payment_not_enabled');
      }
    }

    if (charge.asaas_payment_id && ['pendente', 'analise', 'autorizado', 'vencido'].includes(charge.status)) {
      const payment = await asaasFetch(config, `/payments/${charge.asaas_payment_id}`)
        .catch(() => null);
      if (payment) {
        const mapped = chargeFromAsaasPayment(payment);
        if (shouldApplyStatus(charge.status, mapped.status)) {
          await rpc('kora_apply_asaas_event', {
            p_provider_event_id: `status-check:${charge.asaas_payment_id}:${payment.status}`,
            p_event_type: 'STATUS_CHECK',
            p_asaas_payment_id: charge.asaas_payment_id,
            p_external_reference: charge.external_reference,
            p_status: mapped.status,
            p_provider_status: mapped.provider_status,
            p_amount_cents: Math.round(Number(payment.value || 0) * 100),
            p_paid_at: mapped.paid_at,
            p_environment: config.environment,
            p_due_date: payment.dueDate || null,
          });
          charge = await selectOne('payment_charges', `select=*&id=eq.${charge.id}`) || charge;
        }
      }
    }
    return json({ ok: true, charge: sanitizeCharge(charge) });
  } catch (err) {
    return errorResponse(err);
  }
});
