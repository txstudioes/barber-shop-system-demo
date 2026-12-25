// Leva 3 da auditoria UX 20/12/2026:
// P12, P13, P10, P9, P14, P15, P16, V5, V11, V13.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let n = 0; const ok = () => { n++; };
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const admin = read('admin.html');
const master = read('master.html');
const profissional = read('profissional.html');
const cliente = read('cliente.html');
const css = read('css/style.css');
const has = (src, txt) => { assert.ok(src.includes(txt), txt); ok(); };
const hasnt = (src, txt) => { assert.ok(!src.includes(txt), `nao deveria ter: ${txt}`); ok(); };

// P12: foto preparando trava o Salvar, HEIC explicado, video sem
// falar em demonstracao.
has(admin, 'Preparando foto... espere terminar para salvar.');
has(admin, "const setMediaProcessing = delta => {");
has(admin, "$('saveProduct').disabled = busy;");
has(admin, 'parece foto HEIC do iPhone');
has(admin, 'Mais compatível');
has(admin, "msg('Vídeo grande demais (até 8 MB).");
hasnt(admin, 'Vídeo grande demais para a demonstração');
has(admin, 'Preparando vídeo... espere terminar para salvar.');

// P13: obrigatorio marcado, erro junto do campo com foco e
// aria-invalid, estoque manda na disponibilidade na tela, preco 0
// e Consultar valor, salvar flutuante tambem em Produtos.
has(admin, '<label for="pName">Nome do produto *</label>');
has(admin, '<label for="pPrice">Preço (R$) *</label>');
has(admin, 'Preço 0 mostra “Consultar valor” na vitrine.');
has(admin, 'id="pNameError" role="alert"');
has(admin, "input.setAttribute('aria-invalid', 'true');");
has(admin, "fieldError('pName', 'Informe o nome do produto.');");
has(admin, "fieldError('pPrice',");
has(admin, "fieldError('pStockQty',");
has(admin, 'const syncAvailableFromStock = () => {');
has(admin, 'Esgotado porque o estoque acima está em zero.');
has(admin, "showFloatingSave(() => $('saveProduct')?.click());");
has(admin, "['vitrine', 'products'].includes(currentTab)");

// P10: agenda abre em hoje e proximos, filtro de periodo, passados
// e cancelados recolhidos, selo de status legivel.
has(admin, "let agendaRange = 'proximos';");
has(admin, "['proximos', 'Hoje e próximos']");
has(admin, "['semana', 'Próximos 7 dias']");
has(admin, 'Passados e cancelados (${archive.length})');
has(admin, '<details class="agenda-archive">');
has(admin, "confirmado: 'Confirmado', cancelado: 'Cancelado', concluido: 'Concluído'");
hasnt(admin, '· ${a.status}</small>');

// P9: busca do topo saiu (prometia cliente e caia no PDF; lista no
// painel e o G9, decisao do Lucas), subtitulo diz a verdade.
hasnt(admin, 'id="globalSearch"');
hasnt(admin, 'Buscar cliente...');
has(admin, "clients: ['Clientes', 'Baixe o PDF com nome, e-mail e telefone dos clientes da empresa']");

// P14: Desfazer ao remover midia e Desmarcar nomeando cliente/hora.
has(admin, 'function showMediaUndo(label, restore) {');
has(admin, "showMediaUndo('Foto removida do produto.'");
has(admin, "showMediaUndo('Vídeo removido do produto.'");
has(admin, "showMediaUndo('Foto de capa removida.'");
has(admin, "showMediaUndo('Logo removida.'");
has(admin, "showMediaUndo('Imagem de fundo removida.'");
has(profissional, 'Desmarcar ${label}?');
has(profissional, 'o horário de ${client?.name || appt.clientName');
hasnt(profissional, "confirm('Desmarcar este horário?')");

// P15: skip-link, foco no titulo, role nas mensagens, label com for
// (ou envolvendo o controle), fonte de input de 16px, link AA.
for (const [name, src] of [['admin', admin], ['master', master],
  ['profissional', profissional]]) {
  has(src, 'class="skip-link"');
  has(src, '<h1 id="areaTitle" tabindex="-1">');
  assert.ok(!/<div class="msg" id="[^"]+"><\/div>/.test(src),
    `${name}: msg sem role`); ok();
  assert.ok(!src.includes('<label>'), `${name}: label sem for nem controle dentro`); ok();
}
has(admin, "$('areaTitle').focus({ preventScroll: true });");
has(master, "$('areaTitle').focus({ preventScroll: true });");
has(profissional, "getElementById('areaTitle')?.focus({ preventScroll: true });");
has(css, 'input[type="file"] { padding: 10px 12px; font-size: 1rem; }');
has(css, '.day-card .times input { padding: 9px 10px; font-size: 1rem; }');
has(css, 'a { color: var(--accent-text); }');
{ // contraste do link no tema escuro: color-mix(#8b5cf6 42%, white)
  const mix = [0x8b, 0x5c, 0xf6].map(v => Math.round(v * .42 + 255 * .58));
  const lum = rgb => {
    const c = rgb.map(v => { const x = v / 255;
      return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
    return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
  };
  const ratio = (lum(mix) + .05) / (lum([0x1b, 0x1b, 0x25]) + .05);
  assert.ok(ratio >= 4.5, `link ${ratio.toFixed(2)}:1`); ok();
}

// P16: um salvar por empresa, mensagem no card, Nova empresa some
// no real, auditoria legivel.
hasnt(master, '>Salvar assinatura</button>');
has(master, 'id="shopMsg-${s.id}" role="status"');
has(master, 'function showShopMsg(id, text, kind) {');
has(master, "document.querySelector('#sideNav button[data-tab=\"create\"]')");
has(master, "criar_empresa: 'Criou empresa'");
has(master, "reveal_customer_cpf: 'Revelou CPF de cliente'");

// V5: Enter busca, erro aparece, chips acompanham, vazio conforme
// busca/categoria e limpar busca volta ao catalogo.
has(cliente, "if (e.key === 'Enter') { e.preventDefault(); runCatalogSearch(); }");
has(cliente, 'Não consegui buscar agora:');
has(cliente, 'id="catalogSearchClear"');
has(cliente, 'async function clearCatalogSearch() {');
has(cliente, 'Nenhum produto para “${escapeHtml(productSearch.trim())}”');
has(cliente, 'data-clear-search>Limpar busca</button>');
has(cliente, 'data-clear-search>Ver todos</button>');

// V11: aberto agora, domingo aberto aparece, vazio distinguindo.
has(cliente, 'function openNowInfo(now = new Date()) {');
has(cliente, 'Aberto agora · fecha às');
has(cliente, 'Fechado agora · abre ${when} às');
has(cliente, "(h.weekday === 0 && h.open && h.close)");
has(cliente, 'A empresa não atende nesse dia.');
has(cliente, 'O atendimento de hoje já terminou.');
has(cliente, 'Horários lotados nesse dia.');
{
  // openNowInfo de verdade, extraido da vitrine.
  const start = cliente.indexOf('function openNowInfo');
  const end = cliente.indexOf('const openNowBadgeHtml');
  const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const make = hours => new Function('pub', 'WEEKDAYS',
    `${cliente.slice(start, end)}; return openNowInfo;`)({ hours }, WEEKDAYS);
  const segSex = [1, 2, 3, 4, 5].map(weekday =>
    ({ weekday, open: '09:00', close: '18:00' }));
  // segunda 10h: aberto
  assert.equal(make(segSex)(new Date(2026, 11, 21, 10, 0)).label,
    'Aberto agora · fecha às 18:00'); ok();
  // segunda 8h: abre hoje
  assert.equal(make(segSex)(new Date(2026, 11, 21, 8, 0)).label,
    'Fechado agora · abre hoje às 09:00'); ok();
  // segunda 19h: abre amanha
  assert.equal(make(segSex)(new Date(2026, 11, 21, 19, 0)).label,
    'Fechado agora · abre amanhã às 09:00'); ok();
  // sabado a noite, domingo fechado: abre segunda
  assert.equal(make(segSex)(new Date(2026, 11, 19, 19, 0)).label,
    'Fechado agora · abre segunda às 09:00'); ok();
  // domingo aberto no banco conta
  const withSunday = [...segSex, { weekday: 0, open: '12:00', close: '20:30' }];
  assert.equal(make(withSunday)(new Date(2026, 11, 20, 13, 0)).label,
    'Aberto agora · fecha às 20:30'); ok();
  // sem horario cadastrado: sem selo, nao inventa
  assert.equal(make([])(new Date(2026, 11, 21, 10, 0)), null); ok();
}

// V13: aria-pressed nas escolhas e anuncio para leitor de tela.
has(cliente, 'id="srLive" aria-live="polite" role="status"');
has(cliente, "announceSr('Adicionado ao carrinho.');");
has(cliente, "announceSr('Adicionado ao agendamento.');");
has(cliente, 'data-service="${s.id}" aria-pressed="${s.id === selectedServiceId}"');
has(cliente, 'data-barber="${b.id}" aria-pressed="${b.id === selectedBarberId}"');
has(cliente, 'aria-pressed="${iso === selectedDate}"');
has(cliente, 'data-t="${t}" aria-pressed="${t === selectedTime}"');
has(cliente, 'aria-pressed="${sz === detailState.size}"');
has(cliente, 'aria-live="polite" aria-label="Quantidade: ${i.qty}"');
// selo do flutuante e aria-hidden, mas o rotulo do botao diz a conta
has(cliente, 'label: `Ver carrinho, ${cartCount()}');

// Cache da leva.
for (const f of ['admin.html', 'master.html', 'profissional.html',
  'cliente.html', 'index.html']) {
  has(read(f), '20261220f');
  hasnt(read(f), '20261220d');
}

console.log(`auditoria-ux-leva3: ${n} verificacoes ok`);
