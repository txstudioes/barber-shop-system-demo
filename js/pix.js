// Pix direto da Kora (17/12/2026): validacao/normalizacao de chave,
// BR Code estatico (copia e cola) e QR Code gerado aqui mesmo, sem
// biblioteca, sem rede e sem servico externo. Codigo proprio; as
// tabelas sao constantes das especificacoes (BR Code do Banco
// Central e QR Code ISO/IEC 18004, modo byte, correcao nivel M).
//
// Quem for importar no navegador usa a versao de cache combinada:
//   import { buildPixPayload, qrSvg } from './pix.js?v=20261219e';
//
// Uso tipico:
//   const payload = buildPixPayload({
//     key: 'loja@exemplo.com.br', keyType: 'email',
//     amountCents: 11990, receiverName: 'Loja Exemplo',
//     city: 'Vila Velha', txid: 'pedido123',
//   });
//   elemento.innerHTML = qrSvg(payload);
//   // e o payload vai no campo "Pix copia e cola".

export class PixError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PixError';
    this.code = code;
  }
}

export const PIX_KEY_TYPES = Object.freeze([
  'cpf', 'cnpj', 'email', 'telefone', 'aleatoria',
]);

const fail = (code, message) => { throw new PixError(code, message); };
const onlyDigits = value => String(value).replace(/\D/g, '');
const stripAccents = value => String(value)
  .normalize('NFD').replace(/\p{M}/gu, '');

// ------------------------------------------------------------------
// Chave Pix: normalizacao e validacao por tipo
// ------------------------------------------------------------------

const TYPE_ALIASES = {
  cpf: 'cpf', cnpj: 'cnpj', email: 'email', 'e-mail': 'email',
  telefone: 'telefone', celular: 'telefone', phone: 'telefone',
  aleatoria: 'aleatoria', random: 'aleatoria', evp: 'aleatoria',
};

function normalizeKeyType(type) {
  if (type === undefined || type === null || type === '') return null;
  const clean = stripAccents(String(type)).trim().toLowerCase();
  const found = TYPE_ALIASES[clean];
  if (!found) fail('pix_key_type_invalid', 'Tipo de chave Pix inválido.');
  return found;
}

// Digitos verificadores de CPF (modulo 11, pesos 10..2 e 11..2).
export function isValidCpf(value) {
  const digits = onlyDigits(value ?? '');
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  const check = upto => {
    let sum = 0;
    for (let i = 0; i < upto; i++) sum += Number(digits[i]) * (upto + 1 - i);
    return ((sum * 10) % 11) % 10 === Number(digits[upto]);
  };
  return check(9) && check(10);
}

// Digitos verificadores de CNPJ (modulo 11, pesos 5..2/9..2 e 6..2/9..2).
export function isValidCnpj(value) {
  const digits = onlyDigits(value ?? '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;
  const check = upto => {
    let sum = 0;
    for (let i = 0; i < upto; i++) {
      sum += Number(digits[i]) * (((upto - i - 1) % 8) + 2);
    }
    const rest = sum % 11;
    return (rest < 2 ? 0 : 11 - rest) === Number(digits[upto]);
  };
  return check(12) && check(13);
}

function normalizeCpf(raw) {
  const digits = onlyDigits(raw);
  if (!isValidCpf(digits)) {
    fail('pix_key_invalid', 'Chave Pix CPF inválida: confira os dígitos.');
  }
  return digits;
}

function normalizeCnpj(raw) {
  const digits = onlyDigits(raw);
  if (!isValidCnpj(digits)) {
    fail('pix_key_invalid', 'Chave Pix CNPJ inválida: confira os dígitos.');
  }
  return digits;
}

function normalizeEmail(raw) {
  const email = String(raw).trim().toLowerCase();
  // Chave Pix tem no maximo 77 caracteres no BR Code.
  const [local, domain, ...extra] = email.split('@');
  const labels = domain ? domain.split('.') : [];
  const ok = email.length <= 77 && extra.length === 0 && local && domain
    && local.length <= 64
    && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    && !local.startsWith('.') && !local.endsWith('.')
    && !local.includes('..')
    && labels.length >= 2
    && labels.every(label => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
    && /^[a-z]{2,}$/.test(labels[labels.length - 1]);
  if (!ok) fail('pix_key_invalid', 'Chave Pix e-mail inválida.');
  return email;
}

// DDDs em uso no Brasil (plano de numeracao da Anatel).
const VALID_DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28,
  31, 32, 33, 34, 35, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49,
  51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89,
  91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

function normalizeTelefone(raw) {
  const text = String(raw).trim();
  if (/[a-z]/i.test(text)) {
    fail('pix_key_invalid', 'Chave Pix telefone inválida.');
  }
  let digits = onlyDigits(text);
  if (text.startsWith('+')) {
    // Com codigo do pais, so aceita Brasil (+55).
    if (!digits.startsWith('55')) {
      fail('pix_key_invalid', 'Chave Pix telefone precisa ser do Brasil (+55).');
    }
    digits = digits.slice(2);
  } else if ((digits.length === 12 || digits.length === 13)
    && digits.startsWith('55')) {
    digits = digits.slice(2); // 55 + DDD + numero, sem o sinal de +
  }
  const ddd = Number(digits.slice(0, 2));
  const subscriber = digits.slice(2);
  const okSubscriber = (subscriber.length === 9 && subscriber[0] === '9')
    || (subscriber.length === 8 && /^[2-5]/.test(subscriber));
  if (!VALID_DDDS.has(ddd) || !okSubscriber) {
    fail('pix_key_invalid',
      'Chave Pix telefone inválida: use DDD + número, ex.: (27) 99999-0000.');
  }
  return `+55${digits}`;
}

function normalizeAleatoria(raw) {
  const text = String(raw).trim().toLowerCase();
  const hex = /^[0-9a-f]{32}$/.test(text) ? text : text.replace(/-/g, '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
    .test(text) && !/^[0-9a-f]{32}$/.test(text)) {
    fail('pix_key_invalid',
      'Chave Pix aleatória inválida: ela tem formato de UUID.');
  }
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16),
    hex.slice(16, 20), hex.slice(20)].join('-');
}

const NORMALIZERS = {
  cpf: normalizeCpf, cnpj: normalizeCnpj, email: normalizeEmail,
  telefone: normalizeTelefone, aleatoria: normalizeAleatoria,
};

// Descobre o tipo pelo formato. So devolve tipo se a chave tambem for
// valida naquele tipo; 11 digitos ambiguos (CPF ou celular com DDD)
// preferem CPF quando os digitos verificadores fecham. Quem sabe o
// tipo deve passar o tipo e nao depender da deteccao.
export function detectPixKeyType(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const candidates = [];
  if (text.includes('@')) candidates.push('email');
  else if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(text)
    || /^[0-9a-f]{32}$/i.test(text)) candidates.push('aleatoria');
  else if (text.startsWith('+') || text.includes('(')) candidates.push('telefone');
  else if (text.includes('/')) candidates.push('cnpj');
  else {
    const digits = onlyDigits(text);
    if (digits.length === 14) candidates.push('cnpj');
    else if (digits.length === 11) candidates.push('cpf', 'telefone');
    else if (digits.length === 10 || digits.length === 12
      || digits.length === 13) candidates.push('telefone');
  }
  for (const type of candidates) {
    try {
      NORMALIZERS[type](text);
      return type;
    } catch { /* tenta o proximo candidato */ }
  }
  return null;
}

// Normaliza a chave e devolve { type, key } ja no formato que entra
// no BR Code: CPF/CNPJ so digitos, e-mail minusculo, telefone
// +55DDDnumero, aleatoria UUID minusculo. Lanca PixError se invalida.
export function normalizePixKey(value, type) {
  const wanted = normalizeKeyType(type);
  const text = String(value ?? '').trim();
  if (!text) fail('pix_key_invalid', 'Informe a chave Pix.');
  const resolved = wanted || detectPixKeyType(text);
  if (!resolved) {
    fail('pix_key_invalid',
      'Chave Pix não reconhecida: confira o formato ou informe o tipo.');
  }
  const key = NORMALIZERS[resolved](text);
  if (key.length > 77) fail('pix_key_invalid', 'Chave Pix longa demais.');
  return { type: resolved, key };
}

export function validatePixKey(value, type) {
  try {
    normalizePixKey(value, type);
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------
// BR Code estatico (EMV / Manual de Iniciacao do Pix)
// ------------------------------------------------------------------

// CRC16-CCITT (polinomio 0x1021, inicio 0xFFFF, sem reflexao).
// Devolve 4 caracteres hexadecimais maiusculos, como vai no campo 63.
export function crc16Ccitt(text) {
  let crc = 0xFFFF;
  for (const ch of String(text)) {
    crc ^= ch.charCodeAt(0) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Nome/cidade/descricao: sem acento, so letras, numeros e espaco.
export function sanitizePixText(value, maxLength) {
  const clean = stripAccents(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return maxLength ? clean.slice(0, maxLength).trim() : clean;
}

// txid estatico: letras e numeros, ate 25; vazio vira "***"
// (convencao do BR Code para "sem txid informado").
export function sanitizeTxid(value) {
  const clean = String(value ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
  return clean || '***';
}

const tlv = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;

function amountField(amountCents) {
  if (amountCents === undefined || amountCents === null
    || amountCents === '' || amountCents === 0) return '';
  if (!Number.isSafeInteger(amountCents) || amountCents < 0
    || amountCents > 999999999999) {
    fail('pix_amount_invalid',
      'Valor do Pix inválido: informe centavos inteiros, ex.: 11990.');
  }
  const reais = Math.floor(amountCents / 100);
  const cents = String(amountCents % 100).padStart(2, '0');
  return tlv('54', `${reais}.${cents}`);
}

// Monta o Pix copia e cola estatico (reutilizavel, campo 01 = 11).
// amountCents e opcional: sem valor, quem paga digita o valor.
// receiverName corta em 25 e city em 15, sem acento, como manda o
// BR Code. description e opcional e precisa caber no template 26
// (maximo de 99 caracteres junto com GUI e chave).
export function buildPixPayload(options = {}) {
  const keyInput = options.key ?? options.pixKey ?? options.chave;
  const typeInput = options.keyType ?? options.type ?? options.tipo;
  const { key } = normalizePixKey(keyInput, typeInput);

  const name = sanitizePixText(
    options.receiverName ?? options.name ?? options.nome, 25);
  if (!name) fail('pix_receiver_invalid', 'Informe o nome de quem recebe o Pix.');
  const city = sanitizePixText(options.city ?? options.cidade, 15);
  if (!city) fail('pix_city_invalid', 'Informe a cidade de quem recebe o Pix.');

  let merchant = tlv('00', 'BR.GOV.BCB.PIX') + tlv('01', key);
  const description = sanitizePixText(
    options.description ?? options.descricao);
  if (description) {
    const withDescription = merchant + tlv('02', description);
    if (withDescription.length > 99) {
      fail('pix_description_too_long',
        'Descrição longa demais para caber junto da chave Pix.');
    }
    merchant = withDescription;
  }
  if (merchant.length > 99) {
    fail('pix_key_invalid', 'Chave Pix longa demais para o BR Code.');
  }

  const amount = amountField(
    options.amountCents ?? options.valueCents ?? options.valorCentavos);
  const txid = sanitizeTxid(options.txid);

  const payload = [
    tlv('00', '01'),          // formato do payload
    tlv('01', '11'),          // estatico, reutilizavel
    tlv('26', merchant),      // conta Pix (GUI + chave [+ descricao])
    tlv('52', '0000'),        // categoria do recebedor
    tlv('53', '986'),         // moeda: real
    amount,                   // valor (opcional)
    tlv('58', 'BR'),          // pais
    tlv('59', name),          // nome, ate 25
    tlv('60', city),          // cidade, ate 15
    tlv('62', tlv('05', txid)),
    '6304',                   // CRC entra logo abaixo
  ].join('');
  return payload + crc16Ccitt(payload);
}

// ------------------------------------------------------------------
// QR Code proprio: modo byte (UTF-8), correcao nivel M, versoes 1-20
// (a versao 10 ja guarda 213 bytes; a 20, 666: sobra para qualquer
// payload Pix, que fica perto de 200 caracteres).
// ------------------------------------------------------------------

export const QR_MAX_VERSION = 20;

// Constantes da especificacao QR para o nivel M, por versao (1..20):
// codewords de correcao por bloco e quantidade de blocos.
const EC_PER_BLOCK_M = [0,
  10, 16, 26, 18, 24, 16, 18, 22, 22, 26,
  30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const NUM_BLOCKS_M = [0,
  1, 1, 1, 2, 2, 4, 4, 4, 5, 5,
  5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

const rawDataModules = version => {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  return result;
};

const totalCodewords = version => Math.floor(rawDataModules(version) / 8);
const dataCodewords = version => totalCodewords(version)
  - EC_PER_BLOCK_M[version] * NUM_BLOCKS_M[version];

// Quantos bytes cabem numa versao (cabecalho: modo 4 bits + tamanho
// 8 bits ate a versao 9, 16 bits da 10 em diante).
export function qrByteCapacity(version) {
  if (!Number.isInteger(version) || version < 1 || version > QR_MAX_VERSION) {
    fail('qr_version_invalid', `Versão de QR inválida: ${version}.`);
  }
  const headerBits = 4 + (version <= 9 ? 8 : 16);
  return Math.floor((dataCodewords(version) * 8 - headerBits) / 8);
}

// --- Reed-Solomon sobre GF(256), polinomio primitivo 0x11D --------
const GF_EXP = new Array(512);
const GF_LOG = new Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11D;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}
const gfMul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
  }
  return result;
}

// --- Codificacao dos dados em codewords intercalados ---------------
function encodeCodewords(bytes, version) {
  const capacityBits = dataCodewords(version) * 8;
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // modo byte
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, capacityBits - bits.length)); // terminador
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  }
  for (let pad = 0xEC; data.length < dataCodewords(version); pad ^= 0xEC ^ 0x11) {
    data.push(pad);
  }

  // Divide em blocos (curtos primeiro), calcula a correcao de cada
  // um e intercala dados e correcao, como manda a especificacao.
  const numBlocks = NUM_BLOCKS_M[version];
  const ecPerBlock = EC_PER_BLOCK_M[version];
  const shortBlockLen = Math.floor(totalCodewords(version) / numBlocks);
  const numShort = numBlocks - (totalCodewords(version) % numBlocks);
  const divisor = rsDivisor(ecPerBlock);
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < numBlocks; i++) {
    const dataLen = shortBlockLen - ecPerBlock + (i >= numShort ? 1 : 0);
    const blockData = data.slice(offset, offset + dataLen);
    offset += dataLen;
    blocks.push({ data: blockData, ec: rsRemainder(blockData, divisor) });
  }
  const result = [];
  const maxData = Math.max(...blocks.map(block => block.data.length));
  for (let i = 0; i < maxData; i++) {
    for (const block of blocks) {
      if (i < block.data.length) result.push(block.data[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const block of blocks) result.push(block.ec[i]);
  }
  return result;
}

// --- Desenho da matriz ---------------------------------------------
function alignmentCenters(version, size) {
  if (version === 1) return [];
  const num = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26
    : Math.floor((version * 4 + num * 2 + 1) / (num * 2 - 2)) * 2;
  const centers = [6];
  for (let i = 1, pos = size - 7; i < num; i++, pos -= step) {
    centers.splice(1, 0, pos);
  }
  return centers.sort((a, b) => a - b);
}

const getBit = (value, index) => ((value >>> index) & 1) === 1;

// Informacao de formato: nivel M (00) + mascara, BCH(15,5), mascara
// 0x5412. Desenhada nas duas copias ao redor dos localizadores.
function drawFormatBits(modules, isFunction, mask) {
  const size = modules.length;
  const data = mask; // nivel M = 0b00 nos 2 bits altos
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const set = (x, y, dark) => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };
  for (let i = 0; i <= 5; i++) set(8, i, getBit(bits, i));
  set(8, 7, getBit(bits, 6));
  set(8, 8, getBit(bits, 7));
  set(7, 8, getBit(bits, 8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, getBit(bits, i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, getBit(bits, i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, getBit(bits, i));
  set(8, size - 8, true); // modulo escuro fixo
}

function baseMatrix(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => {
    if (x >= 0 && x < size && y >= 0 && y < size) {
      modules[y][x] = dark;
      isFunction[y][x] = true;
    }
  };
  // Linhas de sincronismo (timing).
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // Localizadores dos tres cantos, com separador claro ao redor.
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  }
  // Padroes de alinhamento (menos onde cairia num localizador).
  const centers = alignmentCenters(version, size);
  for (const cy of centers) {
    for (const cx of centers) {
      const corner = (cx === centers[0] && cy === centers[0])
        || (cx === centers[0] && cy === centers[centers.length - 1])
        || (cx === centers[centers.length - 1] && cy === centers[0]);
      if (corner) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // Informacao de versao, da versao 7 em diante: BCH(18,6).
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = getBit(bits, i);
      set(size - 11 + (i % 3), Math.floor(i / 3), dark);
      set(Math.floor(i / 3), size - 11 + (i % 3), dark);
    }
  }
  drawFormatBits(modules, isFunction, 0); // reserva o espaco do formato
  return { modules, isFunction, size };
}

const MASK_FORMULAS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  x => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function placeData(base, codewords, mask) {
  const { isFunction, size } = base;
  const modules = base.modules.map(row => [...row]);
  const totalBits = codewords.length * 8;
  let bitIndex = 0;
  // Zigzag de baixo para cima em pares de colunas, pulando a coluna 6.
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (isFunction[y][x]) continue;
        let dark = false; // bits restantes (remainder) entram claros
        if (bitIndex < totalBits) {
          dark = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex++;
        }
        if (MASK_FORMULAS[mask](x, y)) dark = !dark;
        modules[y][x] = dark;
      }
    }
  }
  drawFormatBits(modules, isFunction.map(row => [...row]), mask);
  return modules;
}

// Penalidades da especificacao para escolher a mascara mais legivel:
// sequencias longas, blocos 2x2, padrao parecido com localizador e
// proporcao de modulos escuros longe de 50%.
function penaltyScore(modules) {
  const size = modules.length;
  let penalty = 0;
  const lines = [...modules];
  for (let x = 0; x < size; x++) lines.push(modules.map(row => row[x]));
  for (const line of lines) {
    let runColor = line[0];
    let runLength = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === runColor) runLength++;
      else {
        if (runLength >= 5) penalty += 3 + (runLength - 5);
        runColor = line[i];
        runLength = 1;
      }
    }
    for (let i = 0; i + 7 <= size; i++) {
      const pattern = [1, 0, 1, 1, 1, 0, 1];
      if (!pattern.every((bit, j) => line[i + j] === Boolean(bit))) continue;
      const lightBefore = [1, 2, 3, 4]
        .every(k => i - k < 0 || !line[i - k]);
      const lightAfter = [0, 1, 2, 3]
        .every(k => i + 7 + k >= size || !line[i + 7 + k]);
      if (lightBefore || lightAfter) penalty += 40;
    }
  }
  let darkCount = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) darkCount++;
      if (x + 1 < size && y + 1 < size
        && modules[y][x] === modules[y][x + 1]
        && modules[y][x] === modules[y + 1][x]
        && modules[y][x] === modules[y + 1][x + 1]) penalty += 3;
    }
  }
  const total = size * size;
  const k = Math.max(0,
    Math.ceil(Math.abs(darkCount * 20 - total * 10) / total) - 1);
  return penalty + k * 10;
}

// Gera a matriz do QR: modules[y][x] true = modulo escuro.
// options: { version, mask } para forcar (testes); sem isso escolhe
// a menor versao que cabe e a mascara de menor penalidade.
export function qrMatrix(text, options = {}) {
  const value = String(text ?? '');
  if (!value) fail('qr_text_empty', 'Informe o texto do QR Code.');
  const bytes = new TextEncoder().encode(value);

  let version = options.version;
  if (version === undefined || version === null) {
    version = 1;
    while (version <= QR_MAX_VERSION && bytes.length > qrByteCapacity(version)) {
      version++;
    }
    if (version > QR_MAX_VERSION) {
      fail('qr_payload_too_large',
        'Texto longo demais para o QR Code (maximo de 666 bytes).');
    }
  } else {
    if (bytes.length > qrByteCapacity(version)) {
      fail('qr_payload_too_large',
        `Texto não cabe na versão ${version} do QR Code.`);
    }
  }
  if (options.mask !== undefined && options.mask !== null
    && (!Number.isInteger(options.mask) || options.mask < 0 || options.mask > 7)) {
    fail('qr_mask_invalid', 'Mascara do QR Code precisa ser de 0 a 7.');
  }

  const base = baseMatrix(version);
  const codewords = encodeCodewords(bytes, version);
  const masks = options.mask === undefined || options.mask === null
    ? [0, 1, 2, 3, 4, 5, 6, 7] : [options.mask];
  let best = null;
  for (const mask of masks) {
    const modules = placeData(base, codewords, mask);
    const penalty = penaltyScore(modules);
    if (!best || penalty < best.penalty) best = { mask, modules, penalty };
  }
  return {
    version, size: base.size, mask: best.mask, modules: best.modules,
  };
}

const escapeXml = value => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const validColor = (value, fallback) => {
  if (value === undefined || value === null) return fallback;
  if (/^#[0-9a-f]{3,8}$/i.test(value) || /^[a-z]+$/i.test(value)) return value;
  fail('qr_color_invalid', 'Cor do QR Code inválida.');
};

// SVG do QR pronto para innerHTML, com zona de silencio (margin em
// modulos, padrao 4) e sem nenhuma referencia externa.
export function qrSvg(text, options = {}) {
  const margin = options.margin ?? 4;
  if (!Number.isInteger(margin) || margin < 0 || margin > 16) {
    fail('qr_margin_invalid', 'Margem do QR Code precisa ser de 0 a 16 modulos.');
  }
  const dark = validColor(options.dark, '#000000');
  const light = validColor(options.light, '#ffffff');
  const title = escapeXml(options.title ?? 'QR Code Pix');
  const { size, modules } = qrMatrix(text, options);
  const total = size + margin * 2;

  // Um caminho so, juntando sequencias horizontais de modulos escuros.
  let path = '';
  modules.forEach((row, y) => {
    let x = 0;
    while (x < size) {
      if (!row[x]) { x++; continue; }
      let end = x;
      while (end < size && row[end]) end++;
      path += `M${x + margin} ${y + margin}h${end - x}v1h${x - end}z`;
      x = end;
    }
  });
  const dimension = Number.isFinite(options.size) && options.size > 0
    ? ` width="${options.size}" height="${options.size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}"`
    + `${dimension} role="img" aria-label="${title}">`
    + `<title>${title}</title>`
    + `<rect width="${total}" height="${total}" fill="${light}"/>`
    + `<path d="${path}" fill="${dark}" shape-rendering="crispEdges"/></svg>`;
}

// Atalho com nome obvio para quem monta a tela de pagamento.
export const pixQrSvg = qrSvg;
