// Kit premium da EspacoSimonePostal (19/12/2026), gateado pelo slug
// espaco-simone-postal. So e importado em koraagenda.com.br/espaco-simone-postal,
// entao as outras lojas nao carregam nada
// disto. Bibliotecas vendor locais ja existentes (a CSP so
// libera script do proprio dominio): Atropos 2.0.2, Splide
// 4.1.4, AOS 2.3.4 e PhotoSwipe 5.4.4, todas MIT; icones
// Lucide (ISC) em SVG inline no cliente.html.
// Licencas em js/vendor/licenses/.
const V = '20261220e';
const reduced = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = src;
    el.onload = resolve;
    el.onerror = reject;
    document.head.appendChild(el);
  });
}

export async function initEspacoSimonePostalPremium() {
  // Creditos das bibliotecas no rodape, discretos.
  const footerBottom = document.querySelector('.footer-bottom');
  if (footerBottom && !footerBottom.querySelector('.esp-credits')) {
    const credits = document.createElement('span');
    credits.className = 'esp-credits';
    credits.textContent =
      'Efeitos: Atropos, Splide, AOS e PhotoSwipe (MIT). Ícones Lucide (ISC).';
    footerBottom.appendChild(credits);
  }

  const jobs = [];

  // Splide: hero carrossel foto grande, arrastavel, andando
  // sozinho (movimento automatico escolhido no banco) e
  // pausando no toque. Sem movimento para quem pede menos
  // animacao.
  const splideEl = document.querySelector('.esp-splide');
  if (splideEl) {
    jobs.push(loadScript(`js/vendor/splide.min.js?v=${V}`).then(() => {
      if (!window.Splide) return;
      new window.Splide(splideEl, {
        type: 'loop',
        perPage: 1,
        gap: '14px',
        autoplay: !reduced(),
        interval: 4200,
        pauseOnHover: true,
        pauseOnFocus: true,
        drag: true,
        arrows: true,
        pagination: true,
        i18n: {
          prev: 'Foto anterior', next: 'Próxima foto',
          first: 'Primeira foto', last: 'Última foto',
          slideX: 'Ir para a foto %s',
          pageX: 'Ir para a página %s',
          play: 'Retomar o carrossel', pause: 'Pausar o carrossel',
        },
      }).mount();
    }).catch(() => {}));
  }

  // Atropos: 3D leve em 1 card so, o da experiencia em destaque.
  // Desligado para quem prefere menos movimento.
  const atroposEl = document.querySelector('.esp-atropos');
  if (atroposEl && !reduced()) {
    jobs.push(loadScript(`js/vendor/atropos.min.js?v=${V}`).then(() => {
      if (!window.Atropos) return;
      window.Atropos({
        el: atroposEl,
        activeOffset: 28,
        shadowScale: 1.02,
        rotateTouch: 'scroll-y',
        highlight: true,
      });
    }).catch(() => {}));
  }

  // AOS: entrada suave ao rolar. Os atributos entram so aqui,
  // na hora de ligar: se algo falhar, nenhum conteudo fica
  // invisivel.
  if (!reduced()) {
    jobs.push(loadScript(`js/vendor/aos.js?v=${V}`).then(() => {
      if (!window.AOS) return;
      document.querySelectorAll(
        '.esp-news-card, .esp-week, .esp-step, .esp-feature,'
        + ' .service-card, .benefits-band, .esp-faq details,'
        + ' .contact-card',
      ).forEach((el, i) => {
        el.setAttribute('data-aos', 'fade-up');
        el.setAttribute('data-aos-delay', String((i % 4) * 60));
      });
      window.AOS.init({
        duration: 640, easing: 'ease-out-cubic',
        once: true, offset: 60, disable: reduced(),
      });
    }).catch(() => {}));
  }

  // PhotoSwipe: tocar numa foto do hero abre em tela cheia,
  // com zoom. Arrastar continua sendo do Splide. A galeria
  // da experiencia usa o detalhe do produto, foto grande.
  const gallery = document.querySelector('.esp-gallery');
  if (gallery) {
    // Clone do Splide (loop) nao entra no PhotoSwipe: sem isto,
    // tocar na foto clonada abriria o arquivo solto e sairia da
    // vitrine. O toque no clone abre a foto original igual.
    gallery.addEventListener('click', e => {
      const link = e.target.closest('a.esp-photo-link');
      if (!link || !link.closest('.splide__slide--clone')) return;
      e.preventDefault();
      gallery.querySelector(
        `li:not(.splide__slide--clone) a.esp-photo-link[href="${link.getAttribute('href')}"]`,
      )?.click();
    });
    jobs.push(import(`./vendor/photoswipe-lightbox.esm.min.js?v=${V}`)
      .then(({ default: PhotoSwipeLightbox }) => {
        const lightbox = new PhotoSwipeLightbox({
          gallery,
          children: 'li:not(.splide__slide--clone) a.esp-photo-link',
          pswpModule: () => import(`./vendor/photoswipe.esm.min.js?v=${V}`),
          bgOpacity: .98,
          showHideAnimationType: reduced() ? 'none' : 'zoom',
        });
        lightbox.init();
      }).catch(() => {}));
  }

  await Promise.allSettled(jobs);
}
