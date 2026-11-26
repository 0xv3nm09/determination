import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');

/** every module path a file imports from, as written */
function importsOf(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(?:import|export)\s[^'"]*from\s+['"]([^'"]+)['"]/.exec(line) || /^\s*import\s+['"]([^'"]+)['"]/.exec(line);
    if (m) out.push(m[1]!);
  }
  return out;
}

const filesUnder = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(p));
    else if (entry.name.endsWith('.ts')) out.push(p);
  }
  return out;
};

describe('the published description is independent of the implementation', () => {
  const descriptionDir = path.join(src, 'description');

  it('exists', () => {
    expect(filesUnder(descriptionDir).map((f) => path.basename(f))).toContain('bisp.ts');
  });

  it.each(filesUnder(descriptionDir).map((f) => [path.relative(src, f), f] as const))(
    '%s imports nothing from the compiler or the engine',
    (_name, file) => {
      for (const spec of importsOf(file)) {
        expect(spec).not.toMatch(/(^|\/)rule\//);
        expect(spec).not.toMatch(/(^|\/)engine\//);
        expect(spec).not.toMatch(/registry/);
      }
    },
  );

  it.each(filesUnder(path.join(src, 'rule')).map((f) => [path.relative(src, f), f] as const))(
    '%s (the compiler side) imports nothing from the description',
    (_name, file) => {
      for (const spec of importsOf(file)) expect(spec).not.toMatch(/description/);
    },
  );

  it('carries the published cut-offs as literals, in the file itself', () => {
    const text = readFileSync(path.join(descriptionDir, 'bisp.ts'), 'utf8');
    expect(text).toContain('const CUTOFF_STANDARD = 32;');
    expect(text).toContain('const CUTOFF_PWD = 37;');
    expect(text).toMatch(/bisp\.gov\.pk/);
  });
});
