/**
 * DAY 1 GATE — nothing else gets built until this passes.
 *
 * Proves: chain id, RPC connectivity, factory ABI hypothesis, OrderGuard
 * registration. Read-only; costs nothing.
 */
import { client, FACTORY, ORDERGUARD } from '../chain/client.js';
import { factoryAbi } from '../chain/abi.js';
import { recordGate } from './gates-artifact.js';

const chainId = await client.getChainId();
const head = await client.getBlock({ blockTag: 'latest' });

const cpuCount = await client.readContract({
  address: FACTORY,
  abi: factoryAbi,
  functionName: 'cpuCount',
});
const isCpu = await client.readContract({
  address: FACTORY,
  abi: factoryAbi,
  functionName: 'isCPU',
  args: [ORDERGUARD],
});
const sealed = await client.readContract({
  address: FACTORY,
  abi: factoryAbi,
  functionName: 'isSealed',
});

// A random address must NOT be a processor — negative control for the ABI.
const isRandomCpu = await client.readContract({
  address: FACTORY,
  abi: factoryAbi,
  functionName: 'isCPU',
  args: ['0x000000000000000000000000000000000000dEaD' as const],
});

console.table({
  chainId,
  block: head.number.toString(),
  blockHash: head.hash,
  cpuCount: cpuCount.toString(),
  isCpu,
  sealed,
  randomAddressIsCpu: isRandomCpu,
});

if (chainId !== 196) throw new Error('wrong chain');
if (!isCpu) throw new Error('factory ABI wrong, or OrderGuard not registered');
if (isRandomCpu) throw new Error('negative control failed — isCPU returns true for anything');

recordGate({
  gate: 'day1',
  status: 'PASS',
  detail: 'chain 196 · factory ABI · OrderGuard registered · negative control false',
  block: head.hash,
  counts: { cpuCount: cpuCount.toString(), chainId },
});
console.log('DAY 1 GATE PASSED');
