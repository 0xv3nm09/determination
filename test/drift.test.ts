import { describe, expect, it } from 'vitest';
import { computeDrift, driftCsv } from '../src/server/drift.js';
import { PUBLISHED_RULE_ID, UnknownRuleError } from '../src/registry/rules.js';

const V = PUBLISHED_RULE_ID;
const C30 = 'BISP-KAFAALAT-V2-C30';
const C35 = 'BISP-KAFAALAT-V2-C35';
const NOPWD = 'BISP-KAFAALAT-V2-NOPWD';
const PWD40 = 'BISP-KAFAALAT-V2-PWD40';

const flags = (m: { pmt: number; disabledMember: number; govtEmployee: number; govtEmployeeSpouse: number; largeLandholder: number }) =>
  `${m.pmt}:${m.disabledMember}${m.govtEmployee}${m.govtEmployeeSpouse}${m.largeLandholder}`;

describe('policy drift — who moves when the cut-off moves', () => {
  it('tightening the standard cut-off 32 → 30 removes exactly the two profiles at 31 and 32', async () => {
    const d = await computeDrift(V, C30);
    expect([d.gained, d.lost, d.unchanged, d.total]).toEqual([0, 2, 1614, 1616]);
    // a disabled household at 31 or 32 keeps eligibility through the PWD window
    expect(d.moved.map(flags).sort()).toEqual(['31:0000', '32:0000']);
    for (const m of d.moved) expect([m.fromOut, m.toOut]).toEqual([1, 0]);
  });

  it('widening it 32 → 35 gains exactly three', async () => {
    const d = await computeDrift(V, C35);
    expect([d.gained, d.lost]).toEqual([3, 0]);
    expect(d.moved.map((m) => m.pmt).sort()).toEqual([33, 34, 35]);
    expect(d.moved.every((m) => m.disabledMember === 0)).toBe(true);
  });

  it('removing the PWD relaxation loses the five profiles that depend on it', async () => {
    const d = await computeDrift(V, NOPWD);
    expect([d.gained, d.lost]).toEqual([0, 5]);
    expect(d.moved.map((m) => m.pmt)).toEqual([33, 34, 35, 36, 37]);
    expect(d.moved.every((m) => m.disabledMember === 1)).toBe(true);
  });

  it('exclusions never move — a what-if about cut-offs leaves them untouched', async () => {
    for (const to of [C30, C35, NOPWD, PWD40]) {
      const d = await computeDrift(V, to);
      expect(d.moved.filter((m) => m.govtEmployee || m.govtEmployeeSpouse || m.largeLandholder)).toEqual([]);
    }
  });

  it('quantifies the three unsourced exclusions: they decide 497 of the 1,616 profiles', async () => {
    const d = await computeDrift(V, 'BISP-KAFAALAT-V2-CUTONLY');
    expect([d.gained, d.lost, d.unchanged]).toEqual([497, 0, 1119]);
    expect(d.to.ruleText).toBe('eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37))');
    expect(d.to.label).toBe('HYPOTHETICAL');
    // every profile the exclusions touch is, by the cut-offs alone, eligible
    for (const m of d.moved) expect([m.fromOut, m.toOut]).toEqual([0, 1]);
    expect(d.moved.filter((m) => m.govtEmployee)).toHaveLength(284);
    expect(d.moved.filter((m) => m.govtEmployeeSpouse)).toHaveLength(284);
    expect(d.moved.filter((m) => m.largeLandholder)).toHaveLength(284);
    // a disabled household inside the PWD window loses out too
    expect(d.moved.some((m) => m.disabledMember === 1 && m.pmt === 37)).toBe(true);
  });

  it('is symmetric and complete', async () => {
    const forward = await computeDrift(V, PWD40);
    const back = await computeDrift(PWD40, V);
    expect(forward.gained).toBe(back.lost);
    expect(forward.lost).toBe(back.gained);
    expect(forward.gained + forward.lost + forward.unchanged).toBe(1616);
    expect(forward.moved).toHaveLength(forward.gained + forward.lost);
    for (const m of forward.moved) expect([m.fromOut, m.toOut]).toEqual([0, 1]); // only the PWD window widens
  });

  it('a version against itself moves nothing', async () => {
    const d = await computeDrift(V, V);
    expect([d.gained, d.lost, d.unchanged, d.moved.length]).toEqual([0, 0, 1616, 0]);
  });

  it('does not claim an on-chain proof for circuits that are not live', async () => {
    const d = await computeDrift(V, C30, { onChain: true });
    expect(d.chain).toEqual({ attempted: false, node: 'none', blockHash: null, blockNumber: null, proven: 0 });
    expect(d.moved.every((m) => m.fromChain === null && m.toChain === null)).toBe(true);
  });

  it('keeps the labels of both versions attached to the finding', async () => {
    const d = await computeDrift(V, C30);
    expect(d.from.label).toBe('PUBLISHED');
    expect(d.from.citation).toMatch(/cut-off score of 32/);
    expect(d.to.label).toBe('HYPOTHETICAL');
    expect(d.to.citation).toBeNull();
    expect(d.from.thresholds).toEqual({ standard: 32, pwd: 37 });
    expect(d.to.thresholds).toEqual({ standard: 30, pwd: 37 });
    expect(d.from.netlistSha256).not.toBe(d.to.netlistSha256);
  });

  it('carries each moved profile with the bytes that show it', async () => {
    const d = await computeDrift(V, NOPWD);
    expect(d.moved[0]!.vecHex).toBe('0xa100'); // pmt 33 (0x21) | disabled (bit 7) = 0xa1
    const csv = driftCsv(d).trimEnd().split('\n');
    expect(csv[0]).toBe('move,pmt,disabledMember,govtEmployee,govtEmployeeSpouse,largeLandholder,vecHex,fromOut,toOut,fromChain,toChain');
    expect(csv).toHaveLength(6);
    expect(csv[1]).toBe('lost,33,1,0,0,0,0xa100,1,0,,');
    expect(driftCsv(await computeDrift(V, V))).not.toContain('lost');
  });

  it('refuses an unknown version', async () => {
    await expect(computeDrift(V, 'NOPE')).rejects.toBeInstanceOf(UnknownRuleError);
  });
});
