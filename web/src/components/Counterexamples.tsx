import { Fragment, useCallback, useEffect, useState } from 'react';
import { Download, FlaskConical, Loader2, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Page } from '../App';
import { PUBLISHED_RULE_ID, api, fmt, ruleOptionLabel, type CounterexampleRow, type RuleView, type SweepSummary } from '../lib/types';
import { CopyBtn } from './CopyBtn';
import { RuleLabelPill, RowStatusPill } from './StatusPill';
import { SourcingNotice } from './SourcingNotice';
import { GateTrace } from './GateTrace';

type Filter = 'disagreement' | 'chain_unavailable' | 'all';

/**
 * What each version is checked against. The comparison version is checked
 * against the published cut-offs read from the publication — calling that
 * "the what-if with its constants", as a two-way branch did, understated the
 * strongest comparison in the registry.
 */
const REFERENCE_NOTE: Record<SweepSummary['checkedAgainst'], string> = {
  'published-literal': 'the description is the publication, with its own literals',
  'cut-offs-only-literal': 'the description is the published cut-offs alone, with its own literals',
  parameterised: 'the description is the what-if with its constants',
};

const REFERENCE_PHRASE: Record<SweepSummary['checkedAgainst'], string> = {
  'published-literal': 'the publication',
  'cut-offs-only-literal': 'the published cut-offs alone',
  parameterised: 'the what-if definition',
};

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'disagreement', label: 'disagreements' },
  { id: 'chain_unavailable', label: 'chain unavailable' },
  { id: 'all', label: 'all rows' },
];

/**
 * The counterexample log (FR-07 / FR-08) — the signature beat.
 *
 * Every valid vector is evaluated by the compiled netlist and by the rule's
 * independent description and — once the circuit is live — by the circuit
 * itself on X Layer. A sweep with two legs is labelled two legs; it never
 * borrows the authority of a third.
 */
export function Counterexamples({ initialRuleId, rules, go }: { initialRuleId: string | null; rules: RuleView[]; go: (p: Page, ...rest: string[]) => void }) {
  const [ruleId, setRuleId] = useState(initialRuleId ?? PUBLISHED_RULE_ID);
  // start on 'all': a clean sweep has no disagreement rows, and an empty grid
  // is the worst possible presentation of a good result
  const [filter, setFilter] = useState<Filter>('all');
  const [summary, setSummary] = useState<SweepSummary | null>(null);
  const [rows, setRows] = useState<CounterexampleRow[]>([]);
  const [busy, setBusy] = useState<'local' | 'chain' | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [traced, setTraced] = useState<number | null>(null);
  /**
   * A clean sweep has no disagreement rows, so the default view is 'all' — and
   * 'all' is 1,616 rows, each with a stateful copy button. Render a page of
   * them and let the reader ask for the rest; the CSV is the complete log
   * either way.
   */
  const [showAll, setShowAll] = useState(false);
  const PAGE = 200;

  const rule = rules.find((r) => r.ruleId === ruleId);
  const live = rule?.circuit.status === 'live';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api<{ latest: SweepSummary | null; rows: CounterexampleRow[] }>(
        `/api/counterexamples?ruleId=${encodeURIComponent(ruleId)}&limit=2000&status=${filter}`,
      );
      setSummary(r.latest);
      setRows(r.rows);
      setShowAll(false);
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [ruleId, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (onChain: boolean) => {
    setBusy(onChain ? 'chain' : 'local');
    setErr(null);
    try {
      const s = await api<SweepSummary>('/api/sweep', { method: 'POST', body: JSON.stringify({ ruleId, onChain }) });
      // land on whichever view actually has rows for this sweep
      const cleanAfter = s.disagreements.netlist_vs_description === 0 && s.disagreements.chain_vs_netlist === 0;
      setFilter(cleanAfter ? 'all' : 'disagreement');
      await load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const onMainnet = summary?.legs === 3 && summary.chain === 'xlayer';
  const clean = summary !== null && summary.disagreements.netlist_vs_description === 0 && summary.disagreements.chain_vs_netlist === 0;

  return (
    <div className="space-y-4">
      <div className={`card card-gradient px-5 py-4 ${summary ? (clean ? 'border-ok/40' : 'border-danger/40') : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {summary ? clean ? <ShieldCheck size={22} className="text-ok" /> : <ShieldAlert size={22} className="text-danger" /> : <FlaskConical size={22} className="text-muted" />}
            <div>
              <div className="font-display text-lg font-bold">
                {summary ? `${fmt(summary.agrees)}/${fmt(summary.total)} vectors agree` : 'No sweep yet'}
              </div>
              <div className="text-[12px] text-muted">
                {summary
                  ? onMainnet
                    ? `across the compiled netlist, the independent description and X Layer mainnet itself — every vector, pinned at block ${fmt(summary.blockNumber)}`
                    : `across the compiled netlist and the independent description — ${summary.legsLabel ?? '2 of 3 legs'}`
                  : 'run the exhaustive sweep: every valid vector, circuit against description'}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {summary && (
              <a className="btn-ghost" href={`/api/counterexamples.csv?sweepId=${summary.sweepId}`} download>
                <Download size={14} /> CSV
              </a>
            )}
            {live && (
              <button
                className="btn-lime"
                onClick={() => run(true)}
                disabled={busy !== null}
                title={`Evaluate all ${fmt(rule?.validProfiles)} vectors on X Layer mainnet, at one pinned block`}
              >
                {busy === 'chain' ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {busy === 'chain' ? 'evaluating on chain…' : 'Sweep on chain'}
              </button>
            )}
            <button className="btn-primary" onClick={() => run(false)} disabled={busy !== null} title="Re-run the two local legs: compiled netlist against the independent description">
              {busy === 'local' ? <Loader2 size={14} className="animate-spin" /> : <FlaskConical size={14} />}
              {busy === 'local' ? `sweeping ${fmt(rule?.validProfiles)} vectors…` : live ? 'Sweep locally' : 'Run sweep'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-edge/60 pt-3">
          <select className="input w-full sm:!w-auto !py-1.5 text-[12px]" value={ruleId} onChange={(e) => setRuleId(e.target.value)} aria-label="Rule version">
            {rules.map((r) => (
              <option key={r.ruleId} value={r.ruleId}>
                {ruleOptionLabel(r)}
              </option>
            ))}
          </select>
          <RuleLabelPill label={rule?.label} ruleId={rule?.ruleId} />
          <span className="ml-auto flex rounded-lg border border-edge bg-raised p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${filter === f.id ? 'bg-accent/20 text-accent-bright' : 'text-muted hover:text-ink'}`}
              >
                {f.label}
              </button>
            ))}
          </span>
        </div>
      </div>

      {err && <div className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-2.5 text-[12px] text-danger">{err}</div>}

      {summary && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Leg
            label="netlist = description"
            value={`${fmt(summary.netlistAgrees)}/${fmt(summary.total)}`}
            ok={summary.disagreements.netlist_vs_description === 0}
            note={REFERENCE_NOTE[summary.checkedAgainst]}
          />
          <Leg
            label="circuit answered on chain"
            value={summary.legs === 2 ? 'not attempted' : `${fmt(summary.chainAnswered)}/${fmt(summary.total)}`}
            ok={summary.legs === 2 ? null : summary.disagreements.chain_unavailable === 0}
            note={summary.legs === 2 ? 'the circuit is not live, so there is no third leg' : `${fmt(summary.disagreements.chain_unavailable)} unanswered — RPC weather, not evidence`}
          />
          <Leg
            label="chain = local engine"
            value={summary.legs === 2 ? '—' : `${fmt(summary.chainAgrees)}/${fmt(summary.chainAnswered)}`}
            ok={summary.legs === 2 ? null : summary.disagreements.chain_vs_netlist === 0}
            note="the strongest claim: X Layer's own eval() agrees with this machine"
          />
        </div>
      )}

      {rule?.caveat && <SourcingNotice rule={rule} rules={rules} go={go} />}

      {summary && (
        <div className="card px-5 py-4 text-[12px] leading-relaxed text-muted">
          <b className="text-ink">What this proves.</b> Each of the {fmt(summary.total)} valid household profiles (101 PMT scores × 2⁴ flags) is
          evaluated by the compiled NAND netlist and by the rule written independently from{' '}
          {REFERENCE_PHRASE[summary.checkedAgainst]} — in a module that shares no code or
          constants with the compiler, enforced by an import-graph guard. Every row carries its own evidence below and in the CSV.{' '}
          {clean
            ? 'Zero disagreements is a positive claim anyone can re-check by re-running the sweep.'
            : 'A disagreement is a counterexample: the rule as hardware does not match the rule as written.'}
        </div>
      )}

      {loading ? (
        <div className="card flex items-center justify-center px-4 py-10">
          <Loader2 size={22} className="animate-spin text-muted" />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge bg-raised/60 px-4 py-2.5">
            <div className="kicker !mb-0">Evidence — {filter === 'all' ? `all ${fmt(rows.length)} rows shown` : `${fmt(rows.length)} ${FILTERS.find((f) => f.id === filter)?.label}`}</div>
            {summary && (
              <button className="text-[10px] text-muted hover:text-accent" onClick={() => go('registry')} title={summary.netlistSha256}>
                sweep #{summary.sweepId} · {summary.gateCount} gates · netlist <span className="font-mono">{summary.netlistSha256.slice(0, 10)}…</span>
              </button>
            )}
          </div>
          {rows.length === 0 ? (
            <div className="px-4 py-10 text-center text-[13px] text-muted">
              {summary
                ? filter === 'disagreement'
                  ? `All ${summary.total.toLocaleString()} profiles agree. Nothing in this sweep contradicts the rule.`
                  : 'No rows of this kind in this sweep.'
                : 'No sweep yet — run one.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                    <th className="px-4 py-2">pmt</th>
                    <th className="px-4 py-2">disabled</th>
                    <th className="px-4 py-2">excluded as</th>
                    <th className="px-4 py-2">packed</th>
                    <th className="px-4 py-2">netlist</th>
                    <th className="px-4 py-2">description</th>
                    <th className="px-4 py-2">on chain</th>
                    <th className="px-4 py-2">status</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {(showAll ? rows : rows.slice(0, PAGE)).map((r) => (
                    <Fragment key={r.id}>
                    <tr className={`border-t border-edge/50 hover:bg-accent/5 ${traced === r.id ? 'bg-accent/5' : ''}`}>
                      <td className="px-4 py-1.5">{r.pmt}</td>
                      <td className="px-4 py-1.5">{r.disabledMember ? 'yes' : 'no'}</td>
                      <td className="px-4 py-1.5">{excludedAs(r)}</td>
                      <td className="px-4 py-1.5 text-accent">
                        {r.vecHex} <CopyBtn value={r.vecHex} />
                      </td>
                      <td className={r.circuitOut ? 'text-ok' : 'text-danger'}>{r.circuitOut ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</td>
                      <td className={r.descriptionOut ? 'text-ok' : 'text-danger'}>{r.descriptionOut ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</td>
                      <td className="px-4 py-1.5">
                        {r.chainOut === null ? <span className="text-slate-500">—</span> : <span className={r.chainOut ? 'text-ok' : 'text-danger'}>{r.chainOut ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</span>}
                      </td>
                      <td className="px-4 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <RowStatusPill status={r.status} />
                          <button
                            className="rounded border border-edge px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:border-accent/50 hover:text-accent"
                            onClick={() => setTraced(traced === r.id ? null : r.id)}
                            aria-expanded={traced === r.id}
                            title="Show the value at every gate for this vector"
                          >
                            trace
                          </button>
                        </div>
                      </td>
                    </tr>
                    {traced === r.id && (
                      <tr className="border-t border-edge/50">
                        <td colSpan={8} className="bg-raised/40 px-4 py-3">
                          <GateTrace
                            key={`${ruleId}-${r.id}`}
                            ruleId={ruleId}
                            vector={{ pmt: r.pmt, disabledMember: !!r.disabledMember, govtEmployee: !!r.govtEmployee, govtEmployeeSpouse: !!r.govtEmployeeSpouse, largeLandholder: !!r.largeLandholder }}
                            maxH={260}
                          />
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > PAGE && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-edge/60 px-4 py-2 text-[11px] text-muted">
              <span>
                Showing {fmt(showAll ? rows.length : PAGE)} of {fmt(rows.length)}
                {summary && rows.length < summary.total ? ` (of ${fmt(summary.total)} swept)` : ''}. The full log is in the CSV.
              </span>
              <button className="text-accent hover:underline" onClick={() => setShowAll((s) => !s)}>
                {showAll ? `show the first ${PAGE}` : `show all ${fmt(rows.length)} rows`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function excludedAs(r: CounterexampleRow): string {
  const e = [r.govtEmployee && 'govt', r.govtEmployeeSpouse && 'spouse', r.largeLandholder && 'land'].filter(Boolean);
  return e.length ? e.join(' + ') : '—';
}

function Leg({ label, value, ok, note }: { label: string; value: string; ok: boolean | null; note: string }) {
  return (
    <div className="card px-4 py-4">
      <div className="kicker mb-1.5 text-[10px]">{label}</div>
      <div className={`font-display text-2xl font-bold ${ok === null ? 'text-muted' : ok ? 'text-ink' : 'text-danger'}`}>{value}</div>
      <div className="mt-0.5 text-[11px] text-muted">{note}</div>
    </div>
  );
}
