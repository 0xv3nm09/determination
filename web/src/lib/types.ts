/** Shared API types — single source for the web app (audit C7). */

export interface GateRun {
  gate: string;
  status: 'PASS' | 'FAIL';
  ts: number;
  detail: string;
  block?: string;
  counts?: Record<string, number | string>;
}

export interface RegistryEntry {
  ruleId: string;
  ruleText: string;
  citation: string;
  pins: string;
  nIn: number;
  nOut: number;
  thresholds: { standard: number; pwd: number };
  gateCount: number;
  byteLength: number;
  netlistSha256: string;
  netlistHex: string;
  circuit: { status: 'compiled' | 'live'; processor: string | null; circuitId: number | null };
  livenessProbe: { processor: string; circuitId: number };
}

export interface Health {
  ok: boolean;
  chainId?: number;
  block?: { number: string; hash: string; ts: number };
  factory?: { address: string; cpuCount: string; sealed: boolean };
  processor?: {
    address: string;
    nextId: string;
    implementation: string | null;
    drift: { value: string | null; readStatus: 'ok' | 'not_proxy' | 'read_failed'; baseline: string | null; changed: boolean };
  };
  mode?: string;
  registry?: RegistryEntry;
  ledger?: { intact: boolean; length: number; brokenAt?: number };
  sweep?: { sweepId: number; total: number; agree: number; disagree: number; gateCount: number } | null;
  gates?: Record<string, GateRun>;
  stale?: unknown;
  staleAt?: number;
  error?: string;
}

export interface VerifyResult {
  decision: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'WITHHELD';
  withholdReason?: 'disagreement';
  vector: {
    pmt: number;
    disabledMember: boolean;
    govtEmployee: boolean;
    govtEmployeeSpouse: boolean;
    largeLandholder: boolean;
  };
  packed: string;
  localOutputBits: boolean[];
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  block: { number: string; hash: string };
  attestation: {
    claim: string;
    circuits: number;
    block?: string;
    ts: number;
    source: string;
  };
  liveness:
    | {
        processor: string;
        circuitId: number;
        onChainOutput: string;
        pinned: boolean;
        outcome: 'ok' | 'rpc_unreachable' | 'drift' | 'disagreement' | 'not_run';
      }
    | null;
  corroboration: null | { compared: boolean; matches: boolean };
  ledgerHash: string;
  ledgerPrevHash: string;
  ledgerSeq: number;
  receipt: string;
}

export const OKLINK = {
  address: (a: string) => `https://www.oklink.com/x-layer/address/${a}`,
  block: (h: string) => `https://www.oklink.com/x-layer/block/${h}`,
  tx: (h: string) => `https://www.oklink.com/x-layer/tx/${h}`,
};

export const short = (h: string | null | undefined, n = 10) =>
  h ? `${h.slice(0, n + 2)}…${h.slice(-4)}` : '—';

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json', ...init?.headers } : init?.headers,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}
