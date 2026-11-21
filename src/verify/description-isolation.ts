/**
 * Import-graph guard (audit C2 / FR-07): the published description must be
 * independent of the implementation. src/description/** must not import
 * from src/rule/** or src/engine/** — if it does, the sweep proves nothing.
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordGate } from './gates-artifact.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const descDir = path.resolve(here, '../description');
const forbidden = ['../rule/', 'src/rule/', '../engine/', 'src/engine/', 'rule/bisp', 'engine/netlist'];

const files: string[] = [];
const walk = (dir: string) => {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.ts')) files.push(p);
  }
};
walk(descDir);

let violations = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  for (const line of src.split('\n')) {
    const m = line.match(/^\s*import\s|^\s*export\s.*from\s/) && line.includes(' from ');
    if (!m) continue;
    for (const bad of forbidden) {
      if (line.includes(bad)) {
        violations++;
        console.log(`VIOLATION ${path.relative(here, f)}: ${line.trim()}`);
      }
    }
  }
}

// Also fail if the description contains nothing but literals it should have.
const bispDesc = path.join(descDir, 'bisp.ts');
if (existsSync(bispDesc)) {
  const src = readFileSync(bispDesc, 'utf8');
  if (!src.includes('CUTOFF_STANDARD = 32')) {
    violations++;
    console.log('VIOLATION: description no longer carries the literal cutoff 32');
  }
  if (!src.includes('CUTOFF_PWD = 37')) {
    violations++;
    console.log('VIOLATION: description no longer carries the literal PWD cutoff 37');
  }
} else {
  violations++;
  console.log('VIOLATION: src/description/bisp.ts missing');
}

if (violations > 0) {
  recordGate({ gate: 'description-isolation', status: 'FAIL', detail: `${violations} import-graph violations` });
  process.exit(1);
}
recordGate({
  gate: 'description-isolation',
  status: 'PASS',
  detail: `src/description imports nothing from src/rule or src/engine; literals present in-file`,
  counts: { files: files.length },
});
console.log(`DESCRIPTION ISOLATION VERIFIED — ${files.length} file(s), 0 violations`);
