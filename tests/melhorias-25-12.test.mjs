import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('vendas nao contradiz preco nem fala lista de espera', () => {
  const s = read('vendas.html');
  assert.ok(!s.includes('lista de espera'));
  assert.ok(!s.includes('1.124,90'));
  assert.ok(s.includes('/kora/'));
});
test('modelos: barbearia primeiro, sem repeticao, com proximo passo', () => {
  const s = read('modelos.html');
  assert.ok(s.indexOf('Barbearia Premium') < s.indexOf('Streetwear'));
  assert.ok(!s.includes('Drop urbano • drop urbano'));
  assert.ok(s.includes('R$ 473,90'));
});
test('pagina principal sem selo sem prova e sem promessa incerta', () => {
  const s = read('kora/index.html');
  assert.ok(!s.includes('Mais escolhido'));
  assert.ok(!s.includes('2x sem juros'));
  assert.ok(!s.includes('10 dias úteis'));
  assert.ok(s.includes('R$ 473,90'));
});
test('routes nao exclui vitrine sem pagina estatica', () => {
  const r = JSON.parse(read('_routes.json'));
  assert.ok(!r.exclude.includes('/bhrisa'));
  assert.ok(!r.exclude.includes('/meu-bem-imoveis'));
});
test('endereco principal sem TX: /kora/ com redirect do antigo', () => {
  const kora = read('kora/index.html');
  assert.ok(kora.includes('rel="canonical" href="https://koraagenda.com.br/kora/"'));
  assert.ok(kora.includes('src="/tx-studio/vio-kora.webp"')); // asset segue no lugar
  const redirects = read('_redirects');
  assert.ok(redirects.includes('/tx-studio/ /kora/ 301'));
  assert.ok(redirects.includes('/tx-studio /kora/ 301'));
  assert.ok(!redirects.includes('/tx-studio/*')); // assets antigos intactos
  const r = JSON.parse(read('_routes.json'));
  assert.ok(r.exclude.includes('/kora/*'));
  assert.ok(read('scripts/build-cloudflare.sh').includes('tx-studio kora'));
  assert.ok(!read('sitemap.xml').includes('tx-studio'));
  assert.ok(read('index.html').includes('kora/#planos'));
});
