/**
 * Seed script (audit H2) — a fresh clone never opens empty.
 *
 *   npm run seed
 *
 * Builds: the counterexample log (full sweep), ~12 determinations spanning
 * every decision state, the OrderGuard census (online, best-effort), and
 * leaves the gates artifact untouched (run the gates separately: npm run gates).
 *
 * Offline tolerance: if the RPC is unreachable, determinations are seeded
 * from the engine alone with a deterministic pseudo-block, each payload
 * marked seeded-offline:true — honest about not being chain-pinned.
 */
import { ORDERGUARD } from '../chain/client.js';
import { append } from './ledger.js';
import { db } from './db.js';
import { runSweep } from './sweep.js';
import { determine, REGISTRY, type DeterminationResult } from './verify.js';
import { scanProcessor } from './census.js';

const SEED_VECTORS = [
  { pmt: 0, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 31, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 32, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 33, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 35, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 37, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 38, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 40, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 10, disabledMember: false, govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false },
  { pmt: 15, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: true, largeLandholder: false },
  { pmt: 55, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: true },
];

const wipe = () => {
  db.exec('DELETE FROM ledger; DELETE FROM determinations; DELETE FROM counterexamples; DELETE FROM kv;');
};

async function main() {
  console.log('seed: wiping tables…');
  wipe();

  console.log('seed: running the exhaustive counterexample sweep…');
  const sweep = runSweep();
  console.log(`  sweep #${sweep.sweepId}: ${sweep.agree}/${sweep.total} agree, ${sweep.disagree} disagreements`);

  console.log('seed: determinations…');
  let ok = 0;
  let offline = 0;
  for (const v of SEED_VECTORS) {
    try {
      const r: DeterminationResult = await determine(v);
      ok++;
      console.log(`  ✓ pmt=${v.pmt} ${r.decision} → ${r.receipt}`);
    } catch {
      // offline fallback: engine-only, honestly marked
      const packedBytes = new Uint8Array(2);
      const bools = [
        ...Array.from({ length: 7 }, (_, i) => ((v.pmt >> i) & 1) === 1),
        v.disabledMember,
        v.govtEmployee,
        v.govtEmployeeSpouse,
        v.largeLandholder,
      ];
      bools.forEach((bit, i) => {
        if (bit) packedBytes[i >> 3]! |= 1 << (i & 7);
      });
      const entry = append('determination', {
        vector: v,
        decision: null,
        seededOffline: true,
        note: 'seeded offline — RPC unreachable; run any determination to chain-pin fresh receipts',
        netlistSha256: REGISTRY.netlistSha256,
        ruleId: REGISTRY.ruleId,
      });
      db.prepare(
        `INSERT INTO determinations
         (seq, ts, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder,
          decision, localOut, corroboratedBy, corroboratingCircuit, blockHash, blockNumber,
          netlistSha256, ledgerHash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        entry.seq,
        entry.ts,
        v.pmt,
        v.disabledMember ? 1 : 0,
        v.govtEmployee ? 1 : 0,
        v.govtEmployeeSpouse ? 1 : 0,
        v.largeLandholder ? 1 : 0,
        'SEEDED_OFFLINE',
        -1,
        null,
        null,
        '0x' + '00'.repeat(32),
        0,
        REGISTRY.netlistSha256,
        entry.hash,
      );
      offline++;
      console.log(`  ~ pmt=${v.pmt} seeded offline (RPC unreachable)`);
    }
  }

  console.log('seed: census (best-effort, online)…');
  try {
    const c = await scanProcessor(ORDERGUARD, 200);
    append('census.scan', { processor: ORDERGUARD, scanned: c.scanned, errors: c.errors, total: c.total, cap: 200, blockHash: c.blockHash });
    console.log(`  ✓ cached ${c.scanned}/${c.total} circuits @ ${c.blockHash.slice(0, 10)}…`);
  } catch (e) {
    console.log(`  ~ census skipped — ${(e as Error).message.slice(0, 80)} (re-scan from the Census page when online)`);
  }

  console.log(`\nseed complete: ${ok} chained determinations, ${offline} offline seeds, sweep #${sweep.sweepId}, ${sweep.disagree} counterexamples`);
  process.exit(0);
}

main();
