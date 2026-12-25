// Testes da camada Kora real (15/12/2026): traducao banco <-> telas,
// separacao demo/real e mensagens de erro. Sem rede e sem senha real.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
  shopFromRow, shopToRow, serviceFromRow, productFromRow, clubPlanFromRow,
  appointmentFromRow, promoFromRow, orderFromRow, snapshotDb,
  validatedProductItems, INVALID_QTY_MESSAGE, customerProfileIncomplete,
} from '../js/real.js';
import {
  isDemoEmail, isUuid, friendlyError, validatePasswordChange,
  validateRecoveryEmail, validateNewPassword, parseRecoverySession,
  parseRecoveryReturn,
  PASSWORD_RECOVERY_REDIRECT, captchaPayload, mfaState, validateMfaCode,
  sessionAal, SupabaseError, MFA_CHECK_FAILED_MESSAGE,
  googleOAuthUrl, parseOAuthReturn,
} from '../js/supabase.js';
import {
  CAPTCHA_ENABLED, CAPTCHA_SITE_KEY, CAPTCHA_DISABLED_NOTICE,
  CAPTCHA_SCRIPT_TIMEOUT_MS, CAPTCHA_TOKEN_WAIT_MS, CAPTCHA_RETRY_INTERVAL_MS,
} from '../js/captcha.js';

let passed = 0;
const check = (name, fn) => { fn(); passed++; };

// Demo x real: e-mail ficticio nunca vai para o banco.
check('demo email', () => {
  assert.equal(isDemoEmail('dono@demo-a.local'), true);
  assert.equal(isDemoEmail('master@kora.demo'), true);
  assert.equal(isDemoEmail('lucassantos.txl7@gmail.com'), false);
  assert.equal(isDemoEmail(''), false);
});

check('uuid', () => {
  assert.equal(isUuid('cfnozjnnuuastjevghlf'), false);
  assert.equal(isUuid('123e4567-e89b-12d3-a456-426614174000'), true);
  assert.equal(isUuid('shop_demo_a'), false);
});

const shopRow = {
  id: '123e4567-e89b-12d3-a456-426614174000', name: 'TX Studio',
  slug: 'tx-studio', mode: 'agenda', whatsapp: '5527997903469',
  segment: 'Sites', city: 'Serra/ES', description: '', promo_title: '',
  promo_text: '', hero_title: '', benefits: [], instagram: 'lctx_santos',
  brand_color: '#047857', heading_font: 'kora', body_font: 'kora',
  same_font: true, cover_url: '', logo_url: '',
  background_url: 'https://cfnozjnnuuastjevghlf.supabase.co/storage/v1/object/public/kora-media/loja/fundo.jpg',
  background_enabled: true, background_intensity: 64, carousel_enabled: false,
  carousel_position: 'topo', banners: [], units: [],
  custom_text_title: '', custom_text: '', visibility: { booking: true },
  subscription_status: 'permanente', subscription_plan: 'Empresa da casa',
  trial_ends_at: null, subscription_due_at: null,
  subscription_monthly_cents: 0, active: true,
  owner_id: '123e4567-e89b-12d3-a456-426614174001',
  created_at: '2026-12-15T12:00:00Z',
};

check('shopFromRow dono', () => {
  const shop = shopFromRow(shopRow);
  assert.equal(shop.brandColor, '#047857');
  assert.equal(shop.backgroundEnabled, true);
  assert.equal(shop.backgroundIntensity, 64);
  assert.ok(shop.backgroundImage.endsWith('/fundo.jpg'));
  assert.equal(shop.subscription.status, 'permanente');
  assert.equal(shop.subscription.monthlyCents, 0);
  assert.equal(shop.ownerId, shopRow.owner_id);
});

check('shopFromRow publico nao expoe assinatura', () => {
  const pub = shopFromRow({ ...shopRow, owner_id: undefined }, { publicView: true });
  assert.equal(pub.subscription.monthlyCents, 0);
  assert.equal(pub.subscription.plan, '');
  assert.equal(pub.active, true);
});

check('shopToRow dono nao manda assinatura', () => {
  const shop = shopFromRow(shopRow);
  const row = shopToRow(shop);
  assert.equal('subscription_status' in row, false);
  assert.equal('active' in row, false);
  assert.equal(row.brand_color, '#047857');
  assert.equal(row.background_enabled, true);
  assert.equal(row.background_intensity, 64);
  assert.ok(row.background_url.endsWith('/fundo.jpg'));
  assert.equal(row.whatsapp, '5527997903469');
});

check('shopToRow master manda assinatura e permanente zera mensalidade', () => {
  const shop = shopFromRow(shopRow);
  shop.subscription.monthlyCents = 9990;
  const row = shopToRow(shop, { master: true });
  assert.equal(row.subscription_status, 'permanente');
  assert.equal(row.subscription_monthly_cents, 0);
});

check('service/product mapping', () => {
  const svc = serviceFromRow({
    id: 's1', shop_id: 'loja', name: 'Reunião', duration_min: 30,
    price_label: 'Consultar valor', price_cents: null, description: '',
    photos: [], video_url: '', active: true,
  });
  assert.equal(svc.durationMin, 30);
  assert.equal(svc.priceCents, null);
  const prod = productFromRow({
    id: 'p1', shop_id: 'loja', name: 'Camisa', category: '', description: '',
    price_cents: 10990, colors: [], sizes: ['M'], photo_url: 'https://x/y.jpg',
    photos: ['https://x/y.jpg'], video_url: '', available: true,
    featured: false,
  });
  assert.equal(prod.priceCents, 10990);
  assert.deepEqual(prod.sizes, ['M']);
});

check('appointment/promo/order mapping', () => {
  const appt = appointmentFromRow({
    id: 'a1', shop_id: 'loja', barber_id: 'b1', service_id: 's1',
    client_id: 'c1', customer_user_id: 'u1', date: '2026-12-20',
    time: '10:30:00', duration_min: 30, status: 'confirmado',
    promo_code: '', subtotal_cents: 0, discount_cents: 0,
    final_total_cents: null,
  }, []);
  assert.equal(appt.time, '10:30');
  assert.equal(appt.customerAccountId, 'u1');
  const promo = promoFromRow({
    id: 'pr1', shop_id: 'loja', code: 'BEMVINDO15', owner_name: '',
    discount_type: 'percent', discount_percent: '15.00',
    discount_amount_cents: 0, expires_at: null, usage_limit: null,
    one_per_customer: true, first_purchase: true, active: true,
  });
  assert.equal(promo.discountPercent, 15);
  assert.equal(promo.onePerCustomer, true);
  const order = orderFromRow({
    id: 'o1', shop_id: 'loja', customer_user_id: 'u1',
    customer_name: 'Cliente', customer_phone: '27999999999', items: [],
    subtotal_cents: 1000, discount_cents: 100, total_cents: 900,
    promo_code: 'X', status: 'recebido', shipped_at: null,
  });
  assert.equal(order.totalCents, 900);
});

check('snapshot isola copia', () => {
  const db = {
    shops: [{ id: 'a' }], barbers: [], services: [], products: [],
    hours: [], blocks: [], clients: [], appointments: [], clubPlans: [],
    subscriptions: [], promoCodes: [], orders: [], auditLog: [],
  };
  const snap = snapshotDb(db);
  db.shops[0].id = 'b';
  assert.equal(snap.shops[0].id, 'a');
});

check('friendlyError', () => {
  assert.equal(friendlyError(new Error('Invalid login credentials')),
    'E-mail ou senha incorretos.');
  assert.match(friendlyError(new Error('Email not confirmed')), /Confirme seu e-mail/);
  assert.match(friendlyError(new Error('esse codigo ja venceu')), /venceu/);
  assert.equal(
    friendlyError(new Error('invalid input syntax for type integer: "abc"')),
    INVALID_QTY_MESSAGE);
});

check('validatePasswordChange', () => {
  assert.match(validatePasswordChange('', 'nova-senha-123', 'nova-senha-123'),
    /senha atual/);
  assert.match(validatePasswordChange('atual-12345', 'curta', 'curta'),
    /pelo menos 10/);
  assert.match(validatePasswordChange('mesma-senha-1', 'mesma-senha-1', 'mesma-senha-1'),
    /diferente da atual/);
  assert.match(validatePasswordChange('atual-12345', 'nova-senha-123', 'outra-senha-123'),
    /não bate/);
  assert.equal(validatePasswordChange('atual-12345', 'nova-senha-123', 'nova-senha-123'), '');
});

// Vitrine real nao mostra etiqueta de demonstracao; demo continua
// etiquetada na capa e no rodape (regressao de 15/12/2026).
check('vitrine real sem etiqueta DEMONSTRAÇÃO', () => {
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  const conditionalPills = cliente.match(
    /\$\{realMode \? '' : '(?:<p[^>]*>)?<span class="demo-pill">DEMONSTRAÇÃO<\/span>/g) || [];
  assert.equal(conditionalPills.length, 2);
  assert.equal(cliente.includes('\n        <span class="demo-pill">DEMONSTRAÇÃO</span>'), false);
  assert.equal(cliente.includes('\n        <p style="margin-top:12px"><span class="demo-pill">DEMONSTRAÇÃO</span></p>'), false);
});

// Esqueci minha senha (15/12/2026): validacao, sessao de recuperacao
// do link e telas presentes na entrada e no Master.
check('recuperacao de senha', () => {
  assert.match(validateRecoveryEmail(''), /e-mail válido/);
  assert.match(validateRecoveryEmail('sem-arroba'), /e-mail válido/);
  assert.equal(validateRecoveryEmail('dono@empresa.com.br'), '');
  assert.match(validateNewPassword('curta', 'curta'), /pelo menos 10/);
  assert.match(validateNewPassword('nova-senha-123', 'outra-senha-123'),
    /não bate/);
  assert.equal(validateNewPassword('nova-senha-123', 'nova-senha-123'), '');
  assert.equal(PASSWORD_RECOVERY_REDIRECT, 'https://koraagenda.com.br/');
  const s = parseRecoverySession(
    '#access_token=abc&refresh_token=def&expires_in=3600&type=recovery');
  assert.equal(s.access_token, 'abc');
  assert.equal(parseRecoverySession('#access_token=abc&type=signup'), null);
  assert.equal(parseRecoverySession('#type=recovery'), null);
  assert.equal(parseRecoverySession(''), null);
  assert.equal(parseRecoveryReturn('', '#access' + '_token=abc&type=recovery').kind, 'session');
  assert.equal(parseRecoveryReturn('?token_hash=th&type=recovery', '').kind,
    'token_hash');
  assert.equal(parseRecoveryReturn('?code=pkce-code', '').kind, 'code');
  assert.equal(parseRecoveryReturn('',
    '#error=access_denied&error_code=otp_expired').kind, 'error');
  assert.match(parseRecoveryReturn('?error_code=otp_expired', '').message,
    /venceu ou já foi usado/);
  assert.equal(parseRecoveryReturn('?token_hash=th&type=signup', ''), null);
  assert.equal(parseRecoveryReturn('', ''), null);
  for (const page of ['index.html', 'master.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('Esqueci minha senha'), page);
    assert.ok(html.includes('recoveryForm'), page);
    assert.ok(html.includes('requestPasswordReset'), page);
  }
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(index.includes('newPasswordForm'));
  assert.ok(index.includes('completePasswordRecovery'));
  assert.ok(index.indexOf('parseRecoveryReturn(location.search, location.hash)')
    < index.indexOf('const db = await loadDb();'));
  const master = readFileSync(new URL('../master.html', import.meta.url), 'utf8');
  assert.ok(master.includes('parseRecoveryReturn(location.search, location.hash)'));
});

// Salvar sem sucesso falso (15/12/2026): botao grande no fim de cada
// empresa, sucesso so depois do banco confirmar, erro na aba visivel.
check('master salvar sem sucesso falso', () => {
  const master = readFileSync(new URL('../master.html', import.meta.url), 'utf8');
  assert.ok(master.includes('class="save-shop-btn"'));
  assert.ok(master.includes('Salvar alterações'));
  assert.ok(master.includes('is-dirty'));
  const saveAt = master.indexOf('await persist();');
  const okAt = master.indexOf('Alterações salvas ✓');
  assert.ok(saveAt > -1 && okAt > saveAt);
  assert.ok(!master.includes("show('createMsg', 'Senha de dono real"));
  const real = readFileSync(new URL('../js/real.js', import.meta.url), 'utf8');
  assert.ok(real.includes('updateConditional')); assert.ok(real.includes('expectedUpdatedAt'));
  assert.ok(real.includes('O banco não confirmou a gravação'));
});

// Vitrine (15/12/2026): tamanho so no detalhe do produto, card sem
// seletor; adicionar pelo card com mais de um tamanho abre o detalhe;
// produto sem foto usa placeholder caprichado, sem foto inventada.
check('card sem seletor de tamanho e placeholder sem foto', () => {
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.ok(!cliente.includes('data-size='), 'seletor de tamanho no card');
  assert.ok(!cliente.includes('size-label'));
  assert.ok(cliente.includes('data-detail-size'), 'tamanho continua no detalhe');
  assert.ok(cliente.includes('if (product.sizes.length > 1) { openDetail(productId); return; }'));
  assert.ok(cliente.includes('addToCart(productId, product.sizes[0]'));
  assert.ok(cliente.includes('noPhotoHtml'));
  assert.ok(cliente.includes('Foto em breve'));
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.product-no-photo .no-photo-badge'));
  assert.ok(!css.includes('.size-label'));
});

// Acesso rapido do Master a propria empresa (15/12/2026): Lucas e dono
// da Kora e da TX; botao Abrir painel so na empresa dele, painel do
// dono busca sempre por owner_id da conta logada (BHRISA nunca abre),
// e ha caminho de volta ao Master.
check('master abre painel da propria empresa, nao a de outro dono', () => {
  const real = readFileSync(new URL('../js/real.js', import.meta.url), 'utf8');
  assert.ok(real.includes('MASTER_OPEN_SHOP_KEY'));
  assert.ok(real.includes("role !== 'owner' && role !== 'master'"));
  assert.ok(real.includes('owner_id=eq.${session.user.id}'));
  assert.ok(real.includes('viaMaster: role === \'master\''));
  const master = readFileSync(new URL('../master.html', import.meta.url), 'utf8');
  assert.ok(master.includes('data-openpanel'));
  assert.ok(master.includes('Abrir painel da'));
  assert.ok(master.includes('s.ownerId === db.sessions[0]?.userId'));
  assert.ok(master.includes('Painel do dono é só de quem é dono desta empresa'));
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes('backToMaster'));
  assert.ok(admin.includes('Voltar ao Kora Master'));
  assert.ok(admin.includes('viaMaster = owner.viaMaster === true'));
});

// Botao flutuante Salvar alteracoes na edicao da vitrine
// (15/12/2026): pequeno, acima da barra inferior no celular, acende
// com alteracao nao salva, some fora da aba Vitrine e usa a mesma
// funcao do botao do formulario, com sucesso so apos o banco confirmar.
// Leva 3 da auditoria UX (P13): o flutuante tambem vive em Produtos.
check('flutuante salvar alteracoes da vitrine', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes('id="floatingSaveVitrine"'));
  assert.ok(admin.includes('Salvar alterações'));
  assert.ok(admin.includes("$('saveVitrine').onclick = saveVitrine;"));
  assert.ok(admin.includes('showFloatingSave(saveVitrine);'));
  assert.ok(admin.includes("if (!['vitrine', 'products'].includes(currentTab)) hideFloatingSave();"));
  assert.ok(admin.includes("vitrineGrid.addEventListener('input', markFloatingSaveDirty);"));
  assert.ok(admin.includes("vitrineGrid.addEventListener('change', markFloatingSaveDirty);"));
  assert.ok(admin.includes("setFloatingSaveState('saving')"));
  assert.ok(admin.includes("setFloatingSaveState('saved')"));
  assert.ok(admin.includes("setFloatingSaveState('error')"));
  const awaitAt = admin.indexOf('await persistNow();');
  const savedAt = admin.indexOf("setFloatingSaveState('saved');");
  assert.ok(awaitAt > -1 && savedAt > awaitAt);
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.floating-save {'));
  assert.ok(css.includes('.floating-save.is-dirty'));
  assert.ok(css.includes('bottom: calc(88px + env(safe-area-inset-bottom));'));
  for (const page of ['admin.html', 'cliente.html', 'index.html', 'master.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('css/style.css?v=20261220f'), page);
  }
});

// Quantidade invalida no pedido/agendamento real (bateria 15/12/2026):
// validada no cliente antes do RPC, em portugues, sem vazar o erro
// tecnico em ingles do cast no banco.
check('quantidade invalida barra em portugues antes do RPC', () => {
  assert.deepEqual(
    validatedProductItems([{ productId: 'p1', size: 'M', qty: 2 }]),
    [{ product_id: 'p1', size: 'M', qty: 2 }]);
  assert.deepEqual(validatedProductItems([{ id: 'p1' }]),
    [{ product_id: 'p1', size: '', qty: 1 }]);
  assert.deepEqual(validatedProductItems([{ productId: 'p1', qty: '3' }]),
    [{ product_id: 'p1', size: '', qty: 3 }]);
  for (const qty of ['abc', 1.5, 0, -1, 11]) {
    assert.throws(
      () => validatedProductItems([{ productId: 'p1', qty }]),
      /Quantidade inválida: escolha de 1 a 10/);
  }
});

// Preco do produto e upload errado no painel do dono (bateria
// 15/12/2026): parser compartilhado com o Master e erro visivel na
// tela em foto de produto/capa/logo/banner, sem falha em silencio.
check('admin: preco com parser do Master e upload errado avisa', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes("parsePriceInputCents($('pPrice').value)"));
  assert.ok(!admin.includes("replace('.', '').replace(',', '.')"));
  assert.ok(admin.includes('id="coverMsg"'));
  assert.ok(admin.includes('id="logoMsg"'));
  assert.ok(admin.includes('Não consegui ler esta foto de capa'));
  assert.ok(admin.includes('Não consegui ler esta logo'));
  assert.ok(admin.includes('Ela não foi adicionada.'));
  assert.ok(admin.includes("$('bannersMsg').className = failed.length ? 'msg err' : 'msg';"));
});


// Anti-robo, cadastro/e-mail e duas etapas (15/12/2026).
check('captcha Turnstile programado em todas as telas de conta', () => {
  assert.equal(CAPTCHA_SITE_KEY, '0x4AAAAAAGxsR7tcNgX2iB8n');
  assert.equal(CAPTCHA_ENABLED, true);
  assert.match(CAPTCHA_DISABLED_NOTICE, /ainda não ativada/);
  assert.deepEqual(captchaPayload(''), {});
  assert.deepEqual(captchaPayload('  '), {});
  assert.deepEqual(captchaPayload('token-123'),
    { gotrue_meta_security: { captcha_token: 'token-123' } });

  const screens = {
    'index.html': [
      "id=\"loginCaptcha\"", "action: 'company_login'",
      "id=\"recoveryCaptcha\"", "action: 'password_recovery'",
      'loginCaptcha.getToken()', 'loginCaptcha.reset()',
      'ensureRecoveryCaptcha().getToken()', 'recoveryCaptcha?.reset()',
    ],
    'master.html': [
      "id=\"loginCaptcha\"", "action: 'master_login'",
      "id=\"recoveryCaptcha\"", "action: 'password_recovery'",
      'loginCaptcha.getToken()', 'loginCaptcha.reset()',
      'ensureRecoveryCaptcha().getToken()', 'recoveryCaptcha?.reset()',
    ],
    'admin.html': [
      "id=\"loginCaptcha\"", "action: 'company_login'",
      "id=\"pwCaptcha\"", "action: 'change_password'",
      'loginCaptcha.getToken()', 'loginCaptcha.reset()',
      'pwCaptcha.getToken()', 'pwCaptcha.reset()',
    ],
    'cliente.html': [
      "id=\"accCaptcha\"", "id=\"bookingCaptcha\"",
      "action: 'customer_account'",
      'accCaptcha.getToken()', 'accCaptcha?.reset()',
      'bookingCaptcha.getToken()', 'bookingCaptcha?.reset()',
    ],
  };
  assert.equal(CAPTCHA_SCRIPT_TIMEOUT_MS, 8000);
  assert.equal(CAPTCHA_TOKEN_WAIT_MS, 6000);
  assert.equal(CAPTCHA_RETRY_INTERVAL_MS, 2000);
  const captcha = readFileSync(new URL('../js/captcha.js', import.meta.url), 'utf8');
  for (const marker of [
    "fetchPriority = 'high'", "retry: 'auto'",
    "'refresh-expired': 'auto'", 'Tentar verificação de novo',
    'ainda está conferindo', 'scriptPromise = null',
  ]) assert.ok(captcha.includes(marker), marker);
  for (const page of ['index.html', 'master.html', 'admin.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('rel="preconnect" href="https://challenges.cloudflare.com"'), page);
    assert.ok(html.includes('rel="preload" as="script" fetchpriority="high"'), page);
  }
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.ok(cliente.includes('rel="preconnect" href="https://challenges.cloudflare.com"'));
  for (const page of ['index.html', 'master.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('let recoveryCaptcha = null;'), page);
    assert.ok(!html.includes("const recoveryCaptcha = mountCaptcha"), page);
  }
  for (const [page, markers] of Object.entries(screens)) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes("from './js/captcha.js?v=20261220f'"), page);
    for (const marker of markers) {
      assert.ok(html.includes(marker), `${page}: ${marker}`);
    }
  }
});

check('mensagens de cadastro e limite de e-mail em portugues', () => {
  const limite = friendlyError(new SupabaseError(
    'over_email_send_rate_limit', 429, 'over_email_send_rate_limit'));
  assert.match(limite, /limite temporário/);
  assert.match(limite, /Já tenho conta/);
  assert.match(friendlyError(new SupabaseError(
    'captcha protection: request disallowed', 400, 'captcha_failed')),
    /anti-robô/);
  assert.match(friendlyError(new Error('User already registered')),
    /já tem conta/);
  assert.match(friendlyError(new Error('Password should be at least 10 characters')),
    /pelo menos 10/);
  // Espera de seguranca do Auth em ingles, com e sem segundos
  // (print do Lucas na BHRISA, 16/12/2026).
  const espera = friendlyError(new Error(
    'For security purposes, you can only request this after 28 seconds.'));
  assert.match(espera, /espere 28 segundos/);
  assert.match(espera, /Já tenho conta/);
  assert.doesNotMatch(espera, /security/i);
  assert.match(friendlyError(new Error(
    'For security purposes, you can only request this after a while.')),
    /espere alguns segundos/);
});

check('conta criada aguardando confirmacao e info, nao erro', () => {
  const real = readFileSync(new URL('../js/real.js', import.meta.url), 'utf8');
  assert.match(real, /kind: 'info',\s*\n\s*error: 'Conta criada\./);
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.equal((cliente.match(/res\.kind \|\| 'err'/g) || []).length, 3);
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.msg\.info \{/);
});

check('duas etapas: so exige de quem ativou', () => {
  const jwt = aal => `x.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.y`;
  const factors = [{ id: 'f1', factor_type: 'totp', status: 'verified' }];
  assert.equal(sessionAal({ access_token: jwt('aal2') }), 'aal2');
  assert.deepEqual(mfaState({ access_token: jwt('aal1') }, []),
    { enabled: false, factorId: '', aal: 'aal1', needsMfa: false });
  assert.equal(mfaState({ access_token: jwt('aal1') }, factors).needsMfa, true);
  assert.equal(mfaState({ access_token: jwt('aal2') }, factors).needsMfa, false);
  assert.equal(mfaState({ access_token: jwt('aal1') },
    [{ id: 'f2', factor_type: 'totp', status: 'unverified' }]).enabled, false);
  assert.match(validateMfaCode('12345'), /6 dígitos/);
  assert.equal(validateMfaCode('123456'), '');
  for (const page of ['index.html', 'master.html', 'admin.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('mfaForm'), page);
    assert.ok(html.includes('realVerifyMfa'), page);
  }
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const master = readFileSync(new URL('../master.html', import.meta.url), 'utf8');
  assert.ok(admin.includes('mountMfaSettings'));
  assert.ok(master.includes('mountMfaSettings'));
  assert.ok(master.includes('tab-security'));
});

check('duas etapas fail-closed: erro ao conferir nunca abre painel nem troca senha', () => {
  const real = readFileSync(new URL('../js/real.js', import.meta.url), 'utf8');
  const supa = readFileSync(new URL('../js/supabase.js', import.meta.url), 'utf8');
  // Os tres pontos que eram fail-open nao podem voltar.
  assert.equal(real.includes('.catch(() => ({ enabled: false'), false);
  assert.equal(real.includes('.catch(() => ({ needsMfa: false'), false);
  assert.equal(supa.includes('mfaStatus(key).catch(() => null)'), false);
  // Login: conferencia falhou, sessao recem-criada e descartada.
  assert.ok(real.includes('await signOut(COMPANY_SESSION_KEY);\n    throw err;'));
  // Gate do painel: erro sobe, nao vira liberado.
  assert.ok(real.includes('const mfa = await mfaStatus(COMPANY_SESSION_KEY);\n  return mfa.needsMfa ? mfa : null;'));
  // Mensagem clara em portugues para a pessoa.
  assert.match(MFA_CHECK_FAILED_MESSAGE, /Não consegui conferir/);
  assert.match(MFA_CHECK_FAILED_MESSAGE, /painel não foi aberto/);
  assert.ok(supa.includes("'mfa_check_failed'"));
  // Auth omite factors de quem nunca ativou: ausencia = lista vazia,
  // mas resposta sem usuario ou factors torto continua fail-closed.
  assert.ok(supa.includes('return user.factors || [];'));
  assert.ok(supa.includes('!Array.isArray(user.factors)'));
  // Codigo so vale com sessao forte aal2 de volta.
  assert.ok(supa.includes("sessionAal(next) !== 'aal2'"));
  // Troca de senha: confere MFA antes de reentrar (que derruba aal2
  // para aal1) e restaura a sessao forte se algo falhar no meio.
  const update = supa.slice(supa.indexOf('export async function updatePassword'),
    supa.indexOf('// ---------- Verificacao em duas etapas'));
  assert.ok(update.indexOf('const before = await mfaStatus(key)')
    < update.indexOf('await signIn(key, session.user.email, current'));
  assert.ok(update.includes("if (sessionAal(session) === 'aal2') saveSession(key, session);"));
  // Telas mostram a mensagem do MFA sem abrir painel nem demonstracao.
  for (const page of ['admin.html', 'master.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes("err?.code === 'mfa_check_failed'"), page);
  }
  // Quem nao ativou entra; quem ativou com aal1 e barrado; aal2 passa.
  const jwt = aal => `x.${Buffer.from(JSON.stringify({ aal })).toString('base64url')}.y`;
  const factors = [{ id: 'f1', factor_type: 'totp', status: 'verified' }];
  assert.equal(mfaState({ access_token: jwt('aal1') }, []).needsMfa, false);
  assert.equal(mfaState({ access_token: jwt('aal1') }, factors).needsMfa, true);
  assert.equal(mfaState({ access_token: jwt('aal2') }, factors).needsMfa, false);
});

check('duas etapas no banco: mfa_satisfied no schema e na migracao', () => {
  const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  const migration = readFileSync(
    new URL('../sql/20261216_mfa_duas_etapas.sql', import.meta.url), 'utf8');
  for (const text of [schema, migration]) {
    assert.ok(text.includes('create or replace function public.mfa_satisfied()'));
    assert.ok(text.includes('from auth.mfa_factors f'));
    assert.ok(text.includes("f.factor_type = 'totp'"));
    assert.ok(text.includes("f.status = 'verified'"));
    assert.ok(text.includes("coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'"));
    // is_master e my_shop_id exigem a trava; owner_read fechado.
    const masterFn = text.slice(text.indexOf('function public.is_master()'),
      text.indexOf('function public.is_master()') + 320);
    assert.ok(masterFn.includes('public.mfa_satisfied() and exists'));
    const shopFn = text.slice(text.indexOf('function public.my_shop_id()'),
      text.indexOf('function public.my_shop_id()') + 420);
    assert.ok(shopFn.includes('and public.mfa_satisfied()'));
    assert.ok(text.includes(
      'using (owner_id = auth.uid() and public.mfa_satisfied())'));
  }
  // Cliente fora da trava nesta etapa (sem tela de codigo para ele).
  const customerFn = schema.slice(schema.indexOf('function public.is_customer()'),
    schema.indexOf('function public.is_customer()') + 320);
  assert.equal(customerFn.includes('mfa_satisfied'), false);
  assert.ok(schema.includes('Cliente final NAO entra nesta trava'));
  // Migracao recria owner_read e fecha o atalho do pagador no pagamento
  // sem barrar o cliente pagador.
  assert.ok(migration.includes('drop policy if exists owner_read on public.shops;'));
  assert.ok(migration.includes('payment_customers_read'));
  assert.ok(migration.includes('payment_charges_read'));
  assert.ok(migration.includes(
    'and (public.mfa_satisfied() or public.is_customer())'));
  // Papel continua legivel antes do codigo (caminho para confirmar).
  assert.ok(schema.includes(
    'create policy own_profile on public.profiles\n  for select to authenticated using (user_id = auth.uid());'));
});

check('imagem de fundo: painel upload/URL, tema claro/escuro e migration', () => {
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  const migration = readFileSync(
    new URL('../sql/20261215_imagem_fundo_vitrine.sql', import.meta.url), 'utf8');
  for (const marker of [
    'Imagem de fundo da vitrine', 'id="vBackgroundEnabled"',
    'id="backgroundFile"', 'id="vBackgroundUrl"', 'id="useBackgroundUrl"',
    'id="vBackgroundIntensity"', 'readBackgroundUrl',
    'backgroundImage,', 'backgroundEnabled,', 'backgroundIntensity,',
    'preview.dataset.previewTheme', 'Camada branca sobre a imagem',
    'Camada preta sobre a imagem',
  ]) assert.ok(admin.includes(marker), marker);
  for (const marker of [
    'has-vitrine-background', '--vitrine-bg-image', '--vitrine-bg-overlay',
    'backgroundOverlayOpacity(pub.backgroundIntensity)',
  ]) assert.ok(cliente.includes(marker), marker);
  for (const marker of [
    'html.has-vitrine-background .vitrine-page::before',
    'html.has-vitrine-background .vitrine-page::after',
    '--vitrine-bg-overlay-color: 11 11 15',
    '--vitrine-bg-overlay-color: 255 255 255',
    '.preview.has-background[data-preview-theme="light"]',
  ]) assert.ok(css.includes(marker), marker);
  for (const text of [schema, migration]) {
    assert.ok(text.includes('background_url'));
    assert.ok(text.includes('background_enabled'));
    assert.ok(text.includes('background_intensity'));
    assert.ok(text.includes("case when background_enabled then background_url else '' end"));
  }
  assert.ok(migration.includes('add column if not exists background_url'));
  assert.ok(migration.includes('shops_background_intensity_range'));
});

check('desempenho: preconnect, lazy e cache unico', () => {
  for (const page of ['index.html', 'master.html', 'admin.html', 'cliente.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes('rel="preconnect"'), page);
    assert.ok(!html.includes('v=20261215m'), page);
  }
  const cacheFiles = [
    'index.html', 'master.html', 'admin.html', 'cliente.html',
    'js/real.js', 'js/mfa-ui.js', 'js/store.js', 'js/payment.js',
  ];
  const versions = new Set();
  for (const file of cacheFiles) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const match of text.matchAll(/\?v=([0-9a-z]+)/gi)) {
      versions.add(match[1]);
    }
  }
  assert.deepEqual([...versions], ['20261220f']);
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.ok(cliente.includes('loading="lazy"'));
  assert.ok(cliente.includes('fetchpriority="high"'));
});


check('suporte Kora clicavel no rodape de todas as telas', () => {
  const mailto = 'href="mailto:suporte@koraagenda.com.br"';
  for (const page of ['index.html', 'master.html', 'admin.html', 'cliente.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.ok(html.includes(mailto), page);
    // Vitrine separa loja de sistema (V10): rotulo mais claro la.
    assert.ok(html.includes('Suporte Kora:')
      || html.includes('Suporte do sistema Kora:'), page);
  }
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.equal((cliente.match(/\$\{footerSupportHtml\(\)\}/g) || []).length, 2);
  // Contato da empresa dona continua separado do suporte da Kora.
  assert.ok(cliente.includes('WhatsApp da loja'));
});

check('master mobile: card da empresa empilha sem espremer texto/botoes', () => {
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  for (const marker of [
    '.ceo-shop-row { flex-direction: column; align-items: stretch; gap: 14px; }',
    '.ceo-shop-row > div { width: 100%; min-width: 0; }',
    '.ceo-shop-row .actions {',
    'display: grid; grid-template-columns: 1fr 1fr; width: 100%;',
    '.ceo-shop-row .actions button:first-child { grid-column: 1 / -1; }',
    '.ceo-shop-row .open-panel-btn,',
  ]) assert.ok(css.includes(marker), marker);
});


check('identidade Kora: somente logo, sem mascote nas paginas', () => {
  const pages = Object.fromEntries(
    ['index.html', 'master.html', 'admin.html', 'cliente.html', '404.html']
      .map((page) => [page, readFileSync(new URL(`../${page}`, import.meta.url), 'utf8')]),
  );
  for (const page of Object.keys(pages)) {
    assert.ok(pages[page].includes('assets/brand/favicon.ico'), page);
    assert.ok(pages[page].includes('assets/brand/apple-touch-icon.png'), page);
    assert.equal(/mascot|mascote/i.test(pages[page]), false, page);
  }
  for (const page of ['index.html', 'master.html', 'admin.html']) {
    assert.ok(pages[page].includes('assets/brand/logo-kora.webp'), page);
  }
  assert.ok(pages['admin.html'].includes('kora-logo-login'));
  assert.ok(pages['admin.html'].includes('kora-logo-sidebar'));
  assert.ok(pages['master.html'].includes('kora-logo-sidebar'));
  // vendas.html virou stub de redirecionamento (25/12/2026), sem logo.
  assert.ok(readFileSync(new URL('../vendas.html', import.meta.url), 'utf8').includes('url=/kora/'));
  assert.ok(pages['index.html'].includes('content="noindex, follow"'));
  assert.ok(readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8').includes('/marcos-barbearia'));
  for (const page of ['index.html']) {
    assert.ok(pages[page].includes(
      'https://koraagenda.com.br/assets/brand/og-kora.jpg'), page);
    assert.ok(pages[page].includes('summary_large_image'), page);
  }
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  assert.equal(/mascot|mascote/i.test(css), false);
  for (const marker of ['.kora-logo-entry', '.kora-logo-login',
    '.kora-logo-master', '.kora-logo-sidebar']) {
    assert.ok(css.includes(marker), marker);
  }
  for (const asset of ['logo-kora.webp', 'logo-kora.png', 'logo-k-mark.webp',
    'favicon.ico', 'favicon-32.png', 'favicon-64.png', 'icon-192.png',
    'apple-touch-icon.png']) {
    const info = statSync(new URL(`../assets/brand/${asset}`, import.meta.url));
    assert.ok(info.size > 500 && info.size < 180000, `${asset}: ${info.size}`);
  }
});


check('compatibilidade: visibility.mascot antiga nao quebra a traducao', () => {
  // A chave pode continuar no banco/demo sem efeito visual; nenhuma
  // pagina importa o modulo antigo nem oferece a opcao de ocultar.
  const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  const migration = readFileSync(
    new URL('../sql/20261215_ocultar_mascote.sql', import.meta.url), 'utf8');
  for (const text of [schema, migration]) {
    assert.ok(text.includes("'unavailable','mascot'"));
    assert.ok(text.includes('guard_shop_visibility'));
  }
  const shop = shopFromRow({ ...shopRow, visibility: { mascot: false } });
  assert.equal(shop.visibility.mascot, false);
  assert.equal(shopToRow(shop).visibility.mascot, false);
});

check('vendas: stub redireciona para planos atuais (25/12/2026)', () => {
  const vendas = readFileSync(new URL('../vendas.html', import.meta.url), 'utf8');
  for (const marker of ['url=/kora/','rel="canonical"','Essencial R$ 124,90/mês','Profissional R$ 179,90/mês','Completo R$ 249,90/mês','implantação a partir de R$ 349']) assert.ok(vendas.includes(marker), marker);
  assert.equal(vendas.includes('lista de espera'), false);
  assert.equal(/mascot|mascote/i.test(vendas), false);
  for (const old of ['R$ 119,90','R$ 1.995','R$ 1.438,80','1.199']) assert.equal(vendas.includes(old), false, old);
  assert.equal(/2 meses grátis|dois meses grátis/i.test(vendas), false);
  assert.equal(vendas.includes('Perguntas frequentes'), false);
  assert.equal(/Google|Microsoft|Slack|Notion|AWS|Zapier/.test(vendas), false);
});

check('itens faceis: fallback, modal, duplo clique, promo e textos', () => {
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  const master = readFileSync(new URL('../master.html', import.meta.url), 'utf8');
  const vendas = readFileSync(new URL('../vendas.html', import.meta.url), 'utf8');
  assert.ok(cliente.includes("const DEMO_SLUGS = new Set(['demo-a', 'demo-b', ...NICHE_MODEL_SLUGS])"));
  assert.ok(cliente.includes('realLoadFailed'));
  assert.equal(cliente.includes('banco indisponivel: tenta a demonstracao'), false);
  for (const page of [admin, master]) {
    assert.ok(page.includes('hasRealSession'));
    assert.ok(page.includes('a demonstração não foi aberta'));
    assert.ok(page.includes('runOnce'));
  }
  for (const marker of ['pushModal', "addEventListener('popstate'", 'invalidateBookingPromo', 'runOnce']) {
    assert.ok(cliente.includes(marker), marker);
  }
  assert.ok(vendas.includes('url=/kora/')); // stub sem rodape; suporte vive na pagina principal
  const tx = readFileSync(new URL('../../tx-studio-site/index.html', import.meta.url), 'utf8');
  assert.equal(/Em breve|lista de espera|está chegando|PreOrder/i.test(tx), false);
  assert.ok(tx.includes('suporte@koraagenda.com.br'));
});

check('clientes com conta: migration segura e painel sem quebrar', () => {
  const mig = readFileSync(new URL(
    '../supabase/migrations/20261216141000_clientes_com_conta.sql',
    import.meta.url), 'utf8');
  assert.ok(mig.includes('security definer set search_path = public'));
  assert.ok(mig.includes('public.mfa_satisfied()'));
  assert.ok(mig.includes('public.is_master() or p_shop = public.my_shop_id()'));
  assert.ok(mig.includes('revoke all on function public.shop_account_customers(uuid) from public, anon'));
  assert.ok(mig.includes('grant execute on function public.shop_account_customers(uuid) to authenticated'));
  assert.ok(mig.includes('auth.users'));
  const real = readFileSync(new URL('../js/real.js', import.meta.url), 'utf8');
  assert.ok(real.includes("'shop_account_customers'")); assert.ok(real.includes('p_limit'));
  assert.ok(real.includes('accountCustomersError'));
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes('Baixar PDF dos clientes'));
  assert.ok(!admin.includes('Clientes cadastrados pela empresa'));
  assert.ok(admin.includes('fetchAllCustomersForPdf(shop.id)'));
});

check('CPF opcional: migration com tres etapas e telas mascaradas', () => {
  const mig = readFileSync(new URL(
    '../supabase/migrations/20261216143000_cpf_opcional.sql',
    import.meta.url), 'utf8');
  for (const marker of [
    'public.valid_cpf', 'public.mask_cpf', 'customer_cpf_masked',
    'snapshot_order_cpf_masked', 'reveal_customer_cpf',
    "auth.jwt() ->> 'aal'", "'aal2'", 'reveal_customer_cpf',
    'interval \'1 hour\'', 'audit_log',
    'revoke select, insert, update, delete on public.customer_profiles from authenticated',
    'grant select (user_id, name, phone, created_at)',
    'revoke all on function public.reveal_customer_cpf(uuid, uuid) from public, anon',
  ]) assert.ok(mig.includes(marker), marker);
  assert.equal(mig.includes('details, v_cpf'), false);
  const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  assert.ok(schema.includes('cpf text check (cpf is null or public.valid_cpf(cpf))'));
  assert.ok(schema.includes('public.mask_cpf(cp.cpf)'));
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  for (const marker of ['accCpf', 'regCpf', 'CPF (opcional)',
    'confirmar', 'mascarado', 'bindCpfMask']) {
    assert.ok(cliente.includes(marker), marker);
  }
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  for (const marker of ['Baixar PDF dos clientes',
    '3 últimos dígitos visíveis']) {
    assert.ok(admin.includes(marker), marker);
  }
  assert.ok(!admin.includes('Ver CPF completo'));
  const clientsBlock = admin.slice(admin.indexOf("currentTab === 'clients'"),
    admin.indexOf("currentTab === 'club'"));
  assert.equal(/clientFilter[^;]*cpf/i.test(clientsBlock), false);
});

check('seguranca banco/promo/pedido: migration e schema espelhados', () => {
  const mig = readFileSync(new URL(
    '../supabase/migrations/20261216150000_seguranca_banco_promo_pedido.sql',
    import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  for (const text of [mig, schema]) {
    for (const marker of [
      'guard_shop_visibility', "s.mode = 'catalogo'",
      'promo_attempts', 'promo_attempt_identifier',
      'identifier_hash', 'guard_promo_code_strength',
      'esse codigo nao esta disponivel nesta empresa',
      'muitas tentativas de codigo', "interval '15 minutes'",
      'informe seu nome e um WhatsApp valido',
      'carrinho muito grande', 'kora_media_owner_read',
      'revoke all on public.promo_attempts from public, anon, authenticated',
    ]) assert.ok(text.includes(marker), marker);
    assert.equal(text.includes('new.plan_features'), false);
    assert.equal(text.includes("new.visibility ->> 'vendas'"), false);
    assert.equal(text.includes('create policy kora_media_public_read'), false);
    assert.equal(/\bip_address\b|\bclient_ip\b/.test(text), false);
  }
  assert.ok(mig.includes('update public.shops set visibility = visibility'));
  assert.ok(mig.includes('drop policy if exists kora_media_public_read'));
  assert.ok(mig.includes('returns table (code text, discount_cents int, ok boolean, error text)'));
  const real = readFileSync(new URL('../js/real.js', import.meta.url), 'utf8');
  assert.ok(real.includes('row.ok === false'));
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes('CODIGO_FRACO'));
  assert.ok(admin.includes('pelo menos 6 caracteres'));
});


check('preco fonte unica: migration, schema, painel um campo', () => {
  const mig = readFileSync(new URL(
    '../supabase/migrations/20261216153000_preco_fonte_unica.sql', import.meta.url), 'utf8');
  const schema = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
  for (const text of [mig, schema]) {
    for (const marker of ['price_from', 'sync_price_label',
      'price_label_from_cents', 'parse_price_label_cents',
      'services_price_label_derived', 'club_plans_price_label_derived',
      'products_price_cents_range',
      'case when price_from then null else price_cents end'])
      assert.ok(text.includes(marker), marker);
  }
  const svc = serviceFromRow({ id:'s', shop_id:'l', name:'X', duration_min:30,
    price_label:'R$ 999,00', price_cents:5000, price_from:false,
    description:'', photos:[], video_url:'', active:true });
  assert.equal(svc.priceLabel, 'R$ 50,00');
  const tx = serviceFromRow({ id:'s', shop_id:'l', name:'X', duration_min:30,
    price_label:'A partir de R$ 349, domínio incluído', price_cents:null,
    description:'', photos:[], video_url:'', active:true });
  assert.equal(tx.priceCents, 34900); assert.equal(tx.priceFrom, true);
  const plan = clubPlanFromRow({ id:'p', shop_id:'l', name:'Clube',
    description:'', price_label:'Consultar valor', price_cents:null, active:true });
  assert.equal(plan.priceLabel, 'Consultar valor');
  const admin = readFileSync(new URL('../admin.html', import.meta.url), 'utf8');
  assert.ok(admin.includes("['priceInput', 'Preço"));
  assert.equal(admin.includes("['priceLabel', 'Valor exibido"), false);
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.equal(cliente.includes('parsePriceLabelCents(s.priceLabel)'), false);
});


check('google oauth url volta pra vitrine', () => {
  const u = new URL(googleOAuthUrl('https://koraagenda.com.br/bhrisa'));
  assert.equal(u.searchParams.get('provider'), 'google');
  assert.equal(u.searchParams.get('redirect_to'), 'https://koraagenda.com.br/bhrisa');
});
check('google retorno sessao e erro', () => {
  const ok = parseOAuthReturn('#access_token=abc&refresh_token=def&expires_in=3600');
  assert.equal(ok.session.access_token, 'abc');
  assert.equal(parseOAuthReturn('#error=access_denied').session, null);
  assert.ok(parseOAuthReturn('#error=access_denied').error);
  assert.equal(parseOAuthReturn('').session, null);
});
check('perfil incompleto google', () => {
  assert.equal(customerProfileIncomplete({ name: 'Ana', phone: '0000000000' }), true);
  assert.equal(customerProfileIncomplete({ name: 'Cliente', phone: '27999990000' }), true);
  assert.equal(customerProfileIncomplete({ name: 'Ana', phone: '27999990000' }), false);
});
check('botao google cliente, nao empresa/master', () => {
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.ok(cliente.includes('Entrar com Google'));
  assert.ok(cliente.includes('bookingGoogle'));
  for (const f of ['../admin.html', '../master.html', '../index.html']) {
    assert.equal(readFileSync(new URL(f, import.meta.url), 'utf8').includes('Entrar com Google'), false);
  }
});

check('vinculo cliente-empresa e erro lista distinguido', () => {
  const mig = readFileSync(new URL(
    '../supabase/migrations/20261216223000_vinculo_cliente_empresa.sql',
    import.meta.url), 'utf8');
  assert.ok(mig.includes('shop_customer_links'));
  assert.ok(mig.includes('link_customer_to_shop'));
  assert.ok(mig.includes('enable row level security'));
  assert.ok(mig.includes('revoke all on public.shop_customer_links'));
  const cliente = readFileSync(new URL('../cliente.html', import.meta.url), 'utf8');
  assert.ok(cliente.includes('realLinkCustomerToShop(pub.id'));
  assert.ok(cliente.includes('shopId: pub.id'));
});
console.log(`${passed} testes da camada real passaram.`);
