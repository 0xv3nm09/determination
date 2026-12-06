/**
 * The HTTP API. Everything the web app and a third party can read.
 *
 * `buildApp()` returns a Fastify instance that is NOT listening, so tests
 * can drive it with `inject()`. src/server/index.ts starts it.
 *
 * Write paths: POST /api/verify (ledger append), POST /api/sweep,
 * POST /api/drift, POST /api/circuits/:p/scan. None of them signs
 * anything. The only code that signs lives in src/tapeout and src/anchor
 * and is reached solely from the CLI, behind the spend guard.
 */
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keccak256, toBytes } from 'viem';
import { FACTORY, ORDERGUARD, client } from '../chain/client.js';
import { beaconAbi, factoryAbi, processorAbi } from '../chain/abi.js';
import { readGates } from '../verify/gates-artifact.js';
import { PUBLISHED_RULE_ID, UnknownRuleError, getRule, listRules, publishedRule, registryIntegrity, type CompiledRule } from '../registry/rules.js';
import { ensureNetlistVerified, fr02State } from '../registry/fr02.js';
import { BISP_VALID_VECTORS } from '../rule/space.js';
import { append, entries, verifyChain } from './ledger.js';
import { anchorStatus, type AnchorStatus } from './anchor.js';
import {
  CorroborationUnavailableError,
  ValidationError,
  determine,
  recentDeterminations,
  reverify,
  traceRule,
} from './verify.js';
import { latestSweep, legsLabel, listSweeps, runSweep, sweepById, sweepCsv, sweepRows, type RowStatus } from './sweep.js';
import { computeDrift, driftCsv } from './drift.js';
import { buildTapeoutPlan, planToJSON } from '../tapeout/plan.js';
import { readRehearsal } from '../tapeout/evidence.js';
import { scanProcessor } from './census.js';
import { db } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '../../data');
const snapshotPath = path.join(dataDir, 'health-snapshot.json');
const webDist = path.resolve(here, '../../web/dist');

const isAddr = (s: string): s is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(s);

// ---------- rate limiting: per key, per minute, in memory ----------
const hits = new Map<string, { n: number; reset: number }>();
function rateLimited(key: string, limit: number): boolean {
  const now = Date.now();
  if (hits.size > 10_000) {
    // prune expired windows so the map can't grow unbounded under spoofed keys
    for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  }
  const h = hits.get(key);
  if (!h || now > h.reset) {
    hits.set(key, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n++;
  return h.n > limit;
}
const VERIFY_PER_MIN = Number(process.env.RATE_LIMIT_PER_MIN ?? 30);
/** A local sweep is 1,616 evaluations and 1,616 stored rows — never something to hammer either. */
const SWEEP_PER_MIN = Number(process.env.SWEEP_PER_MIN ?? 6);
/** An on-chain sweep is also 1,616 RPC calls against a rate-limited public endpoint. */
const CHAIN_SWEEP_PER_MIN = Number(process.env.CHAIN_SWEEP_PER_MIN ?? 3);
/** Judging deployment: tighter limits, minimal retention, census scan off. */
// Parsed explicitly: Boolean('false') is true, so the spelling most likely to
// be reached for in order to turn this OFF would have turned it on.
const PUBLIC_DEMO = /^(1|true|yes|on)$/i.test(process.env.PUBLIC_DEMO ?? '');

// ---------- kv ----------
function kvGet(key: string): string | null {
  return db.prepare<[string], { value: string }>('SELECT value FROM kv WHERE key = ?').get(key)?.value ?? null;
}
function kvSet(key: string, value: string): void {
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

// ---------- FR-11: processor implementation drift ----------
// EIP-1967 beacon slot — computed, never hardcoded: keccak256("eip1967.proxy.beacon") - 1
const EIP1967_BEACON_SLOT = (() => {
  const h = BigInt(keccak256(toBytes('eip1967.proxy.beacon')));
  return ('0x' + (h - 1n).toString(16).padStart(64, '0')) as `0x${string}`;
})();

/**
 * OrderGuard is a beacon proxy: implementation() lives on the BEACON, and
 * reverts on the proxy itself. Read the slot, resolve the beacon, read the
 * implementation there.
 */
async function readImplementation(): Promise<{
  value: string | null;
  beacon: string | null;
  readStatus: 'ok' | 'not_proxy' | 'read_failed';
}> {
  try {
    const raw = (await client.getStorageAt({ address: ORDERGUARD, slot: EIP1967_BEACON_SLOT })) ?? '0x';
    const beacon = ('0x' + raw.slice(26).padStart(40, '0')) as `0x${string}`;
    if (/^0x0{40}$/.test(beacon)) return { value: null, beacon: null, readStatus: 'not_proxy' };
    const impl = await client.readContract({ address: beacon, abi: beaconAbi, functionName: 'implementation' });
    return { value: impl as string, beacon, readStatus: 'ok' };
  } catch {
    return { value: null, beacon: null, readStatus: 'read_failed' };
  }
}

/** Drift is DETECTED against a stored baseline, not merely observed. */
function driftStatus(
  current: string | null,
  readStatus: 'ok' | 'not_proxy' | 'read_failed',
): { value: string | null; readStatus: 'ok' | 'not_proxy' | 'read_failed'; baseline: string | null; changed: boolean } {
  if (current === null || readStatus !== 'ok') {
    return { value: current, readStatus, baseline: kvGet('implBaseline'), changed: false };
  }
  let baseline = kvGet('implBaseline');
  if (!baseline) {
    kvSet('implBaseline', current); // freeze on first observation
    baseline = current;
  }
  return { value: current, readStatus, baseline, changed: baseline.toLowerCase() !== current.toLowerCase() };
}

// ---------- health (cached; the public RPC is rate-limited) ----------
let healthCache: { at: number; data: unknown } | null = null;
const HEALTH_TTL = 15_000;

function writeSnapshot(data: unknown): void {
  try {
    mkdirSync(dataDir, { recursive: true });
    writeFileSync(snapshotPath, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* best-effort */
  }
}

function readSnapshot(): { at: number; data: unknown } | null {
  try {
    if (!existsSync(snapshotPath)) return null;
    return JSON.parse(readFileSync(snapshotPath, 'utf8')) as { at: number; data: unknown };
  } catch {
    return null;
  }
}

export function ruleView(rule: CompiledRule) {
  return {
    ruleId: rule.ruleId,
    label: rule.label,
    title: rule.version.title,
    note: rule.version.note,
    ruleText: rule.ruleText,
    caveat: rule.caveat,
    eligibleProfiles: rule.eligibleProfiles,
    citation: rule.version.citation,
    pins: rule.pins,
    pinNames: [...rule.pinNames],
    unsourcedPins: [...rule.unsourcedPins],
    exclusions: { ...rule.version.exclusions },
    nIn: rule.nIn,
    nOut: rule.nOut,
    /** size of the declared input space — 101 PMT scores x 2^4 flags */
    validProfiles: BISP_VALID_VECTORS,
    thresholds: { ...rule.version.thresholds },
    gateCount: rule.gateCount,
    byteLength: rule.byteLength,
    netlistSha256: rule.netlistSha256,
    netlistHex: rule.netlist,
    checkedAgainst: rule.checkedAgainst,
    circuit: {
      status: rule.circuit.status,
      processor: rule.circuit.processor,
      circuitId: rule.circuit.circuitId,
      problem: rule.circuit.problem,
      tapedAt: rule.circuit.record?.tapedAt ?? null,
      tapeoutTx: rule.circuit.record?.tapeoutTx ?? null,
    },
  };
}

async function computeHealth(anchor: Promise<AnchorStatus>) {
  const head = await client.getBlock({ blockTag: 'latest' });
  const [cpuCount, isCpu, sealed, nextId, chainId] = await Promise.all([
    client.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'cpuCount' }),
    client.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isCPU', args: [ORDERGUARD] }),
    client.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isSealed' }),
    client.readContract({ address: ORDERGUARD, abi: processorAbi, functionName: 'nextId' }),
    client.getChainId(),
  ]);
  const impl = await readImplementation();

  const rules = listRules();
  // FR-02 for every live rule — refreshed here so the status is never stale.
  const fr02: Record<string, unknown> = {};
  for (const r of rules) {
    if (r.circuit.status === 'live') fr02[r.ruleId] = await ensureNetlistVerified(r);
  }
  const records = {
    determinations: (db.prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM determinations').get() ?? { n: 0 }).n,
    sweeps: (db.prepare<[], { n: number }>('SELECT COUNT(DISTINCT sweepId) AS n FROM sweeps').get() ?? { n: 0 }).n,
    ledgerEntries: (db.prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM ledger').get() ?? { n: 0 }).n,
  };

  return {
    ok: true,
    chainId,
    records,
    block: { number: head.number.toString(), hash: head.hash, ts: Number(head.timestamp) * 1000 },
    factory: { address: FACTORY, cpuCount: cpuCount.toString(), sealed },
    processor: {
      address: ORDERGUARD,
      nextId: nextId.toString(),
      implementation: impl.value,
      beacon: impl.beacon,
      drift: driftStatus(impl.value, impl.readStatus),
    },
    integrity: registryIntegrity(),
    registry: ruleView(publishedRule()),
    rules: rules.map(ruleView),
    fr02,
    ledger: verifyChain(),
    sweep: latestSweep(PUBLISHED_RULE_ID),
    gates: readGates(),
    anchor: await anchor,
    rehearsal: readRehearsal(),
  };
}


type PlanQuote = { key: string; at: number; value: Promise<unknown>; refreshing: boolean };
let planCache: PlanQuote | null = null;
const PLAN_TTL = 60_000;

async function buildQuote(rule: CompiledRule): Promise<unknown> {
  try {
    return planToJSON(await buildTapeoutPlan(rule, client, ORDERGUARD));
  } catch (e) {
    // a quote that could not be read is reported as exactly that — never invented
    return { error: (e as Error).message.slice(0, 200) };
  }
}

/**
 * The unsigned tape-out plan for a rule, quoted from X Layer mainnet.
 *
 * A cold quote has to read the chain, which takes a few seconds; a warm one is
 * instant. So an expired quote is still served at once while a fresh one is
 * read in the background — it is at most a minute old, and it carries the
 * block it was read at. `npm start` warms the published rule's quote.
 */
async function tapeoutPlanQuote(rule: CompiledRule): Promise<unknown> {
  const key = rule.ruleId;
  const hit = planCache?.key === key ? planCache : null;
  if (hit) {
    if (!hit.refreshing && Date.now() - hit.at > PLAN_TTL) {
      hit.refreshing = true;
      buildQuote(rule).then((value) => {
        planCache = { key, at: Date.now(), value: Promise.resolve(value), refreshing: false };
      });
    }
    return hit.value;
  }
  const value = buildQuote(rule);
  planCache = { key, at: Date.now(), value, refreshing: false };
  return value;
}

/** Called at start-up so the first visitor does not wait on the chain. */
export function warmPlanQuote(): void {
  void buildQuote(publishedRule()).then((value) => {
    const key = PUBLISHED_RULE_ID;
    // do not clobber a quote a visitor already asked for
    if (planCache?.key !== key) planCache = { key, at: Date.now(), value: Promise.resolve(value), refreshing: false };
  });
}

async function health() {
  if (healthCache && Date.now() - healthCache.at < HEALTH_TTL) return healthCache.data;
  const data = await computeHealth(anchorStatus());
  healthCache = { at: Date.now(), data };
  writeSnapshot(data); // offline fallback artifact (audit H3)
  return data;
}

/**
 * Refresh health in the background. A recompute reads the chain for several
 * seconds; if it only ran when a request arrived, whoever triggered it would
 * wait. Refreshed on a timer, every request finds a warm answer — and one
 * that fails leaves the previous answer in place for the route to flag stale.
 */
export function refreshHealth(): Promise<unknown> {
  return health().catch(() => undefined);
}

export async function buildApp(): Promise<FastifyInstance> {
  const integrity = registryIntegrity();
  if (!integrity.ok) {
    throw new Error(`registry integrity failed: ${integrity.problems.join('; ')}`);
  }

  // TRUST_PROXY is required behind a reverse proxy: without it every visitor
  // shares the proxy's address, so one person's sweep rate-limits everyone
  // else. With no proxy in front it must stay off, or a caller can spoof
  // X-Forwarded-For and mint themselves a fresh rate-limit bucket per request.
  const app = Fastify({
    logger: false,
    bodyLimit: 16 * 1024,
    trustProxy: /^(1|true|yes|on)$/i.test(process.env.TRUST_PROXY ?? ''),
  });

  /**
   * Baseline response headers. No dependency: four headers, set once. The app
   * loads no third-party script, so the policy can be strict about where code
   * and connections may come from.
   */
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-frame-options', 'DENY');
    if (!req.url.startsWith('/api')) {
      reply.header(
        'content-security-policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      );
    }
    return payload;
  });

  // ---------- status ----------
  app.get('/api/health', async () => {
    try {
      return await health();
    } catch (e) {
      // Serve the last good snapshot, clearly flagged unverified.
      const snap = readSnapshot();
      return { ok: false, stale: snap?.data ?? null, staleAt: snap?.at ?? null, error: (e as Error).message.slice(0, 200) };
    }
  });

  // ---------- determination ----------
  app.post('/api/verify', async (req, reply) => {
    if (rateLimited(`verify:${req.ip}`, VERIFY_PER_MIN)) {
      return reply.code(429).send({ error: 'rate limit — determinations are capped per minute' });
    }
    try {
      return await determine(req.body);
    } catch (e) {
      if (e instanceof ValidationError) return reply.code(400).send({ error: e.message });
      if (e instanceof CorroborationUnavailableError) return reply.code(503).send({ error: e.message });
      return reply.code(502).send({ error: (e as Error).message.slice(0, 300) });
    }
  });

  /** The value at every gate for a vector. Pure: no chain access, no ledger write. */
  app.post('/api/trace', async (req, reply) => {
    if (rateLimited(`trace:${req.ip}`, 240)) return reply.code(429).send({ error: 'rate limit' });
    try {
      return traceRule(req.body);
    } catch (e) {
      if (e instanceof ValidationError) return reply.code(400).send({ error: e.message });
      return reply.code(502).send({ error: (e as Error).message.slice(0, 300) });
    }
  });

  app.get('/api/determinations', async (req) => {
    const q = req.query as { limit?: string };
    return { items: recentDeterminations(Math.min(Number(q.limit ?? 50) || 50, 200)) };
  });

  // FR-06: receipt re-verification RECOMPUTES from the stored inputs.
  app.get('/api/determinations/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = reverify(id);
    if (!result) return reply.code(404).send({ error: 'no such determination' });
    return result;
  });

  // ---------- ledger ----------
  app.get('/api/ledger', async (req) => {
    const q = req.query as { limit?: string };
    return { verification: verifyChain(), items: entries(Math.min(Number(q.limit ?? 100) || 100, 500)) };
  });

  /**
   * The whole chain, oldest first — for third-party verification and anchor
   * checks. Capped and rate limited: it is the one route that serializes every
   * entry, and the standalone verifier fetches it.
   */
  app.get('/api/ledger/export', async (req, reply) => {
    if (rateLimited(`export:${req.ip}`, 10)) return reply.code(429).send({ error: 'rate limit — the full export is capped per minute' });
    const limit = Number(process.env.LEDGER_EXPORT_MAX ?? 200_000);
    const items = entries(limit).reverse();
    const verification = verifyChain();
    return { verification, items, truncated: verification.length > items.length };
  });

  /** The strict guarantee on demand: bypasses the memoized verify cache. */
  app.get('/api/ledger/verify', async (req) => {
    const q = req.query as { force?: string };
    return { verification: verifyChain({ force: q.force === '1' }) };
  });

  app.get('/api/ledger/:seq', async (req, reply) => {
    const { seq } = req.params as { seq: string };
    const n = Number(seq);
    if (!Number.isInteger(n) || n < 1) return reply.code(400).send({ error: 'bad seq' });
    const all = db
      .prepare<[number, number, number], Record<string, unknown>>(
        'SELECT seq, ts, kind, payload, prevHash, hash FROM ledger WHERE seq IN (?, ?, ?)',
      )
      .all(n - 1 < 1 ? 0 : n - 1, n, n + 1);
    const entry = all.find((r) => Number(r.seq) === n);
    if (!entry) return reply.code(404).send({ error: 'no such entry' });
    return {
      entry: { ...entry, payload: JSON.parse(entry.payload as string) },
      prev: all.find((r) => Number(r.seq) === n - 1) ?? null,
      next: all.find((r) => Number(r.seq) === n + 1) ?? null,
      chain: verifyChain(),
    };
  });

  // ---------- registry ----------
  app.get('/api/registry', () => ({
    published: ruleView(publishedRule()),
    versions: listRules().map(ruleView),
    integrity: registryIntegrity(),
  }));

  app.get('/api/gates', () => readGates());

  // ---------- exhaustive sweep (FR-07 / FR-08, Addition 1) ----------
  app.post('/api/sweep', async (req, reply) => {
    const body = (req.body ?? {}) as { ruleId?: unknown; onChain?: unknown };
    const ruleId = typeof body.ruleId === 'string' ? body.ruleId : PUBLISHED_RULE_ID;
    const onChain = body.onChain === true;
    if (rateLimited(`sweep:${req.ip}`, SWEEP_PER_MIN)) {
      return reply.code(429).send({ error: 'rate limit — a sweep is 1,616 evaluations and 1,616 stored rows' });
    }
    if (onChain && rateLimited(`sweep:chain:${req.ip}`, CHAIN_SWEEP_PER_MIN)) {
      return reply.code(429).send({ error: 'an on-chain sweep is 1,616 chain reads — limited to a few per minute' });
    }
    try {
      const summary = await runSweep(ruleId, { onChain });
      return { ...summary, legsLabel: legsLabel(summary) };
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
  });

  app.get('/api/sweeps', async (req) => {
    const q = req.query as { ruleId?: string };
    return { sweeps: listSweeps(q.ruleId).map((s) => ({ ...s, legsLabel: legsLabel(s) })) };
  });

  app.get('/api/counterexamples', async (req, reply) => {
    const q = req.query as { sweepId?: string; ruleId?: string; limit?: string; status?: string };
    let sweepId: number | undefined;
    if (q.sweepId !== undefined) {
      sweepId = Number(q.sweepId);
      if (!Number.isInteger(sweepId)) return reply.code(400).send({ error: 'bad sweepId' });
    } else {
      const ruleId = q.ruleId ?? PUBLISHED_RULE_ID;
      sweepId = listSweeps(ruleId)[0]?.sweepId;
    }
    const summary = sweepId !== undefined ? sweepById(sweepId) : null;
    // 'all' (and no filter) means no status condition — it is not a status
    const status = q.status && q.status !== 'all' ? (q.status as RowStatus | 'disagreement') : undefined;
    return {
      latest: summary ? { ...summary, legsLabel: legsLabel(summary) } : null,
      rows: summary ? sweepRows(summary.sweepId, { limit: Math.min(Number(q.limit ?? 500) || 500, 2000), status }) : [],
    };
  });

  app.get('/api/counterexamples.csv', async (req, reply) => {
    const q = req.query as { sweepId?: string; ruleId?: string };
    const sweepId = q.sweepId ? Number(q.sweepId) : listSweeps(q.ruleId ?? PUBLISHED_RULE_ID)[0]?.sweepId;
    if (sweepId === undefined || !sweepById(sweepId)) return reply.code(404).send({ error: 'no such sweep' });
    reply.header('content-type', 'text/csv; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="counterexamples-sweep${sweepId}.csv"`);
    return sweepCsv(sweepId);
  });

  // ---------- policy drift (Addition 2) ----------
  app.get('/api/drift', async (req, reply) => {
    const q = req.query as { from?: string; to?: string; onChain?: string };
    const from = q.from ?? PUBLISHED_RULE_ID;
    const to = q.to ?? '';
    if (!to) return reply.code(400).send({ error: 'to is required' });
    const onChain = q.onChain === '1';
    // Even the local path evaluates both versions over all 1,616 vectors twice
    // (once against each independent description), so it is not free either.
    if (rateLimited(`drift:${req.ip}`, VERIFY_PER_MIN)) {
      return reply.code(429).send({ error: 'rate limit — each drift computation evaluates both versions over every profile' });
    }
    if (onChain && rateLimited(`drift:chain:${req.ip}`, CHAIN_SWEEP_PER_MIN)) {
      return reply.code(429).send({ error: 'on-chain drift proof is limited to a few per minute' });
    }
    try {
      return await computeDrift(from, to, { onChain });
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
  });

  app.get('/api/drift.csv', async (req, reply) => {
    const q = req.query as { from?: string; to?: string };
    if (!q.to) return reply.code(400).send({ error: 'to is required' });
    try {
      const d = await computeDrift(q.from ?? PUBLISHED_RULE_ID, q.to);
      reply.header('content-type', 'text/csv; charset=utf-8');
      reply.header('content-disposition', `attachment; filename="drift-${d.from.ruleId}-to-${d.to.ruleId}.csv"`);
      return driftCsv(d);
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
  });

  /** Record a drift finding in the evidence ledger. */
  app.post('/api/drift/pin', async (req, reply) => {
    if (rateLimited(`drift:pin:${req.ip}`, VERIFY_PER_MIN)) return reply.code(429).send({ error: 'rate limit' });
    const body = (req.body ?? {}) as { from?: unknown; to?: unknown };
    if (typeof body.from !== 'string' || typeof body.to !== 'string') {
      return reply.code(400).send({ error: 'from and to are required' });
    }
    try {
      const d = await computeDrift(body.from, body.to);
      const entry = append('drift.finding', {
        from: d.from,
        to: d.to,
        total: d.total,
        gained: d.gained,
        lost: d.lost,
        unchanged: d.unchanged,
        moved: d.moved.map((m) => ({ pmt: m.pmt, disabledMember: m.disabledMember, govtEmployee: m.govtEmployee, govtEmployeeSpouse: m.govtEmployeeSpouse, largeLandholder: m.largeLandholder, vecHex: m.vecHex, fromOut: m.fromOut, toOut: m.toOut })),
      });
      return { entry, verification: verifyChain() };
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
  });

  // ---------- circuit census (cache over the rate-limited RPC) ----------
  app.get('/api/circuits/:processor', async (req, reply) => {
    const { processor } = req.params as { processor: string };
    if (!isAddr(processor)) return reply.code(400).send({ error: 'bad processor address' });
    const rows = db
      .prepare<[string], Record<string, unknown>>('SELECT * FROM circuits WHERE processor = ? ORDER BY circuitId')
      .all(processor.toLowerCase());
    return { processor, circuits: rows };
  });

  /** Scan (or refresh) a processor's circuits — batched, capped (audit H5). */
  app.post('/api/circuits/:processor/scan', async (req, reply) => {
    const { processor } = req.params as { processor: string };
    const q = req.query as { limit?: string };
    if (!isAddr(processor)) return reply.code(400).send({ error: 'bad processor address' });
      if (PUBLIC_DEMO) return reply.code(403).send({ error: 'the census scan is disabled in the public demo' });
    if (rateLimited(`scan:${req.ip}`, 6)) return reply.code(429).send({ error: 'rate limit — scans are capped' });
    const cap = Math.min(Number(q.limit ?? process.env.CENSUS_SCAN_CAP ?? 200) || 200, 500); // never unbounded
    try {
      const result = await scanProcessor(processor as `0x${string}`, cap);
      append('census.scan', { processor, scanned: result.scanned, errors: result.errors, total: result.total, cap, blockHash: result.blockHash });
      return { processor, ...result, cap };
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message.slice(0, 200) });
    }
  });

  // ---------- the unsigned tape-out plan, quoted live (FR-13) ----------
  app.get('/api/tapeout/plan', async (req, reply) => {
    const q = req.query as { ruleId?: string };
    let rule: CompiledRule;
    try {
      rule = getRule(q.ruleId ?? PUBLISHED_RULE_ID);
    } catch (e) {
      return reply.code(400).send({ error: (e as Error).message });
    }
    if (rule.circuit.status === 'live') {
      return { live: true as const, ruleId: rule.ruleId, circuit: rule.circuit };
    }
    return tapeoutPlanQuote(rule);
  });

  // ---------- static web ----------
  const hasWeb = existsSync(webDist);
  if (hasWeb) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      cacheControl: false,
      setHeaders(reply, filePath) {
        // The HTML shell names content-hashed assets, so it must always be
        // revalidated; the hashed assets themselves can be cached for good.
        if (filePath.endsWith('.html')) reply.header('cache-control', 'no-cache');
        else if (filePath.includes(`${path.sep}assets${path.sep}`)) reply.header('cache-control', 'public, max-age=31536000, immutable');
        else reply.header('cache-control', 'no-cache');
      },
    });
  }

  // The standalone verifier — the product's argument without the product.
  // One self-contained file that talks to no host but the RPC, so this
  // server being down never takes it down. Served here so a judge has a
  // working URL before the repo is public and GitHub Pages exists; the
  // same file is generated by `npm run build:verifier`, never hand-edited.
  const verifierDir = path.resolve(here, '../../verifier');
  if (existsSync(path.join(verifierDir, 'index.html'))) {
    // the bare path must reach the verifier, not the SPA's not-found
    // handler — a judge clicking the Stack-page link lands here
    app.get('/verifier', (_req, reply) => reply.redirect('/verifier/', 301));
    await app.register(fastifyStatic, {
      root: verifierDir,
      prefix: '/verifier/',
      decorateReply: false,
      setHeaders(reply, filePath) {
        if (filePath.endsWith('.html')) reply.header('cache-control', 'no-cache');
      },
    });
  }

  /**
   * Registered unconditionally. An unknown /api route answers with this
   * server's own JSON shape whether or not the web app has been built — a
   * server running the API alone must not fall back to Fastify's default
   * body, and `npm test` must pass on a fresh clone before `build:web` runs.
   */
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api')) return reply.code(404).send({ error: 'not found' });
    if (hasWeb) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not found — the web app is not built; run `npm run build:web`' });
  });

  return app;
}
