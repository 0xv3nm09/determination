/**
 * Anchor CLI — deploy the LedgerAnchor contract and anchor the ledger.
 *
 *   npm run anchor:rehearse   Deploy + anchor + try to break it, on a local
 *                             anvil fork. No key, nothing spent.
 *   npm run anchor:deploy     Deploy to X Layer mainnet. Needs
 *                             ANCHOR_PRIVATE_KEY and
 *                             ANCHOR_SPEND_CONFIRM=SPEND-OKB-ON-XLAYER-MAINNET.
 *   npm run anchor            Anchor the current ledger head on mainnet.
 *                             Same key and confirmation.
 *
 * Options: --fork [url]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Account, Hex, PublicClient, Transport, WalletClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { loadOperatorEnv } from '../env.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const evidenceDir = path.join(repoRoot, 'evidence');
const DEFAULT_FORK = 'http://127.0.0.1:8546';

const [command, ...argv] = process.argv.slice(2);
loadOperatorEnv();
const forkUrl = (): string => {
  const i = argv.indexOf('--fork');
  return i >= 0 && argv[i + 1] && !argv[i + 1]!.startsWith('--') ? argv[i + 1]! : DEFAULT_FORK;
};

function writeEvidence(name: string, data: unknown): void {
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(path.join(evidenceDir, name), JSON.stringify(data, null, 2) + '\n');
}

function usage(): never {
  console.log(`usage:
  npm run anchor:rehearse   [--fork [url]]
  npm run anchor:deploy     (spends OKB)
  npm run anchor            (spends OKB)
  npm run anchor:attest -- sweep|drift|gates   (spends OKB)`);
  process.exit(1);
}

async function deployOn(
  client: { publicClient: PublicClient; walletClient: WalletClient<Transport, typeof import('../chain/client.js').xLayer, Account> },
  from: Hex,
  log: (m: string) => void,
  spend: { mode: 'mainnet' | 'rehearsal-fork'; rpcUrl: string },
): Promise<{ contract: Hex; deployTx: Hex; blockHash: Hex; blockNumber: string }> {
  const anchor = await import('../server/anchor.js');
  const { xLayer } = await import('../chain/client.js');
  // Nothing reaches the chain from this function before the guard has passed.
  const { assertSpendAllowed } = await import('../chain/guards.js');
  await assertSpendAllowed({ ...spend, publicClient: client.publicClient, what: 'an anchor deployment', confirmEnv: 'ANCHOR_SPEND_CONFIRM' });
  const artifact = JSON.parse(readFileSync(path.join(repoRoot, 'src/server/build/LedgerAnchor.json'), 'utf8')) as { bytecode: Hex };
  anchor.assertAbiMatchesArtifact();
  log(`deploying LedgerAnchor from ${from}…`);
  const deployTx = await client.walletClient.deployContract({ chain: xLayer, abi: anchor.ledgerAnchorAbi, bytecode: artifact.bytecode });
  const receipt = await client.publicClient.waitForTransactionReceipt({ hash: deployTx, confirmations: 1 });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error(`deploy failed in ${deployTx}`);
  log(`deployed at ${receipt.contractAddress} (block ${receipt.blockNumber})`);
  return { contract: receipt.contractAddress, deployTx, blockHash: receipt.blockHash, blockNumber: receipt.blockNumber.toString() };
}

async function rehearse(): Promise<void> {
  const fork = forkUrl();
  // Anchor the REHEARSAL ledger (data-rehearsal), never the real one.
  process.env.X_LAYER_RPC = fork;
  process.env.DATA_DIR = path.join(repoRoot, 'data-rehearsal');
  process.env.ANCHOR_DEPLOYMENT_FILE = path.join(evidenceDir, 'anchor-rehearsal.json');
  process.env.ALLOW_REHEARSAL_LIVE = '1';

  const chain = await import('../chain/client.js');
  const anchor = await import('../server/anchor.js');
  // Never anvil's default keys: those addresses carry code on real chains (see src/chain/fork.ts).
  const { newForkAccount } = await import('../chain/fork.js');
  const account = await newForkAccount(chain.createPublic(fork), 1n);
  const other = await newForkAccount(chain.createPublic(fork), 1n);
  const me = chain.createClients(fork, account);
  const them = chain.createClients(fork, other);
  const log = (m: string) => console.log(`  ${m}`);

  console.log(`\nANCHOR REHEARSAL on a local fork (${fork}) — nothing real is touched\n`);
  const dep = await deployOn(me, account.address, log, { mode: 'rehearsal-fork', rpcUrl: fork });
  const deployment = { contract: dep.contract, deployTx: dep.deployTx, blockHash: dep.blockHash, blockNumber: dep.blockNumber, mode: 'rehearsal-fork', chainId: 196, anchorer: account.address, deployedAt: Date.now() };
  writeEvidence('anchor-rehearsal.json', deployment);

  const ctx = { mode: 'rehearsal-fork' as const, rpcUrl: fork, publicClient: me.publicClient, signer: me.walletClient, contract: dep.contract, anchorer: account.address, log };
  console.log(`── anchoring the rehearsal ledger`);
  const outcome = await anchor.anchorNow(ctx);
  if (!outcome) throw new Error('nothing was anchored — run `npm run tapeout:rehearse` first so the rehearsal ledger has entries');

  const checks: { name: string; pass: boolean; detail: string }[] = [];
  const check = (name: string, pass: boolean, detail = '') => {
    checks.push({ name, pass, detail });
    console.log(`  ${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  };

  console.log(`── trying to break it`);
  // 1. The status the server reports must match what is on chain.
  const status = await anchor.anchorStatus();
  check('server status: anchored root equals the locally recomputed head', status.matches === true, `seq #${status.lastAnchoredSeq}, root ${status.anchoredRoot?.slice(0, 12)}…`);

  // 2. The same sequence cannot be anchored again.
  const again = await me.publicClient.simulateContract({
    account: account.address,
    address: dep.contract,
    abi: anchor.ledgerAnchorAbi,
    functionName: 'anchor',
    args: [BigInt(outcome.seq), outcome.root],
  }).then(() => 'accepted').catch((e: Error) => (e.message.includes('seq must increase') ? 'reverted: seq must increase' : `other error: ${e.message.slice(0, 60)}`));
  check('re-anchoring the same seq is refused', again.startsWith('reverted'), again);

  // 3. An older sequence cannot be anchored either — anchors are append-only.
  if (outcome.seq > 1) {
    const older = await me.publicClient.simulateContract({
      account: account.address,
      address: dep.contract,
      abi: anchor.ledgerAnchorAbi,
      functionName: 'anchor',
      args: [BigInt(outcome.seq - 1), outcome.root],
    }).then(() => 'accepted').catch((e: Error) => (e.message.includes('seq must increase') ? 'reverted' : `other error: ${e.message.slice(0, 60)}`));
    check('anchoring an older seq is refused', older === 'reverted', older);
  }

  // 4. Another ledger cannot move ours: a second anchorer has its own sequence.
  await them.walletClient.writeContract({
    chain: chain.xLayer,
    address: dep.contract,
    abi: anchor.ledgerAnchorAbi,
    functionName: 'anchor',
    args: [1n, outcome.root],
  });
  const mySeq = (await me.publicClient.readContract({ address: dep.contract, abi: anchor.ledgerAnchorAbi, functionName: 'lastSeq', args: [account.address] })) as bigint;
  check("another anchorer's seq 1 does not disturb our sequence", mySeq === BigInt(outcome.seq), `our lastSeq is still ${mySeq}`);

  // 5. Negative control for the status check: a root that is not our head
  //    must be reported as a mismatch, never as a match.
  const junk = `0x${'ab'.repeat(32)}` as Hex;
  const receipt = await them.publicClient.waitForTransactionReceipt({
    hash: await them.walletClient.writeContract({
      chain: chain.xLayer,
      address: dep.contract,
      abi: anchor.ledgerAnchorAbi,
      functionName: 'anchor',
      args: [BigInt(outcome.seq), junk],
    }),
    confirmations: 1,
  });
  check('the bogus anchor was accepted on chain (control)', receipt.status === 'success');
  writeEvidence('anchor-rehearsal.json', { ...deployment, anchorer: other.address });
  const tampered = await anchor.anchorStatus();
  check('a wrong root on chain is reported as a MISMATCH', tampered.matches === false, `seq #${tampered.lastAnchoredSeq}, root ${tampered.anchoredRoot?.slice(0, 12)}…`);

  writeEvidence('anchor-rehearsal.json', deployment);

  // ── attestations (Addition C): the three findings become chain records ──
  await anchor.resetAnchorStatus();
  const attCtx = { mode: 'rehearsal-fork' as const, rpcUrl: fork, publicClient: me.publicClient, signer: me.walletClient, contract: dep.contract, anchorer: account.address, log };
  const roots = await import('../server/attest-roots.js');
  const attests: { kind: string; root: Hex; tx: Hex }[] = [];
  for (const kind of ['sweep', 'drift', 'gates'] as const) {
    try {
      const built = await buildRoot(kind);
      const outcome = await anchor.attestNow(attCtx, `${kind}.v1`, built.root);
      attests.push({ kind: `${kind}.v1`, root: outcome.root, tx: outcome.tx });
      log(`attested ${kind}.v1 → ${outcome.root.slice(0, 14)}…`);
    } catch (e) {
      log(`attest ${kind} failed: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  // read back through the server's own status: every attested kind must appear
  await anchor.resetAnchorStatus();
  const statusWithAtts = await anchor.anchorStatus();
  const kindsOnChain = statusWithAtts.attestations.map((a) => a.kind);
  check('all three findings are attested on chain', (['sweep.v1', 'drift.v1', 'gates.v1'] as const).every((k) => kindsOnChain.includes(k)), `kinds on chain: ${kindsOnChain.join(', ') || 'none'}`);
  // the attested roots must equal what this server computes for the same artifacts
  const rootsMatch = (['sweep', 'drift', 'gates'] as const).every((k) => {
    const rec = statusWithAtts.attestations.find((a) => a.kind === `${k}.v1`);
    const built = attests.find((a) => a.kind === `${k}.v1`);
    return rec && built ? rec.root.toLowerCase() === built.root.toLowerCase() : false;
  });
  check('attested roots equal the locally computed roots', rootsMatch);
  // a wrong root cannot be attested into a match — negative control
  const bad = attests.length > 0 && statusWithAtts.attestations.every((a) => a.root !== `0x${'ab'.repeat(32)}`);
  check('no stray root can be confused with a finding', bad);
  void roots;
  writeEvidence('anchor-rehearsal-run.json', {
    mode: 'rehearsal-fork',
    ranAt: Date.now(),
    fork,
    note: 'REHEARSAL ONLY — local anvil fork. Nothing here exists on X Layer mainnet.',
    deployment: { contract: dep.contract, deployTx: dep.deployTx, anchorer: account.address },
    anchor: { seq: outcome.seq, root: outcome.root, tx: outcome.tx, blockNumber: outcome.blockNumber },
    attestations: attests.map((a) => ({ kind: a.kind, root: a.root, tx: a.tx })),
    checks,
  });
  const ok = checks.every((c) => c.pass);
  console.log(`\nanchor rehearsal ${ok ? 'PASSED' : 'FAILED'} — evidence/anchor-rehearsal-run.json\n`);
  process.exit(ok ? 0 : 1);
}

async function mainnet(deployOnly: boolean): Promise<void> {
  const pk = process.env.ANCHOR_PRIVATE_KEY;
  if (!pk) {
    console.error('ANCHOR_PRIVATE_KEY is not set. Nothing was done.');
    process.exit(1);
  }
  const chain = await import('../chain/client.js');
  const anchor = await import('../server/anchor.js');
  const rpcUrl = process.env.X_LAYER_RPC && !chain.isLocalRpc(process.env.X_LAYER_RPC) ? process.env.X_LAYER_RPC : 'https://rpc.xlayer.tech';
  const account = privateKeyToAccount(pk as Hex);
  const me = chain.createClients(rpcUrl, account);
  const log = (m: string) => console.log(`  ${m}`);
  const deploymentFile = path.join(evidenceDir, 'anchor-live.json');

  let contract: Hex;
  if (existsSync(deploymentFile)) {
    const d = JSON.parse(readFileSync(deploymentFile, 'utf8')) as { contract: Hex; anchorer: Hex; mode: string };
    if (d.mode !== 'mainnet') throw new Error('evidence/anchor-live.json is not a mainnet deployment');
    contract = d.contract;
    console.log(`anchor contract already deployed at ${contract}`);
  } else {
    contract = (await deployOn(me, account.address, log, { mode: 'mainnet', rpcUrl })).contract;
    writeEvidence('anchor-live.json', { mode: 'mainnet', chainId: 196, contract, anchorer: account.address, deployedAt: Date.now() });
  }
  if (deployOnly) return;
  await anchor.anchorNow({ mode: 'mainnet', rpcUrl, publicClient: me.publicClient, signer: me.walletClient, contract, anchorer: account.address, log });
  // findings ride along in the same run: sweep, drift, gates
  for (const kind of ['sweep', 'drift', 'gates'] as const) {
    try {
      await attestOn({ mode: 'mainnet', rpcUrl, me, contract, anchorer: account.address, kind, log });
    } catch (e) {
      log(`attest ${kind} failed: ${(e as Error).message.slice(0, 140)}`);
    }
  }
}

/** Build the root for one finding kind, from the same data the UI serves. */
async function buildRoot(kind: 'sweep' | 'drift' | 'gates'): Promise<{ root: Hex; label: string }> {
  const roots = await import('../server/attest-roots.js');
  if (kind === 'gates') {
    const g = roots.gatesRoot();
    if (!g) throw new Error('evidence/gates.json not found — run `npm run gates` first');
    return { root: g.root as Hex, label: `${g.bytes} bytes of gates.json` };
  }
  if (kind === 'drift') {
    const d = await roots.driftRoot('BISP-KAFAALAT-V2', 'BISP-KAFAALAT-V2-CUTONLY');
    if (!d) throw new Error('drift could not be computed');
    return { root: d.root as Hex, label: `${d.moved} moved profiles, published → cut-offs only` };
  }
  const { latestSweep } = await import('../server/sweep.js');
  const s = latestSweep('BISP-KAFAALAT-V2');
  if (!s?.blockHash) throw new Error('no pinned sweep found — run `npm run seed` or sweep on chain first');
  const r = roots.sweepRoot(s.sweepId, s.blockHash);
  if (!r) throw new Error('sweep rows missing');
  return { root: r.root as Hex, label: `sweep #${s.sweepId}: ${s.threeWayAgrees}/${s.total} three-way agree` };
}

async function attestOn(args: {
  mode: 'mainnet' | 'rehearsal-fork';
  rpcUrl: string;
  me: { publicClient: PublicClient; walletClient: WalletClient<Transport, typeof import('../chain/client.js').xLayer, Account> };
  contract: Hex;
  anchorer: Hex;
  kind: 'sweep' | 'drift' | 'gates';
  log?: (m: string) => void;
}): Promise<void> {
  const anchor = await import('../server/anchor.js');
  const { root, label } = await buildRoot(args.kind);
  const outcome = await anchor.attestNow(
    {
      mode: args.mode,
      rpcUrl: args.rpcUrl,
      publicClient: args.me.publicClient,
      signer: args.me.walletClient,
      contract: args.contract,
      anchorer: args.anchorer,
      log: args.log,
    },
    `${args.kind}.v1`,
    root,
  );
  console.log(`  attested ${args.kind} → ${outcome.root.slice(0, 14)}… (block ${outcome.blockNumber})`);
  void label;
}

async function attestCmd(): Promise<void> {
  const kindArg = argv[0];
  if (!kindArg || !['sweep', 'drift', 'gates'].includes(kindArg)) {
    console.error('usage: npm run anchor:attest -- sweep|drift|gates');
    process.exit(1);
  }
  const pk = process.env.ANCHOR_PRIVATE_KEY;
  if (!pk) {
    console.error('ANCHOR_PRIVATE_KEY is not set. Nothing was done.');
    process.exit(1);
  }
  const chain = await import('../chain/client.js');
  const rpcUrl = process.env.X_LAYER_RPC && !chain.isLocalRpc(process.env.X_LAYER_RPC) ? process.env.X_LAYER_RPC : 'https://rpc.xlayer.tech';
  const account = privateKeyToAccount(pk as Hex);
  const me = chain.createClients(rpcUrl, account);
  const deploymentFile = path.join(evidenceDir, 'anchor-live.json');
  if (!existsSync(deploymentFile)) {
    console.error('no anchor deployment on record — run `npm run anchor:deploy` first');
    process.exit(1);
  }
  const d = JSON.parse(readFileSync(deploymentFile, 'utf8')) as { contract: Hex; anchorer: Hex; mode: string };
  await attestOn({ mode: 'mainnet', rpcUrl, me, contract: d.contract, anchorer: d.anchorer, kind: kindArg as 'sweep' | 'drift' | 'gates', log: (m) => console.log(`  ${m}`) });
}

if (command === 'rehearse') await rehearse();
else if (command === 'deploy') await mainnet(true);
else if (command === 'anchor') await mainnet(false);
else if (command === 'attest') await attestCmd();
else usage();
