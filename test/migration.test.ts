/**
 * Upgrading the store from the previous release's schema.
 *
 * The schema here is the one shipped before per-row statuses existed. An
 * install must keep its evidence and simply work after `git pull`.
 */
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const OLD_SCHEMA = `
CREATE TABLE IF NOT EXISTS ledger (
  seq INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL,
  payload TEXT NOT NULL, prevHash TEXT NOT NULL, hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS determinations (
  seq INTEGER PRIMARY KEY, ts INTEGER NOT NULL,
  pmt INTEGER NOT NULL, disabledMember INTEGER NOT NULL, govtEmployee INTEGER NOT NULL,
  govtEmployeeSpouse INTEGER NOT NULL, largeLandholder INTEGER NOT NULL,
  decision TEXT NOT NULL, localOut INTEGER NOT NULL,
  corroboratedBy TEXT, corroboratingCircuit INTEGER, blockHash TEXT, blockNumber INTEGER,
  netlistSha256 TEXT NOT NULL, ledgerHash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS circuits (
  processor TEXT NOT NULL, circuitId INTEGER NOT NULL, nIn INTEGER NOT NULL, nOut INTEGER NOT NULL,
  nState INTEGER NOT NULL, gateCount INTEGER NOT NULL, netlistHex TEXT NOT NULL, netlistSha256 TEXT NOT NULL,
  blockHash TEXT NOT NULL, verifiedAt INTEGER NOT NULL, PRIMARY KEY (processor, circuitId)
);
CREATE TABLE IF NOT EXISTS counterexamples (
  id INTEGER PRIMARY KEY, sweepId INTEGER NOT NULL, ts INTEGER NOT NULL,
  pmt INTEGER NOT NULL, disabledMember INTEGER NOT NULL, govtEmployee INTEGER NOT NULL,
  govtEmployeeSpouse INTEGER NOT NULL, largeLandholder INTEGER NOT NULL,
  vecHex TEXT NOT NULL, circuitOut INTEGER NOT NULL, publishedOut INTEGER NOT NULL, agree INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cex_sweep ON counterexamples(sweepId, agree);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

describe('upgrading a database from the previous release', () => {
  it('keeps the evidence and accepts new writes', async () => {
    const old = new Database(path.join(process.env.DATA_DIR!, 'determination.db'));
    old.exec(OLD_SCHEMA);
    // a genuine two-entry chain, as the previous release would have written it
    const sha = (s: string) => createHash('sha256').update(s).digest('hex');
    const GENESIS = '0'.repeat(64);
    const T1 = 1700000000000;
    const T2 = 1700000000001;
    const P1 = JSON.stringify({ pmt: 24 });
    const P2 = JSON.stringify({ sweepId: 1 });
    const H1 = sha(`${GENESIS}|1|${T1}|determination|${P1}`);
    const H2 = sha(`${H1}|2|${T2}|sweep|${P2}`);
    old.prepare('INSERT INTO ledger VALUES (1, ?, ?, ?, ?, ?)').run(T1, 'determination', P1, GENESIS, H1);
    old.prepare('INSERT INTO ledger VALUES (2, ?, ?, ?, ?, ?)').run(T2, 'sweep', P2, H1, H2);
    old.prepare(
      'INSERT INTO determinations VALUES (1, 1700000000000, 24, 0, 0, 0, 0, ?, 1, NULL, NULL, ?, 1, ?, ?)',
      // ledgerHash must be the hash of the ledger entry this row points at —
      // that is what finalize() stores, and what a receipt id is checked against
    ).run('ELIGIBLE', '0x' + '12'.repeat(32), 'c'.repeat(64), H1);
    old.prepare('INSERT INTO counterexamples VALUES (1, 1, 1700000000001, 0, 0, 0, 0, 0, ?, 1, 1, 1)').run('0x0000');
    old.close();

    const db = (await import('../src/server/db.js')).db;
    const cols = (db.prepare('PRAGMA table_info(counterexamples)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).not.toContain('agree');
    expect(cols).toEqual(expect.arrayContaining(['status', 'chainOut', 'ruleId']));
    const detCols = (db.prepare('PRAGMA table_info(determinations)').all() as { name: string }[]).map((c) => c.name);
    expect(detCols).toEqual(expect.arrayContaining(['ruleId', 'withholdReason']));

    // evidence is untouched; only the unattributable sweep cache is dropped
    const { verifyChain, entries } = await import('../src/server/ledger.js');
    expect(verifyChain()).toEqual({ intact: true, length: 2 });
    expect(entries().map((e) => e.kind).sort()).toEqual(['determination', 'sweep']);
    expect((db.prepare('SELECT decision FROM determinations').get() as { decision: string }).decision).toBe('ELIGIBLE');
    expect((db.prepare('SELECT COUNT(*) AS n FROM counterexamples').get() as { n: number }).n).toBe(0);

    // and new writes work on the migrated tables
    const { runSweep, sweepRows } = await import('../src/server/sweep.js');
    const s = await runSweep();
    expect(s.total).toBe(1616);
    expect(s.sweepId).toBe(2); // ids continue after the sweep recorded in the old ledger
    expect(sweepRows(s.sweepId, { limit: 5000 })).toHaveLength(1616);
    const { reverify } = await import('../src/server/verify.js');
    expect(reverify(`DET-1-${H1.slice(0, 8)}`)!.recomputed.matches).toBe(true); // the old row gets the published rule by default
    // a receipt id carries its own ledger hash, so a wrong one is not that receipt
    expect(reverify('DET-1-deadbeef')).toBeNull();
    expect(reverify('DET-1-' + H1.slice(0, 8).toUpperCase())).toBeNull();
    expect(reverify('1')!.recomputed.matches).toBe(true); // a bare seq still resolves
    expect(verifyChain().length).toBe(3);
  });

  it('opening it a second time changes nothing', async () => {
    vi.resetModules();
    const db = (await import('../src/server/db.js')).db;
    const cols = (db.prepare('PRAGMA table_info(counterexamples)').all() as { name: string }[]).map((c) => c.name);
    expect(cols).not.toContain('agree');
    expect((db.prepare('SELECT COUNT(*) AS n FROM counterexamples').get() as { n: number }).n).toBe(1616);
  });
});
