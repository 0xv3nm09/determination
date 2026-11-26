import {
  type Abi,
  type ContractFunctionName,
  type PublicClient,
  decodeFunctionResult,
  encodeFunctionData,
} from 'viem';
import { client } from './client.js';

/**
 * A read pinned to a specific block hash (EIP-1898, requireCanonical).
 *
 * A receipt that says "at block hash 0xabc…, circuit 7 returned 0x00 for
 * these inputs" is reproducible by anyone, forever — that is the product.
 * Same block, same state, same bytes, always.
 *
 * Implementation notes:
 * - viem's `call` action accepts `blockHash` + `requireCanonical` directly
 *   (EIP-1898), but some nodes reject the object form. On rejection we fall
 *   back to a block-number call and re-check the block hash still resolves to
 *   the same hash — a reorg between the two calls throws instead of lying.
 * - `requireCanonical` makes the node refuse rather than silently answer from
 *   a non-canonical side chain.
 *
 * Args are kept as `readonly unknown[]` (not viem's narrowed generics) because
 * the same helper is used against several ABIs whose exact tuples differ; the
 * ABI drives encoding and decoding, so a mistyped arg still fails loudly at
 * encode time.
 *
 * `client` is injectable so a local fork (rehearsal) and the mainnet share
 * exactly this code path.
 */
export async function pinnedRead<TAbi extends Abi, FName extends ContractFunctionName<TAbi>>(opts: {
  address: `0x${string}`;
  abi: TAbi;
  functionName: FName;
  args?: readonly unknown[] | undefined;
  blockHash: `0x${string}`;
  client?: PublicClient;
}): Promise<unknown> {
  const client_ = opts.client ?? client;
  // Widen to `Abi` for the encode/decode helpers: callers pass narrow
  // `as const` ABIs, which viem's generics can't reconcile in a generic
  // context. A wrong name or args still fails loudly at encode time.
  const abi = opts.abi as Abi;
  const data = encodeFunctionData({
    abi,
    functionName: opts.functionName as string,
    args: (opts.args ?? []) as never,
  } as never);

  const callObject = { to: opts.address, data } as const;

  let result: `0x${string}`;
  try {
    const res = await client_.call({
      ...callObject,
      blockHash: opts.blockHash,
      requireCanonical: true,
    });
    result = res.data ?? '0x';
  } catch {
    // Fallback: resolve the hash to a number, call by number, re-check hash.
    const block = await client_.getBlock({ blockHash: opts.blockHash });
    const res = await client_.call({ ...callObject, blockNumber: block.number });
    result = res.data ?? '0x';
    const recheck = await client_.getBlock({ blockNumber: block.number });
    if (recheck.hash !== opts.blockHash) {
      throw new Error('reorg: block hash changed under a numbered read');
    }
  }

  return decodeFunctionResult({
    abi,
    functionName: opts.functionName as string,
    data: result,
  } as never);
}
