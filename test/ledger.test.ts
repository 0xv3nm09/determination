import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { append, chainHeadAt, entries, resetVerifyCacheForTest, verifyChain } from '../src/server/ledger.js';
import { db } from '../src/server/db.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const GENESIS = '0'.repeat(64);

/** five linked entries, re-created for every test so each one starts from an intact chain */
const seedFive = () => {
  db.exec('DELETE FROM ledger');
  // the memo cache is module-level and survives the re-seed; two seeds that
  // land in the same millisecond reproduce identical hashes and keys, so
  // without this the next case can be served the previous case's answer
  resetVerifyCacheForTest();
  for (let i = 1; i <= 5; i++) append(i % 2 ? 'determination' : 'sweep', { i, note: `entry ${i}` });
};
beforeEach(seedFive);

const row = (seq: number) =>
  db.prepare<[number], { seq: number; ts: number; kind: string; payload: string; prevHash: string; hash: string }>(
    'SELECT seq, ts, kind, payload, prevHash, hash FROM ledger WHERE seq = ?',
  ).get(seq);

describe('the evidence ledger', () => {
  it('starts empty and intact', () => {
    db.exec('DELETE FROM ledger');
    expect(verifyChain()).toEqual({ intact: true, length: 0 });
    expect(entries()).toEqual([]);
    expect(chainHeadAt(1)).toBeNull();
    expect(chainHeadAt(0)).toBeNull();
  });

  it('chains every entry to the one before it', () => {
    expect(verifyChain()).toEqual({ intact: true, length: 5 });

    let prev = GENESIS;
    for (const e of entries().reverse()) {
      expect(e.prevHash).toBe(prev);
      // recompute independently, from exactly what is stored
      const stored = row(e.seq)!;
      expect(stored.payload).toBe(JSON.stringify(e.payload));
      expect(e.hash).toBe(sha(`${prev}|${stored.seq}|${stored.ts}|${stored.kind}|${stored.payload}`));
      expect(e.hash).toHaveLength(64);
      prev = e.hash;
    }
  });

  it('reports the recomputed head at any entry', () => {
    for (let seq = 1; seq <= 5; seq++) expect(chainHeadAt(seq)).toBe(row(seq)!.hash);
    expect(chainHeadAt(6)).toBeNull();
    expect(chainHeadAt(2.5)).toBeNull();
  });

  it('detects an edited payload — and only from there on', () => {
    // in real life the health poll verifies continuously — that is what
    // populates the memoized fast path before anything is tampered with
    expect(verifyChain()).toEqual({ intact: true, length: 5 });
    db.prepare("UPDATE ledger SET payload = replace(payload, 'entry 3', 'entry THREE') WHERE seq = 3").run();
    // documented caveat: the memoized path is keyed on count + head, and a
    // mid-row edit changes neither — the cached result stands until an
    // append or a forced recompute
    expect(verifyChain()).toEqual({ intact: true, length: 5 });
    expect(verifyChain({ force: true })).toEqual({ intact: false, brokenAt: 3, length: 5 });
    expect(chainHeadAt(2)).toBe(row(2)!.hash); // still verifiable before the break
    expect(chainHeadAt(3)).toBeNull();
    expect(chainHeadAt(5)).toBeNull();
  });

  it('the next append invalidates the memoized result', () => {
    expect(verifyChain()).toEqual({ intact: true, length: 5 }); // the poll populates the fast path
    db.prepare("UPDATE ledger SET payload = replace(payload, 'entry 3', 'entry THREE') WHERE seq = 3").run();
    expect(verifyChain().intact).toBe(true); // the cached fast path
    const added = append('after-tamper', {});
    // the append re-chains from the stored head — it does not repair the break
    expect(added.prevHash).toBe(row(5)!.hash);
    expect(verifyChain().intact).toBe(false);
  });

  it('detects a forged hash', () => {
    db.prepare("UPDATE ledger SET hash = ? WHERE seq = 5").run('f'.repeat(64));
    expect(verifyChain()).toEqual({ intact: false, brokenAt: 5, length: 5 });
    expect(chainHeadAt(4)).toBe(row(4)!.hash);
  });

  it('detects a removed entry', () => {
    db.prepare('DELETE FROM ledger WHERE seq = 4').run();
    expect(verifyChain().intact).toBe(false);
    expect(chainHeadAt(3)).toBe(row(3)!.hash);
    expect(chainHeadAt(4)).toBeNull(); // 4 is gone
    expect(chainHeadAt(5)).toBeNull(); // and 5 no longer chains from 3
  });

  it('numbers continue from the highest entry ever written, never from a gap', () => {
    db.prepare('DELETE FROM ledger WHERE seq = 4').run();
    const added = append('after-delete', {});
    expect(added.seq).toBe(6);
    expect(added.prevHash).toBe(row(5)!.hash);
  });
});
