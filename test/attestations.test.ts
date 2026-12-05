/**
 * Reading attestations back off the chain.
 *
 * This existed as untested code, and that is exactly how it shipped with the
 * anchorer filtered at topic3. `Attested(bytes32 indexed kind, bytes32 root,
 * address indexed by, uint256 at)` has two indexed parameters, so a log
 * carries three topics and `by` is topic2. A 4-position filter matches nothing
 * on a strict node — while anvil is lenient, so the fork rehearsal passed and
 * `attestNow` would have thrown "attestation NOT confirmed" on mainnet AFTER
 * the transaction was mined and paid for.
 */
import { describe, expect, it } from 'vitest';
import { keccak256, toBytes } from 'viem';
import { attestKind, readAttestations } from '../src/server/attest-roots.js';

const CONTRACT = '0x8204da836ed8db0b4dd5c86ba04222124b37de2a' as const;
const ANCHORER = '0x6cf5DB1168691974A8569E86CC1Fe7E5E3F02f6f' as const;
const pad = (a: string) => `0x000000000000000000000000${a.slice(2).toLowerCase()}`;
const TOPIC0 = keccak256(toBytes('Attested(bytes32,bytes32,address,uint256)'));

/** A log in exactly the shape the contract emits: three topics, two data words. */
const log = (kind: Parameters<typeof attestKind>[0], root: string, block: bigint, tx: string) => ({
  blockNumber: block,
  transactionHash: tx,
  topics: [TOPIC0, attestKind(kind), pad(ANCHORER)],
  data: `0x${root.slice(2)}${(1700000000n).toString(16).padStart(64, '0')}`,
});

describe('readAttestations', () => {
  it('filters the anchorer at topic2, where an event with two indexed params puts it', async () => {
    const calls: { topics: unknown[] }[] = [];
    const client = {
      getLogs: async (args: unknown) => {
        calls.push(args as { topics: unknown[] });
        return [];
      },
      getBlockNumber: async () => 100n,
    };
    await readAttestations(client, CONTRACT, ANCHORER, 0n);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      // three positions, not four: [signature, kind (any), by]
      expect(c.topics).toHaveLength(3);
      expect(c.topics[2]).toBe(pad(ANCHORER));
    }
  });

  it('decodes a three-topic log into kind, root and by', async () => {
    const root = `0x${'ab'.repeat(32)}`;
    const client = {
      getLogs: async () => [log('sweep.v1', root, 42n, `0x${'11'.repeat(32)}`)],
      getBlockNumber: async () => 42n,
    };
    const out = await readAttestations(client, CONTRACT, ANCHORER, 0n);
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe('sweep.v1');
    expect(out[0]!.root).toBe(root);
    expect(out[0]!.by.toLowerCase()).toBe(ANCHORER.toLowerCase());
    expect(out[0]!.blockNumber).toBe('42');
  });

  it('paginates, so a public RPC range cap cannot read as "no attestations"', async () => {
    const ranges: { fromBlock: bigint; toBlock: bigint }[] = [];
    const client = {
      getLogs: async (args: unknown) => {
        const a = args as { fromBlock: bigint; toBlock: bigint };
        // a node that refuses a wide range would throw here
        if (a.toBlock - a.fromBlock > 9_000n) throw new Error('query returned more than 10000 results');
        ranges.push(a);
        return [];
      },
      getBlockNumber: async () => 50_000n,
    };
    await readAttestations(client, CONTRACT, ANCHORER, 0n);
    expect(ranges.length).toBeGreaterThan(1);
    expect(ranges[0]!.fromBlock).toBe(0n);
    expect(ranges[ranges.length - 1]!.toBlock).toBe(50_000n);
    // contiguous, no gaps
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i]!.fromBlock).toBe(ranges[i - 1]!.toBlock + 1n);
    }
  });

  it('keeps only the kinds it knows, sorted oldest first', async () => {
    const root = `0x${'cd'.repeat(32)}`;
    const unknownKind = { ...log('gates.v1', root, 7n, `0x${'22'.repeat(32)}`), topics: [TOPIC0, keccak256(toBytes('nope.v9')), pad(ANCHORER)] };
    const client = {
      getLogs: async () => [
        log('gates.v1', root, 9n, `0x${'33'.repeat(32)}`),
        unknownKind,
        log('drift.v1', root, 3n, `0x${'44'.repeat(32)}`),
      ],
      getBlockNumber: async () => 9n,
    };
    const out = await readAttestations(client, CONTRACT, ANCHORER, 0n);
    expect(out.map((a) => a.kind)).toEqual(['drift.v1', 'gates.v1']);
  });
});
