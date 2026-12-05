/**
 * The standalone verifier page ships its own copy of the netlist codec, the
 * evaluator, the bit packer and the rule as written — on purpose, because the
 * whole point is that it depends on nothing. That means its arithmetic is NOT
 * covered by any other test in this suite, and a page that quietly computes
 * the wrong answer would be worse than no page at all.
 *
 * So: pull the real functions out of the generated HTML, run every one of the
 * 1,616 valid profiles through them for every rule version, and require the
 * eligible count to equal what the server's own compiler and evaluator say.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { listRules } from '../src/registry/rules.js';
import { allValidVectors } from '../src/rule/space.js';

const repoRoot = path.resolve(import.meta.dirname, '..');
const pagePath = path.join(repoRoot, 'verifier', 'index.html');

let html = '';
let fns: {
  decode: (hex: string) => { op: number; a: number; bb: number }[];
  run: (records: unknown[], nIn: number, bits: boolean[]) => boolean[];
  packBits: (bits: boolean[]) => string;
  ruleAsWritten: (
    v: { pmt: number; disabledMember: boolean; govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean },
    t: { standard: number; pwd: number },
    ex: { govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean },
  ) => boolean;
  RULES: {
    ruleId: string;
    netlistHex: string;
    netlistSha256: string;
    gateCount: number;
    byteLength: number;
    eligibleProfiles: number;
    thresholds: { standard: number; pwd: number };
    exclusions: { govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean };
  }[];
};

/** Lift a top-level `function name(` … matching-brace block out of the page. */
function fnSource(name: string): string {
  const start = html.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`the page no longer defines ${name}()`);
  let depth = 0;
  let i = html.indexOf('{', start);
  for (let j = i; j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}') {
      depth--;
      if (depth === 0) return html.slice(start, j + 1);
    }
  }
  throw new Error(`unbalanced braces in ${name}()`);
}

beforeAll(() => {
  if (!existsSync(pagePath)) {
    execFileSync('npx', ['tsx', 'src/verifier/build.ts'], { cwd: repoRoot, stdio: 'ignore' });
  }
  html = readFileSync(pagePath, 'utf8');
  const rulesJson = html.slice(html.indexOf('const RULES = ') + 'const RULES = '.length, html.indexOf('\n// ---- netlist codec'));
  const src = [fnSource('decode'), fnSource('run'), fnSource('packBits'), fnSource('ruleAsWritten')].join('\n');
  fns = new Function(`${src}\nconst RULES = ${rulesJson.trim().replace(/;$/, '')};\nreturn { decode, run, packBits, ruleAsWritten, RULES };`)() as typeof fns;
});

describe('the standalone verifier page', () => {
  it('bakes in exactly the registry the server compiles', () => {
    const server = listRules();
    expect(fns.RULES).toHaveLength(server.length);
    for (const r of server) {
      const baked = fns.RULES.find((x) => x.ruleId === r.ruleId);
      expect(baked, `${r.ruleId} is missing from the page`).toBeDefined();
      // the bytes are generated, never hand-copied: they must be identical
      expect(baked!.netlistHex).toBe(r.netlist);
      expect(baked!.netlistSha256).toBe(r.netlistSha256);
      expect(baked!.gateCount).toBe(r.gateCount);
      expect(baked!.byteLength).toBe(r.byteLength);
      expect(baked!.eligibleProfiles).toBe(r.eligibleProfiles);
    }
  });

  it('packs bits LSB-first, exactly as the server does', () => {
    for (const { v, vecHex } of allValidVectors().slice(0, 200)) {
      const bits = [
        ...Array.from({ length: 7 }, (_, i) => ((v.pmt >> i) & 1) === 1),
        v.disabledMember,
        v.govtEmployee,
        v.govtEmployeeSpouse,
        v.largeLandholder,
      ];
      expect(fns.packBits(bits)).toBe(vecHex);
    }
  });

  it('evaluates every one of the 1,616 profiles the same way the server does, for every version', () => {
    const vectors = allValidVectors();
    for (const rule of listRules()) {
      const baked = fns.RULES.find((x) => x.ruleId === rule.ruleId)!;
      const records = fns.decode(baked.netlistHex);
      expect(records).toHaveLength(rule.gateCount);
      let eligible = 0;
      let writtenAgrees = 0;
      for (const { v } of vectors) {
        const bits = [
          ...Array.from({ length: 7 }, (_, i) => ((v.pmt >> i) & 1) === 1),
          v.disabledMember,
          v.govtEmployee,
          v.govtEmployeeSpouse,
          v.largeLandholder,
        ];
        const signals = fns.run(records, 11, bits);
        const pageOut = signals[2 + 11 + records.length - 1]!;
        // the page's own evaluation must equal the server's
        expect(pageOut).toBe(rule.describe(v));
        // and the rule as written INSIDE the page must agree with the bytes
        if (fns.ruleAsWritten(v, baked.thresholds, baked.exclusions) === pageOut) writtenAgrees++;
        if (pageOut) eligible++;
      }
      expect(writtenAgrees, `${rule.ruleId}: the page's written rule disagrees with its own bytes`).toBe(vectors.length);
      expect(eligible, `${rule.ruleId}: eligible count differs from the registry`).toBe(rule.eligibleProfiles);
    }
  });

  it('refuses a netlist that is not whole hex bytes, and an opcode it cannot evaluate', () => {
    expect(() => fns.decode('0xabc')).toThrow(/whole hex bytes/);
    expect(() => fns.decode('0xzz')).toThrow(/whole hex bytes/);
    // REF (0x02) is a composed circuit: the page must say so, not guess
    expect(() => fns.decode('0x02')).toThrow(/opcode 0x2/);
  });

  it('carries no script or style from anywhere but itself', () => {
    // The page's claim is that it makes no request to any host but the RPC.
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    expect(html).not.toMatch(/@import/i);
    expect(html).not.toMatch(/fonts\.googleapis|cdn\.|unpkg|jsdelivr/i);
  });
});
