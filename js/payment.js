// Tela de pagamento Kora/Asaas (15/12/2026).
// Cartao nao e digitado aqui: a pessoa paga na fatura hospedada do
// Asaas. Pix mostra QR/copia e cola, boleto mostra linha digitavel e
// PDF. Enquanto o servidor nao ligar, a tela diz isso sem fingir.
import {
  COMPANY_SESSION_KEY, CUSTOMER_SESSION_KEY, SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL, ensureSession, friendlyError,
} from './supabase.js?v=20261215aa';
import { escapeHtml, formatBRL } from './core.js?v=20261215aa';

export const PAYMENT_METHODS = [
  { value: 'PIX', label: 'Pix' },
  { value: 'BOLETO', label: 'Boleto' },
  { value: 'CREDIT_CARD', label: 'Cartão' },
  { value: 'UNDEFINED', label: 'Escolher na fatura' },
];

export function paymentStatusLabel(status) {
  return {
    pendente: 'Aguardando pagamento',
    analise: 'Pagamento em análise',
    autorizado: 'Cartão autorizado',
    pago: 'Pago',
    vencido: 'Vencido',
    recusado: 'Recusado',
    cancelado: 'Cancelado',
    estorno_solicitado: 'Estorno solicitado',
    estornado_parcial: 'Estornado parcialmente',
    contestacao: 'Em contestação',
    estornado: 'Estornado',
  }[status] || 'Aguardando pagamento';
}

async function callFunction(name, sessionKey, payload) {
  const session = await ensureSession(sessionKey);
  if (!session) throw new Error('Entre na sua conta para pagar pelo site.');
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    throw new Error(friendlyError(err));
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Não consegui gerar o pagamento agora.');
  }
  return data;
}

export const createPayment = (sessionKey, payload) =>
  callFunction('kora-payment-create', sessionKey, payload);
export const paymentStatus = (sessionKey, chargeId) =>
  callFunction('kora-payment-status', sessionKey, { chargeId });

function chargeHtml(charge) {
  if (!charge) return '';
  const sandbox = charge.environment === 'sandbox'
    ? '<p class="payment-test">TESTE SANDBOX: nenhum dinheiro real é movimentado.</p>' : '';
  const pix = charge.pixPayload ? `
    ${charge.pixQrImage ? `<img class="payment-qr" alt="QR Code Pix" src="data:image/png;base64,${escapeHtml(charge.pixQrImage)}">` : ''}
    <label>Pix copia e cola</label>
    <textarea readonly rows="3" data-pix-payload>${escapeHtml(charge.pixPayload)}</textarea>
    <button type="button" class="ghost" data-copy-pix>Copiar código Pix</button>` : '';
  const boleto = charge.boletoLine || charge.bankSlipUrl ? `
    ${charge.boletoLine ? `<label>Linha digitável do boleto</label>
      <textarea readonly rows="2" data-boleto-line>${escapeHtml(charge.boletoLine)}</textarea>
      <button type="button" class="ghost" data-copy-boleto>Copiar linha digitável</button>` : ''}
    ${charge.bankSlipUrl ? `<a class="btnlink ghostlink" target="_blank" rel="noopener" href="${escapeHtml(charge.bankSlipUrl)}">Abrir boleto em PDF</a>` : ''}` : '';
  const invoice = charge.invoiceUrl
    ? `<a class="btnlink" target="_blank" rel="noopener" href="${escapeHtml(charge.invoiceUrl)}">Abrir fatura segura do Asaas</a>` : '';
  return `<div class="payment-result" data-payment-result>
    ${sandbox}
    <p><strong>${escapeHtml(paymentStatusLabel(charge.status))}</strong>
      · ${escapeHtml(formatBRL(charge.amountCents || 0))}
      ${charge.dueDate ? `· vence em ${escapeHtml(String(charge.dueDate).split('-').reverse().join('/'))}` : ''}</p>
    ${pix}${boleto}${invoice}
    ${charge.status !== 'pago'
      ? '<button type="button" class="ghost" data-refresh-payment>Já paguei, conferir agora</button>' : ''}
  </div>`;
}

export function mountPaymentPanel(el, {
  sessionKey = CUSTOMER_SESSION_KEY,
  kind,
  shopId = '',
  orderId = '',
  appointmentId = '',
  amountCents = null,
  title = 'Pagar pelo site',
  recurring = false,
  testOnly = false,
} = {}) {
  if (!el) return null;
  const methods = recurring
    ? PAYMENT_METHODS.filter(m => m.value !== 'CREDIT_CARD')
    : PAYMENT_METHODS;
  el.innerHTML = `<section class="payment-panel" aria-label="${escapeHtml(title)}">
    <h3>${escapeHtml(title)}</h3>
    ${testOnly ? '<p class="payment-test">TESTE NA TX STUDIO: cobrança sandbox, sem dinheiro real e sem mudar a assinatura permanente.</p>' : ''}
    ${amountCents ? `<p class="sub">Total: <strong>${escapeHtml(formatBRL(amountCents))}</strong></p>` : ''}
    <label>Forma de pagamento</label>
    <div class="payment-methods" role="radiogroup" aria-label="Forma de pagamento">
      ${methods.map((m, i) => `<label class="payment-method">
        <input type="radio" name="payMethod-${kind}-${orderId || appointmentId || shopId}" value="${m.value}" ${i === 0 ? 'checked' : ''}>
        <span>${m.label}</span></label>`).join('')}
    </div>
    ${recurring ? '<label class="payment-check"><input type="checkbox" data-recurring checked> Repetir todo mês automaticamente</label>' : ''}
    <label>CPF ou CNPJ de quem vai pagar</label>
    <input data-tax-id inputmode="numeric" autocomplete="off" placeholder="Somente números">
    <p class="sub">O documento vai só para gerar a cobrança no Asaas e não fica salvo na Kora. Cartão é digitado na fatura segura do Asaas, nunca aqui.</p>
    <button type="button" data-create-payment>Gerar pagamento</button>
    <div class="msg" data-payment-msg role="status"></div>
    <div data-payment-output></div>
  </section>`;

  const msg = (text, ok) => {
    const box = el.querySelector('[data-payment-msg]');
    box.textContent = text;
    box.className = `msg ${ok ? 'ok' : 'err'}`;
  };
  let currentCharge = null;
  let pollTimer = null;
  const stopPolling = () => { if (pollTimer) clearInterval(pollTimer); pollTimer = null; };
  const renderCharge = charge => {
    currentCharge = charge;
    const output = el.querySelector('[data-payment-output]');
    output.innerHTML = chargeHtml(charge);
    const copy = async (selector, label) => {
      const field = output.querySelector(selector);
      if (!field) return;
      field.select();
      try { await navigator.clipboard.writeText(field.value); }
      catch { document.execCommand?.('copy'); }
      msg(`${label} copiado.`, true);
    };
    output.querySelector('[data-copy-pix]')?.addEventListener('click',
      () => copy('[data-pix-payload]', 'Código Pix'));
    output.querySelector('[data-copy-boleto]')?.addEventListener('click',
      () => copy('[data-boleto-line]', 'Linha digitável'));
    output.querySelector('[data-refresh-payment]')?.addEventListener('click',
      () => refresh(true));
    if (charge?.status === 'pago') {
      stopPolling();
      msg('Pagamento confirmado. Obrigado!', true);
    }
  };
  const refresh = async (announce = false) => {
    if (!currentCharge?.id) return;
    try {
      const data = await paymentStatus(sessionKey, currentCharge.id);
      renderCharge(data.charge);
      if (announce && data.charge.status !== 'pago') {
        msg('Ainda não confirmou. Se acabou de pagar, espere um pouco e confira de novo.', true);
      }
    } catch (err) {
      if (announce) msg(friendlyError(err), false);
    }
  };

  el.querySelector('[data-create-payment]').onclick = async event => {
    const btn = event.currentTarget;
    const billingType = el.querySelector('input[type="radio"]:checked')?.value || 'PIX';
    const taxId = el.querySelector('[data-tax-id]').value;
    if (!String(taxId || '').replace(/\D/g, '')) {
      msg('Digite o CPF ou CNPJ de quem vai pagar.', false);
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Gerando pagamento...';
    try {
      const data = await createPayment(sessionKey, {
        kind, shopId, orderId, appointmentId, billingType, taxId,
        recurring: recurring && el.querySelector('[data-recurring]')?.checked === true,
      });
      el.querySelector('[data-tax-id]').value = '';
      renderCharge(data.charge);
      msg(data.duplicate
        ? 'Essa cobrança já existia. Reaproveitei a mesma, sem duplicar.'
        : 'Cobrança gerada. Pague pelo Pix, boleto ou fatura segura.', true);
      stopPolling();
      if (data.charge?.status !== 'pago') {
        pollTimer = setInterval(() => refresh(false), 8000);
      }
    } catch (err) {
      msg(friendlyError(err), false);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Gerar pagamento';
    }
  };
  return { stopPolling, refresh };
}

export function mountOwnerPayment(el, { shop, realMode }) {
  if (!el) return null;
  if (!realMode) {
    el.innerHTML = `<section class="payment-panel">
      <h3>Pagamento pelo site</h3>
      <p class="sub">DEMONSTRAÇÃO: pagamento real só aparece na conta verdadeira, começando pela TX Studio em teste sandbox.</p>
    </section>`;
    return null;
  }
  const permanent = shop.subscription?.status === 'permanente';
  const isTx = shop.slug === 'tx-studio';
  if (!isTx && permanent) {
    el.innerHTML = `<section class="payment-panel">
      <h3>Pagamento pelo site</h3>
      <p class="sub">Sua empresa é permanente na Kora, sem mensalidade para pagar. Pagamento direto dos seus clientes abre depois, com conta própria ou subconta, sem misturar seu dinheiro na conta pessoal da Kora.</p>
    </section>`;
    return null;
  }
  // Se ja existe cobranca aberta (inclusive ciclo novo da assinatura),
  // mostra ela primeiro em vez de gerar outra.
  callFunction('kora-payment-status', COMPANY_SESSION_KEY, { shopId: shop.id })
    .then(data => {
      const open = data.charge && data.charge.status !== 'pago';
      if (!open) return;
      el.innerHTML = `<section class="payment-panel">
        <h3>${permanent ? 'Teste de pagamento na TX Studio' : 'Assinatura da Kora'}</h3>
        ${chargeHtml(data.charge)}
      </section>`;
      el.querySelector('[data-refresh-payment]')?.addEventListener('click', async () => {
        const fresh = await paymentStatus(COMPANY_SESSION_KEY, data.charge.id).catch(() => null);
        if (fresh?.charge) {
          el.querySelector('.payment-result').outerHTML = chargeHtml(fresh.charge);
        }
      });
    })
    .catch(() => { /* pagamento desligado: painel abaixo explica ao gerar */ });
  return mountPaymentPanel(el, {
    sessionKey: COMPANY_SESSION_KEY,
    kind: 'kora_subscription',
    shopId: shop.id,
    amountCents: permanent ? 11990 : shop.subscription?.monthlyCents,
    title: permanent ? 'Testar pagamento na TX Studio' : 'Pagar assinatura da Kora',
    recurring: !permanent,
    testOnly: permanent && isTx,
  });
}
