// Item 10 (17/12/2026): imagem quebrada some ou vira placeholder
// elegante, sem icone quebrado nem alt sobreposto, em cliente,
// admin, master, vendas e index. Sem rede: DOM falso minimo e o
// script classico rodando em vm, como o navegador rodaria no head.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let n = 0;
const ok = () => { n++; };

class FakeClassList {
  constructor(owner) { this.owner = owner; }
  add(...names) { names.forEach(name => this.owner.classes.add(name)); }
  remove(...names) { names.forEach(name => this.owner.classes.delete(name)); }
  contains(name) { return this.owner.classes.has(name); }
}

class FakeEl {
  constructor(tagName, classes = []) {
    this.tagName = tagName;
    this.classes = new Set(classes);
    this.classList = new FakeClassList(this);
    this.dataset = {};
    this.attrs = new Map();
    this.styleProps = new Map();
    this.style = {
      setProperty: (k, v, p) => this.styleProps.set(k, p ? `${v} !${p}` : v),
      removeProperty: k => this.styleProps.delete(k),
    };
    this.parentNode = null;
    this.nextSibling = null;
    this.nextElementSibling = null;
    this.clientWidth = 0;
    this.clientHeight = 0;
    this.complete = true;
    this.naturalWidth = 0;
    this.textContent = '';
    this.className = '';
  }
  get src() { return this.attrs.get('src') || ''; }
  set src(value) { this.attrs.set('src', String(value)); }
  getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.attrs.delete(name); }
  hasAttribute(name) { return this.attrs.has(name); }
  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
    }
  }
}

function fakeImg({ classes = [], alt = '', src = 'https://exemplo.test/foto.jpg', attrs = {} } = {}) {
  const img = new FakeEl('IMG', classes);
  img.setAttribute('alt', alt);
  if (src !== null) img.setAttribute('src', src);
  for (const [k, v] of Object.entries(attrs)) img.setAttribute(k, v);
  return img;
}

function loadFallback({ brand = '#6d28d9' } = {}) {
  const listeners = {};
  let observerCallback = null;
  const document = {
    documentElement: { dataset: {} },
    readyState: 'complete',
    addEventListener: (type, fn, capture) => { listeners[type] = { fn, capture }; },
    querySelectorAll: () => [],
    createElement: tag => new FakeEl(tag.toUpperCase()),
  };
  const sandbox = {
    document,
    window: {},
    console,
    getComputedStyle: () => ({ getPropertyValue: () => brand }),
    MutationObserver: class {
      constructor(cb) { observerCallback = cb; }
      observe() {}
    },
  };
  const code = readFileSync(new URL('../js/image-fallback.js', import.meta.url), 'utf8');
  vm.runInNewContext(code, sandbox);
  return {
    api: sandbox.window.KoraImageFallback,
    document, listeners,
    mutateSrc: img => observerCallback([{ target: img }]),
  };
}

const decodeSvg = src => {
  assert.ok(src.startsWith('data:image/svg+xml;charset=utf-8,'), src.slice(0, 60));
  return decodeURIComponent(src.slice('data:image/svg+xml;charset=utf-8,'.length));
};

// Foto de conteudo: placeholder na mesma caixa, inicial do alt,
// srcset quebrado removido, alt preservado para leitor de tela.
{
  const { api } = loadFallback();
  const img = fakeImg({ alt: 'Blusa Vic Tule', attrs: { srcset: 'x.jpg 2x', sizes: '100vw' } });
  img.clientWidth = 300; img.clientHeight = 375;
  assert.equal(api.handle(img), true); ok();
  assert.equal(img.dataset.koraImgFallback, 'placeholder'); ok();
  assert.ok(img.classList.contains('img-fallback-placeholder')); ok();
  assert.equal(img.getAttribute('srcset'), null); ok();
  assert.equal(img.getAttribute('sizes'), null); ok();
  assert.equal(img.getAttribute('alt'), 'Blusa Vic Tule'); ok();
  const svg = decodeSvg(img.src);
  assert.ok(svg.includes('>B</text>'), svg); ok();
  assert.ok(svg.includes('viewBox="0 0 480 600"'), svg); ok(); // 4:5 da caixa
  // Placeholder tambem falhando: some, sem loop.
  assert.equal(api.handle(img), true); ok();
  assert.equal(img.dataset.koraImgFallback, 'hide'); ok();
  assert.equal(img.styleProps.get('display'), 'none !important'); ok();
}

// Logo da empresa e logo Kora: inicial certa, proporcao dos atributos.
{
  const { api } = loadFallback();
  assert.equal(api.initialFor(fakeImg({ alt: 'Logo de BHRISA' })), 'B'); ok();
  assert.equal(api.initialFor(fakeImg({ alt: 'Foto 1 do produto' })), ''); ok();
  assert.equal(api.initialFor(fakeImg({ alt: 'Prévia da foto de capa' })), ''); ok();
  const logo = fakeImg({ classes: ['kora-logo'], alt: 'Kora Agenda', attrs: { width: '708', height: '264' } });
  api.handle(logo);
  const svg = decodeSvg(logo.src);
  assert.ok(svg.includes('>K</text>')); ok();
  assert.ok(svg.includes('viewBox="0 0 480 179"'), svg); ok();
}

// Decorativa e capa somem (fundo/gradiente de tras aparece).
{
  const { api } = loadFallback();
  for (const img of [
    fakeImg({ classes: ['hero-cover'], alt: 'Foto de capa da loja' }),
    fakeImg({ classes: ['kora-mascot'], alt: '', attrs: { 'data-kora-mascot': '' } }),
    fakeImg({ alt: 'Produto', attrs: { 'data-img-fallback': 'hide' } }),
  ]) {
    img.dataset.imgFallback = img.getAttribute('data-img-fallback') || undefined;
    assert.equal(api.modeFor(img), 'hide'); ok();
    api.handle(img);
    assert.ok(img.classList.contains('img-fallback-hidden')); ok();
    assert.equal(img.styleProps.get('display'), 'none !important'); ok();
    assert.equal(img.getAttribute('aria-hidden'), 'true'); ok();
  }
  // Override explicito vence a classe.
  const hero = fakeImg({ classes: ['hero-cover'] });
  hero.dataset.imgFallback = 'placeholder';
  assert.equal(api.modeFor(hero), 'placeholder'); ok();
}

// QR nunca vira placeholder: some e avisa para usar o codigo.
{
  const { api } = loadFallback();
  for (const [classes, trecho] of [
    [['payment-qr'], 'copia e cola'],
    [['mfa-qr'], 'chave manual'],
  ]) {
    const img = fakeImg({ classes, alt: 'QR Code', src: 'data:image/png;base64,quebrado' });
    const parent = { children: [img], insertBefore(node, ref) {
      this.children.splice(this.children.indexOf(ref), 0, node);
      node.parentNode = this;
    } };
    img.parentNode = parent;
    img.nextSibling = null;
    api.handle(img);
    assert.equal(img.dataset.koraImgFallback, 'note'); ok();
    assert.equal(img.styleProps.get('display'), 'none !important'); ok();
    const note = parent.children.find(c => c !== img);
    assert.ok(note, 'aviso inserido'); ok();
    assert.equal(note.className, 'img-fallback-note'); ok();
    assert.equal(note.getAttribute('role'), 'status'); ok();
    assert.ok(note.textContent.includes(trecho), note.textContent); ok();
    assert.ok(!img.src.startsWith('data:image/svg'), 'sem QR de mentira'); ok();
  }
}

// Nada do alt nem da cor da empresa entra cru no SVG (XSS via alt).
{
  const { api } = loadFallback({ brand: 'red;}</style><script>alert(1)</script>' });
  const img = fakeImg({ alt: '"><script>alert(1)</script>' });
  api.handle(img);
  const svg = decodeSvg(img.src);
  assert.ok(!svg.includes('<script'), svg); ok();
  assert.ok(!svg.includes('alert'), svg); ok();
  assert.ok(svg.includes('#6d28d9'), 'cor invalida cai no roxo Kora'); ok();
}

// Handler global em captura pega imagem dinamica; nao-img e ignorado.
{
  const { listeners } = loadFallback();
  assert.equal(listeners.error.capture, true); ok();
  const img = fakeImg({ alt: 'Servico' });
  listeners.error.fn({ target: img });
  assert.equal(img.dataset.koraImgFallback, 'placeholder'); ok();
  const div = new FakeEl('DIV');
  listeners.error.fn({ target: div });
  assert.equal(div.dataset.koraImgFallback, undefined); ok();
}

// Varredura: ja quebrada entra; valida, lazy e sem src ficam quietas.
{
  const { api } = loadFallback();
  const broken = fakeImg({ alt: 'Produto' });
  const valid = fakeImg({ alt: 'Produto' }); valid.naturalWidth = 800;
  const lazy = fakeImg({ alt: 'Produto' }); lazy.complete = false;
  const noSrc = fakeImg({ alt: 'Produto', src: null });
  const root = { querySelectorAll: () => [broken, valid, lazy, noSrc] };
  assert.equal(api.scan(root), 1); ok();
  assert.equal(broken.dataset.koraImgFallback, 'placeholder'); ok();
  assert.equal(valid.dataset.koraImgFallback, undefined); ok();
  assert.equal(lazy.dataset.koraImgFallback, undefined); ok();
  assert.equal(noSrc.dataset.koraImgFallback, undefined); ok();
}

// App troca o src depois: estado limpa; a nossa troca nao limpa.
{
  const { api, mutateSrc } = loadFallback();
  const img = fakeImg({ alt: 'Produto' });
  api.handle(img);
  mutateSrc(img); // mutacao do proprio placeholder
  assert.equal(img.dataset.koraImgFallback, 'placeholder'); ok();
  img.src = 'https://exemplo.test/nova.jpg';
  mutateSrc(img);
  assert.equal(img.dataset.koraImgFallback, undefined); ok();
  assert.ok(!img.classList.contains('img-fallback-placeholder')); ok();
}

// Tema claro da vitrine: placeholder claro, nao um bloco escuro.
{
  const { api, document } = loadFallback();
  document.documentElement.dataset.theme = 'light';
  const img = fakeImg({ alt: 'Produto' });
  api.handle(img);
  assert.ok(decodeSvg(img.src).includes('#f3f0fa')); ok();
}

// Fiacao nas paginas: uma tag minima no head de cada tela, sem
// handler inline, e CSP compativel (script self + img data:).
{
  const tag = '<script src="js/image-fallback.js?v=20261220f"></script>';
  for (const page of ['cliente.html', 'admin.html', 'master.html', 'index.html']) {
    const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    assert.equal(html.split(tag).length - 1, 1, page); ok();
    assert.ok(html.indexOf(tag) < html.indexOf('</head>'), `${page}: no head`); ok();
    assert.ok(!/onerror\s*=\s*[\"']/.test(html), `${page}: sem onerror inline`); ok();
  }
  const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
  for (const trecho of ['.img-fallback-hidden', '.img-fallback-placeholder',
    '.img-fallback-note', 'img { color: transparent; }']) {
    assert.ok(css.includes(trecho), trecho); ok();
  }
  for (const fonte of ['../_headers', '../functions/_middleware.js']) {
    const texto = readFileSync(new URL(fonte, import.meta.url), 'utf8');
    assert.ok(texto.includes("script-src 'self'"), fonte); ok();
    assert.ok(texto.includes('img-src \'self\' data:'), fonte); ok();
  }
  const mascot = readFileSync(new URL('../js/mascot.js', import.meta.url), 'utf8');
  assert.ok(mascot.includes('data-img-fallback="hide"')); ok();
  const payment = readFileSync(new URL('../js/payment.js', import.meta.url), 'utf8');
  assert.ok(payment.includes('class="payment-qr" data-img-fallback="note"')); ok();
  const fallback = readFileSync(new URL('../js/image-fallback.js', import.meta.url), 'utf8');
  assert.ok(!/onerror\s*=\s*[\"']/.test(fallback)); ok();
  assert.ok(!fallback.includes('eval(')); ok();
}

console.log(`image-fallback: ${n} ok`);
