/**
 * The determination engine.
 *
 * Architecture rule: the model (or any operator choice) is structurally
 * absent from the decision. A determination is a pure function:
 *
 *   applicant vector → packed bits → compiled netlist → decision bit
 *
 * The netlist bytes are fixed per rule version (SHA-256 in the registry), so
 * anyone can re-run the same math.
 *
 * What backs a determination depends on whether that rule version is live:
 *
 * COMPILED (no circuit on chain yet) — claimed, never overstated:
 *   1. the local decision, cross-checked against the rule's independent
 *      description on every call;
 *   2. ENGINE ATTESTATION — the local evaluator's byte-equivalence with X
 *      Layer's own eval() across live circuits (evidence/gates.json);
 *   3. CHAIN LIVENESS — a pinned eval() probe showing the on-chain path is
 *      alive. It is NOT a check of this rule and is labelled so.
 *
 * LIVE (the circuit is taped out):
 *   FR-02  the on-chain netlist is read back and byte-compared with the
 *          compiled artifact before any determination (src/registry/fr02.ts);
 *   FR-04  the circuit itself is evaluated on chain at the pinned block and
 *          compared bit-for-bit with the local result.
 *   A determination is WITHHELD when either check fails, and none is issued
 *   at all when the chain cannot be reached — a live rule is never decided
 *          without corroboration.
 */
import type { PublicClient } from 'viem';
import { ExecutionRevertedError } from 'viem';
import { ORDERGUARD, client } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import { pinnedRead } from '../chain/pinnedCall.js';
import { evalCombinational, traceCombinational, type NetlistTrace } from '../engine/netlist.js';
import { PUBLISHED_RULE_ID, UnknownRuleError, getRule, type CompiledRule, type RuleLabel } from '../registry/rules.js';
import { ensureNetlistVerified, type Fr02State } from '../registry/fr02.js';
import { packBisp, unpackBisp, type BispVector } from '../rule/pack.js';
import { bitsFromPacked } from '../rule/space.js';
import { readGates } from '../verify/gates-artifact.js';
import { db } from './db.js';
import { append } from './ledger.js';

/**
 * Liveness probe (compiled mode only): OrderGuard circuit #18 is 19-in/1-out,
 * so the full 11-bit vector is read without truncation. The probe shows the
 * pinned on-chain path is alive. It is not corroboration of any rule here.
 */
export const LIVENESS_PROBE = { processor: ORDERGUARD, circuitId: 18, nIn: 19 } as const;

export type Decision = 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'WITHHELD';
export type Verdict = Exclude<Decision, 'WITHHELD'>;
export type WithholdReason = 'disagreement' | 'netlist_mismatch';
export type LivenessOutcome = 'ok' | 'rpc_unreachable' | 'probe_reverted';

export interface EngineAttestation {
  claim: string;
  circuits: number;
  block: string | null;
  ts: number | null;
  source: string;
}

export interface DeterminationResult {
  decision: Decision;
  withholdReason: WithholdReason | null;
  rule: { ruleId: string; label: RuleLabel; title: string };
  vector: BispVector;
  /** The exact bytes evaluated — the receipt renders this, never a client-side repack */
  packed: `0x${string}`;
  /** What the compiled netlist said, regardless of withholding */
  localDecision: Verdict;
  localOutputBits: boolean[];
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  block: { number: string; hash: string };
  attestation: EngineAttestation;
  /** Compiled mode: the on-chain path is alive. NOT a check of this rule. */
  liveness: {
    processor: string;
    circuitId: number;
    /** the probe circuit's input width — wide enough that nothing is truncated */
    nIn: number;
    onChainOutput: string;
    outcome: LivenessOutcome;
  } | null;
  /** Live mode: the byte-comparison that ran before the decision */
  fr02: Fr02State | null;
  /** Live mode: the circuit itself, evaluated on chain and compared */
  corroboration: {
    compared: true;
    matches: boolean;
    onChainOutput: string;
    blockHash: string;
  } | null;
  ledgerHash: string;
  ledgerPrevHash: string;
  ledgerSeq: number;
  receipt: string;
}

export class ValidationError extends Error {}
export class CorroborationUnavailableError extends Error {}

/** Engine attestation is read from the gate artifact — never asserted blindly. */
export function engineAttestation(): EngineAttestation {
  const diff = readGates()['differential'];
  const pass = diff?.status === 'PASS';
  const circuits = Number(diff?.counts?.circuitsPass ?? 0);
  return {
    claim: pass
      ? `Local evaluator byte-equivalent to on-chain eval() on ${circuits} live circuits, every swept vector`
      : 'The differential gate has not passed on this install — attestation unavailable',
    circuits,
    block: diff?.block ?? null,
    ts: diff?.ts ?? null,
    source: 'evidence/gates.json',
  };
}

/** FR-03: reject vectors outside the declared range before they touch the circuit. */
export function validate(input: unknown): BispVector {
  if (!input || typeof input !== 'object') throw new ValidationError('vector required');
  const v = input as Record<string, unknown>;
  if (typeof v.pmt !== 'number' || !Number.isInteger(v.pmt) || v.pmt < 0 || v.pmt > 100) {
    throw new ValidationError('pmt must be an integer 0..100');
  }
  const flags = ['disabledMember', 'govtEmployee', 'govtEmployeeSpouse', 'largeLandholder'] as const;
  for (const f of flags) {
    if (typeof v[f] !== 'boolean') throw new ValidationError(`${f} must be a boolean`);
  }
  if (v.ruleId !== undefined && typeof v.ruleId !== 'string') throw new ValidationError('ruleId must be a string');
  return {
    pmt: v.pmt,
    disabledMember: v.disabledMember as boolean,
    govtEmployee: v.govtEmployee as boolean,
    govtEmployeeSpouse: v.govtEmployeeSpouse as boolean,
    largeLandholder: v.largeLandholder as boolean,
  };
}

/** Which rule version a request is for. */
function resolveRule(input: unknown): CompiledRule {
  const ruleId = (input as { ruleId?: unknown }).ruleId;
  try {
    return getRule(typeof ruleId === 'string' && ruleId ? ruleId : PUBLISHED_RULE_ID);
  } catch (e) {
    if (e instanceof UnknownRuleError) throw new ValidationError(e.message);
    throw e;
  }
}

export interface TraceResult {
  ruleId: string;
  label: RuleLabel;
  packed: `0x${string}`;
  inputs: { pin: number; name: string; bit: boolean; unsourced: boolean }[];
  gates: NetlistTrace['gates'];
  output: boolean;
  decision: Verdict;
}

/**
 * The value at every gate for a vector — the same single run that decides
 * (see traceCombinational). Reads nothing and writes nothing: no chain, no
 * ledger. A vector the rule would reject is rejected here too.
 */
export function traceRule(input: unknown): TraceResult {
  const v = validate(input);
  const rule = resolveRule(input);
  const packed = packBisp(v);
  const t = traceCombinational(rule.records, rule.nIn, rule.nOut, bitsFromPacked(packed, rule.nIn));
  if (rule.describe(v) !== t.outputs[0]) {
    throw new Error(`invariant violated: ${rule.ruleId} netlist disagrees with its description`);
  }
  const unsourced = new Set(rule.unsourcedPins);
  return {
    ruleId: rule.ruleId,
    label: rule.label,
    packed,
    inputs: t.inputBits.map((bit, pin) => ({ pin, name: rule.pinNames[pin] ?? `pin ${pin}`, bit, unsourced: unsourced.has(pin) })),
    gates: t.gates,
    output: t.outputs[0]!,
    decision: t.outputs[0] ? 'ELIGIBLE' : 'NOT_ELIGIBLE',
  };
}

/**
 * Recompute a decision from a vector — used live and on receipt
 * re-verification (FR-06). Pure: no chain access. The netlist's answer is
 * checked against the rule's independent description on every call.
 */
export function recompute(rule: CompiledRule, v: BispVector): { bits: boolean[]; decision: Verdict; packed: `0x${string}` } {
  const packed = packBisp(v);
  const bits = evalCombinational(rule.records, rule.nIn, rule.nOut, bitsFromPacked(packed, rule.nIn));
  if (rule.describe(v) !== bits[0]) {
    throw new Error(`invariant violated: ${rule.ruleId} netlist disagrees with its description`);
  }
  return { bits, decision: bits[0] ? 'ELIGIBLE' : 'NOT_ELIGIBLE', packed };
}

/** Did this call fail because the CONTRACT refused, rather than the node? */
function isRevert(err: unknown): boolean {
  if (err instanceof ExecutionRevertedError) return true;
  const walk = (err as { walk?: unknown } | null)?.walk;
  if (typeof walk !== 'function') return false;
  const found = (walk as (fn: (e: unknown) => boolean) => unknown).call(err, (e) => e instanceof ExecutionRevertedError);
  return found !== null && found !== undefined;
}

async function probeLiveness(c: PublicClient, packed: `0x${string}`, blockHash: `0x${string}`): Promise<NonNullable<DeterminationResult['liveness']>> {
  const base = { processor: LIVENESS_PROBE.processor, circuitId: LIVENESS_PROBE.circuitId, nIn: LIVENESS_PROBE.nIn };
  try {
    const onChainOutput = (await pinnedRead({
      client: c,
      address: LIVENESS_PROBE.processor,
      abi: processorAbi,
      functionName: 'eval',
      args: [BigInt(LIVENESS_PROBE.circuitId), packed],
      blockHash,
    })) as string;
    return { ...base, onChainOutput, outcome: 'ok' };
  } catch (e) {
    return { ...base, onChainOutput: '0x', outcome: isRevert(e) ? 'probe_reverted' : 'rpc_unreachable' };
  }
}

interface FinalizeInput {
  decision: Decision;
  withholdReason: WithholdReason | null;
  rule: CompiledRule;
  v: BispVector;
  packed: `0x${string}`;
  outs: boolean[];
  head: { number: bigint; hash: string };
  attestation: EngineAttestation;
  liveness: DeterminationResult['liveness'];
  fr02: Fr02State | null;
  corroboration: DeterminationResult['corroboration'];
}

/** Ledger append + persistence + result assembly (shared by every path). */
function finalize(a: FinalizeInput): DeterminationResult {
  const { rule } = a;
  const payload = {
    ruleId: rule.ruleId,
    ruleLabel: rule.label,
    vector: a.v,
    packed: a.packed,
    decision: a.decision,
    withholdReason: a.withholdReason,
    localDecision: a.outs[0] ? 'ELIGIBLE' : 'NOT_ELIGIBLE',
    localOutputBits: a.outs,
    netlistSha256: rule.netlistSha256,
    blockNumber: a.head.number.toString(),
    blockHash: a.head.hash,
    liveness: a.liveness,
    fr02: a.fr02,
    corroboration: a.corroboration,
  };
  const entry = append('determination', payload);
  db.prepare(
    `INSERT INTO determinations
     (seq, ts, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder,
      decision, localOut, corroboratedBy, corroboratingCircuit, blockHash, blockNumber,
      netlistSha256, ledgerHash, ruleId, withholdReason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.seq,
    entry.ts,
    a.v.pmt,
    a.v.disabledMember ? 1 : 0,
    a.v.govtEmployee ? 1 : 0,
    a.v.govtEmployeeSpouse ? 1 : 0,
    a.v.largeLandholder ? 1 : 0,
    a.decision,
    a.outs[0] ? 1 : 0,
    a.corroboration ? rule.circuit.processor : a.liveness ? a.liveness.processor : null,
    a.corroboration ? rule.circuit.circuitId : a.liveness ? a.liveness.circuitId : null,
    a.head.hash,
    Number(a.head.number),
    rule.netlistSha256,
    entry.hash,
    rule.ruleId,
    a.withholdReason,
  );

  return {
    decision: a.decision,
    withholdReason: a.withholdReason,
    rule: { ruleId: rule.ruleId, label: rule.label, title: rule.version.title },
    vector: unpackBisp(a.packed),
    packed: a.packed,
    localDecision: a.outs[0] ? 'ELIGIBLE' : 'NOT_ELIGIBLE',
    localOutputBits: a.outs,
    netlistSha256: rule.netlistSha256,
    gateCount: rule.gateCount,
    byteLength: rule.byteLength,
    block: { number: a.head.number.toString(), hash: a.head.hash },
    attestation: a.attestation,
    liveness: a.liveness,
    fr02: a.fr02,
    corroboration: a.corroboration,
    ledgerHash: entry.hash,
    ledgerPrevHash: entry.prevHash,
    ledgerSeq: entry.seq,
    receipt: `DET-${entry.seq}-${entry.hash.slice(0, 8)}`,
  };
}

export async function determine(input: unknown, opts: { client?: PublicClient } = {}): Promise<DeterminationResult> {
  const v = validate(input);
  const rule = resolveRule(input);

  // 1. Decision — the compiled netlist, locally. Deterministic, pure.
  const { bits: outs, decision, packed } = recompute(rule, v);

  // 2. Pin the receipt to a block.
  const c = opts.client ?? client;
  const head = await c.getBlock({ blockTag: 'latest' });

  // 3. Attestation — from the differential artifact, never asserted blindly.
  const attestation = engineAttestation();

  const live = rule.circuit.status === 'live' && rule.circuit.processor !== null && rule.circuit.circuitId !== null;

  if (live) {
    // ---- LIVE RULE: FR-02, then FR-04. No corroboration, no determination. ----
    const fr02 = await ensureNetlistVerified(rule, { client: c });
    if (fr02.status === 'mismatch') {
      return finalize({ decision: 'WITHHELD', withholdReason: 'netlist_mismatch', rule, v, packed, outs, head, attestation, liveness: null, fr02, corroboration: null });
    }
    if (fr02.status !== 'verified') {
      throw new CorroborationUnavailableError('the live circuit could not be byte-checked right now — no determination issued');
    }
    let onChain: string;
    try {
      onChain = (await pinnedRead({
        client: c,
        address: rule.circuit.processor as `0x${string}`,
        abi: processorAbi,
        functionName: 'eval',
        args: [BigInt(rule.circuit.circuitId as number), packed],
        blockHash: head.hash,
      })) as string;
    } catch {
      throw new CorroborationUnavailableError('the live circuit could not be evaluated on chain right now — no determination issued');
    }
    const chainBits = bitsFromPacked(onChain as `0x${string}`, rule.nOut);
    const matches = chainBits.length === outs.length && chainBits.every((bit, i) => bit === outs[i]);
    const corroboration = { compared: true as const, matches, onChainOutput: onChain, blockHash: head.hash };
    if (!matches) {
      return finalize({ decision: 'WITHHELD', withholdReason: 'disagreement', rule, v, packed, outs, head, attestation, liveness: null, fr02, corroboration });
    }
    return finalize({ decision, withholdReason: null, rule, v, packed, outs, head, attestation, liveness: null, fr02, corroboration });
  }

  // ---- COMPILED RULE: local decision + engine attestation + liveness probe. ----
  const liveness = await probeLiveness(c, packed, head.hash);
  return finalize({ decision, withholdReason: null, rule, v, packed, outs, head, attestation, liveness, fr02: null, corroboration: null });
}

export function recentDeterminations(limit = 50): Record<string, unknown>[] {
  return db.prepare<[number], Record<string, unknown>>('SELECT * FROM determinations ORDER BY seq DESC LIMIT ?').all(limit);
}

export interface RecomputeResult {
  row: Record<string, unknown>;
  ruleId: string;
  label: RuleLabel;
  withheld: boolean;
  withholdReason: WithholdReason | null;
  /** matches is null when no verdict was recorded (an offline-seeded vector) */
  recomputed: { decision: Verdict; localOut: number; matches: boolean | null };
  /**
   * The receipt as recorded, with its decision recomputed from the stored
   * inputs right now. Null only for a vector seeded while the chain was
   * unreachable, which has no recorded verdict to replay — those are
   * determined live instead.
   */
  replay: ReplayResult | null;
}

export interface ReplayResult extends Omit<DeterminationResult, 'receipt'> {
  receipt: string;
  /** recomputed from the stored inputs — nothing was issued and nothing appended */
  replayed: true;
  /** does the recorded verdict still recompute from its own inputs? */
  reproduced: boolean;
  recordedAt: number;
}

/**
 * Rebuild a receipt from the record, recomputing the decision as it goes.
 *
 * A permalink used to re-POST /api/verify, which issued a NEW determination
 * and appended a NEW ledger entry every time anyone opened a shared link —
 * so the integrity artifact filled with duplicates of whatever got shared
 * most, and a receipt was never the same twice. The ledger entry's payload is
 * the authoritative record of what ran, so the receipt is served from that,
 * with the verdict recomputed now and compared.
 */
function replayFrom(row: Record<string, unknown>, rule: CompiledRule, recomputed: RecomputeResult['recomputed']): ReplayResult | null {
  const seq = Number(row.seq);
  const led = db
    .prepare<[number], { kind: string; payload: string; prevHash: string; hash: string; ts: number }>(
      'SELECT kind, payload, prevHash, hash, ts FROM ledger WHERE seq = ?',
    )
    .get(seq);
  // Only a real determination can be replayed: an offline seed recorded no
  // verdict, and inventing one here is the one thing this must never do.
  if (!led || led.kind !== 'determination') return null;
  const p = JSON.parse(led.payload) as Record<string, unknown>;
  const v: BispVector = {
    pmt: Number(row.pmt),
    disabledMember: Number(row.disabledMember) === 1,
    govtEmployee: Number(row.govtEmployee) === 1,
    govtEmployeeSpouse: Number(row.govtEmployeeSpouse) === 1,
    largeLandholder: Number(row.largeLandholder) === 1,
  };
  const packed = packBisp(v);
  const storedDecision = String(row.decision) as Decision;
  return {
    decision: storedDecision,
    withholdReason: (row.withholdReason as WithholdReason | null) ?? null,
    rule: { ruleId: rule.ruleId, label: rule.label, title: rule.version.title },
    vector: unpackBisp(packed),
    packed,
    localDecision: recomputed.decision,
    localOutputBits: Array.isArray(p.localOutputBits) ? (p.localOutputBits as boolean[]) : [recomputed.localOut === 1],
    netlistSha256: String(row.netlistSha256 ?? rule.netlistSha256),
    gateCount: rule.gateCount,
    byteLength: rule.byteLength,
    block: { number: String(row.blockNumber ?? p.blockNumber ?? '0'), hash: String(row.blockHash ?? p.blockHash ?? '') },
    // The engine attestation is a live claim about the evaluator, not about
    // this determination, so it is read fresh rather than frozen into the row.
    attestation: engineAttestation(),
    liveness: (p.liveness as DeterminationResult['liveness']) ?? null,
    fr02: (p.fr02 as Fr02State | null) ?? null,
    corroboration: (p.corroboration as DeterminationResult['corroboration']) ?? null,
    ledgerHash: led.hash,
    ledgerPrevHash: led.prevHash,
    ledgerSeq: seq,
    receipt: `DET-${seq}-${led.hash.slice(0, 8)}`,
    replayed: true,
    reproduced: recomputed.matches === true,
    recordedAt: led.ts,
  };
}

/**
 * FR-06 — receipt re-verification NEVER reads back the stored verdict.
 * The decision is recomputed from the stored inputs, by the rule version
 * recorded on the row, and compared with what was recorded at the time.
 * For a withheld determination what must still hold is the local result it
 * was withheld from.
 */
export function reverify(idOrReceipt: string): RecomputeResult | null {
  const receipt = /^DET-(\d+)-([0-9a-f]{8})$/.exec(idOrReceipt);
  const seq = receipt ? Number(receipt[1]) : Number(idOrReceipt);
  if (!Number.isInteger(seq) || seq < 1) return null;
  const row = db.prepare<[number], Record<string, unknown>>('SELECT * FROM determinations WHERE seq = ?').get(seq);
  if (!row) return null;
  // A receipt carries the first 8 hex of its ledger hash. Check it, so the id
  // authenticates itself instead of merely looking as though it does.
  if (receipt && String(row.ledgerHash ?? '').slice(0, 8) !== receipt[2]) return null;
  const rule = getRule(String(row.ruleId ?? PUBLISHED_RULE_ID));
  const v: BispVector = {
    pmt: Number(row.pmt),
    disabledMember: Number(row.disabledMember) === 1,
    govtEmployee: Number(row.govtEmployee) === 1,
    govtEmployeeSpouse: Number(row.govtEmployeeSpouse) === 1,
    largeLandholder: Number(row.largeLandholder) === 1,
  };
  const { decision } = recompute(rule, v);
  const stored = String(row.decision);
  const withheld = stored === 'WITHHELD';
  const localOut = decision === 'ELIGIBLE' ? 1 : 0;
  const noVerdict = stored === 'SEEDED_OFFLINE';
  const recomputed = {
    decision,
    localOut,
    matches: noVerdict ? null : withheld ? localOut === Number(row.localOut) : decision === stored,
  };
  return {
    row,
    ruleId: rule.ruleId,
    label: rule.label,
    withheld,
    withholdReason: withheld ? ((row.withholdReason as WithholdReason | null) ?? 'disagreement') : null,
    recomputed,
    replay: noVerdict ? null : replayFrom(row, rule, recomputed),
  };
}
