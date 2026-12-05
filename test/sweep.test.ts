import { describe, expect, it } from 'vitest';
import { legsLabel, latestSweep, listSweeps, runSweep, sweepById, sweepCsv, sweepRows } from '../src/server/sweep.js';
import { PUBLISHED_RULE_ID, RULE_VERSIONS } from '../src/registry/rules.js';
import { verifyChain } from '../src/server/ledger.js';
import { db } from '../src/server/db.js';

const CSV_HEADER =
  'sweepId,ruleId,legs,chain,blockHash,pmt,disabledMember,govtEmployee,govtEmployeeSpouse,largeLandholder,vecHex,circuitOut,descriptionOut,chainOut,status';

describe('the exhaustive sweep, local legs', () => {
  it('sweeps all 1,616 valid vectors for the published rule', async () => {
    const s = await runSweep(PUBLISHED_RULE_ID);
    expect(s.total).toBe(1616);
    expect(s.netlistAgrees).toBe(1616);
    expect(s.legs).toBe(2);
    // The legs that ran all agree …
    expect(s.agrees).toBe(1616);
    // … and a two-leg sweep does NOT report a three-way count. Anything else
    // would serve `threeWayAgrees: 1616` beside `legs: 2` over the API.
    expect(s.threeWayAgrees).toBeNull();
    expect(s.disagreements).toEqual({ agree: 1616, netlist_vs_description: 0, chain_vs_netlist: 0, chain_unavailable: 0 });
    expect(s.checkedAgainst).toBe('published-literal');
    expect(s.netlistSha256).toBe('35f8dc5234954d485c3ee19a523a85518f8128a9be5edaaad2e35097fd168380');
    expect(s.gateCount).toBe(46);
  });

  it('stores per-row evidence for every vector', async () => {
    const s = await runSweep(PUBLISHED_RULE_ID);
    const rows = sweepRows(s.sweepId, { limit: 5000 });
    expect(rows).toHaveLength(1616);
    expect(new Set(rows.map((r) => r.vecHex)).size).toBe(1616);
    for (const r of rows) {
      expect(r.sweepId).toBe(s.sweepId);
      expect(r.status).toBe('agree');
      expect(r.circuitOut).toBe(r.descriptionOut);
      expect(r.chainOut).toBeNull();
      expect([0, 1]).toContain(r.circuitOut);
    }
  });

  it('never claims a third leg for a circuit that is not live', async () => {
    const s = await runSweep(PUBLISHED_RULE_ID, { onChain: true });
    expect(s.legs).toBe(2);
    expect(s.chain).toBe('none');
    expect(s.blockHash).toBeNull();
    expect(s.chainAnswered).toBe(0);
    expect(legsLabel(s)).toBe('2-of-3 · circuit not live');
  });

  it('labels a three-leg sweep honestly, including a partial one', () => {
    const base = { ...latestSweep()!, blockHash: '0x' + 'ab'.repeat(32), blockNumber: '5', legs: 3 as const, total: 1616 };
    expect(legsLabel({ ...base, chain: 'xlayer', chainAnswered: 1616 })).toBe('3-of-3 · X Layer mainnet');
    expect(legsLabel({ ...base, chain: 'fork-rehearsal', chainAnswered: 1616 })).toBe('3-of-3 · local fork rehearsal (not mainnet)');
    expect(legsLabel({ ...base, chain: 'xlayer', chainAnswered: 1600 })).toBe('2-of-3 · chain unavailable for 16/1616 vectors');
  });

  it('records the sweep in the evidence ledger', async () => {
    await runSweep(PUBLISHED_RULE_ID);
    const chain = verifyChain();
    expect(chain.intact).toBe(true);
    const kinds = db.prepare<[], { kind: string }>('SELECT kind FROM ledger').all().map((r) => r.kind);
    expect(kinds).toContain('sweep');
  });
});

describe('the counterexample log as evidence', () => {
  it('exports the full log, uncapped, with a stable header', async () => {
    const s = await runSweep(PUBLISHED_RULE_ID);
    const csv = sweepCsv(s.sweepId);
    const lines = csv.trimEnd().split('\n');
    expect(lines).toHaveLength(1617);
    expect(lines[0]).toBe(CSV_HEADER);
    for (const line of lines.slice(1)) expect(line.split(',')).toHaveLength(15);
    // the first row is the first canonical vector; the last is pmt 100, all flags
    expect(lines[1]).toBe(`${s.sweepId},${PUBLISHED_RULE_ID},2,none,,0,0,0,0,0,0x0000,1,1,,agree`);
    // byte 0 = pmt 100 (0x64) with the disabled flag in bit 7; byte 1 = govt | spouse | landholder
    expect(lines.at(-1)).toBe(`${s.sweepId},${PUBLISHED_RULE_ID},2,none,,100,1,1,1,1,0xe407,0,0,,agree`);
  });

  it('puts disagreements first, whatever the limit', async () => {
    const s = await runSweep(PUBLISHED_RULE_ID);
    // forge two kinds of disagreement to test ordering and filtering (not rule behaviour)
    db.prepare("UPDATE counterexamples SET status = 'chain_unavailable' WHERE sweepId = ? AND pmt = 10").run(s.sweepId);
    // (the stored column is named publishedOut; the API exposes it as descriptionOut)
    db.prepare("UPDATE counterexamples SET status = 'netlist_vs_description', circuitOut = 1 - publishedOut WHERE sweepId = ? AND pmt = 11").run(s.sweepId);
    const first = sweepRows(s.sweepId, { limit: 20 });
    // 20 rows: all 16 of the more serious kind first, then 4 of the lesser one
    expect(first[0]!.pmt).toBe(11);
    expect(first.slice(0, 16).every((r) => r.status === 'netlist_vs_description')).toBe(true);
    expect(first.slice(16).every((r) => r.status === 'chain_unavailable')).toBe(true);
    expect(new Set(first.map((r) => r.status))).toEqual(new Set(['netlist_vs_description', 'chain_unavailable']));
    expect(sweepRows(s.sweepId, { status: 'netlist_vs_description' })).toHaveLength(16);
    expect(sweepRows(s.sweepId, { status: 'chain_unavailable' })).toHaveLength(16);
    expect(sweepRows(s.sweepId, { status: 'disagreement', limit: 5000 })).toHaveLength(32);
  });
});

describe('sweeps for every version, and ids that are never reused', () => {
  it('sweeps each hypothetical version against its parameterised reference', async () => {
    for (const v of RULE_VERSIONS) {
      const s = await runSweep(v.ruleId);
      const expected = v.label === 'PUBLISHED' ? 'published-literal' : v.ruleId === 'BISP-KAFAALAT-V2-CUTONLY' ? 'cut-offs-only-literal' : 'parameterised';
      expect([s.ruleId, s.netlistAgrees, s.checkedAgainst]).toEqual([v.ruleId, 1616, expected]);
    }
    // newest first: the five just-run sweeps, one per version
    expect(listSweeps().slice(0, RULE_VERSIONS.length).map((s) => s.ruleId)).toEqual(RULE_VERSIONS.map((v) => v.ruleId).reverse());
    expect(listSweeps('BISP-KAFAALAT-V2-C30').length).toBeGreaterThanOrEqual(1);
    expect(latestSweep('BISP-KAFAALAT-V2-NOPWD')!.ruleId).toBe('BISP-KAFAALAT-V2-NOPWD');
  });

  it('retention keeps only the latest few sweeps per rule, and the ledger keeps every entry', async () => {
    process.env.SWEEP_RETAIN_PER_RULE = '2';
    try {
      for (let i = 0; i < 3; i++) runSweep(PUBLISHED_RULE_ID);
      const kept = listSweeps(PUBLISHED_RULE_ID);
      expect(kept).toHaveLength(2);
      // the latest survives with its full evidence
      const latest = latestSweep(PUBLISHED_RULE_ID)!;
      expect(kept[0]!.sweepId).toBe(latest.sweepId);
      expect(sweepRows(latest.sweepId, { limit: 5000 })).toHaveLength(1616);
      // sweeps recorded in the ledger are never pruned — they are evidence
      const ledgerSweeps = db
        .prepare<[], { n: number }>("SELECT COUNT(*) AS n FROM ledger WHERE kind = 'sweep'")
        .get()!.n;
      expect(ledgerSweeps).toBeGreaterThanOrEqual(3);
    } finally {
      delete process.env.SWEEP_RETAIN_PER_RULE;
    }
  });

  it('never hands out a sweep id twice, even after cached rows are dropped', async () => {
    const first = (await runSweep(PUBLISHED_RULE_ID)).sweepId;
    const second = (await runSweep(PUBLISHED_RULE_ID)).sweepId;
    expect(second).toBeGreaterThan(first);
    db.prepare('DELETE FROM counterexamples').run();
    db.prepare('DELETE FROM sweeps').run();
    const third = await runSweep(PUBLISHED_RULE_ID);
    expect(third.sweepId).toBeGreaterThan(second);
    expect(sweepById(first)).toBeNull();
    expect(sweepRows(third.sweepId, { limit: 5000 })).toHaveLength(1616);
  });
});
