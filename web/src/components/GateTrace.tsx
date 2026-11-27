import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, type RuleVector, type TraceResult } from '../lib/types';
import { CopyBtn } from './CopyBtn';
import { DecisionPill } from './StatusPill';

const ABBREV: Record<string, string> = {
  'pmt b0': 'b0', 'pmt b1': 'b1', 'pmt b2': 'b2', 'pmt b3': 'b3', 'pmt b4': 'b4', 'pmt b5': 'b5', 'pmt b6': 'b6',
  disabledMember: 'D', govtEmployee: 'G', govtEmployeeSpouse: 'S', largeLandholder: 'L',
};

/**
 * The value at every gate of one evaluation. The values come from the server,
 * from the same run that produces the decision — nothing is re-evaluated here.
 * Pins whose meaning is not found in the publication are marked, so it is
 * visible exactly where an unsourced condition changes the outcome.
 */
export function GateTrace({ ruleId, vector, maxH = 340 }: { ruleId: string; vector: RuleVector; maxH?: number }) {
  const [trace, setTrace] = useState<TraceResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [key, setKey] = useState('');

  const vectorKey = `${ruleId}|${vector.pmt}|${Number(vector.disabledMember)}${Number(vector.govtEmployee)}${Number(vector.govtEmployeeSpouse)}${Number(vector.largeLandholder)}`;

  useEffect(() => {
    if (key === vectorKey && (trace || err)) return; // already loaded for this vector
    let cancelled = false;
    api<TraceResult>('/api/trace', { method: 'POST', body: JSON.stringify({ ...vector, ruleId }) })
      .then((t) => {
        if (cancelled) return;
        setTrace(t);
        setErr(null);
        setKey(vectorKey);
      })
      .catch((e) => {
        if (cancelled) return;
        setErr((e as Error).message);
        setKey(vectorKey);
      });
    return () => {
      cancelled = true;
    };
  }, [vectorKey, key, trace, err]);

  if (key !== vectorKey) {
    return (
      <div className="flex items-center gap-2 px-2 py-3 text-[12px] text-muted" role="status">
        <Loader2 size={13} className="animate-spin" /> evaluating every gate…
      </div>
    );
  }
  if (err || !trace) return <div className="px-2 py-3 text-[12px] text-danger">Could not evaluate the gates: {err}</div>;

  const nIn = trace.inputs.length;
  const unsourcedSignals = new Set(trace.inputs.filter((i) => i.unsourced).map((i) => 2 + i.pin));
  const firstUnsourcedGate = trace.gates.findIndex((g) => unsourcedSignals.has(g.a) || unsourcedSignals.has(g.b));
  const last = trace.gates.length - 1;
  const sig = (n: number) => `s${String(n).padStart(2, '0')}`;

  return (
    <div className="space-y-3">
      {/* the pins */}
      <div>
        <div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-muted">inputs — 11 pins, LSB first</div>
        <div className="flex flex-wrap gap-1">
          {trace.inputs.map((i) => (
            <span
              key={i.pin}
              title={i.unsourced ? `${i.name} — not found in BISP’s published pages` : i.name}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10.5px] ${i.unsourced ? 'border-amber/50' : 'border-edge'} ${i.bit ? 'bg-accent/20 text-accent-bright' : 'bg-raised text-slate-400'}`}
            >
              {ABBREV[i.name] ?? i.name} <b>{i.bit ? 1 : 0}</b>
              {i.unsourced && <span className="ml-0.5 text-amber" aria-label="not found in the publication">†</span>}
            </span>
          ))}
        </div>
        <div className="mt-1 text-[10px] text-muted">
          packed <span className="font-mono text-accent">{trace.packed}</span> <CopyBtn value={trace.packed} />
          {unsourcedSignals.size > 0 && <span className="ml-2 text-amber">† not found in BISP’s published pages</span>}
        </div>
      </div>

      {/* the gates */}
      <div className="overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed" style={{ maxHeight: maxH }}>
        <div className="mb-1 text-slate-500">{'/* constants s00 = 0, s01 = 1 · inputs s02…' + sig(1 + nIn) + ' · a gate may only read signals before it */'}</div>
        {trace.gates.map((g) => {
          const readsUnsourced = unsourcedSignals.has(g.a) || unsourcedSignals.has(g.b);
          const tone = g.i === last ? 'text-ink' : readsUnsourced ? 'text-amber' : 'text-accent-bright';
          return (
            <div
              key={g.i}
              className={`flex items-baseline whitespace-pre ${g.i === last ? 'rounded bg-accent/10' : ''} ${g.i === firstUnsourcedGate ? 'rounded bg-amber/10' : ''}`}
            >
              <span className={`w-[34ch] shrink-0 ${tone}`}>
                <span className="text-slate-500">{`g${String(g.i).padStart(2, '0')}  `}</span>
                NAND(
                <Val s={g.a} v={g.aVal} />
                {', '}
                <Val s={g.b} v={g.bVal} />
                {')'}
                <span className="text-slate-500">{' → '}</span>
                <span className={g.i === last ? 'font-bold' : ''}>{sig(g.outSignal)}</span>
              </span>
              <span className="w-[11ch] shrink-0 text-slate-500">
                {`${g.aVal ? 1 : 0} ${g.bVal ? 1 : 0} → `}
                <b className={g.out ? 'text-accent-bright' : 'text-danger'}>{g.out ? 1 : 0}</b>
              </span>
              {g.i === firstUnsourcedGate && <span className="text-amber">← reads a pin that is not in the publication</span>}
              {g.i === last && <span className="text-ok">← the output</span>}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-muted">
          output signal <span className="font-mono text-ink">{sig(trace.gates[last]?.outSignal ?? 0)}</span> ={' '}
          <b className={trace.output ? 'text-ok' : 'text-danger'}>{trace.output ? 1 : 0}</b>
        </span>
        <DecisionPill decision={trace.decision} />
      </div>
    </div>
  );
}

function Val({ s, v }: { s: number; v: boolean }) {
  return (
    <span>
      {`s${String(s).padStart(2, '0')}`}
      <span className={v ? 'text-ok' : 'text-slate-500'}>{`=${v ? 1 : 0}`}</span>
    </span>
  );
}
