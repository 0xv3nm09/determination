/**
 * Minimal netlist codec for the web UI — mirrors src/engine/netlist.ts
 * (decode only; the server remains the source of truth for evaluation).
 * NAND 0x00|u24 a|u24 b · LATCH 0x01|u24 d · REF 0x02|addr20|u64 id|u8 nIn|u8 nOut|nIn×u24
 * Signals: 0/1 constants, inputs 2..2+nIn-1, gate i → 2+nIn+i, big-endian.
 */

export type DecodedRecord =
  | { op: 0; a: number; b: number }
  | { op: 1; d: number }
  | { op: 2; addr: string; circuitId: string; nIn: number; nOut: number; inputs: number[] };

export function decodeNetlist(hex: string): DecodedRecord[] {
  const bytes = Uint8Array.from(
    { length: (hex.length - 2) / 2 },
    (_, i) => Number.parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16),
  );
  const records: DecodedRecord[] = [];
  let i = 0;
  const u24 = () => {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    i += 3;
    return v;
  };
  const u64 = () => {
    let v = 0n;
    for (let k = 0; k < 8; k++) v = (v << 8n) | BigInt(bytes[i + k]!);
    i += 8;
    return v.toString();
  };
  const u8 = () => bytes[i++]!;
  const addr20 = () => {
    const a = `0x${Array.from(bytes.slice(i, i + 20), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    i += 20;
    return a;
  };
  while (i < bytes.length) {
    const op = u8();
    if (op === 0x00) records.push({ op: 0, a: u24(), b: u24() });
    else if (op === 0x01) records.push({ op: 1, d: u24() });
    else if (op === 0x02) {
      const a = addr20();
      const id = u64();
      const n = u8();
      const out = u8();
      const inputs: number[] = [];
      for (let k = 0; k < n; k++) inputs.push(u24());
      records.push({ op: 2, addr: a, circuitId: id, nIn: n, nOut: out, inputs });
    } else throw new Error(`unknown opcode 0x${op.toString(16)} at byte ${i - 1}`);
  }
  return records;
}

/** Human-readable gate list — "g0 NAND(s2,s3) → s4" (nIn needed for signal names). */
export function describeGates(records: DecodedRecord[], nIn: number): string[] {
  return records.map((r, gi) => {
    const out = `s${2 + nIn + gi}`;
    if (r.op === 0) return `g${String(gi).padStart(2, '0')}  NAND(s${r.a}, s${r.b}) → ${out}`;
    if (r.op === 1) return `g${String(gi).padStart(2, '0')}  LATCH(s${r.d}) → ${out}`;
    return `g${String(gi).padStart(2, '0')}  REF(${r.addr.slice(0, 10)}…, #${r.circuitId}) → ${out}`;
  });
}
