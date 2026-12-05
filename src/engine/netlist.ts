/**
 * TapeOut netlist codec + local evaluator.
 *
 * Format reverse-engineered by the tapemkt project and verified against
 * on-chain behaviour on X Layer (OrderGuard). Re-verified here by
 * differential testing against live eval() — see src/verify/differential.ts.
 *
 * Signal numbering (u24, big-endian):
 *   0            constant 0
 *   1            constant 1
 *   2..2+nIn-1   circuit inputs (input i = signal 2+i)
 *   2+nIn+i      output of gate i (topological order; a gate may only
 *                reference signals with a lower index than its own output)
 * The last nOut signals are the circuit outputs.
 *
 * Opcodes:
 *   NAND  0x00 | u24 a | u24 b                    (7 bytes)
 *   LATCH 0x01 | u24 d                            (4 bytes)
 *   REF   0x02 | addr20 | u64 id | u8 nIn | u8 nOut | nIn × u24 inputs
 */

export interface NandRecord {
  op: 0;
  a: number;
  b: number;
}
export interface LatchRecord {
  op: 1;
  d: number;
}
export interface RefRecord {
  op: 2;
  addr: `0x${string}`;
  circuitId: bigint;
  nIn: number;
  nOut: number;
  inputs: number[];
}
export type NetlistRecord = NandRecord | LatchRecord | RefRecord;

export class NetlistError extends Error {
  /**
   * A stable discriminator, so callers can tell *why* a netlist could not be
   * evaluated without matching on the message text. `UNSUPPORTED_REF` and
   * `UNSUPPORTED_LATCH` mean the circuit is outside this evaluator's scope —
   * they are a limit of the engine, NOT a disagreement with the chain, and a
   * caller that conflates the two reports a counterexample it does not have.
   */
  readonly code?: 'UNSUPPORTED_REF' | 'UNSUPPORTED_LATCH';

  constructor(message: string, code?: 'UNSUPPORTED_REF' | 'UNSUPPORTED_LATCH') {
    super(message);
    this.code = code;
  }
}

export function decodeNetlist(hex: string): NetlistRecord[] {
  if (!hex.startsWith('0x')) throw new NetlistError('netlist must be 0x-prefixed');
  // Buffer.from(_, 'hex') silently truncates at the first non-hex character
  // and drops a trailing nibble, so without this a malformed netlist decodes
  // to FEWER records with no error and every bounds check below is bypassed.
  if (!/^0x([0-9a-fA-F]{2})*$/.test(hex)) throw new NetlistError('netlist is not whole hex bytes');
  const bytes = Buffer.from(hex.slice(2), 'hex');
  const records: NetlistRecord[] = [];
  let i = 0;

  const u24 = (): number => {
    if (i + 3 > bytes.length) throw new NetlistError(`truncated u24 at byte ${i}`);
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    i += 3;
    return v;
  };
  const u64 = (): bigint => {
    if (i + 8 > bytes.length) throw new NetlistError(`truncated u64 at byte ${i}`);
    let v = 0n;
    for (let k = 0; k < 8; k++) v = (v << 8n) | BigInt(bytes[i + k]!);
    i += 8;
    return v;
  };
  const u8 = (): number => {
    if (i + 1 > bytes.length) throw new NetlistError(`truncated u8 at byte ${i}`);
    return bytes[i++]!;
  };
  const addr20 = (): `0x${string}` => {
    if (i + 20 > bytes.length) throw new NetlistError(`truncated address at byte ${i}`);
    const a = `0x${Buffer.from(bytes.subarray(i, i + 20)).toString('hex')}` as `0x${string}`;
    i += 20;
    return a;
  };

  while (i < bytes.length) {
    const op = u8();
    if (op === 0x00) {
      records.push({ op: 0, a: u24(), b: u24() });
    } else if (op === 0x01) {
      records.push({ op: 1, d: u24() });
    } else if (op === 0x02) {
      const a = addr20();
      const id = u64();
      const n = u8();
      const out = u8();
      const inputs: number[] = [];
      for (let k = 0; k < n; k++) inputs.push(u24());
      records.push({ op: 2, addr: a, circuitId: id, nIn: n, nOut: out, inputs });
    } else {
      throw new NetlistError(`unknown opcode 0x${op.toString(16)} at byte ${i - 1}`);
    }
  }
  return records;
}

export function encodeNetlist(records: NetlistRecord[]): `0x${string}` {
  const parts: Buffer[] = [];
  for (const r of records) {
    if (r.op === 0) {
      const b = Buffer.alloc(7);
      b.writeUInt8(0, 0);
      b.writeUIntBE(r.a, 1, 3);
      b.writeUIntBE(r.b, 4, 3);
      parts.push(b);
    } else if (r.op === 1) {
      const b = Buffer.alloc(4);
      b.writeUInt8(1, 0);
      b.writeUIntBE(r.d, 1, 3);
      parts.push(b);
    } else {
      const head = Buffer.alloc(1 + 20 + 8 + 1 + 1);
      head.writeUInt8(2, 0);
      Buffer.from(r.addr.slice(2), 'hex').copy(head, 1);
      head.writeBigUInt64BE(r.circuitId, 21);
      head.writeUInt8(r.nIn, 29);
      head.writeUInt8(r.nOut, 30);
      const ins = Buffer.alloc(r.nIn * 3);
      r.inputs.forEach((s, k) => ins.writeUIntBE(s, k * 3, 3));
      parts.push(head, ins);
    }
  }
  return `0x${Buffer.concat(parts).toString('hex')}` as `0x${string}`;
}

/**
 * Evaluate a combinational netlist locally — the same math eval() performs
 * on-chain, for differential testing, sweeps and receipt corroboration.
 * Signals: 0 → false, 1 → true, inputs 2..2+nIn-1, gates topological.
 * The last nOut signals are the outputs.
 *
 * LATCH/REF: this evaluator handles combinational circuits only (the BISP
 * rule is pure Boolean). A netlist containing latches is still decodable
 * here but evalCombinational refuses to run it — step() semantics are out
 * of scope, matching the workbook's fallback (C-06).
 */
export function evalCombinational(
  records: NetlistRecord[],
  nIn: number,
  nOut: number,
  inputBits: boolean[],
): boolean[] {
  return pickOutputs(runCombinational(records, nIn, inputBits), records.length, nIn, nOut);
}

/**
 * Run the netlist and return the value of every signal: index 0 and 1 the
 * constants, 2..2+nIn-1 the inputs, then each gate's output in order. Each
 * signal is written exactly once, so the array holds every intermediate value.
 */
export function runCombinational(records: NetlistRecord[], nIn: number, inputBits: boolean[]): boolean[] {
  if (inputBits.length !== nIn) {
    throw new NetlistError(`expected ${nIn} input bits, got ${inputBits.length}`);
  }
  if (records.some((r) => r.op === 1)) {
    throw new NetlistError('sequential circuit — use on-chain step() semantics', 'UNSUPPORTED_LATCH');
  }
  if (records.some((r) => r.op === 2)) {
    throw new NetlistError('netlist contains REF — resolve sub-circuits before local eval', 'UNSUPPORTED_REF');
  }

  const signals: boolean[] = [false, true]; // 0 → 0, 1 → 1
  for (let i = 0; i < nIn; i++) signals[2 + i] = inputBits[i]!;

  records.forEach((r, gi) => {
    if (r.op !== 0) throw new NetlistError('non-NAND record in combinational eval');
    const out = 2 + nIn + gi;
    const a = signals[r.a];
    const b = signals[r.b];
    if (a === undefined || b === undefined) {
      throw new NetlistError(`gate ${gi} references future signal (a=${r.a}, b=${r.b}, out=${out})`);
    }
    signals[out] = !(a && b);
  });
  return signals;
}

function pickOutputs(signals: boolean[], gateCount: number, nIn: number, nOut: number): boolean[] {
  const total = 2 + nIn + gateCount;
  const outs: boolean[] = [];
  for (let k = 0; k < nOut; k++) {
    const s = signals[total - nOut + k];
    if (s === undefined) throw new NetlistError(`missing output signal ${total - nOut + k}`);
    outs.push(s);
  }
  return outs;
}

export interface GateValue {
  /** gate index, in netlist order */
  i: number;
  op: 'NAND';
  /** input signal indices */
  a: number;
  b: number;
  aVal: boolean;
  bVal: boolean;
  out: boolean;
  /** output signal index: 2 + nIn + i */
  outSignal: number;
}

export interface NetlistTrace {
  inputBits: boolean[];
  /** every signal's value, by index */
  signals: boolean[];
  gates: GateValue[];
  outputs: boolean[];
}

/**
 * The value at every gate of an evaluation. This is not a second evaluator:
 * it runs the netlist once with `runCombinational` — the function behind
 * `evalCombinational`, the one the differential gate tests against the chain
 * — and reads each gate's inputs and output out of that single run.
 */
export function traceCombinational(
  records: NetlistRecord[],
  nIn: number,
  nOut: number,
  inputBits: boolean[],
): NetlistTrace {
  const signals = runCombinational(records, nIn, inputBits);
  const gates: GateValue[] = records.map((r, i) => {
    if (r.op !== 0) throw new NetlistError('non-NAND record in combinational eval');
    const outSignal = 2 + nIn + i;
    return { i, op: 'NAND', a: r.a, b: r.b, aVal: signals[r.a]!, bVal: signals[r.b]!, out: signals[outSignal]!, outSignal };
  });
  return { inputBits, signals, gates, outputs: pickOutputs(signals, records.length, nIn, nOut) };
}

/** Pack/eval helper: bits in, bits out, over 0x-prefixed bytes. */
export function evalBytes(
  records: NetlistRecord[],
  nIn: number,
  nOut: number,
  inputHex: `0x${string}`,
): `0x${string}` {
  const bytes = Buffer.from(inputHex.slice(2), 'hex');
  const bits = Array.from({ length: nIn }, (_, i) => (((bytes[i >> 3] ?? 0) >> (i & 7)) & 1) === 1);
  const out = evalCombinational(records, nIn, nOut, bits);
  const ob = Buffer.alloc(Math.ceil(nOut / 8));
  out.forEach((bit, i) => {
    if (bit) ob[i >> 3]! |= 1 << (i & 7);
  });
  return `0x${ob.toString('hex')}` as `0x${string}`;
}
