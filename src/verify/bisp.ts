/**
 * BISP compiler test — local sweep of the compiled circuit against the
 * INDEPENDENT published description (src/description/bisp.ts, audit C2).
 *
 * The compiler and the description share no code and no constants; a
 * disagreement between them is a counterexample, not a broken test.
 * Coverage: the full declared input space — 101 PMT scores × 2⁴ flags
 * = 1,616 valid vectors (scores 101..127 are rejected at validation,
 * never compiled into inputs).
 *
 * Results are written to evidence/gates.json (audit H8) and the counter-
 * example store is refreshed by `npm run sweep` (audit C5).
 */
import { evalCombinational } from '../engine/netlist.js';
import { compileBisp, BISP_NIN, type BispVector } from '../rule/bisp.js';
import { rulePublished, PUBLISHED_CITATION } from '../description/bisp.js';
import { recordGate } from './gates-artifact.js';

const { records, netlist, gateCount } = compileBisp();
const bytes = (netlist.length - 2) / 2;
console.log(`compiled: ${gateCount} NAND gates, ${bytes} bytes`);
console.log(`against:  ${PUBLISHED_CITATION}`);

let pass = 0;
const disagreements: { v: BispVector; circuit: boolean; published: boolean }[] = [];
for (let pmt = 0; pmt <= 100; pmt++) {
  for (let flags = 0; flags < 16; flags++) {
    const v: BispVector = {
      pmt,
      disabledMember: (flags & 1) === 1,
      govtEmployee: (flags & 2) === 2,
      govtEmployeeSpouse: (flags & 4) === 4,
      largeLandholder: (flags & 8) === 8,
    };
    const bits = [
      ...Array.from({ length: 7 }, (_, i) => ((pmt >> i) & 1) === 1),
      v.disabledMember,
      v.govtEmployee,
      v.govtEmployeeSpouse,
      v.largeLandholder,
    ];
    const circuit = evalCombinational(records, BISP_NIN, 1, bits)[0]!;
    const published = rulePublished(v);
    if (circuit === published) pass++;
    else disagreements.push({ v, circuit, published });
  }
}

console.log(`sweep: ${pass}/1616 vectors agree with the published description`);
if (disagreements.length > 0) {
  console.log(`COUNTEREXAMPLES (${disagreements.length}):`);
  for (const d of disagreements.slice(0, 10)) {
    console.log(' ', JSON.stringify(d.v), 'circuit=', d.circuit, 'published=', d.published);
  }
  recordGate({
    gate: 'bisp',
    status: 'FAIL',
    detail: `${disagreements.length} counterexamples against the published description`,
    counts: { agree: pass, disagree: disagreements.length, gates: gateCount, bytes },
  });
  process.exit(1);
}
recordGate({
  gate: 'bisp',
  status: 'PASS',
  detail: `compiled netlist agrees with the published description on all 1,616 valid vectors`,
  counts: { agree: pass, disagree: 0, gates: gateCount, bytes },
});
console.log('BISP COMPILER VERIFIED against the independent description');
