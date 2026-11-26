/**
 * FR-02 — recompile and byte-compare BEFORE any determination.
 *
 * A live rule is only trusted while the circuit on chain still holds exactly
 * the bytes this registry compiled. Before a determination runs against a
 * live circuit the on-chain netlist is read back (pinned to a block hash)
 * and compared byte-for-byte with the compiled artifact. A mismatch means
 * the circuit on chain is not the rule in the registry: every determination
 * for that rule is withheld until a later read matches again.
 *
 * Circuit bytes are written once at tape-out, so this can only fail if the
 * circuit id or processor on record is wrong, or a node is serving bad
 * state. It is checked anyway and never skipped — the check is cheap and
 * the claim it protects is the whole product.
 */
import type { PublicClient } from 'viem';
import { client } from '../chain/client.js';
import { processorAbi } from '../chain/abi.js';
import { pinnedRead } from '../chain/pinnedCall.js';
import type { CompiledRule } from './rules.js';

export type Fr02Status = 'not_applicable' | 'verified' | 'mismatch' | 'unverified';

export interface Fr02State {
  ruleId: string;
  status: Fr02Status;
  blockHash: string | null;
  blockNumber: string | null;
  checkedAt: number | null;
  /** How long a passing check stays valid before it must be repeated */
  ttlMs: number;
}

const TTL_MS = Number(process.env.FR02_TTL_MS ?? 5 * 60_000);
const states = new Map<string, Fr02State>();

function isLive(rule: CompiledRule): rule is CompiledRule & {
  circuit: CompiledRule['circuit'] & { status: 'live'; processor: `0x${string}`; circuitId: number };
} {
  return rule.circuit.status === 'live' && rule.circuit.processor !== null && rule.circuit.circuitId !== null;
}

export function fr02State(rule: CompiledRule): Fr02State {
  return (
    states.get(rule.ruleId) ?? {
      ruleId: rule.ruleId,
      status: 'not_applicable',
      blockHash: null,
      blockNumber: null,
      checkedAt: null,
      ttlMs: TTL_MS,
    }
  );
}

/** Drop cached verdicts (tests, and after a tape-out lands). */
export function resetFr02(ruleId?: string): void {
  if (ruleId) states.delete(ruleId);
  else states.clear();
}

/**
 * Make sure the live circuit's bytes were verified against the compiled
 * netlist recently. Re-reads when stale or when `force` is set.
 */
export async function ensureNetlistVerified(
  rule: CompiledRule,
  opts: { client?: PublicClient; force?: boolean } = {},
): Promise<Fr02State> {
  const prev = states.get(rule.ruleId);
  if (!isLive(rule)) {
    const na: Fr02State = { ruleId: rule.ruleId, status: 'not_applicable', blockHash: null, blockNumber: null, checkedAt: null, ttlMs: TTL_MS };
    states.set(rule.ruleId, na);
    return na;
  }
  if (!opts.force && prev?.status === 'verified' && prev.checkedAt !== null && Date.now() - prev.checkedAt < TTL_MS) {
    return prev;
  }

  const c = opts.client ?? client;
  try {
    const head = await c.getBlock({ blockTag: 'latest' });
    const onChain = (await pinnedRead({
      client: c,
      address: rule.circuit.processor,
      abi: processorAbi,
      functionName: 'netlist',
      args: [BigInt(rule.circuit.circuitId)],
      blockHash: head.hash,
    })) as string;
    const matches = onChain.toLowerCase() === rule.netlist.toLowerCase();
    const state: Fr02State = {
      ruleId: rule.ruleId,
      status: matches ? 'verified' : 'mismatch',
      blockHash: head.hash,
      blockNumber: head.number.toString(),
      checkedAt: Date.now(),
      ttlMs: TTL_MS,
    };
    states.set(rule.ruleId, state);
    return state;
  } catch {
    // Could not read. A previously observed mismatch stays a mismatch; a
    // previously passing check that has gone stale is no longer a pass.
    const state: Fr02State = {
      ruleId: rule.ruleId,
      status: prev?.status === 'mismatch' ? 'mismatch' : 'unverified',
      blockHash: prev?.blockHash ?? null,
      blockNumber: prev?.blockNumber ?? null,
      checkedAt: prev?.checkedAt ?? null,
      ttlMs: TTL_MS,
    };
    states.set(rule.ruleId, state);
    return state;
  }
}
