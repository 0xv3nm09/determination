import { describe, expect, it } from 'vitest';
import { packBits, packBisp, unpackBisp, unpackBits } from '../src/rule/pack.js';
import { allValidVectors, bitsFromPacked, vectorFromFlags, BISP_VALID_VECTORS } from '../src/rule/space.js';

describe('bit packing', () => {
  it('packs LSB-first and round-trips', () => {
    // byte 0 holds bits 0–7 (1 + 4 + 128), byte 1 holds bit 8 (1)
    const input = [true, false, true, false, false, false, false, true, true];
    expect(packBits(input)).toBe('0x8501');
    expect(unpackBits('0x8501', 11)).toEqual([...input, false, false]);
    expect(packBits([])).toBe('0x');
    expect(bitsFromPacked('0x03', 2)).toEqual([true, true]);
    // extra bytes beyond `count` bits are ignored, not read
    expect(bitsFromPacked('0xffff', 3)).toEqual([true, true, true]);
  });
});

describe('BISP vector packing — the registry pin contract', () => {
  it('matches the bytes seen in live receipts', () => {
    // pins: pmt(7, lsb-first) | disabledMember(7) | govtEmployee(8) | spouse(9) | landholder(10)
    expect(packBisp({ pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0x1800');
    expect(packBisp({ pmt: 32, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0x2000');
    expect(packBisp({ pmt: 36, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0xa400');
    expect(packBisp({ pmt: 37, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0xa500');
    expect(packBisp({ pmt: 38, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0xa600');
    expect(packBisp({ pmt: 20, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: true })).toBe('0x9404');
    expect(packBisp({ pmt: 32, disabledMember: false, govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0x2001');
    expect(packBisp({ pmt: 0, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0x0000');
    // disabledMember is bit 7 — the top of the FIRST byte, next to the 7 PMT bits
    expect(packBisp({ pmt: 100, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false })).toBe('0xe400');
  });

  it('rejects anything outside the declared range before it reaches a circuit', () => {
    const base = { disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false };
    for (const pmt of [-1, 101, 128, 1.5, Number.NaN]) {
      expect(() => packBisp({ ...base, pmt })).toThrow(/pmt out of range/);
    }
  });

  it('round-trips every valid vector', () => {
    for (let pmt = 0; pmt <= 100; pmt++) {
      for (let flags = 0; flags < 16; flags++) {
        const v = vectorFromFlags(pmt, flags);
        expect(unpackBisp(packBisp(v))).toEqual(v);
      }
    }
  });
});

describe('the declared input space', () => {
  it('is exactly 1,616 distinct vectors in canonical order', () => {
    const all = allValidVectors();
    expect(all).toHaveLength(BISP_VALID_VECTORS);
    expect(BISP_VALID_VECTORS).toBe(1616);
    expect(new Set(all.map((x) => x.vecHex)).size).toBe(1616);
    expect(all[0]!.v).toEqual({ pmt: 0, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false });
    expect(all.at(-1)!.v).toEqual({ pmt: 100, disabledMember: true, govtEmployee: true, govtEmployeeSpouse: true, largeLandholder: true });
    // ordered by pmt, then flags
    expect(all.every((x, i) => i === 0 || all[i - 1]!.v.pmt <= x.v.pmt)).toBe(true);
    // nothing above 100 is ever swept
    expect(all.every((x) => x.v.pmt <= 100)).toBe(true);
  });
});
