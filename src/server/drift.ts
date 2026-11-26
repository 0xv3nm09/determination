/**
 * Policy drift — who moves when the cut-off moves (Addition 2).
 *
 * The PMT cut-off is a budget decision, not a constant of nature. When it
 * moves, households move with it. Because the rule's input space is small
 * enough to enumerate (1,616 valid profiles), the set of households that
 * cross the line between two versions of the rule can be computed EXACTLY —
 * not estimated.
 *
 * Both versions are compiled circuits. Each is checked against its own
 * independent description on every vector before it is used, so a broken
 * compiler at either cut-off cannot silently produce a drift finding.
 *
 * Labelling is strict: the PUBLISHED version is BISP's rule. Every other
 * version is a HYPOTHETICAL compiled by this registry — a what-if, never
 * presented as BISP policy.
 *
 * When both versions are taped out, the moved profiles can additionally be
 * proven on chain: each one evaluated on both circuits at one pinned block.
 */
import type { PublicClient } from 'viem';
import { client, isLocalRpc, PRIMARY_RPC } from '../chain/client.js';
import { evalVectorsOnChain } from '../chain/onchainEval.js';
import { evalCombinational } from '../engine/netlist.js';
import { UnknownRuleError, getRule, type CompiledRule, type RuleLabel } from '../registry/rules.js';
import { allValidVectors, bitsFromPacked } from '../rule/space.js';

export interface RuleView {
  ruleId: string;
  label: RuleLabel;
  title: string;
  citation: string | null;
  thresholds: { standard: number; pwd: number };
  ruleText: string;
  gateCount: number;
  byteLength: number;
  netlistSha256: string;
  circuit: { status: 'compiled' | 'live'; processor: string | null; circuitId: number | null };
}

export interface MovedProfile {
  pmt: number;
  disabledMember: number;
  govtEmployee: number;
  govtEmployeeSpouse: number;
  largeLandholder: number;
  vecHex: string;
  fromOut: 0 | 1;
  toOut: 0 | 1;
  /** On-chain answers, when both versions are live and the chain leg ran */
  fromChain: 0 | 1 | null;
  toChain: 0 | 1 | null;
}

export interface DriftResult {
  from: RuleView;
  to: RuleView;
  total: number;
  /** eligible under `to` but not under `from` */
  gained: number;
  /** eligible under `from` but not under `to` */
  lost: number;
  unchanged: number;
  moved: MovedProfile[];
  chain: {
    attempted: boolean;
    node: 'none' | 'xlayer' | 'fork-rehearsal';
    blockHash: string | null;
    blockNumber: string | null;
    /** profiles where both circuits answered and both match the local engine */
    proven: number;
  };
  computedAt: number;
}

function view(rule: CompiledRule): RuleView {
  return {
    ruleId: rule.ruleId,
    label: rule.label,
    title: rule.version.title,
    citation: rule.version.citation,
    thresholds: { ...rule.version.thresholds },
    ruleText: rule.ruleText,
    gateCount: rule.gateCount,
    byteLength: rule.byteLength,
    netlistSha256: rule.netlistSha256,
    circuit: { status: rule.circuit.status, processor: rule.circuit.processor, circuitId: rule.circuit.circuitId },
  };
}

function outputsOf(rule: CompiledRule, vectors: ReturnType<typeof allValidVectors>): number[] {
  return vectors.map((x) => {
    const out = evalCombinational(rule.records, rule.nIn, rule.nOut, bitsFromPacked(x.vecHex, rule.nIn))[0]!;
    if (rule.describe(x.v) !== out) {
      throw new Error(`${rule.ruleId}: netlist disagrees with its description on pmt=${x.v.pmt} — not usable for drift`);
    }
    return out ? 1 : 0;
  });
}

const live = (rule: CompiledRule): rule is CompiledRule & {
  circuit: CompiledRule['circuit'] & { status: 'live'; processor: `0x${string}`; circuitId: number };
} => rule.circuit.status === 'live' && rule.circuit.processor !== null && rule.circuit.circuitId !== null;

export async function computeDrift(
  fromId: string,
  toId: string,
  opts: { onChain?: boolean; client?: PublicClient } = {},
): Promise<DriftResult> {
  const from = getRule(fromId);
  const to = getRule(toId);
  const vectors = allValidVectors();
  const fromOut = outputsOf(from, vectors);
  const toOut = outputsOf(to, vectors);

  const moved: MovedProfile[] = [];
  let gained = 0;
  let lost = 0;
  vectors.forEach((x, i) => {
    const a = fromOut[i]!;
    const b = toOut[i]!;
    if (a === b) return;
    if (b === 1) gained++;
    else lost++;
    moved.push({
      pmt: x.v.pmt,
      disabledMember: x.v.disabledMember ? 1 : 0,
      govtEmployee: x.v.govtEmployee ? 1 : 0,
      govtEmployeeSpouse: x.v.govtEmployeeSpouse ? 1 : 0,
      largeLandholder: x.v.largeLandholder ? 1 : 0,
      vecHex: x.vecHex,
      fromOut: a === 1 ? 1 : 0,
      toOut: b === 1 ? 1 : 0,
      fromChain: null,
      toChain: null,
    });
  });

  const result: DriftResult = {
    from: view(from),
    to: view(to),
    total: vectors.length,
    gained,
    lost,
    unchanged: vectors.length - moved.length,
    moved,
    chain: { attempted: false, node: 'none', blockHash: null, blockNumber: null, proven: 0 },
    computedAt: Date.now(),
  };
  if (!opts.onChain || moved.length === 0 || !live(from) || !live(to)) return result;

  // Chain proof: every moved profile on BOTH circuits, at one pinned block.
  const chainClient = opts.client ?? client;
  const vecs = moved.map((m) => m.vecHex as `0x${string}`);
  const fromProc = from.circuit.processor as `0x${string}`;
  const toProc = to.circuit.processor as `0x${string}`;
  const a = await evalVectorsOnChain({ client: chainClient, processor: fromProc, circuitId: from.circuit.circuitId as number, vectors: vecs });
  const b = await evalVectorsOnChain({
    client: chainClient,
    processor: toProc,
    circuitId: to.circuit.circuitId as number,
    vectors: vecs,
    blockHash: a.blockHash,
  });
  let proven = 0;
  moved.forEach((m, i) => {
    const ca = a.outputs[i];
    const cb = b.outputs[i];
    m.fromChain = ca == null ? null : bitsFromPacked(ca, from.nOut)[0] ? 1 : 0;
    m.toChain = cb == null ? null : bitsFromPacked(cb, to.nOut)[0] ? 1 : 0;
    if (m.fromChain === m.fromOut && m.toChain === m.toOut) proven++;
  });
  result.chain = {
    attempted: true,
    node: isLocalRpc(PRIMARY_RPC) ? 'fork-rehearsal' : 'xlayer',
    blockHash: a.blockHash,
    blockNumber: a.blockNumber,
    proven,
  };
  return result;
}

export function driftCsv(d: DriftResult): string {
  const header = 'move,pmt,disabledMember,govtEmployee,govtEmployeeSpouse,largeLandholder,vecHex,fromOut,toOut,fromChain,toChain';
  const lines = d.moved.map((m) =>
    [
      m.toOut === 1 ? 'gained' : 'lost',
      m.pmt,
      m.disabledMember,
      m.govtEmployee,
      m.govtEmployeeSpouse,
      m.largeLandholder,
      m.vecHex,
      m.fromOut,
      m.toOut,
      m.fromChain ?? '',
      m.toChain ?? '',
    ].join(','),
  );
  return [header, ...lines].join('\n') + (lines.length ? '\n' : '');
}

export { UnknownRuleError };
