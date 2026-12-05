/**
 * Candidate ABIs for the TapeOut protocol on X Layer.
 *
 * TAP-02 (netlist encoding + processor interface) is referenced by several
 * projects but is not merged in the official TAPs repository. Treat every
 * line as a hypothesis until the Day 2 gate confirms it against a live
 * processor (OrderGuard) and, where possible, OKLink's verified source.
 */

export const factoryAbi = [
  {
    type: 'function',
    name: 'isCPU',
    stateMutability: 'view',
    inputs: [{ name: 'addr', type: 'address' }],
    outputs: [{ type: 'bool' }],
  },
  {
    type: 'function',
    name: 'cpuCount',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'cpuAt',
    stateMutability: 'view',
    inputs: [{ name: 'index', type: 'uint256' }],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'isSealed',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bool' }],
  },
] as const;

export const processorAbi = [
  {
    type: 'function',
    name: 'nextId',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'netlist',
    stateMutability: 'view',
    inputs: [{ name: 'circuitId', type: 'uint256' }],
    outputs: [{ type: 'bytes' }],
  },
  {
    // (nIn, nOut, nState) — confirmed against OrderGuard by the Day 2 gate,
    // which now fails if this is not three uint256 values, and relied on by
    // the census and the differential gate.
    type: 'function',
    name: 'circuitInfo',
    stateMutability: 'view',
    inputs: [{ name: 'circuitId', type: 'uint256' }],
    outputs: [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'eval',
    stateMutability: 'view',
    inputs: [
      { name: 'circuitId', type: 'uint256' },
      { name: 'inputs', type: 'bytes' },
    ],
    outputs: [{ type: 'bytes' }],
  },
] as const;

export const beaconAbi = [
  {
    type: 'function',
    name: 'implementation',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const;
