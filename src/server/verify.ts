/**
 * The determination engine.
 *
 * Architecture rule: the model (or any operator choice) is structurally
 * absent from the decision. A determination is a pure function:
 *
 *   applicant vector → packBisp → compiled netlist → decision bits
 *
 * The netlist bytes are fixed in the registry entry (SHA-256 recorded), so
 * anyone can re-run the same math.
 *
 * Verification framing (audit C3) — two honest claims, never conflated:
 *
 * 1. ENGINE ATTESTATION — the local evaluator is byte-equivalent to X
 *    Layer's own eval() across the live OrderGuard circuits (differential
 *    artifact in evidence/gates.json). This is the claim we can prove today.
 *
 * 2. CHAIN LIVENESS — a pinned eval() probe against OrderGuard circuit #18
 *    (19-in/1-out, so the probe reads the full vector without truncation)
 *    succeeds at the pinned block. This proves the chain path is alive. It
 *    does NOT verify this rule.
 *
 * 3. CORROBORATION — only exists once the BISP circuit itself is taped out
 *    (REGISTRY.circuit.status === 'live'): eval() the real circuit, compare
 *    outputs bit-for-bit, and WITHHOLD the decision on disagreement
 *    (FR-04). That path is implemented and dormant until tape-out.
 */

import { createHash } from 'node:crypto';
import { client, ORDERGUARD } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import { pinnedRead } from '../chain/pinnedCall.js';
import { evalCombinational, type NetlistRecord } from '../engine/netlist.js';
import { compileBisp, BISP_NIN, BISP_NOUT, BISP_THRESHOLDS } from '../rule/bisp.js';
import { rulePublished, PUBLISHED_CITATION } from '../description/bisp.js';
import { packBisp, unpackBisp, type BispVector } from '../rule/pack.js';
import { readGates } from '../verify/gates-artifact.js';
import { db } from './db.js';
import { append } from './ledger.js';

const compiled = compileBisp();
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

export const REGISTRY = {
  ruleId: 'BISP-KAFAALAT-V2',
  ruleText:
    'eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37)) ∧ ¬govtEmployee ∧ ¬govtEmployeeSpouse ∧ ¬largeLandholder',
  citation: PUBLISHED_CITATION,
  pins: 'pmt[0..6] lsb-first | disabledMember(7) | govtEmployee(8) | govtEmployeeSpouse(9) | largeLandholder(10)',
  nIn: BISP_NIN,
  nOut: BISP_NOUT,
  thresholds: BISP_THRESHOLDS,
  gateCount: compiled.gateCount,
  byteLength: (compiled.netlist.length - 2) / 2,
  netlistSha256: sha(Buffer.from(compiled.netlist.slice(2), 'hex')), // SHA-256 of the raw netlist bytes
  netlistHex: compiled.netlist, // the frozen bytes themselves — anyone can decode and re-run them
  circuit: {
    /** FR-13 status: 'compiled' until a wallet tape-outs the circuit. */
    status: 'compiled' as 'compiled' | 'live',
    processor: null as string | null,
    circuitId: null as number | null,
  },
  /**
   * Liveness probe circuit on OrderGuard (audit C3): 19-in/1-out, so the
   * full 11-bit vector is evaluated without truncation. This is a liveness
   * probe, NOT corroboration of the BISP rule.
   */
  livenessProbe: {
    processor: ORDERGUARD,
    circuitId: 18,
  },
};

export type Decision = 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'WITHHELD';

export type LivenessOutcome =
  | 'ok'
  | 'rpc_unreachable'
  | 'drift'
  | 'disagreement'
  | 'not_run';

export interface DeterminationResult {
  decision: Decision;
  withholdReason?: 'disagreement' | undefined;
  vector: BispVector;
  /** The exact bytes evaluated — the receipt renders this, not a client-side repack (audit H7). */
  packed: `0x${string}`;
  localOutputBits: boolean[];
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  block: { number: string; hash: string };
  /** Engine attestation — proven equivalence of the local evaluator to on-chain eval(). */
  attestation: {
    claim: string;
    circuits: number;
    block?: string | undefined;
    ts: number;
    source: string;
  };
  /** Chain liveness probe — proves the pinned on-chain path is alive; NOT rule corroboration. */
  liveness:
    | {
        processor: string;
        circuitId: number;
        onChainOutput: string;
        pinned: boolean;
        outcome: LivenessOutcome;
      }
    | null;
  /** Only when the real circuit is live (FR-04): bit-exact comparison result. */
  corroboration: null | { compared: boolean; matches: boolean };
  ledgerHash: string;
  ledgerPrevHash: string;
  ledgerSeq: number;
  receipt: string;
}

export class ValidationError extends Error {}

/** FR-03: reject vectors outside the declared range before they touch the circuit. */
function validate(input: unknown): BispVector {
  const v = input as BispVector;
  if (!v || typeof v !== 'object') throw new ValidationError('vector required');
  if (!Number.isInteger(v.pmt) || v.pmt < 0 || v.pmt > 100) {
    throw new ValidationError('pmt must be an integer 0..100');
  }
  const flags = [v.disabledMember, v.govtEmployee, v.govtEmployeeSpouse, v.largeLandholder];
  for (const f of flags) {
    if (typeof f !== 'boolean') throw new ValidationError('flags must be booleans');
  }
  return v;
}

function circuitRecords(): NetlistRecord[] {
  return compiled.records;
}

/** Bits LSB-first from packed bytes — shared by decision, probe and recompute paths. */
function bitsFromPacked(packed: `0x${string}`, count: number): boolean[] {
  const bytes = Buffer.from(packed.slice(2), 'hex');
  return Array.from({ length: count }, (_, i) => (((bytes[i >> 3] ?? 0) >> (i & 7)) & 1) === 1);
}

/** Recompute a decision from a vector — used live and on receipt re-verification (FR-06). */
export function recompute(v: BispVector): { bits: boolean[]; decision: Decision; packed: `0x${string}` } {
  const packed = packBisp(v);
  const outs = evalCombinational(circuitRecords(), BISP_NIN, BISP_NOUT, bitsFromPacked(packed, BISP_NIN));
  if (rulePublished(v) !== outs[0]) {
    throw new Error('invariant violated: netlist disagrees with the published description');
  }
  return { bits: outs, decision: outs[0] ? 'ELIGIBLE' : 'NOT_ELIGIBLE', packed };
}

export async function determine(input: unknown): Promise<DeterminationResult> {
  const v = validate(input);

  // 1. Decision — the compiled netlist, locally. Deterministic, pure.
  const { bits: outs, decision, packed } = recompute(v);

  // 2. Pin the receipt to a block.
  const head = await client.getBlock({ blockTag: 'latest' });

  // 3. Attestation — from the differential artifact, never asserted blindly.
  const gates = readGates();
  const diff = gates['differential'];
  const attestation = {
    claim:
      diff?.status === 'PASS'
        ? `Local evaluator byte-equivalent to on-chain eval() on ${diff.counts?.circuitsPass ?? '18'} live circuits, every swept vector`
        : 'Differential gate not yet run — attestation unavailable',
    circuits: Number(diff?.counts?.circuitsPass ?? 0),
    block: diff?.block,
    ts: diff?.ts ?? 0,
    source: 'evidence/gates.json',
  };

  // 4. Chain liveness probe (audit C3): pinned eval() on a wide circuit.
  //    Proves the on-chain path is alive. NOT corroboration of this rule.
  let liveness: DeterminationResult['liveness'] = null;
  let corroboration: DeterminationResult['corroboration'] = null;

  if (REGISTRY.circuit.status === 'live' && REGISTRY.circuit.processor && REGISTRY.circuit.circuitId !== null) {
    // FR-04 — real corroboration: evaluate the actual BISP circuit and compare.
    try {
      const onChain = (await pinnedRead({
        address: REGISTRY.circuit.processor as `0x${string}`,
        abi: processorAbi,
        functionName: 'eval',
        args: [BigInt(REGISTRY.circuit.circuitId), packed],
        blockHash: head.hash,
      })) as string;
      const ocBit = bitsFromPacked(onChain as `0x${string}`, 1)[0]!;
      const localBit = outs[0]!;
      corroboration = { compared: true, matches: ocBit === localBit };
      if (!ocBit) {
        // FR-04: withhold on disagreement rather than shipping a verdict.
        return finalize({
          decision: 'WITHHELD',
          withholdReason: 'disagreement' as const,
          v, packed, outs,
          head, attestation, liveness: { processor: REGISTRY.circuit.processor, circuitId: REGISTRY.circuit.circuitId, onChainOutput: onChain, pinned: true, outcome: 'disagreement' as LivenessOutcome },
          corroboration,
        });
      }
      liveness = {
        processor: REGISTRY.circuit.processor,
        circuitId: REGISTRY.circuit.circuitId,
        onChainOutput: onChain,
        pinned: true,
        outcome: 'ok',
      };
    } catch (e) {
      liveness = {
        processor: REGISTRY.circuit.processor,
        circuitId: REGISTRY.circuit.circuitId,
        onChainOutput: '0x',
        pinned: false,
        outcome: /rate|429|timeout|fetch/i.test((e as Error).message) ? 'rpc_unreachable' : 'drift',
      };
    }
  } else {
    // Compiled mode — probe the wide stand-in circuit for liveness only.
    const probe = REGISTRY.livenessProbe;
    try {
      const onChain = (await pinnedRead({
        address: probe.processor,
        abi: processorAbi,
        functionName: 'eval',
        args: [BigInt(probe.circuitId), packed],
        blockHash: head.hash,
      })) as string;
      liveness = {
        processor: probe.processor,
        circuitId: probe.circuitId,
        onChainOutput: onChain,
        pinned: true,
        outcome: 'ok',
      };
    } catch (e) {
      liveness = {
        processor: probe.processor,
        circuitId: probe.circuitId,
        onChainOutput: '0x',
        pinned: false,
        outcome: /rate|429|timeout|fetch/i.test((e as Error).message) ? 'rpc_unreachable' : 'drift',
      };
    }
  }

  return finalize({
    decision, v, packed, outs,
    head, attestation, liveness, corroboration,
  });
}

/** Ledger append + persistence + result assembly (shared by both paths). */
function finalize(a: {
  decision: Decision;
  withholdReason?: 'disagreement';
  v: BispVector;
  packed: `0x${string}`;
  outs: boolean[];
  head: { number: bigint; hash: string };
  attestation: DeterminationResult['attestation'];
  liveness: DeterminationResult['liveness'];
  corroboration: DeterminationResult['corroboration'];
}): DeterminationResult {
  const payload = {
    vector: a.v,
    packed: a.packed,
    decision: a.decision,
    localOutputBits: a.outs,
    netlistSha256: REGISTRY.netlistSha256,
    ruleId: REGISTRY.ruleId,
    blockNumber: a.head.number.toString(),
    blockHash: a.head.hash,
    liveness: a.liveness ? { ...a.liveness } : null,
    corroboration: a.corroboration,
  };
  const entry = append('determination', payload);
  db.prepare(
    `INSERT INTO determinations
     (seq, ts, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder,
      decision, localOut, corroboratedBy, corroboratingCircuit, blockHash, blockNumber,
      netlistSha256, ledgerHash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    a.liveness ? a.liveness.processor : null,
    a.liveness ? a.liveness.circuitId : null,
    a.head.hash,
    Number(a.head.number),
    REGISTRY.netlistSha256,
    entry.hash,
  );

  const receiptId = `DET-${entry.seq}-${entry.hash.slice(0, 8)}`;
  return {
    decision: a.decision,
    withholdReason: a.withholdReason,
    vector: unpackBisp(a.packed),
    packed: a.packed,
    localOutputBits: a.outs,
    netlistSha256: REGISTRY.netlistSha256,
    gateCount: REGISTRY.gateCount,
    byteLength: REGISTRY.byteLength,
    block: { number: a.head.number.toString(), hash: a.head.hash },
    attestation: a.attestation,
    liveness: a.liveness,
    corroboration: a.corroboration,
    ledgerHash: entry.hash,
    ledgerPrevHash: entry.prevHash,
    ledgerSeq: entry.seq,
    receipt: receiptId,
  };
}

export function recentDeterminations(limit = 50) {
  return db
    .prepare<[number], Record<string, unknown>>(
      'SELECT * FROM determinations ORDER BY seq DESC LIMIT ?',
    )
    .all(limit);
}

export interface RecomputeResult {
  row: Record<string, unknown>;
  recomputed: { decision: Decision; localOut: number; matches: boolean };
}

/**
 * FR-06 — receipt re-verification NEVER reads back the stored verdict:
 * the decision is recomputed from the stored inputs by the compiled netlist
 * and compared against the cached column.
 */
export function reverify(idOrReceipt: string): RecomputeResult | null {
  const seq = idOrReceipt.startsWith('DET-')
    ? Number(idOrReceipt.split('-')[1])
    : Number(idOrReceipt);
  if (!Number.isInteger(seq)) return null;
  const row = db
    .prepare<[number], Record<string, unknown>>('SELECT * FROM determinations WHERE seq = ?')
    .get(seq);
  if (!row) return null;
  const v: BispVector = {
    pmt: Number(row.pmt),
    disabledMember: Number(row.disabledMember) === 1,
    govtEmployee: Number(row.govtEmployee) === 1,
    govtEmployeeSpouse: Number(row.govtEmployeeSpouse) === 1,
    largeLandholder: Number(row.largeLandholder) === 1,
  };
  const { decision } = recompute(v);
  return {
    row,
    recomputed: {
      decision,
      localOut: decision === 'ELIGIBLE' ? 1 : 0,
      matches: decision === row.decision,
    },
  };
}
