/**
 * Encode the one call a receipt needs to be reproducible: eval(uint256,bytes).
 *
 * selector = keccak("eval(uint256,bytes)")[0..4] = 0x934d06ea (verified on
 * chain: OrderGuard answers it). Arguments are ABI-encoded by hand — two
 * words for the circuit id and the offset of the dynamic bytes, then the
 * length and the right-padded data.
 */
const EVAL_SELECTOR = '0x934d06ea';

const word = (n: bigint | number) => BigInt(n).toString(16).padStart(64, '0');

export function encodeEvalCalldata(circuitId: number, packedHex: string): string {
  const data = packedHex.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]*$/.test(data) || data.length % 2 !== 0) throw new Error('packed input must be whole hex bytes');
  // ABI-encoded `bytes` are RIGHT-padded to a 32-byte boundary, so this is
  // padEnd and never padStart: left-padding shifts every byte and yields
  // calldata that returns a confidently wrong answer. Pinned by a
  // viem-equivalence test in test/abi-calldata.test.ts.
  const padded = data.padEnd(Math.ceil(data.length / 64) * 64, '0');
  return (
    EVAL_SELECTOR +
    word(circuitId) +
    word(0x40) + // the bytes start after the two head words
    word(data.length / 2) +
    padded
  );
}

export interface Replay {
  calldata: string;
  /** a JSON-RPC request anyone can POST to any X Layer node */
  curl: string;
  /** the same call with cast */
  cast: string;
}

/** Exact commands that reproduce a pinned eval() read. */
export function replayCommands(opts: { processor: string; circuitId: number; packed: string; blockHash: string; rpc?: string }): Replay {
  const rpc = opts.rpc ?? 'https://rpc.xlayer.tech';
  const calldata = encodeEvalCalldata(opts.circuitId, opts.packed);
  const request = {
    jsonrpc: '2.0',
    id: 1,
    method: 'eth_call',
    params: [{ to: opts.processor, data: calldata }, { blockHash: opts.blockHash, requireCanonical: true }],
  };
  return {
    calldata,
    curl: `curl -s ${rpc} -H 'content-type: application/json' -d '${JSON.stringify(request)}'`,
    cast: `cast call ${opts.processor} "eval(uint256,bytes)" ${opts.circuitId} ${opts.packed} --rpc-url ${rpc} --block ${opts.blockHash}`,
  };
}
