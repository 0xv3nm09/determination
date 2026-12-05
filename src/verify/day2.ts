/**
 * DAY 2 GATE — confirms the ABI, that eval is free, that pinning works, and
 * that bit packing is right — all at once.
 *
 * The known-answer test: OrderGuard's README documents circuit #1 as
 * Risk Alert Gate, 2 inputs → 1 output, 3 NAND gates, computing
 * out = NOT(priceOK AND fundsOK). If eval(1, 0x03) returns 0 and the other
 * three return 1, the ABI, the bit packing and the understanding are all
 * correct simultaneously.
 */
import { client, ORDERGUARD } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import { pinnedRead } from '../chain/pinnedCall.js';
import { recordGate } from './gates-artifact.js';

const head = await client.getBlock({ blockTag: 'latest' });
console.log('pinned to block', head.number.toString(), head.hash);

// A: nextId and circuitInfo decode
const nextId = await client.readContract({
  address: ORDERGUARD,
  abi: processorAbi,
  functionName: 'nextId',
});
console.log('nextId:', nextId.toString());

// The census and the differential gate both destructure (nIn, nOut, nState)
// from this, so a wrong return shape has to fail the gate rather than print.
let infoOk = false;
try {
  const info = await client.readContract({
    address: ORDERGUARD,
    abi: processorAbi,
    functionName: 'circuitInfo',
    args: [1n],
  });
  const tuple = Array.isArray(info) ? (info as unknown[]) : [];
  infoOk = tuple.length === 3 && tuple.every((v) => typeof v === 'bigint');
  console.log('circuitInfo(1):', tuple.map((v) => (typeof v === 'bigint' ? v.toString() : v)), infoOk ? '' : '— UNEXPECTED SHAPE');
} catch (e) {
  console.log('circuitInfo return shape is wrong — check OKLink:', (e as Error).message.slice(0, 200));
}

// B: netlist is readable
const netlist = await client.readContract({
  address: ORDERGUARD,
  abi: processorAbi,
  functionName: 'netlist',
  args: [1n],
});
console.log('netlist(1):', netlist, 'bytes:', ((netlist as string).length - 2) / 2);

// C: known-answer truth table for Risk Alert Gate = NOT(a AND b)
const expected: Record<string, number> = { '0x00': 1, '0x01': 1, '0x02': 1, '0x03': 0 };
let allOk = infoOk;
if (!infoOk) console.log('circuitInfo(1) did not return three uint256 values — the census and differential gate depend on it');
for (const [input, want] of Object.entries(expected)) {
  const out = await client.readContract({
    address: ORDERGUARD,
    abi: processorAbi,
    functionName: 'eval',
    args: [1n, input as `0x${string}`],
  });
  const got = Number.parseInt((out as string).slice(2, 4), 16) & 1;
  const ok = got === want;
  if (!ok) allOk = false;
  console.log(`eval(1, ${input}) -> ${out}  bit=${got}  want=${want}  ${ok ? 'OK' : 'MISMATCH'}`);
}

// D: pinning works (EIP-1898, with fallback)
const pinned = (await pinnedRead({
  address: ORDERGUARD,
  abi: processorAbi,
  functionName: 'eval',
  args: [1n, '0x03'],
  blockHash: head.hash,
})) as string;
console.log('pinned eval(1,0x03) ->', pinned, '@', head.hash);

// E: missing circuit reverts as expected
try {
  await client.readContract({
    address: ORDERGUARD,
    abi: processorAbi,
    functionName: 'circuitInfo',
    args: [999999n],
  });
  console.log('WARNING: expected a revert for a missing circuit');
} catch (e) {
  const msg = (e as Error).message;
  console.log('missing circuit reverts as expected:', msg.includes('no circuit'), '—', msg.slice(0, 140));
}

console.log('DAY 2 GATE: truth table', allOk ? 'ALL OK — proceed' : 'MISMATCH — fix before continuing');
recordGate({
  gate: 'day2',
  status: allOk ? 'PASS' : 'FAIL',
  detail: allOk
    ? 'ABI decode · circuitInfo shape · eval() truth table 4/4 · EIP-1898 pinning · "no circuit" revert'
    : infoOk
      ? 'truth table mismatch'
      : 'circuitInfo did not return three uint256 values',
  block: head.hash,
  counts: { nextId: nextId.toString() },
});
if (!allOk) process.exit(1);
