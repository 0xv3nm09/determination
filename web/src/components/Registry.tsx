import { BookOpen, Copy, Check, ExternalLink, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { short, type Health } from '../lib/types';
import { decodeNetlist, describeGates } from '../lib/netlist';
import { StatusPill } from './StatusPill';

/** Registry page (audit §5.1) — served by GET /api/registry; no hardcoded claims. */
export function Registry({ health }: { health: Health | null }) {
  const r = health?.registry;
  const [gateLines, setGateLines] = useState<string[] | null>(null);

  const toggleGates = () => {
    if (gateLines) {
      setGateLines(null);
      return;
    }
    if (!r) return;
    try {
      setGateLines(describeGates(decodeNetlist(r.netlistHex), r.nIn));
    } catch {
      setGateLines(['decode failed — netlist bytes did not parse']);
    }
  };

  if (!r) {
    return (
      <div className="card px-6 py-10 text-center text-[13px] text-muted">
        Registry unavailable — the API could not be reached.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card card-gradient px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BookOpen size={18} className="text-accent" />
            <span className="font-display text-xl font-bold">{r.ruleId}</span>
          </div>
          <StatusPill status={r.circuit.status === 'live' ? 'LIVE' : 'COMPILED'} />
        </div>
        <div className="mt-4 font-mono text-[14px] leading-relaxed text-accent-bright">{r.ruleText}</div>
        <div className="mt-4 rounded-lg border border-edge bg-bg/60 px-4 py-3">
          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
            <ExternalLink size={12} className="mt-0.5 shrink-0 text-accent" />
            <span>
              <b className="text-ink">Source citation.</b> {r.citation}
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card px-5 py-4">
          <div className="kicker mb-3">Pin table (fixed contract)</div>
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                <th className="pb-2">bit</th>
                <th className="pb-2">pin</th>
                <th className="pb-2">meaning</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {[
                ['0–6', 'pmt[0..6]', 'PMT score, little-endian 7-bit field (0..100 valid)'],
                ['7', 'disabledMember', 'relaxes the cutoff to 37 (published: differently abled)'],
                ['8', 'govtEmployee', 'hard exclusion'],
                ['9', 'govtEmployeeSpouse', 'hard exclusion'],
                ['10', 'largeLandholder', 'hard exclusion'],
              ].map(([bit, pin, meaning]) => (
                <tr key={pin} className="border-t border-edge/50">
                  <td className="py-2 text-accent">{bit}</td>
                  <td className="py-2">{pin}</td>
                  <td className="py-2 font-sans text-[11px] text-muted">{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 text-[11px] text-muted">
            Packing: LSB-first into bytes — pin i is bit (i mod 8) of byte ⌊i/8⌋.
          </div>
        </div>

        <div className="card px-5 py-4">
          <div className="kicker mb-3">Frozen artifact</div>
          <Row k="gates" v={`${r.gateCount} NAND`} />
          <Row k="bytes" v={String(r.byteLength)} />
          <Row k="netlist sha-256" v={short(r.netlistSha256, 20)} copy={r.netlistSha256} />
          <Row k="netlist hex" v={short(r.netlistHex, 16)} copy={r.netlistHex} />
          <Row k="thresholds" v={`standard ${r.thresholds.standard} · pwd ${r.thresholds.pwd}`} />
          <Row k="circuit status" v={r.circuit.status.toUpperCase()} />
          <Row k="processor" v={r.circuit.processor ?? '— (tape-out pending)'} />
          <Row k="circuit id" v={r.circuit.circuitId !== null ? `#${r.circuit.circuitId}` : '—'} />
          <Row k="liveness probe" v={`OrderGuard #${r.livenessProbe.circuitId}`} />
          <button className="btn-ghost mt-3 w-full" onClick={toggleGates}>
            {gateLines ? 'hide decoded gate list' : 'decode the netlist'}
          </button>
          {gateLines && (
            <div className="mt-2 max-h-48 overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-accent-bright">
              {gateLines.map((g) => (
                <div key={g}>{g}</div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card px-5 py-4">
        <div className="kicker mb-2">Disclosures (FR-14)</div>
        <div className="space-y-2 text-[12px] leading-relaxed text-muted">
          <p className="flex items-start gap-2">
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              <b className="text-ink">The PMT scoring formula is not published.</b> The cut-offs are; this
              freezes the eligibility test, not the score computation. That is where accountability should
              reach next, not something we can substitute.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              <b className="text-ink">TapeOut on X Layer is third-party infrastructure</b> — processors are
              beacon proxies whose implementation can be swapped by their owner, and the protocol is
              unaudited. The Live Stack page watches for implementation drift against a frozen baseline.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              <b className="text-ink">No per-determination corroboration is claimed</b> while the circuit is
              compiled-only. The verification that exists today is the engine attestation: byte-equivalence
              with on-chain eval() across 19 live circuits (see the Live Stack gate artifact).
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v, copy }: { k: string; v: string; copy?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex items-center gap-1.5">
        {copy && (
          <button
            className="flex items-center gap-1 rounded border border-edge bg-raised px-1.5 py-0.5 text-[10px] text-muted hover:border-accent/50 hover:text-accent"
            onClick={() => navigator.clipboard.writeText(copy).then(() => {
              setDone(true);
              setTimeout(() => setDone(false), 1200);
            }, () => undefined)}
          >
            {done ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
          </button>
        )}
        <span className="truncate font-mono text-[11px] text-ink" title={v}>
          {v}
        </span>
      </span>
    </div>
  );
}
