/**
 * Evaluate a set of input vectors against one circuit on one node, with the
 * whole batch pinned to a single block hash (EIP-1898, requireCanonical).
 *
 * This is the on-chain leg of the three-way sweep and of policy drift. One
 * block hash for the whole batch makes the sweep a single reproducible
 * artifact: anyone can replay every call at that hash and get these bytes.
 *
 * The client is injected, so the same code runs against X Layer mainnet and
 * against a local fork during rehearsal.
 */
import type { PublicClient } from 'viem';
import { processorAbi } from './abi.js';
import { pinnedRead } from './pinnedCall.js';

export interface OnChainSweep {
  blockHash: `0x${string}`;
  blockNumber: string;
  /** On-chain eval() output per vector; null where the call failed */
  outputs: (`0x${string}` | null)[];
  ok: number;
  failed: number;
  attempts: number;
}

export async function evalVectorsOnChain(opts: {
  client: PublicClient;
  processor: `0x${string}`;
  circuitId: number;
  vectors: readonly `0x${string}`[];
  /** Pin to this hash instead of the node's current head */
  blockHash?: `0x${string}`;
  concurrency?: number;
}): Promise<OnChainSweep> {
  const vectors = opts.vectors;
  const head = opts.blockHash
    ? await opts.client.getBlock({ blockHash: opts.blockHash })
    : await opts.client.getBlock({ blockTag: 'latest' });
  const blockHash = head.hash;
  const outputs = new Array<`0x${string}` | null>(vectors.length).fill(null);
  let attempts = 0;

  const runBatch = async (indexes: number[], concurrency: number) => {
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(concurrency, indexes.length) }, async () => {
        while (cursor < indexes.length) {
          const i = indexes[cursor++]!;
          attempts++;
          try {
            outputs[i] = (await pinnedRead({
              client: opts.client,
              address: opts.processor,
              abi: processorAbi,
              functionName: 'eval',
              args: [BigInt(opts.circuitId), vectors[i]!],
              blockHash,
            })) as `0x${string}`;
          } catch {
            outputs[i] = null;
          }
        }
      }),
    );
  };

  // First pass at full concurrency; one gentler retry for whatever failed
  // (public RPCs throttle in bursts — that is weather, not a counterexample).
  const all = vectors.map((_, i) => i);
  await runBatch(all, opts.concurrency ?? 16);
  const missing = all.filter((i) => outputs[i] === null);
  if (missing.length > 0) await runBatch(missing, 4);

  const ok = outputs.filter((o) => o !== null).length;
  return { blockHash, blockNumber: head.number.toString(), outputs, ok, failed: vectors.length - ok, attempts };
}
