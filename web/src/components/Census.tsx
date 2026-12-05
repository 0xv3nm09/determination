import { useEffect, useState } from 'react';
import { ChevronDown, Loader2, Radar, RefreshCw } from 'lucide-react';
import { OKLINK, api, fmt, short } from '../lib/types';
import { decodeNetlist, describeGates } from '../lib/netlist';
import { CopyBtn } from './CopyBtn';
import { StatusPill } from './StatusPill';

interface CircuitRow {
  processor: string;
  circuitId: number;
  nIn: number;
  nOut: number;
  nState: number;
  gateCount: number;
  netlistHex: string;
  netlistSha256: string;
  blockHash: string;
  verifiedAt: number;
}

const ORDERGUARD = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355';

/**
 * The circuit census of a TapeOut processor. #census/<processor>/<id> deep-links a circuit.
 */
export function Census({ initialProcessor, initialCircuitId }: { initialProcessor: string | null; initialCircuitId: number | null }) {
  const [addr, setAddr] = useState(initialProcessor ?? ORDERGUARD);
  const [rows, setRows] = useState<CircuitRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [selId, setSelId] = useState<number | null>(initialCircuitId);
  const [showGates, setShowGates] = useState(false);

  const sel = rows.find((c) => c.circuitId === selId) ?? rows[0] ?? null;

  const load = async (a: string) => {
    setLoading(true);
    setMsg(null);
    try {
      const r = await api<{ circuits: CircuitRow[] }>(`/api/circuits/${a}`);
      setRows(r.circuits);
      if (!r.circuits.some((c) => c.circuitId === selId)) setSelId(r.circuits[0]?.circuitId ?? null);
      if (r.circuits.length === 0) setMsg('cache empty — scan the processor to pull its circuits from the chain');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const scan = async () => {
    setScanning(true);
    setMsg('scanning — every circuitInfo + netlist read, cached with the block hash it was read at…');
    try {
      const r = await api<{ scanned: number; total: number; blockHash: string }>(`/api/circuits/${addr}/scan`, { method: 'POST' });
      setMsg(`scanned ${r.scanned}/${r.total} circuits @ ${short(r.blockHash, 10)} — cached locally`);
      await load(addr);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setScanning(false);
    }
  };

  // the page should never open empty: load the cache on mount
  useEffect(() => {
    load(addr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = (id: number) => {
    setSelId(id);
    setShowGates(false);
    // make the circuit shareable without reloading
    history.replaceState(null, '', `#census/${addr}/${id}`);
  };

  return (
    <div className="space-y-4">
      <div className="card card-gradient flex flex-wrap items-end gap-3 px-5 py-4">
        <div className="min-w-[280px] flex-1">
          <div className="kicker mb-1.5">Processor</div>
          <input className="input font-mono text-[12px]" value={addr} onChange={(e) => setAddr(e.target.value)} aria-label="Processor address" spellCheck={false} />
        </div>
        {/^0x[0-9a-fA-F]{40}$/.test(addr) && (
          <a className="mb-2 text-[11px] text-accent hover:underline" href={OKLINK.address(addr)} target="_blank" rel="noreferrer">
            OKLink ↗
          </a>
        )}
        <button className="btn-ghost" onClick={() => load(addr)} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Load cache
        </button>
        <button className="btn-primary" onClick={scan} disabled={scanning || !/^0x[0-9a-fA-F]{40}$/.test(addr)}>
          {scanning ? <Loader2 size={14} className="animate-spin" /> : <Radar size={14} />} Scan chain
        </button>
      </div>
      {msg && <div className="rounded-lg border border-edge bg-raised px-4 py-2.5 text-[12px] text-muted">{msg}</div>}

      <div className="grid gap-4 lg:grid-cols-[1fr_460px]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-edge bg-raised/60 px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-muted">
            <span>{rows.length ? `${fmt(rows.length)} circuits cached` : 'circuits'}</span>
            <span>this is the corpus the differential gate tests the engine against</span>
          </div>
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full min-w-[560px] text-[12px]">
              <thead className="sticky top-0 bg-raised">
                <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                  <th className="px-4 py-2">id</th>
                  <th className="px-4 py-2">shape</th>
                  <th className="px-4 py-2">gates</th>
                  <th className="px-4 py-2">state</th>
                  <th className="px-4 py-2">netlist sha-256</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr
                    key={c.circuitId}
                    className={`cursor-pointer border-b border-edge/50 transition-colors hover:bg-accent/5 focus:outline-none focus-visible:bg-accent/10 ${sel?.circuitId === c.circuitId ? 'bg-accent/10' : ''}`}
                    onClick={() => select(c.circuitId)}
                    // every other table in the app puts a real button in the
                    // cell; this one is the exception, so make the row itself
                    // focusable and operable from the keyboard
                    tabIndex={0}
                    role="button"
                    aria-pressed={sel?.circuitId === c.circuitId}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        select(c.circuitId);
                      }
                    }}
                  >
                    <td className="px-4 py-2 font-mono font-semibold text-accent">#{c.circuitId}</td>
                    <td className="px-4 py-2 font-mono">
                      {c.nIn}→{c.nOut}
                    </td>
                    <td className="px-4 py-2 font-mono">{c.gateCount}</td>
                    <td className="px-4 py-2">{c.nState > 0 ? <span className="text-amber">latch ×{c.nState}</span> : <span className="text-muted">combinational</span>}</td>
                    <td className="px-4 py-2 font-mono text-[11px] text-muted">{short(c.netlistSha256, 10)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      {loading ? 'loading…' : 'no cached circuits — scan the processor first'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card px-5 py-4">
          {sel ? (
            <>
              <div className="flex items-center justify-between">
                <div className="kicker">Circuit #{sel.circuitId}</div>
                {sel.nState > 0 ? <span className="pill border border-amber/40 bg-amber/15 text-amber">sequential — not locally evaluated</span> : <StatusPill status="PINNED" />}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                <Meta k="inputs" v={String(sel.nIn)} />
                <Meta k="outputs" v={String(sel.nOut)} />
                <Meta k="records" v={String(sel.gateCount)} />
                <Meta k="bytes" v={String((sel.netlistHex.length - 2) / 2)} />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                <span>
                  read at block{' '}
                  <a className="text-accent hover:underline" href={OKLINK.block(sel.blockHash)} target="_blank" rel="noreferrer">
                    {short(sel.blockHash, 10)} ↗
                  </a>{' '}
                  · {new Date(sel.verifiedAt).toLocaleString()}
                </span>
                <CopyBtn value={sel.netlistSha256} />
              </div>
              <div className="mt-3">
                <div className="text-[10px] uppercase tracking-[0.18em] text-muted">netlist bytes</div>
                <div className="mt-1 flex items-start gap-2">
                  <div className="max-h-36 min-w-0 flex-1 overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed break-all text-accent-bright">
                    {sel.netlistHex}
                  </div>
                  <CopyBtn value={sel.netlistHex} />
                </div>
              </div>
              {sel.gateCount > 0 && (
                <>
                  <button className="btn-ghost mt-3 w-full" onClick={() => setShowGates((s) => !s)} aria-expanded={showGates}>
                    <ChevronDown size={13} className={`transition-transform ${showGates ? 'rotate-180' : ''}`} /> {showGates ? 'hide' : 'decode'} — {sel.gateCount} records
                  </button>
                  {showGates && (
                    <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-accent-bright">
                      {describeGates(decodeNetlist(sel.netlistHex), sel.nIn).map((g) => (
                        <div key={g}>{g}</div>
                      ))}
                    </div>
                  )}
                </>
              )}
              <div className="mt-3 text-[11px] leading-relaxed text-muted">
                NAND record: <span className="font-mono text-ink">0x00 | u24 a | u24 b</span>. Signals 0 and 1 are constants, 2…2+nIn−1 the inputs,
                and gate i writes signal 2+nIn+i; the last nOut signals are the outputs. The differential gate verifies this encoding byte-for-byte
                against the chain.
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-[200px] items-center justify-center text-center text-[13px] text-muted">Scan the processor to inspect its circuits.</div>
          )}
        </div>
      </div>
    </div>
  );
}

function Meta({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-lg border border-edge bg-raised px-3 py-2">
      <div className="text-[10px] uppercase tracking-[0.14em] text-muted">{k}</div>
      <div className="font-mono text-sm font-semibold text-ink">{v}</div>
    </div>
  );
}
