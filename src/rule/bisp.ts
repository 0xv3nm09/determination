/**
 * BISP eligibility rule, compiled to pure NAND hardware.
 *
 * The rule is a registry parameter, not a suggestion — the pin order below
 * is fixed and reordering pins silently changes every determination.
 *
 * Pins (11 bits, LSB first into eval()):
 *   bit 0..6   pmt score, 7-bit little-endian (0..100 valid, 0..127 encodable)
 *   bit 7      disabledMember
 *   bit 8      govtEmployee
 *   bit 9      govtEmployeeSpouse
 *   bit 10     largeLandholder
 *
 * Rule shape, with cut-offs and exclusions as parameters:
 *
 *   eligible = (pmt ≤ standard ∨ (disabledMember ∧ pmt ≤ pwd)) ∧ ¬(any applied exclusion)
 *
 * An exclusion that is not applied contributes no gates at all.
 *
 * The PUBLISHED cut-offs (BISP Kafaalat: 32, relaxed to 37 where the
 * household contains a differently abled person) live in BISP_THRESHOLDS
 * and the registry. The independent description of the published rule
 * lives in src/description/bisp.ts — written from the publication with its
 * own literals. This compiler shares nothing with it, in either direction
 * (FR-07; guarded by src/verify/description-isolation.ts).
 *
 * Determinism: for BISP_THRESHOLDS the compiler emits the frozen published
 * artifact byte-for-byte (pinned by test/registry.test.ts). Other cut-offs
 * go through the same synthesis.
 */

import { encodeNetlist, type NandRecord, type NetlistRecord } from '../engine/netlist.js';

export interface Thresholds {
  /** pmt ≤ standard qualifies every household */
  standard: number;
  /** pmt ≤ pwd qualifies a household with a differently abled member */
  pwd: number;
}

/** The published BISP Kafaalat cut-offs. */
export const BISP_THRESHOLDS = { standard: 32, pwd: 37 } as const satisfies Thresholds;

export interface Exclusions {
  govtEmployee: boolean;
  govtEmployeeSpouse: boolean;
  largeLandholder: boolean;
}

/**
 * The three exclusions the registry's main entry applies. They are NOT part
 * of the cut-offs: they were not found in BISP's published pages (see
 * src/description/bisp.ts). They are a parameter so a version can be
 * compiled without them.
 */
export const BISP_EXCLUSIONS: Readonly<Exclusions> = Object.freeze({ govtEmployee: true, govtEmployeeSpouse: true, largeLandholder: true });

export const NO_EXCLUSIONS: Readonly<Exclusions> = Object.freeze({ govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false });

export const BISP_NIN = 11;
export const BISP_NOUT = 1;

/** Signal indices of the two constants in TapeOut's signal numbering. */
const CONST_ZERO = 0;
const CONST_ONE = 1;

export interface BispVector {
  pmt: number;
  disabledMember: boolean;
  govtEmployee: boolean;
  govtEmployeeSpouse: boolean;
  largeLandholder: boolean;
}

export interface CompiledCircuit {
  thresholds: Readonly<Thresholds>;
  exclusions: Readonly<Exclusions>;
  records: NetlistRecord[];
  netlist: `0x${string}`;
  gateCount: number;
  byteLength: number;
}

/** NAND IR builder — allocates gate outputs sequentially in topological order. */
class NandBuilder {
  records: NandRecord[] = [];
  private next: number;

  constructor(nIn: number) {
    this.next = 2 + nIn; // gate i output = 2 + nIn + i
  }

  /** Signal index of the PMT input bit i (input pin i = signal 2+i). */
  pmt(i: number): number {
    return 2 + i;
  }

  /** Output signal of the most recently allocated gate. */
  get last(): number {
    return this.next - 1;
  }

  g(a: number, b: number): number {
    const out = this.next++;
    this.records.push({ op: 0, a, b });
    return out;
  }

  not(x: number): number {
    return this.g(x, x);
  }

  and(x: number, y: number): number {
    return this.not(this.g(x, y));
  }

  /** OR(x, y) = NAND(¬x, ¬y) — De Morgan, one gate after the two negations. */
  or(x: number, y: number): number {
    return this.g(this.not(x), this.not(y));
  }
}

/**
 * `pmt ≥ k`, over the PMT bits pmt(0..hi). Returns the output signal, or a
 * constant signal when the comparison is trivially true / false.
 *
 * Recursion on the top bit of k:
 *   k_top = 1  →  pmt ≥ k  ⇔  p_top ∧ (rest ≥ k_rest)
 *   k_top = 0  →  pmt ≥ k  ⇔  p_top ∨ (rest ≥ k)
 *   k = 0      →  always true        k > 2^(hi+1) − 1  →  never true
 */
function ge(b: NandBuilder, k: number, hi: number): number {
  if (k <= 0) return CONST_ONE;
  if (k > 2 ** (hi + 1) - 1) return CONST_ZERO;
  if (hi === 1 && k === 1) {
    // OR of the two lowest bits. The operand order is FIXED: the published
    // artifact was frozen with this exact encoding and must not drift when
    // the compiler is refactored (pinned byte-for-byte in test/registry.test.ts).
    return b.or(b.pmt(0), b.pmt(1));
  }
  const top = (k >> hi) & 1;
  const sub = ge(b, k & (2 ** hi - 1), hi - 1);
  if (top === 1) {
    // p_top ∧ true simplifies to p_top
    return sub === CONST_ONE ? b.pmt(hi) : b.and(b.pmt(hi), sub);
  }
  return b.or(b.pmt(hi), sub);
}

/** `pmt ≤ t`, as a signal or a constant. */
function le(b: NandBuilder, t: number): number {
  const g = ge(b, t + 1, 6);
  if (g === CONST_ONE) return CONST_ZERO; // pmt ≥ t+1 always → never ≤ t
  if (g === CONST_ZERO) return CONST_ONE; // pmt ≥ t+1 never  → always ≤ t
  return b.not(g);
}

function assertThresholds(t: Readonly<Thresholds>): void {
  for (const [name, value] of Object.entries(t)) {
    if (!Number.isInteger(value) || value < 0 || value > 127) {
      throw new Error(`threshold ${name} must be an integer 0..127 (7-bit PMT), got ${String(value)}`);
    }
  }
}

/**
 * Compile the rule to a netlist. Pure function; deterministic bytes for any
 * given cut-offs and exclusions. Defaults to the registry's main entry.
 */
export function compileBisp(
  thresholds: Readonly<Thresholds> = BISP_THRESHOLDS,
  exclusions: Readonly<Exclusions> = BISP_EXCLUSIONS,
): CompiledCircuit {
  assertThresholds(thresholds);
  const b = new NandBuilder(BISP_NIN);
  const disabled = b.pmt(7);
  const govt = b.pmt(8);
  const spouse = b.pmt(9);
  const land = b.pmt(10);

  const leStandard = le(b, thresholds.standard);

  let income: number;
  if (thresholds.pwd > thresholds.standard) {
    const lePwd = le(b, thresholds.pwd);
    const pwdIncome = lePwd === CONST_ONE ? disabled : b.and(disabled, lePwd);
    income = leStandard === CONST_ONE ? CONST_ONE : b.or(leStandard, pwdIncome);
  } else {
    // No relaxation: the PWD term would be implied by the standard cut-off.
    income = leStandard;
  }

  // ---- exclusions — only those this version applies, in a fixed order ----
  const applied = [exclusions.govtEmployee && govt, exclusions.govtEmployeeSpouse && spouse, exclusions.largeLandholder && land].filter(
    (pin): pin is number => pin !== false,
  );
  let clean: number;
  if (applied.length === 3) clean = b.not(b.or(b.or(applied[0]!, applied[1]!), applied[2]!));
  else if (applied.length === 2) clean = b.not(b.or(applied[0]!, applied[1]!));
  else if (applied.length === 1) clean = b.not(applied[0]!);
  else clean = CONST_ONE; // no exclusion: nothing to be clean of

  // ---- eligible = income ∧ clean — MUST be produced by the last gate ----
  // (the last nOut signals are the circuit outputs)
  let eligible: number;
  if (income === CONST_ZERO) eligible = CONST_ZERO;
  else if (clean === CONST_ONE) eligible = income;
  else if (income === CONST_ONE) eligible = clean;
  else eligible = b.and(income, clean);
  if (eligible !== b.last) {
    // buffer into the final gate: NAND(x,x) twice is identity, also for constants
    b.not(b.not(eligible));
  }

  const records = b.records;
  const netlist = encodeNetlist(records);
  return { thresholds: { ...thresholds }, exclusions: { ...exclusions }, records, netlist, gateCount: records.length, byteLength: (netlist.length - 2) / 2 };
}
