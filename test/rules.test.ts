import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compileBisp, BISP_THRESHOLDS } from '../src/rule/bisp.js';
import { packBisp } from '../src/rule/pack.js';
import { NO_EXCLUSIONS } from '../src/rule/bisp.js';
import { PUBLISHED_CITATION, PUBLISHED_CUTOFFS, SOURCING_CAVEAT, ruleCutOffsOnly, ruleWithCutoffs } from '../src/description/bisp.js';
import { evalCombinational } from '../src/engine/netlist.js';
import {
  PUBLISHED_RULE_ID,
  RULE_VERSIONS,
  CUT_ONLY_RULE_ID,
  UnknownRuleError,
  getRule,
  listRules,
  publishedRule,
  registryIntegrity,
  ruleText,
} from '../src/registry/rules.js';
import { allValidVectors, bitsFromPacked } from '../src/rule/space.js';
import type { BispVector } from '../src/rule/bisp.js';

/** A third, independent statement of the published rule — read from the publication, written here. */
const PUBLISHED = { standard: 32, pwd: 37 } as const;

const output = (netlist: ReturnType<typeof compileBisp>['records'], nIn: number, vecHex: `0x${string}`): 0 | 1 =>
  evalCombinational(netlist, nIn, 1, bitsFromPacked(vecHex, nIn))[0] ? 1 : 0;

const plain = (pmt: number, extra: Partial<BispVector> = {}): BispVector => ({
  pmt,
  disabledMember: false,
  govtEmployee: false,
  govtEmployeeSpouse: false,
  largeLandholder: false,
  ...extra,
});

describe('the published artifact is frozen', () => {
  it('is the same bytes it has always been', () => {
    const c = compileBisp(BISP_THRESHOLDS);
    expect(c.gateCount).toBe(46);
    expect(c.byteLength).toBe(322);
    const sha = createHash('sha256').update(Buffer.from(c.netlist.slice(2), 'hex')).digest('hex');
    expect(sha).toBe('35f8dc5234954d485c3ee19a523a85518f8128a9be5edaaad2e35097fd168380');
  });

  it('is produced by the last gate, as TapeOut requires', () => {
    const c = compileBisp(BISP_THRESHOLDS);
    expect(2 + 11 + c.records.length - 1).toBe(2 + 11 + 45); // gate 45 → signal 58
  });
});

describe('the published cut-offs, from three separate sources', () => {
  it('registry, description literals and the compiler default all say 32 / 37', () => {
    expect(PUBLISHED).toEqual({ standard: 32, pwd: 37 });
    expect(PUBLISHED_CUTOFFS).toEqual(PUBLISHED);
    expect(BISP_THRESHOLDS).toEqual(PUBLISHED);
    expect(publishedRule().version.thresholds).toEqual(PUBLISHED);
    expect(registryIntegrity()).toEqual({ ok: true, problems: [] });
  });

  it('states the rule the way BISP publishes it', () => {
    expect(publishedRule().ruleText).toBe(
      'eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37)) ∧ ¬govtEmployee ∧ ¬govtEmployeeSpouse ∧ ¬largeLandholder',
    );
    expect(publishedRule().version.citation).toMatch(/cut-off score of 32/);
    expect(publishedRule().version.citation).toMatch(/set at 37/);
    expect(publishedRule().version.citation).toMatch(/bisp\.gov\.pk/);
  });
});

describe('the compiler at the published cut-offs', () => {
  const rule = publishedRule();

  it('agrees with the published description on every one of the 1,616 vectors', () => {
    for (const { v, vecHex } of allValidVectors()) {
      expect(output(rule.records, rule.nIn, vecHex)).toBe(rule.describe(v) ? 1 : 0);
    }
  });

  it('gets both sides of both cut-offs right', () => {
    const decide = (v: BispVector): 0 | 1 => output(rule.records, rule.nIn, packBisp(v));
    const cases: [BispVector, 0 | 1][] = [
      [plain(0), 1],
      [plain(31), 1],
      [plain(32), 1],
      [plain(33), 0], // standard cut-off
      [plain(36, { disabledMember: true }), 1],
      [plain(37, { disabledMember: true }), 1],
      [plain(38, { disabledMember: true }), 0], // PWD cut-off
      [plain(10, { govtEmployee: true }), 0],
      [plain(10, { govtEmployeeSpouse: true }), 0],
      [plain(10, { largeLandholder: true }), 0],
      [plain(10, { disabledMember: true, govtEmployee: true }), 0], // a relaxation never overrides an exclusion
      [plain(100), 0],
    ];
    for (const [v, want] of cases) expect(decide(v)).toBe(want);
  });
});

describe('every other version is a what-if that must still be a correct circuit', () => {
  /** pinned so a refactor cannot quietly change a version's bytes */
  const frozen: Record<string, { gates: number; bytes: number; sha: string }> = {
    'BISP-KAFAALAT-V2-CUTONLY': { gates: 37, bytes: 259, sha: 'f4247f33db119815945397c139686e45164ad0607e1fcd3a37423e3410fd9c7d' },
    'BISP-KAFAALAT-V2-C30': { gates: 43, bytes: 301, sha: '7cea391a69858d7d0cf6c4a07a9b35331c86a16ecea7d14f0347d92ebd40a23b' },
    'BISP-KAFAALAT-V2-C35': { gates: 40, bytes: 280, sha: 'd6650ab03c3c66d411d895adfcad1eb13b6348af721b1fb89b0e96d095a5dd42' },
    'BISP-KAFAALAT-V2-NOPWD': { gates: 27, bytes: 189, sha: '480d8dfb05ea00db5cf803e3f7d7693f451047d496516e43ce36d8dc54d1a2cb' },
    'BISP-KAFAALAT-V2-PWD40': { gates: 49, bytes: 343, sha: '3c619904fb84dc33bf767bfe07daf946230176837962a15481cc01c4413116b8' },
  };

  it.each(RULE_VERSIONS.filter((r) => r.ruleId !== PUBLISHED_RULE_ID).map((r) => [r.ruleId, r.thresholds] as const))(
    '%s agrees with its reference on all 1,616 vectors and keeps its bytes',
    (ruleId, thresholds) => {
      const rule = getRule(ruleId);
      expect(rule.label).toBe('HYPOTHETICAL');
      const cutOnly = ruleId === CUT_ONLY_RULE_ID;
      expect(rule.checkedAgainst).toBe(cutOnly ? 'cut-offs-only-literal' : 'parameterised');
      expect(rule.version.citation).toBeNull();
      expect(rule.caveat).toBeNull();
      for (const { v, vecHex } of allValidVectors()) {
        const reference = cutOnly ? ruleCutOffsOnly(v) : ruleWithCutoffs(v, thresholds.standard, thresholds.pwd);
        expect(output(rule.records, rule.nIn, vecHex)).toBe(reference ? 1 : 0);
      }
      expect({ gates: rule.gateCount, bytes: rule.byteLength, sha: rule.netlistSha256 }).toEqual(frozen[ruleId]);
      // seven bytes per NAND record, and the output is the last gate
      expect(rule.byteLength).toBe(rule.gateCount * 7);
    },
  );

  it('labels versions without ever blurring them', () => {
    const rules = listRules();
    expect(rules.filter((r) => r.label === 'PUBLISHED').map((r) => r.ruleId)).toEqual([PUBLISHED_RULE_ID]);
    expect(rules.filter((r) => r.label === 'HYPOTHETICAL')).toHaveLength(5);
    // only the main entry carries the caveat — it is the only one that claims the exclusions
    expect(publishedRule().caveat).toBe(SOURCING_CAVEAT);
    for (const r of rules.filter((x) => x.label === 'HYPOTHETICAL')) {
      expect(r.version.note).toMatch(/Not BISP policy|Exactly what BISP’s published pages state/);
      // a what-if differs from the published entry in its cut-offs, its exclusions, or both — never in nothing
      const differs =
        JSON.stringify(r.version.thresholds) !== JSON.stringify(PUBLISHED) ||
        JSON.stringify(r.version.exclusions) !== JSON.stringify({ govtEmployee: true, govtEmployeeSpouse: true, largeLandholder: true });
      expect(differs, r.ruleId).toBe(true);
      expect(r.ruleText).not.toBe(publishedRule().ruleText);
    }
  });
});

describe('the compiler at cut-offs no version uses', () => {
  const extremes: [number, number][] = [
    [0, 0], // only pmt 0 qualifies
    [32, 32], // no relaxation
    [32, 31], // a "relaxation" below the standard cut-off does nothing
    [32, 127], // a disabled household always qualifies
    [127, 127], // everyone qualifies unless excluded
    [126, 127],
    [100, 127],
  ];
  it.each(extremes)('standard %i / pwd %i', (standard, pwd) => {
    const c = compileBisp({ standard, pwd });
    for (const { v, vecHex } of allValidVectors()) {
      expect(output(c.records, 11, vecHex)).toBe(ruleWithCutoffs(v, standard, pwd) ? 1 : 0);
    }
  });

  it('refuses cut-offs a 7-bit PMT cannot express', () => {
    for (const bad of [{ standard: 128, pwd: 37 }, { standard: 32, pwd: -1 }, { standard: 1.5, pwd: 37 }]) {
      expect(() => compileBisp(bad)).toThrow(/threshold/);
    }
  });

  it('is deterministic', () => {
    expect(compileBisp({ standard: 30, pwd: 37 }).netlist).toBe(compileBisp({ standard: 30, pwd: 37 }).netlist);
  });
});

describe('registry integrity', () => {
  it('has exactly one published version with unique ids', () => {
    expect(new Set(RULE_VERSIONS.map((r) => r.ruleId)).size).toBe(RULE_VERSIONS.length);
    expect(RULE_VERSIONS).toHaveLength(6);
  });

  it('refuses unknown versions', () => {
    expect(() => getRule('BISP-KAFAALAT-V9')).toThrow(UnknownRuleError);
  });

  it('is compiled, not live, on a fresh install', () => {
    for (const r of listRules()) expect(r.circuit.status).toBe('compiled');
  });
});

describe('where the main entry stands against the publication', () => {
  it('the citation is BISP’s own wording for both cut-offs', () => {
    expect(PUBLISHED_CITATION).toContain('The current PMT cut-off score of 32 was approved by the BISP Board in its 52nd meeting held on 23rd September, 2021.');
    expect(PUBLISHED_CITATION).toContain('for families with a differently abled person, the PMT cut-off score is set at 37 for eligibility.');
    expect(PUBLISHED_CITATION).toContain('bisp.gov.pk');
  });

  it('the three exclusions are declared unsourced, not passed off as published', () => {
    expect(SOURCING_CAVEAT).toMatch(/were not found in BISP’s published pages/);
    expect(SOURCING_CAVEAT).toMatch(/government employee, spouse of a government employee, large landholder/);
    expect(SOURCING_CAVEAT).toMatch(/transgender/);
    // and the citation itself does not claim them
    expect(PUBLISHED_CITATION).not.toMatch(/government employee|landholder/);
  });

  it('the cut-offs-only version is the main entry with exactly the exclusions removed', () => {
    const main = publishedRule();
    const cutOnly = getRule(CUT_ONLY_RULE_ID);
    for (const { v, vecHex } of allValidVectors()) {
      const a = output(main.records, main.nIn, vecHex);
      const b = output(cutOnly.records, cutOnly.nIn, vecHex);
      const excluded = v.govtEmployee || v.govtEmployeeSpouse || v.largeLandholder;
      if (!excluded) expect(a, `no exclusion applies at pmt=${v.pmt}`).toBe(b);
      else expect(a, `an exclusion applies at pmt=${v.pmt}`).toBe(0);
    }
  });

  it('the exclusions decide the fate of most households the cut-offs admit', () => {
    const eligible = (ruleId: string) =>
      allValidVectors().filter((x) => output(getRule(ruleId).records, 11, x.vecHex) === 1).length;
    const main = eligible(PUBLISHED_RULE_ID);
    const cutOnly = eligible(CUT_ONLY_RULE_ID);
    expect([main, cutOnly]).toEqual([71, 568]);
    // 497 of 1,616 — 87.5% of everyone the published cut-offs admit
    expect(cutOnly - main).toBe(497);
    expect(Math.round(((cutOnly - main) / cutOnly) * 1000) / 10).toBe(87.5);
  });
});

describe('the exclusions are a parameter', () => {
  const cases: [string, { govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean }][] = [
    ['none', { govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false }],
    ['government employee only', { govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false }],
    ['spouse only', { govtEmployee: false, govtEmployeeSpouse: true, largeLandholder: false }],
    ['landholder only', { govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: true }],
    ['government employee and spouse', { govtEmployee: true, govtEmployeeSpouse: true, largeLandholder: false }],
    ['all three', { govtEmployee: true, govtEmployeeSpouse: true, largeLandholder: true }],
  ];
  it.each(cases)('%s', (_name, exclusions) => {
    const c = compileBisp(BISP_THRESHOLDS, exclusions);
    for (const { v, vecHex } of allValidVectors()) {
      const excluded = (!!v.govtEmployee && exclusions.govtEmployee) || (!!v.govtEmployeeSpouse && exclusions.govtEmployeeSpouse) || (!!v.largeLandholder && exclusions.largeLandholder);
      expect(output(c.records, 11, vecHex), `pmt=${v.pmt}`).toBe(!excluded && ruleCutOffsOnly(v) ? 1 : 0);
    }
  });

  it('an exclusion that is not applied costs no gates', () => {
    const none = compileBisp(BISP_THRESHOLDS, NO_EXCLUSIONS);
    const one = compileBisp(BISP_THRESHOLDS, { ...NO_EXCLUSIONS, govtEmployee: true });
    const two = compileBisp(BISP_THRESHOLDS, { ...NO_EXCLUSIONS, govtEmployee: true, largeLandholder: true });
    // each exclusion adds an OR (3 gates) or, for the first, a NOT (1), plus a NOT and an AND with the income term
    expect([none.gateCount, one.gateCount, two.gateCount, compileBisp().gateCount]).toEqual([37, 40, 43, 46]);
  });

  it('the registry can describe a version with any subset of exclusions', () => {
    expect(ruleText(BISP_THRESHOLDS, NO_EXCLUSIONS)).toBe('eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37))');
    expect(ruleText(BISP_THRESHOLDS, { ...NO_EXCLUSIONS, largeLandholder: true })).toBe('eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37)) ∧ ¬largeLandholder');
    expect(ruleText(BISP_THRESHOLDS)).toBe(publishedRule().ruleText);
  });
});
