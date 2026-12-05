import { useEffect, useState } from 'react';
import { BookOpen, ChevronDown, Cpu, FlaskConical, Loader2, ShieldAlert } from 'lucide-react';
import type { Page } from '../App';
import { CUT_ONLY_RULE_ID, PUBLISHED_RULE_ID, api, fmt, ruleOptionLabel, short, type Health, type RuleView, type TapeoutPlan } from '../lib/types';
import { decodeNetlist, describeGates } from '../lib/netlist';
import { CopyBtn } from './CopyBtn';
import { CircuitPill, Kicker, RuleLabelPill, StatusPill } from './StatusPill';
import { SourcingNotice } from './SourcingNotice';

const oklink = {
  address: (a: string) => `https://www.oklink.com/x-layer/address/${a}`,
  tx: (h: string) => `https://www.oklink.com/x-layer/tx/${h}`,
  block: (h: string) => `https://www.oklink.com/x-layer/block/${h}`,
};

/**
 * The registry — every claim about the rule comes from /api/registry and
 * /api/tapeout/plan. Nothing here is typed by hand.
 */
export function Registry({ rules, health, go }: { rules: RuleView[]; health: Health | null; go: (p: Page, ...rest: string[]) => void }) {
  const [ruleId, setRuleId] = useState(PUBLISHED_RULE_ID);
  const [gateLines, setGateLines] = useState<string[] | null>(null);
  const [plan, setPlan] = useState<TapeoutPlan | { live: true; error?: never } | { error: string } | null>(null);

  const rule = rules.find((r) => r.ruleId === ruleId) ?? rules[0];
  const live = rule?.circuit.status === 'live';

  useEffect(() => {
    setGateLines(null);
    setPlan(null);
    if (!rule || rule.circuit.status === 'live') return;
    let cancelled = false;
    api<TapeoutPlan | { live: true } | { error: string }>(`/api/tapeout/plan?ruleId=${encodeURIComponent(rule.ruleId)}`)
      .then((p) => {
        if (!cancelled) setPlan(p);
      })
      .catch((e) => {
        if (!cancelled) setPlan({ error: (e as Error).message });
      });
    return () => {
      cancelled = true;
    };
  }, [rule?.ruleId, live]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rule) {
    return (
      <div className="card px-6 py-10 text-center text-[13px] text-muted" role="status">
        {health === null ? (
          <span className="animate-pulse-soft">connecting to X Layer…</span>
        ) : health.ok === false ? (
          'The API answered but the chain is unreachable — see the banner above.'
        ) : (
          'The API returned no rule versions.'
        )}
      </div>
    );
  }

  const published = rule.label === 'PUBLISHED';
  const quote = plan && 'fees' in plan ? plan : null;
  const fr02 = health?.fr02?.[rule.ruleId] ?? null;
  const rehearsal = health?.rehearsal ?? null;
  const myRehearsal = rehearsal?.tapeouts.find((t) => t.ruleId === rule.ruleId) ?? null;

  return (
    <div className="space-y-4">
      {/* the rule */}
      <div className="card card-gradient px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <BookOpen size={18} className="text-accent" />
            <span className="font-display text-xl font-bold">{rule.ruleId}</span>
            <RuleLabelPill label={rule.label} ruleId={rule.ruleId} />
          </div>
          <CircuitPill status={rule.circuit.status} />
        </div>
        <div className="mt-1 text-[13px] text-muted">{rule.title}</div>
        <div className="mt-4 font-mono text-[14px] leading-relaxed text-accent-bright">{rule.ruleText}</div>
        {rule.caveat && (
          <div className="mt-4">
            <SourcingNotice rule={rule} rules={rules} go={go} />
          </div>
        )}

        {published ? (
          <div className="mt-4 rounded-lg border border-edge bg-bg/60 px-4 py-3">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted">Source citation</div>
            <div className="mt-1 text-[12px] leading-relaxed text-ink">{rule.citation}</div>
          </div>
        ) : (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-[12px] leading-relaxed text-amber">
            <ShieldAlert size={14} className="mt-0.5 shrink-0" />
            <span>
              <b>A what-if, not BISP policy.</b> {rule.note} Its reference is the same rule with these cut-offs substituted — no publication
              states them.
            </span>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3 text-[12px]">
          <select className="input w-full sm:!w-auto !py-1.5 text-[12px]" value={rule.ruleId} onChange={(e) => setRuleId(e.target.value)} aria-label="Rule version">
            {rules.map((r) => (
              <option key={r.ruleId} value={r.ruleId}>
                {ruleOptionLabel(r)}
              </option>
            ))}
          </select>
          <span className="text-muted">
            cut-offs: standard <b className="text-ink">{rule.thresholds.standard}</b>
            {rule.thresholds.pwd > rule.thresholds.standard && (
              <>
                {' '}
                · PWD <b className="text-ink">{rule.thresholds.pwd}</b>
              </>
            )}
          </span>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* pins */}
        <div className="card px-5 py-4">
          <Kicker>Pin table — the fixed contract</Kicker>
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
                ['0–6', 'pmt[0..6]', 'PMT score, little-endian 7-bit field (0…100 valid)'],
                ['7', 'disabledMember', rule.thresholds.pwd > rule.thresholds.standard ? `relaxes the cut-off to ${rule.thresholds.pwd}` : 'no effect under this version'],
                ['8', 'govtEmployee', rule.exclusions.govtEmployee ? (rule.caveat ? 'exclusion — not found in the publication' : 'exclusion') : 'not applied by this version'],
                ['9', 'govtEmployeeSpouse', rule.exclusions.govtEmployeeSpouse ? (rule.caveat ? 'exclusion — not found in the publication' : 'exclusion') : 'not applied by this version'],
                ['10', 'largeLandholder', rule.exclusions.largeLandholder ? (rule.caveat ? 'exclusion — not found in the publication' : 'exclusion') : 'not applied by this version'],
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
            Packed LSB-first: pin i is bit (i mod 8) of byte ⌊i ÷ 8⌋. Reordering a pin silently changes every determination.
          </div>
        </div>

        {/* the frozen artifact */}
        <div className="card px-5 py-4">
          <Kicker>Frozen artifact</Kicker>
          <Row k="gates" v={`${rule.gateCount} NAND`} />
          <Row k="bytes" v={String(rule.byteLength)} />
          <Row k="netlist sha-256" v={short(rule.netlistSha256, 22)} copy={rule.netlistSha256} />
          <Row k="netlist hex" v={short(rule.netlistHex, 16)} copy={rule.netlistHex} />
          <Row k="checked against" v={rule.checkedAgainst === 'published-literal' ? 'the publication, its own literals' : 'the what-if, parameterised'} />
          <button className="btn-ghost mt-3 w-full" onClick={() => setGateLines(gateLines ? null : describeGates(decodeNetlist(rule.netlistHex), rule.nIn))}>
            <ChevronDown size={13} className={`transition-transform ${gateLines ? 'rotate-180' : ''}`} /> {gateLines ? 'hide' : 'decode'} the netlist — {rule.gateCount} gates
          </button>
          {gateLines && (
            <div className="mt-2 max-h-56 overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-accent-bright">
              {gateLines.map((g) => (
                <div key={g}>{g}</div>
              ))}
              <div className="mt-1 text-slate-500">the last {rule.nOut} signal{rule.nOut === 1 ? '' : 's'} — s{2 + rule.nIn + rule.gateCount - 1} — are the output</div>
            </div>
          )}
        </div>
      </div>

      {/* the circuit on chain */}
      <div className="card px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[13px] font-bold">
            <Cpu size={15} className="text-accent" /> The circuit on X Layer
          </div>
          <CircuitPill status={rule.circuit.status} />
        </div>

        {live ? (
          <div className="mt-3 grid min-w-0 gap-5 text-[12px] md:grid-cols-2">
            <div>
              <Row k="processor" v={short(rule.circuit.processor ?? '', 14)} copy={rule.circuit.processor ?? undefined} link={rule.circuit.processor ? oklink.address(rule.circuit.processor) : undefined} />
              <Row k="circuit id" v={rule.circuit.circuitId !== null ? `#${rule.circuit.circuitId}` : '—'} />
              <Row k="tape-out tx" v={rule.circuit.tapeoutTx ? short(rule.circuit.tapeoutTx, 12) : '—'} copy={rule.circuit.tapeoutTx ?? undefined} link={rule.circuit.tapeoutTx ? oklink.tx(rule.circuit.tapeoutTx) : undefined} />
              {rule.circuit.problem && <div className="mt-2 text-[11px] text-danger">{rule.circuit.problem}</div>}
            </div>
            <div>
              <div className="kicker mb-2 text-[10px]">FR-02 — bytes on chain vs the compiled netlist</div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={fr02?.status ?? 'unverified'} />
                <span className="text-[11px] text-muted">{fr02?.blockNumber ? `checked at block ${fmt(fr02.blockNumber)}` : 'not checked on this server yet'}</span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                Every determination against a live rule first reads the netlist back and byte-compares it, then evaluates the circuit itself on chain. A
                mismatch withholds the verdict.
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-3 grid min-w-0 gap-5 text-[12px] md:grid-cols-2">
            <div className="min-w-0">
              <div className="kicker mb-2 break-words text-[10px]">Tape-out — quoted live from X Layer, nothing signed</div>
              {!plan ? (
                <div className="flex items-center gap-2 text-[12px] text-muted">
                  <Loader2 size={13} className="animate-spin" /> reading fees…
                </div>
              ) : 'live' in plan ? (
                <div className="text-[12px] text-muted">This version is live.</div>
              ) : 'error' in plan ? (
                <div className="text-[12px] text-amber">Could not quote the tape-out right now: {plan.error}</div>
              ) : (
                <>
                  {quote && (
                    <>
                      <Row k="processor" v={short(quote.processor, 14)} copy={quote.processor} link={oklink.address(quote.processor)} />
                      <Row k="tape-out fee" v={`${quote.fees.tapeout.okb} OKB`} />
                      <Row k={`${quote.circuit.gates} NAND transistors`} v={`${quote.fees.mintValue.okb} OKB`} />
                      <Row k="protocol fee" v={`${quote.fees.protocolFee.okb} OKB`} />
                      <Row k="supply left" v={`${fmt(quote.supply.remaining)} of ${fmt(quote.supply.cap)}`} />
                      <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-edge/60 pt-2">
                        <span className="text-[12px] font-semibold">total, gas excluded</span>
                        <span className="font-display text-lg font-bold text-accent-bright">{quote.fees.totalValue.okb} OKB</span>
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
            <div className="min-w-0">
              <div className="kicker mb-2 break-words text-[10px]">The two unsigned transactions</div>
              {quote &&
                quote.steps.map((s) => (
                  <div key={s.step} className="mb-2 rounded-lg border border-edge bg-bg/60 px-3 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-ink">{s.step}</span>
                      <span className="text-muted">
                        value {s.value.okb} OKB <CopyBtn value={s.data} />
                      </span>
                    </div>
                    <div className="truncate font-mono text-[10.5px] text-accent-bright" title={s.data}>
                      {s.call}({s.step === 'tapeout' ? `${quote.circuit.bytes} bytes of netlist, ${quote.circuit.nIn}, ${quote.circuit.nOut}` : s.args.join(', ')})
                    </div>
                    <div className="truncate font-mono text-[10px] text-muted" title={s.data}>
                      calldata {short(s.data, 14)} ({(s.data.length - 2) / 2} bytes)
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {!live && (
          <div className="mt-4 grid gap-3 border-t border-edge/60 pt-4 text-[12px] leading-relaxed md:grid-cols-3">
            <div className="rounded-lg border border-edge bg-raised px-3 py-2.5">
              <b>FR-02</b> <span className="text-muted">the bytes on chain are read back and compared before any determination.</span>
            </div>
            <div className="rounded-lg border border-edge bg-raised px-3 py-2.5">
              <b>FR-04</b> <span className="text-muted">the circuit is evaluated on chain; a disagreement withholds the verdict.</span>
            </div>
            <div className="rounded-lg border border-edge bg-raised px-3 py-2.5">
              <b>Three-way sweep</b> <span className="text-muted">all 1,616 vectors get a third leg: X Layer mainnet itself.</span>
            </div>
            <p className="text-[11px] text-muted md:col-span-3">
              To tape out: fund a plain wallet on X Layer with about 0.01 OKB, then run <span className="font-mono text-ink">npm run tapeout:plan</span>{' '}
              and <span className="font-mono text-ink">npm run tapeout:execute</span>. Minting checks that the sender has no code, so a wallet
              with an EIP-7702 delegation cannot mint directly.
            </p>
          </div>
        )}
      </div>

      {/* rehearsal */}
      {rehearsal && (
        <div className="card border border-amber/30 px-5 py-5">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
            <FlaskConical size={15} className="text-amber" /> Rehearsal on a local fork of X Layer mainnet
            <span className="pill border border-amber/40 bg-amber/10 text-amber">NOT MAINNET</span>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">{rehearsal.note}</p>
          {rehearsal.tapeouts.length > 0 && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                    <th className="py-1.5 pr-4">version</th>
                    <th className="py-1.5 pr-4">circuit on the fork</th>
                    <th className="py-1.5 pr-4">bytes read back</th>
                    <th className="py-1.5 pr-4">vectors where eval() = local engine</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {rehearsal.tapeouts.map((t) => (
                    <tr key={t.ruleId} className="border-t border-edge/50">
                      <td className="py-1.5 pr-4">
                        {t.ruleId}
                        {t.label === 'HYPOTHETICAL' && <span className="ml-2 text-amber">(what-if)</span>}
                      </td>
                      <td className="py-1.5 pr-4">#{t.circuitId}</td>
                      <td className={`py-1.5 pr-4 ${t.readBackMatches ? 'text-ok' : 'text-danger'}`}>{t.readBackMatches ? 'byte-identical' : 'MISMATCH'}</td>
                      <td className={`py-1.5 pr-4 ${t.ok ? 'text-ok' : 'text-danger'}`}>
                        {fmt(t.chainAgreesWithLocal)}/{fmt(t.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rehearsal.sweep && (
            <div className="mt-2 text-[12px] text-muted">
              Through the server's own code on the fork: a three-way sweep agreeing on {fmt(rehearsal.sweep.threeWayAgrees)}/{fmt(rehearsal.sweep.total)} vectors,{' '}
              {rehearsal.determinations.length} determinations with FR-02 and FR-04 both passing
              {rehearsal.anchor && `, and an anchor that withstood ${rehearsal.anchor.checks.filter((c) => c.pass).length}/${rehearsal.anchor.checks.length} checks`}.
            </div>
          )}
          {myRehearsal && !live && <div className="mt-1 text-[11px] text-muted">This version was rehearsed as circuit #{myRehearsal.circuitId} on the fork.</div>}
        </div>
      )}

      {/* versions */}
      <div className="card overflow-hidden">
        <div className="border-b border-edge bg-raised/60 px-4 py-2.5">
          <Kicker>Every version in the registry — one published, the rest what-ifs</Kicker>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                <th className="px-4 py-2">rule</th>
                <th className="px-4 py-2">cut-offs</th>
                <th className="px-4 py-2">eligible of 1,616</th>
                <th className="px-4 py-2">circuit</th>
                <th className="px-4 py-2">netlist sha-256</th>
                <th className="px-4 py-2">on chain</th>
                <th className="px-4 py-2">drift</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {rules.map((r) => (
                <tr key={r.ruleId} className="border-t border-edge/50 hover:bg-accent/5">
                  <td className="px-4 py-2">
                    <button className="text-left text-accent hover:underline" onClick={() => setRuleId(r.ruleId)}>
                      {r.ruleId}
                      <span className={`ml-2 rounded px-1.5 py-0.5 text-[10px] ${versionBadge(r).cls}`}>
                        {versionBadge(r).text}
                      </span>
                    </button>
                  </td>
                  <td className="px-4 py-2">
                    {r.thresholds.standard} / {r.thresholds.pwd}
                  </td>
                  <td className="px-4 py-2">{fmt(r.eligibleProfiles)}</td>
                  <td className="px-4 py-2">
                    {r.gateCount} NAND
                  </td>
                  <td className="px-4 py-2 text-[11px] text-muted">{short(r.netlistSha256, 10)}</td>
                  <td className="px-4 py-2">{r.circuit.status === 'live' ? <span className="text-ok">live</span> : <span className="text-slate-500">not yet</span>}</td>
                  <td className="px-4 py-2">
                    {r.ruleId !== PUBLISHED_RULE_ID ? (
                      <button className="text-accent hover:underline" onClick={() => go('drift', PUBLISHED_RULE_ID, r.ruleId)}>
                        vs published →
                      </button>
                    ) : (
                      <button className="text-accent hover:underline" onClick={() => go('drift')}>
                        compare →
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* disclosures */}
      <div className="card px-5 py-4">
        <Kicker>Disclosures</Kicker>
        <div className="space-y-2 text-[12px] leading-relaxed text-muted">
          <p className="flex items-start gap-2">
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              <b className="text-ink">The PMT scoring formula is not published.</b> The cut-offs are. This freezes the eligibility test, not the
              score computation — which is where accountability should reach next.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              <b className="text-ink">TapeOut on X Layer is third-party infrastructure.</b> Processors are beacon proxies whose implementation
              can be swapped by their owner, and the protocol is unaudited. The Live Stack page watches the implementation against a frozen
              baseline. The netlist format itself is community-reverse-engineered, and is re-verified against the chain by the differential gate.
            </span>
          </p>
          <p className="flex items-start gap-2">
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              <b className="text-ink">A rehearsal is not a tape-out.</b> Everything marked “rehearsal” ran against a local fork with real contract
              code. It is strong evidence the flow works; it is not a circuit on X Layer mainnet, and nothing here says otherwise.
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * The raw registry label prints HYPOTHETICAL beside the version that is
 * nothing but BISP's published cut-offs — the very inversion the sourcing
 * notice exists to explain, in a table headed "one published, the rest
 * what-ifs". Name each version for what it actually is.
 */
function versionBadge(r: RuleView): { text: string; cls: string } {
  if (r.ruleId === PUBLISHED_RULE_ID) return { text: 'MAIN ENTRY', cls: 'bg-amber/15 text-amber' };
  if (r.ruleId === CUT_ONLY_RULE_ID) return { text: 'COMPARISON', cls: 'bg-ok/15 text-ok' };
  return { text: 'WHAT-IF', cls: 'bg-amber/15 text-amber' };
}

function Row({ k, v, copy, link }: { k: string; v: string; copy?: string; link?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        {copy && <CopyBtn value={copy} />}
        {link && (
          <a className="whitespace-nowrap text-[10px] text-accent hover:underline" href={link} target="_blank" rel="noreferrer">
            OKLink ↗
          </a>
        )}
        <span className="truncate font-mono text-[11px] text-ink" title={v}>
          {v}
        </span>
      </span>
    </div>
  );
}
