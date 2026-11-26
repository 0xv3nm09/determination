/**
 * The unsigned tape-out plan: real fees in, exact calldata out. The chain is a
 * stub; the values are the ones X Layer returned when this was written.
 */
import { decodeFunctionData, type PublicClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { buildTapeoutPlan, planToJSON } from '../src/tapeout/plan.js';
import { NAND_TOKEN_ID, tapeoutProcessorAbi, transistorAbi } from '../src/chain/tapeoutAbi.js';
import { publishedRule } from '../src/registry/rules.js';

const PROCESSOR = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355' as const;
const TRANSISTORS = '0x8e71FC45ff47E5a7bA1ad2960793ebAdD2739D9e' as const;

/** what the contracts returned on mainnet, 2026-11-26 */
function chain(over: Record<string, bigint | string> = {}) {
  const answers: Record<string, bigint | string> = {
    TAPEOUT_FEE: 1_300_000_000_000_000n,
    transistors: TRANSISTORS,
    nextId: 25n,
    name: 'OrderGuard',
    mintPrice: 100_000_000_000_000n,
    protocolFee: 660_000_000_000_000n,
    supplyCap: 10_000n,
    minted: 1_806n,
    ...over,
  };
  const readContract = vi.fn(async (args: { functionName: string }) => answers[args.functionName]);
  const publicClient = {
    getChainId: async () => 196,
    getBlock: async () => ({ number: 76_919_327n, hash: '0x' + '12'.repeat(32) }),
    readContract,
  } as unknown as PublicClient;
  return { publicClient, readContract };
}

describe('the unsigned tape-out plan', () => {
  it('reads the real fees and quotes the rule', async () => {
    const p = await buildTapeoutPlan(publishedRule(), chain().publicClient, PROCESSOR);
    expect(p.tapeoutFee).toBe(1_300_000_000_000_000n);
    expect(p.mintValue).toBe(46n * 10n ** 14n + 66n * 10n ** 13n);
    expect(p.totalValue).toBe(6_560_000_000_000_000n); // 0.00656 OKB
    expect(p.remaining).toBe(8194n);
    expect(p.sufficientSupply).toBe(true);
    expect(p.nextId).toBe(25n);
  });

  it('encodes exactly the two transactions, with the selectors seen on chain', async () => {
    const p = await buildTapeoutPlan(publishedRule(), chain().publicClient, PROCESSOR);
    expect(p.steps).toHaveLength(2);

    const [mint, tapeout] = p.steps;
    expect(mint!.to).toBe(TRANSISTORS);
    expect(mint!.data.slice(0, 10)).toBe('0x1b2ef1ca'); // mint(uint256,uint256)
    expect(decodeFunctionData({ abi: transistorAbi, data: mint!.data })).toMatchObject({ args: [NAND_TOKEN_ID, 46n] });
    expect(mint!.value).toBe(5_260_000_000_000_000n);

    expect(tapeout!.to).toBe(PROCESSOR);
    expect(tapeout!.data.slice(0, 10)).toBe('0x7bd3ac1d'); // tapeout(bytes,uint32,uint32)
    expect(decodeFunctionData({ abi: tapeoutProcessorAbi, data: tapeout!.data })).toMatchObject({
      args: [publishedRule().netlist, 11, 1],
    });
    expect(tapeout!.value).toBe(1_300_000_000_000_000n);
  });

  it('is JSON-safe and spells the cost out for a human', async () => {
    const p = await buildTapeoutPlan(publishedRule(), chain().publicClient, PROCESSOR);
    const j = planToJSON(p);
    expect(JSON.parse(JSON.stringify(j))).toEqual(j);
    expect(j.fees.totalValue.okb).toBe('0.00656');
    expect(j.fees.tapeout.okb).toBe('0.0013');
    expect(j.mode).toBe('unsigned-plan');
    expect(j.circuit).toEqual({ nIn: 11, nOut: 1, gates: 46, bytes: 322, netlistSha256: publishedRule().netlistSha256 });
    expect(j.steps.map((s) => s.step)).toEqual(['mint', 'tapeout']);
  });

  it('flags a processor that cannot supply the transistors', async () => {
    const p = await buildTapeoutPlan(publishedRule(), chain({ supplyCap: 10_000n, minted: 9_990n }).publicClient, PROCESSOR);
    expect(p.remaining).toBe(10n);
    expect(p.sufficientSupply).toBe(false);
  });

  it('quotes a hypothetical version from its own netlist', async () => {
    const { getRule } = await import('../src/registry/rules.js');
    const rule = getRule('BISP-KAFAALAT-V2-NOPWD');
    const p = await buildTapeoutPlan(rule, chain().publicClient, PROCESSOR);
    expect(p.gateCount).toBe(27);
    expect(p.mintValue).toBe(27n * 10n ** 14n + 66n * 10n ** 13n);
    expect(p.totalValue).toBe(27n * 10n ** 14n + 66n * 10n ** 13n + 13n * 10n ** 14n); // NAND + protocol fee + tape-out fee
    expect(p.netlistSha256).toBe(rule.netlistSha256);
  });
});
