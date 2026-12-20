// Dashboard animado do painel (item 5 do design, 16/12/2026): codigo
// proprio, inspirado na referencia do Lucas sem copiar nada dela.
// Vale para a visao geral da empresa (agenda e catalogo) e para a
// visao do CEO no Master, que ja tinham cartoes e graficos de barras
// com numeros calculados dos dados cadastrados. Este modulo nao cria
// metrica nenhuma: ele so desenha o cartao com o valor que quem chama
// calculou e, na primeira entrada da sessao, conta do zero ate esse
// valor em menos de um segundo. O valor final ja vai no HTML (visivel
// e para o leitor de tela), entao a animacao nunca atrasa a leitura,
// nunca bloqueia clique e nunca mostra numero inventado: sem dado
// numerico, com menos movimento ou com a aba escondida, o cartao
// nasce parado no valor final.
import { escapeHtml, formatBRL } from './core.js?v=20261220b';

// Contagem curta de proposito: entrada, nao espera. O atraso do
// escalonamento entra por cartao (data-count-delay), tambem curto.
export const DASHBOARD_COUNT_MS = 620;
export const DASHBOARD_STAGGER_MS = 40;
const MAX_INDEX = 10;

// Valor no meio da contagem: desacelera no fim (ease-out cubico) e
// nunca passa do alvo nem fica abaixo de zero.
export function countValueAt(target, progress) {
  const end = Number(target);
  if (!Number.isFinite(end) || end <= 0) return 0;
  const p = Math.min(1, Math.max(0, Number(progress) || 0));
  return end * (1 - Math.pow(1 - p, 3));
}

// Mesmo formato da tela: inteiro com milhar pt-BR ou reais a partir
// de centavos (formatBRL do nucleo, a mesma fonte de preco da Kora).
export function formatCountValue(value, kind = 'int') {
  if (kind === 'brl') return formatBRL(value);
  return Math.round(Number(value) || 0).toLocaleString('pt-BR');
}

const clampIndex = index =>
  Math.min(MAX_INDEX, Math.max(0, Math.trunc(Number(index) || 0)));

// Numeros exatos (itens 4-6, 17/12/2026): a lista em tela e paginada,
// entao comprimento da lista carregada nao e total. Quando o banco
// manda a contagem agregada (db.counts), ela manda no total; sem ela,
// o numero e so o carregado e a tela rotula assim, sem fingir total.
// Total do banco menor que o carregado (contagem velha apos criar ou
// carregar mais) nao encolhe o numero: vale o maior dos dois.
export function bankTotal(totalFromBank, loaded) {
  const loadedCount = Math.max(0, Math.trunc(Number(loaded) || 0));
  const total = Number(totalFromBank);
  if (totalFromBank === null || totalFromBank === undefined
    || totalFromBank === '' || !Number.isFinite(total)) return null;
  return Math.max(loadedCount, Math.trunc(total));
}

// Rotulo de escopo de uma contagem: '' quando carregado ja e o todo
// (sem mais paginas e sem total maior no banco); senao diz quantos
// estao carregados e qual e o total, ou que ha mais no banco quando
// o total exato nao veio.
export function loadedTotalNote(loaded, totalFromBank, hasMore = false) {
  const loadedCount = Math.max(0, Math.trunc(Number(loaded) || 0));
  const total = bankTotal(totalFromBank, loadedCount);
  if (total !== null && total > loadedCount) {
    return `${loadedCount} carregado(s) de ${total} no banco`;
  }
  if (hasMore) return `${loadedCount} carregado(s) · há mais no banco`;
  return '';
}

// Cabecalho de lista: mostrados (apos busca/filtro), carregados e
// total do banco quando existe. Sem total e sem mais paginas, o
// carregado e o todo e o rotulo volta a ser so o cadastrado.
export function listCountLabel({
  shown, loaded, totalFromBank = null, hasMore = false, noun = 'item(ns)',
} = {}) {
  const shownCount = Math.max(0, Math.trunc(Number(shown) || 0));
  const loadedCount = Math.max(shownCount,
    Math.trunc(Number(loaded) || 0));
  const total = bankTotal(totalFromBank, loadedCount);
  if (total !== null && total > loadedCount) {
    return `${shownCount} mostrado(s) · ${loadedCount} carregado(s) `
      + `de ${total} ${noun} no banco`;
  }
  if (hasMore) {
    return `${shownCount} mostrado(s) · ${loadedCount} carregado(s) `
      + `· há mais ${noun} no banco`;
  }
  if (shownCount !== loadedCount) {
    return `${shownCount} de ${loadedCount} ${noun}`;
  }
  return `${loadedCount} ${noun}`;
}

// Cartao de resumo de vidro. value e o numero real ja calculado por
// quem chama (contagem ou centavos com kind 'brl'); display permite
// um texto final diferente sem perder a contagem. O numero animado e
// so visual (aria-hidden): o leitor de tela recebe o valor final uma
// vez, no .sr-only, sem ouvir a contagem passando.
export function statCardHtml({
  label, value, note, highlight = false, index = 0, kind = 'int',
  key = '', display = null,
} = {}) {
  const i = clampIndex(index);
  const numeric = Number.isFinite(Number(value)) && value !== null
    && value !== '' ? Number(value) : null;
  const finalText = display ?? (numeric === null
    ? String(value ?? '') : formatCountValue(numeric, kind));
  const countable = numeric !== null && numeric > 0;
  const countAttrs = countable
    ? ` data-count="${numeric}" data-count-kind="${kind === 'brl' ? 'brl' : 'int'}"`
      + ` data-count-key="${escapeHtml(key || label)}"`
      + ` data-count-delay="${i * DASHBOARD_STAGGER_MS}"`
    : '';
  return `<article class="stat-card${highlight ? ' highlight' : ''}"`
    + ` style="--dash-i:${i}">`
    + `<span class="stat-label">${escapeHtml(label)}</span>`
    + `<span class="stat-value"><span aria-hidden="true"${countAttrs}>`
    + `${escapeHtml(finalText)}</span>`
    + `<span class="sr-only">${escapeHtml(finalText)}</span></span>`
    + `<span class="stat-note">${escapeHtml(note)}</span></article>`;
}

// Chaves ja contadas nesta sessao: voltar para a aba ou redesenhar
// depois de salvar nao conta de novo nem repete a entrada.
const countedKeys = new Set();

// Liga a entrada do dashboard dentro de root (painel da empresa ou
// secao do CEO). Chamar de forma sincrona logo apos desenhar o HTML,
// antes da primeira pintura: quem vai contar ja nasce em zero e quem
// nao vai ja esta no valor final. Devolve quantos numeros contaram.
export function animateDashboard(root, opts = {}) {
  if (!root?.querySelectorAll) return 0;
  const reduced = opts.reducedMotion
    ?? (typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const hidden = opts.hidden
    ?? (typeof document !== 'undefined' && document.hidden);
  const raf = opts.requestAnimationFrame
    ?? (typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame : null);
  const seen = opts.seen ?? countedKeys;
  const duration = Math.min(900, Math.max(0,
    Number(opts.duration ?? DASHBOARD_COUNT_MS) || 0));

  // Entrada escalonada so na primeira vez: nas proximas, o CSS recebe
  // .dashboard-static e os cartoes nascem parados, sem piscar a cada
  // redesenho (salvar empresa, trocar de aba e voltar).
  const firstEntry = root.dataset?.dashboardEntered !== '1';
  if (root.dataset) root.dataset.dashboardEntered = '1';
  if (!firstEntry || reduced) root.classList?.add('dashboard-static');
  else {
    const timer = setTimeout(
      () => root.classList?.add('dashboard-static'), 1200);
    timer?.unref?.();
  }

  let animated = 0;
  for (const el of root.querySelectorAll('[data-count]')) {
    const target = Number(el.dataset?.count);
    const kind = el.dataset?.countKind === 'brl' ? 'brl' : 'int';
    const key = el.dataset?.countKey || '';
    const finalText = formatCountValue(target, kind);
    if (!Number.isFinite(target) || target <= 0 || reduced || hidden
      || !raf || !duration || (key && seen.has(key))) {
      el.textContent = finalText;
      if (key) seen.add(key);
      continue;
    }
    if (key) seen.add(key);
    animated++;
    const delay = Math.min(400,
      Math.max(0, Number(el.dataset?.countDelay) || 0));
    el.textContent = formatCountValue(0, kind);
    let start = null;
    const step = now => {
      // Saiu da tela no meio (troca de aba): fecha no valor final e
      // para, sem deixar animacao orfa rodando.
      if (el.isConnected === false) { el.textContent = finalText; return; }
      if (start === null) start = now;
      const progress = (now - start - delay) / duration;
      if (progress < 0) { raf(step); return; }
      el.textContent = progress >= 1
        ? finalText
        : formatCountValue(countValueAt(target, progress), kind);
      if (progress < 1) raf(step);
    };
    raf(step);
  }
  return animated;
}
