/**
 * Gate-run artifact (audit H8): every platform gate writes its result here
 * when it runs, and the UI renders PASS claims from this file — never from
 * static JSX. Committed as evidence under evidence/gates.json.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const evidenceDir = path.resolve(here, '../../evidence');
const artifactPath = path.join(evidenceDir, 'gates.json');

export interface GateRun {
  gate: string;
  status: 'PASS' | 'FAIL';
  ts: number;
  detail: string;
  block?: string;
  counts?: Record<string, number | string>;
}

export function recordGate(run: Omit<GateRun, 'ts'> & { ts?: number }): GateRun {
  const full: GateRun = { ...run, ts: run.ts ?? Date.now() };
  mkdirSync(evidenceDir, { recursive: true });
  const all: Record<string, GateRun> = existsSync(artifactPath)
    ? (JSON.parse(readFileSync(artifactPath, 'utf8')) as Record<string, GateRun>)
    : {};
  all[run.gate] = full;
  writeFileSync(artifactPath, JSON.stringify(all, null, 2) + '\n');
  return full;
}

export function readGates(): Record<string, GateRun> {
  if (!existsSync(artifactPath)) return {};
  try {
    return JSON.parse(readFileSync(artifactPath, 'utf8')) as Record<string, GateRun>;
  } catch {
    return {};
  }
}
