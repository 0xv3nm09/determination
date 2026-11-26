/**
 * The declared input space of the rule — every valid household profile.
 *
 * 101 PMT scores (0..100) × 2⁴ flag combinations = 1,616 vectors. Scores
 * above 100 are representable in 7 bits but outside the declared range and
 * are rejected at validation, never swept. The order is fixed so sweep logs
 * and exports are comparable across runs: by pmt, then by flags.
 */
import { packBisp, type BispVector } from './pack.js';

/** flags bit layout: bit 0 disabledMember · bit 1 govtEmployee · bit 2 spouse · bit 3 landholder */
export function vectorFromFlags(pmt: number, flags: number): BispVector {
  return {
    pmt,
    disabledMember: (flags & 1) === 1,
    govtEmployee: (flags & 2) === 2,
    govtEmployeeSpouse: (flags & 4) === 4,
    largeLandholder: (flags & 8) === 8,
  };
}

export interface ValidVector {
  v: BispVector;
  /** LSB-first packed bytes — exactly what eval() receives */
  vecHex: `0x${string}`;
}

export const BISP_VALID_VECTORS = 101 * 2 ** 4;

/** All 1,616 valid vectors, in canonical order. */
export function allValidVectors(): ValidVector[] {
  const out: ValidVector[] = [];
  for (let pmt = 0; pmt <= 100; pmt++) {
    for (let flags = 0; flags < 16; flags++) {
      const v = vectorFromFlags(pmt, flags);
      out.push({ v, vecHex: packBisp(v) });
    }
  }
  return out;
}

/** Bits LSB-first from packed bytes. */
export function bitsFromPacked(packed: `0x${string}`, count: number): boolean[] {
  const bytes = Buffer.from(packed.slice(2), 'hex');
  return Array.from({ length: count }, (_, i) => (((bytes[i >> 3] ?? 0) >> (i & 7)) & 1) === 1);
}
