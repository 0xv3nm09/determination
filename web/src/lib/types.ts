/** Shared API types — single source for the web app (audit C7). Mirrors the server. */

export type RuleLabel = 'PUBLISHED' | 'HYPOTHETICAL';
export type CircuitStatus = 'compiled' | 'live';
export type RowStatus = 'agree' | 'netlist_vs_description' | 'chain_vs_netlist' | 'chain_unavailable';

export interface GateRun {
  gate: string;
  status: 'PASS' | 'FAIL';
  ts: number;
  detail: string;
  block?: string;
  counts?: Record<string, number | string>;
}

export interface RuleView {
  ruleId: string;
  label: RuleLabel;
  title: string;
  note: string;
  ruleText: string;
  /** plain statement of where this version stands against the publication (main entry only) */
  caveat: string | null;
  /** how many of the 1,616 valid profiles this version finds eligible */
  eligibleProfiles: number;
  citation: string | null;
  pins: string;
  pinNames: string[];
  /** indices of the pins this version applies that are not found in the publication */
  unsourcedPins: number[];
  nIn: number;
  nOut: number;
  /** size of the declared input space: 101 PMT scores x 2^4 flags */
  validProfiles: number;
  thresholds: { standard: number; pwd: number };
  exclusions: { govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean };
  gateCount: number;
  byteLength: number;
  netlistSha256: string;
  netlistHex: string;
  checkedAgainst: 'published-literal' | 'cut-offs-only-literal' | 'parameterised';
  circuit: {
    status: CircuitStatus;
    processor: string | null;
    circuitId: number | null;
    problem: string | null;
    tapedAt: number | null;
    tapeoutTx: string | null;
  };
}

export interface SweepSummary {
  sweepId: number;
  ruleId: string;
  ts: number;
  legs: 2 | 3;
  chain: 'none' | 'xlayer' | 'fork-rehearsal';
  blockHash: string | null;
  blockNumber: string | null;
  total: number;
  netlistAgrees: number;
  chainAnswered: number;
  chainAgrees: number;
  /** agreements across the legs that actually ran — netlistAgrees for a two-leg sweep */
  agrees: number;
  /** only set when all three legs ran; null otherwise */
  threeWayAgrees: number | null;
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  checkedAgainst: 'published-literal' | 'cut-offs-only-literal' | 'parameterised';
  disagreements: Record<RowStatus, number>;
  legsLabel?: string;
}

export interface CounterexampleRow {
  id: number;
  sweepId: number;
  pmt: number;
  disabledMember: number;
  govtEmployee: number;
  govtEmployeeSpouse: number;
  largeLandholder: number;
  vecHex: string;
  circuitOut: number;
  descriptionOut: number;
  chainOut: number | null;
  status: RowStatus;
}

export interface DriftResult {
  from: RuleView;
  to: RuleView;
  total: number;
  gained: number;
  lost: number;
  unchanged: number;
  moved: {
    pmt: number;
    disabledMember: number;
    govtEmployee: number;
    govtEmployeeSpouse: number;
    largeLandholder: number;
    vecHex: string;
    fromOut: 0 | 1;
    toOut: 0 | 1;
    fromChain: 0 | 1 | null;
    toChain: 0 | 1 | null;
  }[];
  chain: {
    attempted: boolean;
    node: 'none' | 'xlayer' | 'fork-rehearsal';
    blockHash: string | null;
    blockNumber: string | null;
    proven: number;
  };
  computedAt: number;
}

/** One attested finding, read back from the contract's Attested event log. */
export interface AttestationRecord {
  kind: 'sweep.v1' | 'drift.v1' | 'gates.v1';
  kindHash: string;
  root: string;
  by: string;
  tx: string;
  blockNumber: string;
  at: number;
}

export const ATTEST_LABEL: Record<AttestationRecord['kind'], string> = {
  'sweep.v1': 'the exhaustive sweep',
  'drift.v1': 'the policy-drift set',
  'gates.v1': 'the gate runs',
};

export interface AnchorStatus {
  configured: boolean;
  contract: string | null;
  anchorer: string | null;
  ledgerLength: number;
  chainIntact: boolean;
  lastAnchoredSeq: number | null;
  anchoredRoot: string | null;
  localHeadAtSeq: string | null;
  matches: boolean | null;
  pending: number;
  /** findings timestamped on chain, oldest first */
  attestations: AttestationRecord[];
  error: string | null;
}

export interface Rehearsal {
  mode: 'rehearsal-fork';
  note: string;
  ranAt: number | null;
  tapeouts: {
    ruleId: string;
    label: RuleLabel;
    gateCount: number;
    circuitId: number;
    readBackMatches: boolean;
    total: number;
    chainAgreesWithLocal: number;
    blockNumber: string;
    ok: boolean;
  }[];
  sweep: { total: number; threeWayAgrees: number; legs: number; blockNumber: string | null } | null;
  determinations: { pmt: number; decision: string; fr02: string | null; corroborated: boolean | null }[];
  anchor: { ranAt: number; checks: { name: string; pass: boolean }[]; seq: number } | null;
}

export interface Health {
  /** absent only while the first response is still on its way */
  ok?: boolean;
  /** true when this data comes from the last-good snapshot, not the live chain */
  unverified?: boolean;
  chainId?: number;
  block?: { number: string; hash: string; ts: number };
  factory?: { address: string; cpuCount: string; sealed: boolean };
  processor?: {
    address: string;
    nextId: string;
    implementation: string | null;
    beacon?: string | null;
    drift: { value: string | null; readStatus: 'ok' | 'not_proxy' | 'read_failed'; baseline: string | null; changed: boolean };
  };
  integrity?: { ok: boolean; problems: string[] };
  records?: { determinations: number; sweeps: number; ledgerEntries: number };
  registry?: RuleView;
  rules?: RuleView[];
  fr02?: Record<string, Fr02State>;
  ledger?: { intact: boolean; length: number; brokenAt?: number };
  sweep?: SweepSummary | null;
  gates?: Record<string, GateRun>;
  anchor?: AnchorStatus;
  rehearsal?: Rehearsal | null;
  stale?: unknown;
  staleAt?: number;
  error?: string;
}

export type Fr02Status = 'not_applicable' | 'verified' | 'mismatch' | 'unverified';
export interface Fr02State {
  ruleId: string;
  status: Fr02Status;
  blockHash: string | null;
  blockNumber: string | null;
  checkedAt: number | null;
  ttlMs: number;
}

export interface VerifyResult {
  decision: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'WITHHELD';
  withholdReason: 'disagreement' | 'netlist_mismatch' | null;
  rule: { ruleId: string; label: RuleLabel; title: string };
  vector: {
    pmt: number;
    disabledMember: boolean;
    govtEmployee: boolean;
    govtEmployeeSpouse: boolean;
    largeLandholder: boolean;
  };
  /** the exact bytes the server evaluated */
  packed: string;
  /** what the compiled netlist said, regardless of withholding */
  localDecision: 'ELIGIBLE' | 'NOT_ELIGIBLE';
  localOutputBits: boolean[];
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  block: { number: string; hash: string };
  attestation: {
    claim: string;
    circuits: number;
    block: string | null;
    ts: number | null;
    source: string;
  };
  /** compiled mode only: the on-chain path is alive. NOT a check of this rule. */
  liveness: {
    processor: string;
    circuitId: number;
    nIn: number;
    onChainOutput: string;
    outcome: 'ok' | 'rpc_unreachable' | 'probe_reverted';
  } | null;
  /** live mode only */
  fr02: Fr02State | null;
  /** live mode only: the circuit itself, evaluated on chain and compared */
  corroboration: { compared: true; matches: boolean; onChainOutput: string; blockHash: string } | null;
  ledgerHash: string;
  ledgerPrevHash: string;
  ledgerSeq: number;
  receipt: string;
}

/** The value at every gate of one evaluation — from the run that decides. */
export interface TraceResult {
  ruleId: string;
  label: RuleLabel;
  packed: string;
  inputs: { pin: number; name: string; bit: boolean; unsourced: boolean }[];
  gates: { i: number; op: 'NAND'; a: number; b: number; aVal: boolean; bVal: boolean; out: boolean; outSignal: number }[];
  output: boolean;
  decision: 'ELIGIBLE' | 'NOT_ELIGIBLE';
}

export type RuleVector = {
  pmt: number;
  disabledMember: boolean;
  govtEmployee: boolean;
  govtEmployeeSpouse: boolean;
  largeLandholder: boolean;
};

/** A row of GET /api/determinations — the seeded/real record behind a receipt. */
export interface DeterminationRow {
  seq: number;
  ts: number;
  pmt: number;
  disabledMember: number;
  govtEmployee: number;
  govtEmployeeSpouse: number;
  largeLandholder: number;
  decision: string;
  withholdReason: string | null;
  ruleId: string;
  ledgerHash: string;
}

/** A recorded receipt, rebuilt from the ledger with its verdict recomputed now. */
export interface ReplayResult extends VerifyResult {
  replayed: true;
  /** does the recorded verdict still recompute from its own inputs? */
  reproduced: boolean;
  recordedAt: number;
}

export interface RecomputeResult {
  row: Record<string, unknown>;
  ruleId: string;
  label: RuleLabel;
  withheld: boolean;
  withholdReason: string | null;
  recomputed: { decision: 'ELIGIBLE' | 'NOT_ELIGIBLE'; localOut: number; matches: boolean | null };
  /** null only for a vector seeded with no verdict — that one is determined live */
  replay: ReplayResult | null;
}

export interface TapeoutPlan {
  mode: 'unsigned-plan';
  ruleId: string;
  label: RuleLabel;
  circuit: { nIn: number; nOut: number; gates: number; bytes: number; netlistSha256: string };
  chainId: number;
  processor: string;
  processorName: string | null;
  transistors: string;
  readAt: { blockNumber: string; blockHash: string };
  fees: {
    tapeout: { wei: string; okb: string };
    nandMintPrice: { wei: string; okb: string };
    protocolFee: { wei: string; okb: string };
    mintValue: { wei: string; okb: string };
    totalValue: { wei: string; okb: string };
    note: string;
  };
  supply: { cap: string; minted: string; remaining: string; sufficient: boolean };
  nextId: string;
  steps: { step: 'mint' | 'tapeout'; to: string; call: string; args: string[]; data: string; value: { wei: string; okb: string } }[];
}

export const PUBLISHED_RULE_ID = 'BISP-KAFAALAT-V2';
/** the published cut-offs with the three exclusions switched off */
export const CUT_ONLY_RULE_ID = 'BISP-KAFAALAT-V2-CUTONLY';

/** How a version is named in a menu. Says what each one is — no more. */
export function ruleOptionLabel(r: { ruleId: string; label: RuleLabel; title: string }): string {
  if (r.ruleId === PUBLISHED_RULE_ID) return 'Main entry — cut-offs 32 / 37, with three exclusions';
  if (r.ruleId === CUT_ONLY_RULE_ID) return 'Comparison — the published cut-offs alone, no exclusions';
  return `what-if — ${r.title}`;
}

export const OKLINK = {
  address: (a: string) => `https://www.oklink.com/x-layer/address/${a}`,
  block: (h: string) => `https://www.oklink.com/x-layer/block/${h}`,
  tx: (h: string) => `https://www.oklink.com/x-layer/tx/${h}`,
};

export const short = (h: string | null | undefined, n = 10) =>
  h ? `${h.slice(0, n + 2)}…${h.slice(-4)}` : '—';

export const fmt = (n: number | string | null | undefined) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('en-US');

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init?.headers } : init?.headers,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}
