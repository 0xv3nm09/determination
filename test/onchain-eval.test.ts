/**
 * The pinned, batched evaluator that gives the sweep and drift their third leg.
 * The chain is mocked at the pinnedRead boundary; what is tested here is the
 * pinning, the ordering and the failure accounting around it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ HEAD: ('0x' + 'cd'.repeat(32)) as `0x${string}`, PIN: ('0x' + 'ef'.repeat(32)) as `0x${string}` }));

vi.mock('../src/chain/pinnedCall.js', () => ({ pinnedRead: vi.fn() }));

import { pinnedRead } from '../src/chain/pinnedCall.js';
import { evalVectorsOnChain } from '../src/chain/onchainEval.js';

const PROCESSOR = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355' as const;
const vec = (i: number) => `0x${i.toString(16).padStart(4, '0')}` as `0x${string}`;

const fakeClient = (head = h.HEAD) =>
  ({
    getBlock: vi.fn(async (args: { blockHash?: `0x${string}` }) => ({ hash: args.blockHash ?? head, number: 7_000_000n })),
  }) as unknown as Parameters<typeof evalVectorsOnChain>[0]['client'];

beforeEach(() => {
  vi.mocked(pinnedRead).mockReset();
});

describe('evaluating a batch of vectors on chain', () => {
  it('returns one output per vector, in order', async () => {
    vi.mocked(pinnedRead).mockImplementation(async (opts) => ((opts.args![1] as string).endsWith('0003') ? '0x00' : '0x01') as never);
    const r = await evalVectorsOnChain({ client: fakeClient(), processor: PROCESSOR, circuitId: 25, vectors: [vec(1), vec(2), vec(3), vec(4)] });
    expect(r.outputs).toEqual(['0x01', '0x01', '0x00', '0x01']);
    expect([r.ok, r.failed]).toEqual([4, 0]);
  });

  it('pins every call to ONE block hash — the head, read once', async () => {
    vi.mocked(pinnedRead).mockImplementation(async () => '0x01');
    const client = fakeClient();
    const r = await evalVectorsOnChain({ client, processor: PROCESSOR, circuitId: 25, vectors: Array.from({ length: 40 }, (_, i) => vec(i)) });
    expect(r.blockHash).toBe(h.HEAD);
    expect(r.blockNumber).toBe('7000000');
    expect(client.getBlock).toHaveBeenCalledTimes(1);
    const hashes = new Set(vi.mocked(pinnedRead).mock.calls.map((c) => c[0].blockHash));
    expect(hashes).toEqual(new Set([h.HEAD]));
  });

  it('pins to a caller-supplied hash, so two circuits can be proven at the same block', async () => {
    vi.mocked(pinnedRead).mockImplementation(async () => '0x01');
    const r = await evalVectorsOnChain({ client: fakeClient(), processor: PROCESSOR, circuitId: 25, vectors: [vec(1)], blockHash: h.PIN });
    expect(r.blockHash).toBe(h.PIN);
    expect(vi.mocked(pinnedRead).mock.calls[0]![0].blockHash).toBe(h.PIN);
  });

  it('calls eval(circuitId, packedBytes) on that processor', async () => {
    vi.mocked(pinnedRead).mockImplementation(async () => '0x01');
    await evalVectorsOnChain({ client: fakeClient(), processor: PROCESSOR, circuitId: 25, vectors: [vec(7)] });
    expect(vi.mocked(pinnedRead).mock.calls[0]![0]).toMatchObject({ address: PROCESSOR, functionName: 'eval', args: [25n, '0x0007'] });
  });

  it('a call that fails is reported as unanswered — never filled in with a guess', async () => {
    vi.mocked(pinnedRead).mockImplementation(async (opts) => {
      if ((opts.args![1] as string).endsWith('0002')) throw new Error('429 too many requests');
      return '0x01';
    });
    const r = await evalVectorsOnChain({ client: fakeClient(), processor: PROCESSOR, circuitId: 25, vectors: [vec(1), vec(2), vec(3)] });
    expect(r.outputs).toEqual(['0x01', null, '0x01']);
    expect([r.ok, r.failed]).toEqual([2, 1]);
    // it was tried twice: once in the first pass, once in the gentle retry
    expect(r.attempts).toBe(4);
  });

  it('retries what failed, and succeeds if the retry gets through', async () => {
    let calls = 0;
    vi.mocked(pinnedRead).mockImplementation(async () => {
      calls++;
      if (calls === 1) throw new Error('burst');
      return '0x00';
    });
    const r = await evalVectorsOnChain({ client: fakeClient(), processor: PROCESSOR, circuitId: 25, vectors: [vec(1)] });
    expect(r.outputs).toEqual(['0x00']);
    expect(r.failed).toBe(0);
  });

  it('handles an empty batch without touching the chain', async () => {
    const r = await evalVectorsOnChain({ client: fakeClient(), processor: PROCESSOR, circuitId: 25, vectors: [] });
    expect([r.ok, r.failed, r.attempts]).toEqual([0, 0, 0]);
    expect(pinnedRead).not.toHaveBeenCalled();
  });
});
