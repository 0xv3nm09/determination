/**
 * REF composition — the main entry built ON TOP OF the published rule.
 *
 * The registry's central finding is that the implemented rule is the
 * published rule (the two cut-offs) plus three criteria that are not published.
 * With TapeOut's REF opcode that is not just a claim the server computes:
 * the composed circuit literally CONTAINS the published rule as a named
 * sub-circuit, and bolts the three exclusions on top of it, in the netlist
 * bytes, on chain.
 *
 *   main entry = REF(cut-offs-only circuit)      ← the published rule
 *                ∧ ¬govtEmployee
 *                ∧ ¬govtEmployeeSpouse
 *                ∧ ¬largeLandholder              ← visibly bolted on
 *
 * Local evaluation deliberately REFUSES netlists containing REF
 * (evalCombinational throws) — resolving sub-circuits locally would be a
 * second engine to keep in sync. The verification path avoids it entirely:
 * tape the composed circuit out, evaluate all 1,616 vectors on chain (the
 * chain resolves REF), and require every answer to equal the local FLAT
 * evaluation of the same rule. If all 1,616 match, the composed circuit
 * provably computes the same function as the flat one, and the chain did
 * the composition.
 */
import { encodeNetlist, type NetlistRecord } from '../engine/netlist.js';
import { createHash } from 'node:crypto';

export interface ComposedCircuit {
  netlist: `0x${string}`;
  /** REF + NAND records, in topological order */
  records: NetlistRecord[];
  gateCount: number;
  byteLength: number;
  netlistSha256: string;
  refProcessor: `0x${string}`;
  refCircuitId: number;
  /** gate index of the REF record (always 0) */
  refGateIndex: number;
  /** signal index of the composed output (the last gate) */
  outputSignal: number;
  /** the exact structure, for display */
  structure: string[];
}

/**
 * Build the composed main entry. Pure function; deterministic bytes for a
 * given processor and sub-circuit id.
 *
 * Signal numbering: 0/1 constants, inputs 2..12, then records in order —
 * the REF (record 0) writes signal 13, NAND record k writes signal 13+k.
 */
export function buildComposedMain(opts: {
  processor: `0x${string}`;
  /** the taped-out cut-offs-only circuit to reference */
  refCircuitId: number;
}): ComposedCircuit {
  const { processor, refCircuitId } = opts;
  if (!/^0x[0-9a-fA-F]{40}$/.test(processor)) throw new Error('processor must be a 20-byte address');
  if (!Number.isInteger(refCircuitId) || refCircuitId < 1) throw new Error('refCircuitId must be a positive integer');

  const records: NetlistRecord[] = [];
  let nextSignal = 2 + 11; // 13 — the next record writes this signal
  const structure: string[] = [];
  const sig = (n: number) => `s${n}`;

  // g0 — the published rule as a sub-circuit: this circuit's 11 pins pass
  // through in order, so the sub-circuit sees exactly the same input vector.
  records.push({
    op: 2,
    addr: processor.toLowerCase() as `0x${string}`,
    circuitId: BigInt(refCircuitId),
    nIn: 11,
    nOut: 1,
    inputs: Array.from({ length: 11 }, (_, i) => 2 + i),
  });
  const published = nextSignal++;
  structure.push(`g00  REF(processor, #${refCircuitId}, 11 in) → ${sig(published)}   = the published cut-offs`);

  const govt = 2 + 8;
  const spouse = 2 + 9;
  const land = 2 + 10;

  // NAND gate helper: writes the next signal in topological order.
  const nand = (a: number, b: number, note?: string): number => {
    const out = nextSignal++;
    records.push({ op: 0, a, b });
    structure.push(`g${String(records.length - 1).padStart(2, '0')}  NAND(${sig(a)}, ${sig(b)}) → ${sig(out)}${note ? `   ${note}` : ''}`);
    return out;
  };

  const notG = nand(govt, govt, '¬govtEmployee');
  const notS = nand(spouse, spouse, '¬govtEmployeeSpouse');
  const notL = nand(land, land, '¬largeLandholder');
  const gsOr = nand(notG, notS, 'govtEmployee ∨ govtEmployeeSpouse');
  const notGsOr = nand(gsOr, gsOr, '¬(govtEmployee ∨ govtEmployeeSpouse)');
  const excluded = nand(notGsOr, notL, 'excluded — the bolted-on set');
  const clean = nand(excluded, excluded); // ¬excluded
  const notElig = nand(published, clean); // ¬(published ∧ clean)
  const eligible = nand(notElig, notElig); // eligible — MUST be the last gate

  const netlist = encodeNetlist(records);
  void sig;
  return {
    netlist,
    records,
    gateCount: records.length,
    byteLength: (netlist.length - 2) / 2,
    netlistSha256: createHash('sha256').update(Buffer.from(netlist.slice(2), 'hex')).digest('hex'),
    refProcessor: processor.toLowerCase() as `0x${string}`,
    refCircuitId,
    refGateIndex: 0,
    outputSignal: eligible,
    structure,
  };
}
