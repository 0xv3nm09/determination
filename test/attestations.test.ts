/**
 * Reading attestations back off the chain.
 *
 * Two mainnet facts shaped this, both paid for in real transactions on
 * 2026-12-07: X Layer's public RPC returns EMPTY results for eth_getLogs
 * when a topics filter is attached — even for logs an unfiltered call
 * returns — and it refuses any range wider than ~100 blocks. anvil honours
 * topics and wide ranges, so the fork rehearsal passed while `attestNow`
 * threw "attestation NOT confirmed" on mainnet AFTER three transactions
 * were mined and paid for. The chain held all three events; only the
 * read-back was blind. Hence: scan unfiltered per 90-block window, filter
 * by signature and sender here, client-side.
 */
import { describe, expect, it } from 'vitest';
import { keccak256, toBytes } from 'viem';
import { attestKind, readAttestations } from '../src/server/attest-roots.js';

const CONTRACT = '0x8204da836ed8db0b4dd5c86ba04222124b37de2a' as const;
const ANCHORER = '0x6cf5DB1168691974A8569E86CC1Fe7E5E3F02f6f' as const;
const OTHER = '0x1111111111111111111111111111111111111111' as const;
const pad = (a: string) => `0x000000000000000000000000${a.slice(2).toLowerCase()}`;
const TOPIC0 = keccak256(toBytes('Attested(bytes32,bytes32,address,uint256)'));

/** A log in exactly the shape the contract emits: three topics, two data words. */
const log = (kind: Parameters<typeof attestKind>[0], root: string, block: bigint, tx: string, by: string = ANCHORER) => ({
  blockNumber: block,
  transactionHash: tx,
  topics: [TOPIC0, attestKind(kind), pad(by)],
  data: `0x${root.slice(2)}${(1700000000n).toString(16).padStart(64, '0')}`,
});

describe('readAttestations', () => {
  it('never sends a topics filter — this RPC returns empty for filtered getLogs', async () => {
    const calls: { topics?: unknown[] }[] = [];
    const client = {
      getLogs: async (args: unknown) => {
        calls.push(args as { topics?: unknown[] });
        return [];
      },
      getBlockNumber: async () => 100n,
    };
    await readAttestations(client, CONTRACT, ANCHORER, 0n);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect('topics' in c).toBe(false); // a topics param reads as "no attestations" on mainnet
      expect('address' in c).toBe(true);
    }
  });

  it('filters by sender client-side: keeps this anchorer, drops everyone else', async () => {
    const root = `0x${'ab'.repeat(32)}`;
    const client = {
      getLogs: async () => [
        log('sweep.v1', root, 42n, `0x${'11'.repeat(32)}`, OTHER), // someone else's attestation
        log('drift.v1', root, 43n, `0x${'12'.repeat(32)}`), // ours
      ],
      getBlockNumber: async () => 43n,
    };
    const out = await readAttestations(client, CONTRACT, ANCHORER, 0n);
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe('drift.v1');
    expect(out[0]!.by.toLowerCase()).toBe(ANCHORER.toLowerCase());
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

  it('paginates in 90-block windows, so the range cap cannot read as "no attestations"', async () => {
    const ranges: { fromBlock: bigint; toBlock: bigint }[] = [];
    const client = {
      getLogs: async (args: unknown) => {
        const a = args as { fromBlock: bigint; toBlock: bigint };
        // X Layer's public RPC refuses a range wider than ~100 blocks
        if (a.toBlock - a.fromBlock > 99n) throw new Error('block range greater than 100 max');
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
