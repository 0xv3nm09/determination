/**
 * FR-02 and FR-04, against a rule whose circuit is on chain.
 *
 * The chain is mocked at the pinnedRead boundary; everything above it —
 * the byte comparison, the output comparison, withholding, the ledger — is
 * the real code. (The contracts themselves are exercised on a real fork by
 * `npm run tapeout:rehearse`.)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = await vi.hoisted(async () => {
  const PROCESSOR = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355';
  const PUBLISHED_SHA = '35f8dc5234954d485c3ee19a523a85518f8128a9be5edaaad2e35097fd168380';
  // imports must happen here too: static imports are not initialised yet when this runs
  const fs = await import('node:fs');
  const pathModule = await import('node:path');
  const file = pathModule.join(fs.mkdtempSync(pathModule.join(process.env.DATA_DIR!, 'live-')), 'circuit-live.json');
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        mode: 'mainnet', chainId: 196, ruleId: 'BISP-KAFAALAT-V2', processor: PROCESSOR, circuitId: 25,
        netlistSha256: PUBLISHED_SHA, mintTx: null, tapeoutTx: '0x' + '11'.repeat(32),
        blockHash: '0x' + '22'.repeat(32), blockNumber: '1', account: '0x' + '33'.repeat(20), tapedAt: 1,
      },
    ]),
  );
  process.env.LIVE_CIRCUITS_FILE = file;
  return {
    HEAD: ('0x' + 'ab'.repeat(32)) as `0x${string}`,
    PROCESSOR: PROCESSOR as `0x${string}`,
    PUBLISHED_SHA,
  };
});
const PROCESSOR = h.PROCESSOR;

vi.mock('../src/chain/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/chain/client.js')>();
  return { ...actual, client: { getBlock: vi.fn(async () => ({ number: 76_000_000n, hash: h.HEAD, timestamp: 1n })) } };
});
vi.mock('../src/chain/pinnedCall.js', () => ({ pinnedRead: vi.fn() }));

import { pinnedRead } from '../src/chain/pinnedCall.js';
import { CorroborationUnavailableError, determine, reverify } from '../src/server/verify.js';
import { resetFr02, fr02State } from '../src/registry/fr02.js';
import { publishedRule } from '../src/registry/rules.js';
import { verifyChain } from '../src/server/ledger.js';
import { db } from '../src/server/db.js';
import type { BispVector } from '../src/rule/bisp.js';

const plain = (pmt: number, extra: Partial<BispVector> = {}): BispVector => ({
  pmt, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false, ...extra,
});

/** What the chain answers. `netlist` is the FR-02 read; `eval` is FR-04. */
type Chain = { netlist?: string | Error; eval?: string | Error };
const chain = (c: Chain) =>
  vi.mocked(pinnedRead).mockImplementation(async (opts) => {
    if (opts.functionName === 'netlist') {
      if (c.netlist instanceof Error) throw c.netlist;
      return c.netlist ?? publishedRule().netlist;
    }
    if (c.eval instanceof Error) throw c.eval;
    return c.eval ?? '0x01';
  });
const readsOf = (fn: string) => vi.mocked(pinnedRead).mock.calls.filter((c) => c[0].functionName === fn);
const stored = () => db.prepare<[], { decision: string; withholdReason: string | null; localOut: number }>('SELECT decision, withholdReason, localOut FROM determinations ORDER BY seq').all();

beforeEach(() => {
  resetFr02();
  vi.mocked(pinnedRead).mockReset();
  // every test starts from an empty evidence store
  db.exec('DELETE FROM determinations; DELETE FROM ledger');
});

describe('a live rule: FR-02 before FR-04, on every determination', () => {
  it('the registry sees the circuit as live', () => {
    const r = publishedRule();
    expect(r.circuit).toMatchObject({ status: 'live', processor: PROCESSOR, circuitId: 25 });
  });

  it('byte-checks the circuit, then corroborates the decision', async () => {
    chain({ eval: '0x01' });
    const r = await determine(plain(24));
    expect(r.decision).toBe('ELIGIBLE');
    expect(r.fr02).toMatchObject({ status: 'verified', blockHash: h.HEAD, blockNumber: '76000000' });
    expect(r.corroboration).toEqual({ compared: true, matches: true, onChainOutput: '0x01', blockHash: h.HEAD });
    expect(r.liveness).toBeNull(); // the stand-in probe is not used once the real circuit exists

    const order = vi.mocked(pinnedRead).mock.calls.map((c) => c[0].functionName);
    expect(order).toEqual(['netlist', 'eval']);
    expect(readsOf('netlist')[0]![0]).toMatchObject({ address: PROCESSOR, args: [25n], blockHash: h.HEAD });
    expect(readsOf('eval')[0]![0]).toMatchObject({ address: PROCESSOR, args: [25n, '0x1800'], blockHash: h.HEAD });
  });

  it('a matching 0 is a NOT_ELIGIBLE decision — NOT a withholding', async () => {
    // regression: an earlier version withheld whenever the on-chain bit was 0,
    // which would have withheld every negative determination once live
    chain({ eval: '0x00' });
    const r = await determine(plain(33));
    expect(r.decision).toBe('NOT_ELIGIBLE');
    expect(r.withholdReason).toBeNull();
    expect(r.corroboration?.matches).toBe(true);
    expect(stored()).toEqual([{ decision: 'NOT_ELIGIBLE', withholdReason: null, localOut: 0 }]);
  });

  it('withholds — and records why — when the chain disagrees with the local engine', async () => {
    chain({ eval: '0x00' });
    const r = await determine(plain(24));
    expect(r.decision).toBe('WITHHELD');
    expect(r.withholdReason).toBe('disagreement');
    expect(r.localDecision).toBe('ELIGIBLE');
    expect(r.corroboration).toMatchObject({ compared: true, matches: false, onChainOutput: '0x00' });
    expect(stored()).toEqual([{ decision: 'WITHHELD', withholdReason: 'disagreement', localOut: 1 }]);
    expect(verifyChain().intact).toBe(true);

    const again = reverify(r.receipt)!;
    expect(again.withheld).toBe(true);
    expect(again.withholdReason).toBe('disagreement');
    // what must still hold for a withheld determination is its local result
    expect(again.recomputed).toEqual({ decision: 'ELIGIBLE', localOut: 1, matches: true });
  });

  it('withholds without evaluating the circuit when the bytes on chain are not the rule', async () => {
    chain({ netlist: '0x' + '00'.repeat(322), eval: '0x01' });
    const r = await determine(plain(24));
    expect(r.decision).toBe('WITHHELD');
    expect(r.withholdReason).toBe('netlist_mismatch');
    expect(r.fr02?.status).toBe('mismatch');
    expect(r.corroboration).toBeNull();
    expect(readsOf('eval')).toHaveLength(0);
    expect(stored()).toEqual([{ decision: 'WITHHELD', withholdReason: 'netlist_mismatch', localOut: 1 }]);
  });

  it('caches a passing byte-check for a while, so it is not re-read on every call', async () => {
    chain({ eval: '0x01' });
    await determine(plain(24));
    await determine(plain(24));
    expect(readsOf('netlist')).toHaveLength(1);
    expect(readsOf('eval')).toHaveLength(2);
    expect(fr02State(publishedRule()).checkedAt).not.toBeNull();
  });

  it('issues nothing at all if the circuit cannot be byte-checked', async () => {
    chain({ netlist: new Error('rpc down'), eval: '0x01' });
    await expect(determine(plain(24))).rejects.toBeInstanceOf(CorroborationUnavailableError);
    expect(readsOf('eval')).toHaveLength(0);
    expect(stored()).toHaveLength(0);
    expect(verifyChain().length).toBe(0);
    expect(fr02State(publishedRule()).status).toBe('unverified');
  });

  it('issues nothing if the circuit cannot be evaluated', async () => {
    chain({ eval: new Error('rpc down') });
    await expect(determine(plain(24))).rejects.toBeInstanceOf(CorroborationUnavailableError);
    expect(stored()).toHaveLength(0);
  });

  it('a mismatch stays a mismatch even when the next read fails', async () => {
    chain({ netlist: '0x' + 'ff'.repeat(322) });
    const first = await determine(plain(24));
    expect(first.withholdReason).toBe('netlist_mismatch');

    chain({ netlist: new Error('rpc down') });
    const second = await determine(plain(24));
    expect(second.withholdReason).toBe('netlist_mismatch');
    expect(second.fr02?.status).toBe('mismatch');
  });
});
