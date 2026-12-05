import { useCallback, useEffect, useState } from 'react';
import type { Page } from '../App';
import { ArrowRight, Download, GitCompareArrows, Link2, Loader2, Lock } from 'lucide-react';
import { PUBLISHED_RULE_ID, api, fmt, ruleOptionLabel, short, type DriftResult, type RuleView } from '../lib/types';
import { CopyBtn } from './CopyBtn';
import { RuleLabelPill } from './StatusPill';

/**
 * Policy drift (Addition 2): who moves when the cut-off moves.
 *
 * The input space is small enough to enumerate, so the set of households
 * that cross the line between two versions of a rule is computed exactly —
 * not estimated. One version is PUBLISHED; every other is a HYPOTHETICAL
 * compiled here, and the two are never blurred.
 */
export function Drift({ initialFrom, initialTo, rules, go }: { initialFrom: string | null; initialTo: string | null; rules: RuleView[]; go: (p: Page, ...rest: string[]) => void }) {
  const hypothetical = rules.filter((r) => r.label === 'HYPOTHETICAL');
  // #drift/<to> sets the target; unless that target is the published rule itself, drift is measured FROM it
  const targetIsPublished = rules.find((r) => r.ruleId === initialTo)?.label === 'PUBLISHED';
  const [fromId, setFromId] = useState(initialFrom ?? (targetIsPublished ? (hypothetical[0]?.ruleId ?? PUBLISHED_RULE_ID) : PUBLISHED_RULE_ID));
  const [toId, setToId] = useState(initialTo ?? hypothetical[0]?.ruleId ?? PUBLISHED_RULE_ID);
  const [result, setResult] = useState<DriftResult | null>(null);
  const [busy, setBusy] = useState<'load' | 'chain' | 'pin' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pinned, setPinned] = useState<{ seq: number; hash: string } | null>(null);

  const from = rules.find((r) => r.ruleId === fromId);
  const to = rules.find((r) => r.ruleId === toId);
  const bothLive = from?.circuit.status === 'live' && to?.circuit.status === 'live';

  const load = useCallback(
    async (onChain = false) => {
      setBusy(onChain ? 'chain' : 'load');
      setErr(null);
      setPinned(null);
      try {
        const d = await api<DriftResult>(`/api/drift?from=${encodeURIComponent(fromId)}&to=${encodeURIComponent(toId)}${onChain ? '&onChain=1' : ''}`);
        setResult(d);
      } catch (e) {
        setErr((e as Error).message);
        setResult(null);
      } finally {
        setBusy(null);
      }
    },
    [fromId, toId],
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const pick = (id: string, role: 'from' | 'to') => {
    setPinned(null);
    if (role === 'from') setFromId(id);
    else setToId(id);
  };

  const pin = async () => {
    setBusy('pin');
    try {
      const r = await api<{ entry: { seq: number; hash: string } }>('/api/drift/pin', { method: 'POST', body: JSON.stringify({ from: fromId, to: toId }) });
      setPinned(r.entry);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const options = (role: 'from' | 'to') => (
    <select
      className="input w-full min-w-0 text-[12px] sm:w-auto"
      value={role === 'from' ? fromId : toId}
      onChange={(e) => pick(e.target.value, role)}
      aria-label={role === 'from' ? 'From version' : 'To version'}
    >
      {rules.map((r) => (
        <option key={r.ruleId} value={r.ruleId}>
          {ruleOptionLabel(r).replace('what-if —', 'what-if ·')}
        </option>
      ))}
    </select>
  );

  return (
    <div className="space-y-4">
      <div className="card card-gradient px-5 py-4">
        <div className="flex items-center gap-3">
          <GitCompareArrows size={20} className="text-accent" />
          <div>
            <h2 className="font-display text-lg font-bold">Policy drift</h2>
            <div className="text-[12px] text-muted">
              Who gains and who loses eligibility when the cut-off moves — computed exactly, because every one of the{' '}
              {fmt(result?.total ?? from?.validProfiles ?? to?.validProfiles)} valid profiles can be evaluated under both versions.
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-edge/60 pt-3">
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-[0.14em] text-muted">from</div>
            {options('from')}
          </div>
          <ArrowRight size={16} className="mb-2 text-muted" />
          <div>
            <div className="mb-1 text-[10px] uppercase tracking-[0.14em] text-muted">to</div>
            {options('to')}
          </div>
          <div className="mb-1.5 flex flex-wrap gap-2">
            <RuleLabelPill label={from?.label} ruleId={fromId} />
            <span className="text-[11px] text-muted">→</span>
            <RuleLabelPill label={to?.label} ruleId={toId} />
          </div>
        </div>
      </div>

      {err && <div className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-2.5 text-[12px] text-danger">{err}</div>}

      {!result || busy === 'load' ? (
        <div className="card flex items-center justify-center px-4 py-10">
          <Loader2 size={22} className="animate-spin text-muted" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3">
            <Tile label="gain eligibility" value={result.gained} total={result.total} cls="text-ok" />
            <Tile label="lose eligibility" value={result.lost} total={result.total} cls="text-danger" />
            <Tile label="unchanged" value={result.unchanged} total={result.total} cls="text-ink" />
          </div>

          <div className="card px-5 py-4">
            <p className="text-[13px] leading-relaxed text-ink">
              Moving from <b>{result.from.title}</b> to <b>{result.to.title}</b>{' '}
              {result.gained === 0 ? 'makes no profile eligible' : (
                <>
                  makes <b className="text-ok">{fmt(result.gained)}</b> of {fmt(result.total)} household profiles eligible
                </>
              )}{' '}
              and {result.lost === 0 ? 'removes eligibility from none' : (
                <>
                  removes eligibility from <b className="text-danger">{fmt(result.lost)}</b>
                </>
              )}.
            </p>
            <p className="mt-2 text-[12px] leading-relaxed text-muted">
              Both versions are compiled circuits, each checked against its own reference on every vector before it is used here.{' '}
              {result.to.label === 'HYPOTHETICAL' || result.from.label === 'HYPOTHETICAL'
                ? 'The what-if is not BISP policy — it is what this registry would compile at those cut-offs.'
                : ''}
            </p>
          </div>

          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge bg-raised/60 px-4 py-2.5">
              <div className="kicker !mb-0">Profiles that cross the line — {fmt(result.moved.length)}</div>
              <div className="flex flex-wrap items-center gap-2">
                {result.moved.length > 0 && (
                  <a className="btn-ghost !px-2.5 !py-1 text-[11px]" href={`/api/drift.csv?from=${fromId}&to=${toId}`} download>
                    <Download size={12} /> CSV
                  </a>
                )}
                {bothLive && !result.chain.attempted && (
                  <button className="btn-lime !px-2.5 !py-1 text-[11px]" onClick={() => load(true)} disabled={busy !== null}>
                    {busy === 'chain' ? <Loader2 size={12} className="animate-spin" /> : null} Prove each one on chain
                  </button>
                )}
                {result.moved.length > 0 && (
                  <button className="btn-ghost !px-2.5 !py-1 text-[11px]" onClick={pin} disabled={busy !== null}>
                    {busy === 'pin' ? <Loader2 size={12} className="animate-spin" /> : <Lock size={12} />} Pin this finding to the ledger
                  </button>
                )}
              </div>
            </div>
            {result.moved.length === 0 ? (
              <div className="px-4 py-10 text-center text-[13px] text-muted">No profile moves between these two versions.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                      <th className="px-4 py-2">moves</th>
                      <th className="px-4 py-2">pmt</th>
                      <th className="px-4 py-2">disabled</th>
                      <th className="px-4 py-2">packed</th>
                      <th className="px-4 py-2">from</th>
                      <th className="px-4 py-2">to</th>
                      {result.chain.attempted && <th className="px-4 py-2">on chain</th>}
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {result.moved.map((m) => (
                      <tr key={m.vecHex} className="border-t border-edge/50 hover:bg-accent/5">
                        <td className="px-4 py-1.5">
                          <span className={`pill ${m.toOut === 1 ? 'bg-ok/15 text-ok border border-ok/30' : 'bg-danger/15 text-danger border border-danger/30'}`}>
                            {m.toOut === 1 ? 'GAINED' : 'LOST'}
                          </span>
                        </td>
                        <td className="px-4 py-1.5">{m.pmt}</td>
                        <td className="px-4 py-1.5">{m.disabledMember ? 'yes' : 'no'}</td>
                        <td className="px-4 py-1.5 text-accent">
                          {m.vecHex} <CopyBtn value={m.vecHex} />
                        </td>
                        <td className={`px-4 py-1.5 ${m.fromOut ? 'text-ok' : 'text-danger'}`}>{m.fromOut ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</td>
                        <td className={`px-4 py-1.5 ${m.toOut ? 'text-ok' : 'text-danger'}`}>{m.toOut ? 'ELIGIBLE' : 'NOT ELIGIBLE'}</td>
                        {result.chain.attempted && (
                          <td className="px-4 py-1.5">
                            {m.fromChain === m.fromOut && m.toChain === m.toOut ? (
                              <span className="text-ok">both agree</span>
                            ) : (
                              <span className="text-amber">not confirmed</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[12px]">
            <div>
              <div className="kicker text-[10px]">On-chain proof</div>
              {result.chain.attempted ? (
                <span>
                  {fmt(result.chain.proven)} of {fmt(result.moved.length)} moved profiles evaluated on <b>both</b> circuits at block{' '}
                  {fmt(result.chain.blockNumber)}
                  {result.chain.node === 'fork-rehearsal' && <span className="ml-1 text-amber">(local fork rehearsal — not mainnet)</span>}
                </span>
              ) : bothLive ? (
                <span className="text-muted">Both circuits are live — the moved profiles can be proven on chain.</span>
              ) : (
                <span className="text-muted">
                  Not available yet: it needs both versions taped out.{' '}
                  {!bothLive && result.to.label === 'HYPOTHETICAL' ? 'Taping out a what-if costs about as much as the published rule.' : ''}
                </span>
              )}
            </div>
            {pinned && (
              <span className="flex items-center gap-2">
                pinned as ledger entry{' '}
                <a className="font-mono text-accent hover:underline" href={`#ledger/${pinned.seq}`}>
                  <Link2 size={11} className="mr-1 inline" />#{pinned.seq} · {short(pinned.hash, 12)}
                </a>
              </span>
            )}
            {result.moved.length > 0 && !pinned && (
              <button className="text-[11px] text-accent hover:underline" onClick={() => go('verify', toId)}>
                decide a profile under “{result.to.label === 'HYPOTHETICAL' ? 'the what-if' : result.to.ruleId}” →
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ label, value, total, cls }: { label: string; value: number; total: number; cls: string }) {
  return (
    <div className="card px-4 py-4">
      <div className="kicker mb-1.5 text-[10px]">{label}</div>
      <div className={`font-display text-3xl font-bold ${cls}`}>{fmt(value)}</div>
      <div className="mt-0.5 text-[11px] text-muted">of {fmt(total)} profiles</div>
    </div>
  );
}

