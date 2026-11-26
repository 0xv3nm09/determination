/**
 * Rehearsal evidence is shown for exactly what it is. These tests pin the
 * boundary: a file only counts as a rehearsal if it says so, and the
 * summary never stops saying so.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readRehearsal } from '../src/tapeout/evidence.js';

const dir = () => mkdtempSync(path.join(tmpdir(), 'rehearsal-'));
const write = (d: string, name: string, data: unknown) => writeFileSync(path.join(d, name), JSON.stringify(data));

const tapeoutRehearsal = (over: Record<string, unknown> = {}) => ({
  mode: 'rehearsal-fork',
  ranAt: 1_700_000_000_000,
  note: 'REHEARSAL ONLY.',
  tapeouts: [
    {
      ruleId: 'BISP-KAFAALAT-V2', label: 'PUBLISHED', ok: true, circuitId: 31, readBackMatches: true,
      sweep: { total: 1616, chainAgreesWithLocal: 1616, blockNumber: '76917557' },
    },
    {
      ruleId: 'BISP-KAFAALAT-V2-C30', label: 'HYPOTHETICAL', ok: false, circuitId: 32, readBackMatches: true,
      sweep: { total: 1616, chainAgreesWithLocal: 1615, blockNumber: '76917559' },
    },
  ],
  sweep: { total: 1616, threeWayAgrees: 1616, legs: 3, blockNumber: '76917565' },
  determinations: [{ pmt: 24, decision: 'ELIGIBLE', fr02: 'verified', corroborated: true }],
  ...over,
});
const anchorRehearsal = () => ({
  mode: 'rehearsal-fork', ranAt: 1_700_000_000_001, anchor: { seq: 7 },
  checks: [{ name: 'status matches', pass: true }, { name: 'a wrong root is a MISMATCH', pass: true }],
});

describe('rehearsal evidence', () => {
  it('is absent on a fresh install', () => {
    expect(readRehearsal(dir())).toBeNull();
  });

  it('summarises what the rehearsals proved', () => {
    const d = dir();
    write(d, 'tapeout-rehearsal.json', tapeoutRehearsal());
    write(d, 'anchor-rehearsal-run.json', anchorRehearsal());
    const r = readRehearsal(d)!;
    expect(r.mode).toBe('rehearsal-fork');
    expect(r.note).toMatch(/REHEARSAL ONLY/);
    expect(r.note).toMatch(/none of it is claimed as on-chain verification|not claimed as on-chain verification/);
    expect(r.tapeouts).toEqual([
      { ruleId: 'BISP-KAFAALAT-V2', label: 'PUBLISHED', gateCount: 0, circuitId: 31, readBackMatches: true, total: 1616, chainAgreesWithLocal: 1616, blockNumber: '76917557', ok: true },
      { ruleId: 'BISP-KAFAALAT-V2-C30', label: 'HYPOTHETICAL', gateCount: 0, circuitId: 32, readBackMatches: true, total: 1616, chainAgreesWithLocal: 1615, blockNumber: '76917559', ok: false },
    ]);
    expect(r.sweep).toEqual({ total: 1616, threeWayAgrees: 1616, legs: 3, blockNumber: '76917565' });
    expect(r.determinations).toEqual([{ pmt: 24, decision: 'ELIGIBLE', fr02: 'verified', corroborated: true }]);
    expect(r.anchor).toEqual({ ranAt: 1_700_000_000_001, checks: [{ name: 'status matches', pass: true }, { name: 'a wrong root is a MISMATCH', pass: true }], seq: 7 });
    expect(r.ranAt).toBe(1_700_000_000_000);
  });

  it('never passes a mainnet-shaped file off as a rehearsal, or the reverse', () => {
    const d = dir();
    write(d, 'tapeout-rehearsal.json', tapeoutRehearsal({ mode: 'mainnet' }));
    expect(readRehearsal(d)).toBeNull();

    const d2 = dir();
    write(d2, 'tapeout-rehearsal.json', tapeoutRehearsal({ mode: 'mainnet' }));
    write(d2, 'anchor-rehearsal-run.json', anchorRehearsal());
    const onlyAnchor = readRehearsal(d2)!;
    expect(onlyAnchor.mode).toBe('rehearsal-fork');
    expect(onlyAnchor.tapeouts).toEqual([]); // the non-rehearsal tape-out file contributes nothing
    expect(onlyAnchor.anchor?.checks).toHaveLength(2);
  });

  it('survives a corrupt file', () => {
    const d = dir();
    writeFileSync(path.join(d, 'tapeout-rehearsal.json'), '{broken');
    write(d, 'anchor-rehearsal-run.json', anchorRehearsal());
    expect(readRehearsal(d)?.anchor?.seq).toBe(7);
  });
});
