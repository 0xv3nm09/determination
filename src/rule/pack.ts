/**
 * Bit packing for eval() inputs.
 *
 * Convention: LSB first — input 0 is bit 0 of byte 0, input 1 is bit 1, and
 * so on, moving to the next byte after eight inputs. Confirmed by the
 * known-answer tests in the Day 2 gate: a four-input AND must answer 0x01
 * for 0x0f and 0x00 for everything else, and OrderGuard's Risk Alert Gate
 * (NOT(a AND b)) must match its documented truth table.
 */

export function packBits(bits: boolean[]): `0x${string}` {
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((bit, i) => {
    if (bit) bytes[i >> 3]! |= 1 << (i & 7); // LSB first
  });
  return `0x${Buffer.from(bytes).toString('hex')}` as `0x${string}`;
}

export function unpackBits(hex: `0x${string}`, count: number): boolean[] {
  const bytes = Buffer.from(hex.slice(2), 'hex');
  return Array.from({ length: count }, (_, i) =>
    (((bytes[i >> 3] ?? 0) >> (i & 7)) & 1) === 1,
  );
}

/** The BISP pin order — fixed by the registry entry and never changed. */
export interface BispVector {
  /** Proxy Means Test score, 0..100, encoded as 7 bits little-endian */
  pmt: number;
  disabledMember: boolean;
  govtEmployee: boolean;
  govtEmployeeSpouse: boolean;
  largeLandholder: boolean;
}

/** pins: pmt(7) | disabledMember(1) | govtEmployee(1) | spouse(1) | landholder(1) = 11 bits */
export function packBisp(v: BispVector): `0x${string}` {
  if (!Number.isInteger(v.pmt) || v.pmt < 0 || v.pmt > 100) {
    throw new Error('pmt out of range 0..100');
  }
  const bits: boolean[] = [];
  for (let i = 0; i < 7; i++) bits.push(((v.pmt >> i) & 1) === 1);
  bits.push(
    v.disabledMember,
    v.govtEmployee,
    v.govtEmployeeSpouse,
    v.largeLandholder,
  );
  return packBits(bits);
}

export function unpackBisp(hex: `0x${string}`): BispVector {
  const bits = unpackBits(hex, 11);
  let pmt = 0;
  for (let i = 0; i < 7; i++) if (bits[i]) pmt |= 1 << i;
  return {
    pmt,
    disabledMember: bits[7] === true,
    govtEmployee: bits[8] === true,
    govtEmployeeSpouse: bits[9] === true,
    largeLandholder: bits[10] === true,
  };
}

/** The full valid input space: 101 PMT scores × 2⁴ flags = 1,616 vectors. */
export const BISP_VALID_VECTORS = 101 * 2 ** 4;
