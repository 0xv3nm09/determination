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
const ruleDir = path.resolve(here, '../rule');
const engineDir = path.resolve(here, '../engine');

const walk = (dir: string): string[] => {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (f.endsWith('.ts')) out.push(p);
  }
  return out;
};

const files = walk(descDir);
let violations = 0;

/**
 * Independence has to hold in BOTH directions, which is what the contract in
 * src/description/bisp.ts claims. The description must not reach into the
 * compiler, AND the compiler must not reach into the description — the second
 * is how audit C2 happened in the first place: a shared constant meant the
 * sweep structurally could not detect a wrong threshold.
 *
 * Dynamic imports are caught too, so the guard cannot be walked around with
 * `await import(...)`.
 */
const checkImports = (fileList: string[], forbidden: string[], label: string) => {
  for (const f of fileList) {
    const src = readFileSync(f, 'utf8');
    for (const line of src.split('\n')) {
      const isImport =
        (/^\s*import\s/.test(line) && line.includes(' from ')) ||
        (/^\s*export\s/.test(line) && line.includes(' from ')) ||
        /\bimport\s*\(/.test(line) ||
        /\brequire\s*\(/.test(line);
      if (!isImport) continue;
      for (const bad of forbidden) {
        if (line.includes(bad)) {
          violations++;
          console.log(`VIOLATION (${label}) ${path.relative(here, f)}: ${line.trim()}`);
        }
      }
    }
  }
};

checkImports(files, ['../rule/', 'src/rule/', '../engine/', 'src/engine/', 'rule/bisp', 'engine/netlist'], 'description → implementation');
checkImports([...walk(ruleDir), ...walk(engineDir)], ['../description/', 'src/description/', 'description/bisp'], 'implementation → description');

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
  detail: `src/description and src/rule+src/engine import nothing from each other, in either direction; literals present in-file`,
  counts: { files: files.length, checked: files.length + walk(ruleDir).length + walk(engineDir).length },
});
console.log(`DESCRIPTION ISOLATION VERIFIED — both directions, ${files.length + walk(ruleDir).length + walk(engineDir).length} file(s), 0 violations`);
