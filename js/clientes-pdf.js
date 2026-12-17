// PDF de clientes da empresa (17/12/2026, pedido do Lucas).
// Gerado 100% no aparelho do dono/Master: nenhum dado sai para
// servico externo. CPF entra somente com os 3 ultimos digitos
// visiveis; mesmo se receber mascara antiga ou valor completo por
// engano, esta camada reduz antes de escrever no arquivo.

const clean = (v, max = 300) => String(v ?? '')
  .replace(/[\u0000-\u001f\u007f]/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, max);

export function cpfLast3(value) {
  const raw = clean(value, 40);
  if (/^\d{3}$/.test(raw)) return raw;
  const digits = raw.replace(/\D/g, '');
  // Mascara antiga ***.***.123-45 guarda 5 digitos; os 3 ultimos
  // do CPF sao o ultimo do terceiro grupo + os dois verificadores.
  if (raw.includes('*') && digits.length >= 3) return digits.slice(-3);
  if (digits.length === 11) return digits.slice(-3);
  return '';
}

export function formatCpfLast3(value) {
  const last3 = cpfLast3(value);
  return last3 ? `***.***.***-${last3}` : 'Não informado';
}

export function formatCustomerAddress(address) {
  if (!address) return 'Não informado';
  if (typeof address === 'string') return clean(address) || 'Não informado';
  if (typeof address !== 'object') return 'Não informado';
  const street = clean(address.street, 140);
  const number = clean(address.number, 30);
  const complement = clean(address.complement, 100);
  const neighborhood = clean(address.neighborhood, 100);
  const city = clean(address.city, 100);
  const uf = clean(address.uf, 2).toUpperCase();
  const cepRaw = clean(address.cep, 20).replace(/\D/g, '');
  const cep = cepRaw.length === 8
    ? `${cepRaw.slice(0, 5)}-${cepRaw.slice(5)}` : clean(address.cep, 20);
  const reference = clean(address.reference, 180);
  const parts = [
    [street, number].filter(Boolean).join(', '),
    complement,
    neighborhood,
    [city, uf].filter(Boolean).join('/'),
    cep ? `CEP ${cep}` : '',
    reference ? `Referência: ${reference}` : '',
  ].filter(Boolean);
  return parts.join(' · ') || 'Não informado';
}

export function customerPdfLines(customer = {}, index = 0) {
  return [
    `${index + 1}. ${clean(customer.name, 120) || 'Cliente'}`,
    `E-mail: ${clean(customer.email, 160) || 'Não informado'}`,
    `Telefone: ${clean(customer.phone, 40) || 'Não informado'}`,
    `Endereço: ${formatCustomerAddress(customer.address)}`,
    `CPF: ${formatCpfLast3(customer.cpfLast3 ?? customer.cpf_last3
      ?? customer.cpfMasked ?? customer.cpf_masked ?? '')}`,
  ];
}

function wrapLine(text, max = 92) {
  const words = clean(text, 1200).split(' ').filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let current = '';
  for (const word of words) {
    const chunks = word.length > max
      ? word.match(new RegExp(`.{1,${max}}`, 'g')) : [word];
    for (const chunk of chunks) {
      if (!current) current = chunk;
      else if ((current + ' ' + chunk).length <= max) current += ' ' + chunk;
      else { lines.push(current); current = chunk; }
    }
  }
  if (current) lines.push(current);
  return lines;
}

// WinAnsi (Latin-1) cobre acentos do portugues. Caracteres fora
// disso viram '?' em vez de quebrar o PDF ou vazar escape.
function rawBytes(text) {
  const bytes = [];
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    bytes.push(code <= 255 ? code : 63);
  }
  return bytes;
}

function pdfTextBytes(text) {
  const escaped = clean(text, 2000)
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const bytes = [];
  for (const ch of escaped) {
    const code = ch.codePointAt(0);
    bytes.push(code <= 255 ? code : 63);
  }
  return bytes;
}

export function buildClientsPdf({
  shopName = 'Empresa', generatedAt = new Date(), customers = [],
} = {}) {
  const date = generatedAt instanceof Date ? generatedAt : new Date(generatedAt);
  const dateText = Number.isNaN(date.getTime()) ? ''
    : date.toLocaleString('pt-BR');
  const blocks = (Array.isArray(customers) ? customers : [])
    .map((c, i) => customerPdfLines(c, i).flatMap(l => wrapLine(l)));
  const header = [
    `Clientes - ${clean(shopName, 120) || 'Empresa'}`,
    `Gerado em ${dateText} · ${(Array.isArray(customers) ? customers.length : 0)} cliente(s)`,
    'Documento confidencial da empresa. CPF somente com os 3 últimos dígitos visíveis.',
    '',
  ];
  if (!blocks.length) blocks.push(['Nenhum cliente cadastrado.']);

  // Pagina A4, linhas de 15pt a partir de y=800. Bloco de cliente
  // nunca comeca sem espaco para pelo menos as 5 linhas dele.
  const pages = [];
  let page = [...header];
  const maxLines = 48;
  for (const block of blocks) {
    if (page.length + block.length + 1 > maxLines && page.length > header.length) {
      pages.push(page);
      page = [...header];
    }
    page.push(...block, '');
  }
  pages.push(page);

  const objects = [];
  const addObject = bytes => { objects.push(bytes); return objects.length; };
  // 1 catalogo, 2 paginas, 3 fonte; paginas/conteudos depois.
  addObject([]);
  addObject([]);
  addObject([...rawBytes('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')]);
  const pageIds = [];
  for (const lines of pages) {
    const stream = [];
    const pushText = s => stream.push(...rawBytes(s), 10);
    pushText('BT /F1 16 Tf 48 800 Td');
    lines.forEach((line, i) => {
      if (i === 1) pushText('/F1 10 Tf');
      if (i > 0) pushText('0 -15 Td');
      stream.push(40, ...pdfTextBytes(line), 41, 32, 84, 106, 10); // (texto) Tj
    });
    pushText('ET');
    const contentId = addObject([
      ...rawBytes(`<< /Length ${stream.length} >>\nstream\n`),
      ...stream,
      ...rawBytes('endstream'),
    ]);
    const pageId = addObject(rawBytes(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] `
      + `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`));
    pageIds.push(pageId);
  }
  objects[0] = rawBytes('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = rawBytes(
    `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] `
    + `/Count ${pageIds.length} >>`);

  const out = [...rawBytes('%PDF-1.4\n')];
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out.push(...rawBytes(`${i + 1} 0 obj\n`), ...body,
      ...rawBytes('\nendobj\n'));
  });
  const xref = out.length;
  out.push(...rawBytes(
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`));
  for (let i = 1; i <= objects.length; i += 1) {
    out.push(...rawBytes(
      `${String(offsets[i]).padStart(10, '0')} 00000 n \n`));
  }
  out.push(...rawBytes(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`
    + `startxref\n${xref}\n%%EOF\n`));
  return new Uint8Array(out);
}

export function clientsPdfFilename(shopName = 'empresa', date = new Date()) {
  const slug = clean(shopName, 80).normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'empresa';
  const d = date instanceof Date ? date : new Date(date);
  const stamp = Number.isNaN(d.getTime()) ? 'clientes'
    : d.toISOString().slice(0, 10);
  return `clientes-${slug}-${stamp}.pdf`;
}
