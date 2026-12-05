/**
 * The rule registry — rules as DATA, not code paths.
 *
 * One family (BISP Kafaalat) with several VERSIONS. Exactly one version is
 * PUBLISHED: the cut-offs as BISP publishes them, checked against a
 * description written from the publication with its own literals. Every
 * other version is HYPOTHETICAL — a what-if compiled by this registry. A
 * hypothetical is NOT BISP policy and is never presented as such.
 *
 * Each version compiles to its own frozen netlist (bytes + SHA-256) and may
 * be taped out to X Layer, which turns it into a circuit anyone can run for
 * free, forever. Live circuits are loaded from an evidence file written by
 * the tape-out flow (src/tapeout) — nothing here ever signs or spends.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evalCombinational, type NetlistRecord } from '../engine/netlist.js';
import {
  compileBisp,
  BISP_NIN,
  BISP_EXCLUSIONS,
  BISP_NOUT,
  BISP_THRESHOLDS,
  type BispVector,
  type Exclusions,
  type Thresholds,
} from '../rule/bisp.js';
import { allValidVectors, bitsFromPacked } from '../rule/space.js';
import {
  PUBLISHED_CITATION,
  PUBLISHED_CUTOFFS,
  SOURCING_CAVEAT,
  ruleCutOffsOnly,
  rulePublished,
  ruleWithCutoffs,
} from '../description/bisp.js';

export const PUBLISHED_RULE_ID = 'BISP-KAFAALAT-V2';
/** The published cut-offs with no exclusions: what BISP's pages state and nothing else. */
export const CUT_ONLY_RULE_ID = 'BISP-KAFAALAT-V2-CUTONLY';
export const PINS =
  'pmt[0..6] lsb-first | disabledMember(7) | govtEmployee(8) | govtEmployeeSpouse(9) | largeLandholder(10)';

/** Pin i's name, in bit order. */
export const PIN_NAMES = [
  'pmt b0', 'pmt b1', 'pmt b2', 'pmt b3', 'pmt b4', 'pmt b5', 'pmt b6',
  'disabledMember',
  'govtEmployee',
  'govtEmployeeSpouse',
  'largeLandholder',
] as const;

/** Pins whose meaning is not found in BISP's publication (see src/description/bisp.ts). */
export const UNSOURCED_PINS = [8, 9, 10] as const;

export type RuleLabel = 'PUBLISHED' | 'HYPOTHETICAL';

export interface RuleVersion {
  ruleId: string;
  family: 'BISP-KAFAALAT';
  label: RuleLabel;
  title: string;
  note: string;
  thresholds: Readonly<Thresholds>;
  /** Which of the three exclusions this version applies */
  exclusions: Readonly<Exclusions>;
  /** Required for PUBLISHED versions; always null for HYPOTHETICAL ones. */
  citation: string | null;
}

/**
 * The registry. To add a version, add an entry — nothing else changes.
 * HYPOTHETICAL entries are what-ifs compiled by this registry, never
 * historical or current BISP policy.
 */
export const RULE_VERSIONS: readonly RuleVersion[] = [
  {
    ruleId: PUBLISHED_RULE_ID,
    family: 'BISP-KAFAALAT',
    label: 'PUBLISHED',
    title: 'BISP Kafaalat — the published cut-offs (32; 37 with a differently abled member) plus three exclusions from the build guide',
    note: 'The registry’s main entry. Its cut-offs are BISP’s, verbatim; its three exclusions are not found in the publication.',
    thresholds: BISP_THRESHOLDS,
    exclusions: BISP_EXCLUSIONS,
    citation: PUBLISHED_CITATION,
  },
  {
    // What BISP's published pages state and nothing else. The three
    // exclusions of the main entry were not found in the publication; this
    // version is the rule without them, so the size of that gap is a number.
    ruleId: 'BISP-KAFAALAT-V2-CUTONLY',
    family: 'BISP-KAFAALAT',
    label: 'HYPOTHETICAL',
    title: 'The published cut-offs alone — no exclusions',
    note: 'Exactly what BISP’s published pages state — the two PMT cut-offs and nothing else. A comparison version, not a published rule: the registry’s published entry is the one with the exclusions.',
    thresholds: BISP_THRESHOLDS,
    exclusions: { govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false },
    citation: null,
  },
  {
    ruleId: 'BISP-KAFAALAT-V2-C30',
    family: 'BISP-KAFAALAT',
    label: 'HYPOTHETICAL',
    title: 'Standard cut-off tightened from 32 to 30',
    note: 'What-if compiled by this registry. Not BISP policy.',
    thresholds: { standard: 30, pwd: 37 },
    exclusions: BISP_EXCLUSIONS,
    citation: null,
  },
  {
    ruleId: 'BISP-KAFAALAT-V2-C35',
    family: 'BISP-KAFAALAT',
    label: 'HYPOTHETICAL',
    title: 'Standard cut-off widened from 32 to 35',
    note: 'What-if compiled by this registry. Not BISP policy.',
    thresholds: { standard: 35, pwd: 37 },
    exclusions: BISP_EXCLUSIONS,
    citation: null,
  },
  {
    ruleId: 'BISP-KAFAALAT-V2-NOPWD',
    family: 'BISP-KAFAALAT',
    label: 'HYPOTHETICAL',
    title: 'PWD relaxation removed — cut-off 32 for every household',
    note: 'What-if compiled by this registry. Not BISP policy.',
    thresholds: { standard: 32, pwd: 32 },
    exclusions: BISP_EXCLUSIONS,
    citation: null,
  },
  {
    ruleId: 'BISP-KAFAALAT-V2-PWD40',
    family: 'BISP-KAFAALAT',
    label: 'HYPOTHETICAL',
    title: 'PWD cut-off widened from 37 to 40',
    note: 'What-if compiled by this registry. Not BISP policy.',
    thresholds: { standard: 32, pwd: 40 },
    exclusions: BISP_EXCLUSIONS,
    citation: null,
  },
];

export interface LiveCircuitRecord {
  /** Only 'mainnet' records are ever loaded as live by the server. */
  mode: 'mainnet' | 'rehearsal-fork';
  chainId: number;
  ruleId: string;
  processor: `0x${string}`;
  circuitId: number;
  netlistSha256: string;
  /** null when the account already held enough transistors */
  mintTx: `0x${string}` | null;
  tapeoutTx: `0x${string}`;
  blockHash: `0x${string}`;
  blockNumber: string;
  account: `0x${string}`;
  tapedAt: number;
}

export interface CompiledRule {
  ruleId: string;
  label: RuleLabel;
  version: RuleVersion;
  records: NetlistRecord[];
  netlist: `0x${string}`;
  gateCount: number;
  byteLength: number;
  /** SHA-256 of the raw netlist bytes */
  netlistSha256: string;
  ruleText: string;
  /** Plain statement of where this version stands against the publication */
  caveat: string | null;
  /** How many of the 1,616 valid profiles this circuit finds eligible */
  eligibleProfiles: number;
  nIn: number;
  nOut: number;
  pins: string;
  pinNames: readonly string[];
  /** indices of pins this version applies that are not found in the publication */
  unsourcedPins: readonly number[];
  circuit: {
    status: 'compiled' | 'live';
    processor: string | null;
    circuitId: number | null;
    record: LiveCircuitRecord | null;
    /** Why a live record was refused, when one was */
    problem: string | null;
  };
  /** The independent checker for this version — never shares code with the compiler. */
  describe: (v: BispVector) => boolean;
  /** Where the checker's constants come from */
  checkedAgainst: 'published-literal' | 'cut-offs-only-literal' | 'parameterised';
}

export class UnknownRuleError extends Error {}

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const LIVE_FILE = process.env.LIVE_CIRCUITS_FILE ?? path.join(repoRoot, 'evidence/circuit-live.json');

const EXCLUSION_NAMES: { [K in keyof Exclusions]: string } = {
  govtEmployee: 'govtEmployee',
  govtEmployeeSpouse: 'govtEmployeeSpouse',
  largeLandholder: 'largeLandholder',
};

export function ruleText(t: Readonly<Thresholds>, exclusions: Readonly<Exclusions> = BISP_EXCLUSIONS): string {
  const standard = `pmt ≤ ${t.standard}`;
  const income =
    t.pwd > t.standard ? `(${standard} ∨ (disabledMember ∧ pmt ≤ ${t.pwd}))` : standard;
  const applied = (Object.keys(EXCLUSION_NAMES) as (keyof Exclusions)[]).filter((k) => exclusions[k]);
  return applied.length === 0
    ? `eligible = ${income}`
    : `eligible = ${income} ∧ ${applied.map((k) => `¬${EXCLUSION_NAMES[k]}`).join(' ∧ ')}`;
}

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

let liveCache: { mtimeMs: number; at: number; records: Map<string, LiveCircuitRecord> } | null = null;

/**
 * Live circuit records, by ruleId. Re-read when the evidence file changes.
 *
 * Refuses anything that is not a mainnet record for X Layer: a local-fork
 * rehearsal writes the same shape with mode 'rehearsal-fork' and must never
 * be mistaken for a circuit that exists on mainnet.
 */
export function loadLiveCircuits(): Map<string, LiveCircuitRecord> {
  const allowRehearsal = process.env.ALLOW_REHEARSAL_LIVE === '1';
  if (!existsSync(LIVE_FILE)) {
    liveCache = null;
    return new Map();
  }
  const mtimeMs = statSync(LIVE_FILE).mtimeMs;
  if (liveCache && liveCache.mtimeMs === mtimeMs && Date.now() - liveCache.at < 5_000) {
    return liveCache.records;
  }
  const records = new Map<string, LiveCircuitRecord>();
  try {
    const parsed = JSON.parse(readFileSync(LIVE_FILE, 'utf8')) as LiveCircuitRecord[];
    for (const r of Array.isArray(parsed) ? parsed : []) {
      const modeOk = r.mode === 'mainnet' || (allowRehearsal && r.mode === 'rehearsal-fork');
      if (modeOk && r.chainId === 196 && typeof r.ruleId === 'string') records.set(r.ruleId, r);
    }
  } catch {
    /* malformed evidence file → treat as no live circuits */
  }
  liveCache = { mtimeMs, at: Date.now(), records };
  return records;
}

const compiledCache = new Map<string, CompiledRule>();
const exclusionsOf = (version: RuleVersion): Readonly<Exclusions> => version.exclusions;

function compile(version: RuleVersion): CompiledRule {
  const hit = compiledCache.get(version.ruleId);
  if (hit) return hit;

  const c = compileBisp(version.thresholds, version.exclusions);
  const published = version.label === 'PUBLISHED';
  const cutOnly = version.ruleId === CUT_ONLY_RULE_ID;
  const rule: CompiledRule = {
    ruleId: version.ruleId,
    label: version.label,
    version,
    records: c.records,
    netlist: c.netlist,
    gateCount: c.gateCount,
    byteLength: c.byteLength,
    netlistSha256: sha256(Buffer.from(c.netlist.slice(2), 'hex')),
    ruleText: ruleText(version.thresholds, version.exclusions),
    caveat: published ? SOURCING_CAVEAT : null,
    eligibleProfiles: allValidVectors().filter((x) => evalCombinational(c.records, BISP_NIN, BISP_NOUT, bitsFromPacked(x.vecHex, BISP_NIN))[0]).length,
    nIn: BISP_NIN,
    nOut: BISP_NOUT,
    pins: PINS,
    pinNames: PIN_NAMES,
    unsourcedPins: UNSOURCED_PINS.filter((pin) => {
      const flag = pin === 8 ? exclusionsOf(version).govtEmployee : pin === 9 ? exclusionsOf(version).govtEmployeeSpouse : exclusionsOf(version).largeLandholder;
      return flag;
    }),
    circuit: { status: 'compiled', processor: null, circuitId: null, record: null, problem: null },
    describe: published
      ? rulePublished
      : cutOnly
        ? ruleCutOffsOnly
        : (v) => ruleWithCutoffs(v, version.thresholds.standard, version.thresholds.pwd, version.exclusions),
    checkedAgainst: published ? 'published-literal' : cutOnly ? 'cut-offs-only-literal' : 'parameterised',
  };
  compiledCache.set(version.ruleId, rule);
  return rule;
}

/** All versions, with live-circuit state resolved. */
export function listRules(): CompiledRule[] {
  const live = loadLiveCircuits();
  return RULE_VERSIONS.map((version) => {
    const rule = compile(version);
    const rec = live.get(version.ruleId);
    if (!rec) {
      // `compile()` caches this object and this function mutates it, so a
      // previous call may have marked it live. With no record now it is not
      // live: reset it, so a removed or rejected evidence file can never
      // leave a stale 'live' status behind on a cached rule.
      rule.circuit = { status: 'compiled', processor: null, circuitId: null, record: null, problem: null };
      return rule;
    }
    // A live record is only honoured if the circuit on record is THESE bytes.
    const sameBytes = rec.netlistSha256 === rule.netlistSha256;
    rule.circuit = sameBytes
      ? { status: 'live', processor: rec.processor, circuitId: rec.circuitId, record: rec, problem: null }
      : { status: 'compiled', processor: null, circuitId: null, record: rec, problem: 'live record is for different netlist bytes' };
    return rule;
  });
}

export function getRule(ruleId: string): CompiledRule {
  const version = RULE_VERSIONS.find((r) => r.ruleId === ruleId);
  if (!version) throw new UnknownRuleError(`unknown rule version: ${ruleId}`);
  return listRules().find((r) => r.ruleId === ruleId)!;
}

export function publishedRule(): CompiledRule {
  return getRule(PUBLISHED_RULE_ID);
}

/**
 * Registry integrity, asserted at start-up and in tests: the PUBLISHED
 * version's cut-offs in the registry, the literals in the description, and
 * the compiler default must all be the published pair. Three separate
 * sources; a drift between any two is a fault.
 */
export function registryIntegrity(): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const published = RULE_VERSIONS.filter((r) => r.label === 'PUBLISHED');
  if (published.length !== 1) problems.push(`expected exactly one PUBLISHED version, found ${published.length}`);
  const p = published[0];
  if (p) {
    if (p.thresholds.standard !== PUBLISHED_CUTOFFS.standard || p.thresholds.pwd !== PUBLISHED_CUTOFFS.pwd) {
      problems.push('registry cut-offs for the PUBLISHED version differ from the literals in src/description');
    }
    if (!p.citation) problems.push('the PUBLISHED version carries no citation');
  }
  if (BISP_THRESHOLDS.standard !== PUBLISHED_CUTOFFS.standard || BISP_THRESHOLDS.pwd !== PUBLISHED_CUTOFFS.pwd) {
    problems.push('compiler default cut-offs differ from the literals in src/description');
  }
  for (const r of RULE_VERSIONS) {
    if (r.label === 'HYPOTHETICAL' && r.citation) problems.push(`${r.ruleId} is HYPOTHETICAL but carries a citation`);
    if (r.label === 'PUBLISHED' && r.ruleId !== PUBLISHED_RULE_ID) problems.push(`${r.ruleId} is PUBLISHED but is not ${PUBLISHED_RULE_ID}`);
  }
  if (new Set(RULE_VERSIONS.map((r) => r.ruleId)).size !== RULE_VERSIONS.length) problems.push('duplicate ruleId');
  return { ok: problems.length === 0, problems };
}
