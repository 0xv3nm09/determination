/**
 * Rehearsal evidence — what was proven on a local fork, and nothing more.
 *
 * `npm run tapeout:rehearse` and `npm run anchor:rehearse` write JSON files
 * into evidence/. This reads them back for the UI so a rehearsal can be
 * shown for what it is: the whole flow proven against real contract code on
 * a local fork of X Layer mainnet. It is NOT on-chain verification and every
 * field here is labelled rehearsal-fork.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const evidenceDir = path.join(repoRoot, 'evidence');

export interface RehearsalTapeout {
  ruleId: string;
  label: string;
  gateCount: number;
  circuitId: number;
  readBackMatches: boolean;
  total: number;
  chainAgreesWithLocal: number;
  blockNumber: string;
  ok: boolean;
}

export interface RehearsalSummary {
  mode: 'rehearsal-fork';
  note: string;
  ranAt: number | null;
  tapeouts: RehearsalTapeout[];
  /** the three-way sweep the server code ran against the fork */
  sweep: { total: number; threeWayAgrees: number; legs: number; blockNumber: string | null } | null;
  /** determinations the server code issued with FR-02 and FR-04 active */
  determinations: { pmt: number; decision: string; fr02: string | null; corroborated: boolean | null }[];
  anchor: { ranAt: number; checks: { name: string; pass: boolean }[]; seq: number } | null;
}

function readJson<T>(dir: string, name: string): T | null {
  const file = path.join(dir, name);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function readRehearsal(dir: string = evidenceDir): RehearsalSummary | null {
  interface TapeoutFile {
    mode: string;
    ranAt: number;
    note?: string;
    tapeouts: {
      ruleId: string; label: string; ok: boolean; circuitId: number;
      netlist: never; gateCount?: number;
      readBackMatches: boolean;
      sweep: { total: number; chainAgreesWithLocal: number; blockNumber: string };
    }[];
    sweep: { total: number; threeWayAgrees: number; legs: number; blockNumber: string | null } | null;
    determinations: { pmt: number; decision: string; fr02: string | null; corroborated: boolean | null }[];
  }
  interface AnchorFile {
    mode: string;
    ranAt: number;
    anchor: { seq: number };
    checks: { name: string; pass: boolean }[];
  }

  const tapeout = readJson<TapeoutFile>(dir, 'tapeout-rehearsal.json');
  const anchor = readJson<AnchorFile>(dir, 'anchor-rehearsal-run.json');
  // A file that does not say it is a rehearsal is not treated as one.
  if ((!tapeout || tapeout.mode !== 'rehearsal-fork') && (!anchor || anchor.mode !== 'rehearsal-fork')) return null;

  return {
    mode: 'rehearsal-fork',
    note: 'REHEARSAL ONLY — run on a local anvil fork of X Layer mainnet with real contract code. Nothing here exists on mainnet and none of it is claimed as on-chain verification.',
    ranAt: tapeout?.ranAt ?? anchor?.ranAt ?? null,
    tapeouts: (tapeout?.mode === 'rehearsal-fork' ? tapeout.tapeouts : []).map((t) => ({
      ruleId: t.ruleId,
      label: t.label,
      gateCount: t.gateCount ?? 0,
      circuitId: t.circuitId,
      readBackMatches: t.readBackMatches,
      total: t.sweep.total,
      chainAgreesWithLocal: t.sweep.chainAgreesWithLocal,
      blockNumber: t.sweep.blockNumber,
      ok: t.ok,
    })),
    sweep: tapeout?.mode === 'rehearsal-fork' ? tapeout.sweep : null,
    determinations: tapeout?.mode === 'rehearsal-fork' ? tapeout.determinations : [],
    anchor:
      anchor?.mode === 'rehearsal-fork'
        ? { ranAt: anchor.ranAt, checks: anchor.checks, seq: anchor.anchor.seq }
        : null,
  };
}
