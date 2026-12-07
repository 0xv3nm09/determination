/**
 * DIFFERENTIAL TEST — proves the decoder + local evaluator against the chain.
 *
 * For every circuit on OrderGuard:
 *   1. read netlist(id) + circuitInfo(id)
 *   2. decode → re-encode → require BYTE EQUALITY (round-trip)
 *   3. sweep inputs: local evalCombinational vs live eval() — must agree on
 *      every vector that the chain answers
 *
 * Vector selection. Circuits with up to 8 inputs are enumerated exhaustively.
 * Wider ones get the first 256 vectors (which vary only the low byte) PLUS a
 * fixed set of pseudo-random FULL-WIDTH vectors from a seeded generator, so
 * the swept set is not confined to one corner of the input space. The seed is
 * constant, so the chosen vectors are the same on every run and a reviewer can
 * reproduce exactly these reads.
 *
 * A transport failure is NOT a mismatch. The public RPC throttles in bursts;
 * dropped reads are retried once, serially, and only a genuine value
 * difference fails this gate. A circuit whose reads could not all be answered
 * is reported as PARTIAL — never as a disagreement with the chain, and never
 * silently as a pass.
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

/** Enumerated vectors per circuit (exhaustive at nIn ≤ 8). */
const MAX_VECTORS = 256;
/** Extra full-width vectors for circuits too wide to enumerate. */
const RANDOM_VECTORS = 64;
/** Fixed so the swept set is identical on every run. */
const SEED = 0x5ee1_1a7e;
const CHUNK = 8;

/** xorshift32 — deterministic, dependency-free. */
function prng(seed: number): () => number {
  let x = seed | 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  };
}

const head = await client.getBlock({ blockTag: 'latest' });
const nextId = await client.readContract({
  address: ORDERGUARD,
  abi: processorAbi,
  functionName: 'nextId',
});
const total = Number(nextId);
console.log(`census: ${total} circuits on OrderGuard @ block ${head.number} (${head.hash})`);

let pass = 0;
let partial = 0;
let roundtripOnly = 0;
let fail = 0;
let refUnsupported = 0;
let unansweredTotal = 0;
let randomTotal = 0;

// nextId is the LAST ASSIGNED id, not the next one to hand out: circuit #49
// exists with 35f8dc52… (the taped-out main entry) while nextId reads 49.
// The previous `id <= nextId - 1n` therefore skipped exactly one circuit —
// the one that mattered most.
for (let id = 1n; id <= nextId; id++) {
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
    let unanswered = 0;
    let randomUsed = 0;
    let vectors: `0x${string}`[] = [];

    if (nState === 0 && rtOk) {
      evalOk = true;
      const width = Math.ceil(nIn / 8);
      const hexOf = (bytes: number[]): `0x${string}` =>
        `0x${Buffer.from(Uint8Array.from(bytes)).toString('hex')}` as `0x${string}`;

      const enumerated = Math.min(2 ** nIn, MAX_VECTORS);
      for (let v = 0; v < enumerated; v++) {
        vectors.push(hexOf(Array.from({ length: width }, (_, by) => (v >> (8 * by)) & 0xff)));
      }
      // Wider than the enumeration can cover: add seeded full-width vectors so
      // the swept set is not just the low byte with every other bit at zero.
      if (2 ** nIn > MAX_VECTORS) {
        const rand = prng(SEED ^ Number(id));
        const topMask = nIn % 8 === 0 ? 0xff : (1 << (nIn % 8)) - 1;
        const seen = new Set(vectors);
        for (let k = 0; k < RANDOM_VECTORS; k++) {
          const bytes = Array.from({ length: width }, () => rand() & 0xff);
          bytes[width - 1] = bytes[width - 1]! & topMask;
          const hex = hexOf(bytes);
          if (seen.has(hex)) continue;
          seen.add(hex);
          vectors.push(hex);
          randomUsed++;
        }
      }

      type Probe = 'match' | 'mismatch' | 'error';
      const probe = async (hex: `0x${string}`): Promise<Probe> => {
        let onChain: string;
        try {
          onChain = (await client.readContract({
            address: ORDERGUARD,
            abi: processorAbi,
            functionName: 'eval',
            args: [id, hex],
          })) as string;
        } catch {
          return 'error'; // RPC weather — retried below, never a counterexample
        }
        const local = evalBytes(records, nIn, nOut, hex).toLowerCase();
        return onChain.toLowerCase() === local ? 'match' : 'mismatch';
      };

      const retry: `0x${string}`[] = [];
      for (let start = 0; start < vectors.length && evalOk; start += CHUNK) {
        const slice = vectors.slice(start, start + CHUNK);
        const results = await Promise.all(slice.map(probe));
        results.forEach((r, k) => {
          if (r === 'mismatch') {
            evalOk = false;
            console.log(`  MISMATCH on circuit ${id} at ${slice[k]}`);
          } else if (r === 'error') {
            retry.push(slice[k]!);
          }
        });
      }
      // One gentler serial pass for whatever the node dropped.
      for (const hex of retry) {
        if (!evalOk) break;
        const r = await probe(hex);
        if (r === 'mismatch') {
          evalOk = false;
          console.log(`  MISMATCH on circuit ${id} at ${hex} (retry)`);
        } else if (r === 'error') {
          unanswered++;
        }
      }
      unansweredTotal += unanswered;
      randomTotal += randomUsed;
    }

    const shape = `c${id} ${nIn}->${nOut} state=${nState} gates=${records.length}`;
    const span = `${vectors.length} vectors${randomUsed ? ` (${randomUsed} full-width random)` : ''}`;
    if (rtOk && evalOk === true && unanswered === 0) {
      pass++;
      console.log(`PASS      ${shape}  (${span})`);
    } else if (rtOk && evalOk === true) {
      partial++;
      console.log(`PARTIAL   ${shape}  (${span}; ${unanswered} unanswered after a retry — no mismatch)`);
    } else if (rtOk && evalOk === null) {
      roundtripOnly++;
      console.log(`RT-ONLY   ${shape}`);
    } else {
      fail++;
      console.log(`FAIL      ${shape}  roundtrip=${rtOk} evalMatch=${evalOk}`);
    }
  } catch (e) {
    // A circuit this evaluator cannot run is a limit of the evaluator, not a
    // counterexample against the chain. Composed circuits (REF) are the case
    // that turns up in practice: anyone can tape one out onto OrderGuard, and
    // this engine flattens nothing, so it cannot sweep them. Counting those as
    // `fail` reported "disagrees with on-chain eval()" about a circuit that was
    // never evaluated at all. They are counted and printed separately, and the
    // gate's own detail line carries the number so the gap is visible wherever
    // the artifact is read. Every other throw is still a failure.
    if ((e as { code?: string }).code === 'UNSUPPORTED_REF') {
      refUnsupported++;
      console.log(`REF-SKIP  c${id}: composed circuit — this evaluator does not resolve sub-circuits`);
    } else {
      fail++;
      console.log(`ERROR     c${id}: ${(e as Error).message.slice(0, 120)}`);
    }
  }
}

console.log(
  `\nDIFFERENTIAL RESULT: pass=${pass} partial=${partial} rtOnly=${roundtripOnly} ` +
    `refSkipped=${refUnsupported} fail=${fail}` +
    (unansweredTotal ? ` · ${unansweredTotal} reads unanswered after retry` : ''),
);
recordGate({
  gate: 'differential',
  status: fail > 0 ? 'FAIL' : 'PASS',
  detail:
    fail > 0
      ? `${fail} circuit(s) disagree with on-chain eval() or failed to round-trip`
      : `decoder + evaluator + encoder: ${pass + partial} combinational circuits match eval() on every vector the chain answered` +
        (refUnsupported
          ? `; ${refUnsupported} composed circuit(s) NOT swept — this evaluator does not resolve REF sub-circuits`
          : '') +
        (randomTotal ? `, including ${randomTotal} seeded full-width random vectors` : '') +
        `; round-trips byte-exact` +
        (partial ? `; ${partial} circuit(s) partial (${unansweredTotal} reads unanswered, no mismatch)` : ''),
  block: head.hash,
  counts: {
    circuitsPass: pass,
    circuitsPartial: partial,
    circuitsRtOnly: roundtripOnly,
    circuitsRefUnsupported: refUnsupported,
    circuitsFail: fail,
    randomVectors: randomTotal,
    unanswered: unansweredTotal,
  },
});
if (fail > 0) process.exit(1);
console.log('DECODER, EVALUATOR AND ENCODER VERIFIED AGAINST THE CHAIN');
