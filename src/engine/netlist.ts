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

export interface CircuitShape {
  nIn: number;
  nOut: number;
  nState: number;
}

export interface DecodedNetlist {
  shape: CircuitShape;
  records: NetlistRecord[];
}

export class NetlistError extends Error {}

export function decodeNetlist(hex: string): NetlistRecord[] {
  if (!hex.startsWith('0x')) throw new NetlistError('netlist must be 0x-prefixed');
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
 * Infer (nIn, nOut, nState) from the records alone when circuitInfo() is not
 * available: nIn is the largest input index referenced (or 0), nState counts
 * latches, and nOut is provided by the caller (it is a tape-out parameter,
 * not recoverable from bytes without assuming the last signals are outputs).
 */
export function inferShape(records: NetlistRecord[], nOut: number): CircuitShape {
  let maxRef = 0;
  let nState = 0;
  for (const r of records) {
    const refs = r.op === 0 ? [r.a, r.b] : r.op === 1 ? [r.d] : r.inputs;
    for (const s of refs) maxRef = Math.max(maxRef, s);
    if (r.op === 1) nState++;
  }
  // Gate outputs are contiguous from 2+nIn; the highest referenced signal
  // bounds nIn from above. Inputs start at 2, so nIn <= maxRef-1 when a gate
  // exists. A tight inference needs circuitInfo(); this is a helper only.
  return { nIn: Math.max(0, maxRef - 1), nOut, nState };
}

/**
 * Evaluate a combinational netlist locally — the same math eval() performs
 * on-chain, for differential testing, sweeps and receipt corroboration.
 * Signals: 0 → false, 1 → true, inputs 2..2+nIn-1, gates topological.
 * The last nOut signals are the outputs.
 *
 * LATCH/REF: this evaluator handles combinational circuits only (the BISP
 * rule is pure Boolean). A netlist containing latches is still decodable
 * here but evalCombinational refuses to run it — step() semantics are out of
 * scope, matching the workbook's fallback (C-06).
 */
export function evalCombinational(
  records: NetlistRecord[],
  nIn: number,
  nOut: number,
  inputBits: boolean[],
): boolean[] {
  if (inputBits.length !== nIn) {
    throw new NetlistError(`expected ${nIn} input bits, got ${inputBits.length}`);
  }
  if (records.some((r) => r.op === 1)) {
    throw new NetlistError('sequential circuit — use on-chain step() semantics');
  }
  if (records.some((r) => r.op === 2)) {
    throw new NetlistError('netlist contains REF — resolve sub-circuits before local eval');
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

  const total = 2 + nIn + records.length;
  const outs: boolean[] = [];
  for (let k = 0; k < nOut; k++) {
    const s = signals[total - nOut + k];
    if (s === undefined) throw new NetlistError(`missing output signal ${total - nOut + k}`);
    outs.push(s);
  }
  return outs;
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
