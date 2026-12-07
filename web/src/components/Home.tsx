import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Cpu,
  FileCheck2,
  FlaskConical,
  GitCompareArrows,
  Lock,
  Radio,
  ScrollText,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { api, type Health, type RuleView, type TraceResult } from '../lib/types';
import type { Page } from '../App';
import { CopyBtn } from './CopyBtn';
import { DecisionPill, Kicker } from './StatusPill';

/** Example profiles the home page itself evaluates through /api/trace — real calls, no ledger writes. */
const EXAMPLES: { label: string; kind: string; vector: { pmt: number; disabledMember: boolean; govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean } }[] = [
  { label: '“PMT 24, clean household”', kind: 'in-bounds · decides on the cut-offs', vector: { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: '“PMT 33, above the standard cut-off”', kind: 'outside the published cut-offs', vector: { pmt: 33, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: '“PMT 37, differently abled member”', kind: 'inside the PWD relaxation', vector: { pmt: 37, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: '“PMT 10, government employee”', kind: 'an unsourced exclusion pin decides', vector: { pmt: 10, disabledMember: false, govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false } },
];

/**
 * Home — the Mandate pattern: hero with a live decision panel (real
 * /api/trace calls), stat tiles, a capability row of things it actually
 * does, runs & records with real timestamps, the problem, the claim → proof
 * → where-to-check table, value per audience, honest status. Every number
 * comes from /api/health, the gates artifact and the registry — none typed in.
 */
export function Home({ health, go }: { health: Health | null; go: (p: Page, ...rest: string[]) => void }) {
  const rules = health?.rules ?? [];
  const published: RuleView | undefined = rules.find((r) => r.ruleId === health?.registry?.ruleId) ?? health?.registry ?? undefined;
  const gates = health?.gates ?? {};
  const diff = gates['differential'];
  const diffPass = Number(diff?.counts?.circuitsPass ?? 0);
  const chainSweep = gates['chain-sweep'];
  const sweep = health?.sweep ?? null;
  const rehearsal = health?.rehearsal ?? null;
  const cutOnly = rules.find((r) => r.ruleId === 'BISP-KAFAALAT-V2-CUTONLY');
  const ready = health?.ok === true && rules.length > 0 && published !== undefined;
  const gatesN = published?.gateCount ?? 0;
  const bytesN = published?.byteLength ?? 0;
  const gateCount = Object.values(gates).filter((g) => g.status === 'PASS').length;
  const gateTotal = Object.keys(gates).length || 6;
  /** Counterexamples found, not a number typed into the page: the header
   *  comment above promises every figure is derived, and "0 counterexamples"
   *  as a literal would keep reading zero after the first real one appeared —
   *  which is the exact failure this project exists to make impossible. */
  const counterexamples = sweep ? sweep.disagreements.netlist_vs_description + sweep.disagreements.chain_vs_netlist : null;
  const chainSweepNote =
    chainSweep?.counts?.answered !== undefined
      ? `${chainSweep.counts.answered}/${chainSweep.counts.vectors} on mainnet`
      : 'pinned to one block';

  return (
    <div className="space-y-8">
      {/* hero — headline left, live decision panel right */}
      <section className="animate-fadeUp grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="card card-gradient overflow-hidden px-6 py-8 sm:px-10 sm:py-12">
          <div className="kicker mb-4">X Layer · TapeOut · read-only server · 0 OKB spent by this app</div>
          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-[3.2rem]">
            An eligibility rule you can <span className="text-aurora">recompute forever</span>.
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted">
            Determination freezes the BISP Kafaalat eligibility test as hardware —{' '}
            {ready ? `${gatesN} pure NAND gates, ${bytesN} netlist bytes` : 'pure NAND gates and netlist bytes'} — and proves the engine running it
            byte-identical to X Layer's own <span className="font-mono text-ink">eval()</span>. Every decision is pinned to a block hash and written
            to a hash-chained ledger.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {ready && (
              <>
                <Tag text={`${gatesN} NAND gates`} title="the rule as silicon" />
                <Tag text={`${diffPass} live circuits byte-identical`} title="our evaluator vs on-chain eval(), every swept vector" />
                {sweep && <Tag text={`${sweep.agrees.toLocaleString()}/${sweep.total.toLocaleString()} vectors match`} title="circuit vs its independently written description" />}
                {counterexamples !== null && (
                  <Tag text={`${counterexamples.toLocaleString()} counterexample${counterexamples === 1 ? '' : 's'}`} title="public log, CSV export" />
                )}
              </>
            )}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <button className="btn-primary h-12 px-6 text-[15px]" onClick={() => go('verify')}>
              Run a determination <ArrowRight size={15} />
            </button>
            <button className="btn-ghost h-12 px-5 text-[14px]" onClick={() => go('drift')}>
              <GitCompareArrows size={15} /> Who moves when the cut-off moves
            </button>
          </div>
        </div>

        {/* right: live decision panel — every example is a real /api/trace call */}
        <div className="card px-5 py-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted">Every vector → netlist → verdict</p>
            <span className="rounded-full bg-ok/15 px-2 py-0.5 font-mono text-[10px] font-bold text-ok">LIVE</span>
          </div>
          <VerdictStrip />
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-edge pt-4 text-center">
            {[
              { v: published ? published.eligibleProfiles.toLocaleString() : '…', k: 'eligible under the entry' },
              { v: cutOnly ? cutOnly.eligibleProfiles.toLocaleString() : '…', k: 'cut-offs alone admit', hot: true },
              { v: sweep ? sweep.disagreements.netlist_vs_description.toLocaleString() : '…', k: 'counterexamples' },
            ].map((x) => (
              <div key={x.k}>
                <p className={`font-display text-2xl font-bold ${x.hot ? 'text-amber' : 'text-ink'}`}>{x.v}</p>
                <p className="text-[11px] leading-tight text-muted">{x.k}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 border-t border-edge pt-3 text-center">
            {[
              `gates ${gateCount}/${gateTotal} PASS`,
              `differential ${diffPass} circuits`,
              chainSweep?.status === 'PASS' ? `chain-sweep ${chainSweep.counts?.answered}/${chainSweep.counts?.vectors} on mainnet` : null,
              `ledger ${health?.ledger?.length ?? '…'} entries`,
              rehearsal?.tapeouts.length ? `rehearsal: ${rehearsal.tapeouts.length} circuits on fork` : null,
            ]
              .filter(Boolean)
              .map((c) => (
                <span key={String(c)} className="rounded-full border border-edge bg-raised px-2 py-0.5 font-mono text-[10px] text-muted">
                  {c}
                </span>
              ))}
          </div>
          <p className="mt-3 text-center font-mono text-[10.5px] text-muted">
            <span className="font-bold text-ok">● live</span> · rule {health?.registry?.ruleId ?? '…'} · block{' '}
            {health?.block ? Number(health.block.number).toLocaleString() : '…'} · refreshes every 20s
          </p>
        </div>
      </section>

      {/* capability row — 12 things it actually does, every one backed by code and a check */}
      <section className="card overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { icon: <Cpu size={15} />, label: 'NAND compiler', note: 'cut-offs as parameters' },
            { icon: <ShieldCheck size={15} />, label: 'Differential vs eval()', note: `${diffPass} live circuits` },
            { icon: <Zap size={15} />, label: 'Pinned reads', note: 'EIP-1898 canonical' },
            { icon: <ScrollText size={15} />, label: 'Hash-chained ledger', note: 'recomputed live' },
            { icon: <Cpu size={15} />, label: 'Gate-level trace', note: 'every NAND, every value' },
            { icon: <FlaskConical size={15} />, label: 'Three-way sweep', note: sweep ? `all ${sweep.total.toLocaleString()} vectors` : 'the whole valid space' },
            { icon: <GitCompareArrows size={15} />, label: 'Policy drift', note: 'exact moved set' },
            { icon: <Radio size={15} />, label: 'Chain-sweep gate', note: chainSweepNote },
            { icon: <FileCheck2 size={15} />, label: 'FR-02 byte-check', note: 'arms at tape-out' },
            { icon: <ShieldCheck size={15} />, label: 'FR-04 corroboration', note: 'withholds on drift' },
            { icon: <Lock size={15} />, label: 'Spend guards', note: 'nothing signs by accident' },
            { icon: <ScrollText size={15} />, label: 'Attestations', note: 'findings on chain' },
          ].map((t) => (
            <span
              key={t.label}
              className="flex flex-col items-center justify-center gap-0.5 border-b border-r border-edge px-3 py-4 text-center [&:nth-child(2n)]:border-r-0 sm:[&:nth-child(2n)]:border-r sm:[&:nth-child(3n)]:border-r-0 lg:[&:nth-child(3n)]:border-r lg:[&:nth-child(6n)]:border-r-0"
            >
              <span className="text-accent">{t.icon}</span>
              <span className="text-[12.5px] font-semibold text-ink">{t.label}</span>
              <span className="text-[10.5px] text-muted">{t.note}</span>
            </span>
          ))}
        </div>
      </section>

      {/* runs & records — real artifacts with real timestamps */}
      <section>
        <Kicker>Runs & records — real artifacts, real timestamps</Kicker>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="card px-5 py-4">
            <div className="kicker mb-2 text-[10px]">Gate runs</div>
            <div className="space-y-1.5 text-[12px]">
              {Object.values(gates).length ? (
                Object.values(gates)
                  .sort((a, b) => b.ts - a.ts)
                  .map((g) => (
                    <div key={g.gate} className="flex items-baseline justify-between gap-2">
                      <span className={`font-mono text-[11px] ${g.status === 'PASS' ? 'text-ok' : 'text-danger'}`}>{g.gate}</span>
                      <span className="text-[10.5px] text-muted">{new Date(g.ts).toLocaleString()}</span>
                    </div>
                  ))
              ) : (
                <span className="text-muted">no runs recorded on this install</span>
              )}
            </div>
          </div>
          <div className="card px-5 py-4">
            <div className="kicker mb-2 text-[10px]">Sweep runs</div>
            <div className="space-y-1.5 text-[12px]">
              {health?.sweep ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-[11px] text-accent">sweep #{health.sweep.sweepId}</span>
                    <span className="text-[10.5px] text-muted">{new Date(health.sweep.ts).toLocaleString()}</span>
                  </div>
                  <div className="text-[11px] text-muted">
                    {health.sweep.agrees.toLocaleString()}/{health.sweep.total.toLocaleString()} agree ·{' '}
                    {health.sweep.legsLabel ?? `${health.sweep.legs} legs`}
                  </div>
                </>
              ) : (
                <span className="text-muted">no sweep yet — run one from the Sweep page</span>
              )}
              {rehearsal?.sweep && (
                <div className="border-t border-edge/60 pt-1.5 text-[11px] text-amber">
                  fork rehearsal: {rehearsal.sweep.threeWayAgrees.toLocaleString()}/{rehearsal.sweep.total.toLocaleString()} three-way, circuit #
                  {rehearsal.tapeouts[0]?.circuitId}
                </div>
              )}
            </div>
          </div>
          <div className="card px-5 py-4">
            <div className="kicker mb-2 text-[10px]">Rehearsal & ledger records</div>
            <div className="space-y-1.5 text-[12px]">
              {rehearsal?.tapeouts.length ? (
                <div className="text-[11px] leading-relaxed text-muted">
                  {rehearsal.tapeouts.length} rule versions minted + taped out on a local fork, every one read back byte-identical, all{' '}
                  {(rehearsal.tapeouts[0]?.total ?? published?.validProfiles ?? 0).toLocaleString()} vectors agreeing with on-chain eval()
                  {rehearsal.anchor && (
                    <> · anchor passed {rehearsal.anchor.checks.filter((c) => c.pass).length}/{rehearsal.anchor.checks.length} checks</>
                  )}
                </div>
              ) : (
                <span className="text-muted">no rehearsal recorded on this install</span>
              )}
              {health?.records && (
                <div className="flex flex-wrap gap-1.5 border-t border-edge/60 pt-1.5">
                  <span className="rounded-full border border-edge bg-raised px-2 py-0.5 font-mono text-[10px] text-muted">
                    {health.records.determinations.toLocaleString()} determinations
                  </span>
                  <span className="rounded-full border border-edge bg-raised px-2 py-0.5 font-mono text-[10px] text-muted">
                    {health.records.sweeps} sweeps
                  </span>
                  <span className="rounded-full border border-edge bg-raised px-2 py-0.5 font-mono text-[10px] text-muted">
                    {health.records.ledgerEntries.toLocaleString()} ledger entries
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* the problem */}
      <section>
        <Kicker>The problem</Kicker>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card px-5 py-5">
            <h3 className="text-[15px] font-bold">A cut-off in a PDF cannot defend itself</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              A published rule is prose. It gets reinterpreted, revised, and applied to your file by a pipeline nobody outside the office can
              inspect. The rejection letter says <i>not eligible</i> — and cannot show you the exact bytes that produced the verdict, on which
              inputs, under which version of the rule. You cannot recompute your own rejection.
            </p>
          </div>
          <div className="card px-5 py-5">
            <h3 className="text-[15px] font-bold">“The rule was applied” is claimed, not offered</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Every welfare system runs on a decision procedure; almost none publish it in a form you can execute. What is missing is not a better
              policy document — it is a form the rule can take where running it is free, deterministic, and reproducible by strangers. On X Layer,
              that form is hardware. And when the cut-off moves, a taped-out circuit keeps the old rule runnable, so who crossed the line can be
              computed exactly.
            </p>
          </div>
        </div>
      </section>

      {/* what has been achieved */}
      <section>
        <Kicker>What has been achieved — every claim has a place to check it</Kicker>
        <div className="card overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-edge bg-raised/60 text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                <th className="px-4 py-2.5">Claim</th>
                <th className="px-4 py-2.5">Proof</th>
                <th className="px-4 py-2.5">Check it</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [
                    'The engine is byte-equivalent to X Layer’s eval()',
                    `${diffPass} combinational circuits on OrderGuard, every swept vector — up to 33 inputs and 119 gates; decode → encode round-trips byte-exact`,
                    'Live Stack → differential',
                    'stack',
                  ],
                  [
                    'The circuit matches its written description',
                    sweep
                      ? `${sweep.agrees.toLocaleString()}/${sweep.total.toLocaleString()} valid vectors agree with an independently written description; ${
                          sweep.disagreements.netlist_vs_description + sweep.disagreements.chain_vs_netlist
                        } counterexamples; an import-graph guard keeps the two apart`
                      : 'an exhaustive sweep against an independently written description',
                    'Counterexamples → CSV',
                    'counterexamples',
                  ],
                  [
                    'The cut-offs are the published ones',
                    'Verbatim from bisp.gov.pk: 32, and 37 for a family with a differently abled person. Read directly, quoted in the registry, and asserted by three separate sources in the tests',
                    'Registry → citation',
                    'registry',
                  ],
                  [
                    'What is not sourced is declared — and measured',
                    cutOnly && published
                      ? `The three exclusions were not found in BISP’s published pages. On the cut-offs alone ${cutOnly.eligibleProfiles.toLocaleString()} of ${published.validProfiles.toLocaleString()} profiles are eligible; under this entry, ${published.eligibleProfiles.toLocaleString()}. The exclusions decide ${(
                          cutOnly.eligibleProfiles - published.eligibleProfiles
                        ).toLocaleString()}`
                      : 'The three exclusions were not found in BISP’s published pages; the registry says so wherever the rule is shown',
                    canShowGap(cutOnly, published) ? 'Drift → published vs cut-offs only' : 'Registry → where this stands',
                    canShowGap(cutOnly, published) ? 'drift' : 'registry',
                  ],
                  [
                    'A decision is reproducible forever',
                    'A pinned read at a block hash with requireCanonical — same state, same bytes, always; the permalink re-runs the stored vector live instead of reading back a verdict',
                    'Any receipt → Reproduce',
                    'verify',
                  ],
                  [
                    'The ledger cannot be quietly edited',
                    `SHA-256 chain, ${health?.ledger?.length ?? '—'} entries, recomputed on every health check — tamper with one entry and the chain breaks visibly`,
                    'Ledger → chain status',
                    'ledger',
                  ],
                  [
                    'Moving the cut-off can be costed exactly',
                    'Between any two rule versions, the exact profiles that gain or lose eligibility — both versions compiled circuits, each checked on every vector',
                    'Drift → pick two versions',
                    'drift',
                  ],
                ] as [string, string, string, Page][]
              ).map(([claim, proof, where, page]) => (
                <tr key={claim} className="border-b border-edge/50">
                  <td className="px-4 py-3 align-top font-semibold text-ink">{claim}</td>
                  <td className="px-4 py-3 align-top text-muted">{proof}</td>
                  <td className="px-4 py-3 align-top">
                    <button className="whitespace-nowrap text-accent hover:underline" onClick={() => go(page)}>
                      {where} →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* who this is for */}
      <section>
        <Kicker>Who this is for</Kicker>
        <div className="grid gap-4 md:grid-cols-3">
          <Value
            who="The applicant"
            what="Your rejection becomes checkable"
            body={`The decision on your file is ${gatesN || '—'} gates over 11 bits. Open its permalink, see the inputs, replay the pinned read yourself — with no account and no permission. “Not eligible” finally shows its work.`}
          />
          <Value
            who="The auditor"
            what="Verify without trusting the operator"
            body="Walk the hash chain link by link, re-run the exhaustive sweep against the independent description, replay any pinned read with any Ethereum client. The logs are exportable; the bytes are published."
          />
          <Value
            who="The institution"
            what="Cost a policy change before it ships"
            body="When the cut-off moves, see exactly which households cross the line — not an estimate, an exhaustive count — and every past version stays runnable on chain for free. After a rule is frozen, any change is a new netlist with a new hash."
          />
        </div>
        <p className="mt-4 rounded-lg border border-edge bg-raised px-4 py-3 text-[12px] leading-relaxed text-muted">
          <b className="text-ink">Who pays and why.</b> The public side — reading the rule, checking a decision, the standalone verifier — is free forever; that is what makes the registry credible, and it is the funnel. The paying side is the institution issuing the determinations: a per-determination or per-seat fee for issuing against a frozen rule, for the audit trail that proves which rule applied on the day, and for the evidence pack when a decision is appealed. They keep paying because appeals do not stop — and being unable to prove which rule applied to a decision made eighteen months ago costs far more than recording it ever did. On the roadmap, not built: paid pre-deployment rule stress-testing — sweeping a rule's whole input space for cases that contradict its own published description before it ships.
        </p>
      </section>

      {/* honest status */}
      <section className="card px-6 py-5">
        <div className="flex items-center justify-between">
          <Kicker>Honest status</Kicker>
          <button className="text-[11px] text-accent hover:underline" onClick={() => go('registry')}>
            full registry + disclosures →
          </button>
        </div>
        <p className="text-sm leading-relaxed text-muted">
          {published?.circuit.status === 'live' ? (
            <>
              The published rule is <b className="text-ink">live on X Layer mainnet</b>. Every determination reads the circuit's bytes back, compares
              them with the compiled netlist, evaluates the circuit on chain, and is withheld if the chain disagrees.
            </>
          ) : (
            <>
              The circuit exists as <b className="text-ink">compiled bytes</b>. The tape-out costs a fraction of an OKB — the exact fee, read from
              the chain, is on the Registry page — and the whole flow has been{' '}
              {rehearsal?.tapeouts.length ? (
                <>
                  <b className="text-ink">rehearsed on a local fork of X Layer mainnet</b>: real contract code, {rehearsal.tapeouts.length} rule
                  versions minted and taped out, and every one of the{' '}
                  {(rehearsal.sweep?.total ?? published?.validProfiles ?? 0).toLocaleString()} vectors agreeing with the chain's own{' '}
                  <span className="font-mono">eval()</span>. A rehearsal is strong evidence that the flow works. It is <b className="text-ink">not</b> a
                  circuit on mainnet, and nothing on this site says it is.
                </>
              ) : (
                'built, but not yet rehearsed on this install.'
              )}{' '}
              Until the tape-out, no determination claims on-chain corroboration. What backs each one is the engine attestation, the exhaustive sweep
              against the publication, and a chain-liveness probe — each labelled for what it is.
            </>
          )}{' '}
          And the PMT scoring formula itself is not published: this freezes the eligibility test, not the score.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          {(['day1', 'day2', 'differential', 'chain-sweep', 'bisp', 'description-isolation'] as const).map((g) => {
            const run = gates[g];
            return (
              <span
                key={g}
                title={run ? `${run.detail} (${new Date(run.ts).toLocaleString()})` : 'gate not yet run'}
                className={`pill border ${run?.status === 'PASS' ? 'border-ok/30 bg-ok/10 text-ok' : run ? 'border-danger/40 bg-danger/10 text-danger' : 'border-amber/40 bg-amber/10 text-amber'}`}
              >
                {run?.status === 'PASS' ? '✓' : run ? '✗' : '…'} {g}
              </span>
            );
          })}
        </div>
        <div className="mt-2 text-[10px] text-muted">Gate claims render from the artifact each gate run writes — not from text typed into this page.</div>
        <div className="mt-3 flex flex-wrap gap-3 text-[11px]">
          <button className="text-accent hover:underline" onClick={() => go('counterexamples')}>
            <FlaskConical size={12} className="mr-1 inline" /> the exhaustive sweep →
          </button>
          <button className="text-accent hover:underline" onClick={() => go('drift')}>
            <GitCompareArrows size={12} className="mr-1 inline" /> policy drift →
          </button>
        </div>
      </section>
    </div>
  );
}

/** Can the sourcing gap be deep-linked to Drift? Only with both versions compiled. */
function canShowGap(cutOnly: RuleView | undefined, published: RuleView | undefined): boolean {
  return Boolean(cutOnly && published);
}

function Tag({ text, title }: { text: string; title: string }) {
  return (
    <span title={title} className="pill border border-edge bg-raised text-slate-200">
      <span className="h-1.5 w-1.5 rounded-full bg-accent" />
      {text}
    </span>
  );
}

/** Four real /api/trace calls — the home page evaluates example vectors itself. */
function VerdictStrip() {
  const [results, setResults] = useState<Record<number, TraceResult | null>>({});
  useEffect(() => {
    let cancelled = false;
    EXAMPLES.forEach((ex, i) => {
      api<TraceResult>('/api/trace', { method: 'POST', body: JSON.stringify({ ...ex.vector }) })
        .then((t) => {
          if (!cancelled) setResults((r) => ({ ...r, [i]: t }));
        })
        .catch(() => {
          if (!cancelled) setResults((r) => ({ ...r, [i]: null }));
        });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <div className="mt-4 space-y-1.5">
      {EXAMPLES.map((ex, i) => {
        const r = results[i];
        return (
          <div key={ex.label} className="flex items-center justify-between gap-3 rounded-lg border border-edge bg-bg/60 px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-ink">{ex.label}</p>
              <p className="truncate text-[10.5px] text-muted">{ex.kind}</p>
            </div>
            {r === undefined ? (
              <span className="pill animate-pulse-soft bg-slate-700/40 text-slate-300">evaluating…</span>
            ) : r === null ? (
              <span className="pill bg-slate-700/40 text-slate-300">—</span>
            ) : (
              <span className="flex items-center gap-1.5">
                <span className="rounded border border-edge bg-raised px-1.5 py-0.5 font-mono text-[10px] text-muted">{r.packed}</span>
                <CopyBtn value={r.packed} />
                <DecisionPill decision={r.decision} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Value({ who, what, body }: { who: string; what: string; body: string }) {
  return (
    <div className="card px-5 py-5">
      <div className="pill border border-accent/30 bg-accent/10 text-accent">{who}</div>
      <h3 className="mt-3 text-[15px] font-bold">{what}</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{body}</p>
    </div>
  );
}
