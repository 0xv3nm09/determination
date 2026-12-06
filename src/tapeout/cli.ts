/**
 * Tape-out CLI — the only code in this project that can tape out a circuit.
 *
 *   npm run tapeout:plan       Build the unsigned plan against X Layer mainnet
 *                              and read the real fees. No key, nothing signed.
 *   npm run tapeout:rehearse   Run the WHOLE flow against a local anvil fork of
 *                              mainnet: mint, tape out, read the bytes back,
 *                              evaluate all 1,616 vectors on chain — through
 *                              the same server code that will run for real.
 *                              No key, nothing spent, nothing real touched.
 *   npm run tapeout:execute    The real thing. Needs TAPEOUT_PRIVATE_KEY and
 *                              TAPEOUT_SPEND_CONFIRM=SPEND-OKB-ON-XLAYER-MAINNET.
 *
 * Options: --rule <ruleId> (default: the published rule) · --all (every
 * version) · --processor <address> (default: OrderGuard) · --fork [url].
 *
 * Environment must be set BEFORE any chain or registry module loads, which
 * is why every such import happens inside the command functions.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatUnits, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { loadOperatorEnv } from '../env.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const evidenceDir = path.join(repoRoot, 'evidence');
const DEFAULT_FORK = 'http://127.0.0.1:8546';

const [command, ...argv] = process.argv.slice(2);
loadOperatorEnv();
const value = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1]!.startsWith('--') ? argv[i + 1] : undefined;
};
const flag = (name: string): boolean => argv.includes(name);
const forkUrl = (): string => (value('--fork') ?? DEFAULT_FORK) as string;

function writeEvidence(name: string, data: unknown): void {
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(path.join(evidenceDir, name), JSON.stringify(data, null, 2) + '\n');
}
function readEvidence<T>(name: string): T[] {
  const p = path.join(evidenceDir, name);
  if (!existsSync(p)) return [];
  try {
    return JSON.parse(readFileSync(p, 'utf8')) as T[];
  } catch {
    return [];
  }
}

/** JSON-safe copy for evidence files: bigints become decimal strings. */
const json = <T>(o: T): T => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) as T;

function usage(): never {
  console.log(`usage:
  npm run tapeout:plan      [--rule <id>] [--processor <0x…>] [--fork [url]]
  npm run tapeout:rehearse  [--rule <id> | --all] [--fork [url]]
  npm run tapeout:execute   [--rule <id>] [--processor <0x…>]     (spends OKB)`);
  process.exit(1);
}

async function plan(): Promise<void> {
  const onFork = flag('--fork');
  const chain = await import('../chain/client.js');
  const rpcUrl = onFork
    ? forkUrl()
    : process.env.X_LAYER_RPC && !chain.isLocalRpc(process.env.X_LAYER_RPC)
      ? process.env.X_LAYER_RPC
      : 'https://rpc.xlayer.tech';
  const { getRule } = await import('../registry/rules.js');
  const { buildTapeoutPlan, planToJSON } = await import('./plan.js');
  const rule = getRule(value('--rule') ?? 'BISP-KAFAALAT-V2');
  const processor = (value('--processor') ?? chain.ORDERGUARD) as Hex;
  const publicClient = chain.createPublic(rpcUrl);
  const p = await buildTapeoutPlan(rule, publicClient, processor);
  const view = planToJSON(p);

  console.log(`\nTAPE-OUT PLAN — ${onFork ? 'LOCAL FORK (rehearsal)' : 'X Layer mainnet'} — nothing is signed\n`);
  console.log(`rule        ${view.ruleId} (${view.label})`);
  console.log(`circuit     ${view.circuit.gates} NAND · ${view.circuit.bytes} bytes · ${view.circuit.nIn} in / ${view.circuit.nOut} out`);
  console.log(`netlist     sha256 ${view.circuit.netlistSha256}`);
  console.log(`processor   ${view.processor}${view.processorName ? `  "${view.processorName}"` : ''}`);
  console.log(`transistors ${view.transistors}  (${view.supply.remaining}/${view.supply.cap} NAND left)`);
  console.log(`fees read   block ${view.readAt.blockNumber}`);
  console.log(`  tape-out fee          ${view.fees.tapeout.okb} OKB`);
  console.log(`  ${view.circuit.gates} NAND × ${view.fees.nandMintPrice.okb}      ${formatUnits(BigInt(view.fees.mintValue.wei) - BigInt(view.fees.protocolFee.wei), 18)} OKB`);
  console.log(`  protocol fee          ${view.fees.protocolFee.okb} OKB`);
  console.log(`  total (gas excluded)  ${view.fees.totalValue.okb} OKB`);
  console.log(`\nunsigned transactions:`);
  for (const s of view.steps) {
    console.log(`  ${s.step.padEnd(8)} → ${s.to}`);
    console.log(`           ${s.call}(${s.args.slice(s.step === 'tapeout' ? 1 : 0).join(', ')})  value ${s.value.okb} OKB`);
    console.log(`           calldata ${s.data.slice(0, 74)}${s.data.length > 74 ? `… (${(s.data.length - 2) / 2} bytes)` : ''}`);
  }
  if (!onFork) {
    writeEvidence('tapeout-plan.json', { ...view, builtAt: Date.now() });
    console.log(`\nwritten to evidence/tapeout-plan.json`);
  }
  console.log(`\nnext step: ${onFork ? 'npm run tapeout:rehearse' : 'fund a wallet with ~0.01 OKB, then TAPEOUT_PRIVATE_KEY=… npm run tapeout:execute'}\n`);
}

async function rehearse(): Promise<void> {
  const fork = forkUrl();
  const all = flag('--all');
  const ruleIds = all ? null : [value('--rule') ?? 'BISP-KAFAALAT-V2'];

  // Point EVERYTHING at the fork, and keep its data away from the real store.
  process.env.X_LAYER_RPC = fork;
  process.env.DATA_DIR = path.join(repoRoot, 'data-rehearsal');
  process.env.LIVE_CIRCUITS_FILE = path.join(evidenceDir, 'circuit-rehearsal.json');
  process.env.ALLOW_REHEARSAL_LIVE = '1';

  const [chain, registry, flow] = await Promise.all([
    import('../chain/client.js'),
    import('../registry/rules.js'),
    import('./flow.js'),
  ]);
  const { RULE_VERSIONS } = registry;
  const ids = ruleIds ?? RULE_VERSIONS.map((r) => r.ruleId);
  // Never anvil's default keys: those addresses carry code on real chains (see src/chain/fork.ts).
  const account = process.env.REHEARSAL_PRIVATE_KEY
    ? privateKeyToAccount(process.env.REHEARSAL_PRIVATE_KEY as Hex)
    : await (await import('../chain/fork.js')).newForkAccount(chain.createPublic(fork), 1n);
  const { publicClient, walletClient } = chain.createClients(fork, account);

  console.log(`\nREHEARSAL on a local fork of X Layer mainnet (${fork}) — nothing real is touched\n`);
  console.log(`signer ${account.address} (a key that has never been used, funded on this fork only)\n`);
  const outcomes = [];
  for (const ruleId of ids) {
    console.log(`── ${ruleId} ${'─'.repeat(Math.max(0, 58 - ruleId.length))}`);
    const outcome = await flow.executeTapeout({
      mode: 'rehearsal-fork',
      rpcUrl: fork,
      account: account.address,
      signer: walletClient,
      publicClient,
      rule: registry.getRule(ruleId),
      processor: (value('--processor') ?? chain.ORDERGUARD) as Hex,
      log: (m) => console.log(`  ${m}`),
    });
    outcomes.push(outcome);
    console.log(`  → circuit #${outcome.circuitId} on the fork · ${outcome.ok ? 'ALL CHECKS PASS' : 'CHECKS FAILED'}\n`);
  }

  // The rehearsal record lets the REAL server code treat the circuit as live
  // — on the fork only. The server never loads a 'rehearsal-fork' record.
  const records = readEvidence<Record<string, unknown>>('circuit-rehearsal.json').filter((r) => !ids.includes(String(r.ruleId)));
  for (const o of outcomes) {
    records.push({
      mode: 'rehearsal-fork',
      chainId: o.chainId,
      ruleId: o.ruleId,
      processor: o.processor,
      circuitId: o.circuitId,
      netlistSha256: o.netlistSha256,
      mintTx: o.mintTx,
      tapeoutTx: o.tapeoutTx,
      blockHash: o.blockHash,
      blockNumber: o.blockNumber,
      account: o.account,
      tapedAt: o.tapedAt,
    });
  }
  writeEvidence('circuit-rehearsal.json', records);

  // ── REF composition (Addition D): the main entry built ON TOP of the
  // published rule. The composed netlist references the cut-offs-only
  // circuit by id, so it can only be taped out after that version exists.
  const cutOnlyOutcome = outcomes.find((o) => o.ruleId === 'BISP-KAFAALAT-V2-CUTONLY');
  const mainOutcome = outcomes.find((o) => o.ruleId === 'BISP-KAFAALAT-V2');
  let composed: { circuitId: number; netlistSha256: string; agreed: number } | null = null;
  if (cutOnlyOutcome && mainOutcome) {
    const { buildComposedMain } = await import('../rule/compose.js');
    const { evalCombinational } = await import('../engine/netlist.js');
    const { getRule } = await import('../registry/rules.js');
    const { bitsFromPacked } = await import('../rule/space.js');
    const mainRule = getRule('BISP-KAFAALAT-V2');
    const composedCircuit = buildComposedMain({ processor: (value('--processor') ?? chain.ORDERGUARD) as Hex, refCircuitId: cutOnlyOutcome.circuitId });
    const composedRule = {
      ruleId: 'BISP-KAFAALAT-V2-REF',
      label: 'HYPOTHETICAL' as const,
      version: { ruleId: 'BISP-KAFAALAT-V2-REF', title: 'Composed — REF on top of the published rule', note: '', thresholds: { standard: 32, pwd: 37 }, exclusions: { govtEmployee: true, govtEmployeeSpouse: true, largeLandholder: true }, citation: null },
      records: composedCircuit.records,
      netlist: composedCircuit.netlist,
      gateCount: composedCircuit.gateCount,
      byteLength: composedCircuit.byteLength,
      netlistSha256: composedCircuit.netlistSha256,
      ruleText: '',
      nIn: 11,
      nOut: 1,
      circuit: { status: 'compiled' as const, processor: null, circuitId: null, record: null, problem: null },
      describe: () => false,
      checkedAgainst: 'parameterised' as const,
    } as unknown as Parameters<typeof flow.executeTapeout>[0]['rule'];

    console.log(`── composed: REF(main on top of the published rule) ${'─'.repeat(20)}`);
    const outcome = await flow.executeTapeout({
      mode: 'rehearsal-fork',
      rpcUrl: fork,
      account: account.address,
      signer: walletClient,
      publicClient,
      rule: composedRule,
      processor: (value('--processor') ?? chain.ORDERGUARD) as Hex,
      log: (m) => console.log(`  ${m}`),
      // the sweep's local comparison leg runs against the FLAT main entry:
      // the composed circuit must compute the same function.
      localEval: (vecHex) => evalCombinational(mainRule.records, 11, 1, bitsFromPacked(vecHex, 11))[0] ? '0x01' : '0x00',
    });
    composed = { circuitId: outcome.circuitId, netlistSha256: outcome.netlistSha256, agreed: outcome.sweep.chainAgreesWithLocal };
    console.log(`  → composed circuit #${outcome.circuitId} on the fork · ${outcome.ok ? 'EQUAL TO THE FLAT RULE ON ALL 1,616 VECTORS' : 'NOT equal — fallback to the flat circuit'}`);

    // structure evidence: the netlist bytes contain the published rule as a
    // sub-circuit reference, decodable by anyone
    composed = { ...composed, structure: composedCircuit.structure.join('\n') } as typeof composed;
  }

  // Now exercise the server's live paths against the fork: FR-02, FR-04,
  // the three-way sweep, and drift with an on-chain proof.
  const published = ids.includes('BISP-KAFAALAT-V2') ? registry.getRule('BISP-KAFAALAT-V2') : null;
  let sweep = null;
  let determinations: unknown[] = [];
  let drift = null;
  if (published) {
    const [{ resetFr02 }, { runSweep, legsLabel }, { determine }, { computeDrift }] = await Promise.all([
      import('../registry/fr02.js'),
      import('../server/sweep.js'),
      import('../server/verify.js'),
      import('../server/drift.js'),
    ]);
    resetFr02();
    console.log(`── server paths, live on the fork ${'─'.repeat(28)}`);
    const s = await runSweep('BISP-KAFAALAT-V2', { onChain: true });
    sweep = { ...s, legsLabel: legsLabel(s) };
    console.log(`  three-way sweep #${s.sweepId}: ${s.threeWayAgrees}/${s.total} agree across netlist, publication and eval() · ${legsLabel(s)} @ block ${s.blockNumber}`);

    const samples = [
      { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
      { pmt: 32, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
      { pmt: 33, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
      { pmt: 37, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
      { pmt: 38, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
      { pmt: 20, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: true },
    ];
    for (const v of samples) {
      const d = await determine(v);
      determinations.push(json({
        pmt: d.vector.pmt,
        decision: d.decision,
        local: d.localDecision,
        fr02: d.fr02?.status,
        corroborated: d.corroboration?.matches,
        onChainOutput: d.corroboration?.onChainOutput,
      }));
      console.log(`  determine pmt=${String(d.vector.pmt).padStart(2)} → ${d.decision.padEnd(13)} FR-02 ${d.fr02?.status} · eval() ${d.corroboration?.onChainOutput} · ${d.corroboration?.matches ? 'matches local' : 'DISAGREES'}`);
    }
    const other = ids.find((id) => id !== 'BISP-KAFAALAT-V2');
    if (other) {
      const d = await computeDrift('BISP-KAFAALAT-V2', other, { onChain: true });
      drift = d;
      console.log(`  drift published → ${other}: ${d.gained} gained, ${d.lost} lost of ${d.total}; proven on chain: ${d.chain.proven}/${d.moved.length} @ block ${d.chain.blockNumber}`);
    }
  }

  writeEvidence('tapeout-rehearsal.json', {
    mode: 'rehearsal-fork',
    ranAt: Date.now(),
    fork,
    note: 'REHEARSAL ONLY. This ran against a local anvil fork of X Layer mainnet. Nothing recorded here exists on mainnet and none of it is claimed as on-chain verification.',
    tapeouts: outcomes.map((o) => json(o)),
    sweep: sweep ? json(sweep) : null,
    determinations,
    drift: drift ? json(drift) : null,
  });
  const allOk = outcomes.every((o) => o.ok) && (!sweep || sweep.threeWayAgrees === sweep.total);
  console.log(`\nrehearsal ${allOk ? 'PASSED' : 'FAILED'} — evidence/tapeout-rehearsal.json, evidence/circuit-rehearsal.json (mode rehearsal-fork)\n`);
  process.exit(allOk ? 0 : 1);
}

async function execute(): Promise<void> {
  const pk = process.env.TAPEOUT_PRIVATE_KEY;
  if (!pk) {
    console.error('TAPEOUT_PRIVATE_KEY is not set. Nothing was done.\nRun `npm run tapeout:plan` first to see exactly what this will send.');
    process.exit(1);
  }
  const [chain, registry, flow] = await Promise.all([
    import('../chain/client.js'),
    import('../registry/rules.js'),
    import('./flow.js'),
  ]);
  const rpcUrl = process.env.X_LAYER_RPC && !chain.isLocalRpc(process.env.X_LAYER_RPC) ? process.env.X_LAYER_RPC : 'https://rpc.xlayer.tech';
  const rule = registry.getRule(value('--rule') ?? 'BISP-KAFAALAT-V2');
  const account = privateKeyToAccount(pk as Hex);
  const { publicClient, walletClient } = chain.createClients(rpcUrl, account);

  const outcome = await flow.executeTapeout({
    mode: 'mainnet',
    rpcUrl,
    account: account.address,
    signer: walletClient,
    publicClient,
    rule,
    processor: (value('--processor') ?? chain.ORDERGUARD) as Hex,
    log: (m) => console.log(`  ${m}`),
  });
  const records = readEvidence<Record<string, unknown>>('circuit-live.json').filter((r) => r.ruleId !== outcome.ruleId);
  records.push(json({
    mode: 'mainnet',
    chainId: outcome.chainId,
    ruleId: outcome.ruleId,
    processor: outcome.processor,
    circuitId: outcome.circuitId,
    netlistSha256: outcome.netlistSha256,
    mintTx: outcome.mintTx,
    tapeoutTx: outcome.tapeoutTx,
    blockHash: outcome.blockHash,
    blockNumber: outcome.blockNumber,
    account: outcome.account,
    tapedAt: outcome.tapedAt,
  }));
  writeEvidence('circuit-live.json', records);
  console.log(`\ncircuit #${outcome.circuitId} is LIVE on X Layer mainnet for ${outcome.ruleId}.`);
  console.log(`The server picks it up from evidence/circuit-live.json: FR-02 byte-compare and FR-04 corroboration now run on every determination.`);
}

if (command === 'plan') await plan();
else if (command === 'rehearse') await rehearse();
else if (command === 'execute') await execute();
else usage();
