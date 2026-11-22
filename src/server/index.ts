import Fastify from 'fastify';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keccak256, toBytes } from 'viem';
import { client, FACTORY, ORDERGUARD } from '../chain/client.js';
import { factoryAbi, processorAbi, beaconAbi } from '../chain/abi.js';
import { verifyChain, entries, append } from './ledger.js';
import {
  REGISTRY,
  determine,
  recentDeterminations,
  reverify,
  ValidationError,
} from './verify.js';
import { runSweep, latestSweep, counterexamples, counterexamplesCsv } from './sweep.js';
import { scanProcessor } from './census.js';
import { readGates } from '../verify/gates-artifact.js';
import { db } from './db.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(here, '../../data');
const snapshotPath = path.join(dataDir, 'health-snapshot.json');

const PORT = Number(process.env.PORT ?? 19600); // audit H1: README and code agree
const HOST = process.env.HOST ?? '127.0.0.1'; // audit H4: set HOST=0.0.0.0 behind a reverse proxy

const app = Fastify({ logger: false, bodyLimit: 16 * 1024 }); // audit M12: body cap

// ---------- M12: simple in-memory rate limit on the write path ----------
const hits = new Map<string, { n: number; reset: number }>();
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN ?? 30);
function rateLimited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 10_000) {
    // prune expired windows so the map can't grow unbounded under spoofed IPs
    for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
  }
  const h = hits.get(ip);
  if (!h || now > h.reset) {
    hits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  h.n++;
  return h.n > RATE_LIMIT;
}

// ---------- chain status (cached; public RPC is rate-limited) ----------
let healthCache: { at: number; data: unknown } | null = null;
const HEALTH_TTL = 15_000;

function kvGet(key: string): string | null {
  return db.prepare<[string], { value: string }>('SELECT value FROM kv WHERE key = ?').get(key)?.value ?? null;
}
function kvSet(key: string, value: string): void {
  db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value,
  );
}

// EIP-1967 beacon slot — computed, never hardcoded from memory:
// keccak256("eip1967.proxy.beacon") - 1
const EIP1967_BEACON_SLOT = (() => {
  const h = BigInt(keccak256(toBytes('eip1967.proxy.beacon')));
  return ('0x' + (h - 1n).toString(16).padStart(64, '0')) as `0x${string}`;
})();

/** FR-11: resolve the processor's implementation through its EIP-1967 beacon. */
async function readImplementation(): Promise<{
  value: string | null;
  beacon: string | null;
  readStatus: 'ok' | 'not_proxy' | 'read_failed';
}> {
  try {
    const raw = (await client.getStorageAt({ address: ORDERGUARD, slot: EIP1967_BEACON_SLOT })) ?? '0x';
    const beacon = ('0x' + raw.slice(26).padStart(40, '0')) as `0x${string}`;
    if (/^0x0{40}$/.test(beacon)) return { value: null, beacon: null, readStatus: 'not_proxy' };
    const impl = await client.readContract({
      address: beacon,
      abi: beaconAbi,
      functionName: 'implementation',
    });
    return { value: impl as string, beacon, readStatus: 'ok' };
  } catch {
    return { value: null, beacon: null, readStatus: 'read_failed' };
  }
}

/** M8/M9: drift is DETECTED against a stored baseline, not just observed. */
function driftStatus(
  current: string | null,
  readStatus: 'ok' | 'not_proxy' | 'read_failed',
): {
  value: string | null;
  readStatus: 'ok' | 'not_proxy' | 'read_failed';
  baseline: string | null;
  changed: boolean;
} {
  if (current === null || readStatus !== 'ok') {
    return { value: current, readStatus, baseline: kvGet('implBaseline'), changed: false };
  }
  let baseline = kvGet('implBaseline');
  if (!baseline) {
    kvSet('implBaseline', current); // auto-freeze on first observation
    baseline = current;
  }
  return { value: current, readStatus, baseline, changed: baseline !== current };
}

function writeSnapshot(data: unknown) {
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

async function health() {
  if (healthCache && Date.now() - healthCache.at < HEALTH_TTL) return healthCache.data;
  const head = await client.getBlock({ blockTag: 'latest' });
  const [cpuCount, isCpu, sealed, nextId, chainId] = await Promise.all([
    client.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'cpuCount' }),
    client.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isCPU', args: [ORDERGUARD] }),
    client.readContract({ address: FACTORY, abi: factoryAbi, functionName: 'isSealed' }),
    client.readContract({ address: ORDERGUARD, abi: processorAbi, functionName: 'nextId' }),
    client.getChainId(),
  ]);
  // FR-11: the processor is a BEACON proxy — implementation() lives on the
  // beacon (EIP-1967 beacon slot), not on the proxy itself. Read the slot,
  // resolve the beacon, read implementation() there. Drift DETECTED vs the
  // frozen baseline (M8/M9), not merely observed.
  const implRaw = await readImplementation();

  const data = {
    ok: true,
    chainId,
    block: { number: head.number.toString(), hash: head.hash, ts: Number(head.timestamp) * 1000 },
    factory: { address: FACTORY, cpuCount: cpuCount.toString(), sealed },
    processor: {
      address: ORDERGUARD,
      nextId: nextId.toString(),
      implementation: implRaw.value,
      beacon: implRaw.beacon,
      drift: driftStatus(implRaw.value, implRaw.readStatus),
    },
    mode: REGISTRY.circuit.status,
    registry: REGISTRY,
    ledger: verifyChain(),
    sweep: latestSweep(),
    gates: readGates(),
  };
  healthCache = { at: Date.now(), data };
  writeSnapshot(data); // audit H3: offline fallback artifact
  return data;
}

app.get('/api/health', async () => {
  try {
    return await health();
  } catch (e) {
    // H3: serve the last good snapshot, clearly flagged unverified.
    const snap = readSnapshot();
    return {
      ok: false,
      stale: snap?.data ?? null,
      staleAt: snap?.at ?? null,
      error: (e as Error).message.slice(0, 200),
    };
  }
});

// ---------- determination ----------
app.post('/api/verify', async (req, reply) => {
  if (rateLimited(req.ip ?? 'unknown')) {
    return reply.code(429).send({ error: 'rate limit — determinations are capped per minute (M12)' });
  }
  try {
    return await determine(req.body);
  } catch (e) {
    if (e instanceof ValidationError) return reply.code(400).send({ error: e.message });
    return reply.code(502).send({ error: (e as Error).message.slice(0, 300) });
  }
});

app.get('/api/determinations', async (req) => {
  const q = req.query as { limit?: string };
  const limit = Math.min(Number(q.limit ?? 50) || 50, 200);
  return { items: recentDeterminations(limit) };
});

// C4 / FR-06: receipt re-verification RECOMPUTES from stored inputs.
app.get('/api/determinations/:id', async (req, reply) => {
  const { id } = req.params as { id: string };
  const result = reverify(id);
  if (!result) return reply.code(404).send({ error: 'no such determination' });
  return result;
});

// ---------- ledger ----------
app.get('/api/ledger', async (req) => {
  const q = req.query as { limit?: string };
  const limit = Math.min(Number(q.limit ?? 100) || 100, 500);
  return { verification: verifyChain(), items: entries(limit) };
});

app.get('/api/ledger/:seq', async (req, reply) => {
  const { seq } = req.params as { seq: string };
  const n = Number(seq);
  if (!Number.isInteger(n)) return reply.code(400).send({ error: 'bad seq' });
  const all = db
    .prepare<[number, number, number], Record<string, unknown>>(
      'SELECT seq, ts, kind, payload, prevHash, hash FROM ledger WHERE seq IN (?, ?, ?)',
    )
    .all(n - 1, n, n + 1);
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
app.get('/api/registry', () => REGISTRY); // audit M7/H9: the UI consumes this, literals are gone

// ---------- gates (audit H8) ----------
app.get('/api/gates', () => readGates());

// ---------- counterexample sweep (audit C5 / FR-07 / FR-08) ----------
app.post('/api/sweep', async () => {
  const summary = runSweep();
  return summary;
});
app.get('/api/counterexamples', async (req) => {
  const q = req.query as { sweepId?: string };
  return {
    latest: latestSweep(),
    rows: counterexamples(q.sweepId ? Number(q.sweepId) : undefined),
  };
});
app.get('/api/counterexamples.csv', async (req, reply) => {
  const q = req.query as { sweepId?: string };
  reply.header('content-type', 'text/csv; charset=utf-8');
  reply.header(
    'content-disposition',
    `attachment; filename="counterexamples-sweep${q.sweepId ?? latestSweep()?.sweepId ?? ''}.csv"`,
  );
  return counterexamplesCsv(q.sweepId ? Number(q.sweepId) : undefined);
});

// ---------- circuit census (cache layer over the rate-limited RPC) ----------
app.get('/api/circuits/:processor', async (req, reply) => {
  const { processor } = req.params as { processor: string };
  if (!/^0x[0-9a-fA-F]{40}$/.test(processor)) {
    return reply.code(400).send({ error: 'bad processor address' });
  }
  const rows = db
    .prepare<[string], Record<string, unknown>>(
      'SELECT * FROM circuits WHERE processor = ? ORDER BY circuitId',
    )
    .all(processor.toLowerCase());
  return { processor, circuits: rows };
});

/** Scan (or refresh) a processor's circuits — batched, capped (audit H5). */
app.post('/api/circuits/:processor/scan', async (req, reply) => {
  const { processor } = req.params as { processor: string };
  const q = req.query as { limit?: string };
  if (!/^0x[0-9a-fA-F]{40}$/.test(processor)) {
    return reply.code(400).send({ error: 'bad processor address' });
  }
  const addr = processor as `0x${string}`;
  const cap = Math.min(Number(q.limit ?? 200) || 200, 500); // H5: never unbounded
  const result = await scanProcessor(addr, cap);
  append('census.scan', {
    processor: addr,
    scanned: result.scanned,
    errors: result.errors,
    total: result.total, // H6: the ledger payload carries `total`
    cap,
    blockHash: result.blockHash,
  });
  return { processor: addr, ...result, cap };
});

// ---------- static web (if built) ----------
const webDist = path.resolve(here, '../../web/dist');
if (existsSync(webDist)) {
  await app.register(import('@fastify/static'), { root: webDist, prefix: '/' });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api')) return reply.code(404).send({ error: 'not found' });
    return reply.sendFile('index.html');
  });
}

const start = async () => {
  await app.listen({ port: PORT, host: HOST });
  console.log(`determination api on http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}${existsSync(webDist) ? ' (serving web/dist)' : ''}`);
};
start();
