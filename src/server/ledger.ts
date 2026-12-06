import { createHash } from 'node:crypto';
import { db } from './db.js';

/**
 * Append-only, SHA-256 hash-chained evidence ledger.
 *
 * Every determination is a ledger entry; entry N's hash covers entry N-1's
 * hash, so tampering with any past entry breaks the whole chain. A third
 * party can verify the ledger without trusting the operator: recompute the
 * hashes, check they link.
 *
 * The model is structurally absent from the decision — the policy engine is
 * a compiled netlist, a pure function over packed bits. The ledger records
 * what ran, on what inputs, pinned to which block.
 */

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export interface LedgerEntry {
  seq: number;
  ts: number;
  kind: string;
  payload: unknown;
  prevHash: string;
  hash: string;
}

function lastHash(): string {
  const row = db
    .prepare<[], { hash: string }>('SELECT hash FROM ledger ORDER BY seq DESC LIMIT 1')
    .get();
  return row?.hash ?? '0'.repeat(64); // genesis
}

/**
 * Reading the head and writing the next entry is one transaction, so two
 * writers can never compute a hash over a head that has already moved. The
 * `seq` primary key would catch it, but as a rejected insert rather than as
 * something that cannot happen.
 */
const appendTx = db.transaction((kind: string, payloadJson: string, ts: number): LedgerEntry => {
  const prev = lastHash();
  const seq =
    (db.prepare<[], { m: number | null }>('SELECT MAX(seq) AS m FROM ledger').get()?.m ?? 0) + 1;
  const hash = sha(`${prev}|${seq}|${ts}|${kind}|${payloadJson}`);
  db.prepare(
    'INSERT INTO ledger (seq, ts, kind, payload, prevHash, hash) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(seq, ts, kind, payloadJson, prev, hash);
  return { seq, ts, kind, payload: undefined, prevHash: prev, hash };
});

export function append(kind: string, payload: unknown): LedgerEntry {
  const entry = appendTx(kind, JSON.stringify(payload), Date.now());
  return { ...entry, payload };
}

export function entries(limit = 200): LedgerEntry[] {
  const rows = db
    .prepare<[number], { seq: number; ts: number; kind: string; payload: string; prevHash: string; hash: string }>(
      'SELECT seq, ts, kind, payload, prevHash, hash FROM ledger ORDER BY seq DESC LIMIT ?',
    )
    .all(limit);
  return rows.map((r) => ({
    seq: r.seq,
    ts: r.ts,
    kind: r.kind,
    payload: JSON.parse(r.payload) as unknown,
    prevHash: r.prevHash,
    hash: r.hash,
  }));
}

const GENESIS = '0'.repeat(64);

/**
 * The recomputed head hash at `seq`, or null if the chain is broken at or
 * before it (or the entries are not contiguous up to it). Used to check an
 * on-chain anchor against the local ledger.
 */
export function chainHeadAt(seq: number): string | null {
  if (!Number.isInteger(seq) || seq < 1) return null;
  const rows = db
    .prepare<[number], { seq: number; ts: number; kind: string; payload: string; prevHash: string; hash: string }>(
      'SELECT seq, ts, kind, payload, prevHash, hash FROM ledger WHERE seq <= ? ORDER BY seq',
    )
    .all(seq);
  if (rows.length !== seq) return null;
  let prev = GENESIS;
  for (const r of rows) {
    const expect = sha(`${prev}|${r.seq}|${r.ts}|${r.kind}|${r.payload}`);
    if (r.prevHash !== prev || r.hash !== expect) return null;
    prev = r.hash;
  }
  return rows.length ? prev : null;
}

/** Two indexed reads instead of a full scan when nothing has changed. */
let verifyCache: {
  count: number;
  head: string;
  result: { intact: boolean; brokenAt?: number; length: number };
} | null = null;

/**
 * Recompute the whole chain; returns { intact: false, brokenAt } on tampering.
 *
 * Memoized on the only two things that can change the answer — the entry
 * count and the head hash — so the common path is two indexed reads, and a
 * full recompute happens the moment anything is appended or removed.
 *
 * Caveat, stated on purpose: editing a past row WITHOUT changing the count
 * or the head hash is missed until the next append. `force` bypasses the
 * cache — GET /api/ledger/verify?force=1 exposes the strong guarantee on
 * demand, and the Ledger page's verify-now button calls it.
 */
export function verifyChain(opts: { force?: boolean } = {}): { intact: boolean; brokenAt?: number; length: number } {
  const head = db.prepare<[], { hash: string } | undefined>('SELECT hash FROM ledger ORDER BY seq DESC LIMIT 1').get();
  const count = (db.prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM ledger').get() ?? { n: 0 }).n;
  const headHash = head?.hash ?? '';
  if (!opts.force && verifyCache && verifyCache.count === count && verifyCache.head === headHash) {
    return verifyCache.result;
  }

  const rows = db
    .prepare<[], { seq: number; ts: number; kind: string; payload: string; prevHash: string; hash: string }>(
      'SELECT seq, ts, kind, payload, prevHash, hash FROM ledger ORDER BY seq',
    )
    .all();
  let prev = '0'.repeat(64);
  let brokenAt: number | undefined;
  let intact = true;
  for (const r of rows) {
    const expect = sha(`${prev}|${r.seq}|${r.ts}|${r.kind}|${r.payload}`);
    if (r.prevHash !== prev || r.hash !== expect) {
      intact = false;
      brokenAt = r.seq;
      break;
    }
    prev = r.hash;
  }
  const result = intact ? { intact: true, length: rows.length } : { intact: false, brokenAt, length: rows.length };
  verifyCache = { count, head: headHash, result };
  return result;
}

/**
 * The memo must not outlive the rows it described. Tests re-seed the ledger
 * between cases, and a re-seed that lands in the same millisecond as the
 * last one reproduces every hash byte-identically — same count, same head,
 * same key — so a stale result from the previous case would be served.
 * Same shape as anchor.ts's resetAnchorStatus: drop the cache, nothing else.
 */
export function resetVerifyCacheForTest(): void {
  verifyCache = null;
}
