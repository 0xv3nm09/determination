import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExecutionRevertedError, BaseError } from 'viem';
import type { BispVector } from '../src/rule/bisp.js';

const h = vi.hoisted(() => ({ HEAD: ('0x' + 'ab'.repeat(32)) as `0x${string}` }));

vi.mock('../src/chain/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/chain/client.js')>();
  return { ...actual, client: { getBlock: vi.fn(async () => ({ number: 76_000_000n, hash: h.HEAD, timestamp: 1n })) } };
});
vi.mock('../src/chain/pinnedCall.js', () => ({ pinnedRead: vi.fn(async () => '0x01') }));

import { pinnedRead } from '../src/chain/pinnedCall.js';
import { client } from '../src/chain/client.js';
import { ValidationError, determine, reverify, validate, recompute, LIVENESS_PROBE } from '../src/server/verify.js';
import { publishedRule } from '../src/registry/rules.js';
import { verifyChain } from '../src/server/ledger.js';
import { db } from '../src/server/db.js';
import { packBisp } from '../src/rule/pack.js';

const plain = (pmt: number, extra: Partial<BispVector> = {}): BispVector => ({
  pmt,
  disabledMember: false,
  govtEmployee: false,
  govtEmployeeSpouse: false,
  largeLandholder: false,
  ...extra,
});
const mocked = () => vi.mocked(pinnedRead);
const rows = () => db.prepare<[], { seq: number; decision: string; ruleId: string; pmt: number; blockHash: string; withholdReason: string | null }>('SELECT seq, decision, ruleId, pmt, blockHash, withholdReason FROM determinations ORDER BY seq').all();

beforeEach(() => {
  mocked().mockReset().mockImplementation(async () => '0x01');
  // every test starts from an empty evidence store
  db.exec('DELETE FROM determinations; DELETE FROM ledger');
});

describe('input validation — FR-03', () => {
  it('accepts a well-formed vector', () => {
    expect(validate(plain(24))).toEqual(plain(24));
  });

  it('rejects everything outside the declared range before it reaches a circuit', () => {
    const bad: unknown[] = [null, undefined, 'x', [], {}, { ...plain(24), pmt: '24' }, { ...plain(24), pmt: -1 }, { ...plain(24), pmt: 101 }, { ...plain(24), pmt: 1.5 }, { ...plain(24), pmt: null }, { ...plain(24), disabledMember: 'yes' }, { ...plain(24), govtEmployee: 1 }, { ...plain(24), largeLandholder: undefined }, { ...plain(24), ruleId: 7 }];
    for (const input of bad) expect(() => validate(input)).toThrow(ValidationError);
    expect(() => validate({ ...plain(24), pmt: 101 })).toThrow('pmt must be an integer 0..100');
    expect(() => validate({ ...plain(24), disabledMember: 'yes' })).toThrow('disabledMember must be a boolean');
  });
});

describe('recompute — a pure function, no chain', () => {
  const rule = publishedRule();
  it.each([
    [0, 'ELIGIBLE'], [32, 'ELIGIBLE'], [33, 'NOT_ELIGIBLE'],
  ] as const)('pmt %i → %s', (pmt, want) => {
    expect(recompute(rule, plain(pmt)).decision).toBe(want);
  });
  it('applies the PWD window and the exclusions', () => {
    expect(recompute(rule, plain(37, { disabledMember: true })).decision).toBe('ELIGIBLE');
    expect(recompute(rule, plain(38, { disabledMember: true })).decision).toBe('NOT_ELIGIBLE');
    expect(recompute(rule, plain(5, { govtEmployee: true })).decision).toBe('NOT_ELIGIBLE');
    expect(recompute(rule, plain(5, { disabledMember: true, largeLandholder: true })).decision).toBe('NOT_ELIGIBLE');
  });
  it('returns exactly the bytes eval() receives', () => {
    expect(recompute(rule, plain(36, { disabledMember: true })).packed).toBe(packBisp(plain(36, { disabledMember: true })));
  });
});

describe('a determination against a rule that is not yet live', () => {
  it('is decided locally, pinned to a block, and says what backs it', async () => {
    const r = await determine(plain(24));
    expect(r.decision).toBe('ELIGIBLE');
    expect(r.withholdReason).toBeNull();
    expect(r.rule.label).toBe('PUBLISHED');
    expect(r.packed).toBe('0x1800');
    expect(r.block).toEqual({ number: '76000000', hash: h.HEAD });
    // no corroboration is claimed for a circuit that does not exist
    expect(r.corroboration).toBeNull();
    expect(r.fr02).toBeNull();
    expect(r.liveness).toMatchObject({ processor: LIVENESS_PROBE.processor, circuitId: LIVENESS_PROBE.circuitId, outcome: 'ok' });
    expect(r.attestation.source).toBe('evidence/gates.json');
    expect(r.receipt).toMatch(/^DET-1-[0-9a-f]{8}$/);
    expect(r.ledgerSeq).toBe(1);
    expect(r.ledgerPrevHash).toBe('0'.repeat(64));
    expect(r.ledgerHash).toHaveLength(64);
  });

  it('returns NOT_ELIGIBLE as a decision — nothing is withheld in compiled mode', async () => {
    expect((await determine(plain(33))).decision).toBe('NOT_ELIGIBLE');
    expect((await determine(plain(37, { disabledMember: true }))).decision).toBe('ELIGIBLE');
    expect((await determine(plain(38, { disabledMember: true }))).decision).toBe('NOT_ELIGIBLE');
  });

  it('the liveness probe is a pinned read of the wide stand-in circuit — and only that', async () => {
    await determine(plain(24));
    expect(mocked()).toHaveBeenCalledTimes(1);
    expect(mocked().mock.calls[0]![0]).toMatchObject({
      address: LIVENESS_PROBE.processor,
      functionName: 'eval',
      args: [18n, '0x1800'],
      blockHash: h.HEAD,
    });
  });

  it('a failed liveness probe is reported, not hidden — and does not change the decision', async () => {
    mocked().mockRejectedValue(Object.assign(new Error('fetch failed'), { name: 'FetchError' }));
    const r = await determine(plain(24));
    expect(r.decision).toBe('ELIGIBLE');
    expect(r.liveness?.outcome).toBe('rpc_unreachable');

    mocked().mockRejectedValue(new ExecutionRevertedError({ cause: new BaseError('execution reverted') }));
    const r2 = await determine(plain(24));
    expect(r2.liveness?.outcome).toBe('probe_reverted');
  });

  it('can be run against a hypothetical version, and says so', async () => {
    const r = await determine({ ...plain(34), ruleId: 'BISP-KAFAALAT-V2-C35' });
    expect(r.decision).toBe('ELIGIBLE');
    expect(r.rule.label).toBe('HYPOTHETICAL');
    expect((await determine(plain(34))).decision).toBe('NOT_ELIGIBLE');
    expect(rows().at(-1)!.ruleId).toBe('BISP-KAFAALAT-V2');
  });

  it('refuses an unknown rule version', async () => {
    await expect(determine({ ...plain(24), ruleId: 'NOPE' })).rejects.toBeInstanceOf(ValidationError);
    expect(rows()).toHaveLength(0);
  });

  it('issues nothing without a block to pin it to', async () => {
    vi.mocked(client.getBlock).mockRejectedValueOnce(new Error('rpc down') as never);
    await expect(determine(plain(24))).rejects.toThrow('rpc down');
    expect(rows()).toHaveLength(0);
    expect(verifyChain().length).toBe(0);
  });

  it('writes the ledger entry and the row it promises', async () => {
    const r = await determine(plain(32));
    expect(verifyChain()).toEqual({ intact: true, length: 1 });
    expect(rows()).toEqual([{ seq: r.ledgerSeq, decision: 'ELIGIBLE', ruleId: 'BISP-KAFAALAT-V2', pmt: 32, blockHash: h.HEAD, withholdReason: null }]);
  });
});

describe('re-verification recomputes, never reads back — FR-06', () => {
  it('recomputes the stored inputs and confirms them', async () => {
    const r = await determine(plain(38, { disabledMember: true }));
    const v = reverify(r.receipt)!;
    expect(v.recomputed).toEqual({ decision: 'NOT_ELIGIBLE', localOut: 0, matches: true });
    expect(v.withheld).toBe(false);
    expect(v.ruleId).toBe('BISP-KAFAALAT-V2');
    // also addressable by sequence number
    expect(reverify(String(r.ledgerSeq))!.recomputed.matches).toBe(true);
  });

  it('flags a stored verdict that no longer recomputes', async () => {
    const r = await determine(plain(24));
    db.prepare('UPDATE determinations SET decision = ? WHERE seq = ?').run('NOT_ELIGIBLE', r.ledgerSeq);
    expect(reverify(r.receipt)!.recomputed).toEqual({ decision: 'ELIGIBLE', localOut: 1, matches: false });
  });

  it('has no verdict to compare for an offline-seeded vector', async () => {
    const r = await determine(plain(24));
    db.prepare('UPDATE determinations SET decision = ? WHERE seq = ?').run('SEEDED_OFFLINE', r.ledgerSeq);
    expect(reverify(r.receipt)!.recomputed.matches).toBeNull();
  });

  it('returns nothing for an unknown receipt', () => {
    expect(reverify('DET-999-00000000')).toBeNull();
    expect(reverify('999')).toBeNull();
    expect(reverify('nonsense')).toBeNull();
  });
});
