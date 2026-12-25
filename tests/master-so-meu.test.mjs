// Master abrindo em "so o meu" (25/12/2026): filtro de escopo com
// padrao nas empresas da conta logada, lista geral a um toque,
// conta logada clara e contagem honesta de todas as carregadas.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
let n = 0; const ok = () => { n++; };
const master = readFileSync(new URL('../master.html', import.meta.url), 'utf8');
const has = (txt) => { assert.ok(master.includes(txt), txt); ok(); };

has('id="shopScopeFilter"');
has('<option value="mine" selected>Só as minhas</option>');
has('<option value="all">Todas as empresas</option>');
has("if (scope === 'mine' && !isMine(s)) return false;");
has('Mostrando só as empresas da sua conta:');
has('Mostrando todas as empresas:');
has('Nenhuma empresa está no nome desta conta.');
has('id="accountLine"');
has('conta logada:');
has('sua empresa');
has("$('shopScopeFilter').addEventListener('change', renderShops);");
// Login/MFA intocados: formularios e fluxo de duas etapas seguem la.
has('id="mfaForm"');
has('pendingMfaFactor');
// Numeros do CEO continuam de todas as empresas, rotulados.
has('em todas as empresas');
console.log(`master-so-meu: ${n} ok`);
