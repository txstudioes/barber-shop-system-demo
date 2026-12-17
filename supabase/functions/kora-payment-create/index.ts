// Cria cobranca Asaas para assinatura da Kora, pedido ou agendamento.
// Teste inicial: somente TX Studio (allowlist no servidor), sandbox por
// padrao e producao barrada sem aprovacao explicita nos secrets.
// Valor, empresa e dono saem do banco. A tela manda so o alvo, a forma
// de pagamento e o CPF/CNPJ do pagador (nao gravado na Kora).
import {
  PaymentError, assertMfaSatisfied, assertPaymentReady,
  assertRecipientAllowed,
  assertShopAllowed, buildCustomerPayload, buildPaymentPayload,
  buildSubscriptionPayload, chargeFromAsaasPayment, dueDateISO,
  externalReferenceFor, idempotencyKeyFor, normalizeBillingType,
  normalizeKind, normalizeTaxId, paymentConfig, sanitizeCharge, KORA_MONTHLY_CENTS,
} from '../_shared/payment-core.mjs';
import {
  asaasFetch, authenticatedUser, corsHeaders, errorResponse, insertRow,
  json, selectOne, selectRows, updateRows,
} from '../_shared/server.ts';

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requireUuid(value: unknown, label: string): string {
  const id = String(value || '').trim().toLowerCase();
  if (!uuidRe.test(id)) throw new PaymentError(`${label} inválido.`, 400, 'target_invalid');
  return id;
}

async function profileRole(userId: string): Promise<string> {
  const row: any = await selectOne('profiles', `select=role&user_id=eq.${userId}`);
  return row?.role || 'customer';
}

async function isShopProfessional(userId: string, shopId: string) {
  const row: any = await selectOne('shop_professionals',
    `select=id&shop_id=eq.${shopId}&user_id=eq.${userId}&status=eq.active`);
  return Boolean(row?.id);
}

async function shopById(shopId: string) {
  const shop: any = await selectOne('shops',
    `select=id,name,slug,mode,owner_id,active,trial_ends_at,payment_enabled,subscription_status,subscription_monthly_cents,subscription_due_at&id=eq.${shopId}`);
  if (!shop) throw new PaymentError('Empresa não encontrada.', 404, 'shop_not_found');
  return shop;
}

function assertShopChargeable(shop: any) {
  const today = new Date().toISOString().slice(0, 10);
  const allowed = shop.active === true && (
    shop.subscription_status === 'permanente'
    || ['ativa', 'atrasada'].includes(shop.subscription_status)
    || (shop.subscription_status === 'teste'
        && String(shop.trial_ends_at || '') >= today));
  if (!allowed) {
    throw new PaymentError('Esta empresa está pausada e não pode gerar cobrança agora.', 422, 'shop_paused');
  }
  if (shop.payment_enabled !== true) {
    throw new PaymentError('Pagamento pelo site não está liberado para esta empresa. Use o Pix direto da loja.', 422, 'payment_not_enabled');
  }
}

async function payerClient(shopId: string, userId: string) {
  if (!userId) return null;
  return await selectOne('clients',
    `select=name,phone,email&shop_id=eq.${shopId}&customer_user_id=eq.${userId}`);
}

async function resolveTarget(user: { id: string; email: string }, body: any, config: any) {
  const kind = normalizeKind(body.kind);
  const recurring = body.recurring === true;
  if (recurring && kind !== 'kora_subscription') {
    throw new PaymentError('Recorrência automática é só da assinatura da Kora nesta etapa.', 400, 'recurring_invalid');
  }

  if (kind === 'kora_subscription') {
    const shopId = requireUuid(body.shopId, 'Empresa');
    const shop = await shopById(shopId);
    const role = await profileRole(user.id);
    if (role !== 'master' && shop.owner_id !== user.id) {
      throw new PaymentError('Você não tem permissão para pagar a assinatura desta empresa.', 403, 'not_owner');
    }
    assertShopAllowed(config, shop.slug);
    assertRecipientAllowed({ kind, shopSlug: shop.slug });
    const permanent = shop.subscription_status === 'permanente';
    if (permanent && config.environment !== 'sandbox') {
      throw new PaymentError('Esta empresa é permanente e não tem assinatura para pagar.', 422, 'permanent_shop');
    }
    // TX permanente so gera cobranca de teste no sandbox, com o valor
    // padrao da Kora, sem mudar status/mensalidade dela no banco.
    const amountCents = permanent ? KORA_MONTHLY_CENTS : Number(shop.subscription_monthly_cents || 0);
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      throw new PaymentError('Mensalidade desta empresa ainda não foi definida.', 422, 'amount_missing');
    }
    return {
      kind, recurring, shop, amountCents,
      targetId: shop.id,
      description: permanent
        ? `Teste sandbox da assinatura Kora · ${shop.name}`
        : `Assinatura Kora · ${shop.name}`,
      payerName: body.payerName || shop.name,
      payerPhone: body.payerPhone || '',
      testOnly: permanent,
    };
  }

  const role = await profileRole(user.id);
  if (role !== 'customer' && role !== 'professional') {
    throw new PaymentError('Entre com a conta de cliente ou de profissional para cobrar pedido ou agendamento.', 403, 'customer_required');
  }
  // Profissional tambem e cliente: so e cobranca de profissional
  // quando a pagina dele pede; sem a marca, paga o proprio pedido.
  const professional = body.professionalCharge === true;

  if (kind === 'order') {
    const orderId = requireUuid(body.orderId, 'Pedido');
    const order: any = await selectOne('orders',
      `select=id,shop_id,customer_user_id,customer_name,customer_phone,total_cents,payment_status&id=eq.${orderId}`);
    if (!order || (!professional && order.customer_user_id !== user.id)
        || (professional
            && !(await isShopProfessional(user.id, order.shop_id)))) {
      throw new PaymentError('Pedido não encontrado na sua conta.', 404, 'order_not_found');
    }
    if (professional && !order.customer_user_id) {
      throw new PaymentError(
        'Este pedido não tem conta de cliente para cobrança pelo site. Use o Pix direto da loja.',
        422, 'customer_account_missing');
    }
    const shop = await shopById(order.shop_id);
    assertShopChargeable(shop);
    assertShopAllowed(config, shop.slug);
    assertRecipientAllowed({ kind, shopSlug: shop.slug });
    if (order.payment_status === 'pago') {
      throw new PaymentError('Este pedido já está pago.', 409, 'already_paid');
    }
    const client: any = await payerClient(shop.id, order.customer_user_id);
    return {
      kind, recurring: false, shop, amountCents: Number(order.total_cents || 0),
      targetId: order.id, orderId: order.id,
      description: `Pedido ${shop.name}`,
      payerName: order.customer_name || client?.name || '',
      payerPhone: order.customer_phone || client?.phone || '',
      payerUserId: order.customer_user_id,
      payerEmail: client?.email
        || (professional ? String(body.payerEmail || '') : user.email),
      testOnly: false,
    };
  }

  const appointmentId = requireUuid(body.appointmentId, 'Agendamento');
  const appt: any = await selectOne('appointments',
    `select=id,shop_id,client_id,customer_user_id,final_total_cents,status,payment_status,date,time&id=eq.${appointmentId}`);
  if (!appt || (!professional && appt.customer_user_id !== user.id)
      || (professional
          && !(await isShopProfessional(user.id, appt.shop_id)))) {
    throw new PaymentError('Agendamento não encontrado na sua conta.', 404, 'appointment_not_found');
  }
  if (professional && !appt.customer_user_id) {
    throw new PaymentError(
      'Este agendamento não tem conta de cliente para cobrança pelo site. Use o Pix direto da loja.',
      422, 'customer_account_missing');
  }
  if (appt.status === 'cancelado') {
    throw new PaymentError('Agendamento cancelado não pode ser pago.', 409, 'appointment_cancelled');
  }
  const shop = await shopById(appt.shop_id);
  assertShopChargeable(shop);
  assertShopAllowed(config, shop.slug);
  assertRecipientAllowed({ kind, shopSlug: shop.slug });
  if (appt.payment_status === 'pago') {
    throw new PaymentError('Este agendamento já está pago.', 409, 'already_paid');
  }
  if (appt.final_total_cents === null || appt.final_total_cents === undefined) {
    throw new PaymentError(
      'Este serviço ainda não tem valor fechado. Confirme o valor com a empresa antes de pagar pelo site.',
      422, 'amount_missing');
  }
  const client: any = await selectOne('clients',
    `select=name,phone,email&shop_id=eq.${shop.id}&id=eq.${appt.client_id}`);
  return {
    kind, recurring: false, shop,
    amountCents: Number(appt.final_total_cents || 0),
    targetId: appt.id, appointmentId: appt.id,
    description: `Agendamento ${shop.name} · ${appt.date} ${String(appt.time || '').slice(0, 5)}`,
    payerName: client?.name || '',
    payerPhone: client?.phone || '',
    payerUserId: appt.customer_user_id,
    payerEmail: client?.email
      || (professional ? String(body.payerEmail || '') : user.email),
    testOnly: false,
  };
}

async function ensureAsaasCustomer(config: any, target: any, user: any, body: any) {
  normalizeTaxId(body.taxId);
  const payerKind = target.kind === 'kora_subscription' ? 'shop' : 'customer';
  const payerUserId = target.payerUserId || user.id;
  const existing: any = await selectOne('payment_customers',
    `select=*&shop_id=eq.${target.shop.id}&payer_user_id=eq.${payerUserId}&payer_kind=eq.${payerKind}&environment=eq.${config.environment}`);
  if (existing?.asaas_customer_id) return existing.asaas_customer_id;

  if (!target.payerEmail && payerUserId !== user.id) {
    throw new PaymentError('Informe o e-mail do cliente para gerar a cobrança pelo site, ou use o Pix direto da loja.', 422, 'payer_email_missing');
  }
  const externalReference = `kora-customer:${target.shop.id}:${payerUserId}`;
  const created = await asaasFetch(config, '/customers', {
    method: 'POST',
    body: JSON.stringify(buildCustomerPayload({
      name: target.payerName,
      email: target.payerEmail
        || (target.payerUserId === user.id ? user.email : ''),
      phone: target.payerPhone,
      taxId: body.taxId,
      externalReference,
    })),
  });
  if (!created?.id) throw new PaymentError('Asaas não devolveu o cadastro do pagador.', 502, 'asaas_customer_missing');
  await insertRow('payment_customers', {
    shop_id: target.shop.id,
    payer_user_id: payerUserId,
    payer_kind: payerKind,
    environment: config.environment,
    asaas_customer_id: created.id,
    external_reference: externalReference,
  });
  return created.id;
}

async function enrichCharge(config: any, charge: any, payment: any, billingType: string) {
  const patch: Record<string, unknown> = {
    ...chargeFromAsaasPayment(payment),
    updated_at: new Date().toISOString(),
  };
  if (billingType === 'PIX' && payment?.id) {
    const pix = await asaasFetch(config, `/payments/${payment.id}/pixQrCode`);
    patch.pix_payload = String(pix?.payload || '');
    patch.pix_qr_image = String(pix?.encodedImage || '');
  }
  if (billingType === 'BOLETO' && payment?.id) {
    const boleto = await asaasFetch(config, `/payments/${payment.id}/identificationField`)
      .catch(() => null);
    patch.boleto_line = String(boleto?.identificationField || '');
  }
  const rows = await updateRows('payment_charges', `id=eq.${charge.id}`, patch);
  return rows[0] || { ...charge, ...patch };
}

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
    const body = await req.json().catch(() => ({}));
    // Assinatura e ato de dono/Master: quem ativou duas etapas so
    // gera cobranca com sessao aal2 (cliente pagando pedido ou
    // agendamento segue isento, como no banco).
    if (normalizeKind(body.kind) === 'kora_subscription'
        || body.professionalCharge === true) {
      assertMfaSatisfied(user);
    }
    const target = await resolveTarget(user, body, config);
    const billingType = normalizeBillingType(body.billingType, { recurring: target.recurring });
    const idempotencyKey = idempotencyKeyFor({
      kind: target.kind, targetId: target.targetId, billingType,
      recurring: target.recurring,
    });

    if (['order', 'appointment'].includes(target.kind)) {
      const targetFilter = target.kind === 'order'
        ? `order_id=eq.${target.targetId}` : `appointment_id=eq.${target.targetId}`;
      const actives: any[] = await selectRows('payment_charges',
        `select=*&${targetFilter}&environment=eq.${config.environment}`
        + '&status=in.(pendente,analise,autorizado,vencido)'
        + '&order=created_at.desc&limit=5');
      const active = actives.find((c: any) => c.asaas_payment_id);
      if (active) {
        return json({ ok: true, duplicate: true, charge: sanitizeCharge(active) });
      }
    }
    const existing: any = await selectOne('payment_charges',
      `select=*&idempotency_key=eq.${encodeURIComponent(idempotencyKey)}&environment=eq.${config.environment}`);
    if (existing?.asaas_payment_id && !['cancelado', 'recusado', 'estornado', 'vencido'].includes(existing.status)) {
      return json({ ok: true, duplicate: true, charge: sanitizeCharge(existing) });
    }
    if (existing && !existing.asaas_payment_id) {
      // Tentativa anterior caiu antes do Asaas responder: reaproveita a
      // mesma linha/referencia em vez de criar outra cobranca.
      const customerId = await ensureAsaasCustomer(config, target, user, body);
      const dueDate = dueDateISO(new Date(), billingType);
      const payment = await asaasFetch(config, '/payments', {
        method: 'POST',
        body: JSON.stringify(buildPaymentPayload({
          customerId, billingType, amountCents: target.amountCents, dueDate,
          description: target.description,
          externalReference: existing.external_reference,
        })),
      });
      const charge = await enrichCharge(config, existing, payment, billingType);
      return json({ ok: true, duplicate: false, charge: sanitizeCharge(charge) });
    }

    const customerId = await ensureAsaasCustomer(config, target, user, body);
    const dueDate = dueDateISO(new Date(), billingType);
    const attemptKey = existing ? `${idempotencyKey}:apos-${existing.id}-${crypto.randomUUID()}` : idempotencyKey;
    const charge: any = await insertRow('payment_charges', {
      shop_id: target.shop.id,
      kind: target.kind,
      order_id: target.orderId || null,
      appointment_id: target.appointmentId || null,
      payer_user_id: target.payerUserId || user.id,
      amount_cents: target.amountCents,
      billing_type: billingType,
      status: 'pendente',
      environment: config.environment,
      idempotency_key: attemptKey,
      external_reference: 'pendente',
      due_date: dueDate,
      test_only: target.testOnly === true,
      recurring: target.recurring === true,
    });
    const externalReference = externalReferenceFor(charge.id);
    await updateRows('payment_charges', `id=eq.${charge.id}`, {
      external_reference: externalReference,
    });
    charge.external_reference = externalReference;

    if (target.recurring) {
      const existingSub: any = await selectOne('payment_subscriptions',
        `select=*&shop_id=eq.${target.shop.id}&environment=eq.${config.environment}&status=eq.ativa`);
      let subscription = existingSub;
      if (!subscription) {
        const created = await asaasFetch(config, '/subscriptions', {
          method: 'POST',
          body: JSON.stringify(buildSubscriptionPayload({
            customerId, billingType, amountCents: target.amountCents,
            nextDueDate: dueDate, description: target.description,
            externalReference,
          })),
        });
        subscription = await insertRow('payment_subscriptions', {
          shop_id: target.shop.id,
          environment: config.environment,
          asaas_subscription_id: created.id,
          asaas_customer_id: customerId,
          billing_type: billingType,
          amount_cents: target.amountCents,
          status: 'ativa',
          next_due_date: created.nextDueDate || dueDate,
          external_reference: externalReference,
        });
      }
      const payments = await asaasFetch(config,
        `/subscriptions/${subscription.asaas_subscription_id}/payments?limit=10`);
      const first = (payments?.data || []).find((p: any) =>
        ['PENDING', 'OVERDUE'].includes(p.status)) || payments?.data?.[0];
      if (!first?.id) {
        return json({
          ok: true, recurring: true,
          message: 'Assinatura recorrente criada. A primeira cobrança aparece assim que o Asaas gerar.',
          charge: sanitizeCharge(charge),
        });
      }
      await updateRows('payment_charges', `id=eq.${charge.id}`, {
        asaas_subscription_id: subscription.asaas_subscription_id,
      });
      const enriched = await enrichCharge(config, charge, first, billingType);
      return json({ ok: true, recurring: true, charge: sanitizeCharge(enriched) });
    }

    const payment = await asaasFetch(config, '/payments', {
      method: 'POST',
      body: JSON.stringify(buildPaymentPayload({
        customerId, billingType, amountCents: target.amountCents, dueDate,
        description: target.description, externalReference,
      })),
    });
    const enriched = await enrichCharge(config, charge, payment, billingType);
    return json({ ok: true, duplicate: false, charge: sanitizeCharge(enriched) });
  } catch (err) {
    return errorResponse(err);
  }
});
