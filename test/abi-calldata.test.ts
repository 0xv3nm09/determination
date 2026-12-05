/**
 * The receipt's "Reproduce this yourself" card hands a judge an eth_call they
 * are invited to paste into a terminal. Its calldata is encoded by hand in
 * web/src/lib/abi.ts so the browser bundle carries no ABI coder — which means
 * nothing but a test stands between a one-character slip and a confidently
 * wrong replay command. viem is the oracle.
 *
 * This exists because the hand-rolled encoder shipped with `padStart` where
 * ABI `bytes` require `padEnd`: every byte was shifted, the command returned
 * the wrong answer, and nothing failed.
 */
import { describe, expect, it } from 'vitest';
import { encodeFunctionData, toFunctionSelector } from 'viem';
import { encodeEvalCalldata, replayCommands } from '../web/src/lib/abi.js';

const evalAbi = [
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

const viemCalldata = (circuitId: number, packed: `0x${string}`) =>
  encodeFunctionData({ abi: evalAbi, functionName: 'eval', args: [BigInt(circuitId), packed] });

describe('eval() calldata, encoded by hand', () => {
  it('uses the real selector', () => {
    expect(encodeEvalCalldata(1, '0x00').slice(0, 10)).toBe(toFunctionSelector('eval(uint256,bytes)'));
  });

  // The BISP vector is 2 bytes, which is the case that caught the bug: a
  // left-padded 2-byte argument looks plausible and decodes to the wrong value.
  it.each([
    ['0x00' as const, 1],
    ['0x1800' as const, 7],
    ['0x2504' as const, 42],
    ['0xff07' as const, 36],
    ['0x0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20' as const, 3], // exactly one word
    ['0x0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f2021' as const, 4], // one word + 1
  ])('matches viem for %s on circuit %i', (packed, circuitId) => {
    expect(encodeEvalCalldata(circuitId, packed)).toBe(viemCalldata(circuitId, packed));
  });

  it('right-pads the dynamic argument — the bytes lead, the zeros follow', () => {
    const data = encodeEvalCalldata(7, '0x1800');
    // selector(4) + circuitId(32) + offset(32) + length(32) = 100 bytes, then the data word
    const word = data.slice(2 + 200, 2 + 200 + 64);
    expect(word.startsWith('1800')).toBe(true);
    expect(word).toBe('1800'.padEnd(64, '0'));
  });

  it('refuses input that is not whole hex bytes', () => {
    expect(() => encodeEvalCalldata(1, '0xabc')).toThrow(/whole hex bytes/);
    expect(() => encodeEvalCalldata(1, '0xzz')).toThrow(/whole hex bytes/);
  });

  it('builds a pinned replay command carrying that calldata', () => {
    const r = replayCommands({
      processor: '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355',
      circuitId: 7,
      packed: '0x1800',
      blockHash: `0x${'ab'.repeat(32)}`,
    });
    expect(r.calldata).toBe(viemCalldata(7, '0x1800'));
    expect(r.curl).toContain('"requireCanonical":true');
    expect(r.curl).toContain(r.calldata);
    expect(r.cast).toContain('--block 0xabab');
  });
});
