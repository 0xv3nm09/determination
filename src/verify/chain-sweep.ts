/**
 * GATE — chain sweep. The on-chain leg of the three-way sweep, proven on
 * mainnet with someone else's circuit.
 *
 * `evalVectorsOnChain` is what gives the sweep and policy drift their third
 * leg: every vector evaluated by eval() at ONE pinned block hash. Until the
 * BISP circuit is taped out that leg has no rule of ours to run against — but
 * the mechanism itself can be proven now, on a circuit that already exists.
 *
 * This takes the OrderGuard circuit with the most inputs that can still be
 * enumerated exhaustively (≤ 8 inputs, so ≤ 256 vectors), evaluates every one
 * of its input vectors on chain at a single block, and requires each answer
 * to equal the local engine's. It proves the sweep machinery on the real RPC
 * — including that a public node keeps answering at a block hash for as long
 * as a sweep takes. It says nothing about any rule in this registry.
 */
import { ORDERGUARD, client } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import { evalVectorsOnChain } from '../chain/onchainEval.js';
import { decodeNetlist, encodeNetlist, evalBytes } from '../engine/netlist.js';
import { recordGate } from './gates-artifact.js';

const MAX_INPUTS = 8;
const MIN_INPUTS = 4;

function fail(detail: string, counts: Record<string, number | string> = {}, block?: string): never {
  recordGate({ gate: 'chain-sweep', status: 'FAIL', detail, counts, ...(block ? { block } : {}) });
  console.error(`CHAIN SWEEP GATE FAILED — ${detail}`);
  process.exit(1);
}

const head = await client.getBlock({ blockTag: 'latest' });
const nextId = Number(await client.readContract({ address: ORDERGUARD, abi: processorAbi, functionName: 'nextId' }));

// the widest combinational circuit that can be enumerated exhaustively
let best: { id: number; nIn: number; nOut: number; netlist: `0x${string}` } | null = null;
// nextId is the LAST ASSIGNED id, so the enumeration is inclusive
for (let id = 1; id <= nextId; id++) {
  try {
    const info = (await client.readContract({ address: ORDERGUARD, abi: processorAbi, functionName: 'circuitInfo', args: [BigInt(id)] })) as [bigint, bigint, bigint];
    const [nIn, nOut, nState] = [Number(info[0]), Number(info[1]), Number(info[2])];
    const eligible = nState === 0 && nIn >= MIN_INPUTS && nIn <= MAX_INPUTS && nOut >= 1;
    if (eligible && (!best || nIn > best.nIn)) {
      best = { id, nIn, nOut, netlist: (await client.readContract({ address: ORDERGUARD, abi: processorAbi, functionName: 'netlist', args: [BigInt(id)] })) as `0x${string}` };
    }
  } catch {
    /* an unreadable id is simply not a candidate */
  }
}
if (!best) fail(`no combinational circuit with ${MIN_INPUTS}–${MAX_INPUTS} inputs on OrderGuard (nextId ${nextId})`, { nextId });

const records = decodeNetlist(best.netlist);
if (encodeNetlist(records) !== best.netlist.toLowerCase()) fail(`circuit #${best.id} does not round-trip`, { circuitId: best.id });

const vectors = Array.from({ length: 2 ** best.nIn }, (_, v) => `0x${v.toString(16).padStart(2, '0')}` as `0x${string}`);
console.log(`circuit #${best.id} on OrderGuard: ${best.nIn} in → ${best.nOut} out, ${records.length} records — all ${vectors.length} input vectors at one pinned block`);
const t0 = Date.now();
const sweep = await evalVectorsOnChain({ client, processor: ORDERGUARD, circuitId: best.id, vectors, blockHash: head.hash });
const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));

let agree = 0;
const mismatches: string[] = [];
vectors.forEach((hex, i) => {
  const onChain = sweep.outputs[i];
  if (onChain == null) return;
  const local = evalBytes(records, best.nIn, best.nOut, hex).toLowerCase();
  if (onChain.toLowerCase() === local) agree++;
  else mismatches.push(`${hex}: chain ${onChain}, local ${local}`);
});
console.log(`pinned at block ${head.number} (${head.hash})`);
console.log(`answered ${sweep.ok}/${vectors.length} in ${sweep.attempts} attempts over ${seconds}s · agree with the local engine: ${agree}`);

const counts = { circuitId: best.id, nIn: best.nIn, vectors: vectors.length, answered: sweep.ok, attempts: sweep.attempts, seconds };
if (sweep.failed > 0) fail(`${sweep.failed} of ${vectors.length} pinned reads went unanswered on mainnet`, counts, head.hash);
if (mismatches.length > 0) {
  console.error(mismatches.slice(0, 5).join('\n'));
  fail(`${mismatches.length} vectors where on-chain eval() differs from the local engine`, { ...counts, mismatches: mismatches.length }, head.hash);
}

recordGate({
  gate: 'chain-sweep',
  status: 'PASS',
  detail: `on-chain sweep machinery on mainnet: all ${vectors.length} input vectors of OrderGuard #${best.id} (${best.nIn}-in) evaluated by eval() at one pinned block, every answer equal to the local engine`,
  block: head.hash,
  counts,
});
console.log('CHAIN SWEEP GATE PASSED — a whole exhaustive sweep, pinned to one block, on X Layer mainnet');
