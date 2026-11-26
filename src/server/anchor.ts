/**
 * Ledger anchoring (Addition 4) — put the ledger's head hash on X Layer.
 *
 * The hash chain proves the ledger is internally consistent; it cannot prove
 * WHEN an entry existed. Anchoring the head hash on chain fixes that: anyone
 * can show entry #N existed before the block that carries its root, without
 * trusting this server.
 *
 * Nothing here runs on its own. Anchoring is triggered from the CLI
 * (npm run anchor → src/anchor/cli.ts) and goes through the same spend
 * guard as the tape-out. The server only READS: it reports the latest
 * anchor on chain and checks it against the local chain.
 *
 * Verification requirement: an anchor is only ever reported after its root
 * has been read back from the chain and found equal to what was sent.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toFunctionSelector, type AbiFunction, type Account, type Hex, type PublicClient, type Transport, type WalletClient } from 'viem';
import { client, xLayer } from '../chain/client.js';
import { assertSpendAllowed } from '../chain/guards.js';
import { chainHeadAt, verifyChain } from './ledger.js';

const here = path.dirname(fileURLToPath(import.meta.url));

interface Artifact {
  contract: string;
  compiler: string;
  evmVersion: string;
  sourceSha256: string;
  abi: AbiFunction[];
  bytecode: Hex;
  deployedBytecode: Hex;
}

const artifactPath = path.join(here, 'build/LedgerAnchor.json');
let artifact: Artifact | null = null;
function loadArtifact(): Artifact {
  if (artifact) return artifact;
  if (!existsSync(artifactPath)) {
    throw new Error('LedgerAnchor is not compiled — run `npm run build:contract`');
  }
  artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as Artifact;
  return artifact;
}

/**
 * Typed ABI for the anchor contract. Checked against the compiled artifact
 * at load: if the source is changed without this file, the mismatch is loud.
 */
export const ledgerAnchorAbi = [
  {
    type: 'function',
    name: 'anchor',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'seq', type: 'uint256' },
      { name: 'root', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'lastSeq',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'rootAt',
    stateMutability: 'view',
    inputs: [
      { name: '', type: 'address' },
      { name: '', type: 'uint256' },
    ],
    outputs: [{ type: 'bytes32' }],
  },
] as const;

/** The typed ABI must expose exactly the functions the compiled bytecode does. */
export function assertAbiMatchesArtifact(): void {
  const compiled = loadArtifact()
    .abi.filter((x) => x.type === 'function')
    .map((x) => toFunctionSelector(x))
    .sort();
  const typed = ledgerAnchorAbi.map((x) => toFunctionSelector(x as AbiFunction)).sort();
  if (compiled.join(',') !== typed.join(',')) {
    throw new Error('ledgerAnchorAbi does not match the compiled LedgerAnchor artifact');
  }
}

export interface AnchorDeployment {
  mode: 'mainnet' | 'rehearsal-fork';
  chainId: number;
  contract: Hex;
  /** The address that anchors THIS ledger — its sequence is its own */
  anchorer: Hex;
  deployTx: Hex;
  blockHash: Hex;
  blockNumber: string;
  deployedAt: number;
}

const repoRoot = path.resolve(here, '../..');
const DEPLOYMENT_FILE =
  process.env.ANCHOR_DEPLOYMENT_FILE ?? path.join(repoRoot, 'evidence/anchor-live.json');

let deploymentCache: { mtimeMs: number; at: number; value: AnchorDeployment | null } | null = null;

/** The mainnet anchor deployment on record, if any. */
export function loadAnchorDeployment(): AnchorDeployment | null {
  if (!existsSync(DEPLOYMENT_FILE)) return null;
  const mtimeMs = statSync(DEPLOYMENT_FILE).mtimeMs;
  if (deploymentCache && deploymentCache.mtimeMs === mtimeMs && Date.now() - deploymentCache.at < 5_000) {
    return deploymentCache.value;
  }
  let value: AnchorDeployment | null = null;
  try {
    const d = JSON.parse(readFileSync(DEPLOYMENT_FILE, 'utf8')) as AnchorDeployment;
    const allowRehearsal = process.env.ALLOW_REHEARSAL_LIVE === '1';
    const modeOk = d.mode === 'mainnet' || (allowRehearsal && d.mode === 'rehearsal-fork');
    if (modeOk && d.chainId === 196 && /^0x[0-9a-fA-F]{40}$/.test(d.contract) && /^0x[0-9a-fA-F]{40}$/.test(d.anchorer)) {
      value = d;
    }
  } catch {
    value = null;
  }
  deploymentCache = { mtimeMs, at: Date.now(), value };
  return value;
}

export interface AnchorStatus {
  configured: boolean;
  contract: Hex | null;
  anchorer: Hex | null;
  ledgerLength: number;
  chainIntact: boolean;
  /** Highest ledger entry whose head hash is on chain */
  lastAnchoredSeq: number | null;
  anchoredRoot: Hex | null;
  /** What this server recomputes for the same entry */
  localHeadAtSeq: string | null;
  matches: boolean | null;
  /** Entries appended after the last anchor — real, but not yet timestamped on chain */
  pending: number;
  error: string | null;
}

let statusCache: { at: number; file: string; value: Promise<AnchorStatus> } | null = null;
const STATUS_TTL = 15_000;

/** Forget the cached status — after a deployment lands or an anchor is written. */
export function resetAnchorStatus(): void {
  statusCache = null;
}

/**
 * Read the latest anchor on chain and check it against the local chain.
 * Cached briefly; a changed deployment file invalidates the cache at once.
 */
export function anchorStatus(): Promise<AnchorStatus> {
  const file = `${DEPLOYMENT_FILE}|${existsSync(DEPLOYMENT_FILE) ? statSync(DEPLOYMENT_FILE).mtimeMs : '-'}`;
  if (statusCache && statusCache.file === file && Date.now() - statusCache.at < STATUS_TTL) return statusCache.value;
  const value = computeAnchorStatus().catch(
    (e: Error): AnchorStatus => ({
      configured: false, contract: null, anchorer: null, ledgerLength: 0, chainIntact: false,
      lastAnchoredSeq: null, anchoredRoot: null, localHeadAtSeq: null, matches: null, pending: 0,
      error: e.message.slice(0, 200),
    }),
  );
  statusCache = { at: Date.now(), file, value };
  return value;
}

async function computeAnchorStatus(): Promise<AnchorStatus> {
  const chain = verifyChain();
  const base: AnchorStatus = {
    configured: false,
    contract: null,
    anchorer: null,
    ledgerLength: chain.length,
    chainIntact: chain.intact,
    lastAnchoredSeq: null,
    anchoredRoot: null,
    localHeadAtSeq: null,
    matches: null,
    pending: chain.length,
    error: null,
  };
  const dep = loadAnchorDeployment();
  if (!dep) return { ...base, error: 'no anchor deployment on record' };

  try {
    assertAbiMatchesArtifact();
    const lastSeq = (await client.readContract({
      address: dep.contract,
      abi: ledgerAnchorAbi,
      functionName: 'lastSeq',
      args: [dep.anchorer],
    })) as bigint;
    if (lastSeq === 0n) return { ...base, configured: true, contract: dep.contract, anchorer: dep.anchorer };
    const root = (await client.readContract({
      address: dep.contract,
      abi: ledgerAnchorAbi,
      functionName: 'rootAt',
      args: [dep.anchorer, lastSeq],
    })) as Hex;
    const seq = Number(lastSeq);
    const localHeadAtSeq = chainHeadAt(seq);
    return {
      ...base,
      configured: true,
      contract: dep.contract,
      anchorer: dep.anchorer,
      lastAnchoredSeq: seq,
      anchoredRoot: root,
      localHeadAtSeq,
      // the ledger stores its hashes without the 0x prefix; the contract returns bytes32 with it
      matches: localHeadAtSeq !== null && root.toLowerCase() === `0x${localHeadAtSeq}`,
      pending: Math.max(0, chain.length - seq),
    };
  } catch (e) {
    return { ...base, configured: true, contract: dep.contract, anchorer: dep.anchorer, error: (e as Error).message.slice(0, 200) };
  }
}

export interface AnchorContext {
  mode: 'mainnet' | 'rehearsal-fork';
  rpcUrl: string;
  publicClient: PublicClient;
  signer: WalletClient<Transport, typeof xLayer, Account>;
  contract: Hex;
  anchorer: Hex;
  log?: (msg: string) => void;
}

export interface AnchorOutcome {
  seq: number;
  root: Hex;
  tx: Hex;
  blockNumber: string;
  blockHash: Hex;
  /** The root read back from the chain after the transaction — required to equal `root` */
  readBack: Hex;
  anchoredAt: number;
}

/** A sha256 hex digest (the ledger's hash) as the 32 bytes the contract stores. */
export function rootBytes(hash: string): Hex {
  const digest = hash.toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error('ledger hash is not a 32-byte hex digest');
  return `0x${digest}` as Hex;
}

/**
 * Anchor the current ledger head. Refuses to anchor a chain that does not
 * verify locally, and does not report success until the root has been read
 * back from the chain.
 */
export async function anchorNow(ctx: AnchorContext): Promise<AnchorOutcome | null> {
  const log = ctx.log ?? (() => undefined);
  await assertSpendAllowed({ mode: ctx.mode, rpcUrl: ctx.rpcUrl, publicClient: ctx.publicClient, what: 'an anchor', confirmEnv: 'ANCHOR_SPEND_CONFIRM' });
  assertAbiMatchesArtifact();

  const chain = verifyChain();
  if (!chain.intact) throw new Error(`refusing to anchor: the local chain is broken at #${chain.brokenAt}`);
  const seq = chain.length;
  if (seq < 1) {
    log('ledger is empty — nothing to anchor');
    return null;
  }
  const head = chainHeadAt(seq);
  if (head === null) throw new Error(`refusing to anchor: could not recompute the head at #${seq}`);
  const root = rootBytes(head);

  const onChainSeq = (await ctx.publicClient.readContract({
    address: ctx.contract,
    abi: ledgerAnchorAbi,
    functionName: 'lastSeq',
    args: [ctx.anchorer],
  })) as bigint;
  if (Number(onChainSeq) >= seq) {
    log(`#${onChainSeq} is already on chain — nothing newer to anchor`);
    return null;
  }

  const tx = await ctx.signer.writeContract({
    chain: xLayer,
    address: ctx.contract,
    abi: ledgerAnchorAbi,
    functionName: 'anchor',
    args: [BigInt(seq), root],
  });
  const receipt = await ctx.publicClient.waitForTransactionReceipt({ hash: tx, confirmations: 1 });
  if (receipt.status !== 'success') throw new Error(`anchor reverted in ${tx}`);

  // Read back. An anchor that cannot be read back is not an anchor.
  const [readBack, readBackSeq] = await Promise.all([
    ctx.publicClient.readContract({ address: ctx.contract, abi: ledgerAnchorAbi, functionName: 'rootAt', args: [ctx.anchorer, BigInt(seq)] }) as Promise<Hex>,
    ctx.publicClient.readContract({ address: ctx.contract, abi: ledgerAnchorAbi, functionName: 'lastSeq', args: [ctx.anchorer] }) as Promise<bigint>,
  ]);
  if (readBack.toLowerCase() !== root.toLowerCase() || readBackSeq !== BigInt(seq)) {
    throw new Error(`anchor NOT confirmed: chain holds root ${readBack} at seq ${readBackSeq}; sent ${root} at seq ${seq}`);
  }
  log(`anchored #${seq} → ${root.slice(0, 14)}… in ${tx} (read back and verified)`);
  statusCache = null;
  return { seq, root, tx, blockNumber: receipt.blockNumber.toString(), blockHash: receipt.blockHash, readBack, anchoredAt: Date.now() };
}
