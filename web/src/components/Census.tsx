import { useEffect, useState } from 'react';
import { Loader2, Radar, RefreshCw } from 'lucide-react';
import { api, short } from '../lib/types';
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

export function Census() {
  const [addr, setAddr] = useState(ORDERGUARD);
  const [rows, setRows] = useState<CircuitRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<CircuitRow | null>(null);

  const load = async (a: string) => {
    setLoading(true);
    setMsg(null);
    try {
      const r = await api<{ circuits: CircuitRow[] }>(`/api/circuits/${a}`);
      setRows(r.circuits);
      setSel(r.circuits[0] ?? null);
      if (r.circuits.length === 0) setMsg('cache empty — run a scan to pull this processor from the chain');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const scan = async () => {
    setScanning(true);
    setMsg('scanning — every circuitInfo + netlist read, cached with its block hash…');
    try {
      const r = await api<{ scanned: number; total: number; blockHash: string }>(
        `/api/circuits/${addr}/scan`,
        { method: 'POST' },
      );
      setMsg(`scanned ${r.scanned}/${r.total} circuits @ ${short(r.blockHash, 10)} — cached locally`);
      await load(addr);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setScanning(false);
    }
  };

  // audit M2: auto-load the cache on mount — the page should never open empty
  useEffect(() => {
    load(addr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <div className="card card-gradient flex flex-wrap items-end gap-3 px-5 py-4">
        <div className="min-w-[280px] flex-1">
          <div className="kicker mb-1.5">Processor</div>
          <input className="input font-mono text-[12px]" value={addr} onChange={(e) => setAddr(e.target.value)} />
        </div>
        <button className="btn-ghost" onClick={() => load(addr)} disabled={loading}>
          {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Load cache
        </button>
        <button className="btn-primary" onClick={scan} disabled={scanning}>
          {scanning ? <Loader2 size={14} className="animate-spin" /> : <Radar size={14} />} Scan chain
        </button>
      </div>
      {msg && <div className="rounded-lg border border-edge bg-raised px-4 py-2.5 text-[12px] text-muted">{msg}</div>}

      <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
        <div className="card overflow-hidden">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="border-b border-edge bg-raised/60 text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                <th className="px-4 py-2.5">id</th>
                <th className="px-4 py-2.5">shape</th>
                <th className="px-4 py-2.5">gates</th>
                <th className="px-4 py-2.5">state</th>
                <th className="px-4 py-2.5">netlist sha-256</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr
                  key={c.circuitId}
                  className={`cursor-pointer border-b border-edge/50 transition-colors hover:bg-accent/5 ${
                    sel?.circuitId === c.circuitId ? 'bg-accent/10' : ''
                  }`}
                  onClick={() => setSel(c)}
                >
                  <td className="px-4 py-2 font-mono font-semibold text-accent">#{c.circuitId}</td>
                  <td className="px-4 py-2 font-mono">
                    {c.nIn}→{c.nOut}
                  </td>
                  <td className="px-4 py-2 font-mono">{c.gateCount}</td>
                  <td className="px-4 py-2">{c.nState > 0 ? <span className="text-amber">latch</span> : '—'}</td>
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

        <div className="card px-5 py-4">
          {sel ? (
            <>
              <div className="flex items-center justify-between">
                <div className="kicker">Circuit #{sel.circuitId}</div>
                <StatusPill status={sel.nState > 0 ? 'PENDING' : 'PINNED'} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                <Meta k="inputs" v={String(sel.nIn)} />
                <Meta k="outputs" v={String(sel.nOut)} />
                <Meta k="records" v={String(sel.gateCount)} />
                <Meta k="bytes" v={String((sel.netlistHex.length - 2) / 2)} />
              </div>
              <div className="mt-3">
                <div className="text-[10px] uppercase tracking-[0.18em] text-muted">netlist bytes</div>
                <div className="mt-1 max-h-40 overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-accent-bright break-all">
                  {sel.netlistHex}
                </div>
              </div>
              <div className="mt-3 text-[11px] leading-relaxed text-muted">
                NAND record: <span className="font-mono text-ink">0x00 | u24 a | u24 b</span>. Signals 0/1
                are constants, 2..2+nIn-1 the inputs, gate i writes signal 2+nIn+i; the last nOut signals
                are the outputs. This exact encoding is what the differential test verifies byte-for-byte
                against the chain.
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-[200px] items-center justify-center text-center text-[13px] text-muted">
              Select a circuit to inspect its netlist bytes.
            </div>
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
