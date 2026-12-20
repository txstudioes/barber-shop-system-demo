// Kora v1 - nucleo de regras
// Regras de seguranca embutidas aqui:
// - O painel nunca aceita barbearia_id vindo da tela: ele vem da sessao.
// - Toda leitura/escrita do dono e filtrada pela barbearia da sessao.
// - A parte publica nunca recebe dado de cliente (nome/telefone de quem agendou).
// - Senha nunca e guardada em texto: so hash com sal (SHA-256 via WebCrypto).
// Em producao, estas mesmas regras sao reforcadas no banco (RLS, ver sql/schema.sql).

export const DEMO_LABEL = 'DEMONSTRACAO';

// ---------- Freios anti-abuso (auditoria 15/12/2026) ----------
// Tetos altos de proposito: so barram spam/duplicidade, nunca o uso
// normal de cliente de verdade. Valem para qualquer empresa e modo.
// - Horizonte de agendamento: 92 dias, mesmo limite do banco real
//   (book_appointment em sql/schema.sql).
// - Agendamentos futuros ativos por conta de cliente por empresa: 10.
//   Quem agenda para a familia inteira cabe; travar a agenda, nao.
// - Finalizacao de pedido identica repetida em ate 5 minutos e a mesma
//   tentativa (toque duplo, voltar e tocar de novo): retorna o pedido
//   ja criado, sem registrar outro nem consumir o codigo de novo.
//   Depois da janela, compra legitima igual entra normalmente.
export const BOOKING_HORIZON_DAYS = 92;
export const MAX_FUTURE_ACTIVE_APPOINTMENTS = 10;
export const ORDER_IDEMPOTENCY_WINDOW_MS = 5 * 60 * 1000;

// Links que nunca podem ser de uma empresa: colidem com rotas da
// propria Kora quando o dominio proprio entrar (koraagenda.com.br/<slug>).
export const RESERVED_SLUGS = ['master', 'admin', 'cliente', 'index', 'api', 'kora', 'painel', 'empresa', 'entrar', 'loja', 'vitrine', 'vendas', 'profissional', 'privacidade', 'modelos'];

// Horario HH:MM de verdade (00:00 a 23:59). '25:99' e '9h' nao passam.
const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
function isValidHHMM(value) {
  return typeof value === 'string' && HHMM_RE.test(value);
}

// Data YYYY-MM-DD de verdade (2026-02-30 nao existe). Retorna os
// componentes ou null.
function parseISODate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return { y, mo, d, utc: dt.getTime() };
}

// Texto de uma linha so para mensagem de WhatsApp: quebra de linha em
// nome de empresa/produto/cliente vira espaco, nunca linha falsa
// injetada no resumo que a loja recebe.
function oneLine(value) {
  return String(value ?? '').replace(/[\r\n\t\f\v\u2028\u2029]+/g, ' ')
    .replace(/ {2,}/g, ' ').trim();
}

function uid(prefix) {
  const r = (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '');
  return `${prefix}_${r.slice(0, 16)}`;
}

export async function hashPassword(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await globalThis.crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// Beneficios de exemplo da demonstracao: so fatos do proprio sistema
// (agendamento pelo link), editaveis/removiveis pelo dono na aba Vitrine.
// Nenhuma promessa comercial inventada.
export const DEMO_BENEFITS = [
  { title: 'Agendamento online', text: 'Escolha serviço, profissional, dia e horário pelo link da empresa.' },
  { title: 'Horário garantido na agenda', text: 'O horário escolhido fica reservado para você na agenda do profissional.' },
  { title: 'Sem precisar ligar', text: 'Agende a qualquer hora, direto do celular.' },
];

// ---------- Cor da vitrine da empresa (14/12/2026) ----------
// A dona/dono escolhe a cor da vitrine dela na aba Vitrine e ela muda
// automaticamente na pagina do cliente: botoes principais, destaques,
// precos, selecionados, hero e detalhes. Padrao: roxo Kora. A BHRISA
// nasce com o vermelho dela (#9B0C0C, cor que a Layla gostou). Painel do
// dono e login continuam grafite/roxo Kora: a cor e da vitrine.
export const DEFAULT_BRAND_COLOR = '#6D28D9';
export const BHRISA_BRAND_COLOR = '#9B0C0C';
export const BRAND_COLOR_PRESETS = [
  { name: 'Roxo Kora', value: '#6D28D9' },
  { name: 'Vermelho BHRISA', value: '#9B0C0C' },
  { name: 'Azul', value: '#1D4ED8' },
  { name: 'Verde', value: '#15803D' },
  { name: 'Rosa', value: '#DB2777' },
  { name: 'Dourado', value: '#B45309' },
  { name: 'Preto grafite', value: '#26262F' },
  { name: 'Turquesa', value: '#0F766E' },
  { name: 'Laranja', value: '#C2410C' },
  { name: 'Vinho', value: '#881337' },
];

// So hex de verdade (#RGB ou #RRGGBB), normalizado para #RRGGBB maiusculo.
// Qualquer outra coisa (nome de cor, url, script, vazio) retorna null:
// a escrita do dono recusa e a leitura publica cai no padrao, sem quebrar
// a pagina nem injetar CSS.
export function normalizeBrandColor(value) {
  const v = String(value ?? '').trim();
  const short = /^#([0-9a-fA-F]{3})$/.exec(v);
  if (short) return `#${[...short[1]].map(c => c + c).join('').toUpperCase()}`;
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
}

export function brandColorOf(shop) {
  return normalizeBrandColor(shop?.brandColor) || DEFAULT_BRAND_COLOR;
}

// ---------- Imagem de fundo da vitrine (15/12/2026) ----------
// Opcao universal de TODAS as empresas, alem do tema claro branco /
// escuro preto escolhido pelo visitante. Desligada por padrao: empresa
// antiga continua exatamente como estava. Ligada, a imagem fica atras
// da pagina inteira e uma camada branca (tema claro) ou preta (tema
// escuro) entra por cima dela para o texto continuar legivel. A
// intensidade escolhida pelo dono controla quanto da imagem aparece,
// mas a camada nunca some de vez (minimo de 55%), para foto clara ou
// muito detalhada nao quebrar a leitura em nenhum dos temas.
export const DEFAULT_BACKGROUND_INTENSITY = 35;
export function normalizeBackgroundIntensity(value, fallback = DEFAULT_BACKGROUND_INTENSITY) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
}
export function backgroundOverlayOpacity(intensity) {
  const n = normalizeBackgroundIntensity(intensity);
  return Number((0.92 - 0.37 * (n / 100)).toFixed(3));
}
export function backgroundOf(shop) {
  const rawImage = typeof shop?.backgroundImage === 'string'
    ? shop.backgroundImage.trim() : '';
  // isSafeImage e declarada abaixo neste modulo (function hoisting).
  const backgroundImage = rawImage && isSafeImage(rawImage) ? rawImage : '';
  return {
    backgroundImage,
    backgroundEnabled: shop?.backgroundEnabled === true && Boolean(backgroundImage),
    backgroundIntensity: normalizeBackgroundIntensity(shop?.backgroundIntensity),
  };
}

// ---------- Fontes da vitrine da empresa (14/12/2026) ----------
// A dona/dono escolhe separadamente a fonte dos TITULOS e a dos TEXTOS
// na aba Vitrine, ou marca "usar a mesma fonte em tudo" e as duas andam
// juntas. Catalogo fechado de fontes bonitas e legiveis do Google Fonts
// (mais a atual da Kora, do aparelho, como padrao): fonte fora do
// catalogo e recusada na escrita e cai no padrao na leitura, sem CSS
// livre nem injecao. A pagina do cliente carrega SO as fontes escolhidas
// por aquela empresa (googleFontsUrl), nunca o catalogo inteiro.
// Painel do dono e login continuam na fonte da Kora.
export const DEFAULT_FONT_ID = 'kora';
export const FONT_CATALOG = [
  { id: 'kora', name: 'Kora (atual)', style: 'Moderna do aparelho', family: null,
    stack: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  { id: 'playfair-display', name: 'Playfair Display', style: 'Clássica elegante',
    family: 'Playfair Display', stack: '"Playfair Display", Georgia, serif' },
  { id: 'cormorant-garamond', name: 'Cormorant Garamond', style: 'Delicada e elegante',
    family: 'Cormorant Garamond', stack: '"Cormorant Garamond", Georgia, serif' },
  { id: 'lora', name: 'Lora', style: 'Editorial clássica',
    family: 'Lora', stack: '"Lora", Georgia, serif' },
  { id: 'fraunces', name: 'Fraunces', style: 'Editorial moderna',
    family: 'Fraunces', stack: '"Fraunces", Georgia, serif' },
  { id: 'montserrat', name: 'Montserrat', style: 'Moderna limpa',
    family: 'Montserrat', stack: '"Montserrat", system-ui, sans-serif' },
  { id: 'poppins', name: 'Poppins', style: 'Moderna geométrica',
    family: 'Poppins', stack: '"Poppins", system-ui, sans-serif' },
  { id: 'inter', name: 'Inter', style: 'Moderna e muito legível',
    family: 'Inter', stack: '"Inter", system-ui, sans-serif' },
  { id: 'dm-sans', name: 'DM Sans', style: 'Limpa e amigável',
    family: 'DM Sans', stack: '"DM Sans", system-ui, sans-serif' },
  { id: 'oswald', name: 'Oswald', style: 'Forte esportiva',
    family: 'Oswald', stack: '"Oswald", "Arial Narrow", sans-serif' },
  { id: 'barlow', name: 'Barlow', style: 'Forte e legível',
    family: 'Barlow', stack: '"Barlow", system-ui, sans-serif' },
  { id: 'quicksand', name: 'Quicksand', style: 'Delicada arredondada',
    family: 'Quicksand', stack: '"Quicksand", system-ui, sans-serif' },
  { id: 'nunito', name: 'Nunito', style: 'Arredondada amigável',
    family: 'Nunito', stack: '"Nunito", system-ui, sans-serif' },
];

export function normalizeFontId(value) {
  const id = String(value ?? '').trim().toLowerCase();
  return FONT_CATALOG.some(f => f.id === id) ? id : null;
}

export function fontById(id) {
  return FONT_CATALOG.find(f => f.id === normalizeFontId(id))
    || FONT_CATALOG.find(f => f.id === DEFAULT_FONT_ID);
}

// Fontes efetivas da empresa: invalida/ausente cai na Kora; com
// "mesma fonte em tudo" ligado, texto acompanha o titulo sempre.
export function fontsOf(shop) {
  const headingFont = normalizeFontId(shop?.headingFont) || DEFAULT_FONT_ID;
  const sameFont = shop?.sameFont === true;
  const bodyFont = sameFont
    ? headingFont
    : (normalizeFontId(shop?.bodyFont) || DEFAULT_FONT_ID);
  return { headingFont, bodyFont, sameFont };
}

// URL do Google Fonts so com as fontes pedidas (sem repetir, sem a Kora
// do aparelho). Nada para carregar = null, pagina nao pede fonte nenhuma.
export function googleFontsUrl(fontIds) {
  const families = [...new Set((Array.isArray(fontIds) ? fontIds : [])
    .map(id => fontById(id).family).filter(Boolean))];
  if (!families.length) return null;
  const query = families
    .map(name => `family=${name.replace(/ /g, '+')}:wght@400;600;700;800`)
    .join('&');
  return `https://fonts.googleapis.com/css2?${query}&display=swap`;
}

// ---------- Assinatura da empresa na Kora ----------
// Empresa NAO se cadastra sozinha: a conta nasce so pelo Kora Master, ao
// fechar a assinatura. Status possiveis: ativa, teste (com fim), atrasada
// (entra com aviso), bloqueada e cancelada (nao entra, vitrine fora do ar).
export const SUBSCRIPTION_STATUSES = ['ativa', 'teste', 'atrasada', 'bloqueada', 'cancelada', 'permanente'];

// Mensalidade da assinatura da empresa na Kora, em centavos, editavel
// SO pelo Kora Master (painel de CEO). Preco final decidido pelo
// Lucas em 17/12/2026: R$ 124,90/mes ou R$ 1.124,90/ano
// (12 meses no mensal somam R$ 1.498,80; economia de R$ 373,90,
// cerca de 3 meses de desconto). Editavel pelo
// master quando houver condicao especial. Permanente e sempre R$ 0.
export const DEFAULT_MONTHLY_CENTS = 12490;
export const DEFAULT_YEARLY_CENTS = 112490;

export function normalizeMonthlyCents(value, fallback = DEFAULT_MONTHLY_CENTS) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.round(n), 10000000);
}

export function demoSubscription() {
  return {
    status: 'ativa', plan: 'Demonstração', trialEndsAt: null, dueAt: null,
    monthlyCents: DEFAULT_MONTHLY_CENTS,
  };
}

// Assinatura permanente (presente do Lucas, 14/12/2026, ex.: BHRISA):
// nunca vence e nunca bloqueia por vencimento. Sem data de fim nem de
// vencimento; so o master muda esse status, de proposito.
export function permanentSubscription(plan = 'Presente (permanente)') {
  return { status: 'permanente', plan, trialEndsAt: null, dueAt: null, monthlyCents: 0 };
}

export function subscriptionOf(shop) {
  const sub = shop?.subscription || {};
  const status = SUBSCRIPTION_STATUSES.includes(sub.status)
    ? sub.status : (shop?.active === false ? 'bloqueada' : 'ativa');
  return {
    status,
    plan: String(sub.plan || '').trim(),
    trialEndsAt: sub.trialEndsAt || null,
    dueAt: sub.dueAt || null,
    // Permanente nunca fatura; mensalidade ausente/invalida cai no valor
    // sugerido de demonstracao (editavel pelo master).
    monthlyCents: status === 'permanente' ? 0
      : normalizeMonthlyCents(sub.monthlyCents),
  };
}

// Estado efetivo hoje: teste vencido vira 'teste_vencido' e barra igual a
// bloqueada. Atrasada entra (com aviso) e a vitrine continua no ar.
export function subscriptionState(shop, now = new Date()) {
  const sub = subscriptionOf(shop);
  const today = now.toISOString().slice(0, 10);
  const trialExpired = sub.status === 'teste' && sub.trialEndsAt && sub.trialEndsAt < today;
  const effective = trialExpired ? 'teste_vencido' : sub.status;
  const permanent = effective === 'permanente';
  const blocked = !permanent && (shop?.active === false
    || ['bloqueada', 'cancelada', 'teste_vencido'].includes(effective));
  let warning = '';
  if (effective === 'atrasada') {
    warning = 'Sua assinatura da Kora está atrasada. Regularize com a Kora para não perder o acesso.';
  } else if (effective === 'teste' && sub.trialEndsAt) {
    warning = `Você está no período de teste da Kora até ${sub.trialEndsAt.split('-').reverse().join('/')}.`;
  }
  return { ...sub, effective, permanent, canLogin: !blocked, canPublic: !blocked, warning };
}

function validateSubscriptionFields({ status, plan, trialEndsAt, dueAt, monthlyCents } = {}, current = {}) {
  const next = { ...subscriptionOf({ subscription: current }) };
  if (status !== undefined) {
    if (!SUBSCRIPTION_STATUSES.includes(status)) throw new Error('STATUS_ASSINATURA_INVALIDO');
    next.status = status;
  }
  if (plan !== undefined) next.plan = String(plan).trim().slice(0, 60);
  for (const [field, value] of [['trialEndsAt', trialEndsAt], ['dueAt', dueAt]]) {
    if (value !== undefined) {
      const v = value ? String(value).trim() : null;
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('DATA_INVALIDA');
      next[field] = v;
    }
  }
  if (monthlyCents !== undefined) {
    const n = Number(monthlyCents);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) throw new Error('MENSALIDADE_INVALIDA');
    next.monthlyCents = Math.round(n);
  }
  if (next.status === 'teste' && !next.trialEndsAt) throw new Error('FIM_TESTE_OBRIGATORIO');
  if (next.status === 'permanente') {
    next.trialEndsAt = null; next.dueAt = null; next.monthlyCents = 0;
  }
  return next;
}

// ---------- Visibilidade da vitrine (pedido do Lucas, 15/12/2026) ----------
// Igual ao carrossel, que liga/desliga: TUDO na vitrine tem interruptor,
// para a empresa mostrar so o que quiser e adicionar o que quiser (campo
// de texto livre, banner, logo, promocao, servico, agendamento,
// profissional etc.). Desligado some de verdade: a leitura publica
// (publicShop) nem expoe o bloco, nao e so esconder no CSS, e o conteudo
// cadastrado fica guardado para quando religar. Padrao: tudo ligado como
// sempre foi, menos o carrossel, que continua opcao desligada por padrao
// (carouselEnabled e a fonte dele; o interruptor aqui anda junto).
// Interacoes: agendamento desligado barra agendamento novo no nucleo e a
// vitrine vira apresentacao; catalogo desligado some com produtos e
// carrinho (pedido barrado); profissionais/servicos desligados nao
// aparecem nem dentro do agendamento (sem eles, nao agenda); contato
// desligado nao expoe WhatsApp/Instagram nem monta link de WhatsApp.
export const VISIBILITY_KEYS = [
  'cover', 'logo', 'identity', 'promo', 'benefits', 'carousel',
  'catalog', 'services', 'booking', 'professionals', 'club',
  'units', 'contact', 'customText', 'unavailable', 'mascot',
];
export function defaultVisibility(carouselEnabled = false) {
  const vis = {};
  for (const key of VISIBILITY_KEYS) vis[key] = key === 'carousel'
    ? carouselEnabled === true : true;
  return vis;
}
// Leitura tolerante: so false de verdade desliga; campo ausente, parcial
// ou estranho (empresa antiga/corrompida) volta ao padrao ligado, para
// nada sumir sozinho na migracao. Carrossel segue carouselEnabled.
export const AGENDA_ONLY_VISIBILITY_KEYS = [
  'booking', 'services', 'professionals', 'club',
];
export function visibilityOf(shop) {
  const raw = shop?.visibility && typeof shop.visibility === 'object'
    && !Array.isArray(shop.visibility) ? shop.visibility : {};
  const vis = defaultVisibility(shop?.carouselEnabled === true);
  for (const key of VISIBILITY_KEYS) {
    if (key !== 'carousel' && raw[key] === false) vis[key] = false;
  }
  // Catalogo nao liga bloco de agenda, mesmo se um dado antigo/manual
  // disser true: a leitura publica e o painel enxergam desligado.
  if (shop?.mode === 'catalogo') {
    for (const key of AGENDA_ONLY_VISIBILITY_KEYS) vis[key] = false;
  }
  return vis;
}
// Escrita do dono: objeto com chaves conhecidas e booleanos, mesclado
// sobre o estado atual (interruptor nao enviado fica como estava).
// Chave desconhecida ou valor nao booleano recusa a escrita inteira.
export function sanitizeVisibility(value, { current = null, carouselEnabled = false, mode = 'agenda' } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('VISIBILIDADE_INVALIDA');
  }
  const vis = current ? { ...current } : defaultVisibility(carouselEnabled);
  for (const [key, v] of Object.entries(value)) {
    if (!VISIBILITY_KEYS.includes(key) || typeof v !== 'boolean') {
      throw new Error('VISIBILIDADE_INVALIDA');
    }
    vis[key] = v;
  }
  // A preferencia guardada nao e apagada pelo modo: visibilityOf e quem
  // entrega desligado o bloco fora do modo na leitura.
  void mode;
  return vis;
}

// ---------- BHRISA (presente permanente do Lucas, 14/12/2026) ----------
// Loja de moda feminina da Layla, Natal/RN. A vitrine atual dela
// (bhrisa.github.io/BHRISA-VITRINE-ONLINE) continua intacta e no ar; a
// Kora entra em paralelo, sem tocar nela. Produtos, precos, fotos e
// esgotados importados do catalogo da Nuvemshop dela (31 produtos,
// conferido em 15/12/2026: bhrisa-catalogo-nuvemshop-15-12-2026.json),
// sem inventar nada
// (Camisa Summer Rosa segue R$ 109,90 como esta no site dela).
// Login abaixo e FICTICIO de demonstracao para o Lucas testar; na versao
// com banco, a conta real sera no e-mail real da Layla, com senha
// definida por ela, nunca a senha do painel atual.
export const BHRISA_SHOP_ID = 'shop_bhrisa';
export const BHRISA_DEMO_EMAIL = 'layla@bhrisa.demo';
export const BHRISA_DEMO_PASSWORD = 'bhrisa-presente-742';
export const BHRISA_PRODUCTS = [
  { id: "prod_bhrisa_camisa-summer-rosa", shopId: 'shop_bhrisa', name: "Camisa Summer Rosa", category: "Camisas", priceCents: 10990, colors: ["Rosa"], sizes: ["Único (36 ao 40)"], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/camisa-summer-rosa-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/camisa-summer-rosa-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/camisa-summer-rosa-2.webp"], description: "A camisa que traduz leveza e estilo em um só look. A Camisa Summer Rosa traz o clássico das listras em um tecido de tricoline 100% algodão, leve, respirável e com toque macio. Ideal para os dias de calor, combina conforto e sofisticação com um visual descomplicado e moderno. Use aberta com top e shortinho pra um mood mais despojado, ou fechada e com calça para um toque mais elegante. Modelagem soltinha e confortável, listras finas que alongam a silhueta e alta durabilidade. Composição: 100% algodão (tricoline). Tamanho único: veste do 36 ao 40." },
  { id: "prod_bhrisa_short-summer-rosa", shopId: 'shop_bhrisa', name: "Short Summer Rosa", category: "Shorts", priceCents: 7990, colors: ["Rosa"], sizes: [], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/short-summer-rosa-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/short-summer-rosa-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/short-summer-rosa-2.webp"], description: "Short listrado em rosa, da linha Summer da BHRISA. Combina com a Camisa Summer Rosa para um conjunto leve e moderno, perfeito para os dias quentes." },
  { id: "prod_bhrisa_cropped-gabi-branco", shopId: 'shop_bhrisa', name: "Cropped Gabi Branco", category: "Croppeds", priceCents: 6990, colors: ["Branco"], sizes: [], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-gabi-branco-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-gabi-branco-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-gabi-branco-2.webp"], description: "Cropped Gabi na cor branca, peça curinga da BHRISA para montar looks do dia a dia à produção da noite." },
  { id: "prod_bhrisa_cropped-leo-branco", shopId: 'shop_bhrisa', name: "Cropped Leó Branco", category: "Croppeds", priceCents: 7990, colors: ["Branco"], sizes: [], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-leo-branco-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-leo-branco-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-leo-branco-2.webp"], description: "Cropped Leó na cor branca, básico e versátil para combinar com tudo." },
  { id: "prod_bhrisa_top-tube-azul-bebe", shopId: 'shop_bhrisa', name: "Top Tube Azul Bebê", category: "Croppeds", priceCents: 5990, colors: ["Azul bebê"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-azul-bebe-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-azul-bebe-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-azul-bebe-2.webp"], description: "Top tube (tomara que caia) em azul bebê, justo e moderno, para looks fresquinhos de verão." },
  { id: "prod_bhrisa_saia-longa-beatriz-preta", shopId: 'shop_bhrisa', name: "Saia Longa Beatriz Preta", category: "Saias", priceCents: 7990, colors: ["Preto"], sizes: [], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/saia-longa-beatriz-preta-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/saia-longa-beatriz-preta-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/saia-longa-beatriz-preta-2.webp"], description: "Saia longa Beatriz na cor preta, elegante e fluida para produções do dia à noite." },
  { id: "prod_bhrisa_vestido-bianca-vermelho", shopId: 'shop_bhrisa', name: "Vestido Bianca Vermelho", category: "Vestidos", priceCents: 11990, colors: ["Vermelho"], sizes: [], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-bianca-vermelho-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-bianca-vermelho-1.webp"], description: "Vestido Bianca em vermelho, a peça de impacto da coleção para ocasiões especiais." },
  { id: "prod_bhrisa_conjunto-duda-branco", shopId: 'shop_bhrisa', name: "Conjunto Duda Branco", category: "Conjuntos", priceCents: 14990, colors: ["Branco"], sizes: ["PP", "P"], available: true, featured: true, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-branco-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-branco-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-branco-2.webp"], description: "O Conjunto Duda é a escolha perfeita pra quem ama um visual moderno, ousado e cheio de atitude. Composto por cropped de modelagem justa e saia curta, ele valoriza a silhueta de forma marcante e atual. A sobreposição em tule leve cria um efeito de transparência sofisticado, trazendo informação de moda e elevando a produção. Por ter forma pequena e comprimento curto, é ideal pra quem busca um look fashionista, perfeito para ocasiões noturnas, festas ou produções mais ousadas. Tamanho: PP/P – veste 34 ao 36. Atenção: forma pequena." },
  { id: "prod_bhrisa_conjunto-duda-bordo", shopId: 'shop_bhrisa', name: "Conjunto Duda Bordô", category: "Conjuntos", priceCents: 14990, colors: ["Bordô"], sizes: ["PP", "P"], available: true, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-bordo-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-bordo-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-bordo-2.webp"], description: "O Conjunto Duda é a escolha perfeita pra quem ama um visual moderno, ousado e cheio de atitude. Composto por cropped de modelagem justa e saia curta, com sobreposição em tule leve que cria um efeito de transparência sofisticado. Forma pequena e comprimento curto: ideal para ocasiões noturnas, festas ou produções mais ousadas. Tamanho: PP/P – veste 34 ao 36. Atenção: forma pequena." },
  { id: "prod_bhrisa_conjunto-duda-preto", shopId: 'shop_bhrisa', name: "Conjunto Duda Preto", category: "Conjuntos", priceCents: 14990, colors: ["Preto"], sizes: ["PP", "P"], available: true, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-preto-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-preto-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-preto-2.webp"], description: "O Conjunto Duda é a escolha perfeita pra quem ama um visual moderno, ousado e cheio de atitude. Composto por cropped de modelagem justa e saia curta, com sobreposição em tule leve que cria um efeito de transparência sofisticado. Forma pequena e comprimento curto: ideal para ocasiões noturnas, festas ou produções mais ousadas. Tamanho: PP/P – veste 34 ao 36. Atenção: forma pequena." },
  { id: "prod_bhrisa_vestido-natalia-branco", shopId: 'shop_bhrisa', name: "Vestido Natália Branco", category: "Vestidos", priceCents: 14990, colors: ["Branco"], sizes: [], available: true, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-natalia-branco-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-natalia-branco-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-natalia-branco-2.webp"], description: "Vestido Natália na cor branca, leve e elegante para dias de sol e ocasiões especiais." },
  { id: "prod_bhrisa_vestido-natalia-preto", shopId: 'shop_bhrisa', name: "Vestido Natália Preto", category: "Vestidos", priceCents: 14990, colors: ["Preto"], sizes: [], available: true, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-natalia-preto-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-natalia-preto-1.webp"], description: "Vestido Natália na cor preta, clássico e sofisticado para qualquer ocasião." },
  { id: "prod_bhrisa_vestido-ludmila-off-white", shopId: 'shop_bhrisa', name: "Vestido Ludmila Off White", category: "Vestidos", priceCents: 11990, colors: ["Off white"], sizes: [], available: true, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-ludmila-off-white-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-ludmila-off-white-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-ludmila-off-white-2.webp"], description: "Vestido Ludmila em off white, delicado e versátil para montar produções leves." },
  { id: "prod_bhrisa_vestido-paete-branco", shopId: 'shop_bhrisa', name: "Vestido Paetê Branco", category: "Vestidos", priceCents: 19800, colors: ["Branco"], sizes: ["Único (36 ao 40)"], available: true, featured: true, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-c75a61a674985fdc5f17972113845554-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-c75a61a674985fdc5f17972113845554-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-2-0841d3023e7e7801c617972113845630-1024-1024.webp"], description: "Vestido Paetê é aquele tipo de peça que resolve sua vida. Composto por paetê escama, ele tem forro que traz um toque macio por dentro. O look perfeito para o seu fim de ano! Alça regulável e zíper na parte de trás. Estiloso e perfeito para ocasiões especiais. Tamanho único: veste 36 ao 40." },
  { id: "prod_bhrisa_blusa-vic-tule-preta", shopId: 'shop_bhrisa', name: "Blusa Vic Tule Preta", category: "Croppeds", priceCents: 7900, colors: ["Preto"], sizes: ["Único (36 ao 40)"], available: true, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-3-4d6824449fd130170417972131273451-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-3-4d6824449fd130170417972131273451-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-903a96872774244c0817972131272053-1024-1024.webp"], description: "Blusa Vic em tule e microfibra poliamida, com amarração. Modelo clássico e versátil, perfeito para looks casuais e diversas ocasiões. Fácil lavagem e secagem rápida. Tamanho único: veste 36 ao 40." },
  { id: "prod_bhrisa_saia-vic-tule-branca", shopId: 'shop_bhrisa', name: "Saia Vic Tule Branca", category: "Saias", priceCents: 8900, colors: ["Branco"], sizes: ["Único (36 ao 40)"], available: true, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-0a0693ab413609b4cc17972136547501-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-0a0693ab413609b4cc17972136547501-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-7-fba8d9f3cd01ca971717972136546410-1024-1024.webp"], description: "Saia Vic em tule e microfibra poliamida, com amarração. Modelo clássico e versátil, perfeito para looks casuais e diversas ocasiões. Fácil lavagem e secagem rápida. Tamanho único: veste 36 ao 40." },
  { id: "prod_bhrisa_vestido-carol-assimetrico-tule-vermelho", shopId: 'shop_bhrisa', name: "Vestido Carol Assimétrico Tule Vermelho", category: "Vestidos", priceCents: 10900, colors: ["Vermelho"], sizes: ["Único (36 ao 40)"], available: true, featured: true, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-8674af12f0f60bd4c817972139848196-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-8674af12f0f60bd4c817972139848196-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-3-da8c868a62e226d4c817972139848546-1024-1024.webp"], description: "Vestido Carol assimétrico em tule e microfibra poliamida, com amarração. Modelo clássico e versátil, perfeito para diversas ocasiões. Fácil lavagem e secagem rápida. Tamanho único: veste 36 ao 40." },
  { id: "prod_bhrisa_vestido-lavinia-tule-branco", shopId: 'shop_bhrisa', name: "Vestido Lavínia Tule Branco", category: "Vestidos", priceCents: 14900, colors: ["Branco"], sizes: ["Único (36 ao 40)"], available: true, featured: true, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-2-8c53df860aaf5ec1f317972143264478-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-2-8c53df860aaf5ec1f317972143264478-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-3-f20a02b79f1808aa9d17972143265080-1024-1024.webp"], description: "Vestido Lavínia em tule e microfibra poliamida, com amarração. Modelo clássico e versátil, perfeito para diversas ocasiões. Fácil lavagem e secagem rápida. Tamanho único: veste 36 ao 40." },
  { id: "prod_bhrisa_vestido-ayla-longo-vermelho", shopId: 'shop_bhrisa', name: "Vestido Ayla Longo Vermelho", category: "Vestidos", priceCents: 17900, colors: ["Vermelho"], sizes: ["Único (36 ao 42)"], available: true, featured: true, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-1-1532276adde7226c0817972148299146-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-1-1532276adde7226c0817972148299146-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-6-824ac2cbab5924f64617972148301166-1024-1024.webp"], description: "O Vestido Ayla é a definição de elegância atemporal com um toque de sensualidade na medida certa. Modelagem justa que acompanha o corpo e valoriza a silhueta, decote delicado e fenda frontal que alonga a silhueta e adiciona movimento ao look. Microfibra poliamida de alta qualidade, conforto e acabamento impecável, ideal para ocasiões especiais ou produções noturnas mais elegantes. Tamanho único: veste do 36 ao 42." },
  { id: "prod_bhrisa_cropped-moletom-sofia-preto", shopId: 'shop_bhrisa', name: "Cropped Moletom Sofia Preto", category: "Croppeds", priceCents: 14990, colors: ["Preto"], sizes: ["Único (36 ao 40)"], available: true, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-7-3e33dfb2f067fcf56317596705144651-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-7-3e33dfb2f067fcf56317596705144651-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-8-36675a9f487dbd7f0717596705293126-1024-1024.webp"], description: "Conforto, estilo e atitude em uma peça só. O Cropped Moletom Sofia traz modelagem curta e moderna, com touca e zíper frontal. Tecido macio e quentinho, ideal para dias mais frescos. Composição: 100% algodão (moletom leve). Tamanho único: veste do 36 ao 40." },
  { id: "prod_bhrisa_body-amanda-preto", shopId: 'shop_bhrisa', name: "Body Amanda Preto", category: "Bodys", priceCents: 8990, colors: ["Preto"], sizes: ["Único (36 ao 40)"], available: true, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-6-a0886dd1dabdbf2b2417595871276215-480-0.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-6-a0886dd1dabdbf2b2417595871276215-480-0.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/fotos-site-7-248653738a0722814917595871345734-1024-1024.webp"], description: "O Body Amanda une minimalismo e impacto em uma só peça. Recorte lateral e costas abertas que valorizam a silhueta de forma moderna e sofisticada. Poliamida com elastano de toque geladinho, que se ajusta ao corpo com conforto. Composição: 90% poliamida e 10% elastano. Tamanho único: veste do 36 ao 40." },
  { id: "prod_bhrisa_cropped-ludmila-azul-marinho", shopId: 'shop_bhrisa', name: "Cropped Ludmila Azul Marinho", category: "Croppeds", priceCents: 7990, colors: ["Azul marinho"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-ludmila-azul-marinho-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-ludmila-azul-marinho-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-ludmila-azul-marinho-2.webp"], description: "Cropped Ludmila de alcinha em azul marinho." },
  { id: "prod_bhrisa_cropped-ludmila-marrom", shopId: 'shop_bhrisa', name: "Cropped Ludmila Marrom", category: "Croppeds", priceCents: 7990, colors: ["Marrom"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-ludmila-marrom-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-ludmila-marrom-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-ludmila-marrom-2.webp"], description: "Cropped Ludmila de alcinha em marrom." },
  { id: "prod_bhrisa_cropped-gabi-preto", shopId: 'shop_bhrisa', name: "Cropped Gabi Preto", category: "Croppeds", priceCents: 6990, colors: ["Preto"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-gabi-preto-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-gabi-preto-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/cropped-gabi-preto-2.webp"], description: "Cropped Gabi na cor preta, peça curinga para montar looks do dia a dia à noite." },
  { id: "prod_bhrisa_top-tube-rosa-bebe", shopId: 'shop_bhrisa', name: "Top Tube Rosa Bebê", category: "Croppeds", priceCents: 5990, colors: ["Rosa bebê"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-rosa-bebe-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-rosa-bebe-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-rosa-bebe-2.webp"], description: "Top tube (tomara que caia) em rosa bebê, justo e moderno." },
  { id: "prod_bhrisa_top-tube-branco", shopId: 'shop_bhrisa', name: "Top Tube Branco", category: "Croppeds", priceCents: 5990, colors: ["Branco"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-branco-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-branco-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-branco-2.webp"], description: "Top tube (tomara que caia) em branco, básico que combina com tudo." },
  { id: "prod_bhrisa_top-tube-preto", shopId: 'shop_bhrisa', name: "Top Tube Preto", category: "Croppeds", priceCents: 5990, colors: ["Preto"], sizes: [], available: false, featured: false, photoUrl: "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-preto-1.webp", photos: ["https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-preto-1.webp", "https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/top-tube-preto-2.webp"], description: "Top tube (tomara que caia) em preto, justo e versátil." },
  { id: "prod_bhrisa_vestido-sara-longo-fenda-branco", shopId: 'shop_bhrisa', name: "Vestido Sara Longo com Fenda Branco", category: "Vestidos", priceCents: 17990, colors: ["Branco"], sizes: ["Único (36 ao 42)"], available: false, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-2-ebe0f7b64dd666551017668674236695-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-2-ebe0f7b64dd666551017668674236695-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-3-ff466f153305a3abdd17668674304430-1024-1024.webp"], description: "O Vestido Sara é a definição de elegância atemporal com um toque de sensualidade na medida certa. Modelagem justa que acompanha o corpo e valoriza a silhueta, decote delicado e fenda frontal que alonga a silhueta e adiciona movimento ao look. Poliamida de alta qualidade, conforto, ótimo ajuste ao corpo e acabamento impecável, ideal para ocasiões especiais ou produções noturnas mais elegantes. Tamanho único: veste do 36 ao 42." },
  { id: "prod_bhrisa_vestido-camila-longo-fenda-off-white", shopId: 'shop_bhrisa', name: "Vestido Camila Longo com Fenda Off White", category: "Vestidos", priceCents: 17990, colors: ["Off white"], sizes: ["Único (36 ao 42)"], available: false, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-9-8d448ac5cd6d88a33d17668685935550-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-9-8d448ac5cd6d88a33d17668685935550-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-10-acda3885edbb15518c17668686021660-1024-1024.webp"], description: "O Vestido Camila é a definição de elegância atemporal com um toque de sensualidade na medida certa. Modelagem justa que acompanha o corpo e valoriza a silhueta, decote delicado e fenda frontal que alonga a silhueta e adiciona movimento ao look. Poliamida de alta qualidade, conforto, ótimo ajuste ao corpo e acabamento impecável, ideal para ocasiões especiais ou produções noturnas mais elegantes. Tamanho único: veste do 36 ao 42." },
  { id: "prod_bhrisa_vestido-sara-longo-fenda-vermelho", shopId: 'shop_bhrisa', name: "Vestido Sara Longo com Fenda Vermelho", category: "Vestidos", priceCents: 17990, colors: ["Vermelho"], sizes: ["Único (36 ao 42)"], available: false, featured: false, photoUrl: "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-5-2bad808af56a2095d917668680609633-1024-1024.webp", photos: ["https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-5-2bad808af56a2095d917668680609633-1024-1024.webp", "https://dcdn-us.mitiendanube.com/stores/006/793/106/products/top-tube-clothing-6-992f4273079dab2ee617668680665233-1024-1024.webp"], description: "O Vestido Sara é a definição de elegância atemporal com um toque de sensualidade na medida certa. Modelagem justa que acompanha o corpo e valoriza a silhueta, decote delicado e fenda frontal que alonga a silhueta e adiciona movimento ao look. Poliamida de alta qualidade, conforto, ótimo ajuste ao corpo e acabamento impecável, ideal para ocasiões especiais ou produções noturnas mais elegantes. Tamanho único: veste do 36 ao 42." },
  { id: "prod_bhrisa_calca-alfaiataria-leandra-marrom", shopId: 'shop_bhrisa', name: "Calça Alfaiataria Leandra Marrom", category: "Calças", priceCents: 13990, colors: ["Marrom"], sizes: ["P", "M", "G"], available: false, featured: false, photoUrl: "", photos: [], description: "A calça que entrega elegância sem esforço. A Calça Alfaiataria Leandra tem modelagem reta, cintura alta e caimento impecável. Tecido de crepe de alfaiataria com conforto e estrutura, toque leve e acabamento sofisticado. Bolsos frontais funcionais. Composição: 96% poliéster e 4% elastano. Tamanhos P, M e G." },
];
// Banners sugeridos para o carrossel da BHRISA: fotos reais ja usadas na
// vitrine/catalogo dela, sem texto promocional inventado (so o nome da
// peca). O carrossel e OPCAO da empresa e nasce DESLIGADO tambem para
// ela: os banners ficam pre-carregados para ativar quando quiser.
export const BHRISA_BANNERS = [
  { image: 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/hero.webp', title: '' },
  { image: 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-bianca-vermelho-1.webp', title: 'Vestido Bianca Vermelho' },
  { image: 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/conjunto-duda-branco-1.webp', title: 'Conjunto Duda Branco' },
  { image: 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/camisa-summer-rosa-1.webp', title: 'Camisa Summer Rosa' },
  { image: 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/products/vestido-natalia-branco-1.webp', title: 'Vestido Natália Branco' },
];
export function bhrisaShop(ownerId) {
  return {
    id: BHRISA_SHOP_ID, name: 'BHRISA', slug: 'bhrisa', mode: 'catalogo',
    brandColor: BHRISA_BRAND_COLOR,
    headingFont: DEFAULT_FONT_ID, bodyFont: DEFAULT_FONT_ID, sameFont: true,
    whatsapp: '5584999792465', active: true, createdAt: new Date().toISOString(),
    subscription: permanentSubscription(),
    ownerId,
    segment: 'Moda feminina', city: 'Natal/RN', instagram: 'use.bhrisa',
    coverImage: 'https://bhrisa.github.io/BHRISA-VITRINE-ONLINE/assets/hero.webp',
    carouselEnabled: false, carouselPosition: 'topo', carouselMotion: 'automatico',
    banners: BHRISA_BANNERS.map(b => ({ ...b })),
    logoImage: '', backgroundImage: '', backgroundEnabled: false,
    backgroundIntensity: DEFAULT_BACKGROUND_INTENSITY,
    description: 'Peças escolhidas com carinho para você se sentir mais confiante, do look fresquinho de verão à produção da noite.',
    promoTitle: '', promoText: '', heroTitle: 'Bem-vinda à BHRISA',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: [
      { title: 'Envio para todo o Brasil', text: 'Frete confirmado no atendimento.' },
      { title: 'Pedido pelo WhatsApp', text: 'Atendimento direto com a loja.' },
    ],
    units: [{ name: 'BHRISA · Natal/RN', address: '' }],
  };
}

// ---------- TX Studio dentro da Kora (teste, 14/12/2026) ----------
// Decisao do Lucas: igual a BHRISA, a TX entra agora so como TESTE para
// ver o visual; o site oficial da TX Studio continua normal vendendo e
// a migracao completa fica para sexta 18/12/2026, com o servidor real.
// Empresa da casa: assinatura permanente R$ 0, modo agenda (reuniao de
// briefing), cor verde do site oficial e WhatsApp publico ja usado la.
// Login abaixo e FICTICIO de demonstracao; na versao com banco, conta
// real do Lucas com senha definida por ele.
export const TX_SHOP_ID = 'shop_tx_studio';
export const TX_DEMO_EMAIL = 'lucas@txstudio.demo';
export const TX_DEMO_PASSWORD = 'tx-kora-742';
export const TX_BRAND_COLOR = '#047857';
export const TX_SERVICES = [
  { id: 'serv_tx_site', shopId: TX_SHOP_ID, name: 'Reunião de briefing · Site Completo', durationMin: 30, priceCents: 34900, priceFrom: true, priceLabel: 'A partir de R$ 349,00', active: true, description: 'Reunião online para entender o seu negócio e montar o seu site completo: vitrine, agendamento ou pedido e painel do dono, com domínio próprio incluído.' },
  { id: 'serv_tx_kora', shopId: TX_SHOP_ID, name: 'Reunião de apresentação da Kora', durationMin: 30, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Reunião online para conhecer a Kora, o sistema de agenda e catálogo afiliado à TX Studio: vitrine própria, agendamento e pedido online e painel do dono.' },
];
// Horarios de demonstracao fora do trabalho do Lucas na Pif Paf
// (seg-sex 8h-17h45 indisponivel): noites de semana e sabado.
export const TX_HOURS = [0, 1, 2, 3, 4, 5, 6].map(d => ({
  shopId: TX_SHOP_ID, weekday: d,
  open: d === 0 ? null : (d === 6 ? '09:00' : '19:00'),
  close: d === 0 ? null : (d === 6 ? '17:00' : '21:00'),
}));
export function txStudioShop(ownerId) {
  return {
    id: TX_SHOP_ID, name: 'TX Studio', slug: 'tx-studio', mode: 'agenda',
    brandColor: TX_BRAND_COLOR,
    headingFont: DEFAULT_FONT_ID, bodyFont: DEFAULT_FONT_ID, sameFont: true,
    whatsapp: '5527997903469', active: true, createdAt: new Date().toISOString(),
    subscription: permanentSubscription('Empresa da casa (permanente)'),
    ownerId,
    segment: 'Criação de sites', city: 'Espírito Santo', instagram: 'lctx_santos',
    coverImage: '', carouselEnabled: false, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [],
    logoImage: '', backgroundImage: '', backgroundEnabled: false,
    backgroundIntensity: DEFAULT_BACKGROUND_INTENSITY,
    description: 'Sites para pequenos negócios no Espírito Santo: vitrine, agendamento ou pedido online e painel do dono para você mudar tudo sozinho.',
    promoTitle: '', promoText: '', heroTitle: 'Sites para pequenos negócios',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: [
      { title: 'Domínio próprio incluído', text: 'Registrado no seu nome, já no valor do site.' },
      { title: 'Painel do dono', text: 'Você muda preço, produto e serviço sozinho.' },
      { title: 'Até 2x sem juros', text: 'Preço fechado, sem mensalidade para manter o site no ar.' },
    ],
    units: [{ name: 'TX Studio · Espírito Santo', address: 'Atendimento online' }],
  };
}

// ---------- Marcos Barbearia dentro da Kora (teste, 15/12/2026) ----------
// Decisao do Lucas: subir a barbearia do Marcos tambem, igual a BHRISA e
// a TX Studio, so como TESTE em paralelo. O sistema atual do Marcos
// (site/painel dele) NAO e tocado. Dados reais do site dele: nome certo
// Marcos Barbearia (Marcos Vinicius, "Pitu", Maringa, Serra/ES), os 7
// servicos com as duracoes reais, todos "Consultar valor" porque ele
// nao quis preco no site (preco e confirmacao direto no WhatsApp dele),
// WhatsApp e Instagram publicos ja usados no site dele e cor dourada da
// identidade dele. Horarios: ele ainda nao configurou os dele, entao os
// daqui sao de DEMONSTRACAO, etiquetados na vitrine, nao o horario real.
// Login abaixo e FICTICIO de demonstracao; na versao com banco, conta
// real do Marcos com senha definida por ele.
export const MARCOS_SHOP_ID = 'shop_marcos_barbearia';
export const MARCOS_DEMO_EMAIL = 'marcos@marcosbarbearia.demo';
export const MARCOS_DEMO_PASSWORD = 'marcos-kora-742';
export const MARCOS_BRAND_COLOR = '#C9A227';
export const MARCOS_SERVICES = [
  { id: 'serv_marcos_cabelo', shopId: MARCOS_SHOP_ID, name: 'Cabelo', durationMin: 40, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Só o corte, avulso: degradê, social ou o estilo que você pedir, com acabamento caprichado.' },
  { id: 'serv_marcos_barba', shopId: MARCOS_SHOP_ID, name: 'Barba', durationMin: 30, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Só a barba, avulsa: alinhamento, desenho e acabamento para deixar o rosto no ponto.' },
  { id: 'serv_marcos_sobrancelha', shopId: MARCOS_SHOP_ID, name: 'Sobrancelha', durationMin: 20, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Só a sobrancelha, avulsa: design e alinhamento para valorizar o olhar.' },
  { id: 'serv_marcos_cabelo_barba', shopId: MARCOS_SHOP_ID, name: 'Cabelo + Barba', durationMin: 70, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Corte e barba no mesmo atendimento: o combo clássico da casa.' },
  { id: 'serv_marcos_cabelo_sobrancelha', shopId: MARCOS_SHOP_ID, name: 'Cabelo + Sobrancelha', durationMin: 60, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Corte + design de sobrancelha para sair renovado.' },
  { id: 'serv_marcos_barba_sobrancelha', shopId: MARCOS_SHOP_ID, name: 'Barba + Sobrancelha', durationMin: 50, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Barba alinhada e design de sobrancelha no mesmo atendimento.' },
  { id: 'serv_marcos_pacote', shopId: MARCOS_SHOP_ID, name: 'Pacote completo', durationMin: 85, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true, description: 'Cabelo, barba e sobrancelha: o pacote completo da casa.' },
];
// Horarios de DEMONSTRACAO (o Marcos ainda nao configurou os dele):
// seg-sab 9h-19h, domingo fechado. Nao apresentar como horario real.
export const MARCOS_HOURS = [0, 1, 2, 3, 4, 5, 6].map(d => ({
  shopId: MARCOS_SHOP_ID, weekday: d,
  open: d === 0 ? null : '09:00',
  close: d === 0 ? null : '19:00',
}));
export function marcosBarbeariaShop(ownerId) {
  return {
    id: MARCOS_SHOP_ID, name: 'Marcos Barbearia', slug: 'marcos-barbearia', mode: 'agenda',
    brandColor: MARCOS_BRAND_COLOR,
    headingFont: DEFAULT_FONT_ID, bodyFont: DEFAULT_FONT_ID, sameFont: true,
    whatsapp: '5527981050591', active: true, createdAt: new Date().toISOString(),
    subscription: permanentSubscription('Teste (permanente)'),
    ownerId,
    segment: 'Barbearia', city: 'Serra/ES', instagram: 'marcos_vinicius917',
    coverImage: '', carouselEnabled: false, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [],
    logoImage: '', backgroundImage: '', backgroundEnabled: false,
    backgroundIntensity: DEFAULT_BACKGROUND_INTENSITY,
    description: 'Barbearia do Marcos Vinícius, o Pitu, em Maringá, Serra/ES. Cabelo, barba e sobrancelha, feito com calma e capricho. Página de teste na Kora: os horários aqui são de demonstração, confirme preço e horário no WhatsApp.',
    promoTitle: '', promoText: '', heroTitle: 'Cabelo, barba e sobrancelha',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: [
      { title: 'Preço no WhatsApp', text: 'Valor e confirmação direto com o Marcos.' },
      { title: 'Feito com calma e capricho', text: 'Atendimento com o Marcos Vinícius, o Pitu.' },
    ],
    units: [{ name: 'Marcos Barbearia · Maringá', address: 'Maringá, Serra/ES' }],
  };
}

// Produtos opcionais das empresas de AGENDA de demonstracao (14/12/2026):
// ficticios e etiquetados, so para o Lucas testar a oferta de produtos
// antes de finalizar o agendamento. Empresa real so mostra produto que o
// dono cadastrar na aba Produtos; sem produto, nada aparece no resumo.
export const DEMO_BOOKING_PRODUCTS = [
  { id: 'prod_demo_a_pomada', shopId: 'shop_demo_a', name: 'Pomada modeladora (demonstração)', category: 'Cuidados', priceCents: 3990, colors: [], sizes: [], available: true, featured: true, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
  { id: 'prod_demo_a_oleo', shopId: 'shop_demo_a', name: 'Óleo para barba (demonstração)', category: 'Cuidados', priceCents: 3490, colors: [], sizes: [], available: true, featured: false, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
  { id: 'prod_demo_a_shampoo', shopId: 'shop_demo_a', name: 'Shampoo (demonstração)', category: 'Cuidados', priceCents: 2990, colors: [], sizes: [], available: false, featured: false, photoUrl: '', photos: [], description: 'Produto fictício de demonstração, marcado como esgotado.' },
  { id: 'prod_demo_b_mascara', shopId: 'shop_demo_b', name: 'Máscara capilar (demonstração)', category: 'Cuidados', priceCents: 4990, colors: [], sizes: [], available: true, featured: true, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
  { id: 'prod_demo_b_oleo', shopId: 'shop_demo_b', name: 'Óleo finalizador (demonstração)', category: 'Cuidados', priceCents: 4490, colors: [], sizes: [], available: true, featured: false, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
  { id: 'prod_demo_ra_pomada', shopId: 'shop_demo_ra', name: 'Pomada modeladora (demonstração)', category: 'Cuidados', priceCents: 3990, colors: [], sizes: [], available: true, featured: true, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
  { id: 'prod_demo_ra_balm', shopId: 'shop_demo_ra', name: 'Balm para barba (demonstração)', category: 'Cuidados', priceCents: 3290, colors: [], sizes: [], available: true, featured: false, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
  { id: 'prod_demo_ra_shampoo', shopId: 'shop_demo_ra', name: 'Shampoo (demonstração)', category: 'Cuidados', priceCents: 2990, colors: [], sizes: [], available: true, featured: false, photoUrl: '', photos: [], description: 'Produto fictício de demonstração para testar a compra junto do agendamento.' },
];

// Codigos promocionais das empresas de DEMONSTRACAO (14/12/2026):
// ficticios e etiquetados, so para o Lucas testar o fluxo (aplicar no
// carrinho/agendamento e ver as estatisticas no painel). O mesmo texto
// DEMO10 nas tres empresas demo mostra que codigo e unico POR EMPRESA.
// BHRISA e empresa real de presente: nenhum codigo/promocao inventado nela.
export const DEMO_PROMO_CODES = [
  { id: 'promo_demo_a_demo10', shopId: 'shop_demo_a', code: 'DEMO10', ownerName: 'Código de demonstração', discountType: 'percent', discountPercent: 10, discountAmountCents: 0, expiresAt: null, usageLimit: null, active: true, onePerCustomer: false, firstPurchase: false },
  { id: 'promo_demo_b_demo10', shopId: 'shop_demo_b', code: 'DEMO10', ownerName: 'Código de demonstração', discountType: 'percent', discountPercent: 10, discountAmountCents: 0, expiresAt: null, usageLimit: null, active: true, onePerCustomer: false, firstPurchase: false },
  { id: 'promo_demo_ra_demo10', shopId: 'shop_demo_ra', code: 'DEMO10', ownerName: 'Código de demonstração', discountType: 'percent', discountPercent: 10, discountAmountCents: 0, expiresAt: null, usageLimit: null, active: true, onePerCustomer: false, firstPurchase: false },
  // Codigo restrito de demonstracao (14/12/2026): primeira compra, um
  // uso por cliente, vinculado a conta. So nas empresas demo.
  { id: 'promo_demo_a_bemvindo15', shopId: 'shop_demo_a', code: 'BEMVINDO15', ownerName: 'Primeira compra (demonstração)', discountType: 'percent', discountPercent: 15, discountAmountCents: 0, expiresAt: null, usageLimit: null, active: true, onePerCustomer: true, firstPurchase: true },
  { id: 'promo_demo_b_bemvindo15', shopId: 'shop_demo_b', code: 'BEMVINDO15', ownerName: 'Primeira compra (demonstração)', discountType: 'percent', discountPercent: 15, discountAmountCents: 0, expiresAt: null, usageLimit: null, active: true, onePerCustomer: true, firstPurchase: true },
  { id: 'promo_demo_ra_bemvindo15', shopId: 'shop_demo_ra', code: 'BEMVINDO15', ownerName: 'Primeira compra (demonstração)', discountType: 'percent', discountPercent: 15, discountAmountCents: 0, expiresAt: null, usageLimit: null, active: true, onePerCustomer: true, firstPurchase: true },
];

// ---------- Modelos base por nicho (17/12/2026) ----------
// Dez vitrines ficticias e etiquetadas para mostrar a um cliente como a
// Kora fica no nicho dele, sem dado real: sem WhatsApp, Instagram,
// endereco, foto ou preco de empresa de verdade. Cada modelo tem conta
// demo propria (so demonstracao local) para abrir o painel do dono.
const niche = (key,label,mode,color,font,hero,description,services,products,professionals) =>
  ({key,label,slug:`modelo-${key}`,mode,color,font,hero,description,services,products,professionals,
    email:`demo-${key}@kora.demo`,password:`demo-${key}-123`});
export const NICHE_MODELS = [
 niche('loja','Loja','catalogo','#1D4ED8','montserrat','Produtos para pedir pelo link','Modelo de demonstração para loja: catálogo, carrinho e pedido organizado no painel.',[],
  [['Camiseta básica (demonstração)','Vestuário',4990],['Tênis casual (demonstração)','Calçados',14990],['Boné (demonstração)','Acessórios',3990]],[]),
 niche('barbearia','Barbearia','agenda','#26262F','oswald','Corte e barba com horário marcado','Modelo de demonstração para barbearia: serviço, barbeiro, dia e horário pelo link.',
  [['Corte (demonstração)',40],['Barba (demonstração)',30],['Corte + barba (demonstração)',70]],
  [['Pomada modeladora (demonstração)','Cuidados',3990]],['Barbeiro Demo','Barbeira Demo']),
 niche('salao','Salão de beleza','agenda','#DB2777','playfair-display','Beleza com hora marcada','Modelo de demonstração para salão: serviços, profissionais e agenda online.',
  [['Escova (demonstração)',50],['Corte feminino (demonstração)',60],['Coloração (demonstração)',120]],
  [['Máscara capilar (demonstração)','Cuidados',4990]],['Cabeleireira Demo','Colorista Demo']),
 niche('lava-jato','Lava-jato','agenda','#0F766E','montserrat','Seu carro limpo sem espera','Modelo de demonstração para lava-jato: tipo de lavagem e horário reservado.',
  [['Lavagem simples (demonstração)',40],['Lavagem completa (demonstração)',80],['Higienização interna (demonstração)',120]],
  [['Cera protetora (demonstração)','Cuidados',5990]],['Equipe Demo 1','Equipe Demo 2']),
 niche('mecanico','Mecânico','agenda','#C2410C','oswald','Revisão e manutenção com agenda','Modelo de demonstração para oficina: avaliação, revisão e manutenção com horário.',
  [['Avaliação (demonstração)',30],['Revisão (demonstração)',120],['Troca de óleo (demonstração)',45]],
  [['Óleo do motor (demonstração)','Peças',8990]],['Mecânico Demo','Mecânica Demo']),
 niche('academia','Academia','agenda','#15803D','oswald','Treino e aula no seu horário','Modelo de demonstração para academia: aulas, avaliação e profissionais.',
  [['Aula experimental (demonstração)',60],['Avaliação física (demonstração)',45],['Aula coletiva (demonstração)',50]],
  [['Garrafa de treino (demonstração)','Acessórios',3490]],['Instrutor Demo','Instrutora Demo']),
 niche('estetica','Estética','agenda','#881337','cormorant-garamond','Cuidado com hora marcada','Modelo de demonstração para estética: procedimentos e agenda por profissional.',
  [['Limpeza de pele (demonstração)',60],['Massagem relaxante (demonstração)',50],['Design de sobrancelha (demonstração)',30]],
  [['Kit de cuidados (demonstração)','Cuidados',7990]],['Esteticista Demo','Massoterapeuta Demo']),
 niche('pet','Pet shop','agenda','#B45309','nunito','Banho, tosa e cuidado pet','Modelo de demonstração para pet shop: banho, tosa e produtos para o pet.',
  [['Banho (demonstração)',60],['Banho + tosa (demonstração)',100],['Tosa higiênica (demonstração)',40]],
  [['Shampoo pet (demonstração)','Cuidados',2990]],['Banhista Demo','Tosadora Demo']),
 niche('restaurante','Restaurante e confeitaria','catalogo','#9B0C0C','fraunces','Peça pelo link, sem bagunça','Modelo de demonstração para restaurante e confeitaria: cardápio, carrinho e pedido.',[],
  [['Prato do dia (demonstração)','Cardápio',2990],['Bolo de pote (demonstração)','Doces',1490],['Suco natural (demonstração)','Bebidas',990]],[]),
 niche('clinica','Clínica e serviços','agenda','#0F766E','inter','Consulta e atendimento com agenda','Modelo de demonstração para clínica e serviços: profissional, dia e horário online.',
  [['Consulta inicial (demonstração)',40],['Retorno (demonstração)',25],['Avaliação (demonstração)',30]],
  [],['Profissional Demo 1','Profissional Demo 2']),
];
export const NICHE_MODEL_SLUGS = NICHE_MODELS.map(m=>m.slug);
export function nicheModelShop(model,ownerId){return {
 id:`shop_modelo_${model.key.replaceAll('-','_')}`,name:`${model.label} Modelo (demonstração)`,slug:model.slug,mode:model.mode,
 brandColor:model.color,headingFont:model.font,bodyFont:'inter',sameFont:false,whatsapp:'',active:true,
 createdAt:new Date().toISOString(),subscription:{status:'ativa',plan:'Modelo de demonstração',trialEndsAt:null,dueAt:null,monthlyCents:0},ownerId,segment:model.label,city:'',instagram:'',
 coverImage:'',carouselEnabled:false,carouselPosition:'topo',carouselMotion:'automatico',banners:[],logoImage:'',backgroundImage:'',
 backgroundEnabled:false,backgroundIntensity:DEFAULT_BACKGROUND_INTENSITY,description:model.description,
 promoTitle:'',promoText:'',heroTitle:model.hero,customTextTitle:'',customText:'',visibility:defaultVisibility(false),
 benefits:[{title:'Modelo de demonstração',text:'Dados fictícios para você ver como fica no seu nicho.'},
 {title:model.mode==='catalogo'?'Pedido pelo link':'Agendamento pelo link',text:'O cliente escolhe sem precisar ligar.'},
 {title:'Painel do dono',text:'Você acompanha e edita tudo em um lugar.'}],
 units:[{name:'Unidade de demonstração',address:'Endereço de demonstração'}]};}
export function nicheModelItems(model,shopId){return {
 barbers:model.professionals.map((name,i)=>({id:`barb_modelo_${model.key}_${i+1}`,shopId,name,active:true})),
 services:model.services.map(([name,durationMin],i)=>({id:`serv_modelo_${model.key}_${i+1}`,shopId,name,durationMin,priceCents:null,priceFrom:false,priceLabel:'Consultar valor',active:true,description:'Serviço fictício de demonstração.'})),
 products:model.products.map(([name,category,priceCents],i)=>({id:`prod_modelo_${model.key}_${i+1}`,shopId,name,category,priceCents,colors:[],sizes:[],available:true,featured:i===0,photoUrl:'',photos:[],description:'Produto fictício de demonstração, com valor de exemplo.'})),
 hours:[0,1,2,3,4,5,6].map(weekday=>({shopId,weekday,open:weekday===0?null:'09:00',close:weekday===0?null:'19:00'}))};}

// ---------- Banco de demonstracao (ficticio, etiquetado) ----------
export async function seedDemo() {
  const mkUser = async (email, password, role) => {
    const salt = uid('salt');
    return { id: uid('usr'), email, role, salt, passwordHash: await hashPassword(password, salt) };
  };
  // Kora Master: conta ficticia de demonstracao, etiquetada.
  // Nenhuma credencial real neste projeto.
  const master = await mkUser('master@kora.demo', 'demo-master-123', 'master');
  const ownerA = await mkUser('dono@demo-a.local', 'demo-a-123', 'owner');
  const ownerB = await mkUser('dono@demo-b.local', 'demo-b-123', 'owner');
  // MVP do Rodrigo: conta ficticia de demonstracao (ver README). Na versao
  // real, ele tera e-mail real e senha propria definida por ele.
  const ownerRA = await mkUser('rodrigo@barbeariara.demo', 'ra-kora-742', 'owner');
  const ownerBhrisa = await mkUser(BHRISA_DEMO_EMAIL, BHRISA_DEMO_PASSWORD, 'owner');
  // TX Studio dentro da Kora (teste): conta ficticia de demonstracao.
  const ownerTx = await mkUser(TX_DEMO_EMAIL, TX_DEMO_PASSWORD, 'owner');
  // Marcos Barbearia dentro da Kora (teste): conta ficticia de demonstracao.
  const ownerMarcos = await mkUser(MARCOS_DEMO_EMAIL, MARCOS_DEMO_PASSWORD, 'owner');
  const modelOwners=[]; for(const model of NICHE_MODELS) modelOwners.push(await mkUser(model.email,model.password,'owner'));
  const modelShops=NICHE_MODELS.map((m,i)=>nicheModelShop(m,modelOwners[i].id));
  const modelItems=NICHE_MODELS.map((m,i)=>nicheModelItems(m,modelShops[i].id));
  // slug = link proprio e limpo da empresa: koraagenda.com.br/<slug>.
  // whatsapp da loja vazio na demonstracao: nenhum numero real e usado.
  const shopA = {
    id: 'shop_demo_a', name: 'Barbearia Demonstração A', slug: 'demo-a', whatsapp: '', active: true, createdAt: new Date().toISOString(), subscription: demoSubscription(), ownerId: ownerA.id,
    segment: 'Barbearia', city: '', instagram: '', coverImage: '', carouselEnabled: false, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [], logoImage: '', backgroundImage: '', backgroundEnabled: false, backgroundIntensity: DEFAULT_BACKGROUND_INTENSITY, brandColor: DEFAULT_BRAND_COLOR, headingFont: DEFAULT_FONT_ID, bodyFont: DEFAULT_FONT_ID, sameFont: true,
    description: 'Barbearia de demonstração da Kora. Edite esta descrição na janela da empresa, aba Vitrine.',
    promoTitle: '', promoText: '', heroTitle: '',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: DEMO_BENEFITS.map(b => ({ ...b })),
    units: [{ name: 'Unidade Demonstração', address: 'Endereço de demonstração' }],
  };
  const shopB = {
    id: 'shop_demo_b', name: 'Salão de Beleza Demonstração B', slug: 'demo-b', whatsapp: '', active: true, createdAt: new Date().toISOString(), subscription: demoSubscription(), ownerId: ownerB.id,
    segment: 'Salão de beleza', city: '', instagram: '', coverImage: '', carouselEnabled: false, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [], logoImage: '', backgroundImage: '', backgroundEnabled: false, backgroundIntensity: DEFAULT_BACKGROUND_INTENSITY, brandColor: DEFAULT_BRAND_COLOR, headingFont: DEFAULT_FONT_ID, bodyFont: DEFAULT_FONT_ID, sameFont: true,
    description: 'Salão de beleza de demonstração da Kora. Edite esta descrição na janela da empresa, aba Vitrine.',
    promoTitle: '', promoText: '', heroTitle: '',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: DEMO_BENEFITS.map(b => ({ ...b })),
    units: [{ name: 'Unidade Demonstração', address: 'Endereço de demonstração' }],
  };
  const shopRA = {
    id: 'shop_demo_ra', name: 'Barbearia RA (demonstração)', slug: 'barbearia-ra', whatsapp: '', active: true, createdAt: new Date().toISOString(), subscription: demoSubscription(), ownerId: ownerRA.id,
    segment: 'Barbearia', city: 'Recife/PE', instagram: 'barbeariara', coverImage: 'https://koraagenda.com.br/assets/brand/ra-capa.webp', carouselEnabled: true, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [{ image: 'https://koraagenda.com.br/assets/brand/ra-banner-capa.webp', title: 'Barbearia RA · Recife' }, { image: 'https://koraagenda.com.br/assets/brand/ra-banner-clube.webp', title: 'RA Club · clube de assinatura' }, { image: 'https://koraagenda.com.br/assets/brand/ra-banner-kid.webp', title: 'RA Club Kid · clube infantil' }], logoImage: 'https://koraagenda.com.br/assets/brand/ra-logo.webp', backgroundImage: 'https://koraagenda.com.br/assets/brand/ra-fundo-exclusivo.webp', backgroundEnabled: true, backgroundIntensity: 35, brandColor: '#C9A227', headingFont: 'oswald', bodyFont: 'barlow', sameFont: false,
    description: 'Demonstração de como a vitrine da Barbearia RA fica na Kora. O dono edita tudo na janela da empresa.',
    promoTitle: '', promoText: '', heroTitle: 'Seu horário, do seu jeito',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: DEMO_BENEFITS.map(b => ({ ...b })),
    units: [
      { name: 'Torre (demonstração)', address: '' },
      { name: 'Cordeiro (demonstração)', address: '' },
      { name: 'Madalena (demonstração)', address: '' },
    ],
  };
  const hours = () => [0, 1, 2, 3, 4, 5, 6].map(d => ({
    weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00',
  }));
  return {
    demo: true,
    users: [master, ownerA, ownerB, ownerRA, ownerBhrisa, ownerTx, ownerMarcos, ...modelOwners],
    auditLog: [],
    shops: [shopA, shopB, shopRA, bhrisaShop(ownerBhrisa.id), txStudioShop(ownerTx.id), marcosBarbeariaShop(ownerMarcos.id), ...modelShops],
    barbers: [
      { id: 'barb_a1', shopId: shopA.id, name: 'Barbeiro Demo 1', active: true },
      { id: 'barb_a2', shopId: shopA.id, name: 'Barbeiro Demo 2', active: true },
      { id: 'barb_b1', shopId: shopB.id, name: 'Cabeleireira Demo', active: true },
      { id: 'barb_ra1', shopId: shopRA.id, name: 'Profissional 1', active: true },
      { id: 'barb_ra2', shopId: shopRA.id, name: 'Profissional 2', active: true },
      { id: 'barb_tx_lucas', shopId: TX_SHOP_ID, name: 'Lucas', active: true },
      { id: 'barb_marcos', shopId: MARCOS_SHOP_ID, name: 'Marcos', active: true },
      ...modelItems.flatMap(x=>x.barbers),
    ],
    services: [
      { id: 'serv_a1', shopId: shopA.id, name: 'Corte (demonstração)', durationMin: 40, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_a2', shopId: shopA.id, name: 'Barba (demonstração)', durationMin: 30, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_b1', shopId: shopB.id, name: 'Escova (demonstração)', durationMin: 50, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_ra1', shopId: shopRA.id, name: 'Corte (demonstração)', durationMin: 40, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_ra2', shopId: shopRA.id, name: 'Barba (demonstração)', durationMin: 30, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'serv_ra3', shopId: shopRA.id, name: 'Corte + Barba (demonstração)', durationMin: 70, priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      ...TX_SERVICES.map(x => ({ ...x })),
      ...MARCOS_SERVICES.map(x => ({ ...x })),
      ...modelItems.flatMap(x=>x.services),
    ],
    products: [...BHRISA_PRODUCTS.map(p => ({ ...p })),
      ...DEMO_BOOKING_PRODUCTS.map(p => ({ ...p })), ...modelItems.flatMap(x=>x.products)],
    hours: [
      ...hours().map(h => ({ ...h, shopId: BHRISA_SHOP_ID })),
      ...hours().map(h => ({ ...h, shopId: shopA.id })),
      ...hours().map(h => ({ ...h, shopId: shopB.id })),
      ...hours().map(h => ({ ...h, shopId: shopRA.id })),
      ...TX_HOURS.map(h => ({ ...h })),
      ...MARCOS_HOURS.map(h => ({ ...h })),
      ...modelItems.flatMap(x=>x.hours),
    ],
    blocks: [],
    clients: [
      { id: 'cli_a1', shopId: shopA.id, name: 'Cliente Demonstração', phone: '(00) 00000-0000', notes: '', customerAccountId: 'cust_demo_a1' },
    ],
    appointments: [],
    // Clube/Assinatura: nesta etapa so estrutura e cadastro, sem cobranca
    // automatica real. Plano ficticio etiquetado, sem preco real inventado.
    clubPlans: [
      { id: 'plan_a1', shopId: shopA.id, name: 'Clube Demonstração', description: 'Plano fictício de demonstração.', priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'plan_b1', shopId: shopB.id, name: 'Clube Demonstração B', description: 'Plano fictício de demonstração.', priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'plan_ra1', shopId: shopRA.id, name: 'RA Club', imageUrl: 'https://koraagenda.com.br/assets/brand/ra-banner-clube.webp', description: 'Clube de assinatura da Barbearia RA: corte ilimitado no mês, desconto em outros serviços, preferência no agendamento e sorteios mensais, como divulgado no Instagram da loja. Valor a confirmar com a equipe.', priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
      { id: 'plan_ra_kid', shopId: shopRA.id, name: 'RA Club Kid', imageUrl: 'https://koraagenda.com.br/assets/brand/ra-banner-kid.webp', description: 'Clube infantil da Barbearia RA. Benefícios, idade e valor a confirmar com a equipe.', priceCents: null, priceFrom: false, priceLabel: 'Consultar valor', active: true },
    ],
    subscriptions: [
      { id: 'sub_a1', shopId: shopA.id, planId: 'plan_a1', clientId: 'cli_a1', status: 'ativa', notes: 'Assinante fictício de demonstração.' },
    ],
    // Conta do CLIENTE final: separada da conta da empresa e do master.
    // O cliente so cria/entrar nela no passo final do agendamento.
    customerAccounts: [
      { id: 'cust_demo_a1', name: 'Cliente Demonstração', phone: '(00) 00000-0000',
        email: 'cliente@exemplo.local', cpf: '11144477735', passwordHash: '', salt: '',
        createdAt: new Date().toISOString() },
    ],
    sessions: [],
    // Codigos promocionais (14/12/2026): demo etiquetado so nas empresas
    // de demonstracao; usos e pedidos do catalogo comecam vazios.
    promoCodes: DEMO_PROMO_CODES.map(p => ({ ...p })),
    promoUses: [],
    orders: [],
  };
}

// ---------- Autenticacao ----------
export async function login(db, email, password) {
  const user = db.users.find(u => u.email === String(email || '').trim().toLowerCase());
  // Mesma resposta para e-mail inexistente e senha errada (nao vaza quem existe).
  if (!user) return { ok: false, error: 'E-mail ou senha incorretos.' };
  const hash = await hashPassword(String(password || ''), user.salt);
  if (!timingSafeEqual(hash, user.passwordHash)) return { ok: false, error: 'E-mail ou senha incorretos.' };
  const role = user.role || 'owner';
  // Esta porta e SO da empresa/master. Conta de cliente nunca entra aqui.
  if (role !== 'master' && role !== 'owner') {
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }
  if (role === 'master') {
    const session = {
      token: uid('tok'), userId: user.id, shopId: null, role,
      expiresAt: Date.now() + 8 * 60 * 60 * 1000,
    };
    db.sessions.push(session);
    return { ok: true, token: session.token, role };
  }
  const shop = db.shops.find(s => s.ownerId === user.id);
  if (!shop) return { ok: false, error: 'Conta sem empresa vinculada.' };
  const subState = subscriptionState(shop);
  if (!subState.canLogin) {
    return { ok: false, error: 'Sua assinatura da Kora está pausada. Fale com a Kora para reativar sua empresa.' };
  }
  const session = {
    token: uid('tok'), userId: user.id, shopId: shop.id, role,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  };
  db.sessions.push(session);
  return {
    ok: true, token: session.token, role, shopName: shop.name,
    subscription: subState, subscriptionWarning: subState.warning,
  };
}

export function logout(db, token) {
  db.sessions = db.sessions.filter(s => s.token !== token);
}

// ---------- Conta do cliente final ----------
// Separada da empresa: papel 'customer', sessao sem shopId. Cliente logado
// nao abre painel de empresa nem master (requireSession/requireMaster
// exigem papel e vinculo proprios) e so enxerga os agendamentos dele.
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function customerAccounts(db) {
  db.customerAccounts = db.customerAccounts || [];
  return db.customerAccounts;
}

// CPF opcional (16/12/2026, pedido do Lucas): confirmar identidade na
// retirada. Vazio sempre aceito; preenchido precisa passar nos digitos
// verificadores. Guardado so digitos; tela/painel comum so mascarado.
export const CPF_INVALID_MESSAGE = 'CPF inválido. Confira os números ou deixe o campo vazio.';
export function normalizeCpf(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 11);
}
export function formatCpf(value) {
  const d = normalizeCpf(value);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}
export function isValidCpf(value) {
  const d = normalizeCpf(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const digit = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(d[9]) && digit(10) === Number(d[10]);
}
export function validateOptionalCpf(value) {
  const raw = String(value || '').trim();
  if (!raw) return { ok: true, cpf: '' };
  const cpf = normalizeCpf(raw);
  if (!isValidCpf(cpf)) return { ok: false, cpf: '', error: CPF_INVALID_MESSAGE };
  return { ok: true, cpf };
}
export function maskCpf(value) {
  const d = normalizeCpf(value);
  return d.length === 11 ? `***.***.${d.slice(6, 9)}-${d.slice(9)}` : '';
}

function publicCustomer(account) {
  return {
    id: account.id, name: account.name, phone: account.phone,
    email: account.email, cpfMasked: maskCpf(account.cpf),
  };
}

function startCustomerSession(db, account) {
  const session = {
    token: uid('tok'), userId: account.id, shopId: null, role: 'customer',
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  db.sessions.push(session);
  return { ok: true, token: session.token, role: 'customer', customer: publicCustomer(account) };
}

export function linkCustomerToShop(db, accountId, shopId, source = 'vitrine') {
  if (!accountId || !shopId) return false;
  db.shopCustomerLinks = db.shopCustomerLinks || [];
  const cur = db.shopCustomerLinks.find(l =>
    l.shopId === shopId && l.customerAccountId === accountId);
  if (cur) { cur.lastSeenAt = new Date().toISOString(); return true; }
  db.shopCustomerLinks.push({ shopId, customerAccountId: accountId, source,
    createdAt: new Date().toISOString(), lastSeenAt: new Date().toISOString() });
  return true;
}
export async function registerCustomer(db, { name, phone, email, password, cpf, shopId } = {}) {
  const cleanName = String(name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const phoneDigits = cleanPhone.replace(/\D/g, '');
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');
  if (cleanName.length < 2) return { ok: false, error: 'Informe seu nome.' };
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    return { ok: false, error: 'Informe um WhatsApp válido com DDD.' };
  }
  const cpfCheck = validateOptionalCpf(cpf);
  if (!cpfCheck.ok) return { ok: false, error: cpfCheck.error };
  if (!EMAIL_RE.test(cleanEmail)) return { ok: false, error: 'Informe um e-mail válido.' };
  if (cleanPassword.length < 8) return { ok: false, error: 'Crie uma senha com pelo menos 8 caracteres.' };
  // Um e-mail, uma conta: nao mistura cliente com empresa/master.
  if (customerAccounts(db).some(a => a.email === cleanEmail)
    || db.users.some(u => u.email === cleanEmail)) {
    return { ok: false, error: 'Esse e-mail já tem conta. Use “Já tenho conta”.' };
  }
  const salt = uid('salt');
  const account = {
    id: uid('cus'), name: cleanName.slice(0, 80), phone: cleanPhone,
    email: cleanEmail, cpf: cpfCheck.cpf, salt,
    passwordHash: await hashPassword(cleanPassword, salt),
    createdAt: new Date().toISOString(),
  };
  customerAccounts(db).push(account);
  linkCustomerToShop(db, account.id, shopId, 'cadastro');
  return startCustomerSession(db, account);
}

export async function loginCustomer(db, email, password, shopId = null) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const account = customerAccounts(db).find(a => a.email === cleanEmail);
  // Mesma resposta para e-mail inexistente e senha errada.
  if (!account) return { ok: false, error: 'E-mail ou senha incorretos.' };
  const hash = await hashPassword(String(password || ''), account.salt);
  if (!timingSafeEqual(hash, account.passwordHash)) {
    return { ok: false, error: 'E-mail ou senha incorretos.' };
  }
  linkCustomerToShop(db, account.id, shopId, 'login');
  return startCustomerSession(db, account);
}

function requireCustomer(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || s.role !== 'customer') throw new Error('NAO_AUTORIZADO');
  const account = customerAccounts(db).find(a => a.id === s.userId);
  if (!account) throw new Error('NAO_AUTORIZADO');
  return { session: s, account };
}

export function customerProfile(db, token) {
  return publicCustomer(requireCustomer(db, token).account);
}

// Agendamentos do proprio cliente, so naquela empresa. Nunca o de outro.
export function customerAppointments(db, token, shopId) {
  const { account } = requireCustomer(db, token);
  return db.appointments
    .filter(a => a.shopId === shopId && a.customerAccountId === account.id)
    .sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`))
    .map(a => ({
      id: a.id, shopId: a.shopId, date: a.date, time: a.time,
      durationMin: a.durationMin, status: a.status,
      serviceName: db.services.find(s => s.id === a.serviceId)?.name || 'Serviço',
      barberName: db.barbers.find(b => b.id === a.barberId)?.name || 'Profissional',
      products: Array.isArray(a.products) ? a.products : [],
      productsTotalCents: a.productsTotalCents || 0,
      promoCode: a.promoCode || '',
      discountCents: a.discountCents || 0,
      finalTotalCents: a.finalTotalCents ?? null,
      productsFinalCents: a.productsFinalCents ?? null,
    }));
}

// Status do pedido (pedido do Lucas, 14/12/2026): Recebido -> Preparando
// -> Enviado -> Entregue. So o dono da empresa muda, so nos pedidos
// dela; o cliente ve no perfil, com destaque quando e enviado. Prazo de
// entrega informado ao cliente: 10 a 25 dias.
export const ORDER_STATUSES = ['recebido', 'preparando', 'enviado', 'entregue'];
export const ORDER_STATUS_LABELS = {
  recebido: 'Recebido', preparando: 'Preparando',
  enviado: 'Enviado', entregue: 'Entregue',
};
export const DELIVERY_MIN_DAYS = 10;
export const DELIVERY_MAX_DAYS = 25;
export function orderStatusOf(order) {
  return ORDER_STATUSES.includes(order?.status) ? order.status : 'recebido';
}
export function deliveryEstimateFor(order) {
  const base = new Date(order?.createdAt || Date.now());
  const addDays = n => {
    const d = new Date(base.getTime() + n * 864e5);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  };
  return {
    minDays: DELIVERY_MIN_DAYS, maxDays: DELIVERY_MAX_DAYS,
    label: `Entrega em ${DELIVERY_MIN_DAYS} a ${DELIVERY_MAX_DAYS} dias`,
    from: addDays(DELIVERY_MIN_DAYS), to: addDays(DELIVERY_MAX_DAYS),
  };
}
function publicOrder(o) {
  const status = orderStatusOf(o);
  return {
    id: o.id, shopId: o.shopId, createdAt: o.createdAt,
    status, statusLabel: ORDER_STATUS_LABELS[status],
    shippedAt: o.shippedAt || null,
    delivery: deliveryEstimateFor(o),
    items: Array.isArray(o.items) ? o.items : [],
    subtotalCents: o.subtotalCents || 0,
    discountCents: o.discountCents || 0,
    totalCents: o.totalCents || 0,
    promoCode: o.promoCode || '',
    customerName: o.customerName || '',
    customerPhone: o.customerPhone || '',
    customerCpfMasked: o.customerCpfMasked || '',
    customerAccountId: o.customerAccountId || null,
    fulfillmentType: o.fulfillmentType || '',
    deliveryFeeCents: o.deliveryFeeCents || 0,
    deliveryAddress: o.deliveryAddress || null,
    deliveryEstimateText: o.deliveryEstimateText || '',
  };
}

// Pedidos do catalogo do proprio cliente, so naquela empresa.
export function customerOrders(db, token, shopId) {
  const { account } = requireCustomer(db, token);
  promoCollections(db);
  return db.orders
    .filter(o => o.shopId === shopId && o.customerAccountId === account.id)
    .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))
    .map(publicOrder);
}

// Codigos que a propria conta ja usou naquela empresa (perfil).
export function customerPromoUses(db, token, shopId) {
  const { account } = requireCustomer(db, token);
  promoCollections(db);
  return db.promoUses
    .filter(u => u.shopId === shopId && u.customerAccountId === account.id)
    .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))
    .map(u => ({
      id: u.id, code: u.code, kind: u.kind, createdAt: u.createdAt,
      subtotalCents: u.subtotalCents || 0,
      discountCents: u.discountCents || 0,
      finalCents: u.finalCents || 0,
    }));
}

// Indicacoes para o cliente logado (pedido do Lucas, 14/12/2026):
// baseadas no que ele ja comprou naquela empresa (categorias e colecoes
// dos pedidos e dos produtos levados junto do agendamento), sem repetir
// o que ja comprou, ate 6 e so disponivel (tem botao de adicionar). Sem
// historico, indica produtos disponiveis/destaque da loja.
export function customerRecommendations(db, token, shopId, limit = 6) {
  const { account } = requireCustomer(db, token);
  promoCollections(db);
  const pub = publicShop(db, shopId);
  const purchasedIds = new Set();
  for (const o of db.orders) {
    if (o.shopId !== shopId || o.customerAccountId !== account.id) continue;
    for (const i of Array.isArray(o.items) ? o.items : []) {
      if (i?.productId) purchasedIds.add(i.productId);
    }
  }
  for (const a of db.appointments) {
    if (a.shopId !== shopId || a.customerAccountId !== account.id
      || a.status === 'cancelado') continue;
    for (const i of Array.isArray(a.products) ? a.products : []) {
      if (i?.productId) purchasedIds.add(i.productId);
    }
  }
  const purchased = (pub.products || []).filter(pr => purchasedIds.has(pr.id));
  const categories = new Set(purchased.map(pr => pr.category).filter(Boolean));
  const tokens = new Set(purchased.flatMap(pr => nameTokens(pr.name)));
  return (pub.products || [])
    .filter(pr => pr.available && !purchasedIds.has(pr.id))
    .map(pr => {
      const shared = nameTokens(pr.name).filter(t => tokens.has(t)).length;
      const sameCategory = !!(pr.category && categories.has(pr.category));
      const score = shared * 3 + (sameCategory ? 2 : 0) + (pr.featured ? 0.5 : 0);
      return { pr, score, sameCategory, sameCollection: shared > 0 };
    })
    .sort((a, b) => (b.score - a.score) || a.pr.name.localeCompare(b.pr.name))
    .slice(0, Math.max(0, limit))
    .map(x => ({ ...x.pr, sameCategory: x.sameCategory, sameCollection: x.sameCollection }));
}

export function cancelCustomerAppointment(db, token, appointmentId) {
  const { account } = requireCustomer(db, token);
  const appt = db.appointments.find(a => a.id === appointmentId
    && a.customerAccountId === account.id);
  if (!appt) throw new Error('NAO_ENCONTRADO');
  if (appt.status === 'cancelado') return { ok: true, status: appt.status };
  if (appt.status !== 'confirmado') throw new Error('STATUS_INVALIDO');
  appt.status = 'cancelado';
  return { ok: true, status: appt.status };
}

// Resolve a sessao da EMPRESA ou lanca. E a unica porta do painel do dono.
// Sessao master nao entra aqui (shopId nulo): master usa as funcoes master*.
function requireSession(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || s.role !== 'owner' || !s.shopId) throw new Error('NAO_AUTORIZADO');
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop || !subscriptionState(shop).canLogin) throw new Error('NAO_AUTORIZADO');
  return s;
}

// Resolve a sessao KORA MASTER ou lanca. Conta de empresa nunca passa.
function requireMaster(db, token) {
  const s = db.sessions.find(x => x.token === token);
  if (!s || s.expiresAt < Date.now() || s.role !== 'master') throw new Error('NAO_AUTORIZADO');
  return s;
}

function audit(db, action, shopId, details = '') {
  db.auditLog = db.auditLog || [];
  db.auditLog.push({ at: new Date().toISOString(), actor: 'master', action, shopId, details });
}

// ---------- Catalogo / loja (modo catalogo) ----------
// Empresa de loja (ex.: BHRISA, moda) nao agenda servico: a vitrine mostra
// produtos com foto, nome e preco, carrinho no aparelho e pedido pelo
// WhatsApp da loja. Preco guardado em centavos, inteiro, sem float.
export function formatBRL(cents) {
  const v = Math.max(0, Math.round(Number(cents) || 0));
  return `R$ ${Math.floor(v / 100).toLocaleString('pt-BR')},${String(v % 100).padStart(2, '0')}`;
}

// Preco digitado em reais -> centavos, mesma regra do Master
// (parseMonthlyToCents): "79,90" e "79.90" valem o mesmo, e o milhar
// brasileiro "1.299,90" tambem. Vazio/invalido/negativo -> null, para a
// tela barrar com mensagem em vez de salvar preco errado (bateria
// 15/12/2026: "79.90" virava R$ 7.990,00 no painel do dono).
export const MAX_PRICE_CENTS = 100000000;
export function parsePriceInputCents(value) {
  const raw = String(value ?? '').trim().replace(/^R\$\s*/i, '');
  if (!raw || /\s/.test(raw)) return null;
  let reais = '', centavos = '00';
  if (/^\d+$/.test(raw)) reais = raw;
  else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) reais = raw.replace(/\./g, '');
  else if (/^\d+,\d{1,2}$/.test(raw) || /^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(raw)) {
    [reais, centavos] = raw.replace(/\./g, '').split(',');
    centavos = centavos.padEnd(2, '0');
  } else if (/^\d+\.\d{1,2}$/.test(raw)) {
    [reais, centavos] = raw.split('.');
    centavos = centavos.padEnd(2, '0');
  } else return null;
  const cents = Number(reais) * 100 + Number(centavos);
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= MAX_PRICE_CENTS
    ? cents : null;
}

// Quantidade de item de produto: inteiro de 1 a 10 (mesmo teto da tela
// e do banco). Ausente vale 1, como sempre; texto/fracionario/zero/
// negativo/acima de 10 e invalido e barra com mensagem em portugues,
// em vez de virar 1 em silencio ou vazar erro tecnico do banco
// (bateria 15/12/2026: qty "abc"/1.5 no pedido real).
export const PRODUCT_QTY_ERROR =
  'Quantidade inválida: escolha de 1 a 10 por item e tente de novo.';
export function validProductQty(value) {
  if (value === undefined || value === null) return 1;
  const qty = typeof value === 'string' && /^\d+$/.test(value.trim())
    ? Number(value.trim()) : value;
  return Number.isInteger(qty) && qty >= 1 && qty <= 10 ? qty : null;
}
export function productQtyError(rawItems) {
  return (Array.isArray(rawItems) ? rawItems : [])
    .some(raw => validProductQty(raw?.qty) === null)
    ? PRODUCT_QTY_ERROR : '';
}

// Limite de midia por produto (pedido do Lucas, 14/12/2026): ate 5 fotos
// e 1 video. A primeira foto e a capa do catalogo. Passar do limite e
// barrado aqui no nucleo, nao so na tela.
export const MAX_PRODUCT_PHOTOS = 5;
export const MAX_PRODUCT_VIDEOS = 1;

// Video do produto: link https (arquivo de video ou pagina do video) ou,
// na demonstracao local, upload pequeno em data:video. Sem autoplay com
// som em lugar nenhum: o detalhe so toca quando a pessoa aperta.
export function isSafeVideo(value) {
  const v = String(value || '').trim();
  if (!v) return true;
  if (v.length > 12_000_000) return false;
  return /^data:video\/(mp4|webm|quicktime);base64,[a-z0-9+/=\s]+$/i.test(v)
    || /^https:\/\/[^\s"'<>]+$/i.test(v);
}

function sanitizeProduct(item) {
  const name = String(item.name || '').trim();
  if (name.length < 2) throw new Error('NOME_INVALIDO');
  const priceCents = Math.round(Number(item.priceCents));
  if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 100_000_000) {
    throw new Error('PRECO_INVALIDO');
  }
  const photoUrl = String(item.photoUrl || '').trim();
  if (!isSafeImage(photoUrl)) throw new Error('IMAGEM_INVALIDA');
  const rawPhotos = Array.isArray(item.photos)
    ? item.photos.map(x => String(x).trim()).filter(Boolean)
    : (photoUrl ? [photoUrl] : []);
  if (rawPhotos.length > MAX_PRODUCT_PHOTOS) throw new Error('LIMITE_FOTOS');
  if (rawPhotos.some(x => !isSafeImage(x))) throw new Error('IMAGEM_INVALIDA');
  const photos = rawPhotos;
  const rawVideos = Array.isArray(item.videos)
    ? item.videos.map(x => String(x).trim()).filter(Boolean)
    : (item.videoUrl ? [String(item.videoUrl).trim()] : []);
  if (rawVideos.length > MAX_PRODUCT_VIDEOS) throw new Error('LIMITE_VIDEO');
  const videoUrl = rawVideos[0] || '';
  if (!isSafeVideo(videoUrl)) throw new Error('VIDEO_INVALIDO');
  return {
    name: name.slice(0, 100),
    priceCents,
    category: String(item.category || '').trim().slice(0, 60),
    description: String(item.description || '').trim().slice(0, 900),
    colors: Array.isArray(item.colors)
      ? item.colors.map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 8) : [],
    sizes: Array.isArray(item.sizes)
      ? item.sizes.map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 12) : [],
    photoUrl: photos[0] || '',
    photos,
    videoUrl,
    available: item.available !== false,
    featured: Boolean(item.featured),
  };
}

function publicProduct(p) {
  return {
    id: p.id, name: p.name, priceCents: p.priceCents,
    priceLabel: priceLabelFromCents(p.priceCents),
    category: p.category || '', description: p.description || '',
    colors: p.colors || [], sizes: p.sizes || [],
    photoUrl: (p.photos || [])[0] || p.photoUrl || '',
    photos: (p.photos && p.photos.length ? p.photos : (p.photoUrl ? [p.photoUrl] : []))
      .slice(0, MAX_PRODUCT_PHOTOS),
    videoUrl: isSafeVideo(p.videoUrl) ? (p.videoUrl || '') : '',
    available: p.available !== false, featured: Boolean(p.featured),
  };
}

// Itens de produto validados contra o cadastro publico DAQUELA empresa:
// produto de outra empresa nao existe aqui, esgotado nao entra, tamanho
// invalido cai no primeiro tamanho cadastrado e o preco vem sempre do
// cadastro, nunca da tela. Linhas repetidas (mesmo produto e tamanho)
// somam a quantidade, com teto de 10 por linha.
export function validateProductItems(pub, rawItems) {
  const byKey = new Map();
  for (const raw of Array.isArray(rawItems) ? rawItems : []) {
    const product = (pub.products || []).find(p => p.id === raw?.productId);
    if (!product || !product.available) continue;
    const qty = Math.max(1, Math.min(10, parseInt(raw.qty, 10) || 1));
    const size = product.sizes.length
      ? (product.sizes.includes(raw.size) ? raw.size : product.sizes[0]) : '';
    const key = `${product.id}|${size}`;
    const found = byKey.get(key);
    if (found) found.qty = Math.min(10, found.qty + qty);
    else byKey.set(key, {
      productId: product.id, name: product.name, size, qty,
      priceCents: product.priceCents, subtotalCents: 0,
    });
  }
  const items = [...byKey.values()];
  let totalCents = 0;
  for (const item of items) {
    item.subtotalCents = item.priceCents * item.qty;
    totalCents += item.subtotalCents;
  }
  // Item "Consultar valor" (preco zero) nunca vira R$ 0,00: total so
  // com itens a consultar e "Consultar valor"; misto e parcial
  // (auditoria UX 20/12/2026, G2).
  const hasUnpricedItems = items.some(i => !(i.priceCents > 0));
  return { items, totalCents, hasUnpricedItems,
    totalLabel: !hasUnpricedItems ? formatBRL(totalCents)
      : totalCents > 0 ? `${formatBRL(totalCents)} + itens a consultar`
        : 'Consultar valor' };
}

// Recomendacoes do detalhe, sempre ate 6 (decisao do Lucas em 14/12/2026):
// primeiro a mesma colecao (nome em comum, ex.: Conjunto Duda Branco e
// Conjunto Duda Preto; Camisa Summer Rosa e Short Summer Rosa), depois a
// mesma categoria e, para nunca ficar vazio, outros produtos da loja ate
// completar o limite. Disponivel vem antes de esgotado em cada grupo.
// So produtos da propria empresa (pub ja e dela), nunca o proprio produto.
const RELATED_STOPWORDS = new Set(['para', 'com', 'sem', 'demonstração', 'demonstracao',
  'branco', 'branca', 'preto', 'preta', 'rosa', 'azul', 'verde', 'vermelho', 'vermelha',
  'marrom', 'bordo', 'bordô', 'bebe', 'bebê', 'marinho', 'off', 'white', 'longa', 'longo',
  'cropped', 'conjunto', 'vestido', 'camisa', 'short', 'saia', 'tube']);
function nameTokens(name) {
  return String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/).filter(t => t.length >= 4 && !RELATED_STOPWORDS.has(t));
}
export function relatedProducts(pub, productId, limit = 6) {
  const base = (pub.products || []).find(p => p.id === productId);
  if (!base) return [];
  const baseTokens = new Set(nameTokens(base.name));
  return (pub.products || [])
    .filter(p => p.id !== base.id)
    .map(p => {
      const shared = nameTokens(p.name).filter(t => baseTokens.has(t)).length;
      const sameCategory = !!(base.category && p.category === base.category);
      // Grupo: 0 mesma colecao, 1 mesma categoria, 2 outros da loja.
      const tier = shared > 0 ? 0 : (sameCategory ? 1 : 2);
      const score = shared * 3 + (sameCategory ? 2 : 0) + (p.featured ? 0.5 : 0);
      return { p, score, shared, sameCategory, tier };
    })
    .sort((a, b) => (b.p.available - a.p.available) || (a.tier - b.tier)
      || (b.score - a.score)
      || a.p.name.localeCompare(b.p.name))
    .slice(0, Math.max(0, limit))
    .map(x => ({ ...x.p, sameCollection: x.shared > 0, sameCategory: x.sameCategory }));
}

// Preco do servico em centavos quando o rotulo e um valor de verdade
// ("R$ 50,00"). "Consultar valor" retorna null: total nao e inventado.
export function parsePriceLabelCents(label) {
  const text = String(label || '').trim();
  if (/a\s+partir|consultar/i.test(text)) return null;
  const m = /^R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?$/.exec(text);
  if (!m) return null;
  const cents = parseInt(m[1].replace(/\./g, ''), 10) * 100 + parseInt(m[2] || '0', 10);
  return Number.isSafeInteger(cents) && cents >= 0 && cents <= MAX_PRICE_CENTS
    ? cents : null;
}

// Fonte unica de preco (16/12/2026): priceCents manda; priceLabel e
// sempre derivado. null/zero = Consultar valor. priceFrom = "a partir
// de": mostra o piso, mas nao fecha total nem base de desconto.
export function priceLabelFromCents(cents, priceFrom = false) {
  const v = Number(cents);
  if (!Number.isInteger(v) || v <= 0 || v > MAX_PRICE_CENTS) return 'Consultar valor';
  return `${priceFrom ? 'A partir de ' : ''}${formatBRL(v)}`;
}
export function normalizePriceFields(item = {}) {
  let cents = null; let from = item.priceFrom === true;
  const hasInput = item.priceInput !== undefined && item.priceInput !== null
    && String(item.priceInput).trim() !== '';
  if (hasInput || item.priceInput === '') {
    const raw = String(item.priceInput ?? '').trim();
    if (!raw || /^consultar(\s+valor)?$/i.test(raw)) { cents = null; from = false; }
    else {
      const m = /^a\s+partir\s+de\s+(.+)$/i.exec(raw);
      from = !!m;
      cents = parsePriceInputCents(m ? m[1] : raw);
      if (cents === null) throw new Error('PRECO_INVALIDO');
      if (cents === 0) { cents = null; from = false; }
    }
  } else if (item.priceCents !== undefined && item.priceCents !== null) {
    cents = Number(item.priceCents);
    if (!Number.isInteger(cents) || cents < 0 || cents > MAX_PRICE_CENTS) {
      throw new Error('PRECO_INVALIDO');
    }
    if (cents === 0) { cents = null; from = false; }
  } else if (item.priceLabel !== undefined) {
    const raw = String(item.priceLabel || '').trim();
    if (!raw || /consultar/i.test(raw)) { cents = null; from = false; }
    else {
      const m = /^a\s+partir\s+de\s+(R\$\s*\d{1,3}(?:\.\d{3})*(?:,\d{2})?|R\$\s*\d+(?:[.,]\d{2})?)/i.exec(raw);
      if (m) { cents = parsePriceInputCents(m[1]); from = true; }
      else cents = parsePriceLabelCents(raw);
      if (cents === null || cents === 0) {
        // Rotulo livre antigo nao vira preco: sem numero fechado, consultar.
        if (/R\$/.test(raw) && !m) throw new Error('PRECO_INVALIDO');
        cents = null; from = false;
      }
    }
  }
  return { priceCents: cents, priceFrom: cents ? from : false,
    priceLabel: priceLabelFromCents(cents, from),
    priceInput: cents ? `${from ? 'A partir de ' : ''}${formatBRL(cents)}` : '' };
}
// Preco fechado utilizavel em total/promo; "a partir de" retorna null.
export function closedPriceCents(item) {
  if (!item || item.priceFrom) return null;
  const cents = item.priceCents !== undefined && item.priceCents !== null
    ? Number(item.priceCents) : parsePriceLabelCents(item.priceLabel);
  return Number.isInteger(cents) && cents > 0 && cents <= MAX_PRICE_CENTS ? cents : null;
}

// Produtos opcionais escolhidos junto do agendamento (empresa de agenda
// com produtos cadastrados). Mesma validacao do catalogo; sem produto
// escolhido, lista vazia e total zero, fluxo igual ao de sempre.
export function buildBookingExtras(pub, rawItems) {
  return validateProductItems(pub, rawItems);
}

// Resumo do pedido do catalogo: valida cada item contra os produtos
// publicos daquela empresa (esgotado nao entra, preco vem do cadastro,
// nunca da tela) e monta o texto/link do WhatsApp da loja.
export function buildCatalogOrder(pub, cartItems, promo = null, fulfillment = null) {
  if (Array.isArray(cartItems) && cartItems.length > 50) {
    return {
      ok: false, reason: 'carrinho_grande',
      error: 'Carrinho muito grande. Finalize em pedidos menores.', items: [],
      subtotalCents: 0, discountCents: 0, totalCents: 0, promo: null,
    };
  }
  const qtyError = productQtyError(cartItems);
  if (qtyError) {
    return {
      ok: false, reason: 'quantidade_invalida', error: qtyError, items: [],
      subtotalCents: 0, discountCents: 0, totalCents: 0, promo: null,
    };
  }
  const { items, totalCents: subtotalCents } = validateProductItems(pub, cartItems);
  if (items.length > 30
      || items.reduce((n, i) => n + i.qty, 0) > 100) {
    return {
      ok: false, reason: 'carrinho_grande',
      error: 'Carrinho muito grande. Finalize em pedidos menores.', items: [],
      subtotalCents: 0, discountCents: 0, totalCents: 0, promo: null,
    };
  }
  if (!items.length) {
    return {
      ok: false, error: 'Carrinho vazio ou só com itens esgotados.', items,
      subtotalCents: 0, discountCents: 0, totalCents: 0, promo: null,
    };
  }
  // Desconto ja validado e calculado no nucleo (previewCatalogOrder):
  // aqui so entra o valor final, nunca desconto vindo da tela.
  const discountCents = promo
    ? Math.max(0, Math.min(subtotalCents, Math.round(promo.discountCents) || 0)) : 0;
  const productsTotalCents = subtotalCents - discountCents;
  // Retirada/entrega (17/12/2026): so existe escolha se a loja
  // configurou. Sem configuracao, fulfillment vazio e total de sempre
  // (combinar pelo WhatsApp). Entrega soma o frete fixo da loja, ou
  // gratis acima do minimo; endereco invalido barra aqui no nucleo.
  const deliveryCfg = deliveryConfigOf(pub);
  const fulfillmentType = ['retirada', 'entrega'].includes(fulfillment?.type)
    ? fulfillment.type : '';
  let deliveryFeeCents = 0;
  let deliveryAddress = null;
  let freeShipping = false;
  if (fulfillmentType === 'entrega') {
    if (!deliveryCfg.deliveryEnabled) {
      return { ok: false, reason: 'entrega_indisponivel',
        error: 'Esta loja ainda não configurou entrega. Combine pelo WhatsApp.',
        items, subtotalCents, discountCents, totalCents: productsTotalCents,
        deliveryFeeCents: 0, fulfillmentType, promo: null };
    }
    const check = validateDeliveryAddress(fulfillment.address || {});
    if (!check.ok) {
      return { ok: false, reason: 'endereco_invalido', field: check.field,
        error: check.error, items, subtotalCents, discountCents,
        totalCents: productsTotalCents, deliveryFeeCents: 0,
        fulfillmentType, promo: null };
    }
    deliveryAddress = check.address;
    const quote = deliveryQuote(pub, productsTotalCents);
    deliveryFeeCents = quote.feeCents || 0;
    freeShipping = quote.freeShipping || deliveryFeeCents === 0;
  }
  if (fulfillmentType === 'retirada' && deliveryCfg.deliveryEnabled
      && !deliveryCfg.pickupEnabled) {
    return { ok: false, reason: 'retirada_indisponivel',
      error: 'Esta loja só entrega. Informe o endereço para continuar.',
      items, subtotalCents, discountCents, totalCents: productsTotalCents,
      deliveryFeeCents: 0, fulfillmentType, promo: null };
  }
  const totalCents = productsTotalCents + deliveryFeeCents;
  // Item "Consultar valor" (preco zero) nunca vira R$ 0,00 no WhatsApp:
  // o dono recebe "a consultar" e o total vira parcial (auditoria UX
  // 20/12/2026, item G2; as lojas de captura sao quase so consultar).
  const hasUnpricedItems = items.some(i => !(i.priceCents > 0));
  const lines = items.map(i =>
    `- ${i.qty}x ${oneLine(i.name)}${i.size ? ` (tamanho ${oneLine(i.size)})` : ''} · ${i.priceCents > 0 ? formatBRL(i.subtotalCents) : 'a consultar'}`);
  if (promo && discountCents > 0) {
    lines.push(`Subtotal: ${formatBRL(subtotalCents)}`);
    lines.push(`Código promocional ${oneLine(promo.code)}: -${formatBRL(discountCents)}`);
  } else if (promo) {
    lines.push(`Código promocional ${oneLine(promo.code)} aplicado.`);
  }
  if (fulfillmentType === 'entrega') {
    lines.push(`Entrega para: ${oneLine(deliveryAddress.name)}`
      + ` · WhatsApp ${oneLine(deliveryAddress.phone)}`);
    for (const line of formatDeliveryAddress(deliveryAddress)) {
      lines.push(oneLine(line));
    }
    if (deliveryCfg.deliveryEstimateText) {
      lines.push(`Prazo: ${oneLine(deliveryCfg.deliveryEstimateText)}`);
    }
    lines.push(deliveryFeeCents > 0
      ? `Frete: ${formatBRL(deliveryFeeCents)}` : 'Frete: grátis');
  } else if (fulfillmentType === 'retirada') {
    lines.push('Retirada na loja'
      + (deliveryCfg.pickupInfoText
        ? `: ${oneLine(deliveryCfg.pickupInfoText)}` : ''));
  }
  const totalLine = !hasUnpricedItems
    ? `Total: ${formatBRL(totalCents)}`
    : totalCents > 0
      ? `Total parcial: ${formatBRL(totalCents)} + itens a consultar`
      : 'Total: a consultar';
  const text = [`Olá, ${oneLine(pub.name)}! Quero fazer um pedido pelo catálogo:`, ...lines,
    totalLine].join('\n');
  const digits = normalizeWhatsAppDigits(pub.whatsapp);
  const whatsappUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
  return {
    ok: true, items, subtotalCents, discountCents, totalCents,
    productsTotalCents, deliveryFeeCents, freeShipping,
    fulfillmentType, deliveryAddress,
    deliveryEstimateText: fulfillmentType === 'entrega'
      ? deliveryCfg.deliveryEstimateText : '',
    subtotalLabel: formatBRL(subtotalCents),
    discountLabel: formatBRL(discountCents),
    deliveryFeeLabel: deliveryFeeCents > 0
      ? formatBRL(deliveryFeeCents) : 'Grátis',
    totalLabel: formatBRL(totalCents), text, whatsappUrl,
    hasUnpricedItems,
    promo: promo ? { ...promo, discountCents } : null,
  };
}

// ---------- Codigos promocionais (pedido do Lucas, 14/12/2026) ----------
// O dono cria codigos na aba Codigos (ex.: MARIA10 para uma influenciadora,
// ou codigo relampago da propria loja), com desconto em % ou em R$ que ELE
// determina, validade e limite de usos opcionais. Cada uso fica registrado
// (pedido do catalogo ou agendamento), entao o painel mostra quantas vezes
// o codigo vendeu, quanto vendeu e quanto de desconto foi concedido: e o
// calculo do ganho do influenciador. Regras aqui no nucleo, nao so na tela:
// codigo unico por empresa e so vale nela, cliente nao cria/edita codigo,
// desconto calculado dos precos cadastrados (nunca de valor da tela) e
// total nunca fica negativo.
export function normalizePromoCode(value) {
  const code = String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9][A-Z0-9_-]{1,29}$/.test(code) ? code : null;
}

export const PROMO_GENERIC_ERROR =
  'Esse código não está disponível nesta empresa. Confira se digitou certo.';
export const PROMO_RATE_ERROR =
  'Muitas tentativas de código em pouco tempo. Espere alguns minutos e tente de novo.';
const WEAK_PROMO_CODES = new Set([
  'DEMO10', 'PROMO10', 'DESCONTO10', 'BEMVINDO10', 'PRIMEIRA10',
  'TESTE10', 'CODIGO10', 'LOJA10',
]);
export function isStrongPromoCode(code) {
  return typeof code === 'string' && code.length >= 6
    && /[A-Z]/.test(code) && /[0-9]/.test(code)
    && !WEAK_PROMO_CODES.has(code);
}
function promoCollections(db) {
  db.promoCodes = Array.isArray(db.promoCodes) ? db.promoCodes : [];
  db.promoUses = Array.isArray(db.promoUses) ? db.promoUses : [];
  db.promoAttempts = Array.isArray(db.promoAttempts) ? db.promoAttempts : [];
  db.orders = Array.isArray(db.orders) ? db.orders : [];
  return db;
}
// Freio da previa no nucleo/demo, espelho do banco: 20 falhas em 15 min
// por identificador e 200 na empresa. Identificador e hash simples da
// conta/token/chave de tentativa, nunca IP nem codigo tentado.
function promoAttemptKey(shopId, context = {}) {
  const raw = context.customerAccountId
    ? `conta:${context.customerAccountId}`
    : context.customerToken ? `token:${context.customerToken}`
      : `tentativa:${context.attemptKey || 'anonimo'}`;
  let h = 0x811c9dc5;
  const text = `${shopId}|${raw}`;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
function promoRateLimited(db, shopId, key, now) {
  const since = now.getTime() - 15 * 60 * 1000;
  const recent = db.promoAttempts.filter(a => a.shopId === shopId
    && Date.parse(a.createdAt) > since);
  return recent.filter(a => a.identifierHash === key).length >= 20
    || recent.length >= 200;
}

function promoUsesOf(db, promoId) {
  return promoCollections(db).promoUses.filter(u => u.promoId === promoId);
}

// O que o cliente pode ver do codigo aplicado: nunca o nome do dono do
// codigo (influenciador) nem as estatisticas, que sao do painel.
function publicPromo(promo) {
  return {
    code: promo.code,
    discountType: promo.discountType,
    discountPercent: promo.discountType === 'percent' ? promo.discountPercent : null,
    discountAmountCents: promo.discountType === 'fixed' ? promo.discountAmountCents : null,
    expiresAt: promo.expiresAt || null,
    onePerCustomer: promo.onePerCustomer === true,
    firstPurchase: promo.firstPurchase === true,
  };
}

export function computePromoDiscount(promo, baseCents) {
  const base = Math.max(0, Math.round(Number(baseCents) || 0));
  if (!promo || base <= 0) return 0;
  const raw = promo.discountType === 'percent'
    ? Math.round(base * (Number(promo.discountPercent) || 0) / 100)
    : Math.round(Number(promo.discountAmountCents) || 0);
  return Math.max(0, Math.min(base, raw)); // total nunca negativo
}

// A conta de cliente da sessao, ou null. Token forjado/expirado/de outro
// papel nao vira cliente: codigo restrito trata como deslogado.
function customerAccountFromToken(db, token) {
  if (!token) return null;
  try { return requireCustomer(db, token).account; } catch { return null; }
}

// Ja comprou/agendou antes naquela empresa? Pedido registrado ou
// agendamento nao cancelado vinculado a conta contam como compra.
function customerHasPurchase(db, shopId, accountId) {
  promoCollections(db);
  return db.orders.some(o => o.shopId === shopId && o.customerAccountId === accountId)
    || db.appointments.some(a => a.shopId === shopId
      && a.customerAccountId === accountId && a.status !== 'cancelado');
}

// Valida o codigo NAQUELA empresa: existe, ativo, dentro da validade e
// abaixo do limite de usos. Codigo de outra empresa nao existe aqui.
// Codigo restrito (um uso por cliente e/ou so primeira compra, pedido do
// Lucas em 14/12/2026) so vale com a conta de cliente logada e vinculada:
// deslogado, quem ja usou e quem ja comprou sao recusados com mensagem
// clara. Uso em uma empresa nao bloqueia o mesmo codigo em outra.
export function validatePromoCode(db, shopId, rawCode, now = new Date(), { customerToken = null, customerAccountId = null } = {}) {
  promoCollections(db);
  const code = normalizePromoCode(rawCode);
  const account = customerAccountId
    ? customerAccounts(db).find(a => a.id === customerAccountId) || null
    : customerAccountFromToken(db, customerToken);
  const generic = reason => ({
    ok: false, reason: account ? reason : 'codigo_indisponivel',
    error: PROMO_GENERIC_ERROR,
  });
  if (!code) return generic('invalido');
  const promo = db.promoCodes.find(p => p.shopId === shopId && p.code === code);
  if (!promo) return generic('nao_encontrado');
  if (promo.active === false) {
    return account
      ? { ok: false, reason: 'inativo', error: 'Esse código está desativado no momento.' }
      : generic('inativo');
  }
  const today = now.toISOString().slice(0, 10);
  if (promo.expiresAt && promo.expiresAt < today) {
    return account
      ? { ok: false, reason: 'expirado', error: 'Esse código já venceu.' }
      : generic('expirado');
  }
  if (promo.usageLimit != null && promoUsesOf(db, promo.id).length >= promo.usageLimit) {
    return account
      ? { ok: false, reason: 'esgotado', error: 'Esse código já atingiu o limite de usos.' }
      : generic('esgotado');
  }
  if (promo.onePerCustomer === true || promo.firstPurchase === true) {
    if (!account) return generic('precisa_entrar');
    if (promo.onePerCustomer === true && db.promoUses.some(u =>
      u.shopId === shopId && u.promoId === promo.id
      && u.customerAccountId === account.id)) {
      return { ok: false, reason: 'ja_usou', error: 'Você já usou este código.' };
    }
    if (promo.firstPurchase === true
      && customerHasPurchase(db, shopId, account.id)) {
      return {
        ok: false, reason: 'nao_primeira_compra',
        error: 'Esse código é só para a primeira compra nesta empresa.',
      };
    }
  }
  return { ok: true, promo, code };
}

// Aplica o codigo sobre uma base JA calculada dos precos cadastrados.
// Retorna o desconto do nucleo; valor forjado da tela nao entra aqui
// porque quem chama monta a base do cadastro (produtos/servico).
function applyPromo(db, shopId, rawCode, baseCents, now = new Date(), context = {}) {
  promoCollections(db);
  const base = Math.max(0, Math.round(Number(baseCents) || 0));
  if (!String(rawCode ?? '').trim()) {
    return { ok: true, promo: null, baseCents: base, discountCents: 0, finalCents: base };
  }
  const attemptKey = promoAttemptKey(shopId, context);
  if (context.preview === true
      && promoRateLimited(db, shopId, attemptKey, now)) {
    return { ok: false, reason: 'muitas_tentativas', error: PROMO_RATE_ERROR };
  }
  const checked = validatePromoCode(db, shopId, rawCode, now, context);
  if (!checked.ok) {
    if (context.preview === true) {
      db.promoAttempts = db.promoAttempts.filter(a =>
        Date.parse(a.createdAt) > now.getTime() - 24 * 60 * 60 * 1000);
      db.promoAttempts.push({
        shopId, identifierHash: attemptKey, createdAt: now.toISOString(),
      });
    }
    return checked;
  }
  if (context.preview === true) {
    db.promoAttempts = db.promoAttempts.filter(a =>
      !(a.shopId === shopId && a.identifierHash === attemptKey));
  }
  const discountCents = computePromoDiscount(checked.promo, base);
  return {
    ok: true,
    promo: { ...publicPromo(checked.promo), discountCents },
    promoRecord: checked.promo,
    baseCents: base,
    discountCents,
    finalCents: base - discountCents,
  };
}

// Registra o uso do codigo (o "contabilizou" do influenciador) e
// incrementa o contador do codigo. Snapshot do texto/dono: mesmo se o
// dono editar ou excluir o codigo depois, o historico fica.
function recordPromoUse(db, {
  promo, shopId, kind, refId = '', customerName = '', customerPhone = '',
  customerAccountId = null, subtotalCents, discountCents, finalCents,
  now = new Date(),
}) {
  promoCollections(db);
  const use = {
    id: uid('puse'), shopId, promoId: promo.id, code: promo.code,
    ownerName: promo.ownerName || '', kind, refId,
    customerName: String(customerName || '').slice(0, 80),
    customerPhone: String(customerPhone || '').slice(0, 30),
    customerAccountId: customerAccountId || null,
    subtotalCents: Math.max(0, Math.round(subtotalCents) || 0),
    discountCents: Math.max(0, Math.round(discountCents) || 0),
    finalCents: Math.max(0, Math.round(finalCents) || 0),
    createdAt: now.toISOString(),
  };
  db.promoUses.push(use);
  promo.usesCount = promoUsesOf(db, promo.id).length;
  return use;
}

// Cadastro do cliente naquela empresa, vinculado a conta dele (mesma
// regra do agendamento): reaproveita cadastro antigo sem conta pelo
// telefone; cadastro ligado a OUTRA conta nunca e tomado.
function linkClientToAccount(db, shopId, account) {
  const phoneDigits = account.phone.replace(/\D/g, '');
  let client = db.clients.find(c => c.shopId === shopId && c.customerAccountId === account.id)
    || db.clients.find(c => c.shopId === shopId && !c.customerAccountId
      && String(c.phone || '').replace(/\D/g, '') === phoneDigits);
  if (!client) {
    client = { id: uid('cli'), shopId, name: account.name, phone: account.phone, notes: '' };
    db.clients.push(client);
  }
  client.name = account.name;
  client.phone = account.phone;
  client.customerAccountId = account.id;
  return client;
}

// Previa do pedido do catalogo com codigo: valida e calcula o desconto
// dos precos cadastrados, SEM registrar uso (so aplicar nao consome).
// Codigo restrito exige a sessao do cliente (customerToken) ja na previa.
export function previewCatalogOrder(db, shopId, cartItems, promoCode = '', now = new Date(), { customerToken = null, attemptKey = null, fulfillment = null } = {}) {
  let pub;
  try { pub = publicShop(db, shopId); }
  catch { return { ok: false, error: 'Empresa não encontrada ou indisponível.', items: [], totalCents: 0 }; }
  const plain = buildCatalogOrder(pub, cartItems, null, fulfillment);
  if (!plain.ok || !String(promoCode ?? '').trim()) return { ...plain, promoError: '' };
  const applied = applyPromo(db, shopId, promoCode, plain.subtotalCents, now,
    { customerToken, attemptKey, preview: true });
  if (!applied.ok) {
    return { ...plain, promo: null, promoError: applied.error, promoReason: applied.reason };
  }
  return { ...buildCatalogOrder(pub, cartItems, applied.promo, fulfillment), promoError: '' };
}

// Chave de idempotencia da finalizacao: mesma empresa + mesma
// identidade (conta logada, ou nome/telefone informados) + mesmo
// carrinho + mesmo codigo = mesma tentativa. Guardada como hash no
// pedido, sem expor nome/telefone de novo. No banco real (sexta), a
// chave nasce por tentativa no aparelho e o servidor barra a repetida;
// aqui a regra ja vale no nucleo da demonstracao.
function orderIdempotencyKey(shopId, cartItems, promoCode, identity) {
  const byKey = new Map();
  for (const raw of Array.isArray(cartItems) ? cartItems : []) {
    const key = `${String(raw?.productId || '')}|${String(raw?.size || '')}`;
    const qty = Math.max(1, Math.min(10, parseInt(raw?.qty, 10) || 1));
    byKey.set(key, Math.min(10, (byKey.get(key) || 0) + qty));
  }
  const cartPart = [...byKey.entries()].sort().map(([k, q]) => `${k}x${q}`).join(',');
  const codePart = normalizePromoCode(promoCode) || String(promoCode || '').trim().toUpperCase();
  const raw = `${shopId}|${identity}|${cartPart}|${codePart}`;
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < raw.length; i++) {
    h1 = Math.imul(h1 ^ raw.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + raw.charCodeAt(i), 31) >>> 0;
  }
  return `idem_${h1.toString(16)}_${h2.toString(16)}`;
}

// Finalizar o pedido do catalogo: revalida tudo no nucleo, registra o
// pedido e, se houver codigo valido, o uso dele (contador + estatisticas).
// Codigo que venceu/esgotou entre aplicar e finalizar barra com mensagem
// clara, sem registrar nada. Na demonstracao o registro acontece ao tocar
// em finalizar pelo WhatsApp; confirmacao de pagamento e da versao real.
// Idempotencia (auditoria 15/12/2026): finalizacao identica repetida em
// ate 5 minutos retorna o pedido ja criado (duplicate: true), sem criar
// segundo pedido nem consumir o codigo de novo, mesmo que o codigo tenha
// esgotado com o primeiro uso. Passada a janela, e compra nova.
export function finalizeCatalogOrder(db, shopId, cartItems, promoCode = '', {
  customerName = '', customerPhone = '', customerToken = null,
  fulfillment = null,
} = {}, now = new Date()) {
  const qtyError = productQtyError(cartItems);
  if (qtyError) {
    return { ok: false, reason: 'quantidade_invalida', error: qtyError, items: [] };
  }
  promoCollections(db);
  // Logado, o pedido fica vinculado a conta (perfil "Meus pedidos" e
  // painel do dono com nome/telefone da conta, nunca de campo da tela).
  // Deslogado compra como sempre, exceto codigo restrito (barrado abaixo).
  const account = customerAccountFromToken(db, customerToken);
  const identity = account
    ? `conta:${account.id}`
    : `anon:${String(customerName || '').trim().toLowerCase()}|${String(customerPhone || '').replace(/\D/g, '')}`;
  const fulfillmentPart = fulfillment?.type === 'entrega'
    ? `entrega:${String(fulfillment.address?.cep || '').replace(/\D/g, '')}`
      + `:${String(fulfillment.address?.number || '').trim().toLowerCase()}`
    : (fulfillment?.type || '');
  const idempotencyKey = orderIdempotencyKey(
    shopId, cartItems, promoCode, `${identity}|${fulfillmentPart}`);
  const duplicateWindow = account
    ? ORDER_IDEMPOTENCY_WINDOW_MS : 15 * 60 * 1000;
  const existing = db.orders.find(o => o.shopId === shopId
    && o.idempotencyKey === idempotencyKey
    && Math.abs(now.getTime() - Date.parse(o.createdAt)) <= duplicateWindow);
  if (existing) {
    // Mesma tentativa: devolve o pedido existente com o mesmo resumo e
    // link de WhatsApp, sem registrar nada de novo.
    let rebuilt = null;
    try {
      const pub = publicShop(db, shopId);
      rebuilt = buildCatalogOrder(pub, cartItems, existing.promoCode
        ? { code: existing.promoCode, discountCents: existing.discountCents } : null,
        { type: existing.fulfillmentType || '',
          address: existing.deliveryAddress || null });
    } catch { rebuilt = null; }
    if (rebuilt?.ok) return { ...rebuilt, orderId: existing.id, duplicate: true };
    return {
      ok: true, duplicate: true, orderId: existing.id, items: existing.items,
      subtotalCents: existing.subtotalCents, discountCents: existing.discountCents,
      totalCents: existing.totalCents, promo: null, text: '', whatsappUrl: null,
    };
  }
  // Anonimo se identifica e tem freio mais curto; logado usa a conta.
  // A tela real ja exige conta, isto fecha a chamada direta/demo.
  const anonName = String(customerName
    || (fulfillment?.type === 'entrega' ? fulfillment.address?.name : '')
    || '').trim();
  const anonPhoneDigits = String(customerPhone
    || (fulfillment?.type === 'entrega' ? fulfillment.address?.phone : '')
    || '').replace(/\D/g, '');
  if (!account && (anonName.length < 2
      || !/^[0-9]{10,13}$/.test(anonPhoneDigits))) {
    // Codigo restrito continua recusando generico antes da identidade,
    // para nao revelar que ele existe.
    const promoCheck = String(promoCode ?? '').trim()
      ? validatePromoCode(db, shopId, promoCode, now, { customerToken }) : null;
    if (promoCheck && !promoCheck.ok) {
      return { ok: false, error: promoCheck.error, reason: promoCheck.reason, items: [] };
    }
    return {
      ok: false, reason: 'identificacao',
      error: 'Informe seu nome e um WhatsApp válido para finalizar o pedido.',
      items: [],
    };
  }
  const recentOrders = db.orders.filter(o => o.shopId === shopId
    && Date.parse(o.createdAt) > now.getTime() - 60 * 60 * 1000);
  const rateLimited = account
    ? recentOrders.filter(o => o.customerAccountId === account.id).length >= 10
    : recentOrders.filter(o => !o.customerAccountId
        && String(o.customerPhone || '').replace(/\D/g, '') === anonPhoneDigits).length >= 3
      || recentOrders.filter(o => !o.customerAccountId).length >= 30;
  if (rateLimited) {
    return {
      ok: false, reason: 'muitos_pedidos',
      error: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde.',
      items: [],
    };
  }
  const order = previewCatalogOrder(db, shopId, cartItems, promoCode, now, { customerToken, fulfillment });
  if (!order.ok) return order;
  if (order.promoError) {
    return { ok: false, error: order.promoError, reason: order.promoReason, items: order.items };
  }
  if (account) linkClientToAccount(db, shopId, account);
  const record = {
    id: uid('ord'), shopId, items: order.items, idempotencyKey,
    subtotalCents: order.subtotalCents, discountCents: order.discountCents,
    totalCents: order.totalCents, promoCode: order.promo?.code || '',
    // Snapshot da entrega: tipo, frete cobrado e endereco de quem
    // recebe. Endereco so sai para dono da empresa e o proprio cliente
    // (publicOrder/customerOrders/adminOrders, RLS no banco real).
    fulfillmentType: order.fulfillmentType || '',
    deliveryFeeCents: order.deliveryFeeCents || 0,
    deliveryAddress: order.deliveryAddress || null,
    deliveryEstimateText: order.deliveryEstimateText || '',
    customerAccountId: account?.id || null,
    customerName: String(order.deliveryAddress?.name
      ?? account?.name ?? customerName ?? '').slice(0, 80),
    customerPhone: String(order.deliveryAddress?.phone
      ?? account?.phone ?? customerPhone ?? '').slice(0, 30),
    // Snapshot mascarado para conferir identidade na retirada; o CPF
    // completo nunca entra no pedido nem no painel comum.
    customerCpfMasked: maskCpf(account?.cpf),
    status: 'recebido', createdAt: now.toISOString(),
  };
  db.orders.push(record);
  if (order.promo) {
    const promo = db.promoCodes.find(p => p.shopId === shopId && p.code === order.promo.code);
    if (promo) {
      recordPromoUse(db, {
        promo, shopId, kind: 'pedido', refId: record.id,
        customerName: record.customerName, customerPhone: record.customerPhone,
        customerAccountId: record.customerAccountId,
        subtotalCents: order.subtotalCents, discountCents: order.discountCents,
        finalCents: order.productsTotalCents ?? order.totalCents, now,
      });
    }
  }
  return { ...order, orderId: record.id };
}

// Base do desconto no agendamento: servico com preco fechado entra junto
// dos produtos opcionais; servico "Consultar valor" NAO inventa preco, o
// desconto vale so sobre os produtos com preco (e a tela/WhatsApp avisam).
function bookingPromoBase(pub, serviceId, rawProducts) {
  const service = (pub.services || []).find(s => s.id === serviceId);
  const extras = buildBookingExtras(pub, rawProducts);
  const servicePriceCents = service ? closedPriceCents(service) : null;
  const baseCents = (servicePriceCents ?? 0) + extras.totalCents;
  return { service, extras, servicePriceCents, baseCents };
}

// Previa do codigo no resumo do agendamento, sem registrar uso.
export function previewBookingPromo(db, { shopId, serviceId, products, promoCode, customerToken = null, attemptKey = null } = {}, now = new Date()) {
  let pub;
  try { pub = publicShop(db, shopId); }
  catch { return { ok: false, error: 'Empresa não encontrada ou indisponível.' }; }
  if (!pub.bookingEnabled) {
    return { ok: false, reason: 'agendamento_desligado', error: 'Agendamento online desligado nesta empresa no momento.' };
  }
  if (!(pub.services || []).some(x => x.id === serviceId && x.active !== false)) {
    return { ok: false, reason: 'servico_nao_encontrado', error: 'Serviço não encontrado nesta empresa.' };
  }
  const qtyError = productQtyError(products);
  if (qtyError) return { ok: false, reason: 'quantidade_invalida', error: qtyError };
  const { extras, servicePriceCents, baseCents } = bookingPromoBase(pub, serviceId, products);
  const applied = applyPromo(db, shopId, promoCode, baseCents, now,
    { customerToken, attemptKey, preview: true });
  if (!applied.ok) return { ...applied, extras, servicePriceCents, baseCents };
  return {
    ok: true,
    promo: applied.promo
      ? {
          ...applied.promo,
          applied: baseCents > 0,
          appliesTo: servicePriceCents !== null ? 'servico_e_produtos' : 'produtos',
          note: servicePriceCents === null
            ? 'O valor do serviço é confirmado com a empresa; o desconto vale sobre os produtos com preço.'
            : '',
        }
      : null,
    extras, servicePriceCents, baseCents,
    discountCents: applied.discountCents, finalCents: applied.finalCents,
  };
}

// ---- Codigos no painel do dono (so a propria empresa, via sessao) ----
function sanitizePromoInput(item, { allowWeakCode = false } = {}) {
  const code = normalizePromoCode(item.code);
  if (!code) throw new Error('CODIGO_INVALIDO');
  if (!allowWeakCode && !isStrongPromoCode(code)) {
    throw new Error('CODIGO_FRACO');
  }
  const discountType = item.discountType === 'fixed' ? 'fixed'
    : item.discountType === 'percent' ? 'percent' : null;
  if (!discountType) throw new Error('DESCONTO_INVALIDO');
  let discountPercent = 0;
  let discountAmountCents = 0;
  if (discountType === 'percent') {
    discountPercent = Math.round((Number(item.discountPercent) || 0) * 100) / 100;
    if (!(discountPercent > 0) || discountPercent > 100) throw new Error('DESCONTO_INVALIDO');
  } else {
    discountAmountCents = Math.round(Number(item.discountAmountCents) || 0);
    if (!(discountAmountCents > 0) || discountAmountCents > 100_000_000) {
      throw new Error('DESCONTO_INVALIDO');
    }
  }
  let expiresAt = null;
  if (item.expiresAt) {
    expiresAt = String(item.expiresAt).trim();
    const parsed = new Date(`${expiresAt}T12:00:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)
      || Number.isNaN(parsed.getTime())
      || parsed.toISOString().slice(0, 10) !== expiresAt) {
      throw new Error('VALIDADE_INVALIDA');
    }
  }
  let usageLimit = null;
  if (item.usageLimit !== null && item.usageLimit !== undefined && item.usageLimit !== '') {
    usageLimit = Math.round(Number(item.usageLimit));
    if (!Number.isFinite(usageLimit) || usageLimit < 1 || usageLimit > 1_000_000) {
      throw new Error('LIMITE_INVALIDO');
    }
  }
  return {
    code,
    ownerName: String(item.ownerName || '').trim().slice(0, 60),
    discountType, discountPercent, discountAmountCents,
    expiresAt, usageLimit, active: item.active !== false,
    onePerCustomer: item.onePerCustomer === true,
    firstPurchase: item.firstPurchase === true,
  };
}

export function adminPromoCodes(db, token) {
  const s = requireSession(db, token);
  promoCollections(db);
  return db.promoCodes
    .filter(p => p.shopId === s.shopId)
    .map(promo => {
      // Mais recente primeiro; empate de milissegundo desempata pela
      // ordem de registro (o ultimo registrado e o mais recente).
      const uses = promoUsesOf(db, promo.id)
        .map((u, i) => ({ u, i }))
        .sort((x, y) => String(y.u.createdAt).localeCompare(String(x.u.createdAt)) || y.i - x.i)
        .map(x => x.u);
      return {
        ...promo,
        stats: {
          uses: uses.length,
          totalSoldCents: uses.reduce((n, u) => n + (u.finalCents || 0), 0),
          totalBeforeCents: uses.reduce((n, u) => n + (u.subtotalCents || 0), 0),
          totalDiscountCents: uses.reduce((n, u) => n + (u.discountCents || 0), 0),
          recentUses: uses.slice(0, 10).map(u => ({
            id: u.id, createdAt: u.createdAt, kind: u.kind,
            customerName: u.customerName || '',
            customerPhone: u.customerPhone || '',
            customerAccountId: u.customerAccountId || null,
            subtotalCents: u.subtotalCents || 0,
            discountCents: u.discountCents || 0,
            finalCents: u.finalCents || 0,
          })),
        },
      };
    })
    .sort((x, y) => x.code.localeCompare(y.code));
}

export function adminUpsertPromoCode(db, token, item = {}) {
  const s = requireSession(db, token); // cliente/master nao criam codigo aqui
  promoCollections(db);
  const existingForCode = item.id
    ? db.promoCodes.find(p => p.id === item.id && p.shopId === s.shopId) : null;
  const clean = sanitizePromoInput(item, {
    allowWeakCode: Boolean(existingForCode
      && existingForCode.code === normalizePromoCode(item.code)),
  });
  const duplicate = db.promoCodes.some(p => p.shopId === s.shopId
    && p.code === clean.code && p.id !== item.id);
  if (duplicate) throw new Error('CODIGO_EM_USO');
  if (item.id) {
    const existing = db.promoCodes.find(p => p.id === item.id && p.shopId === s.shopId);
    if (!existing) throw new Error('NAO_ENCONTRADO'); // codigo de outra empresa nao existe
    Object.assign(existing, clean, { updatedAt: new Date().toISOString() });
    return existing;
  }
  const promo = {
    id: uid('promo'), shopId: s.shopId, ...clean, usesCount: 0,
    createdAt: new Date().toISOString(),
  };
  db.promoCodes.push(promo);
  return promo;
}

export function adminDeletePromoCode(db, token, id) {
  const s = requireSession(db, token);
  promoCollections(db);
  const before = db.promoCodes.length;
  db.promoCodes = db.promoCodes.filter(p => !(p.id === id && p.shopId === s.shopId));
  if (db.promoCodes.length === before) throw new Error('NAO_ENCONTRADO');
  // Usos ja registrados ficam no historico (snapshot), so o codigo some.
  return { ok: true };
}

// Pedidos recebidos no painel do dono (so os da propria empresa) e
// mudanca de status: Recebido -> Preparando -> Enviado -> Entregue.
// Cliente/master nao mudam status; pedido de outra empresa nao existe.
export function adminOrders(db, token) {
  const s = requireSession(db, token);
  promoCollections(db);
  return db.orders
    .filter(o => o.shopId === s.shopId)
    .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))
    .map(publicOrder);
}

export function adminSetOrderStatus(db, token, orderId, status) {
  const s = requireSession(db, token);
  if (!ORDER_STATUSES.includes(status)) throw new Error('STATUS_INVALIDO');
  promoCollections(db);
  const order = db.orders.find(o => o.id === orderId && o.shopId === s.shopId);
  if (!order) throw new Error('NAO_ENCONTRADO');
  order.status = status;
  order.statusUpdatedAt = new Date().toISOString();
  if (status === 'enviado' && !order.shippedAt) {
    order.shippedAt = order.statusUpdatedAt;
  }
  return publicOrder(order);
}

// ---------- Painel do dono (tudo filtrado pela barbearia da sessao) ----------
export function adminList(db, token, collection) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'hours', 'blocks', 'clients', 'appointments', 'clubPlans', 'subscriptions', 'products', 'promoCodes', 'promoUses', 'orders'];
  db.products = db.products || [];
  promoCollections(db);
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const rows = db[collection].filter(item => item.shopId === s.shopId);
  return ['services','clubPlans'].includes(collection)
    ? rows.map(x => ({ ...x, ...normalizePriceFields(x) })) : rows;
}


// Clientes com conta da empresa da sessao (16/12/2026): nome, e-mail e
// telefone de quem ja agendou/pediu nesta empresa. No real a lista vem
// pronta da RPC shop_account_customers (db.accountCustomers, e-mail so
// sai do banco para dono/master); na demonstracao deriva das contas
// locais ligadas a agendamentos/pedidos/cadastro desta empresa, nunca
// de outra. Conta sem interacao com a empresa nao aparece.
export function adminAccountCustomers(db, token) {
  const s = requireSession(db, token);
  if (Array.isArray(db.accountCustomers)) {
    return db.accountCustomers.filter(c => c.shopId === s.shopId);
  }
  const byId = new Map();
  const touch = (accountId, at) => {
    if (!accountId) return;
    const cur = byId.get(accountId) || { interactions: 0, lastInteractionAt: null };
    cur.interactions += 1;
    if (at && (!cur.lastInteractionAt || at > cur.lastInteractionAt)) {
      cur.lastInteractionAt = at;
    }
    byId.set(accountId, cur);
  };
  for (const a of db.appointments || []) {
    if (a.shopId === s.shopId) touch(a.customerAccountId, a.createdAt || `${a.date}T${a.time || '00:00'}`);
  }
  for (const o of db.orders || []) {
    if (o.shopId === s.shopId) touch(o.customerAccountId, o.createdAt);
  }
  for (const c of db.clients || []) {
    if (c.shopId === s.shopId && c.customerAccountId && !byId.has(c.customerAccountId)) {
      touch(c.customerAccountId, null);
    }
  }
  for (const l of db.shopCustomerLinks || []) {
    if (l.shopId === s.shopId) touch(l.customerAccountId, l.lastSeenAt || l.createdAt);
  }
  return [...byId.entries()]
    .map(([id, info]) => {
      const account = customerAccounts(db).find(a => a.id === id);
      if (!account) return null;
      return {
        shopId: s.shopId, customerUserId: account.id,
        name: account.name || 'Cliente',
        email: account.email || '', phone: account.phone || '',
        cpfMasked: maskCpf(account.cpf),
        lastInteractionAt: info.lastInteractionAt,
        interactions: info.interactions,
      };
    })
    .filter(Boolean)
    .sort((x, y) => String(y.lastInteractionAt || '').localeCompare(String(x.lastInteractionAt || '')));
}

// Ver CPF completo (16/12/2026): tres etapas juntas. Dono logado na
// empresa do cliente, confirmacao explicita digitando CONFIRMAR e
// registro de auditoria sem o CPF. No real a RPC ainda exige duas
// etapas (AAL2) no banco; aqui a demonstracao espelha a confirmacao,
// a auditoria e o limite de 10 revelacoes por hora por conta.
export function adminRevealCustomerCpf(db, token, customerUserId, confirmation) {
  const s = requireSession(db, token);
  if (String(confirmation || '').trim().toUpperCase() !== 'CONFIRMAR') {
    throw new Error('CONFIRMACAO_NECESSARIA');
  }
  const listed = adminAccountCustomers(db, token)
    .some(c => c.customerUserId === customerUserId);
  if (!listed) throw new Error('NAO_ENCONTRADO');
  const account = customerAccounts(db).find(a => a.id === customerUserId);
  if (!account?.cpf) throw new Error('CPF_NAO_INFORMADO');
  db.auditLog = db.auditLog || [];
  const hourAgo = Date.now() - 60 * 60 * 1000;
  const recent = db.auditLog.filter(a => a.action === 'reveal_customer_cpf'
    && a.actorId === s.userId && Date.parse(a.createdAt) > hourAgo).length;
  if (recent >= 10) throw new Error('LIMITE_REVELACOES');
  db.auditLog.push({
    id: uid('aud'), actorId: s.userId, action: 'reveal_customer_cpf',
    shopId: s.shopId, customerUserId,
    details: 'finalidade: confirmar identidade na retirada',
    createdAt: new Date().toISOString(),
  });
  return { cpf: formatCpf(account.cpf) };
}

// Agenda de um profissional especifico da propria empresa.
export function adminBarberAgenda(db, token, barberId) {
  const s = requireSession(db, token);
  const barber = db.barbers.find(b => b.id === barberId && b.shopId === s.shopId);
  if (!barber) throw new Error('NAO_ENCONTRADO');
  return db.appointments
    .filter(a => a.shopId === s.shopId && a.barberId === barberId)
    .sort((x, y) => `${x.date}${x.time}`.localeCompare(`${y.date}${y.time}`));
}

// ---------- Vitrine da empresa (o que o cliente ve) ----------
// Tudo que aparece na pagina do cliente sai destes campos, editados pelo
// dono na janela da empresa, aba Vitrine. Empresa antiga (sem os campos)
// recebe padrao vazio na migracao e aqui, sem apagar nada.
export const VITRINE_TEXT_FIELDS = [
  'segment', 'city', 'description', 'promoTitle', 'promoText', 'heroTitle',
];

export const SHOP_MODES = ['agenda', 'catalogo'];
export function modeOf(shop) { return shop?.mode === 'catalogo' ? 'catalogo' : 'agenda'; }

export function vitrineOf(shop) {
  return {
    mode: modeOf(shop),
    segment: shop.segment || '',
    city: shop.city || '',
    description: shop.description || '',
    promoTitle: shop.promoTitle || '',
    promoText: shop.promoText || '',
    heroTitle: shop.heroTitle || '',
    // Campo de texto livre da empresa (aviso, historia, recado): titulo
    // + texto, liga/desliga pelo interruptor customText. Sem HTML livre:
    // a tela escapa tudo (escapeHtml) e quebra de linha vira paragrafo.
    customTextTitle: shop.customTextTitle || '',
    customText: shop.customText || '',
    visibility: visibilityOf(shop),
    benefits: sanitizeBenefits(shop.benefits, { lenient: true }),
    instagram: shop.instagram || '',
    brandColor: brandColorOf(shop),
    ...fontsOf(shop),
    coverImage: shop.coverImage || '',
    // Carrossel e opcao da empresa, desligado por padrao: so aparece na
    // vitrine se a dona/dono ativar E tiver banners (ver publicShop).
    carouselEnabled: shop.carouselEnabled === true,
    carouselPosition: normalizeCarouselPosition(shop.carouselPosition) || 'topo',
    carouselMotion: normalizeCarouselMotion(shop.carouselMotion) || 'automatico',
    banners: sanitizeBanners(shop.banners, { lenient: true }),
    logoImage: shop.logoImage || '',
    ...backgroundOf(shop),
    units: Array.isArray(shop.units)
      ? shop.units.map(u => ({ name: u?.name || '', address: u?.address || '' }))
      : [],
  };
}

// Imagem da vitrine: so foto de verdade (data:image raster da demonstracao
// local ou URL https na versao com banco). SVG/javascript: barrados (XSS).
export function isSafeImage(value) {
  const v = String(value || '').trim();
  if (!v) return true;
  if (v.length > 1_600_000) return false;
  return /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(v)
    || /^https:\/\/[^\s"'<>]+$/i.test(v);
}

// Instagram: aceita @usuario, usuario ou URL; guarda so o usuario.
export function normalizeInstagram(value) {
  let v = String(value || '').trim();
  if (!v) return '';
  v = v.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
  return /^[a-z0-9._]{1,30}$/i.test(v) ? v.toLowerCase() : null;
}

// Pix direto da empresa (17/12/2026): a chave e da propria empresa e
// o cliente paga direto para ela. Desligado (padrao) nao expoe nada
// na vitrine, mesmo com rascunho preenchido; ligado exige tipo, chave,
// recebedor e cidade, aqui e nas constraints do banco
// (20261217060000). Erros: PIX_INVALIDO (formato/tamanho) e
// PIX_INCOMPLETO (ligado faltando campo).
export const PIX_KEY_TYPES = ['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'];

// Normaliza a chave para o formato que o banco e o BR Code aceitam:
// cpf/cnpj so digitos, telefone +55DDDnumero, email minusculo,
// aleatoria UUID minusculo. Vazia devolve '', invalida devolve null.
export function normalizePixKey(type, key) {
  const raw = String(key ?? '').trim();
  if (!raw) return '';
  if (type === 'cpf') {
    const d = raw.replace(/\D/g, '');
    return isValidCpf(d) ? d : null;
  }
  if (type === 'cnpj') {
    const d = raw.replace(/\D/g, '');
    return /^[0-9]{14}$/.test(d) && !/^([0-9])\1{13}$/.test(d) ? d : null;
  }
  if (type === 'email') {
    const e = raw.toLowerCase();
    return e.length <= 77 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) ? e : null;
  }
  if (type === 'telefone') {
    let d = raw.replace(/\D/g, '');
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    return /^55[0-9]{10,11}$/.test(d) ? `+${d}` : null;
  }
  if (type === 'aleatoria') {
    const u = raw.toLowerCase();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      .test(u) ? u : null;
  }
  return null;
}

// Valida a configuracao Pix inteira (resultado da mescla com o atual)
// e devolve os campos limpos. Rascunho parcial desligado pode, mas o
// preenchido tem que estar no formato; chave sem tipo nao entra.
function sanitizePixConfig(cfg) {
  const pixEnabled = cfg.pixEnabled === true;
  const pixKeyType = String(cfg.pixKeyType ?? '').trim().toLowerCase();
  const pixReceiverName = String(cfg.pixReceiverName ?? '').trim();
  const pixReceiverCity = String(cfg.pixReceiverCity ?? '').trim();
  if (pixKeyType && !PIX_KEY_TYPES.includes(pixKeyType)) {
    throw new Error('PIX_INVALIDO');
  }
  if (pixReceiverName.length > 80 || pixReceiverCity.length > 60) {
    throw new Error('PIX_INVALIDO');
  }
  const rawKey = String(cfg.pixKey ?? '').trim();
  if (rawKey && !pixKeyType) throw new Error('PIX_INVALIDO');
  const pixKey = rawKey ? normalizePixKey(pixKeyType, rawKey) : '';
  if (pixKey === null) throw new Error('PIX_INVALIDO');
  if (pixEnabled
    && (!pixKeyType || !pixKey || !pixReceiverName || !pixReceiverCity)) {
    throw new Error('PIX_INCOMPLETO');
  }
  return { pixEnabled, pixKeyType, pixKey, pixReceiverName, pixReceiverCity };
}


// Entrega/frete do catalogo (17/12/2026): a loja configura retirada
// local e/ou entrega com frete fixo, frete gratis acima de um valor,
// prazo e area atendida em texto. Padrao TUDO desligado: loja que nao
// configurou (ex.: BHRISA ate a Layla configurar) nao inventa frete;
// checkout segue como antes, combinando pelo WhatsApp.
export const BRAZIL_UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO',
  'MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR',
  'SC','SP','SE','TO'];

function sanitizeDeliveryConfig(cfg) {
  const pickupEnabled = cfg.pickupEnabled === true;
  const deliveryEnabled = cfg.deliveryEnabled === true;
  const pickupInfoText = String(cfg.pickupInfoText ?? '').trim();
  const deliveryEstimateText = String(cfg.deliveryEstimateText ?? '').trim();
  const deliveryAreaText = String(cfg.deliveryAreaText ?? '').trim();
  if (pickupInfoText.length > 200 || deliveryEstimateText.length > 120
      || deliveryAreaText.length > 200) {
    throw new Error('ENTREGA_INVALIDA');
  }
  const centsOrNull = (v, { allowZero }) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < (allowZero ? 0 : 1)
        || n > MAX_PRICE_CENTS) throw new Error('ENTREGA_INVALIDA');
    return n;
  };
  const deliveryFeeCents = centsOrNull(cfg.deliveryFeeCents, { allowZero: true });
  const freeShippingAboveCents = centsOrNull(
    cfg.freeShippingAboveCents, { allowZero: false });
  // Entrega ligada exige frete definido (pode ser 0 = gratis sempre);
  // sem valor, a vitrine nao tem o que cobrar nem prometer.
  if (deliveryEnabled && deliveryFeeCents === null) {
    throw new Error('ENTREGA_INCOMPLETA');
  }
  return {
    pickupEnabled, pickupInfoText, deliveryEnabled, deliveryFeeCents,
    freeShippingAboveCents, deliveryEstimateText, deliveryAreaText,
  };
}

// Configuracao de entrega como a vitrine/painel leem: campo ausente ou
// estranho vira desligado, nunca frete inventado.
export function deliveryConfigOf(shop) {
  const fee = Number(shop?.deliveryFeeCents);
  const freeAbove = Number(shop?.freeShippingAboveCents);
  return {
    pickupEnabled: shop?.pickupEnabled === true,
    pickupInfoText: String(shop?.pickupInfoText || ''),
    deliveryEnabled: shop?.deliveryEnabled === true
      && Number.isInteger(fee) && fee >= 0,
    deliveryFeeCents: Number.isInteger(fee) && fee >= 0 ? fee : null,
    freeShippingAboveCents: Number.isInteger(freeAbove) && freeAbove > 0
      ? freeAbove : null,
    deliveryEstimateText: String(shop?.deliveryEstimateText || ''),
    deliveryAreaText: String(shop?.deliveryAreaText || ''),
  };
}

// Frete da entrega para um valor de produtos (ja com desconto do
// codigo): fixo, ou gratis ao atingir o minimo configurado.
export function deliveryQuote(shop, productsTotalCents) {
  const cfg = deliveryConfigOf(shop);
  const base = Math.max(0, Math.round(Number(productsTotalCents) || 0));
  const freeShipping = cfg.deliveryEnabled
    && cfg.freeShippingAboveCents !== null
    && base >= cfg.freeShippingAboveCents;
  return {
    ...cfg,
    feeCents: !cfg.deliveryEnabled ? null
      : freeShipping ? 0 : cfg.deliveryFeeCents,
    freeShipping,
    missingForFreeCents: cfg.deliveryEnabled
      && cfg.freeShippingAboveCents !== null && !freeShipping
      ? cfg.freeShippingAboveCents - base : 0,
  };
}

// Endereco de entrega informado pelo cliente: nome e WhatsApp de quem
// recebe, CEP, rua, numero, bairro, cidade e UF obrigatorios;
// complemento e ponto de referencia opcionais (referencia em destaque
// na tela, ajuda o entregador). Devolve endereco limpo ou o primeiro
// erro em portugues, com o campo para a tela focar.
export function validateDeliveryAddress(input = {}) {
  const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const name = clean(input.name, 80);
  const phoneDigits = String(input.phone ?? '').replace(/\D/g, '');
  const cepDigits = String(input.cep ?? '').replace(/\D/g, '');
  const street = clean(input.street, 120);
  const number = clean(input.number, 20);
  const neighborhood = clean(input.neighborhood, 80);
  const city = clean(input.city, 80);
  const uf = clean(input.uf, 2).toUpperCase();
  const complement = clean(input.complement, 80);
  const reference = clean(input.reference, 160);
  const fail = (field, error) => ({ ok: false, field, error, address: null });
  if (name.length < 2) return fail('name', 'Informe o nome de quem vai receber.');
  if (!/^[0-9]{10,13}$/.test(phoneDigits)) {
    return fail('phone', 'Informe um WhatsApp válido de quem vai receber.');
  }
  if (!/^[0-9]{8}$/.test(cepDigits) || /^([0-9])\1{7}$/.test(cepDigits)) {
    return fail('cep', 'Informe um CEP válido com 8 dígitos.');
  }
  if (street.length < 3) return fail('street', 'Informe a rua da entrega.');
  if (!number) return fail('number', 'Informe o número da casa (ou S/N).');
  if (neighborhood.length < 2) return fail('neighborhood', 'Informe o bairro da entrega.');
  if (city.length < 2) return fail('city', 'Informe a cidade da entrega.');
  if (!BRAZIL_UFS.includes(uf)) return fail('uf', 'Informe a UF da entrega (ex.: ES).');
  return {
    ok: true, field: '', error: '',
    address: {
      name, phone: phoneDigits,
      cep: `${cepDigits.slice(0, 5)}-${cepDigits.slice(5)}`,
      street, number, neighborhood, city, uf, complement, reference,
    },
  };
}

// Endereco em linhas para painel e mensagem do WhatsApp. Ponto de
// referencia sai em linha propria, em destaque.
export function formatDeliveryAddress(address) {
  if (!address || typeof address !== 'object') return [];
  const line1 = [address.street, address.number].filter(Boolean).join(', ')
    + (address.complement ? ` - ${address.complement}` : '');
  const line2 = [address.neighborhood,
    [address.city, address.uf].filter(Boolean).join('/'),
    address.cep ? `CEP ${address.cep}` : ''].filter(Boolean).join(' · ');
  return [line1, line2,
    address.reference ? `Ponto de referência: ${address.reference}` : '',
  ].filter(Boolean);
}

// ViaCEP (17/12/2026, pedido do Lucas): digitar o CEP preenche rua,
// bairro, cidade e UF, tudo editavel para a pessoa confirmar/corrigir
// e informar numero e complemento. Falha ou CEP nao encontrado nunca
// trava o pedido: a tela cai para o preenchimento manual.
export function viaCepUrl(cep) {
  const digits = String(cep ?? '').replace(/\D/g, '');
  return /^[0-9]{8}$/.test(digits)
    ? `https://viacep.com.br/ws/${digits}/json/` : null;
}
export function parseViaCepResponse(json) {
  if (!json || typeof json !== 'object' || json.erro) return null;
  const street = String(json.logradouro || '').trim();
  const neighborhood = String(json.bairro || '').trim();
  const city = String(json.localidade || '').trim();
  const uf = String(json.uf || '').trim().toUpperCase();
  if (!city || !BRAZIL_UFS.includes(uf)) return null;
  return { street, neighborhood, city, uf };
}

// Beneficios da vitrine: ate 4 itens titulo+texto, texto do dono.
// Na leitura publica (lenient) dado estranho vira lista vazia, sem quebrar
// a pagina; na escrita do dono, formato invalido e recusado.
function sanitizeBenefits(benefits, { lenient = false } = {}) {
  if (!Array.isArray(benefits)) {
    if (lenient) return [];
    throw new Error('BENEFICIOS_INVALIDOS');
  }
  return benefits
    .map(b => ({
      title: String(b?.title || '').trim().slice(0, 60),
      text: String(b?.text || '').trim().slice(0, 160),
    }))
    .filter(b => b.title || b.text)
    .slice(0, 4);
}

// Banners do carrossel do topo da vitrine (pedido do Lucas, 14/12/2026):
// ate 5 imagens com titulo curto opcional, gerenciados pela dona/dono na
// aba Vitrine, com liga/desliga proprio (desligado por padrao). Na
// leitura publica (lenient) banner estranho e descartado sem quebrar a
// pagina; na escrita do dono, passar do limite ou imagem invalida e
// recusado aqui no nucleo, nao so na tela.
export const MAX_CAROUSEL_BANNERS = 5;
// Proporcao oficial do banner (14/12/2026, pedido do Lucas: a dimensao
// das fotos ficou zoada). UMA proporcao para tudo: 16:9. O upload recorta
// e redimensiona sozinho para 1280x720 no aparelho do dono, e a vitrine
// exibe o carrossel num conteiner 16:9 no celular e no PC. Foto antiga
// ou por URL (banners sugeridos da BHRISA) entra certinha pelo CSS
// (object-fit: cover), sem precisar reenviar.
export const BANNER_WIDTH = 1280;
export const BANNER_HEIGHT = 720;
export const BANNER_ASPECT = BANNER_WIDTH / BANNER_HEIGHT; // 16/9
// Retangulo de recorte da foto original para a proporcao oficial: o
// maior 16:9 que cabe na foto, centrado na horizontal e levemente
// acima do centro na vertical (32% do excesso, mesmo enquadramento do
// object-position da vitrine, para nao cortar cabeca). Nunca estica:
// foto vertical, quadrada ou panoramica vira 16:9 so com recorte.
export function bannerCropRect(srcWidth, srcHeight) {
  const w = Math.floor(Number(srcWidth)), h = Math.floor(Number(srcHeight));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) return null;
  let sw = w, sh = Math.round(w / BANNER_ASPECT);
  if (sh > h) { sh = h; sw = Math.round(h * BANNER_ASPECT); }
  sw = Math.min(sw, w); sh = Math.min(sh, h);
  return {
    sx: Math.round((w - sw) / 2),
    sy: Math.round((h - sh) * 0.32),
    sw, sh,
  };
}
// Posicao do carrossel na vitrine, escolhida pela empresa: 'topo' (hero),
// 'meio' (entre os destaques e o catalogo/agendamento) ou 'baixo' (antes
// do rodape). Padrao 'topo' ao ativar.
export const CAROUSEL_POSITIONS = ['topo', 'meio', 'baixo'];
export function normalizeCarouselPosition(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return CAROUSEL_POSITIONS.includes(v) ? v : null;
}
// Movimento do carrossel, escolha do dono (17/12/2026): 'automatico'
// (faixa deslizando sozinha) ou 'clique' (parado, cliente passa nas
// setas/pontinhos). Padrao 'automatico', como ja era.
export const CAROUSEL_MOTIONS = ['automatico', 'clique'];
export function normalizeCarouselMotion(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return CAROUSEL_MOTIONS.includes(v) ? v : null;
}
export function sanitizeBanners(banners, { lenient = false } = {}) {
  if (!Array.isArray(banners)) {
    if (lenient) return [];
    throw new Error('BANNERS_INVALIDOS');
  }
  // Mesma limitacao de cinco, sem video: carrossel e so foto (ate 5),
  // nenhum video entra, barrado aqui e nao so na tela.
  if (!lenient && banners.some(b => b && (b.video || b.videoUrl || b.videos))) {
    throw new Error('VIDEO_NAO_PERMITIDO');
  }
  const rows = banners
    .map(b => ({
      image: String(b?.image || '').trim(),
      title: String(b?.title || '').trim().slice(0, 80),
    }))
    .filter(b => b.image);
  if (!lenient && rows.length > MAX_CAROUSEL_BANNERS) throw new Error('LIMITE_BANNERS');
  if (!lenient && rows.some(b => !isSafeImage(b.image))) throw new Error('IMAGEM_INVALIDA');
  return rows.filter(b => isSafeImage(b.image)).slice(0, MAX_CAROUSEL_BANNERS);
}

function sanitizeUnits(units) {
  if (!Array.isArray(units)) throw new Error('UNIDADES_INVALIDAS');
  return units.slice(0, 10)
    .map(u => ({
      name: String(u?.name || '').trim().slice(0, 80),
      address: String(u?.address || '').trim().slice(0, 200),
    }))
    .filter(u => u.name || u.address);
}

// Dados da propria empresa, incluindo vitrine e link do cliente.
export function adminShop(db, token) {
  const s = requireSession(db, token);
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  return {
    id: shop.id, name: shop.name, slug: shop.slug, whatsapp: shop.whatsapp || '',
    subscription: subscriptionState(shop),
    ...vitrineOf(shop),
    // Pagamento opcional do dono (17/12/2026): paymentEnabled e a
    // liberacao da Kora (conta/subconta pronta); sitePaymentOwnerEnabled
    // e a alavanca Sim/Nao do dono. Vitrine so mostra pagamento pelo
    // site com os dois true. Pix direto tem alavanca propria abaixo.
    paymentEnabled: shop.paymentEnabled === true,
    sitePaymentOwnerEnabled: shop.sitePaymentOwnerEnabled === true,
    // Pix direto: o dono le a propria configuracao inteira, inclusive
    // rascunho desligado. Publico so ve com pixEnabled (publicShop).
    pixEnabled: shop.pixEnabled === true,
    pixKeyType: shop.pixKeyType || '',
    pixKey: shop.pixKey || '',
    pixReceiverName: shop.pixReceiverName || '',
    pixReceiverCity: shop.pixReceiverCity || '',
    // Entrega/frete: dono le a configuracao inteira, inclusive rascunho.
    ...deliveryConfigOf(shop),
    clientPath: encodeURIComponent(shop.slug),
  };
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Dono edita TUDO da propria empresa num lugar so: nome, link, WhatsApp e
// a vitrine inteira (descricao, capa, logo, promocao, unidades, Instagram).
// Nunca alcanca outra empresa: o alvo vem sempre da sessao.
export function adminUpdateShop(db, token, fields = {}) {
  const s = requireSession(db, token);
  const shop = db.shops.find(x => x.id === s.shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  const { name, slug, whatsapp, instagram, coverImage, logoImage, units, benefits, mode, brandColor,
    headingFont, bodyFont, sameFont,
    carouselEnabled, carouselPosition, carouselMotion, banners,
    backgroundImage, backgroundEnabled, backgroundIntensity,
    visibility, customTextTitle, customText,
    pixEnabled, pixKeyType, pixKey, pixReceiverName, pixReceiverCity,
    sitePaymentOwnerEnabled,
    pickupEnabled, pickupInfoText, deliveryEnabled, deliveryFeeCents,
    freeShippingAboveCents, deliveryEstimateText,
    deliveryAreaText } = fields;
  // Auditoria 15/12/2026 (M5): valida TUDO antes de aplicar qualquer
  // campo. Erro em qualquer campo recusa a escrita inteira, sem gravar
  // metade da vitrine (antes, nome/modo/link gravavam antes de o
  // Instagram/cor serem validados).
  const clean = {};
  if (mode !== undefined) {
    if (!SHOP_MODES.includes(mode)) throw new Error('MODO_INVALIDO');
    clean.mode = mode;
  }
  if (name !== undefined) {
    const n = String(name).trim();
    if (n.length < 2) throw new Error('NOME_INVALIDO');
    clean.name = n.slice(0, 80);
  }
  if (slug !== undefined) {
    const sl = String(slug).trim().toLowerCase();
    if (!SLUG_RE.test(sl)) throw new Error('LINK_INVALIDO');
    if (RESERVED_SLUGS.includes(sl)) throw new Error('LINK_RESERVADO');
    if (db.shops.some(x => x.id !== shop.id && x.slug === sl)) throw new Error('LINK_EM_USO');
    clean.slug = sl;
  }
  if (whatsapp !== undefined) {
    const digits = String(whatsapp).replace(/\D/g, '');
    if (digits && (digits.length < 10 || digits.length > 13)) throw new Error('WHATSAPP_INVALIDO');
    clean.whatsapp = digits;
  }
  for (const f of VITRINE_TEXT_FIELDS) {
    if (fields[f] !== undefined) {
      clean[f] = String(fields[f]).trim().slice(0, f === 'description' ? 600 : 160);
    }
  }
  if (instagram !== undefined) {
    const ig = normalizeInstagram(instagram);
    if (ig === null) throw new Error('INSTAGRAM_INVALIDO');
    clean.instagram = ig;
  }
  if (coverImage !== undefined) {
    if (!isSafeImage(coverImage)) throw new Error('IMAGEM_INVALIDA');
    clean.coverImage = String(coverImage).trim();
  }
  if (logoImage !== undefined) {
    if (!isSafeImage(logoImage)) throw new Error('IMAGEM_INVALIDA');
    clean.logoImage = String(logoImage).trim();
  }
  if (backgroundImage !== undefined) {
    if (!isSafeImage(backgroundImage)) throw new Error('IMAGEM_INVALIDA');
    clean.backgroundImage = String(backgroundImage).trim();
  }
  if (backgroundEnabled !== undefined) {
    if (typeof backgroundEnabled !== 'boolean') throw new Error('FUNDO_INVALIDO');
    clean.backgroundEnabled = backgroundEnabled;
  }
  if (backgroundIntensity !== undefined) {
    const n = Number(backgroundIntensity);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('FUNDO_INVALIDO');
    clean.backgroundIntensity = Math.round(n);
  }
  if (brandColor !== undefined) {
    // Vazio volta ao roxo Kora; cor invalida e recusada, nunca gravada.
    const color = String(brandColor ?? '').trim() === ''
      ? DEFAULT_BRAND_COLOR : normalizeBrandColor(brandColor);
    if (!color) throw new Error('COR_INVALIDA');
    clean.brandColor = color;
  }
  // Fontes: fora do catalogo recusa a escrita inteira. Vazio volta
  // para a fonte atual da Kora.
  const cleanFont = value => (String(value ?? '').trim() === ''
    ? DEFAULT_FONT_ID : normalizeFontId(value));
  if (headingFont !== undefined) {
    clean.headingFont = cleanFont(headingFont);
    if (!clean.headingFont) throw new Error('FONTE_INVALIDA');
  }
  if (bodyFont !== undefined) {
    clean.bodyFont = cleanFont(bodyFont);
    if (!clean.bodyFont) throw new Error('FONTE_INVALIDA');
  }
  if (sameFont !== undefined) clean.sameFont = sameFont === true;
  // Interruptores de visibilidade: chave desconhecida ou valor nao
  // booleano recusa a escrita inteira. Mescla sobre o estado atual.
  if (visibility !== undefined) {
    clean.visibility = sanitizeVisibility(visibility, {
      current: visibilityOf(shop), mode: clean.mode || shop.mode,
    });
  }
  if (carouselEnabled !== undefined) clean.carouselEnabled = carouselEnabled === true;
  if (carouselPosition !== undefined) {
    clean.carouselPosition = normalizeCarouselPosition(carouselPosition);
    if (!clean.carouselPosition) throw new Error('POSICAO_INVALIDA');
  }
  if (carouselMotion !== undefined) {
    clean.carouselMotion = normalizeCarouselMotion(carouselMotion);
    if (!clean.carouselMotion) throw new Error('MOVIMENTO_INVALIDO');
  }
  if (banners !== undefined) clean.banners = sanitizeBanners(banners);
  if (customTextTitle !== undefined) {
    clean.customTextTitle = String(customTextTitle).trim().slice(0, 80);
  }
  if (customText !== undefined) {
    clean.customText = String(customText).trim().slice(0, 1200);
  }
  if (units !== undefined) clean.units = sanitizeUnits(units);
  if (benefits !== undefined) clean.benefits = sanitizeBenefits(benefits);
  // Pix direto: valida a configuracao resultante inteira (pedido
  // mesclado sobre o atual), antes de aplicar qualquer campo.
  if (pixEnabled !== undefined && typeof pixEnabled !== 'boolean') {
    throw new Error('PIX_INVALIDO');
  }
  if ([pixEnabled, pixKeyType, pixKey, pixReceiverName, pixReceiverCity]
    .some(v => v !== undefined)) {
    Object.assign(clean, sanitizePixConfig({
      pixEnabled: pixEnabled !== undefined ? pixEnabled : shop.pixEnabled,
      pixKeyType: pixKeyType !== undefined ? pixKeyType : shop.pixKeyType,
      pixKey: pixKey !== undefined ? pixKey : shop.pixKey,
      pixReceiverName: pixReceiverName !== undefined
        ? pixReceiverName : shop.pixReceiverName,
      pixReceiverCity: pixReceiverCity !== undefined
        ? pixReceiverCity : shop.pixReceiverCity,
    }));
  }
  // Alavanca do dono para pagamento pelo site: so booleano, igual ao
  // Pix. Nao libera nada sozinha: sem paymentEnabled da Kora, a
  // vitrine continua sem painel (publicShop exige os dois).
  if (sitePaymentOwnerEnabled !== undefined) {
    if (typeof sitePaymentOwnerEnabled !== 'boolean') {
      throw new Error('PAGAMENTO_INVALIDO');
    }
    clean.sitePaymentOwnerEnabled = sitePaymentOwnerEnabled;
  }
  // Entrega/frete: valida a configuracao resultante inteira, igual ao
  // Pix. Entrega ligada sem frete definido recusa sem gravar metade.
  if ([pickupEnabled, deliveryEnabled].some(
      v => v !== undefined && typeof v !== 'boolean')) {
    throw new Error('ENTREGA_INVALIDA');
  }
  if ([pickupEnabled, pickupInfoText, deliveryEnabled, deliveryFeeCents,
       freeShippingAboveCents, deliveryEstimateText, deliveryAreaText]
      .some(v => v !== undefined)) {
    const current = deliveryConfigOf(shop);
    Object.assign(clean, sanitizeDeliveryConfig({
      pickupEnabled: pickupEnabled !== undefined
        ? pickupEnabled : current.pickupEnabled,
      pickupInfoText: pickupInfoText !== undefined
        ? pickupInfoText : current.pickupInfoText,
      deliveryEnabled: deliveryEnabled !== undefined
        ? deliveryEnabled : current.deliveryEnabled,
      deliveryFeeCents: deliveryFeeCents !== undefined
        ? deliveryFeeCents : current.deliveryFeeCents,
      freeShippingAboveCents: freeShippingAboveCents !== undefined
        ? freeShippingAboveCents : current.freeShippingAboveCents,
      deliveryEstimateText: deliveryEstimateText !== undefined
        ? deliveryEstimateText : current.deliveryEstimateText,
      deliveryAreaText: deliveryAreaText !== undefined
        ? deliveryAreaText : current.deliveryAreaText,
    }));
  }
  // Tudo valido: agora aplica de uma vez.
  Object.assign(shop, clean);
  // Mesma fonte em tudo: o texto acompanha o titulo na hora de gravar.
  if (shop.sameFont === true) shop.bodyFont = fontsOf(shop).headingFont;
  // Interruptor do carrossel e o carouselEnabled andam juntos: quem
  // veio no pedido manda nos dois.
  if (clean.visibility !== undefined && clean.carouselEnabled === undefined) {
    shop.carouselEnabled = clean.visibility.carousel === true;
  }
  // Modo e carrossel sempre coerentes depois de salvar, mesmo trocando
  // o modo sem mandar visibility no mesmo pedido.
  const storedVisibility = defaultVisibility(shop.carouselEnabled === true);
  const rawVisibility = shop.visibility && typeof shop.visibility === 'object'
    && !Array.isArray(shop.visibility) ? shop.visibility : {};
  for (const key of VISIBILITY_KEYS) {
    if (key !== 'carousel' && rawVisibility[key] === false) {
      storedVisibility[key] = false;
    }
  }
  storedVisibility.carousel = shop.carouselEnabled === true;
  shop.visibility = storedVisibility;
  return adminShop(db, token);
}

// Validacao das colecoes genericas do painel (auditoria 15/12/2026,
// M1): dono errando nao quebra a propria agenda nem a dos clientes.
// Duracao de servico 5-480 min (mesmo check do SQL), horario HH:MM de
// verdade, bloqueio so com profissional da propria empresa e texto
// com limite razoavel em toda colecao. Vale para qualquer empresa.
function cleanText(value, max) {
  return String(value ?? '').trim().slice(0, max);
}

function validateAdminItem(db, shopId, collection, clean) {
  // Campo de texto gigante em qualquer colecao fica limitado, exceto
  // midia (foto/video tem limite proprio) e descricao (limite proprio).
  for (const [key, value] of Object.entries(clean)) {
    if (typeof value === 'string'
      && !['photoUrl', 'videoUrl', 'description'].includes(key)
      && value.length > 500) {
      clean[key] = value.slice(0, 500);
    }
  }
  if (collection === 'barbers') {
    clean.name = cleanText(clean.name, 80);
    if (clean.name.length < 2) throw new Error('NOME_INVALIDO');
  }
  if (collection === 'services') {
    clean.name = cleanText(clean.name, 100);
    if (clean.name.length < 2) throw new Error('NOME_INVALIDO');
    const duration = Number(clean.durationMin);
    if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
      throw new Error('DURACAO_INVALIDA');
    }
    clean.durationMin = duration;
    Object.assign(clean, normalizePriceFields(clean));
  }
  if (collection === 'clients') {
    clean.name = cleanText(clean.name, 80);
    if (clean.name.length < 2) throw new Error('NOME_INVALIDO');
    clean.phone = cleanText(clean.phone, 30);
    clean.notes = cleanText(clean.notes, 500);
  }
  if (collection === 'blocks') {
    if (!parseISODate(clean.date)) throw new Error('DATA_INVALIDA');
    if (!isValidHHMM(clean.from) || !isValidHHMM(clean.to)
      || toMin(clean.from) >= toMin(clean.to)) {
      throw new Error('HORARIO_INVALIDO');
    }
    // Bloqueio geral (sem profissional) ou de profissional da propria
    // empresa. Profissional de outra empresa = nao existe aqui.
    clean.barberId = clean.barberId ? String(clean.barberId) : null;
    if (clean.barberId && !db.barbers.some(b => b.id === clean.barberId && b.shopId === shopId)) {
      throw new Error('NAO_ENCONTRADO');
    }
    clean.reason = cleanText(clean.reason, 200);
  }
  if (collection === 'clubPlans') {
    clean.name = cleanText(clean.name, 100);
    if (clean.name.length < 2) throw new Error('NOME_INVALIDO');
    clean.description = cleanText(clean.description, 900);
    clean.imageUrl = String(clean.imageUrl || '').trim();
    if (!isSafeImage(clean.imageUrl)) throw new Error('IMAGEM_INVALIDA');
    // Clube sem cobranca automatica e sem Pix vinculado: plano e
    // vitrine/cadastro manual; interesse vai para o WhatsApp da loja.
    delete clean.pixKey; delete clean.pix_enabled; delete clean.paymentEnabled;
    Object.assign(clean, normalizePriceFields(clean));
  }
  if (collection === 'subscriptions') {
    clean.notes = cleanText(clean.notes, 500);
  }
  return clean;
}

export function adminUpsert(db, token, collection, item) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'clients', 'blocks', 'clubPlans', 'subscriptions', 'products'];
  db.products = db.products || [];
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const raw = item && typeof item === 'object' ? item : {};
  // Edicao parte do registro atual da propria empresa: campo nao
  // enviado fica como estava, e item de outra empresa = nao existe.
  let idx = -1;
  if (raw.id) {
    idx = db[collection].findIndex(x => x.id === raw.id && x.shopId === s.shopId);
    if (idx === -1) throw new Error('NAO_ENCONTRADO');
  }
  const clean = { ...(idx >= 0 ? db[collection][idx] : {}), ...raw, shopId: s.shopId };
  if ((raw.priceInput === undefined || raw.priceInput === '')
      && (raw.priceLabel !== undefined || raw.priceCents !== undefined)
      && !(raw.priceInput === '' && raw.priceLabel === undefined
        && raw.priceCents === undefined)) {
    // Campo legado explicitamente enviado vence o derivado guardado;
    // limpar o campo do painel (priceInput vazio sozinho) continua valendo.
    if (raw.priceInput === undefined
        || (idx >= 0 && raw.priceLabel !== undefined
          && raw.priceLabel !== db[collection][idx].priceLabel)
        || (idx >= 0 && raw.priceCents !== undefined
          && raw.priceCents !== db[collection][idx].priceCents)) {
      delete clean.priceInput;
    }
  }
  delete clean.__proto__; delete clean.constructor; delete clean.prototype;
  if (collection === 'products') Object.assign(clean, sanitizeProduct(clean));
  if (collection === 'services') {
    // Midia do servico com o mesmo limite do produto (5 fotos, 1 video):
    // paridade entre modos, servico tambem tem foto/video/descricao.
    clean.description = String(clean.description || '').trim().slice(0, 900);
    const rawPhotos = Array.isArray(clean.photos) ? clean.photos.filter(Boolean)
      : (clean.photoUrl ? [String(clean.photoUrl).trim()].filter(Boolean) : []);
    if (rawPhotos.length > MAX_PRODUCT_PHOTOS) throw new Error('LIMITE_FOTOS');
    if (rawPhotos.some(x => !isSafeImage(x))) throw new Error('IMAGEM_INVALIDA');
    const rawVideos = Array.isArray(clean.videos) ? clean.videos.filter(Boolean)
      : (clean.videoUrl ? [clean.videoUrl] : []);
    if (rawVideos.length > MAX_PRODUCT_VIDEOS) throw new Error('LIMITE_VIDEO');
    if (!isSafeVideo(rawVideos[0] || '')) throw new Error('VIDEO_INVALIDO');
    clean.photos = rawPhotos;
    clean.photoUrl = rawPhotos[0] || '';
    clean.videoUrl = rawVideos[0] || '';
    delete clean.videos;
  }
  // Vinculo com a conta do cliente so nasce no agendamento dele; o painel
  // nao forja nem transfere esse vinculo editando a lista de clientes.
  if (collection === 'clients' && raw.customerAccountId !== undefined) {
    if (idx >= 0 && db[collection][idx].customerAccountId) {
      clean.customerAccountId = db[collection][idx].customerAccountId;
    } else {
      delete clean.customerAccountId;
    }
  }
  // Assinatura so pode ligar plano e cliente da propria empresa.
  if (collection === 'subscriptions') {
    const plan = db.clubPlans.find(p => p.id === clean.planId && p.shopId === s.shopId);
    const client = db.clients.find(c => c.id === clean.clientId && c.shopId === s.shopId);
    if (!plan || !client) throw new Error('NAO_ENCONTRADO');
    if (!['ativa', 'pausada', 'cancelada'].includes(clean.status)) clean.status = 'ativa';
  }
  validateAdminItem(db, s.shopId, collection, clean);
  if (idx >= 0) {
    db[collection][idx] = clean;
    return db[collection][idx];
  }
  clean.id = uid(collection.slice(0, 4));
  db[collection].push(clean);
  return clean;
}

export function adminDelete(db, token, collection, id) {
  const s = requireSession(db, token);
  const allowed = ['barbers', 'services', 'clients', 'blocks', 'appointments', 'clubPlans', 'subscriptions', 'products'];
  db.products = db.products || [];
  promoCollections(db);
  if (!allowed.includes(collection)) throw new Error('COLECAO_INVALIDA');
  const target = db[collection].find(x => x.id === id && x.shopId === s.shopId);
  if (!target) throw new Error('NAO_ENCONTRADO');
  // Auditoria 15/12/2026 (M8): profissional/servico/produto com
  // historico nao apaga, para nao deixar agendamento/pedido orfao
  // (perfil mostrando "Profissional"). Erro claro para o dono manter
  // o cadastro; sem historico, apaga como sempre.
  const hasHistory = (
    (collection === 'barbers' && db.appointments.some(a =>
      a.shopId === s.shopId && a.barberId === id))
    || (collection === 'services' && db.appointments.some(a =>
      a.shopId === s.shopId && a.serviceId === id))
    || (collection === 'products' && (
      db.orders.some(o => o.shopId === s.shopId
        && (o.items || []).some(i => i.productId === id))
      || db.appointments.some(a => a.shopId === s.shopId
        && (a.products || []).some(i => i.productId === id)))));
  if (hasHistory) throw new Error('TEM_HISTORICO');
  db[collection] = db[collection].filter(x => !(x.id === id && x.shopId === s.shopId));
  // Bloqueio do profissional apagado sai junto, sem referencia orfa.
  if (collection === 'barbers') {
    db.blocks = db.blocks.filter(b => !(b.shopId === s.shopId && b.barberId === id));
  }
  return { ok: true };
}

export function adminSetHours(db, token, weekday, open, close) {
  const s = requireSession(db, token);
  const row = db.hours.find(h => h.shopId === s.shopId && h.weekday === weekday);
  if (!row) throw new Error('NAO_ENCONTRADO');
  // Auditoria 15/12/2026 (M1): os dois vazios fecham o dia; um so, ou
  // horario que nao existe ('25:99'), ou abertura depois do fechamento
  // sao recusados sem mexer no horario gravado.
  const o = String(open || '').trim();
  const c = String(close || '').trim();
  if (!o && !c) {
    row.open = null;
    row.close = null;
    return row;
  }
  if (!isValidHHMM(o) || !isValidHHMM(c) || toMin(o) >= toMin(c)) {
    throw new Error('HORARIO_INVALIDO');
  }
  row.open = o;
  row.close = c;
  return row;
}

export function adminSetAppointmentStatus(db, token, id, status) {
  const s = requireSession(db, token);
  if (!['confirmado', 'cancelado', 'concluido'].includes(status)) throw new Error('STATUS_INVALIDO');
  const appt = db.appointments.find(a => a.id === id && a.shopId === s.shopId);
  if (!appt) throw new Error('NAO_ENCONTRADO');
  appt.status = status;
  return appt;
}

// ---------- Kora Master (acima das empresas) ----------
// So a conta master chama estas funcoes. Empresa e cliente publico nao
// enxergam o painel master nem sabem que ele existe nas suas telas.
// Toda acao master fica registrada no auditLog (auditoria).
// Contagens agregadas do banco (paginacao): quando presentes, mandam
// nos totais; sem elas (demo/banco antigo), vale o que esta carregado.
function exactCount(db, key, loaded, shopId = null) {
  const counts = db?.counts;
  const value = shopId ? counts?.byShop?.[shopId]?.[key] : counts?.totals?.[key];
  return Number.isFinite(Number(value)) ? Number(value) : loaded;
}

export function masterTotals(db, token) {
  requireMaster(db, token);
  return {
    shops: db.shops.length,
    activeShops: db.shops.filter(s => subscriptionState(s).canLogin).length,
    trialShops: db.shops.filter(s => subscriptionState(s).effective === 'teste').length,
    overdueShops: db.shops.filter(s => subscriptionState(s).effective === 'atrasada').length,
    blockedShops: db.shops.filter(s => !subscriptionState(s).canLogin).length,
    permanentShops: db.shops.filter(s => subscriptionState(s).permanent).length,
    products: exactCount(db, 'products', (db.products || []).length),
    professionals: exactCount(db, 'professionals', db.barbers.length),
    clients: exactCount(db, 'clients', db.clients.length),
    appointments: exactCount(db, 'appointments', db.appointments.length),
    subscriptions: exactCount(db, 'subscriptions', (db.subscriptions || []).length),
  };
}

// ---------- Painel de CEO da Kora (dentro do Kora Master) ----------
// Visao do Lucas como dono da Kora, calculada dos dados reais (nunca
// numero inventado): faturamento mensal recorrente so das empresas
// ATIVAS, permanente/presente fora da soma (R$ 0, contado a parte),
// testes vencendo, atrasadas, bloqueadas, clientes finais, pedidos,
// agendamentos, previsao de 30 dias (ativas + testes que vencem no
// periodo e viram assinatura), crescimento por mes de criacao e
// mensalidade somada por status. So o master le isto: empresa e cliente
// sao barrados em requireMaster, e nada daqui sai na vitrine publica.
export function masterCeoOverview(db, token, now = new Date()) {
  requireMaster(db, token);
  const today = now.toISOString().slice(0, 10);
  const dayMs = 24 * 60 * 60 * 1000;
  const daysUntil = dateStr => Math.round(
    (Date.parse(`${dateStr}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / dayMs);
  const rows = db.shops.map(shop => ({ shop, state: subscriptionState(shop, now) }));
  const byStatus = {};
  const revenueByStatus = {};
  for (const { state } of rows) {
    byStatus[state.effective] = (byStatus[state.effective] || 0) + 1;
    revenueByStatus[state.effective] =
      (revenueByStatus[state.effective] || 0) + state.monthlyCents;
  }
  const sumMonthly = list => list.reduce((acc, r) => acc + r.state.monthlyCents, 0);
  const active = rows.filter(r => r.state.effective === 'ativa');
  const trial = rows.filter(r => r.state.effective === 'teste');
  const overdue = rows.filter(r => r.state.effective === 'atrasada');
  const blocked = rows.filter(r => ['bloqueada', 'cancelada', 'teste_vencido']
    .includes(r.state.effective));
  const permanent = rows.filter(r => r.state.permanent);
  const trialExpiring7 = trial.filter(r => r.state.trialEndsAt
    && daysUntil(r.state.trialEndsAt) >= 0 && daysUntil(r.state.trialEndsAt) <= 7);
  const trialConverting30 = trial.filter(r => r.state.trialEndsAt
    && daysUntil(r.state.trialEndsAt) >= 0 && daysUntil(r.state.trialEndsAt) <= 30);
  const alertRow = r => ({
    id: r.shop.id, name: r.shop.name, slug: r.shop.slug,
    status: r.state.effective, monthlyCents: r.state.monthlyCents,
    trialEndsAt: r.state.trialEndsAt, dueAt: r.state.dueAt,
    daysLeft: r.state.trialEndsAt ? daysUntil(r.state.trialEndsAt) : null,
  });
  // Crescimento: empresas por mes de criacao, ultimos 6 meses (inclui o
  // atual). Empresa sem data registrada nao entra em mes nenhum e e
  // contada a parte, sem inventar data.
  const growth = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    growth.push({
      month: key,
      label: d.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
        .replace('.', ''),
      shops: rows.filter(r => String(r.shop.createdAt || '').slice(0, 7) === key).length,
    });
  }
  const mrrCents = sumMonthly(active);
  const trialForecastCents = sumMonthly(trialConverting30);
  return {
    totalShops: rows.length,
    byStatus,
    activeShops: active.length,
    trialShops: trial.length,
    trialExpiring7: trialExpiring7.length,
    overdueShops: overdue.length,
    blockedShops: blocked.length,
    permanentShops: permanent.length,
    mrrCents,
    overdueCents: sumMonthly(overdue),
    trialForecastCents,
    forecast30Cents: mrrCents + trialForecastCents,
    revenueByStatus,
    clients: exactCount(db, 'clients', db.clients.length),
    customerAccounts: exactCount(db, 'customerAccounts', (db.customerAccounts || []).length),
    finalClients: exactCount(db, 'clients', db.clients.length)
      + exactCount(db, 'customerAccounts', (db.customerAccounts || []).length),
    orders: exactCount(db, 'orders', (db.orders || []).length),
    appointments: exactCount(db, 'appointments', db.appointments.length),
    professionals: exactCount(db, 'professionals', db.barbers.length),
    clubSubscriptions: exactCount(db, 'subscriptions', (db.subscriptions || []).length),
    growth,
    shopsWithoutCreatedAt: rows.filter(r => !r.shop.createdAt).length,
    alerts: {
      trialExpiring: trialExpiring7.map(alertRow)
        .sort((a, b) => a.daysLeft - b.daysLeft),
      overdue: overdue.map(alertRow),
      blocked: blocked.map(alertRow),
    },
  };
}

export function masterListShops(db, token) {
  requireMaster(db, token);
  return db.shops.map(shop => ({
    id: shop.id, name: shop.name, slug: shop.slug,
    whatsapp: shop.whatsapp || '', active: subscriptionState(shop).canLogin,
    segment: shop.segment || '', city: shop.city || '', mode: modeOf(shop),
    products: exactCount(db, 'products', (db.products || []).filter(p => p.shopId === shop.id).length, shop.id),
    subscription: subscriptionState(shop),
    ownerId: shop.ownerId || '',
    ownerEmail: db.users.find(u => u.id === shop.ownerId)?.email || '',
    clientPath: encodeURIComponent(shop.slug),
    professionals: exactCount(db, 'professionals', db.barbers.filter(b => b.shopId === shop.id).length, shop.id),
    clients: exactCount(db, 'clients', db.clients.filter(c => c.shopId === shop.id).length, shop.id),
    appointments: exactCount(db, 'appointments', db.appointments.filter(a => a.shopId === shop.id).length, shop.id),
    orders: exactCount(db, 'orders', (db.orders || []).filter(o => o.shopId === shop.id).length, shop.id),
    subscriptions: exactCount(db, 'subscriptions', (db.subscriptions || []).filter(s => s.shopId === shop.id).length, shop.id),
    createdAt: shop.createdAt || null,
  }));
}

export async function masterCreateShop(db, token, {
  name, slug, ownerEmail, ownerPassword, whatsapp = '',
  segment = '', city = '', plan = '', status = 'ativa', trialEndsAt = null, dueAt = null, mode = 'agenda',
  monthlyCents = undefined,
} = {}) {
  requireMaster(db, token);
  const n = String(name || '').trim();
  const sl = String(slug || '').trim().toLowerCase();
  const email = String(ownerEmail || '').trim().toLowerCase();
  const password = String(ownerPassword || '');
  const digits = String(whatsapp).replace(/\D/g, '');
  if (n.length < 2) throw new Error('NOME_INVALIDO');
  if (!SLUG_RE.test(sl)) throw new Error('LINK_INVALIDO');
  if (RESERVED_SLUGS.includes(sl)) throw new Error('LINK_RESERVADO');
  if (db.shops.some(s => s.slug === sl)) throw new Error('LINK_EM_USO');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('EMAIL_INVALIDO');
  if (db.users.some(u => u.email === email) || customerAccounts(db).some(a => a.email === email)) throw new Error('EMAIL_EM_USO');
  if (password.length < 8) throw new Error('SENHA_FRACA');
  if (digits && (digits.length < 10 || digits.length > 13)) throw new Error('WHATSAPP_INVALIDO');
  if (!SHOP_MODES.includes(mode)) throw new Error('MODO_INVALIDO');
  const subscription = validateSubscriptionFields({ status, plan, trialEndsAt, dueAt, monthlyCents });
  const salt = uid('salt');
  const owner = {
    id: uid('usr'), email, role: 'owner', salt,
    passwordHash: await hashPassword(password, salt),
  };
  const shop = {
    id: uid('shop'), name: n, slug: sl, whatsapp: digits,
    active: subscription.status === 'permanente' || !['bloqueada', 'cancelada'].includes(subscription.status),
    mode, subscription, ownerId: owner.id, createdAt: new Date().toISOString(),
    segment: String(segment).trim().slice(0, 60), city: String(city).trim().slice(0, 80),
    instagram: '', coverImage: '', carouselEnabled: false, carouselPosition: 'topo', carouselMotion: 'automatico', banners: [], logoImage: '', backgroundImage: '', backgroundEnabled: false, backgroundIntensity: DEFAULT_BACKGROUND_INTENSITY, brandColor: DEFAULT_BRAND_COLOR, headingFont: DEFAULT_FONT_ID, bodyFont: DEFAULT_FONT_ID, sameFont: true,
    description: '', promoTitle: '', promoText: '', heroTitle: '',
    customTextTitle: '', customText: '', visibility: defaultVisibility(false),
    benefits: DEMO_BENEFITS.map(b => ({ ...b })), units: [],
  };
  db.users.push(owner);
  db.shops.push(shop);
  for (let d = 0; d <= 6; d++) {
    db.hours.push({ shopId: shop.id, weekday: d, open: d === 0 ? null : '09:00', close: d === 0 ? null : '19:00' });
  }
  audit(db, 'criar_empresa', shop.id, `${sl} · assinatura ${subscription.status}${subscription.plan ? ` · plano ${subscription.plan}` : ''} · mensalidade ${formatBRL(subscription.monthlyCents)}`);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

export function masterSetShopActive(db, token, shopId, active) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  shop.active = Boolean(active);
  // Permanente (presente) nao cai no bloquear generico: so muda se o
  // master trocar o status de proposito em masterSetSubscription.
  if (subscriptionOf(shop).status !== 'permanente') {
    shop.subscription = {
      ...subscriptionOf(shop),
      status: shop.active ? 'ativa' : 'bloqueada',
    };
  } else if (shop.active) {
    shop.active = true;
  }
  if (!shop.active) {
    // Desativar derruba as sessoes da empresa na hora.
    db.sessions = db.sessions.filter(s => s.shopId !== shop.id);
  }
  audit(db, shop.active ? 'ativar_empresa' : 'desativar_empresa', shop.id, shop.slug);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

// Master muda a assinatura da empresa (ativar, teste, atrasada,
// pausar/bloquear, cancelar, reativar). Empresa comum nunca chama isto:
// requireMaster barra, e o painel do dono nao tem caminho para o status.
export function masterSetSubscription(db, token, shopId, fields = {}) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  shop.subscription = validateSubscriptionFields(fields, shop.subscription);
  shop.active = !['bloqueada', 'cancelada'].includes(shop.subscription.status);
  if (shop.subscription.status === 'permanente') shop.active = true;
  if (!subscriptionState(shop).canLogin) {
    // Bloqueio derruba as sessoes da empresa na hora.
    db.sessions = db.sessions.filter(s => s.shopId !== shop.id);
  }
  const sub = shop.subscription;
  audit(db, `assinatura_${sub.status}`, shop.id,
    `${shop.slug}${sub.plan ? ` · plano ${sub.plan}` : ''}`
    + `${sub.trialEndsAt ? ` · fim do teste ${sub.trialEndsAt}` : ''}`
    + `${sub.dueAt ? ` · vencimento ${sub.dueAt}` : ''}`
    + ` · mensalidade ${formatBRL(sub.monthlyCents)}`);
  return masterListShops(db, token).find(s => s.id === shop.id);
}

export async function masterResetOwnerPassword(db, token, shopId, newPassword) {
  requireMaster(db, token);
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  const owner = db.users.find(u => u.id === shop.ownerId);
  if (!owner) throw new Error('NAO_ENCONTRADO');
  const password = String(newPassword || '');
  if (password.length < 8) throw new Error('SENHA_FRACA');
  owner.salt = uid('salt');
  owner.passwordHash = await hashPassword(password, owner.salt);
  db.sessions = db.sessions.filter(s => s.userId !== owner.id);
  audit(db, 'redefinir_senha_dono', shop.id, shop.slug);
  return { ok: true };
}

export function masterAuditLog(db, token) {
  requireMaster(db, token);
  return [...(db.auditLog || [])].reverse();
}

// ---------- Parte publica (sem dado de cliente) ----------
// Vitrine de uma empresa: so o que o cliente pode ver. Nunca clientes,
// assinantes, telefones de clientes nem agenda de ninguem.
export function publicShop(db, shopId) {
  const shop = db.shops.find(s => s.id === shopId);
  if (!shop) throw new Error('NAO_ENCONTRADO');
  // Assinatura bloqueada/cancelada/teste vencido: vitrine fora do ar.
  // Erro proprio para a tela mostrar indisponivel sem expor o motivo.
  if (!subscriptionState(shop).canPublic) throw new Error('EMPRESA_INDISPONIVEL');
  // Interruptores da vitrine (15/12/2026): bloco desligado pelo dono
  // NAO sai na leitura publica, nem para a tela nem para o SEO. O
  // conteudo continua cadastrado e volta ao religar. O nome da empresa
  // fica sempre (identificacao no topo/rodapé/resumo e SEO); o
  // interruptor identity controla chamada, descricao, segmento e cidade.
  const vis = visibilityOf(shop);
  const vitrine = vitrineOf(shop);
  return {
    id: shop.id,
    name: shop.name,
    slug: shop.slug,
    ...vitrine,
    visibility: vis,
    bookingEnabled: vis.booking,
    // Pagamento pelo site e opcional do dono: so aparece com a
    // liberacao da Kora E a alavanca do dono em Sim. Dono em Nao =
    // sem painel, mesmo liberado; pedido/agendamento segue normal e
    // o pagamento combina pelo WhatsApp ou na loja.
    paymentEnabled: shop.paymentEnabled === true
      && shop.sitePaymentOwnerEnabled === true,
    sitePaymentOwnerEnabled: shop.sitePaymentOwnerEnabled === true,
    // Pix direto so sai com pixEnabled true; desligado, nem o
    // rascunho da chave aparece na leitura publica.
    pixEnabled: shop.pixEnabled === true,
    pixKeyType: shop.pixEnabled === true ? (shop.pixKeyType || '') : '',
    pixKey: shop.pixEnabled === true ? (shop.pixKey || '') : '',
    pixReceiverName: shop.pixEnabled === true
      ? (shop.pixReceiverName || '') : '',
    pixReceiverCity: shop.pixEnabled === true
      ? (shop.pixReceiverCity || '') : '',
    // Entrega/frete configurado pela loja sai na vitrine (e a oferta:
    // retirada, frete fixo, gratis acima de, prazo e area). Desligado,
    // deliveryEnabled falso e nenhum frete e prometido.
    ...deliveryConfigOf(shop),
    segment: vis.identity ? vitrine.segment : '',
    city: vis.identity ? vitrine.city : '',
    description: vis.identity ? vitrine.description : '',
    heroTitle: vis.identity ? vitrine.heroTitle : '',
    promoTitle: vis.promo ? vitrine.promoTitle : '',
    promoText: vis.promo ? vitrine.promoText : '',
    customTextTitle: vis.customText ? vitrine.customTextTitle : '',
    customText: vis.customText ? vitrine.customText : '',
    benefits: vis.benefits ? vitrine.benefits : [],
    instagram: vis.contact ? vitrine.instagram : '',
    coverImage: vis.cover ? vitrine.coverImage : '',
    logoImage: vis.logo ? vitrine.logoImage : '',
    // Fundo desligado nao expoe a imagem ao publico; ela continua
    // guardada no painel para religar quando o dono quiser.
    backgroundImage: vitrine.backgroundEnabled ? vitrine.backgroundImage : '',
    backgroundEnabled: vitrine.backgroundEnabled,
    backgroundIntensity: vitrine.backgroundIntensity,
    units: vis.units ? vitrine.units : [],
    // Carrossel desligado (padrao): a vitrine publica nem recebe os
    // banners, mostra a capa unica de sempre. Ligado sem banner, idem.
    banners: vis.carousel
      ? sanitizeBanners(shop.banners, { lenient: true }) : [],
    // WhatsApp da LOJA e contato publico que o proprio dono cadastrou
    // para a vitrine. Telefone de CLIENTE nunca entra aqui. Contato
    // desligado: nem o numero sai, nem link de WhatsApp e montado.
    whatsapp: vis.contact ? String(shop.whatsapp || '').replace(/\D/g, '') : '',
    hasWhatsapp: vis.contact && Boolean(normalizeWhatsAppDigits(shop.whatsapp)),
    barbers: vis.professionals
      ? db.barbers.filter(b => b.shopId === shopId && b.active).map(b => ({ id: b.id, name: b.name }))
      : [],
    // Regra universal (15/12/2026): indisponivel/esgotado sempre embaixo
    // de tudo; o dono pode esconder esses itens (visibility.unavailable
    // desligado), sem apagar o cadastro.
    services: (vis.services
      ? db.services.filter(s => s.shopId === shopId && (s.active || vis.unavailable))
        .sort((a, b) => (b.active === true) - (a.active === true)) : [])
      .map(s => ({
        id: s.id, name: s.name, durationMin: s.durationMin,
        ...normalizePriceFields(s),
        active: s.active === true,
        description: s.description || '',
        photos: (Array.isArray(s.photos) && s.photos.length
          ? s.photos : (s.photoUrl ? [s.photoUrl] : []))
          .filter(x => isSafeImage(x)).slice(0, MAX_PRODUCT_PHOTOS),
        videoUrl: isSafeVideo(s.videoUrl) ? (s.videoUrl || '') : '',
      })),
    clubPlans: vis.club
      ? (db.clubPlans || []).filter(p => p.shopId === shopId && p.active)
        .map(p => ({ id: p.id, name: p.name, description: p.description || '', imageUrl: isSafeImage(p.imageUrl) ? (p.imageUrl || '') : '', ...normalizePriceFields(p) }))
      : [],
    // Horarios seguem para o calculo de disponibilidade; a APRESENTACAO
    // e de segunda a sabado (domingo fechado por padrao, pedido do
    // Lucas em 15/12/2026), na tela e no schema. Agendamento desligado:
    // horario nenhum sai na leitura publica (auditoria 15/12/2026, B1),
    // coerente com o interruptor, igual aos outros blocos.
    hours: vis.booking ? db.hours.filter(h => h.shopId === shopId) : [],
    // Catalogo publico: foto, nome, preco e esgotado. Nada de cliente.
    // Catalogo desligado: nenhum produto sai (sem carrinho, sem pedido,
    // sem produto opcional no agendamento, sem indicacao no perfil).
    products: vis.catalog
      ? (db.products || [])
        .filter(p => p.shopId === shopId && (p.available || vis.unavailable))
        .sort((a, b) => (b.available === true) - (a.available === true))
        .map(publicProduct)
      : [],
  };
}

// Entrada do cliente pelo link limpo da empresa: /<slug> (antigo ?loja= segue valendo).
export function publicShopBySlug(db, slug) {
  const shop = db.shops.find(s => s.slug === String(slug || '').trim().toLowerCase());
  if (!shop) throw new Error('NAO_ENCONTRADO');
  return publicShop(db, shop.id);
}

// ---------- SEO por empresa (skill seo-tx) ----------
// Titulo unico (negocio + servico + cidade), meta description ate 160
// caracteres com chamada para acao, Open Graph completo e schema
// LocalBusiness so com dados que o dono cadastrou na vitrine (dado nao
// confirmado nao entra). Na demonstracao estatica a pagina monta isso no
// navegador; na versao com banco/dominio, o servidor gera o mesmo conteudo
// no HTML de cada empresa, para Google e WhatsApp lerem sem JavaScript.
const SCHEMA_TYPE_BY_SEGMENT = [
  [/barbearia|barber/i, 'BarberShop'],
  [/sal[aã]o|cabelo|beleza/i, 'HairSalon'],
  [/est[eé]tica|spa/i, 'BeautySalon'],
  [/pet|veterin/i, 'PetStore'],
  [/cl[ií]nica|odonto|sa[uú]de/i, 'MedicalClinic'],
  [/tatuagem|tattoo|piercing/i, 'TattooParlor'],
  [/moda|roupa|loja|vestu[aá]rio/i, 'ClothingStore'],
];
const SCHEMA_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function buildSeo(pub, pageUrl = '') {
  const catalog = pub.mode === 'catalogo';
  const cleanName = value => String(value || '')
    .replace(/\s*\(demonstração\)\s*/gi, '').trim();
  const serviceNames = (pub.services || []).map(s => cleanName(s.name)).filter(Boolean);
  const products = (pub.products || []).filter(p => p?.name);
  const productNames = products.filter(p => p.available).map(p => p.name);
  const mainService = catalog ? 'Catálogo' : (serviceNames[0] || 'Agendamento online');
  const place = pub.city ? ` em ${pub.city}` : '';
  // Titulo unico e contido: nome + oferta principal + cidade. Se ficar
  // longo demais para a busca, corta a oferta, nunca o nome da empresa.
  let title = `${pub.name} | ${mainService}${place}`;
  if (title.length > 65) title = `${pub.name} | ${catalog ? 'Catálogo' : 'Agendamento'}${place}`;
  if (title.length > 65) title = `${pub.name}${place}`;
  const baseDesc = String(pub.description || '').replace(/\s+/g, ' ').trim()
    || `${pub.name}: ${(catalog ? productNames : serviceNames).slice(0, 3).join(', ')
      || (catalog ? 'produtos da loja' : 'serviços com horário marcado')}${place}.`;
  let description = `${baseDesc} ${catalog
    ? 'Veja os produtos e peça pelo WhatsApp.' : 'Agende seu horário online.'}`;
  if (description.length > 160) {
    // Corta em fronteira de palavra: descricao cortada no meio da
    // palavra passa impressao de pagina quebrada na busca.
    description = `${description.slice(0, 157).replace(/\s+\S*$/, '').trimEnd()}...`;
  }
  // Canonical limpo no dominio oficial: koraagenda.com.br/<slug>, sem
  // .html, parametro de cache, campanha ou ancora. Cada empresa tem
  // uma URL canonica so, mesmo aberta pelo link antigo ou da demo.
  let canonical = '';
  try {
    const url = new URL(String(pageUrl || ''));
    if (pub.slug) {
      canonical = `https://koraagenda.com.br/${encodeURIComponent(pub.slug)}`;
    } else {
      canonical = `${url.origin}${url.pathname}`;
    }
  } catch { canonical = ''; }
  const httpsImage = value => (/^https:\/\//i.test(value || '') ? value : '');
  // Imagem de compartilhamento: capa; sem capa, logo, banner ativo ou
  // primeira foto de produto disponivel. Sempre imagem real da empresa.
  const image = httpsImage(pub.coverImage) || httpsImage(pub.logoImage)
    || httpsImage((pub.banners || [])[0]?.image)
    || httpsImage(products.find(p => p.available && httpsImage(p.photoUrl))?.photoUrl)
    || httpsImage(products.find(p => httpsImage(p.photoUrl))?.photoUrl)
    // Sem foto da empresa, compartilhamento nao fica em branco: usa a
    // imagem oficial da Kora (1200x630), nunca foto inventada da loja.
    || 'https://koraagenda.com.br/assets/brand/og-kora.jpg';
  const schemaType = SCHEMA_TYPE_BY_SEGMENT.find(([re]) => re.test(pub.segment || ''))?.[1] || 'LocalBusiness';
  const businessId = canonical ? `${canonical}#business` : undefined;
  // Cidade "Natal/RN" vira localidade + UF; sem UF, so localidade.
  const [locality, region] = String(pub.city || '').split('/').map(x => x.trim());
  const street = pub.units?.find(u => u?.address)?.address || '';
  // Apresentacao de segunda a sabado (15/12/2026): domingo nao entra no
  // schema, mesmo que exista horario tecnico cadastrado.
  const openingHoursSpecification = (pub.hours || [])
    .filter(h => Number.isInteger(h.weekday) && h.weekday >= 1 && h.weekday <= 6
      && /^\d{2}:\d{2}$/.test(h.open || '') && /^\d{2}:\d{2}$/.test(h.close || ''))
    .sort((a, b) => a.weekday - b.weekday)
    .map(h => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: SCHEMA_DAYS[h.weekday], opens: h.open, closes: h.close,
    }));
  const productOffers = products.map(p => ({
    '@type': 'Offer',
    url: canonical ? `${canonical}#produtos` : undefined,
    price: Number.isFinite(p.priceCents) ? (p.priceCents / 100).toFixed(2) : undefined,
    // Sem preco fechado, sem moeda solta no schema (oferta invalida).
    priceCurrency: Number.isFinite(p.priceCents) ? 'BRL' : undefined,
    availability: p.available
      ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    seller: businessId ? { '@id': businessId } : undefined,
    itemOffered: {
      '@type': 'Product',
      name: p.name,
      description: String(p.description || '').replace(/\s+/g, ' ').trim().slice(0, 300) || undefined,
      category: p.category || undefined,
      image: [...new Set([p.photoUrl, ...(p.photos || [])].map(httpsImage).filter(Boolean))].slice(0, 5).length
        ? [...new Set([p.photoUrl, ...(p.photos || [])].map(httpsImage).filter(Boolean))].slice(0, 5)
        : undefined,
      brand: { '@type': 'Brand', name: pub.name },
    },
  }));
  const serviceOffers = (pub.services || []).map(service => {
    const name = cleanName(service.name);
    const cents = closedPriceCents(service);
    return {
      '@type': 'Offer',
      url: canonical ? `${canonical}#agendar` : undefined,
      // Preco so quando o dono cadastrou valor fechado; "Consultar
      // valor" nao vira numero inventado no schema.
      price: cents !== null ? (cents / 100).toFixed(2) : undefined,
      priceCurrency: cents !== null ? 'BRL' : undefined,
      itemOffered: {
        '@type': 'Service',
        name,
        serviceType: name,
        provider: businessId ? { '@id': businessId } : undefined,
        areaServed: locality || undefined,
      },
    };
  }).filter(offer => offer.itemOffered.name);
  const schema = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    '@id': businessId,
    name: pub.name,
    description: baseDesc.slice(0, 300),
    url: canonical || undefined,
    image: image || undefined,
    logo: httpsImage(pub.logoImage) || undefined,
    slogan: pub.heroTitle || undefined,
    telephone: normalizeWhatsAppDigits(pub.whatsapp) ? `+${normalizeWhatsAppDigits(pub.whatsapp)}` : undefined,
    sameAs: pub.instagram ? [`https://www.instagram.com/${pub.instagram}/`] : undefined,
    address: (street || locality)
      ? {
          '@type': 'PostalAddress',
          streetAddress: street || undefined,
          addressLocality: locality || undefined,
          addressRegion: region || undefined,
          addressCountry: region ? 'BR' : undefined,
        }
      : undefined,
    areaServed: locality || undefined,
    openingHoursSpecification: openingHoursSpecification.length
      ? openingHoursSpecification : undefined,
    makesOffer: catalog ? productOffers : serviceOffers,
  };
  return {
    title,
    description,
    canonical,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
    og: {
      'og:title': title,
      'og:description': description,
      'og:type': 'website',
      'og:site_name': pub.name,
      'og:url': canonical,
      'og:image': image,
      'og:image:alt': image ? `Foto de capa de ${pub.name}` : '',
      'og:locale': 'pt_BR',
    },
    twitter: {
      'twitter:card': image ? 'summary_large_image' : 'summary',
      'twitter:title': title,
      'twitter:description': description,
      'twitter:image': image,
      'twitter:image:alt': image ? `Foto de capa de ${pub.name}` : '',
    },
    schema,
  };
}

// Validacao unica do WhatsApp da loja (auditoria UX 20/12/2026, V9):
// vitrine, pedido e agendamento usam a mesma regra. Numero com DDD
// (10 ou 11 digitos) ganha o 55; fora de 12 a 13 digitos, nao e
// WhatsApp valido e nenhum botao/link nasce dele.
export function normalizeWhatsAppDigits(whatsapp) {
  let digits = String(whatsapp || '').replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits.length >= 12 && digits.length <= 13 ? digits : '';
}

// Link wa.me com resumo pre-preenchido para o WhatsApp da loja.
// Sem WhatsApp cadastrado (ou invalido), retorna null e a tela so confirma.
export function buildWhatsAppLink(whatsapp, summary) {
  const digits = normalizeWhatsAppDigits(whatsapp);
  if (!digits) return null;
  const dateBR = String(summary.date || '').split('-').reverse().join('/');
  // Nome com quebra de linha vira uma linha so (auditoria 15/12/2026,
  // B2): ninguem injeta linha falsa no resumo que a loja recebe.
  const lines = [
    `Olá, ${oneLine(summary.shopName)}! Acabei de agendar pelo site.`,
    `Nome: ${oneLine(summary.clientName)}`,
    `Serviço: ${oneLine(summary.serviceName)}`,
    `Profissional: ${oneLine(summary.barberName)}`,
    `Data: ${oneLine(dateBR)} às ${oneLine(summary.time)}`,
  ];
  const products = Array.isArray(summary.products) ? summary.products : [];
  // Produto "Consultar valor" junto do agendamento tambem nao vira
  // R$ 0,00 (G2): item e total dizem "a consultar"/parcial.
  const unpricedProduct = i => !(i.priceCents > 0) && !(i.subtotalCents > 0);
  const hasUnpricedProducts = products.some(unpricedProduct);
  const partialSuffix = hasUnpricedProducts ? ' + itens a consultar' : '';
  if (products.length) {
    lines.push('Produtos para comprar junto:');
    for (const i of products) {
      lines.push(`- ${i.qty}x ${oneLine(i.name)}${i.size ? ` (tamanho ${oneLine(i.size)})` : ''} · ${unpricedProduct(i) ? 'a consultar' : formatBRL(i.subtotalCents)}`);
    }
    lines.push((summary.productsTotalCents || 0) > 0
      ? `Total ${hasUnpricedProducts ? 'parcial ' : ''}dos produtos: ${formatBRL(summary.productsTotalCents)}${partialSuffix}`
      : 'Total dos produtos: a consultar');
    // Servico sem preco fechado ("Consultar valor") nao entra em total
    // inventado: os produtos vao a parte, como no resumo da tela.
    if (summary.servicePriceLabel) lines.push(`Serviço: ${oneLine(summary.servicePriceLabel)}`);
    if (summary.totalCents !== null && summary.totalCents !== undefined
      && !summary.promo) {
      lines.push(`Total geral${hasUnpricedProducts ? ' parcial' : ''}: ${formatBRL(summary.totalCents)}${partialSuffix}`);
    }
  }
  // Codigo promocional: a loja ve o codigo usado, o desconto e o total
  // final. Servico "Consultar valor": desconto so sobre os produtos com
  // preco, dito na mensagem para nao inventar preco do servico.
  if (summary.promo) {
    const promo = summary.promo;
    if (promo.applied && summary.discountCents > 0) {
      lines.push(`Código promocional ${oneLine(promo.code)}: -${formatBRL(summary.discountCents)}`);
      if (summary.totalCents !== null && summary.totalCents !== undefined) {
        lines.push(`Total final${hasUnpricedProducts ? ' parcial' : ''}: ${formatBRL(summary.totalCents)}${partialSuffix}`);
      } else if (summary.productsFinalCents !== null
        && summary.productsFinalCents !== undefined) {
        lines.push(summary.productsFinalCents > 0
          ? `Total dos produtos com desconto: ${formatBRL(summary.productsFinalCents)}${partialSuffix}`
          : 'Total dos produtos com desconto: a consultar');
        lines.push('O valor do serviço é confirmado com a empresa; o desconto valeu sobre os produtos.');
      }
    } else {
      lines.push(`Código promocional informado: ${oneLine(promo.code)}`);
      lines.push('O desconto vale sobre itens com preço; o valor do serviço é confirmado com a empresa.');
    }
  } else if (!products.length && summary.totalCents !== null
    && summary.totalCents !== undefined && summary.servicePriceCents != null) {
    lines.push(`Total: ${formatBRL(summary.totalCents)}`);
  }
  const text = lines.join('\n');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function toMin(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }
function toHHMM(min) { return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`; }

// Horarios livres de um barbeiro num dia. Retorna so horarios, nunca quem agendou.
export function publicAvailability(db, shopId, barberId, serviceId, dateISO, now = new Date()) {
  const pub = publicShop(db, shopId);
  if (!pub.bookingEnabled) throw new Error('AGENDAMENTO_DESLIGADO');
  // Horizonte maximo de 92 dias (auditoria 15/12/2026, A2), mesmo
  // limite do banco real: alem disso, nenhum horario e oferecido.
  const parsedDate = parseISODate(dateISO);
  if (!parsedDate) return [];
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if ((parsedDate.utc - todayUtc) / 864e5 > BOOKING_HORIZON_DAYS) return [];
  const service = pub.services.find(s => s.id === serviceId);
  const barber = pub.barbers.find(b => b.id === barberId);
  if (!service || service.active === false || !barber) throw new Error('NAO_ENCONTRADO');
  const date = new Date(`${dateISO}T12:00:00`);
  const dayHours = pub.hours.find(h => h.weekday === date.getDay());
  if (!dayHours?.open) return [];
  const open = toMin(dayHours.open), close = toMin(dayHours.close);
  const busy = [
    ...db.appointments
      .filter(a => a.shopId === shopId && a.barberId === barberId && a.date === dateISO && a.status !== 'cancelado')
      .map(a => [toMin(a.time), toMin(a.time) + a.durationMin]),
    ...db.blocks
      .filter(b => b.shopId === shopId && b.date === dateISO && (!b.barberId || b.barberId === barberId))
      .map(b => [toMin(b.from), toMin(b.to)]),
  ];
  const slots = [];
  for (let t = open; t + service.durationMin <= close; t += 30) {
    const end = t + service.durationMin;
    if (busy.some(([bs, be]) => t < be && bs < end)) continue;
    const slotDate = new Date(`${dateISO}T${toHHMM(t)}:00`);
    if (slotDate <= now) continue;
    slots.push(toHHMM(t));
  }
  return slots;
}

// Agendamento: o cliente ve tudo e escolhe livremente sem login, mas so
// FINALIZA logado na conta de cliente dele. Sem sessao de cliente valida,
// nada e gravado. Nome/telefone vem da conta, nunca de campo solto da tela.
export function publicBook(db, { shopId, barberId, serviceId, date, time, customerToken, products, promoCode }, now = new Date()) {
  let account;
  try { account = requireCustomer(db, customerToken).account; }
  catch {
    return { ok: false, error: 'Entre ou crie sua conta de cliente para confirmar o agendamento.' };
  }
  const qtyError = productQtyError(products);
  if (qtyError) return { ok: false, reason: 'quantidade_invalida', error: qtyError };
  const name = account.name;
  // Horizonte de 92 dias tambem na confirmacao, com mensagem clara
  // (a disponibilidade ja nao oferece, mas chamada direta nao passa).
  const parsedDate = parseISODate(date);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  if (!parsedDate || (parsedDate.utc - todayUtc) / 864e5 > BOOKING_HORIZON_DAYS) {
    return {
      ok: false, reason: 'fora_do_horizonte',
      error: `Só dá para agendar até ${BOOKING_HORIZON_DAYS} dias para frente. Escolha uma data mais perto.`,
    };
  }
  let slots;
  try { slots = publicAvailability(db, shopId, barberId, serviceId, date, now); }
  catch (e) {
    if (e.message === 'AGENDAMENTO_DESLIGADO') {
      return { ok: false, error: 'Agendamento online desligado nesta empresa no momento. Fale direto com a empresa.' };
    }
    if (e.message === 'EMPRESA_INDISPONIVEL') {
      return { ok: false, error: 'Agendamentos temporariamente indisponíveis nesta empresa.' };
    }
    return { ok: false, error: 'Empresa, profissional ou serviço não encontrado.' };
  }
  if (!slots.includes(time)) return { ok: false, error: 'Esse horário acabou de ser ocupado. Escolha outro.' };
  // Teto anti-spam (auditoria 15/12/2026, A2): no maximo 10
  // agendamentos futuros ativos da mesma conta nesta empresa. Teto
  // alto de proposito, so barra travar a agenda; cancelar libera vaga.
  const futureActive = db.appointments.filter(a => a.shopId === shopId
    && a.customerAccountId === account.id && a.status === 'confirmado'
    && new Date(`${a.date}T${a.time}:00`) > now).length;
  if (futureActive >= MAX_FUTURE_ACTIVE_APPOINTMENTS) {
    return {
      ok: false, reason: 'limite_agendamentos',
      error: `Você já tem ${MAX_FUTURE_ACTIVE_APPOINTMENTS} agendamentos marcados nesta empresa. Cancele um deles para marcar outro.`,
    };
  }
  const service = db.services.find(s => s.id === serviceId && s.shopId === shopId);
  // Produtos opcionais e codigo promocional validados ANTES de gravar
  // qualquer coisa: codigo invalido/expirado/esgotado nao agenda nem
  // consome uso. Desconto sai dos precos cadastrados, nunca da tela.
  const pub = publicShop(db, shopId);
  const { extras, servicePriceCents, baseCents } = bookingPromoBase(pub, serviceId, products);
  const applied = applyPromo(db, shopId, promoCode, baseCents, now, { customerAccountId: account.id });
  if (!applied.ok) return { ok: false, error: applied.error, reason: applied.reason };
  const promoApplied = Boolean(applied.promo) && baseCents > 0;
  const discountCents = promoApplied ? applied.discountCents : 0;
  const promoSummary = applied.promo ? {
    ...applied.promo, discountCents, applied: promoApplied,
    appliesTo: servicePriceCents !== null ? 'servico_e_produtos' : 'produtos',
    note: servicePriceCents === null
      ? 'O valor do serviço é confirmado com a empresa; o desconto vale sobre os produtos com preço.'
      : '',
  } : null;
  // Cliente da empresa vinculado a conta: reaproveita o cadastro daquela
  // empresa (inclusive um antigo sem conta, pelo telefone) e atualiza
  // nome/telefone. Cadastro ligado a OUTRA conta nunca e tomado.
  const client = linkClientToAccount(db, shopId, account);
  const productsFinalCents = servicePriceCents === null
    ? Math.max(0, extras.totalCents - discountCents) : null;
  const finalTotalCents = servicePriceCents === null
    ? null : Math.max(0, servicePriceCents + extras.totalCents - discountCents);
  const appt = {
    id: uid('appt'), shopId, barberId, serviceId, clientId: client.id,
    customerAccountId: account.id,
    clientName: name, clientPhone: account.phone, date, time,
    durationMin: service.durationMin, status: 'confirmado',
    products: extras.items, productsTotalCents: extras.totalCents,
    // Codigo usado fica no agendamento que o dono ve na agenda.
    promoCode: promoSummary?.code || '',
    promoId: promoApplied ? applied.promoRecord.id : null,
    subtotalCents: baseCents, discountCents, finalTotalCents, productsFinalCents,
    createdAt: new Date().toISOString(),
  };
  db.appointments.push(appt);
  // Uso registrado so quando o desconto realmente valeu sobre algo com
  // preco: servico "Consultar valor" sem produtos nao consome o codigo.
  if (promoApplied) {
    recordPromoUse(db, {
      promo: applied.promoRecord, shopId, kind: 'agendamento', refId: appt.id,
      customerName: name, customerPhone: account.phone,
      customerAccountId: account.id,
      subtotalCents: baseCents, discountCents,
      finalCents: Math.max(0, baseCents - discountCents),
    });
  }
  const shop = db.shops.find(s => s.id === shopId);
  const barber = db.barbers.find(b => b.id === barberId && b.shopId === shopId);
  const summary = {
    shopName: shop.name, serviceName: service.name, barberName: barber.name,
    clientName: name, date, time,
    servicePriceLabel: normalizePriceFields(service).priceLabel,
    servicePriceCents,
    products: extras.items,
    productsTotalCents: extras.totalCents,
    productsTotalLabel: extras.totalLabel,
    productsFinalCents,
    promo: promoSummary,
    subtotalCents: baseCents,
    discountCents,
    discountLabel: formatBRL(discountCents),
    totalCents: finalTotalCents,
  };
  return {
    ok: true, appointmentId: appt.id, summary,
    // Contato desligado: agendamento confirma, mas nenhum link de
    // WhatsApp e montado com o numero guardado da empresa.
    whatsappUrl: pub.visibility.contact
      ? buildWhatsAppLink(shop.whatsapp, summary) : null,
  };
}
