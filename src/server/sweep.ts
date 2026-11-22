/**
 * The counterexample sweep (audit C5 / FR-07 / FR-08).
 *
 * Every valid vector — 101 PMT scores × 2⁴ flags = 1,616 — is evaluated by
 * the compiled netlist AND the independently-written published description
 * (src/description/bisp.ts; zero shared code or constants with the
 * compiler, guarded by src/verify/description-isolation.ts). Every row lands
 * in the public counterexample log with per-row evidence.
 *
 * Zero disagreements is a positive claim: the circuit matches the
 * publication, re-checkable by anyone at any time. A non-zero count means
 * the rule as-hardware has drifted from the rule as-published — and the
 * log names the exact vectors.
 */
import { evalCombinational } from '../engine/netlist.js';
import { compileBisp, BISP_NIN } from '../rule/bisp.js';
import { rulePublished } from '../description/bisp.js';
import { db } from './db.js';
import { append } from './ledger.js';
import { REGISTRY } from './verify.js';

const compiled = compileBisp();

export interface SweepSummary {
  sweepId: number;
  ts: number;
  total: number;
  agree: number;
  disagree: number;
  netlistSha256: string;
  gateCount: number;
  citation: string;
}

function bitsFor(pmt: number, flags: number): { bools: boolean[]; vecHex: `0x${string}` } {
  const bools = [
    ...Array.from({ length: 7 }, (_, i) => ((pmt >> i) & 1) === 1),
    (flags & 1) === 1,
    (flags & 2) === 2,
    (flags & 4) === 4,
    (flags & 8) === 8,
  ];
  const bytes = new Uint8Array(2);
  bools.forEach((bit, i) => {
    if (bit) bytes[i >> 3]! |= 1 << (i & 7);
  });
  const vecHex = `0x${Buffer.from(bytes).toString('hex')}` as `0x${string}`;
  return { bools, vecHex };
}

/** Run the full exhaustive sweep and store every row. Pure local math — no RPC. */
export function runSweep(): SweepSummary {
  const sweepId =
    (db.prepare<[], { m: number | null }>('SELECT MAX(sweepId) AS m FROM counterexamples').get()?.m ?? 0) + 1;
  const ts = Date.now();
  const insert = db.prepare(
    `INSERT INTO counterexamples
     (sweepId, ts, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder,
      vecHex, circuitOut, publishedOut, agree)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const tx = db.transaction(() => {
    let agree = 0;
    let disagree = 0;
    for (let pmt = 0; pmt <= 100; pmt++) {
      for (let flags = 0; flags < 16; flags++) {
        const { bools, vecHex } = bitsFor(pmt, flags);
        const circuitOut = evalCombinational(compiled.records, BISP_NIN, 1, bools)[0]! ? 1 : 0;
        const publishedOut = rulePublished({
          pmt,
          disabledMember: (flags & 1) === 1,
          govtEmployee: (flags & 2) === 2,
          govtEmployeeSpouse: (flags & 4) === 4,
          largeLandholder: (flags & 8) === 8,
        })
          ? 1
          : 0;
        const ok = circuitOut === publishedOut;
        if (ok) agree++;
        else disagree++;
        insert.run(
          sweepId,
          ts,
          pmt,
          (flags & 1) === 1 ? 1 : 0,
          (flags & 2) === 2 ? 1 : 0,
          (flags & 4) === 4 ? 1 : 0,
          (flags & 8) === 8 ? 1 : 0,
          vecHex,
          circuitOut,
          publishedOut,
          ok ? 1 : 0,
        );
      }
    }
    return { agree, disagree };
  });
  const { agree, disagree } = tx();

  append('sweep', {
    sweepId,
    total: agree + disagree,
    agree,
    disagree,
    netlistSha256: REGISTRY.netlistSha256,
    gateCount: REGISTRY.gateCount,
    description: 'compiled netlist vs independently-written published description',
  });

  return {
    sweepId,
    ts,
    total: agree + disagree,
    agree,
    disagree,
    netlistSha256: REGISTRY.netlistSha256,
    gateCount: REGISTRY.gateCount,
    citation: REGISTRY.citation,
  };
}

export function latestSweep(): SweepSummary | null {
  const row = db
    .prepare<[], { sweepId: number; ts: number }>(
      'SELECT sweepId, MAX(ts) AS ts FROM counterexamples GROUP BY sweepId ORDER BY sweepId DESC LIMIT 1',
    )
    .get();
  if (!row) return null;
  const counts = db
    .prepare<[number], { agree: number; disagree: number }>(
      'SELECT SUM(agree) AS agree, SUM(1 - agree) AS disagree FROM counterexamples WHERE sweepId = ?',
    )
    .get(row.sweepId)!;
  return {
    sweepId: row.sweepId,
    ts: row.ts,
    total: counts.agree + counts.disagree,
    agree: counts.agree,
    disagree: counts.disagree,
    netlistSha256: REGISTRY.netlistSha256,
    gateCount: REGISTRY.gateCount,
    citation: REGISTRY.citation,
  };
}

export function counterexamples(sweepId?: number, limit = 500) {
  const id = sweepId ?? latestSweep()?.sweepId;
  if (id === undefined) return [];
  return db
    .prepare<[number, number], Record<string, unknown>>(
      'SELECT * FROM counterexamples WHERE sweepId = ? ORDER BY agree, pmt, disabledMember LIMIT ?',
    )
    .all(id, limit);
}

/** Per-row evidence export — the workbook's FR-08 CSV. UNCAPPED: the full log. */
export function counterexamplesCsv(sweepId?: number): string {
  const rows = counterexamples(sweepId, 1_000_000) as Array<Record<string, unknown>>;
  const header =
    'id,pmt,disabledMember,govtEmployee,govtEmployeeSpouse,largeLandholder,vecHex,circuitOut,publishedOut,agree';
  const lines = rows.map((r) =>
    [
      r.id,
      r.pmt,
      r.disabledMember,
      r.govtEmployee,
      r.govtEmployeeSpouse,
      r.largeLandholder,
      r.vecHex,
      r.circuitOut,
      r.publishedOut,
      r.agree,
    ].join(','),
  );
  return [header, ...lines].join('\n') + '\n';
}
