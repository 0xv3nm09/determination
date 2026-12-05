/**
 * The HTTP surface, driven with fastify's inject(). The chain is mocked, so
 * these tests are about the API's own behaviour: what it accepts, what it
 * refuses, what it never does without being asked.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.RATE_LIMIT_PER_MIN = '5';
  process.env.SWEEP_PER_MIN = '4';
  return { HEAD: ('0x' + 'ab'.repeat(32)) as `0x${string}` };
});

vi.mock('../src/chain/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/chain/client.js')>();
  return {
    ...actual,
    client: {
      getBlock: vi.fn(async () => ({ number: 76_000_000n, hash: h.HEAD, timestamp: 1n })),
      getChainId: vi.fn(async () => 196),
      readContract: vi.fn(),
    },
  };
});
vi.mock('../src/chain/pinnedCall.js', () => ({ pinnedRead: vi.fn(async () => '0x01') }));

import { pinnedRead } from '../src/chain/pinnedCall.js';
import { client } from '../src/chain/client.js';
import { buildApp } from '../src/server/app.js';
import { verifyChain } from '../src/server/ledger.js';

const PUBLISHED = 'BISP-KAFAALAT-V2';
const C30 = 'BISP-KAFAALAT-V2-C30';
const vector = { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false };
const json = (r: { payload: string }) => JSON.parse(r.payload);

let app: FastifyInstance;
beforeAll(async () => {
  app = await buildApp();
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => {
  vi.mocked(pinnedRead).mockReset().mockImplementation(async () => '0x01');
});

describe('registry and evidence', () => {
  it('serves the registry: one published version, the rest what-ifs', async () => {
    const r = json(await app.inject({ method: 'GET', url: '/api/registry' }));
    expect(r.published.ruleId).toBe(PUBLISHED);
    expect(r.published.label).toBe('PUBLISHED');
    expect(r.published.citation).toMatch(/cut-off score of 32/);
    expect(r.versions).toHaveLength(6);
    // the main entry says plainly where it stands against the publication
    expect(r.published.caveat).toMatch(/were not found in BISP’s published pages/);
    expect(r.versions.filter((v: { caveat: string | null }) => v.caveat)).toHaveLength(1);
    expect(r.versions.filter((v: { label: string }) => v.label === 'PUBLISHED')).toHaveLength(1);
    expect(r.integrity.ok).toBe(true);
    for (const v of r.versions) expect(v.circuit.status).toBe('compiled');
  });

  it('quotes the unsigned tape-out plan only for a rule it knows', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/tapeout/plan?ruleId=NOPE' })).statusCode).toBe(400);
    const r = json(await app.inject({ method: 'GET', url: '/api/tapeout/plan' }));
    // no chain in this test: a quote that cannot be read is reported, never invented
    expect(r.error ?? r.fees?.totalValue).toBeDefined();
    expect(r.live).not.toBe(true);
  });

  it('answers a warm tape-out quote instantly, and refreshes an old one without making anyone wait', async () => {
    const answers: Record<string, unknown> = {
      TAPEOUT_FEE: 1n, transistors: '0x' + '11'.repeat(20), nextId: 25n, name: 'OrderGuard',
      mintPrice: 1n, protocolFee: 1n, supplyCap: 10n, minted: 1n,
    };
    const readContract = vi.mocked(client.readContract);
    readContract.mockReset().mockImplementation(async (args: { functionName: string }) => answers[args.functionName]);
    const url = `/api/tapeout/plan?ruleId=${C30}`;

    // cold: reads the chain
    const first = json(await app.inject({ method: 'GET', url }));
    expect(first.fees.totalValue.okb).toBeDefined();
    const reads = readContract.mock.calls.length;
    expect(reads).toBeGreaterThan(5);

    // warm: the same quote, no chain reads
    const second = json(await app.inject({ method: 'GET', url }));
    expect(readContract.mock.calls.length).toBe(reads);
    expect(second.readAt).toEqual(first.readAt);

    // expired: still answers at once with the quote it has — and re-reads in the background
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 61_000);
      const third = json(await app.inject({ method: 'GET', url }));
      expect(third.readAt).toEqual(first.readAt);
      await vi.waitFor(() => expect(readContract.mock.calls.length).toBeGreaterThan(reads));
    } finally {
      vi.useRealTimers();
    }
  });

  it('serves the gate artifact that every PASS claim is rendered from', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/gates' });
    expect(r.statusCode).toBe(200);
    expect(typeof json(r)).toBe('object');
  });
});

describe('the exhaustive sweep over HTTP', () => {
  it('runs the local legs on request', async () => {
    const r = json(await app.inject({ method: 'POST', url: '/api/sweep', payload: {} }));
    expect([r.ruleId, r.legs, r.total, r.netlistAgrees]).toEqual([PUBLISHED, 2, 1616, 1616]);
    expect(r.legsLabel).toBe('2-of-3 · circuit not live');
  });

  it('refuses an unknown rule instead of sweeping the default silently', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/sweep', payload: { ruleId: 'NOPE' } });
    expect(r.statusCode).toBe(400);
  });

  it('lists sweeps, rows and the full CSV for the published rule', async () => {
    await app.inject({ method: 'POST', url: '/api/sweep', payload: { ruleId: C30 } });
    const sweeps = json(await app.inject({ method: 'GET', url: '/api/sweeps' })).sweeps;
    expect(sweeps.map((s: { ruleId: string }) => s.ruleId).sort()).toEqual([C30, PUBLISHED].sort());

    const rows = json(await app.inject({ method: 'GET', url: '/api/counterexamples?limit=20' }));
    expect(rows.latest.ruleId).toBe(PUBLISHED);
    expect(rows.rows).toHaveLength(20);
    expect(rows.rows[0]).toMatchObject({ circuitOut: 1, descriptionOut: 1, chainOut: null, status: 'agree' });

    const csv = await app.inject({ method: 'GET', url: '/api/counterexamples.csv?ruleId=BISP-KAFAALAT-V2-C30' });
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.trimEnd().split('\n')).toHaveLength(1617);

    // every filter tab of the page, including the one that asks for everything
    for (const status of ['disagreement', 'chain_unavailable', 'all', 'agree']) {
      const filtered = json(await app.inject({ method: 'GET', url: `/api/counterexamples?status=${status}&limit=5` }));
      expect(filtered.rows.length, `status=${status}`).toBe(status === 'disagreement' || status === 'chain_unavailable' ? 0 : 5);
      if (status === 'all' || status === 'agree') expect(filtered.rows.every((r: { status: string }) => r.status === 'agree')).toBe(true);
    }
    expect((await app.inject({ method: 'GET', url: '/api/counterexamples?sweepId=abc' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/counterexamples.csv?sweepId=9999' })).statusCode).toBe(404);
  });
});

describe('policy drift over HTTP', () => {
  it('computes the exact set of profiles that cross the line', async () => {
    const r = json(await app.inject({ method: 'GET', url: `/api/drift?from=${PUBLISHED}&to=${C30}` }));
    expect([r.gained, r.lost, r.unchanged]).toEqual([0, 2, 1614]);
    expect(r.moved.map((m: { pmt: number }) => m.pmt)).toEqual([31, 32]);
    expect(r.chain.attempted).toBe(false);
  });

  it('requires a target version and refuses unknown ones', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/drift' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/api/drift?to=NOPE' })).statusCode).toBe(400);
  });

  it('exports the moved profiles', async () => {
    const csv = await app.inject({ method: 'GET', url: `/api/drift.csv?from=${PUBLISHED}&to=${C30}` });
    expect(csv.body.trimEnd().split('\n')).toHaveLength(3);
  });

  it('pins a finding to the evidence ledger only when asked', async () => {
    const before = verifyChain().length;
    await app.inject({ method: 'GET', url: `/api/drift?from=${PUBLISHED}&to=${C30}` }); // reading appends nothing
    expect(verifyChain().length).toBe(before);

    const bad = await app.inject({ method: 'POST', url: '/api/drift/pin', payload: { from: PUBLISHED } });
    expect(bad.statusCode).toBe(400);

    const r = json(await app.inject({ method: 'POST', url: '/api/drift/pin', payload: { from: PUBLISHED, to: C30 } }));
    expect(r.entry.kind).toBe('drift.finding');
    expect(r.entry.payload).toMatchObject({ gained: 0, lost: 2, from: { label: 'PUBLISHED' }, to: { label: 'HYPOTHETICAL' } });
    expect(verifyChain().length).toBe(before + 1);
  });
});

describe('determinations over HTTP', () => {
  it('issues one, pinned, and makes it addressable', async () => {
    const r = json(await app.inject({ method: 'POST', url: '/api/verify', payload: vector }));
    expect(r.decision).toBe('ELIGIBLE');
    expect(r.block.hash).toBe(h.HEAD);
    expect(r.corroboration).toBeNull();

    const again = json(await app.inject({ method: 'GET', url: `/api/determinations/${r.receipt}` }));
    expect(again.recomputed.matches).toBe(true);

    const list = json(await app.inject({ method: 'GET', url: '/api/determinations' }));
    expect(list.items).toHaveLength(1);
  });

  it('replays a shared receipt without issuing or appending anything', async () => {
    // The permalink used to re-POST /api/verify, so every viewer of a shared
    // link appended another ledger entry for the same vector and the same
    // receipt was never the same twice. Replays the determination issued
    // above rather than making one — a new POST would spend a rate-limit
    // token the later tests budget for, which is itself the point: a replay
    // costs nothing.
    const row = json(await app.inject({ method: 'GET', url: '/api/determinations' })).items[0];
    const receipt = `DET-${row.seq}-${String(row.ledgerHash).slice(0, 8)}`;
    const before = json(await app.inject({ method: 'GET', url: '/api/ledger' })).verification.length;

    const first = json(await app.inject({ method: 'GET', url: `/api/determinations/${receipt}` }));
    const second = json(await app.inject({ method: 'GET', url: `/api/determinations/${receipt}` }));

    expect(json(await app.inject({ method: 'GET', url: '/api/ledger' })).verification.length).toBe(before);

    for (const r of [first, second]) {
      expect(r.replay.replayed).toBe(true);
      expect(r.replay.reproduced).toBe(true);
      expect(r.replay.receipt).toBe(receipt); // the same receipt, every time
      expect(r.replay.ledgerSeq).toBe(row.seq);
      expect(r.replay.ledgerHash).toBe(row.ledgerHash);
      expect(r.replay.decision).toBe(row.decision);
      expect(r.replay.netlistSha256).toBe(row.netlistSha256);
      expect(r.replay.block.hash).toBe(row.blockHash);
    }
    expect(second.replay).toEqual(first.replay);
  });

  it('refuses malformed input with a reason', async () => {
    for (const payload of [{}, { ...vector, pmt: 101 }, { ...vector, pmt: '24' }, { ...vector, ruleId: 'NOPE' }]) {
      const r = await app.inject({ method: 'POST', url: '/api/verify', payload });
      expect(r.statusCode).toBe(400);
      expect(json(r).error).toMatch(/pmt|boolean|unknown rule|vector/);
    }
    expect((await app.inject({ method: 'POST', url: '/api/determinations/DET-999-00000000' })).statusCode).toBe(404);
  });

  it('shows the value at every gate — and writes nothing', async () => {
    const before = verifyChain().length;
    const r = json(await app.inject({ method: 'POST', url: '/api/trace', payload: { ...vector, govtEmployee: true } }));
    expect(r.ruleId).toBe(PUBLISHED);
    expect(r.decision).toBe('NOT_ELIGIBLE');
    expect(r.output).toBe(false);
    expect(r.packed).toBe('0x1801');
    expect(r.gates).toHaveLength(46);
    expect(r.inputs.map((i: { name: string }) => i.name)).toEqual([
      'pmt b0', 'pmt b1', 'pmt b2', 'pmt b3', 'pmt b4', 'pmt b5', 'pmt b6',
      'disabledMember', 'govtEmployee', 'govtEmployeeSpouse', 'largeLandholder',
    ]);
    // the three unsourced pins are marked as such, and only they are
    expect(r.inputs.filter((i: { unsourced: boolean }) => i.unsourced).map((i: { name: string }) => i.name)).toEqual([
      'govtEmployee', 'govtEmployeeSpouse', 'largeLandholder',
    ]);
    // the government-employee pin is signal 10, and some gate read it as 1
    expect(r.inputs[8].bit).toBe(true);
    expect(r.gates.some((g: { a: number; b: number; aVal: boolean; bVal: boolean }) => (g.a === 10 && g.aVal) || (g.b === 10 && g.bVal))).toBe(true);
    expect(r.gates.every((g: { aVal: boolean; bVal: boolean; out: boolean }) => g.out === !(g.aVal && g.bVal))).toBe(true);
    // no chain access, no ledger entry
    expect(pinnedRead).not.toHaveBeenCalled();
    expect(verifyChain().length).toBe(before);
  });

  it('traces the comparison version without marking any pin unsourced', async () => {
    const r = json(await app.inject({ method: 'POST', url: '/api/trace', payload: { ...vector, govtEmployee: true, ruleId: 'BISP-KAFAALAT-V2-CUTONLY' } }));
    expect(r.decision).toBe('ELIGIBLE'); // the same profile, eligible once the exclusions are off
    expect(r.gates).toHaveLength(37);
    expect(r.inputs.every((i: { unsourced: boolean }) => i.unsourced === false)).toBe(true);
  });

  it('rejects for the trace what it rejects for a determination', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/trace', payload: { ...vector, pmt: 101 } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/trace', payload: { ...vector, ruleId: 'NOPE' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/trace', payload: {} })).statusCode).toBe(400);
  });

  it('is rate limited — the evidence ledger cannot be flooded', async () => {
    // five were allowed per minute in this file; earlier tests used some already
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await app.inject({ method: 'POST', url: '/api/verify', payload: vector })).statusCode);
    const first = codes.indexOf(429);
    expect(first).toBeGreaterThan(-1);
    expect(codes.slice(first).every((c) => c === 429)).toBe(true); // once limited, it stays limited
    // and the limit is counted even for requests that are then rejected as invalid
    expect((await app.inject({ method: 'POST', url: '/api/verify', payload: {} })).statusCode).toBe(429);
  });
});

describe('the ledger over HTTP', () => {
  it('reports integrity, single entries and the full export', async () => {
    const all = json(await app.inject({ method: 'GET', url: '/api/ledger' }));
    expect(all.verification.intact).toBe(true);
    expect(all.items.length).toBeGreaterThan(0);

    const one = json(await app.inject({ method: 'GET', url: '/api/ledger/1' }));
    expect(one.entry.seq).toBe(1);
    expect(one.prev).toBeNull();
    expect(one.chain.intact).toBe(true);

    const exported = json(await app.inject({ method: 'GET', url: '/api/ledger/export' }));
    const seqs = exported.items.map((e: { seq: number }) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b)); // oldest first
    expect(seqs[0]).toBe(1);

    expect((await app.inject({ method: 'GET', url: '/api/ledger/9999' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/ledger/abc' })).statusCode).toBe(400);
  });

  it('links every entry to the one before it, newest first in the list', async () => {
    const items = json(await app.inject({ method: 'GET', url: '/api/ledger' })).items;
    for (let i = 1; i < items.length; i++) expect(items[i].hash).toBe(items[i - 1].prevHash);
  });
});

describe('housekeeping', () => {
  it('validates addresses before touching the chain', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/circuits/not-an-address' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/circuits/0x123/scan' })).statusCode).toBe(400);
    expect(pinnedRead).not.toHaveBeenCalled();
  });

  it('never lets a browser keep a stale app shell', async () => {
    // index.html names content-hashed assets; if it is cached, visitors run yesterday's UI against today's API
    const shell = await app.inject({ method: 'GET', url: '/' });
    // Only meaningful once the web app is built: on a fresh clone there is no
    // shell to cache, and the API's own 404 behaviour is asserted below.
    if (shell.statusCode === 404) return;
    expect(shell.headers['cache-control']).toBe('no-cache');
    const asset = (shell.body.match(/assets\/index-[^"]+\.js/) ?? [])[0];
    if (asset) {
      const js = await app.inject({ method: 'GET', url: `/${asset}` });
      expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    }
  });

  it('exposes the strict ledger verification on demand', async () => {
    const r = json(await app.inject({ method: 'GET', url: '/api/ledger/verify?force=1' }));
    expect(r.verification.intact).toBe(true);
    expect(r.verification.length).toBeGreaterThan(0);
  });

  it('unknown API routes are a JSON 404, never the web app', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(r.statusCode).toBe(404);
    expect(json(r)).toEqual({ error: 'not found' });
  });
});

describe('sweep rate limit — runs last so earlier sweeps keep their tokens', () => {
  it('a local sweep is rate limited too', async () => {
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      codes.push((await app.inject({ method: 'POST', url: '/api/sweep', payload: { ruleId: 'BISP-KAFAALAT-V2' } })).statusCode);
    }
    expect(codes).toContain(429);
  });
});
