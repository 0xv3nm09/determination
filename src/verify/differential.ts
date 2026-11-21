/**
 * DIFFERENTIAL TEST — proves the decoder + local evaluator against the chain.
 *
 * For every circuit on OrderGuard:
 *   1. read netlist(id) + circuitInfo(id)
 *   2. decode → re-encode → require BYTE EQUALITY (round-trip)
 *   3. sweep inputs: local evalCombinational vs live eval() — must agree on
 *      every input vector (capped at 256 vectors per circuit for RPC budget)
 *
 * Calls are batched concurrently (chunks of 8) — the public RPC allows
 * 100 req/s per IP, so politeness comes from batching, not serial sleeps.
 *
 * Circuits with latches (nState > 0) are decode/round-trip only — their
 * semantics are step(), out of scope for the pure-Boolean BISP rule.
 */
import { client, ORDERGUARD } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import {
  decodeNetlist,
  encodeNetlist,
  evalBytes,
  type NetlistRecord,
} from '../engine/netlist.js';
import { recordGate } from './gates-artifact.js';

const MAX_VECTORS = 256;
const CHUNK = 8;

const head = await client.getBlock({ blockTag: 'latest' });
const nextId = await client.readContract({
  address: ORDERGUARD,
  abi: processorAbi,
  functionName: 'nextId',
});
const total = Number(nextId - 1n);
console.log(`census: ${total} circuits on OrderGuard @ block ${head.number} (${head.hash})`);

let pass = 0;
let roundtripOnly = 0;
let fail = 0;

for (let id = 1n; id <= nextId - 1n; id++) {
  try {
    const [info, netlistHex] = await Promise.all([
      client.readContract({
        address: ORDERGUARD,
        abi: processorAbi,
        functionName: 'circuitInfo',
        args: [id],
      }) as Promise<[bigint, bigint, bigint]>,
      client.readContract({
        address: ORDERGUARD,
        abi: processorAbi,
        functionName: 'netlist',
        args: [id],
      }) as Promise<`0x${string}`>,
    ]);
    const [nIn, nOut, nState] = [Number(info[0]), Number(info[1]), Number(info[2])];

    // 1. round-trip: decode → re-encode → byte equality
    const records: NetlistRecord[] = decodeNetlist(netlistHex);
    const re = encodeNetlist(records);
    const rtOk = re === netlistHex.toLowerCase();

    // 2. differential sweep (combinational only), batched
    let evalOk: boolean | null = null;
    let vectors = 0;
    if (nState === 0 && rtOk) {
      evalOk = true;
      vectors = Math.min(2 ** nIn, MAX_VECTORS);
      for (let start = 0; start < vectors && evalOk; start += CHUNK) {
        const batch = Array.from({ length: Math.min(CHUNK, vectors - start) }, (_, k) => {
          const v = start + k;
          const hex = `0x${Buffer.from(
            Uint8Array.from({ length: Math.ceil(nIn / 8) }, (_, by) => (v >> (8 * by)) & 0xff),
          ).toString('hex')}` as `0x${string}`;
          return client.readContract({
            address: ORDERGUARD,
            abi: processorAbi,
            functionName: 'eval',
            args: [id, hex],
          })
            .then((onChain) => {
              const local = evalBytes(records, nIn, nOut, hex).toLowerCase();
              return (onChain as string).toLowerCase() === local;
            })
            .catch(() => false);
        });
        const results = await Promise.all(batch);
        if (results.some((ok) => !ok)) {
          evalOk = false;
          console.log(`  MISMATCH on circuit ${id} (batch at vector ${start})`);
        }
      }
    }

    const label = `c${id} ${nIn}->${nOut} state=${nState} gates=${records.length}`;
    if (rtOk && evalOk === true) {
      pass++;
      console.log(`PASS      ${label}  (${vectors} vectors)`);
    } else if (rtOk && evalOk === null) {
      roundtripOnly++;
      console.log(`RT-ONLY   ${label}`);
    } else {
      fail++;
      console.log(`FAIL      ${label}  roundtrip=${rtOk} evalMatch=${evalOk}`);
    }
  } catch (e) {
    fail++;
    console.log(`ERROR     c${id}: ${(e as Error).message.slice(0, 120)}`);
  }
}

console.log(`\nDIFFERENTIAL RESULT: pass=${pass} rtOnly=${roundtripOnly} fail=${fail}`);
recordGate({
  gate: 'differential',
  status: fail > 0 ? 'FAIL' : 'PASS',
  detail:
    fail > 0
      ? `${fail} circuit(s) disagree with on-chain eval()`
      : `decoder + evaluator + encoder: ${pass} combinational circuits match eval() on every swept vector; round-trips byte-exact`,
  block: head.hash,
  counts: { circuitsPass: pass, circuitsRtOnly: roundtripOnly, circuitsFail: fail },
});
if (fail > 0) process.exit(1);
console.log('DECODER, EVALUATOR AND ENCODER VERIFIED AGAINST THE CHAIN');
