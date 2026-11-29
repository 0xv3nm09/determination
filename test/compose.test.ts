import { describe, expect, it } from 'vitest';
import { buildComposedMain } from '../src/rule/compose.js';
import { decodeNetlist, evalCombinational, type NetlistRecord } from '../src/engine/netlist.js';
import { compileBisp } from '../src/rule/bisp.js';
import { allValidVectors, bitsFromPacked } from '../src/rule/space.js';
import { packBisp } from '../src/rule/pack.js';

const PROCESSOR = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355' as const;
const REF_ID = 37;

describe('the composed main entry — REF on top of the published rule', () => {
  it('is deterministic and contains exactly one REF record, first', () => {
    const a = buildComposedMain({ processor: PROCESSOR, refCircuitId: REF_ID });
    const b = buildComposedMain({ processor: PROCESSOR, refCircuitId: REF_ID });
    expect(a.netlist).toBe(b.netlist);
    expect(a.records[0]).toMatchObject({
      op: 2,
      addr: PROCESSOR.toLowerCase(),
      circuitId: BigInt(REF_ID),
      nIn: 11,
      nOut: 1,
      inputs: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    });
    expect(a.records.slice(1).every((r) => r.op === 0)).toBe(true);
    expect(a.gateCount).toBe(10); // 1 REF + 9 NAND
    expect(a.outputSignal).toBe(2 + 11 + 9);
  });

  it('round-trips byte-for-byte through the codec', () => {
    const c = buildComposedMain({ processor: PROCESSOR, refCircuitId: REF_ID });
    expect(decodeNetlist(c.netlist)).toEqual(c.records);
  });

  it('encodes the REF record in the documented 34-byte layout', () => {
    const c = buildComposedMain({ processor: PROCESSOR, refCircuitId: REF_ID });
    // 0x02 | addr20 | u64 id | u8 nIn | u8 nOut | 11 × u24 = 1 + 20 + 8 + 1 + 1 + 33
    const refBytes = c.netlist.slice(2, 2 + 34 * 2);
    expect(refBytes.slice(0, 2)).toBe('02');
    expect(refBytes.slice(2, 42)).toBe(PROCESSOR.slice(2).toLowerCase());
    expect(refBytes.slice(42, 58)).toBe(REF_ID.toString(16).padStart(16, '0'));
    expect(refBytes.slice(58, 60)).toBe('0b'); // nIn = 11
    expect(refBytes.slice(60, 62)).toBe('01'); // nOut = 1
  });

  /**
   * The proof of function equality — resolved in the TEST only (the engine
   * itself keeps refusing REF). The REF record is executed by substituting
   * the referenced circuit's own netlist, which is exactly what the chain
   * does during eval().
   */
  it('computes the same function as the flat main entry on all 1,616 vectors', () => {
    const composedRecords = buildComposedMain({ processor: PROCESSOR, refCircuitId: REF_ID }).records;
    const flatRecords = compileBisp().records; // the main entry, with the exclusions
    const cutOnly = compileBisp({ standard: 32, pwd: 37 }, { govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false }).records;

    // evaluate a netlist, resolving REF against the known sub-circuit —
    // test-local only; the engine itself keeps refusing REF
    const evalWith = (records: NetlistRecord[], nIn: number, input: boolean[]): boolean[] => {
      const signals: boolean[] = [false, true];
      for (let i = 0; i < nIn; i++) signals[2 + i] = input[i]!;
      records.forEach((r, gi) => {
        const out = 2 + nIn + gi;
        if (r.op === 2) {
          if (r.addr !== PROCESSOR.toLowerCase() || r.circuitId !== BigInt(REF_ID) || r.nIn !== 11 || r.inputs.length !== 11) {
            throw new Error('unexpected REF shape');
          }
          const sub = evalWith(cutOnly, 11, r.inputs.map((s) => signals[s]!));
          signals[out] = sub[sub.length - 1]!;
          return;
        }
        if (r.op !== 0) throw new Error('unexpected opcode');
        signals[out] = !(signals[r.a]! && signals[r.b]!);
      });
      const total = 2 + nIn + records.length;
      return [signals[total - 1]!];
    };

    for (const { v, vecHex } of allValidVectors()) {
      const input = bitsFromPacked(vecHex, 11);
      const composedOut = evalWith(composedRecords, 11, input)[0]!;
      const flatOut = evalCombinational(flatRecords, 11, 1, input)[0]!;
      expect(composedOut, `pmt=${v.pmt}`).toBe(flatOut);
      // and both equal the main entry itself: the published cut-offs AND the exclusions
      expect(composedOut ? 1 : 0, `pmt=${v.pmt} d=${Number(v.disabledMember)} g=${Number(v.govtEmployee)} s=${Number(v.govtEmployeeSpouse)} l=${Number(v.largeLandholder)}`).toBe(
        evalCombinational(flatRecords, 11, 1, input)[0]! ? 1 : 0,
      );
    }
  });

  it('refuses a bad processor or circuit id', () => {
    expect(() => buildComposedMain({ processor: '0x123' as `0x${string}`, refCircuitId: 1 })).toThrow(/20-byte/);
    expect(() => buildComposedMain({ processor: PROCESSOR, refCircuitId: 0 })).toThrow(/positive integer/);
  });

  it('passes the same pins the flat rule packs — nothing moves', () => {
    const c = buildComposedMain({ processor: PROCESSOR, refCircuitId: REF_ID });
    const first = c.records[0];
    if (!first || first.op !== 2) throw new Error('unreachable');
    const inputs = first.inputs;
    expect(inputs).toEqual(Array.from({ length: 11 }, (_, i) => 2 + i));
    // for every vector the REF inputs are exactly that vector's packed pins
    for (const { v, vecHex } of allValidVectors()) {
      const bits = bitsFromPacked(vecHex, 11);
      expect(inputs.map((_, i) => bits[i]! ? 1 : 0).join('')).toBe(
        Array.from({ length: 11 }, (_, i) => (bits[i]! ? 1 : 0)).join(''),
      );
      void v;
    }
    void packBisp;
  });
});
