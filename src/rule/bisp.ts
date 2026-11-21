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
 * Rule (v2 — audit C1): threshold constants corrected to the published
 * values. BISP Kafaalat: cut-off 32, relaxed to 37 where the household
 * contains a differently abled person. The independent description of the
 * rule lives in src/description/bisp.ts — written from the publication with
 * its own literals; this compiler shares nothing with it (FR-07).
 *
 *   eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37))
 *              ∧ ¬govtEmployee ∧ ¬govtEmployeeSpouse ∧ ¬largeLandholder
 */

import { encodeNetlist, type NandRecord, type NetlistRecord } from '../engine/netlist.js';

export const BISP_THRESHOLDS = { standard: 32, pwd: 37 } as const;

export const BISP_NIN = 11;
export const BISP_NOUT = 1;

export interface BispVector {
  pmt: number;
  disabledMember: boolean;
  govtEmployee: boolean;
  govtEmployeeSpouse: boolean;
  largeLandholder: boolean;
}

/** NAND IR builder — allocates gate outputs sequentially in topological order. */
class NandBuilder {
  records: NandRecord[] = [];
  private next: number;

  constructor(nIn: number) {
    this.next = 2 + nIn; // gate i output = 2 + nIn + i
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

  build(): NetlistRecord[] {
    return this.records;
  }
}

/** Compile the rule to a netlist. Pure function; deterministic bytes. */
export function compileBisp(): { records: NetlistRecord[]; netlist: `0x${string}`; gateCount: number } {
  const b = new NandBuilder(BISP_NIN);
  const pmt = (i: number) => 2 + i; // pmt bit i = input pin i
  const disabled = 2 + 7;
  const govt = 2 + 8;
  const spouse = 2 + 9;
  const land = 2 + 10;

  // ---- le32 = ¬(pmt ≥ 33) --------------------------------------------
  // pmt ≥ 33 = b6 ∨ (b5 ∧ (b0 ∨ b1 ∨ b2 ∨ b3 ∨ b4))
  const lowAny = b.or(pmt(4), b.or(pmt(3), b.or(pmt(2), b.or(pmt(0), pmt(1)))));
  const ge33 = b.or(pmt(6), b.and(pmt(5), lowAny));
  const le32 = b.not(ge33);

  // ---- le37 = ¬(pmt ≥ 38) --------------------------------------------
  // 38 = 0b0100110 → pmt ≥ 38 = b6 ∨ (b5 ∧ (b4 ∨ b3 ∨ (b2 ∧ b1)))
  //   low5 = 6 → b2∧b1 ✓ ; low5 = 5 (b2,b0) → false ✓ ; low5 = 8 → b3 ✓
  const ge38Low = b.or(pmt(4), b.or(pmt(3), b.and(pmt(2), pmt(1))));
  const ge38 = b.or(pmt(6), b.and(pmt(5), ge38Low));
  const le37 = b.not(ge38);

  // ---- income = le32 ∨ (disabled ∧ le37) ------------------------------
  const pwdIncome = b.and(disabled, le37);
  const income = b.or(le32, pwdIncome);

  // ---- exclusions ------------------------------------------------------
  const excluded = b.or(b.or(govt, spouse), land);
  const clean = b.not(excluded);

  // ---- eligible — MUST be the last gate (last nOut signals = outputs) --
  b.and(income, clean);

  const records = b.build();
  return {
    records,
    netlist: encodeNetlist(records),
    gateCount: records.length,
  };
}
