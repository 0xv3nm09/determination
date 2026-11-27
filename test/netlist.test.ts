import { describe, expect, it } from 'vitest';
import {
  NetlistError,
  decodeNetlist,
  encodeNetlist,
  evalBytes,
  evalCombinational,
  runCombinational,
  traceCombinational,
  type NetlistRecord,
} from '../src/engine/netlist.js';

/** NAND gates only, written as [a, b] pairs — gate i's output is signal 2 + nIn + i. */
const nands = (nIn: number, pairs: [number, number][]): NetlistRecord[] =>
  pairs.map(([a, b]) => ({ op: 0, a, b }));

const bits = (n: number, width: number) => Array.from({ length: width }, (_, i) => ((n >> i) & 1) === 1);

describe('netlist codec', () => {
  it('round-trips every opcode byte-for-byte', () => {
    const records: NetlistRecord[] = [
      { op: 0, a: 2, b: 3 },
      { op: 0, a: 0, b: 1 },
      { op: 1, d: 0xffffff },
      {
        op: 2,
        addr: '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355',
        circuitId: 18446744073709551615n,
        nIn: 3,
        nOut: 1,
        inputs: [2, 4, 5],
      },
    ];
    const enc = encodeNetlist(records);
    expect(enc).toBe(
      '0x' +
        '00' + '000002' + '000003' + // NAND(2,3)
        '00' + '000000' + '000001' + // NAND(0,1)
        '01' + 'ffffff' + // LATCH(16777215)
        '02' + '57f319cf056f72f48cf1dbb670f2a3db007aa355' + 'ffffffffffffffff' + '03' + '01' + '000002' + '000004' + '000005',
    );
    expect((enc.length - 2) / 2).toBe(7 + 7 + 4 + 40);
    const dec = decodeNetlist(enc);
    expect(dec).toEqual(records.map((r) => (r.op === 2 ? { ...r, addr: r.addr.toLowerCase() } : r)));
    expect(encodeNetlist(dec)).toBe(enc);
  });

  it('reads the real OrderGuard Risk Alert Gate bytes', () => {
    // netlist(1) on OrderGuard, 2026-11-20: NAND(2,3) NAND(4,4) NAND(5,5)
    const records = decodeNetlist('0x000000020000030000000400000400000005000005');
    expect(records).toEqual([
      { op: 0, a: 2, b: 3 },
      { op: 0, a: 4, b: 4 },
      { op: 0, a: 5, b: 5 },
    ]);
  });

  it('refuses truncated and unknown encodings instead of guessing', () => {
    expect(() => decodeNetlist('0x000000')).toThrow(/truncated u24/);
    expect(() => decodeNetlist('0x01')).toThrow(/truncated u24/);
    expect(() => decodeNetlist('0x02' + '00'.repeat(10))).toThrow(/truncated/);
    expect(() => decodeNetlist('0x7f')).toThrow(/unknown opcode 0x7f/);
    expect(() => decodeNetlist('00')).toThrow(/0x-prefixed/);
    expect(NetlistError).toBeInstanceOf(Function);
  });
});

describe('local evaluator', () => {
  it('computes NOT(a AND b) — the documented Risk Alert Gate truth table', () => {
    const records = decodeNetlist('0x000000020000030000000400000400000005000005');
    for (let v = 0; v < 4; v++) {
      const out = evalCombinational(records, 2, 1, bits(v, 2))[0]!;
      expect(out).toBe(!((v & 1) === 1 && (v & 2) === 2));
    }
    expect(evalBytes(records, 2, 1, '0x03')).toBe('0x00');
    expect(evalBytes(records, 2, 1, '0x00')).toBe('0x01');
  });

  it('computes the half adder the field uses as a known answer (eval(4, 0x03) → 0x02)', () => {
    const records = nands(2, [
      [2, 3], [2, 4], [3, 4], [5, 6], [4, 4],
    ]);
    // a+b for a,b ∈ {0,1}, encoded carry|sum: 0+0=0, 0+1=1, 1+0=1, 1+1=2
    const table = [0, 1, 2, 3].map((v) => {
      const [sum, carry] = evalCombinational(records, 2, 2, bits(v, 2));
      return (carry ? 2 : 0) + (sum ? 1 : 0);
    });
    expect(table).toEqual([0, 1, 1, 2]);
    expect(evalBytes(records, 2, 2, '0x03')).toBe('0x02');
  });

  it('computes MAJ3 across its whole truth table', () => {
    // NETLIST-FORMAT.md worked example: in a=2,b=3,c=4
    const records = nands(3, [
      [2, 3], [2, 4], [3, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [11, 12], [13, 13], [10, 10], [14, 15],
    ]);
    expect(records).toHaveLength(12);
    const table = Array.from({ length: 8 }, (_, v) => (evalCombinational(records, 3, 1, bits(v, 3))[0] ? 1 : 0));
    // 000→0 001→0 010→0 011→1 100→0 101→1 110→1 111→1
    expect(table.join('')).toBe('00010111');
  });

  it('packs bits LSB-first across byte boundaries and selects the last nOut signals', () => {
    // 9 inputs: the only gate reads input 8 = bit 0 of the SECOND byte (the low byte of the last hex pair)
    const wide = nands(9, [[10, 10]]);
    expect(evalBytes(wide, 9, 1, '0x0000')).toBe('0x01');
    expect(evalBytes(wide, 9, 1, '0x0001')).toBe('0x00');
    // the leading byte holds inputs 0–7 and is irrelevant to this gate
    expect(evalBytes(wide, 9, 1, '0xff01')).toBe('0x00');
    expect(evalBytes(wide, 9, 1, '0xff00')).toBe('0x01');
    expect(evalBytes(wide, 9, 1, '0x00ff')).toBe('0x00'); // ff is the leading byte: input 8 is bit 0 of the trailing 00

    // 8 outputs alternating 0,1,0,1… packed LSB-first → bits 1,3,5,7 set → 0xaa
    const outs = nands(2, [[1, 1], [0, 0], [1, 1], [0, 0], [1, 1], [0, 0], [1, 1], [0, 0]]);
    expect(evalBytes(outs, 2, 8, '0x00')).toBe('0xaa');
    expect(evalCombinational(outs, 2, 8, [false, false])).toEqual([false, true, false, true, false, true, false, true]);
  });

  it('reads constant signals 0 and 1', () => {
    const records = nands(1, [[0, 0], [1, 1]]);
    expect(evalCombinational(records, 1, 2, [true])).toEqual([true, false]);
  });

  it('refuses what it cannot evaluate honestly', () => {
    expect(() => evalCombinational([{ op: 1, d: 2 }], 1, 1, [true])).toThrow(/sequential circuit/);
    expect(() =>
      evalCombinational([{ op: 2, addr: `0x${'00'.repeat(20)}`, circuitId: 1n, nIn: 1, nOut: 1, inputs: [2] }], 1, 1, [true]),
    ).toThrow(/REF/);
    expect(() => evalCombinational(nands(2, [[2, 3]]), 2, 1, [true, true, true])).toThrow(/expected 2 input bits/);
    expect(() => evalCombinational(nands(2, [[2, 3]]), 2, 1, [true])).toThrow(/expected 2 input bits/);
    // declared with three inputs it is simply a different circuit: NAND(in0, in1), in2 unused
    expect(evalCombinational(nands(3, [[2, 3]]), 3, 1, [true, true, true])).toEqual([false]);
    // gate 0 outputs signal 4; it may not read signal 9
    expect(() => evalCombinational(nands(2, [[9, 9]]), 2, 1, [true, true])).toThrow(/future signal/);
    // the outputs are simply the last nOut signals — here input 1 and gate 0
    expect(evalCombinational(nands(2, [[2, 3]]), 2, 2, [true, true])).toEqual([true, false]);
    // and a circuit with fewer signals than outputs cannot be evaluated
    expect(() => evalCombinational([], 0, 3, [])).toThrow(/missing output signal/);
  });
});

describe('gate-level trace — the values of the run that decides', () => {
  const risk = decodeNetlist('0x000000020000030000000400000400000005000005');
  const maj3 = nands(3, [
    [2, 3], [2, 4], [3, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [11, 12], [13, 13], [10, 10], [14, 15],
  ]);
  const halfAdder = nands(2, [[2, 3], [2, 4], [3, 4], [5, 6], [4, 4]]);

  it('shows every gate of the Risk Alert Gate for the input that clears it', () => {
    const t = traceCombinational(risk, 2, 1, [true, true]);
    expect(t.inputBits).toEqual([true, true]);
    expect(t.gates).toEqual([
      { i: 0, op: 'NAND', a: 2, b: 3, aVal: true, bVal: true, out: false, outSignal: 4 },
      { i: 1, op: 'NAND', a: 4, b: 4, aVal: false, bVal: false, out: true, outSignal: 5 },
      { i: 2, op: 'NAND', a: 5, b: 5, aVal: true, bVal: true, out: false, outSignal: 6 },
    ]);
    expect(t.outputs).toEqual([false]);
    // signals 0 and 1 are the constants; 2 and 3 the inputs
    expect(t.signals.slice(0, 4)).toEqual([false, true, true, true]);
    expect(t.signals).toHaveLength(2 + 2 + 3);
  });

  it.each([
    ['Risk Alert Gate', risk, 2, 1],
    ['half adder', halfAdder, 2, 2],
    ['MAJ3', maj3, 3, 1],
  ] as const)('agrees with the evaluator on every input of the %s', (_name, records, nIn, nOut) => {
    for (let v = 0; v < 2 ** nIn; v++) {
      const input = bits(v, nIn);
      const t = traceCombinational(records, nIn, nOut, input);
      expect(t.outputs).toEqual(evalCombinational(records, nIn, nOut, input));
      expect(t.signals).toEqual(runCombinational(records, nIn, input));
      // every signal has a value, and every gate is a NAND of the values it read
      expect(t.signals).toHaveLength(2 + nIn + records.length);
      expect(t.signals.every((s) => typeof s === 'boolean')).toBe(true);
      for (const g of t.gates) {
        expect(g.out).toBe(!(g.aVal && g.bVal));
        expect(g.outSignal).toBe(2 + nIn + g.i);
        expect(t.signals[g.a]).toBe(g.aVal);
        expect(t.signals[g.b]).toBe(g.bVal);
      }
    }
  });

  it('refuses exactly what the evaluator refuses', () => {
    expect(() => traceCombinational([{ op: 1, d: 2 }], 1, 1, [true])).toThrow(/sequential circuit/);
    expect(() => traceCombinational(risk, 2, 1, [true])).toThrow(/expected 2 input bits/);
    expect(() => traceCombinational(nands(2, [[9, 9]]), 2, 1, [true, true])).toThrow(/future signal/);
    expect(() => traceCombinational([], 0, 3, [])).toThrow(/missing output signal/);
  });
});
