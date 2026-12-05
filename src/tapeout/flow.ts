/**
 * The tape-out flow: mint NAND transistors, tape out the netlist, then prove
 * the circuit on chain is the rule — read the bytes back (FR-02) and
 * evaluate every valid vector on chain against the local engine.
 *
 * The same code runs in two modes and refuses to run in any other:
 *
 *   'rehearsal-fork'  only against an anvil node on this machine. Costs
 *                     nothing, touches nothing real. Its evidence is written
 *                     as mode 'rehearsal-fork' and is never loaded as a live
 *                     circuit by the server.
 *   'mainnet'         spends OKB. Requires the environment to say so
 *                     explicitly, and refuses a local node.
 */
import { createHash } from 'node:crypto';
import { formatUnits, type Account, type Hex, type PublicClient, type Transport, type WalletClient } from 'viem';
import { xLayer } from '../chain/client.js';
import { assertSpendAllowed } from '../chain/guards.js';
import { processorAbi } from '../chain/abi.js';
import { NAND_TOKEN_ID, tapeoutProcessorAbi, transistorAbi } from '../chain/tapeoutAbi.js';
import { evalVectorsOnChain } from '../chain/onchainEval.js';
import { pinnedRead } from '../chain/pinnedCall.js';
import { evalBytes } from '../engine/netlist.js';
import { allValidVectors } from '../rule/space.js';
import type { CompiledRule } from '../registry/rules.js';
import { buildTapeoutPlan } from './plan.js';

export type TapeoutMode = 'mainnet' | 'rehearsal-fork';

export interface TapeoutContext {
  mode: TapeoutMode;
  rpcUrl: string;
  account: Hex;
  signer: WalletClient<Transport, typeof xLayer, Account>;
  publicClient: PublicClient;
  rule: CompiledRule;
  processor: Hex;
  log?: (msg: string) => void;
  /**
   * Override for the sweep's local comparison leg. Used by the composed
   * REF circuit, whose bytes cannot be evaluated locally (the engine
   * refuses REF): the comparison then runs against the FLAT rule's local
   * evaluation, which is the function the composed circuit must equal.
   */
  localEval?: (vecHex: `0x${string}`) => `0x${string}`;
}

export interface TapeoutOutcome {
  mode: TapeoutMode;
  chainId: number;
  ruleId: string;
  label: string;
  netlistSha256: string;
  account: Hex;
  processor: Hex;
  circuitId: number;
  mintTx: Hex | null;
  tapeoutTx: Hex;
  blockHash: Hex;
  blockNumber: string;
  tapedAt: number;
  /** FR-02: the bytes read back from the chain are the compiled bytes */
  readBackMatches: boolean;
  readBackSha256: string;
  /** Exhaustive on-chain evaluation, all 1,616 vectors at one pinned block */
  sweep: {
    total: number;
    chainAnswered: number;
    chainAgreesWithLocal: number;
    blockHash: Hex;
    blockNumber: string;
  };
  valueSent: { wei: bigint; okb: string };
  nandBalance: { before: bigint; after: bigint };
  /** read-back matched AND the chain agrees with the local engine on every vector */
  ok: boolean;
}

export async function executeTapeout(ctx: TapeoutContext): Promise<TapeoutOutcome> {
  const { rule, publicClient, signer, account, processor } = ctx;
  const log = ctx.log ?? (() => undefined);
  await assertSpendAllowed({ mode: ctx.mode, rpcUrl: ctx.rpcUrl, publicClient, what: 'a tape-out', confirmEnv: 'TAPEOUT_SPEND_CONFIRM' });

  const plan = await buildTapeoutPlan(rule, publicClient, processor);
  log(`rule ${plan.ruleId} (${plan.label}): ${plan.gateCount} NAND, ${plan.byteLength} bytes, sha ${plan.netlistSha256.slice(0, 12)}…`);
  log(`processor ${plan.processor}${plan.processorName ? ` "${plan.processorName}"` : ''} · transistors ${plan.transistors}`);
  log(`fees read at block ${plan.blockNumber}: tape-out ${formatUnits(plan.tapeoutFee, 18)} · ${plan.gateCount} NAND ${formatUnits(plan.mintValue, 18)} · total ${formatUnits(plan.totalValue, 18)} OKB + gas`);
  log(`supply: ${plan.remaining}/${plan.supplyCap} NAND left${plan.sufficientSupply ? '' : ' — NOT ENOUGH'}`);
  if (!plan.sufficientSupply) throw new Error(`refusing: processor has ${plan.remaining} NAND left, the rule needs ${plan.gateCount}`);

  const nandNeeded = BigInt(plan.gateCount);
  const balanceBefore = (await publicClient.readContract({
    address: plan.transistors,
    abi: transistorAbi,
    functionName: 'balanceOf',
    args: [account, NAND_TOKEN_ID],
  })) as bigint;
  const okbBalance = await publicClient.getBalance({ address: account });
  log(`account ${account} · ${formatUnits(okbBalance, 18)} OKB · holds ${balanceBefore} NAND`);

  // 1. Mint — skipped when a previous attempt already left enough transistors.
  let mintTx: Hex | null = null;
  let balanceAfterMint = balanceBefore;
  let mintValue = 0n;
  if (balanceBefore < nandNeeded) {
    const short = nandNeeded - balanceBefore;
    mintValue = short * plan.mintPrice + plan.protocolFee;
    const gasBuffer = 2_000_000_000_000_000n; // 0.002 OKB
    if (okbBalance < mintValue + plan.tapeoutFee + gasBuffer) {
      throw new Error(
        `refusing: account holds ${formatUnits(okbBalance, 18)} OKB; this tape-out needs about ${formatUnits(mintValue + plan.tapeoutFee + gasBuffer, 18)} OKB`,
      );
    }
    log(`minting ${short} NAND (${formatUnits(mintValue, 18)} OKB)…`);
    const hash = await signer.writeContract({
      chain: xLayer,
      address: plan.transistors,
      abi: transistorAbi,
      functionName: 'mint',
      args: [NAND_TOKEN_ID, short],
      value: mintValue,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1 });
    if (receipt.status !== 'success') throw new Error(`mint reverted in ${hash}`);
    mintTx = hash;
    balanceAfterMint = (await publicClient.readContract({
      address: plan.transistors,
      abi: transistorAbi,
      functionName: 'balanceOf',
      args: [account, NAND_TOKEN_ID],
    })) as bigint;
    log(`minted in ${hash} · now holds ${balanceAfterMint} NAND`);
    if (balanceAfterMint < nandNeeded) throw new Error(`mint succeeded but the account holds ${balanceAfterMint} NAND, expected ≥ ${nandNeeded}`);
  } else {
    log(`already holds ${balanceBefore} NAND — no mint needed`);
  }

  // 2. Tape out. Simulate first to learn the circuit id the contract will return.
  const predicted = (await publicClient.simulateContract({
    account,
    address: processor,
    abi: tapeoutProcessorAbi,
    functionName: 'tapeout',
    args: [rule.netlist, rule.nIn, rule.nOut],
    value: plan.tapeoutFee,
  })).result;
  log(`tape-out should mint circuit #${predicted}…`);
  const tapeoutTx = await signer.writeContract({
    chain: xLayer,
    address: processor,
    abi: tapeoutProcessorAbi,
    functionName: 'tapeout',
    args: [rule.netlist, rule.nIn, rule.nOut],
    value: plan.tapeoutFee,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: tapeoutTx, confirmations: 1 });
  if (receipt.status !== 'success') throw new Error(`tapeout reverted in ${tapeoutTx}`);
  log(`taped out in ${tapeoutTx}`);

  // 3. Locate the circuit BY ITS BYTES — the TapedOut event carries no id,
  //    and another tape-out may have landed in the same window.
  const nextIdAfter = Number(await publicClient.readContract({ address: processor, abi: processorAbi, functionName: 'nextId' }));
  // The window is widened by a margin either side: `nextId` can read stale
  // behind a load balancer, and by this point the transaction is already paid
  // for, so it is worth looking hard before reporting anything as a failure.
  const MARGIN = 8;
  const lo = Math.max(1, Number(plan.nextId) - MARGIN);
  const hi = Math.max(nextIdAfter, Number(predicted)) + MARGIN;
  const candidates = [Number(predicted), ...Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => lo + i)];
  let circuitId = -1;
  for (const id of new Set(candidates)) {
    const bytes = (await publicClient.readContract({ address: processor, abi: processorAbi, functionName: 'netlist', args: [BigInt(id)] }).catch(() => null)) as string | null;
    if (bytes && bytes.toLowerCase() === rule.netlist.toLowerCase()) {
      circuitId = id;
      break;
    }
  }
  if (circuitId < 0) {
    // The transaction succeeded; only the lookup failed. Say so, because the
    // money has already moved and the obvious reaction — run it again — would
    // pay twice.
    throw new Error(
      `the tape-out transaction SUCCEEDED (${tapeoutTx}) but no circuit in ids ${lo}..${hi} on ${processor} holds the compiled bytes. ` +
        `DO NOT re-run blindly: re-read nextId in a minute and look for netlist sha256 ${rule.netlistSha256.slice(0, 16)}… before paying again.`,
    );
  }

  // 4. FR-02 — read the bytes back, pinned, and compare.
  const head = await publicClient.getBlock({ blockTag: 'latest' });
  const readBack = (await pinnedRead({
    client: publicClient,
    address: processor,
    abi: processorAbi,
    functionName: 'netlist',
    args: [BigInt(circuitId)],
    blockHash: head.hash,
  })) as string;
  const readBackMatches = readBack.toLowerCase() === rule.netlist.toLowerCase();
  const readBackSha256 = createHash('sha256').update(Buffer.from(readBack.slice(2), 'hex')).digest('hex');
  log(`FR-02 read-back at block ${head.number}: ${readBackMatches ? 'byte-identical' : 'MISMATCH'} (${readBackSha256.slice(0, 12)}…)`);
  if (!readBackMatches) throw new Error('FR-02 FAILED: the bytes on chain are not the compiled netlist');

  // 5. Evaluate every valid vector on chain, at one pinned block, against the local engine.
  const vectors = allValidVectors();
  log(`evaluating all ${vectors.length} vectors on chain at block ${head.number}…`);
  const sweep = await evalVectorsOnChain({ client: publicClient, processor, circuitId, vectors: vectors.map((x) => x.vecHex), blockHash: head.hash });
  const localEval = ctx.localEval ?? ((vecHex: `0x${string}`) => evalBytes(rule.records, rule.nIn, rule.nOut, vecHex));
  let chainAgrees = 0;
  vectors.forEach((x, i) => {
    const out = sweep.outputs[i];
    if (out != null && out.toLowerCase() === localEval(x.vecHex).toLowerCase()) chainAgrees++;
  });
  log(`on-chain evaluation: ${chainAgrees}/${vectors.length} agree with the local engine (${sweep.failed} unanswered)`);
  const balanceAfter = (await publicClient.readContract({
    address: plan.transistors,
    abi: transistorAbi,
    functionName: 'balanceOf',
    args: [account, NAND_TOKEN_ID],
  })) as bigint;
  const valueSent = mintValue + plan.tapeoutFee;

  return {
    mode: ctx.mode,
    chainId: plan.chainId,
    ruleId: rule.ruleId,
    label: rule.label,
    netlistSha256: rule.netlistSha256,
    account,
    processor,
    circuitId,
    mintTx,
    tapeoutTx,
    blockHash: head.hash,
    blockNumber: head.number.toString(),
    tapedAt: Date.now(),
    readBackMatches,
    readBackSha256,
    sweep: {
      total: vectors.length,
      chainAnswered: sweep.ok,
      chainAgreesWithLocal: chainAgrees,
      blockHash: sweep.blockHash,
      blockNumber: sweep.blockNumber,
    },
    valueSent: { wei: valueSent, okb: formatUnits(valueSent, 18) },
    nandBalance: { before: balanceBefore, after: balanceAfter },
    ok: readBackMatches && sweep.failed === 0 && chainAgrees === vectors.length,
  };
}
