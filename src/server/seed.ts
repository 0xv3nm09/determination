/**
 * Seed script — a fresh clone never opens empty (audit H2).
 *
 *   npm run seed
 *
 * Builds, through the same code the API uses:
 *   - the exhaustive two-leg sweep for every rule version
 *   - boundary determinations for the published rule, spanning every
 *     decision state (online: each one is pinned to a block)
 *   - the OrderGuard census (online, best-effort)
 *
 * This WIPES the local tables first — it is for a cold start, not for a
 * server that is already collecting evidence.
 *
 * Offline tolerance: if the RPC is unreachable, the boundary vectors are
 * stored with NO verdict (decision 'SEEDED_OFFLINE') rather than a fake
 * one; opening their receipt recomputes them live.
 */
import { ORDERGUARD } from '../chain/client.js';
import { PUBLISHED_RULE_ID, RULE_VERSIONS, publishedRule } from '../registry/rules.js';
import { append } from './ledger.js';
import { db } from './db.js';
import { runSweep } from './sweep.js';
import { determine, type DeterminationResult } from './verify.js';
import { scanProcessor } from './census.js';
import type { BispVector } from '../rule/pack.js';

/** Every decision state, and both sides of both cut-offs.
 *  Interleaved on purpose: the ledger renders newest-first, so a grouped
 *  array shows an unbroken run of one outcome at the top of the page. */
const BOUNDARY_VECTORS: BispVector[] = [
  // over both cut-offs
  { pmt: 55, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // over both, with the relaxation
  { pmt: 100, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // excluded — government employee
  { pmt: 10, disabledMember: false, govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false },
  // the classic demo vector — eligible
  { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // just over the standard cut-off
  { pmt: 33, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // eligible under the PWD window
  { pmt: 35, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // just over the PWD cut-off
  { pmt: 38, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // eligible, on the standard boundary
  { pmt: 32, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // excluded — spouse of a government employee
  { pmt: 15, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: true, largeLandholder: false },
  // eligible, on the PWD boundary
  { pmt: 37, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
  // excluded — large landholder
  { pmt: 20, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: true },
  // eligible — the floor
  { pmt: 0, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
];

const wipe = () => {
  // `kv` is deliberately NOT wiped: it holds `implBaseline`, the frozen
  // EIP-1967 implementation hash that drift detection compares against.
  // Clearing it would silently re-freeze the baseline on the next read, so a
  // processor upgrade would be adopted as the new normal instead of reported.
  db.exec('DELETE FROM ledger; DELETE FROM determinations; DELETE FROM counterexamples; DELETE FROM sweeps;');
};

async function main() {
  console.log('seed: wiping tables…');
  wipe();

  for (const version of RULE_VERSIONS) {
    const sweep = await runSweep(version.ruleId);
    console.log(`  sweep #${sweep.sweepId} ${version.ruleId} (${version.label.toLowerCase()}): ${sweep.netlistAgrees}/${sweep.total} agree, ${sweep.total - sweep.netlistAgrees} counterexamples`);
  }

  console.log('seed: boundary determinations for the published rule…');
  let online = 0;
  let offline = 0;
  for (const v of BOUNDARY_VECTORS) {
    try {
      const r: DeterminationResult = await determine(v);
      online++;
      console.log(`  ✓ pmt=${String(v.pmt).padStart(3)} → ${r.decision.padEnd(13)} ${r.receipt} (liveness ${r.liveness?.outcome ?? '—'})`);
    } catch {
      // Offline: store the vector with NO verdict. Never invent one.
      const entry = append('determination.offline-seed', {
        vector: v,
        decision: null,
        note: 'seeded while the RPC was unreachable — no verdict recorded; open the receipt to determine it live',
        ruleId: PUBLISHED_RULE_ID,
      });
      db.prepare(
        `INSERT INTO determinations
         (seq, ts, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder,
          decision, localOut, corroboratedBy, corroboratingCircuit, blockHash, blockNumber,
          netlistSha256, ledgerHash, ruleId, withholdReason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        entry.seq, entry.ts, v.pmt,
        v.disabledMember ? 1 : 0, v.govtEmployee ? 1 : 0, v.govtEmployeeSpouse ? 1 : 0, v.largeLandholder ? 1 : 0,
        'SEEDED_OFFLINE', -1, null, null, '0x' + '00'.repeat(32), 0,
        publishedRule().netlistSha256, entry.hash, PUBLISHED_RULE_ID, null,
      );
      offline++;
      console.log(`  ~ pmt=${String(v.pmt).padStart(3)} seeded offline (RPC unreachable — no verdict recorded)`);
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

  console.log(`\nseed complete: ${online} chained determinations, ${offline} offline seeds (no verdict), ${RULE_VERSIONS.length} sweeps`);
  process.exit(0);
}

main().catch((e) => {
  console.error('seed failed:', e.message);
  process.exit(1);
});
