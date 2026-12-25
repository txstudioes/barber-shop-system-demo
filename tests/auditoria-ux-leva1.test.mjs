// Auditoria UX 20/12/2026, Leva 1: P1-P8, V1-V4, V6, V10, S1.
// Trava as correcoes para nao voltarem numa edicao futura.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { friendlyError } from '../js/supabase.js';
import { loadedTotalNote, listCountLabel } from '../js/dashboard.js';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
let n = 0; const ok = () => { n++; };
const has = (text, trecho) => { assert.ok(text.includes(trecho), trecho); ok(); };
const lacks = (text, trecho) => { assert.ok(!text.includes(trecho), trecho); ok(); };

const admin = read('admin.html');
const master = read('master.html');
const profissional = read('profissional.html');
const cliente = read('cliente.html');
const vendas = read('vendas.html');
const css = read('css/style.css');

// P1: vazio nao diz "ao lado" e tem botao para o formulario.
for (const page of [admin, profissional]) {
  lacks(page, 'formulário ao lado');
  lacks(page, 'Cadastre ao lado');
  lacks(page, 'Agende ao lado');
  has(page, 'data-goto-form');
  has(page, "closest('.crud-grid')");
}

// P2 + V2: alvo minimo de 44px.
for (const trecho of [
  'button.ghost, button.danger { min-height: 44px;',
  '.banner-row .banner-actions button { min-height: 44px;',
  '.toggle-password { width: 44px; height: 44px;',
  '.switch-row input[type="checkbox"] {\n  width: 52px; height: 44px;',
  '.check-row { min-height: 44px;',
  '.qty-ctrl button { width: 44px; height: 44px;',
  '.detail-close, .detail-nav { width: 44px; height: 44px; }',
  '.cat-chips button { min-height: 44px; }',
  '.calendar-head button { width: 44px; height: 44px; }',
  '.calendar-grid .day { min-height: 44px; }',
  '.carousel-dot {\n  width: 44px; height: 44px;',
  'html .fg-faq summary',
]) has(css, trecho);

// P3: menu inferior legivel com degrade de rolagem.
has(css, '.side-nav button, .logout-btn { font-size: .72rem; min-height: 48px; }');
has(css, 'mask-image: linear-gradient(90deg, #000 calc(100% - 30px), transparent);');

// P4: nome da empresa/painel na topbar do celular.
has(admin, 'id="topbarShopName"');
has(admin, "$('topbarShopName').textContent = shop.name;");
has(admin, "$('topbarShopName').textContent = updated.name;");
has(master, '<small class="topbar-shop" id="topbarAccount">Kora Master · Painel do CEO</small>'); // conta logada entra aqui (25/12)
has(css, '.topbar-shop {');

// P5 + P6: login com form, olho, Entrando e uma tela por vez.
for (const page of [admin, master]) {
  has(page, '<form id="loginForm" novalidate>');
  has(page, 'id="togglePassword"');
  has(page, "btn.textContent = 'Entrando...';");
  has(page, 'function showLoginForm(id)');
  has(page, "showLoginForm('mfaForm')");
  has(page, "showLoginForm('recoveryForm')");
  has(page, 'id="mfaBack"');
  lacks(page, "$('mfaForm').hidden = false;");
  lacks(page, "$('recoveryForm').hidden = false;");
}
has(admin, '>Entrar na minha empresa</button>');
has(master, '>Entrar no Kora Master</button>');

// P7: erro nao mapeado nao vaza ingles; regra em portugues fica.
assert.match(friendlyError(new Error('access_denied: internal detail')),
  /Algo deu errado\. Tente de novo/); ok();
assert.ok(!friendlyError(new Error('access_denied')).includes('access_denied')); ok();
assert.equal(friendlyError(new Error('esse codigo ja venceu')),
  'esse codigo ja venceu'); ok();
assert.equal(friendlyError(new Error('Horário já ocupado para esse profissional.')),
  'Horário já ocupado para esse profissional.'); ok();

// P8: sem jargao de banco/carregado para o dono; taxas fora do rodape.
assert.equal(loadedTotalNote(12, 40), 'mostrando 12 de 40'); ok();
assert.equal(listCountLabel({ shown: 12, loaded: 12, totalFromBank: 40, noun: 'produto(s)' }),
  'mostrando 12 de 40 produto(s)'); ok();
has(admin, "? 'Salvo ✓'");
lacks(admin, 'Salvo no banco');
lacks(admin, 'carregado(s) de');
const rodapeAdmin = admin.slice(admin.indexOf('<footer class="page-foot">'),
  admin.indexOf('</footer>'));
lacks(rodapeAdmin, 'Taxas de pagamento');
has(rodapeAdmin, 'suporte@koraagenda.com.br');
has(admin, 'paymentFeesNoticeHtml()'); // continua em Configuracoes/Pix

// V1: WhatsApp sobe quando o carrinho/resumo aparece.
has(cliente, "document.body.classList.toggle('has-float-fab', Boolean(visible));");
has(css, 'body.has-float-fab .fg-whats-float,');
has(css, 'bottom: calc(92px + env(safe-area-inset-bottom));');

// V3: contraste calculado dos CTAs e do --faint das lojas claras.
const lum = hex => {
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
};
const contraste = (a, b) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
for (const [cta, texto] of [
  ['#b84a6e', '#fff7f9'], // For Girl's
  ['#7a6a45', '#fdfaf2'], // Casa Olimpia
  ['#8a6524', '#fdfaf2'], ['#7a5230', '#fdfaf2'], // Farmvet
  ['#8a641f', '#fdfaf2'], ['#6e4f16', '#fdfaf2'], // Espaco Simone
]) assert.ok(contraste(cta, texto) >= 4.5, `${cta} x ${texto}`), ok();
for (const [file, faint, fundo] of [
  ['css/casa-olimpia.css', '#6b5c46', '#f3ead9'],
  ['css/farmvet.css', '#77644e', '#f5ebdd'],
  ['css/espaco-simone-postal.css', '#73634a', '#f3ead9'],
  ['css/maison-julie-douceur.css', '#7d5a64', '#f6ebd8'],
  ['css/meu-bem-imoveis.css', '#7d5a53', '#f6e9d4'],
]) {
  has(read(file), `--faint: ${faint};`);
  assert.ok(contraste(faint, fundo) >= 4.5, `${file} faint`); ok();
}
lacks(read('css/for-girls.css'), 'linear-gradient(135deg, var(--fg-rose), var(--fg-wine-2))');
lacks(read('css/casa-olimpia.css'), 'linear-gradient(135deg, var(--co-gold), var(--co-leaf-2))');
lacks(read('css/farmvet.css'), 'linear-gradient(135deg, var(--fv-gold), var(--fv-wood))');
lacks(read('css/espaco-simone-postal.css'), 'linear-gradient(135deg, var(--esp-gold), var(--esp-wood))');

// V4: piso de fonte informativa.
for (const trecho of [
  '.site-brand .brand-name small { font-size: .75rem;',
  '.kora-partnership { font-size: .75rem; }',
  '.calendar-grid .dow { font-size: .75rem; }',
  '.checkout-step-label small { font-size: .75rem; }',
]) has(css, trecho);
lacks(css, '.kora-partnership { font-size: .62rem;');

// V6: secao de destaques so nasce com destaque disponivel.
has(cliente, 'const featuredProducts = (pub.products || [])');
assert.equal((cliente.match(/\$\{featuredProducts\.length \? `/g) || []).length, 4); ok();
lacks(cliente, 'pub.products.filter(x => x.featured && x.available)');

// V10: rodape separa loja de sistema e renomeia a entrada.
has(cliente, 'Pedido ou agendamento: fale com a loja');
has(cliente, 'Suporte do sistema Kora:');
has(cliente, '>Página inicial da Kora</a>');
lacks(cliente, '>Entrada</a>');

// S1 (atualizado 25/12/2026): /vendas virou redirecionamento para a
// pagina principal; sem lista de espera nem preco divergente.
has(vendas, 'url=/kora/');
has(vendas, 'rel="canonical" href="https://koraagenda.com.br/kora/"');
has(vendas, 'Essencial R$ 124,90/mês');
lacks(vendas, 'lista de espera');
lacks(vendas, '1.124,90');
lacks(vendas, 'em validação');

// Cache da leva (vendas e stub sem assets, fora da lista).
for (const page of [admin, master, cliente]) {
  has(page, '20261220f');
  lacks(page, '20261220b');
}

console.log(`auditoria-ux-leva1: ${n} ok`);
