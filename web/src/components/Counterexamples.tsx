import { useEffect, useState } from 'react';
import { Download, FlaskConical, Loader2, ShieldCheck, ShieldAlert } from 'lucide-react';
import { api, type Health } from '../lib/types';

interface SweepSummary {
  sweepId: number;
  ts: number;
  total: number;
  agree: number;
  disagree: number;
  netlistSha256: string;
  gateCount: number;
  citation: string;
}

interface CexRow {
  id: number;
  pmt: number;
  disabledMember: number;
  govtEmployee: number;
  govtEmployeeSpouse: number;
  largeLandholder: number;
  vecHex: string;
  circuitOut: number;
  publishedOut: number;
  agree: number;
}

/**
 * Counterexamples page (audit C5 / expansion §5.2) — the signature beat.
 * Full exhaustive sweep of the declared input space, compiled netlist vs
 * the independently-written published description. Zero disagreements is
 * presented as the positive claim it is; a non-zero count would name vectors.
 */
export function Counterexamples() {
  const [latest, setLatest] = useState<SweepSummary | null>(null);
  const [rows, setRows] = useState<CexRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = () =>
    api<{ latest: SweepSummary | null; rows: CexRow[] }>('/api/counterexamples')
      .then((r) => {
        setLatest(r.latest);
        setRows(r.rows);
      })
      .catch((e) => setErr((e as Error).message));

  useEffect(() => {
    load();
  }, []);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api<SweepSummary>('/api/sweep', { method: 'POST' });
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const disagreements = rows.filter((r) => !r.agree);
  const shownAgree = rows.filter((r) => r.agree).slice(0, 12);

  return (
    <div className="space-y-4">
      <div className={`card card-gradient flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${latest ? (latest.disagree === 0 ? 'border-ok/40' : 'border-danger/40') : ''}`}>
        <div className="flex items-center gap-3">
          {latest ? (
            latest.disagree === 0 ? (
              <ShieldCheck size={22} className="text-ok" />
            ) : (
              <ShieldAlert size={22} className="text-danger" />
            )
          ) : (
            <FlaskConical size={22} className="text-muted" />
          )}
          <div>
            <div className="font-display text-lg font-bold">
              {latest
                ? latest.disagree === 0
                  ? `${latest.agree.toLocaleString()}/${latest.total.toLocaleString()} vectors agree`
                  : `${latest.disagree} counterexample${latest.disagree === 1 ? '' : 's'} found`
                : 'No sweep yet'}
            </div>
            <div className="text-[12px] text-muted">
              {latest
                ? `sweep #${latest.sweepId} · compiled netlist (${latest.gateCount} gates, sha ${latest.netlistSha256.slice(0, 10)}…) vs the independently-written published description`
                : 'run the exhaustive sweep — every valid vector, circuit vs publication'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {latest && (
            <a className="btn-ghost" href={`/api/counterexamples.csv?sweepId=${latest.sweepId}`} download>
              <Download size={14} /> CSV
            </a>
          )}
          <button className="btn-primary" onClick={run} disabled={busy}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />}
            {busy ? 'sweeping 1,616 vectors…' : 'Run sweep'}
          </button>
        </div>
      </div>
      {err && <div className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-2.5 text-[12px] text-danger">{err}</div>}

      {latest && (
        <>
          <div className="card px-5 py-4">
            <div className="text-[12px] leading-relaxed text-muted">
              <b className="text-ink">What this proves.</b> Every one of the 1,616 valid vectors (101 PMT
              scores × 2⁴ flags) was evaluated by the compiled NAND netlist and by the published rule —
              written from BISP's publication in a module that shares no code or constants with the
              compiler (enforced by the import-graph guard). Each row below carries the full evidence:
              the packed vector, both outputs. Zero disagreements is a positive claim anyone can
              re-check by re-running the sweep.
            </div>
            <div className="mt-2 font-mono text-[10.5px] text-muted">{latest.citation}</div>
          </div>

          {disagreements.length > 0 && (
            <div className="card border border-danger/40 px-5 py-4">
              <div className="kicker mb-3 text-danger">Counterexamples — circuit disagrees with the publication</div>
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                    <th className="pb-2">pmt</th>
                    <th className="pb-2">flags (d/g/s/l)</th>
                    <th className="pb-2">packed</th>
                    <th className="pb-2">circuit</th>
                    <th className="pb-2">published</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {disagreements.map((r) => (
                    <tr key={r.id} className="border-t border-edge/50 text-danger">
                      <td className="py-1.5">{r.pmt}</td>
                      <td className="py-1.5">{r.disabledMember}{r.govtEmployee}{r.govtEmployeeSpouse}{r.largeLandholder}</td>
                      <td className="py-1.5 text-accent">{r.vecHex}</td>
                      <td className="py-1.5">{r.circuitOut}</td>
                      <td className="py-1.5">{r.publishedOut}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {disagreements.length === 0 && rows.length > 0 && (
            <div className="card px-5 py-4">
              <div className="kicker mb-3">Evidence sample — agreeing vectors (of {latest.total.toLocaleString()})</div>
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                    <th className="pb-2">pmt</th>
                    <th className="pb-2">flags (d/g/s/l)</th>
                    <th className="pb-2">packed</th>
                    <th className="pb-2">circuit</th>
                    <th className="pb-2">published</th>
                    <th className="pb-2">verdict</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {shownAgree.map((r) => (
                    <tr key={r.id} className="border-t border-edge/50">
                      <td className="py-1.5">{r.pmt}</td>
                      <td className="py-1.5">{r.disabledMember}{r.govtEmployee}{r.govtEmployeeSpouse}{r.largeLandholder}</td>
                      <td className="py-1.5 text-accent">{r.vecHex}</td>
                      <td className="py-1.5">{r.circuitOut}</td>
                      <td className="py-1.5">{r.publishedOut}</td>
                      <td className="py-1.5">
                        <span className={`pill ${r.circuitOut ? 'bg-ok/15 text-ok border border-ok/30' : 'bg-danger/15 text-danger border border-danger/30'}`}>
                          {r.circuitOut ? 'ELIGIBLE' : 'NOT ELIGIBLE'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 text-[11px] text-muted">
                The full 1,616-row log is in the CSV export — per-row evidence, exactly as swept.
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
