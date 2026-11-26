/**
 * Tape-out plan — everything a tape-out needs, built WITHOUT a key.
 *
 * Reads the real fees and supply from the chain, then encodes the two
 * unsigned transactions: mint the NAND transistors, then tape out the
 * netlist. This is the prepared-unsigned path (FR-13): the plan can be
 * inspected, quoted and reproduced by anyone before a single wei moves.
 */
import { encodeFunctionData, formatUnits, type Hex, type PublicClient } from 'viem';
import { processorAbi } from '../chain/abi.js';
import { NAND_TOKEN_ID, tapeoutProcessorAbi, transistorAbi } from '../chain/tapeoutAbi.js';
import type { CompiledRule } from '../registry/rules.js';

export interface UnsignedStep {
  step: 'mint' | 'tapeout';
  to: Hex;
  call: string;
  args: string[];
  data: Hex;
  /** OKB to send with the call (18 decimals) */
  value: bigint;
}

export interface TapeoutPlan {
  ruleId: string;
  label: string;
  nIn: number;
  nOut: number;
  gateCount: number;
  byteLength: number;
  netlistSha256: string;
  chainId: number;
  processor: Hex;
  processorName: string | null;
  transistors: Hex;
  tapeoutFee: bigint;
  mintPrice: bigint;
  protocolFee: bigint;
  supplyCap: bigint;
  minted: bigint;
  remaining: bigint;
  sufficientSupply: boolean;
  /** mint value = gateCount × mintPrice + protocolFee */
  mintValue: bigint;
  /** mint value + tape-out fee; gas excluded */
  totalValue: bigint;
  nextId: bigint;
  blockHash: Hex;
  blockNumber: string;
  steps: UnsignedStep[];
}

export async function buildTapeoutPlan(
  rule: CompiledRule,
  publicClient: PublicClient,
  processor: Hex,
): Promise<TapeoutPlan> {
  const chainId = await publicClient.getChainId();
  const head = await publicClient.getBlock({ blockTag: 'latest' });
  const [tapeoutFee, transistors, nextId, processorName] = await Promise.all([
    publicClient.readContract({ address: processor, abi: tapeoutProcessorAbi, functionName: 'TAPEOUT_FEE' }),
    publicClient.readContract({ address: processor, abi: tapeoutProcessorAbi, functionName: 'transistors' }),
    publicClient.readContract({ address: processor, abi: processorAbi, functionName: 'nextId' }),
    publicClient
      .readContract({ address: processor, abi: [{ type: 'function', name: 'name', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] }] as const, functionName: 'name' })
      .catch(() => null) as Promise<string | null>,
  ]);
  const [mintPrice, protocolFee, supplyCap, minted] = await Promise.all([
    publicClient.readContract({ address: transistors, abi: transistorAbi, functionName: 'mintPrice' }),
    publicClient.readContract({ address: transistors, abi: transistorAbi, functionName: 'protocolFee' }),
    publicClient.readContract({ address: transistors, abi: transistorAbi, functionName: 'supplyCap' }),
    publicClient.readContract({ address: transistors, abi: transistorAbi, functionName: 'minted' }),
  ]);

  const nand = BigInt(rule.gateCount);
  const mintValue = nand * mintPrice + protocolFee;
  const totalValue = mintValue + tapeoutFee;
  const remaining = supplyCap - minted;

  return {
    ruleId: rule.ruleId,
    label: rule.label,
    nIn: rule.nIn,
    nOut: rule.nOut,
    gateCount: rule.gateCount,
    byteLength: rule.byteLength,
    netlistSha256: rule.netlistSha256,
    chainId,
    processor,
    processorName,
    transistors,
    tapeoutFee,
    mintPrice,
    protocolFee,
    supplyCap,
    minted,
    remaining,
    sufficientSupply: remaining >= nand,
    mintValue,
    totalValue,
    nextId,
    blockHash: head.hash,
    blockNumber: head.number.toString(),
    steps: [
      {
        step: 'mint',
        to: transistors,
        call: 'mint(uint256,uint256)',
        args: [NAND_TOKEN_ID.toString(), nand.toString()],
        data: encodeFunctionData({
          abi: transistorAbi,
          functionName: 'mint',
          args: [NAND_TOKEN_ID, nand],
        }),
        value: mintValue,
      },
      {
        step: 'tapeout',
        to: processor,
        call: 'tapeout(bytes,uint32,uint32)',
        args: [rule.netlist, String(rule.nIn), String(rule.nOut)],
        data: encodeFunctionData({
          abi: tapeoutProcessorAbi,
          functionName: 'tapeout',
          args: [rule.netlist, rule.nIn, rule.nOut],
        }),
        value: tapeoutFee,
      },
    ],
  };
}

const okb = (v: bigint) => formatUnits(v, 18);

/** JSON-safe view of a plan, for evidence files and the UI. */
export function planToJSON(p: TapeoutPlan) {
  return {
    mode: 'unsigned-plan' as const,
    ruleId: p.ruleId,
    label: p.label,
    circuit: { nIn: p.nIn, nOut: p.nOut, gates: p.gateCount, bytes: p.byteLength, netlistSha256: p.netlistSha256 },
    chainId: p.chainId,
    processor: p.processor,
    processorName: p.processorName,
    transistors: p.transistors,
    readAt: { blockNumber: p.blockNumber, blockHash: p.blockHash },
    fees: {
      tapeout: { wei: p.tapeoutFee.toString(), okb: okb(p.tapeoutFee) },
      nandMintPrice: { wei: p.mintPrice.toString(), okb: okb(p.mintPrice) },
      protocolFee: { wei: p.protocolFee.toString(), okb: okb(p.protocolFee) },
      mintValue: { wei: p.mintValue.toString(), okb: okb(p.mintValue) },
      totalValue: { wei: p.totalValue.toString(), okb: okb(p.totalValue) },
      note: 'totalValue excludes gas',
    },
    supply: {
      cap: p.supplyCap.toString(),
      minted: p.minted.toString(),
      remaining: p.remaining.toString(),
      sufficient: p.sufficientSupply,
    },
    nextId: p.nextId.toString(),
    steps: p.steps.map((s) => ({
      step: s.step,
      to: s.to,
      call: s.call,
      args: s.args,
      data: s.data,
      value: { wei: s.value.toString(), okb: okb(s.value) },
    })),
  };
}
