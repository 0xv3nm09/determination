/**
 * Attestation roots — canonical hashes over the project's three strongest
 * artifacts, so each can be timestamped on chain with `LedgerAnchor.attest`.
 *
 * The root must be recomputable by a third party from exported data alone:
 * the sweep CSV, the drift CSV and evidence/gates.json. That pins the exact
 * hash input for each — field order, separators, encodings — so a verifier
 * who rebuilds the artifact from the export gets the same bytes32.
 *
 * Kinds are keccak256 of a versioned label, so the event log can be filtered
 * by kind and a mismatched version can never be mistaken for a match.
 */
import { createHash, type Hash } from 'node:crypto';
import { keccak256, toBytes } from 'viem';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sweepById, sweepCsv } from './sweep.js';
import { computeDrift } from './drift.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

export type AttestKind = 'sweep.v1' | 'drift.v1' | 'gates.v1';

/** keccak256("sweep.v1") etc. — the `kind` param the contract indexes by. */
export function attestKind(kind: AttestKind): `0x${string}` {
  return keccak256(toBytes(kind));
}

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/**
 * A root over a streamed canonical byte stream. Every builder hashes the
 * exact bytes a third party would produce from the export.
 */
function finish(h: Hash): `0x${string}` {
  return `0x${h.digest('hex')}` as `0x${string}`;
}

/**
 * sweep.v1 — the root is sha256 of the sweep's own CSV export (the exact
 * bytes /api/counterexamples.csv serves), with the block hash the sweep was
 * pinned to prepended. The CSV carries every vector's three outputs, so this
 * one hash commits the full three-way result.
 */
export function sweepRoot(sweepId: number, pinnedBlockHash: string | null): { root: `0x${string}`; bytes: number } | null {
  const s = sweepById(sweepId);
  if (!s) return null;
  const csv = sweepCsv(sweepId);
  const h = createHash('sha256');
  h.update(`sweep.v1|${s.ruleId}|${pinnedBlockHash ?? ''}\n`);
  h.update(csv);
  return { root: finish(h), bytes: Buffer.byteLength(csv) };
}

/**
 * drift.v1 — sha256 over a canonical line per moved profile, sorted, plus
 * the two versions' identities. Recomputable from the drift CSV plus the
 * two rules' netlist hashes.
 */
export async function driftRoot(fromId: string, toId: string): Promise<{ root: `0x${string}`; moved: number } | null> {
  try {
    const d = await computeDrift(fromId, toId);
    const h = createHash('sha256');
    h.update(`drift.v1|${d.from.ruleId}|${d.from.netlistSha256}|${d.to.ruleId}|${d.to.netlistSha256}|${d.total}\n`);
    const sorted = [...d.moved].sort((a, b) => a.vecHex.localeCompare(b.vecHex) || a.pmt - b.pmt);
    for (const m of sorted) {
      h.update(`${m.vecHex},${m.fromOut},${m.toOut}\n`);
    }
    return { root: finish(h), moved: d.moved.length };
  } catch {
    return null;
  }
}

/**
 * gates.v1 — sha256 over evidence/gates.json exactly as served. Commits
 * every gate result and the block hashes they ran at.
 */
export function gatesRoot(): { root: `0x${string}`; bytes: number } | null {
  const file = path.join(repoRoot, 'evidence/gates.json');
  try {
    const raw = readFileSync(file);
    const h = createHash('sha256');
    h.update('gates.v1\n');
    h.update(raw);
    return { root: finish(h), bytes: raw.length };
  } catch {
    return null;
  }
}

/** One attested record, read back from Attested event logs. */
export interface AttestationRecord {
  kind: AttestKind;
  kindHash: `0x${string}`;
  root: `0x${string}`;
  by: `0x${string}`;
  tx: `0x${string}`;
  blockNumber: string;
  at: number;
}

/** The fields readAttestations needs, wide enough for viem's Log type. */
interface RawLog {
  blockNumber: bigint | string | null;
  transactionHash: `0x${string}` | null;
  topics: readonly `0x${string}`[];
  data: `0x${string}`;
}

/** Minimal fetcher — method syntax stays bivariant against viem's generic getLogs. */
interface LogFetcher {
  getLogs(args: unknown): Promise<unknown[]>;
  /** Optional: when present the scan is paginated (see WINDOW below). */
  getBlockNumber?(): Promise<bigint>;
}

/**
 * Public RPC limits, both met the hard way on X Layer mainnet:
 * - getLogs refuses a range wider than ~100 blocks here (not the ~10k most
 *   nodes allow), so an unpaginated scan starts failing within minutes of
 *   deploying — and reads as "no attestations", never as "range too wide".
 * - getLogs WITH a topics filter returns empty on this RPC even for logs
 *   that an unfiltered call returns. anvil honours topics, which is why a
 *   fork rehearsal could not catch either. So: scan unfiltered per 100-block
 *   window and filter by kind and sender here, client-side. The contract
 *   emits only Anchored and Attested, so unfiltered logs are exactly the
 *   records this function decodes.
 */
const WINDOW = 90n;

/**
 * Read Attested events for the anchorer from the chain. The event is the
 * record — this is how an attestation is verified after the fact.
 */
export async function readAttestations(
  publicClient: LogFetcher,
  contract: `0x${string}`,
  anchorer: `0x${string}`,
  fromBlock: bigint,
): Promise<AttestationRecord[]> {
  const kinds: AttestKind[] = ['sweep.v1', 'drift.v1', 'gates.v1'];
  const kindHashes = kinds.map((k) => attestKind(k));
  const byTopic = `0x000000000000000000000000${anchorer.slice(2).toLowerCase()}`;
  const logs: RawLog[] = [];
  const head = publicClient.getBlockNumber ? await publicClient.getBlockNumber() : null;
  if (head === null) {
    logs.push(...((await publicClient.getLogs({ address: contract, fromBlock, toBlock: 'latest' })) as RawLog[]));
  } else {
    for (let from = fromBlock; from <= head; from += WINDOW + 1n) {
      const to = from + WINDOW > head ? head : from + WINDOW;
      logs.push(...((await publicClient.getLogs({ address: contract, fromBlock: from, toBlock: to })) as RawLog[]));
    }
  }
  return logs
    .filter((log) => log.topics[0] === attestTopic0() && log.topics[2]?.toLowerCase() === byTopic)
    .map((log) => {
      const data = log.data.slice(2);
      const root = `0x${data.slice(0, 64)}` as `0x${string}`;
      const at = Number(BigInt(`0x${data.slice(64, 128)}`));
      const kindHash = (log.topics[1] ?? '0x') as `0x${string}`;
      const kind = kinds.find((k) => attestKind(k) === kindHash) ?? ('sweep.v1' as AttestKind);
      const block = log.blockNumber === null ? 0n : BigInt(log.blockNumber);
      return {
        kind,
        kindHash,
        root,
        by: (`0x${log.topics[2]!.slice(26)}` as `0x${string}`),
        tx: (log.transactionHash ?? '0x') as `0x${string}`,
        blockNumber: block.toString(),
        at: at * 1000,
      };
    })
    .filter((r) => kindHashes.includes(r.kindHash))
    .sort((a, b) => Number(BigInt(a.blockNumber) - BigInt(b.blockNumber)));
}

/** keccak256 of the Attested event signature — one fact, one definition. */
export function attestTopic0(): `0x${string}` {
  return keccak256(toBytes('Attested(bytes32,bytes32,address,uint256)'));
}

