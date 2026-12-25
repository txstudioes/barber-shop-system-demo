// Runner simples da suite local: node scripts/run-tests.mjs
// Roda cada tests/*.test.mjs em processo proprio, mostra OK/FALHOU
// e sai com codigo 1 se qualquer um falhar. Nao acessa rede nem banco.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const files = readdirSync(path.join(root, 'tests'))
  .filter((f) => f.endsWith('.test.mjs'))
  .sort();

let failed = 0;
for (const file of files) {
  const run = spawnSync(process.execPath, [path.join(root, 'tests', file)], {
    cwd: root, encoding: 'utf8', timeout: 120000,
  });
  if (run.status === 0) {
    console.log(`OK      ${file}`);
  } else {
    failed++;
    console.log(`FALHOU  ${file}`);
    const tail = `${run.stdout || ''}${run.stderr || ''}`.trim().split('\n').slice(-12);
    for (const line of tail) console.log(`        ${line}`);
  }
}
console.log(`\n${files.length - failed}/${files.length} suites passando`);
process.exit(failed ? 1 : 0);
