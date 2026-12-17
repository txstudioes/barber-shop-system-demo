// Fallback global de imagens da Kora (item 10, 17/12/2026).
//
// Imagem quebrada nunca mostra o icone quebrado do navegador nem o
// texto alternativo sobreposto ao conteudo:
//   - foto de conteudo (produto, servico, equipe, logo da empresa,
//     miniatura do painel): vira um placeholder elegante em SVG
//     (data URI, permitido pelo img-src da CSP) na mesma caixa, com
//     a inicial do alt quando houver;
//   - decorativa (mascote) e capa do hero: some, e o fundo/gradiente
//     que ja existe atras aparece;
//   - QR Code (Pix/MFA): some e entra um aviso para usar o codigo
//     copia e cola / chave manual. Nunca um QR de mentira.
//
// Como funciona sem tocar em cada tela: este script classico entra
// no <head> das paginas (cliente, admin, master, vendas, index) e
// escuta o evento "error" em fase de captura no document. Erro de
// <img> nao borbulha, mas a captura pega tambem imagem criada depois
// via innerHTML (vitrine, painel, pagamento). Sem handler inline
// (onerror=), entao a CSP continua fechada: script-src 'self'.
//
// Override pontual, quando uma tela quiser outro comportamento:
//   data-img-fallback="hide" | "placeholder" | "note"
//   data-img-fallback-note="texto do aviso" (so no modo note)
//
// Se o app trocar o src depois do fallback (ex.: previa do painel),
// o estado limpa sozinho e a nova imagem tem a chance dela.
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  if (document.documentElement.dataset.koraImgFallback) return;
  document.documentElement.dataset.koraImgFallback = '1';

  var MODES = { hide: 1, placeholder: 1, note: 1 };
  // src do placeholder aplicado em cada img, para nao confundir a
  // nossa troca com uma troca de src feita pelo app.
  var applied = typeof WeakMap === 'function' ? new WeakMap() : null;

  function classHas(img, name) {
    return !!(img.classList && img.classList.contains(name));
  }

  function modeFor(img) {
    var explicit = img.dataset && img.dataset.imgFallback;
    if (explicit && MODES[explicit]) return explicit;
    if (classHas(img, 'payment-qr') || classHas(img, 'mfa-qr')) return 'note';
    if (classHas(img, 'kora-mascot') || classHas(img, 'hero-cover')) return 'hide';
    if (img.hasAttribute && img.hasAttribute('data-kora-mascot')) return 'hide';
    return 'placeholder';
  }

  // Inicial elegante a partir do alt ("Logo de BHRISA" -> B,
  // "Blusa Vic" -> B). So letra/numero: nada do alt entra cru no SVG.
  function initialFor(img) {
    var alt = String((img.getAttribute && img.getAttribute('alt')) || '');
    // Alt generico do painel ("Foto 1", "Previa da capa") nao vira
    // inicial: nesses casos o icone discreto fica melhor.
    if (/^(prévia|previa|foto|banner|imagem|capa|qr)\b/i.test(alt)) return '';
    alt = alt.replace(/^logo\s+(de|da|do)\s+/i, '');
    var match = alt.match(/[a-zA-Z0-9À-ÿ]/);
    return match ? match[0].toUpperCase() : '';
  }

  function brandColor() {
    try {
      var value = getComputedStyle(document.documentElement)
        .getPropertyValue('--purple').trim();
      // So hex de 6 digitos entra no SVG; qualquer outra coisa cai
      // no roxo padrao da Kora.
      if (/^#[0-9a-fA-F]{6}$/.test(value)) return value;
    } catch (e) { /* sem estilo computado: usa o padrao */ }
    return '#6d28d9';
  }

  function isLight() {
    var root = document.documentElement;
    return !!(root.dataset && root.dataset.theme === 'light');
  }

  // Proporcao da caixa atual (atributos width/height vencem; senao o
  // tamanho ja desenhado), limitada para nao gerar SVG absurdo.
  function aspectFor(img) {
    var w = Number(img.getAttribute && img.getAttribute('width')) || img.clientWidth || 0;
    var h = Number(img.getAttribute && img.getAttribute('height')) || img.clientHeight || 0;
    if (!(w > 0) || !(h > 0)) return 4 / 3;
    return Math.min(5, Math.max(0.2, w / h));
  }

  function placeholderSrc(img) {
    var aspect = aspectFor(img);
    var width = 480;
    var height = Math.round(width / aspect);
    var light = isLight();
    var bg1 = light ? '#f3f0fa' : '#1d1830';
    var bg2 = light ? '#e6def7' : '#120e20';
    var ink = light ? '#6d28d9' : '#c4b5fd';
    var brand = brandColor();
    var initial = initialFor(img);
    var cx = width / 2;
    var cy = height / 2;
    var r = Math.max(26, Math.min(width, height) * 0.17);
    var center = initial
      ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + brand
        + '" fill-opacity="0.16" stroke="' + brand + '" stroke-opacity="0.45"/>'
        + '<text x="' + cx + '" y="' + cy + '" font-family="system-ui,sans-serif"'
        + ' font-size="' + Math.round(r * 1.05) + '" font-weight="800" fill="' + ink
        + '" text-anchor="middle" dominant-baseline="central">' + initial + '</text>'
      : '<g fill="none" stroke="' + ink + '" stroke-width="7" stroke-linecap="round"'
        + ' stroke-linejoin="round" opacity="0.85">'
        + '<rect x="' + (cx - r) + '" y="' + (cy - r * 0.78) + '" width="' + (r * 2)
        + '" height="' + (r * 1.56) + '" rx="14"/>'
        + '<circle cx="' + (cx - r * 0.42) + '" cy="' + (cy - r * 0.3) + '" r="' + (r * 0.16)
        + '" fill="' + ink + '" stroke="none"/>'
        + '<path d="M' + (cx - r) + ' ' + (cy + r * 0.78) + ' L' + (cx - r * 0.25) + ' '
        + (cy + r * 0.05) + ' L' + (cx + r * 0.3) + ' ' + (cy + r * 0.5) + ' L'
        + (cx + r * 0.62) + ' ' + (cy + r * 0.18) + ' L' + (cx + r) + ' ' + (cy + r * 0.78) + '"/>'
        + '</g>';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width
      + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">'
      + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="' + bg1 + '"/>'
      + '<stop offset="0.55" stop-color="' + brand + '" stop-opacity="0.28"/>'
      + '<stop offset="1" stop-color="' + bg2 + '"/>'
      + '</linearGradient></defs>'
      + '<rect width="' + width + '" height="' + height + '" fill="url(#g)"/>'
      + center + '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function noteTextFor(img) {
    var explicit = img.dataset && img.dataset.imgFallbackNote;
    if (explicit) return explicit;
    if (classHas(img, 'mfa-qr')) {
      return 'QR Code indisponível agora. Use a chave manual abaixo.';
    }
    return 'QR Code indisponível agora. Use o código copia e cola abaixo.';
  }

  function hide(img) {
    img.classList.add('img-fallback-hidden');
    // Inline com !important alem da classe: mesmo se o CSS vier de
    // cache antigo, a imagem quebrada nao aparece.
    if (img.style && img.style.setProperty) {
      img.style.setProperty('display', 'none', 'important');
    }
    img.setAttribute('aria-hidden', 'true');
  }

  function clearFallback(img) {
    if (!img.dataset || !img.dataset.koraImgFallback) return;
    delete img.dataset.koraImgFallback;
    img.classList.remove('img-fallback-hidden', 'img-fallback-placeholder');
    if (img.style && img.style.removeProperty) img.style.removeProperty('display');
    img.removeAttribute('aria-hidden');
    var note = img.nextElementSibling;
    if (note && note.classList && note.classList.contains('img-fallback-note')) {
      note.remove();
    }
    if (applied) applied.delete(img);
  }

  function handle(img) {
    if (!img || img.tagName !== 'IMG') return false;
    // Ja tratada e o placeholder tambem falhou (nao deveria): some,
    // sem loop de erro.
    if (img.dataset.koraImgFallback) {
      if (img.dataset.koraImgFallback === 'placeholder') {
        img.dataset.koraImgFallback = 'hide';
        hide(img);
      }
      return true;
    }
    var mode = modeFor(img);
    img.dataset.koraImgFallback = mode;
    // srcset/sizes apontam para a mesma imagem quebrada: fora, para
    // o navegador nao tentar de novo por cima do fallback.
    img.removeAttribute('srcset');
    img.removeAttribute('sizes');
    if (mode === 'hide') {
      hide(img);
      return true;
    }
    if (mode === 'note') {
      hide(img);
      if (img.parentNode && document.createElement) {
        var note = document.createElement('p');
        note.className = 'img-fallback-note';
        note.setAttribute('role', 'status');
        note.textContent = noteTextFor(img);
        img.parentNode.insertBefore(note, img.nextSibling);
      }
      return true;
    }
    var src = placeholderSrc(img);
    if (applied) applied.set(img, src);
    img.classList.add('img-fallback-placeholder');
    img.src = src;
    return true;
  }

  function isBroken(img) {
    var hasSource = img.hasAttribute('src') || img.hasAttribute('srcset');
    return hasSource && img.complete && img.naturalWidth === 0
      && !img.dataset.koraImgFallback;
  }

  // Imagem que ja quebrou antes deste script rodar (cache, script
  // carregado tarde): a varredura pega pelo complete/naturalWidth.
  function scan(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var found = 0;
    scope.querySelectorAll('img').forEach(function (img) {
      if (isBroken(img) && handle(img)) found++;
    });
    return found;
  }

  document.addEventListener('error', function (event) {
    var target = event && event.target;
    if (target && target.tagName === 'IMG') handle(target);
  }, true);

  // Carregou de verdade depois (src novo valido): limpa o estado.
  document.addEventListener('load', function (event) {
    var target = event && event.target;
    if (!target || target.tagName !== 'IMG') return;
    if (applied && applied.get(target) === target.getAttribute('src')) return;
    clearFallback(target);
  }, true);

  // App trocou o src de uma img ja tratada: limpa na hora, para a
  // nova imagem nao nascer escondida nem com placeholder velho.
  if (typeof MutationObserver === 'function' && document.documentElement) {
    var observer = new MutationObserver(function (records) {
      records.forEach(function (record) {
        var img = record.target;
        if (!img || img.tagName !== 'IMG') return;
        if (applied && applied.get(img) === img.getAttribute('src')) return;
        clearFallback(img);
      });
    });
    observer.observe(document.documentElement, {
      subtree: true, attributes: true, attributeFilter: ['src'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { scan(); });
  } else {
    scan();
  }

  var api = {
    handle: handle, scan: scan, modeFor: modeFor,
    placeholderSrc: placeholderSrc, initialFor: initialFor,
  };
  if (typeof window !== 'undefined') window.KoraImageFallback = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
