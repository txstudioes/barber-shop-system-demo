// Navegacao de vidro (item 2 do design, 16/12/2026): codigo proprio,
// inspirado na referencia do Lucas sem copiar nada dela. A pilula do
// item ativo desliza entre os botoes do menu (lateral no computador,
// barra inferior no celular): este modulo mede o botao .sel e entrega
// posicao/tamanho para o CSS pelas variaveis --glass-ind-*. Tambem
// mantem aria-current="page" so no item ativo. Sem este modulo (ou
// antes dele medir), o CSS mantem o fundo roxo direto no botao .sel.
export function mountGlassNav(nav) {
  if (!nav) return () => {};
  let queued = false;
  const update = () => {
    const active = nav.querySelector('button.sel:not(.hidden)');
    nav.querySelectorAll('button[data-tab]').forEach(btn => {
      if (btn === active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    // Painel ainda escondido (tela de login): sem medida, sem pilula;
    // o ResizeObserver chama de novo quando o painel aparece.
    if (!active || !active.offsetWidth || !active.offsetHeight) {
      nav.classList.remove('has-indicator');
      return;
    }
    nav.style.setProperty('--glass-ind-x', `${active.offsetLeft}px`);
    nav.style.setProperty('--glass-ind-y', `${active.offsetTop}px`);
    nav.style.setProperty('--glass-ind-w', `${active.offsetWidth}px`);
    nav.style.setProperty('--glass-ind-h', `${active.offsetHeight}px`);
    nav.classList.add('has-indicator');
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  };
  // Troca de aba e itens que somem/aparecem (loja x agenda) mudam a
  // classe dos botoes; tamanho da barra/botoes muda ao girar a tela,
  // abrir o painel ou trocar entre menu lateral e barra inferior.
  new MutationObserver(schedule).observe(nav, {
    attributes: true, subtree: true, attributeFilter: ['class'],
  });
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(schedule);
    ro.observe(nav);
    nav.querySelectorAll('button[data-tab]').forEach(btn => ro.observe(btn));
  }
  window.addEventListener('resize', schedule);
  // Fonte que chega depois muda a largura dos rotulos na barra.
  document.fonts?.ready?.then(schedule).catch(() => {});
  schedule();
  return schedule;
}
