// Tela de pagamento Kora/Asaas (15/12/2026).
// Cartao nao e digitado aqui: a pessoa paga na fatura hospedada do
// Asaas. Pix mostra QR/copia e cola, boleto mostra linha digitavel e
// PDF. Enquanto o servidor nao ligar, a tela diz isso sem fingir.
//
// Checkout bonito (item 4 do design, 16/12/2026): codigo proprio,
// inspirado na referencia de pagamento do Lucas sem copiar nada dela.
// Mesmo fluxo de sempre (forma, CPF/CNPJ so para gerar a cobranca,
// gerar, pagar, conferir), agora com etapas visiveis, resumo claro com
// total vindo de quem chama (nunca inventado aqui), vidro consistente
// com os itens 1 a 3 e estados processando/sucesso/erro discretos.
// Nenhum preco, cartao ou confirmacao e fingido: sucesso so aparece
// quando o servidor devolve a cobranca como paga.
import {
  COMPANY_SESSION_KEY, CUSTOMER_SESSION_KEY, PROFESSIONAL_SESSION_KEY,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL, ensureSession, friendlyError,
} from './supabase.js?v=20261219b';
import { escapeHtml, formatBRL } from './core.js?v=20261219b';

export const PAYMENT_METHODS = [
  { value: 'PIX', label: 'Pix', hint: 'QR Code e copia e cola' },
  { value: 'BOLETO', label: 'Boleto', hint: 'Linha digitável e PDF' },
  { value: 'CREDIT_CARD', label: 'Cartão', hint: 'Na fatura segura do Asaas' },
  { value: 'UNDEFINED', label: 'Escolher na fatura', hint: 'Você decide ao abrir a fatura' },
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

// Aviso de taxas para a empresa (pedido do Lucas, 17/12/2026): fica
// no rodape do painel e perto de onde a empresa ativa pagamento,
// bem especifico, para ninguem receber menos e achar que faltou
// dinheiro ou que a Kora/TX Studio descontou. Valores sao as taxas
// padrao publicadas pelo Asaas em dezembro de 2026 (paginas oficiais
// de precos e do Pix, conferidas em 17/12/2026); como as proprias
// paginas mostram valores diferentes por promocao/contrato, o texto
// fala em faixa e manda conferir a taxa da conta. Nao prometer valor
// fechado aqui.
export function paymentFeesNoticeHtml() {
  return `<div class="payment-fees-notice">
    <strong>Taxas de pagamento, leia antes de vender</strong>
    <p><strong>Pix direto na sua chave:</strong> o dinheiro vai direto
      para a sua conta, sem taxa da Kora e sem taxa do Asaas. Seu banco
      pode cobrar conforme o tipo da sua conta, principalmente conta
      de empresa.</p>
    <p><strong>Pagamento pelo site via Asaas:</strong> o Asaas desconta
      a taxa dele antes de repassar, então o valor que cai na sua conta
      é menor que o valor da venda. Isso não é desconto da Kora nem da
      TX Studio.</p>
    <p>Taxas padrão publicadas pelo Asaas em dezembro de 2026: Pix e
      boleto de <strong>R$ 0,79 a R$ 1,99 por pagamento recebido</strong>,
      conforme promoção de conta nova e contrato; cartão de débito
      <strong>R$ 0,35 + 1,89%</strong>; cartão de crédito
      <strong>R$ 0,49 + 1,99% a 4,29%</strong>, conforme o número de
      parcelas e a promoção.</p>
    <p>Exemplo: numa venda de R$ 100,00 no Pix pelo Asaas, você recebe
      entre <strong>R$ 98,01 e R$ 99,21</strong>.</p>
    <p>As taxas podem mudar e variam por contrato. Confira sempre a
      taxa da sua conta no Asaas, em Menu do usuário &gt; Taxas, antes
      de precificar.</p>
  </div>`;
}

// Estado visual da cobranca: sucesso so com pago confirmado pelo
// servidor; recusado/vencido/cancelado/estornado pedem atencao; o
// resto segue aguardando (com conferencia automatica, como antes).
export function paymentStateKind(status) {
  if (status === 'pago') return 'success';
  if (['recusado', 'vencido', 'cancelado', 'estornado'].includes(status)) {
    return 'error';
  }
  return 'pending';
}
const TERMINAL_STATUSES = ['pago', 'recusado', 'vencido', 'cancelado', 'estornado'];

// Icones proprios, traco simples na cor do texto (sem emoji).
const svg = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
  aria-hidden="true" focusable="false">${paths}</svg>`;
const METHOD_ICONS = {
  PIX: svg('<path d="M12 3.5 20.5 12 12 20.5 3.5 12Z"/><circle cx="12" cy="12" r="2.6"/>'),
  BOLETO: svg('<path d="M4 5v14M8 5v14M11 5v14M15.5 5v14M18 5v14M21 5v14"/>'),
  CREDIT_CARD: svg('<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M6.5 15h4"/>'),
  UNDEFINED: svg('<path d="M6 3.5h9L19 7.5v13H6Z"/><path d="M14.5 3.5v4.5H19M9 12h6M9 15.5h6"/>'),
};
const STATE_ICONS = {
  success: svg('<path class="checkout-check" d="m5 12.5 4.5 4.5L19 7.5"/>'),
  pending: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  error: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v5.5M12 16.4v.1"/>'),
  processing: '<span class="checkout-spinner" aria-hidden="true"></span>',
};
const LOCK_ICON = svg('<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>');

// Etapas do checkout: lista de verdade para leitor de tela, com a
// etapa atual marcada e as concluidas com visto (nunca so cor).
export function checkoutStepsHtml(labels, current, allDone = false, doneFlags = null) {
  return `<ol class="checkout-steps">${labels.map((item, i) => {
    const [label, sub] = Array.isArray(item) ? item : [item, ''];
    const done = allDone || (doneFlags ? Boolean(doneFlags[i]) : i < current);
    const isCurrent = !allDone && i === current;
    return `<li class="checkout-step${done ? ' done' : ''}${isCurrent ? ' current' : ''}"
      ${isCurrent ? 'aria-current="step"' : ''}>
      <span class="checkout-step-num" aria-hidden="true">${done ? '✓' : i + 1}</span>
      <span class="checkout-step-label"><strong>${escapeHtml(label)}</strong>${
        sub ? `<small>${escapeHtml(sub)}</small>` : ''}${
        done ? '<span class="sr-only"> (concluído)</span>' : ''}</span>
    </li>`;
  }).join('')}</ol>`;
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
  const kind = paymentStateKind(charge.status);
  const method = PAYMENT_METHODS.find(m => m.value === charge.billingType);
  const sandbox = charge.environment === 'sandbox'
    ? '<p class="payment-test">TESTE SANDBOX: nenhum dinheiro real é movimentado.</p>' : '';
  const pix = charge.pixPayload ? `
    ${charge.pixQrImage ? `<img class="payment-qr" data-img-fallback="note" alt="QR Code Pix" src="data:image/png;base64,${escapeHtml(charge.pixQrImage)}">` : ''}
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
  return `<div class="payment-result" data-payment-result data-state="${kind}">
    ${sandbox}
    <div class="checkout-state checkout-state-${kind}">
      <span class="checkout-state-icon" aria-hidden="true">${STATE_ICONS[kind]}</span>
      <span class="checkout-state-text">
        <strong>${escapeHtml(paymentStatusLabel(charge.status))}</strong>
        <small>${escapeHtml(formatBRL(charge.amountCents || 0))}${
          method ? ` · ${escapeHtml(method.label)}` : ''}${
          charge.dueDate ? ` · vence em ${escapeHtml(String(charge.dueDate).split('-').reverse().join('/'))}` : ''}</small>
      </span>
    </div>
    ${pix}${boleto}${invoice}
    ${charge.status !== 'pago'
      ? '<button type="button" class="ghost" data-refresh-payment>Já paguei, conferir agora</button>' : ''}
  </div>`;
}

// Liga copiar/conferir de um resultado de cobranca. Reusado a cada
// redesenho (inclusive na cobranca aberta do dono), para nenhum botao
// ficar morto depois de conferir. Conferir tem trava de duplo clique.
function bindChargeActions(root, { onRefresh, onCopied } = {}) {
  if (!root) return;
  const copy = async (btn, selector, label) => {
    const field = root.querySelector(selector);
    if (!field || btn.disabled) return;
    field.select();
    try { await navigator.clipboard.writeText(field.value); }
    catch { document.execCommand?.('copy'); }
    const original = btn.textContent;
    btn.textContent = 'Copiado ✓';
    setTimeout(() => { if (btn.isConnected) btn.textContent = original; }, 1600);
    onCopied?.(`${label} copiado.`);
  };
  root.querySelector('[data-copy-pix]')?.addEventListener('click',
    event => copy(event.currentTarget, '[data-pix-payload]', 'Código Pix'));
  root.querySelector('[data-copy-boleto]')?.addEventListener('click',
    event => copy(event.currentTarget, '[data-boleto-line]', 'Linha digitável'));
  const refreshBtn = root.querySelector('[data-refresh-payment]');
  if (refreshBtn && onRefresh) {
    refreshBtn.addEventListener('click', async () => {
      if (refreshBtn.disabled) return;
      refreshBtn.disabled = true;
      refreshBtn.setAttribute('aria-busy', 'true');
      refreshBtn.innerHTML = `${STATE_ICONS.processing} Conferindo...`;
      try { await onRefresh(); }
      finally {
        if (refreshBtn.isConnected) {
          refreshBtn.disabled = false;
          refreshBtn.removeAttribute('aria-busy');
          refreshBtn.textContent = 'Já paguei, conferir agora';
        }
      }
    });
  }
}

let panelCounter = 0;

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
  enabled = true,
  // Aviso de taxas so na tela da empresa (perto de ativar/pagar);
  // no checkout do cliente nao entra, para nao confundir quem paga.
  feesNotice = false,
  payerName = '', payerPhone = '', payerEmail = '',
} = {}) {
  if (!el) return null;
  // Empresa sem pagamento liberado: painel nao existe na tela. Sem
  // Pix/boleto/cartao/CPF para a pessoa preencher e so depois ler
  // que esta em teste; o caminho dela e o WhatsApp da loja.
  if (enabled !== true) { el.innerHTML = ''; return null; }
  const uid = `kora-pay-${++panelCounter}`;
  const methods = recurring
    ? PAYMENT_METHODS.filter(m => m.value !== 'CREDIT_CARD')
    : PAYMENT_METHODS;
  // Valor inicial vem de quem chama (total registrado no banco);
  // quando a cobranca nasce, o valor dela manda e o resumo se
  // corrige, para a tela nunca mostrar um total velho ao lado do
  // QR/boleto com outro valor.
  let knownAmount = Number(amountCents) > 0 ? Number(amountCents) : null;
  const stepLabels = ['Forma de pagamento', 'Seus dados', 'Pagar e confirmar'];
  el.innerHTML = `<section class="payment-panel checkout-panel" data-state="idle"
      aria-label="${escapeHtml(title)}">
    <div class="checkout-head">
      <h3>${escapeHtml(title)}</h3>
      <span class="checkout-secure">${LOCK_ICON} Pagamento seguro</span>
    </div>
    <div data-checkout-steps>${checkoutStepsHtml(stepLabels, 0)}</div>
    ${testOnly ? '<p class="payment-test">TESTE NA TX STUDIO: cobrança sandbox, sem dinheiro real e sem mudar a assinatura permanente.</p>' : ''}
    ${feesNotice ? paymentFeesNoticeHtml() : ''}
    <div class="checkout-summary" aria-label="Resumo do pagamento">
      <div class="checkout-summary-line">
        <span>Forma escolhida</span>
        <strong data-summary-method>${escapeHtml(methods[0].label)}</strong>
      </div>
      ${recurring ? `<div class="checkout-summary-line">
        <span>Repetição</span>
        <strong data-summary-recurring>Todo mês, automática</strong>
      </div>` : ''}
      <div class="checkout-summary-line checkout-summary-total">
        <span>Total</span>
        <strong data-summary-total>${knownAmount
          ? escapeHtml(formatBRL(knownAmount))
          : '<small>Confirmado ao gerar a cobrança</small>'}</strong>
      </div>
    </div>
    <fieldset class="payment-fieldset">
      <legend>Forma de pagamento</legend>
      <div class="payment-methods">
        ${methods.map((m, i) => `<label class="payment-method">
          <input type="radio" name="payMethod-${kind}-${orderId || appointmentId || shopId}-${uid}" value="${m.value}" ${i === 0 ? 'checked' : ''}>
          <span class="payment-method-icon" aria-hidden="true">${METHOD_ICONS[m.value] || ''}</span>
          <span class="payment-method-text"><strong>${m.label}</strong><small>${m.hint}</small></span>
          <span class="payment-method-check" aria-hidden="true">✓</span>
        </label>`).join('')}
      </div>
    </fieldset>
    ${recurring ? '<label class="payment-check"><input type="checkbox" data-recurring checked> Repetir todo mês automaticamente</label>' : ''}
    <label for="${uid}-tax">CPF ou CNPJ de quem vai pagar</label>
    <input id="${uid}-tax" data-tax-id inputmode="numeric" autocomplete="off"
      placeholder="Somente números" aria-describedby="${uid}-tax-hint">
    <p class="sub" id="${uid}-tax-hint">O documento vai só para gerar a cobrança no Asaas e não fica salvo na Kora. Cartão é digitado na fatura segura do Asaas, nunca aqui.</p>
    <button type="button" class="checkout-submit" data-create-payment>${
      knownAmount ? `Gerar pagamento · ${escapeHtml(formatBRL(knownAmount))}` : 'Gerar pagamento'}</button>
    <div class="msg payment-msg" data-payment-msg role="status" aria-live="polite"></div>
    <div data-payment-output></div>
  </section>`;

  const panel = el.querySelector('.payment-panel');
  const stepsBox = el.querySelector('[data-checkout-steps]');
  const setSteps = (current, allDone = false) => {
    stepsBox.innerHTML = checkoutStepsHtml(stepLabels, current, allDone);
  };
  const setState = state => { panel.dataset.state = state; };
  const msg = (text, ok) => {
    const box = el.querySelector('[data-payment-msg]');
    box.textContent = text;
    box.className = `msg payment-msg ${ok ? 'ok' : 'err'}`;
  };
  const taxField = el.querySelector('[data-tax-id]');
  taxField.addEventListener('input', () => taxField.removeAttribute('aria-invalid'));
  el.querySelectorAll('input[type="radio"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const chosen = methods.find(m => m.value === radio.value);
      el.querySelector('[data-summary-method]').textContent = chosen?.label || '';
      if (panel.dataset.state === 'idle') setSteps(1);
    });
  });
  el.querySelector('[data-recurring]')?.addEventListener('change', event => {
    el.querySelector('[data-summary-recurring]').textContent =
      event.currentTarget.checked ? 'Todo mês, automática' : 'Só desta vez';
  });

  let currentCharge = null;
  let pollTimer = null;
  let creating = false;
  let refreshing = false;
  const stopPolling = () => { if (pollTimer) clearInterval(pollTimer); pollTimer = null; };
  const renderCharge = charge => {
    if (!el.isConnected) { stopPolling(); return; }
    currentCharge = charge;
    if (Number(charge?.amountCents) > 0) {
      knownAmount = Number(charge.amountCents);
      const totalEl = el.querySelector('[data-summary-total]');
      if (totalEl) totalEl.textContent = formatBRL(knownAmount);
    }
    const output = el.querySelector('[data-payment-output]');
    output.innerHTML = chargeHtml(charge);
    bindChargeActions(output, {
      onRefresh: () => refresh(true),
      onCopied: text => msg(text, true),
    });
    const stateKind = paymentStateKind(charge?.status);
    setState(stateKind);
    setSteps(2, charge?.status === 'pago');
    if (TERMINAL_STATUSES.includes(charge?.status)) stopPolling();
    if (charge?.status === 'pago') {
      msg('Pagamento confirmado. Obrigado!', true);
    }
  };
  const refresh = async (announce = false) => {
    // Painel remontado (carrinho/agendamento redesenhado) deixa o
    // antigo fora da tela: ele para de conferir em vez de seguir
    // buscando cobranca para um elemento que ninguem ve.
    if (!el.isConnected) { stopPolling(); return; }
    if (!currentCharge?.id || refreshing) return;
    refreshing = true;
    try {
      const data = await paymentStatus(sessionKey, currentCharge.id);
      renderCharge(data.charge);
      if (announce && data.charge.status !== 'pago') {
        msg('Ainda não confirmou. Se acabou de pagar, espere um pouco e confira de novo.', true);
      }
    } catch (err) {
      if (announce) msg(friendlyError(err), false);
    } finally {
      refreshing = false;
    }
  };

  el.querySelector('[data-create-payment]').onclick = async event => {
    const btn = event.currentTarget;
    if (creating || btn.disabled) return;
    const billingType = el.querySelector('input[type="radio"]:checked')?.value || 'PIX';
    const taxId = taxField.value;
    if (!String(taxId || '').replace(/\D/g, '')) {
      taxField.setAttribute('aria-invalid', 'true');
      msg('Digite o CPF ou CNPJ de quem vai pagar.', false);
      taxField.focus();
      return;
    }
    creating = true;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    panel.setAttribute('aria-busy', 'true');
    setState('processing');
    setSteps(2);
    btn.innerHTML = `${STATE_ICONS.processing} Gerando pagamento...`;
    try {
      const data = await createPayment(sessionKey, {
        kind, shopId, orderId, appointmentId, billingType, taxId,
        payerName, payerPhone, payerEmail,
        professionalCharge: sessionKey === PROFESSIONAL_SESSION_KEY,
        recurring: recurring && el.querySelector('[data-recurring]')?.checked === true,
      });
      taxField.value = '';
      renderCharge(data.charge);
      if (data.charge?.status !== 'pago') {
        msg(data.duplicate
          ? 'Essa cobrança já existia. Reaproveitei a mesma, sem duplicar.'
          : 'Cobrança gerada. Pague pelo Pix, boleto ou fatura segura.', true);
      }
      stopPolling();
      if (!TERMINAL_STATUSES.includes(data.charge?.status)) {
        pollTimer = setInterval(() => refresh(false), 8000);
      }
    } catch (err) {
      setState('error');
      setSteps(1);
      panel.classList.remove('checkout-shake');
      void panel.offsetWidth; // reinicia a animacao discreta de erro
      panel.classList.add('checkout-shake');
      msg(friendlyError(err), false);
    } finally {
      creating = false;
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
      panel.removeAttribute('aria-busy');
      btn.textContent = knownAmount
        ? `Gerar pagamento · ${formatBRL(knownAmount)}` : 'Gerar pagamento';
    }
  };
  return { stopPolling, refresh };
}

export function mountOwnerPayment(el, { shop, realMode }) {
  if (!el) return null;
  if (!realMode) {
    el.innerHTML = `<section class="payment-panel checkout-panel">
      <h3>Pagamento pelo site</h3>
      <p class="sub">DEMONSTRAÇÃO: pagamento real só aparece na conta verdadeira, começando pela TX Studio em teste sandbox.</p>
      ${paymentFeesNoticeHtml()}
    </section>`;
    return null;
  }
  const permanent = shop.subscription?.status === 'permanente';
  const isTx = shop.slug === 'tx-studio';
  if (!isTx && permanent) {
    el.innerHTML = `<section class="payment-panel checkout-panel">
      <h3>Pagamento pelo site</h3>
      <p class="sub">Sua empresa é permanente na Kora, sem mensalidade para pagar. Pagamento direto dos seus clientes abre depois, com conta própria ou subconta, sem misturar seu dinheiro na conta pessoal da Kora.</p>
      ${paymentFeesNoticeHtml()}
    </section>`;
    return null;
  }
  // Se ja existe cobranca aberta (inclusive ciclo novo da assinatura),
  // mostra ela primeiro em vez de gerar outra.
  callFunction('kora-payment-status', COMPANY_SESSION_KEY, { shopId: shop.id })
    .then(data => {
      const open = data.charge && data.charge.status !== 'pago';
      if (!open) return;
      el.innerHTML = `<section class="payment-panel checkout-panel">
        <div class="checkout-head">
          <h3>${permanent ? 'Teste de pagamento na TX Studio' : 'Assinatura da Kora'}</h3>
          <span class="checkout-secure">${LOCK_ICON} Pagamento seguro</span>
        </div>
        ${checkoutStepsHtml(['Forma de pagamento', 'Seus dados', 'Pagar e confirmar'], 2)}
        ${paymentFeesNoticeHtml()}
        <div data-open-charge>${chargeHtml(data.charge)}</div>
      </section>`;
      const box = el.querySelector('[data-open-charge]');
      const bind = () => bindChargeActions(box, {
        onRefresh: async () => {
          const fresh = await paymentStatus(COMPANY_SESSION_KEY, data.charge.id)
            .catch(() => null);
          if (fresh?.charge) {
            data.charge = fresh.charge;
            box.innerHTML = chargeHtml(fresh.charge);
            bind();
          }
        },
      });
      bind();
    })
    .catch(() => { /* pagamento desligado: painel abaixo explica ao gerar */ });
  return mountPaymentPanel(el, {
    sessionKey: COMPANY_SESSION_KEY,
    kind: 'kora_subscription',
    shopId: shop.id,
    amountCents: permanent ? 12490 : shop.subscription?.monthlyCents,
    title: permanent ? 'Testar pagamento na TX Studio' : 'Pagar assinatura da Kora',
    recurring: !permanent,
    testOnly: permanent && isTx,
    feesNotice: true,
  });
}
