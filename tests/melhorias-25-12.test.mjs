import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('vendas nao contradiz preco nem fala lista de espera', () => {
  const s = read('vendas.html');
  assert.ok(!s.includes('lista de espera'));
  assert.ok(!s.includes('1.124,90'));
  assert.ok(s.includes('/tx-studio/'));
});
test('modelos: barbearia primeiro, sem repeticao, com proximo passo', () => {
  const s = read('modelos.html');
  assert.ok(s.indexOf('Barbearia Premium') < s.indexOf('Streetwear'));
  assert.ok(!s.includes('Drop urbano • drop urbano'));
  assert.ok(s.includes('R$ 473,90'));
});
test('pagina principal sem selo sem prova e sem promessa incerta', () => {
  const s = read('tx-studio/index.html');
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
