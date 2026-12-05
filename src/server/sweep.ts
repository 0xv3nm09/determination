/**
 * The exhaustive sweep — the counterexample log (FR-07 / FR-08).
 *
 * Every valid vector — 101 PMT scores × 2⁴ flags = 1,616 — is evaluated by:
 *
 *   leg 1  the compiled netlist                         (local)
 *   leg 2  the rule's independent description            (local)
 *   leg 3  the same circuit, taped out, via X Layer eval() (on chain, optional)
 *
 * The description never shares code with the compiler (guarded by
 * src/verify/description-isolation.ts). For the PUBLISHED version it is the
 * publication itself, with its own literals.
 *
 * Leg 3 exists only once the circuit is live. Without it the sweep is a
 * two-leg sweep and is labelled as one — never presented as three-leg. With
 * it, every vector is evaluated at ONE pinned block hash, which makes the
 * whole sweep a single reproducible artifact.
 *
 * Disagreements are distinguished, because they mean different things:
 *   netlist_vs_description  the circuit does not implement the rule
 *   chain_vs_netlist        the local engine disagrees with the chain
 *   chain_unavailable       RPC weather — not evidence either way
 */
import type { PublicClient } from 'viem';
import { PRIMARY_RPC, client, isLocalRpc } from '../chain/client.js';
import { evalVectorsOnChain } from '../chain/onchainEval.js';
import { evalCombinational } from '../engine/netlist.js';
import { PUBLISHED_RULE_ID, getRule } from '../registry/rules.js';
import { allValidVectors, bitsFromPacked } from '../rule/space.js';
import { db } from './db.js';
import { append } from './ledger.js';

export type RowStatus = 'agree' | 'netlist_vs_description' | 'chain_vs_netlist' | 'chain_unavailable';
export type ChainNode = 'none' | 'xlayer' | 'fork-rehearsal';

export interface SweepSummary {
  sweepId: number;
  ruleId: string;
  ts: number;
  /** 2 when the on-chain leg did not run, 3 when it did */
  legs: 2 | 3;
  chain: ChainNode;
  blockHash: string | null;
  blockNumber: string | null;
  total: number;
  /** circuitOut === descriptionOut */
  netlistAgrees: number;
  chainAnswered: number;
  /** chainOut === circuitOut, among answered */
  chainAgrees: number;
  /** Agreements across the legs that ACTUALLY ran — netlistAgrees for a two-leg sweep. */
  agrees: number;
  /**
   * Only set when all three legs ran; null otherwise. A two-leg sweep must not
   * serve a number under this name: the API is read directly, and a reader who
   * sees `threeWayAgrees: 1616` next to `legs: 2` has been told something false.
   */
  threeWayAgrees: number | null;
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  checkedAgainst: 'published-literal' | 'cut-offs-only-literal' | 'parameterised';
  /** one counterexample of each kind at most */
  disagreements: Record<RowStatus, number>;
}

export interface CounterexampleRow {
  id: number;
  sweepId: number;
  pmt: number;
  disabledMember: number;
  govtEmployee: number;
  govtEmployeeSpouse: number;
  largeLandholder: number;
  vecHex: string;
  circuitOut: number;
  descriptionOut: number;
  chainOut: number | null;
  status: RowStatus;
}

interface SweepRow {
  sweepId: number;
  ruleId: string;
  ts: number;
  legs: number;
  chain: ChainNode;
  blockHash: string | null;
  blockNumber: string | null;
  total: number;
  netlistAgrees: number;
  chainAnswered: number;
  chainAgrees: number;
  threeWayAgrees: number;
  netlistSha256: string;
  gateCount: number;
  byteLength: number;
  checkedAgainst: 'published-literal' | 'cut-offs-only-literal' | 'parameterised';
}

const count = (sweepId: number, status: RowStatus): number =>
  (
    db
      .prepare<[number, string], { n: number }>('SELECT COUNT(*) AS n FROM counterexamples WHERE sweepId = ? AND status = ?')
      .get(sweepId, status) ?? { n: 0 }
  ).n;

export function summaryFromRow(r: SweepRow): SweepSummary {
  return {
    sweepId: r.sweepId,
    ruleId: r.ruleId,
    ts: r.ts,
    legs: r.legs === 3 ? 3 : 2,
    chain: r.chain,
    blockHash: r.blockHash,
    blockNumber: r.blockNumber,
    total: r.total,
    netlistAgrees: r.netlistAgrees,
    chainAnswered: r.chainAnswered,
    chainAgrees: r.chainAgrees,
    agrees: r.legs === 3 ? r.threeWayAgrees : r.netlistAgrees,
    threeWayAgrees: r.legs === 3 ? r.threeWayAgrees : null,
    netlistSha256: r.netlistSha256,
    gateCount: r.gateCount,
    byteLength: r.byteLength,
    checkedAgainst: r.checkedAgainst,
    disagreements: {
      agree: count(r.sweepId, 'agree'),
      netlist_vs_description: count(r.sweepId, 'netlist_vs_description'),
      chain_vs_netlist: count(r.sweepId, 'chain_vs_netlist'),
      chain_unavailable: count(r.sweepId, 'chain_unavailable'),
    },
  };
}

/** How many legs this sweep actually has, in words the UI can print. */
export function legsLabel(s: SweepSummary): string {
  if (s.legs === 2) return '2-of-3 · circuit not live';
  const node = s.chain === 'fork-rehearsal' ? 'local fork rehearsal (not mainnet)' : 'X Layer mainnet';
  const unreachable = s.total - s.chainAnswered;
  return unreachable === 0 ? `3-of-3 · ${node}` : `2-of-3 · chain unavailable for ${unreachable}/${s.total} vectors`;
}

/** Sweep ids are never reused, even after cached rows are dropped. */
function nextSweepId(): number {
  const fromSweeps = (db.prepare<[], { m: number | null }>('SELECT MAX(sweepId) AS m FROM sweeps').get()?.m ?? 0);
  const fromRows = (db.prepare<[], { m: number | null }>('SELECT MAX(sweepId) AS m FROM counterexamples').get()?.m ?? 0);
  const fromLedger =
    (
      db
        .prepare<[], { m: number | null }>(
          "SELECT MAX(CAST(json_extract(payload, '$.sweepId') AS INTEGER)) AS m FROM ledger WHERE kind = 'sweep'",
        )
        .get() ?? { m: null }
    ).m ?? 0;
  return Math.max(fromSweeps, fromRows, fromLedger) + 1;
}

/**
 * Run the full exhaustive sweep for one rule version and store every row.
 * The local legs are pure math. The on-chain leg runs only when asked AND
 * the version is live; otherwise the sweep is honestly a two-leg sweep.
 */
export async function runSweep(
  ruleId: string = PUBLISHED_RULE_ID,
  opts: { onChain?: boolean; client?: PublicClient } = {},
): Promise<SweepSummary> {
  const rule = getRule(ruleId);
  const vectors = allValidVectors();
  const live = rule.circuit.status === 'live' && rule.circuit.processor !== null && rule.circuit.circuitId !== null;
  const chainClient = opts.client ?? client;

  let chain: Awaited<ReturnType<typeof evalVectorsOnChain>> | null = null;
  if (opts.onChain && live) {
    chain = await evalVectorsOnChain({
      client: chainClient,
      processor: rule.circuit.processor as `0x${string}`,
      circuitId: rule.circuit.circuitId as number,
      vectors: vectors.map((x) => x.vecHex),
    });
  }

  const sweepId = nextSweepId();
  const ts = Date.now();
  const insert = db.prepare(
    `INSERT INTO counterexamples
     (sweepId, ts, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder,
      vecHex, circuitOut, publishedOut, chainOut, status, ruleId)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const tallies = db.transaction(() => {
    const disagreements: Record<RowStatus, number> = {
      agree: 0,
      netlist_vs_description: 0,
      chain_vs_netlist: 0,
      chain_unavailable: 0,
    };
    let chainAnswered = 0;
    let chainAgrees = 0;
    vectors.forEach((x, i) => {
      const circuitOut = evalCombinational(rule.records, rule.nIn, rule.nOut, bitsFromPacked(x.vecHex, rule.nIn))[0] ? 1 : 0;
      const descriptionOut = rule.describe(x.v) ? 1 : 0;
      const chainHex = chain ? chain.outputs[i] : null;
      const chainOut = chainHex === null || chainHex === undefined ? null : bitsFromPacked(chainHex, rule.nOut)[0] ? 1 : 0;

      let status: RowStatus;
      if (circuitOut !== descriptionOut) status = 'netlist_vs_description';
      else if (chain && chainOut === null) status = 'chain_unavailable';
      else if (chainOut !== null && chainOut !== circuitOut) status = 'chain_vs_netlist';
      else status = 'agree';
      disagreements[status]++;
      if (chainOut !== null) {
        chainAnswered++;
        if (chainOut === circuitOut) chainAgrees++;
      }

      insert.run(
        sweepId,
        ts,
        x.v.pmt,
        x.v.disabledMember ? 1 : 0,
        x.v.govtEmployee ? 1 : 0,
        x.v.govtEmployeeSpouse ? 1 : 0,
        x.v.largeLandholder ? 1 : 0,
        x.vecHex,
        circuitOut,
        descriptionOut,
        chainOut,
        status,
        rule.ruleId,
      );
    });
    return { disagreements, chainAnswered, chainAgrees };
  });

  const t = tallies();
  const netlistAgrees = t.disagreements.agree + t.disagreements.chain_vs_netlist + t.disagreements.chain_unavailable;
  const threeWayAgrees = chain ? t.disagreements.agree : netlistAgrees;
  // Which node answered leg 3 is decided by the RPC in use — a local fork is
  // never reported as mainnet.
  const node: ChainNode = chain ? (isLocalRpc(PRIMARY_RPC) ? 'fork-rehearsal' : 'xlayer') : 'none';

  db.prepare(
    `INSERT INTO sweeps
     (sweepId, ruleId, ts, legs, chain, blockHash, blockNumber, total, netlistAgrees,
      chainAnswered, chainAgrees, threeWayAgrees, netlistSha256, gateCount, byteLength, checkedAgainst)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    sweepId,
    rule.ruleId,
    ts,
    chain ? 3 : 2,
    node,
    chain?.blockHash ?? null,
    chain?.blockNumber ?? null,
    vectors.length,
    netlistAgrees,
    t.chainAnswered,
    t.chainAgrees,
    threeWayAgrees,
    rule.netlistSha256,
    rule.gateCount,
    rule.byteLength,
    rule.checkedAgainst,
  );

  const summary = summaryFromRow(
    db.prepare<[number], SweepRow>('SELECT * FROM sweeps WHERE sweepId = ?').get(sweepId)!,
  );
  // Retention: the sweep is deterministic, so an old one adds nothing a
  // re-run cannot produce — keep the latest few per rule so the table cannot
  // grow without bound under a judge's cursor.
  const publicDemo = /^(1|true|yes|on)$/i.test(process.env.PUBLIC_DEMO ?? '');
  const keep = Number(process.env.SWEEP_RETAIN_PER_RULE ?? (publicDemo ? 1 : 5));
  db.prepare(
    `DELETE FROM counterexamples WHERE ruleId = ? AND sweepId NOT IN (
       SELECT sweepId FROM sweeps WHERE ruleId = ? ORDER BY sweepId DESC LIMIT ?)`,
  ).run(rule.ruleId, rule.ruleId, keep);
  db.prepare(
    `DELETE FROM sweeps WHERE ruleId = ? AND sweepId NOT IN (
       SELECT sweepId FROM sweeps WHERE ruleId = ? ORDER BY sweepId DESC LIMIT ?)`,
  ).run(rule.ruleId, rule.ruleId, keep);

  append('sweep', {
    sweepId,
    ruleId: rule.ruleId,
    label: rule.label,
    legs: summary.legs,
    chain: node,
    blockHash: summary.blockHash,
    total: summary.total,
    netlistAgrees,
    chainAgrees: t.chainAgrees,
    threeWayAgrees,
    disagreements: t.disagreements,
    netlistSha256: rule.netlistSha256,
    gateCount: rule.gateCount,
    description: `compiled netlist vs ${rule.checkedAgainst === 'published-literal' ? 'the published description' : 'parameterised description'}`,
  });
  return summary;
}

const selectSummary = () => 'SELECT * FROM sweeps';

export function sweepById(sweepId: number): SweepSummary | null {
  const row = db.prepare<[number], SweepRow>(`${selectSummary()} WHERE sweepId = ?`).get(sweepId);
  return row ? summaryFromRow(row) : null;
}

export function latestSweep(ruleId: string = PUBLISHED_RULE_ID): SweepSummary | null {
  const row = db
    .prepare<[string], SweepRow>(`${selectSummary()} WHERE ruleId = ? ORDER BY sweepId DESC LIMIT 1`)
    .get(ruleId);
  return row ? summaryFromRow(row) : null;
}

export function listSweeps(ruleId?: string): SweepSummary[] {
  const rows = ruleId
    ? db.prepare<[string], SweepRow>(`${selectSummary()} WHERE ruleId = ? ORDER BY sweepId DESC LIMIT 50`).all(ruleId)
    : db.prepare<[], SweepRow>(`${selectSummary()} ORDER BY sweepId DESC LIMIT 100`).all();
  return rows.map(summaryFromRow);
}

const STATUS_ORDER: Record<RowStatus, number> = {
  netlist_vs_description: 0,
  chain_vs_netlist: 1,
  chain_unavailable: 2,
  agree: 3,
};

/** Rows of one sweep. Disagreements always come first, whatever the limit. */
export function sweepRows(sweepId: number, opts: { limit?: number; status?: RowStatus | 'disagreement' } = {}): CounterexampleRow[] {
  const limit = opts.limit ?? 500;
  type Row = CounterexampleRow & { publishedOut: number };
  const order = 'ORDER BY sweepId, pmt, disabledMember, govtEmployee, govtEmployeeSpouse, largeLandholder';
  const rows =
    opts.status === 'disagreement'
      ? db
          .prepare<[number], Row>(`SELECT * FROM counterexamples WHERE sweepId = ? AND status != 'agree' ${order}`)
          .all(sweepId)
      : opts.status
        ? db
            .prepare<[number, string], Row>(`SELECT * FROM counterexamples WHERE sweepId = ? AND status = ? ${order}`)
            .all(sweepId, opts.status)
        : db.prepare<[number], Row>(`SELECT * FROM counterexamples WHERE sweepId = ? ${order}`).all(sweepId);
  const sorted = [...rows].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.pmt - b.pmt || a.id - b.id);
  return sorted.slice(0, limit).map(({ publishedOut, ...rest }) => ({ ...rest, descriptionOut: publishedOut }));
}

/** Per-row evidence export — the full log, uncapped (FR-08). */
export function sweepCsv(sweepId: number): string {
  const s = sweepById(sweepId);
  const rows = sweepRows(sweepId, { limit: Number.MAX_SAFE_INTEGER });
  const header =
    'sweepId,ruleId,legs,chain,blockHash,pmt,disabledMember,govtEmployee,govtEmployeeSpouse,largeLandholder,vecHex,circuitOut,descriptionOut,chainOut,status';
  const lines = rows.map((r) =>
    [
      s?.sweepId,
      s?.ruleId,
      s?.legs,
      s?.chain,
      s?.blockHash,
      r.pmt,
      r.disabledMember,
      r.govtEmployee,
      r.govtEmployeeSpouse,
      r.largeLandholder,
      r.vecHex,
      r.circuitOut,
      r.descriptionOut,
      r.chainOut ?? '',
      r.status,
    ].join(','),
  );
  return [header, ...lines].join('\n') + '\n';
}
