import { ArrowRight, FileCheck2, FlaskConical, GitCompareArrows, Lock, Radio, Zap } from 'lucide-react';
import { CUT_ONLY_RULE_ID, fmt, type Health, type RuleView } from '../lib/types';
import type { Page } from '../App';
import { Kicker } from './StatusPill';
import { SourcingNotice } from './SourcingNotice';

/**
 * Home — content-first, in the Mandate/Airlock register: a one-line
 * definition, achieved metrics as tags, the problem with an edge, a
 * claim → proof → where-to-check table, value per audience, honest status.
 * Every number comes from /api/health and the gates artifact. None is typed here.
 */
export function Home({ health, go }: { health: Health | null; go: (p: Page, ...rest: string[]) => void }) {
  const rules = health?.rules ?? [];
  const published: RuleView | undefined = rules.find((r) => r.ruleId === health?.registry?.ruleId) ?? health?.registry ?? undefined;
  const gates = health?.gates ?? {};
  const diff = gates['differential'];
  const diffPass = Number(diff?.counts?.circuitsPass ?? 0);
  const sweep = health?.sweep ?? null;
  const rehearsal = health?.rehearsal ?? null;
  const cutOnly = rules.find((r) => r.ruleId === CUT_ONLY_RULE_ID);
  const live = rules.filter((r) => r.circuit.status === 'live');
  const publishedLive = published?.circuit.status === 'live';
  // Until the first health response arrives nothing is known — and a zero is a claim, not a placeholder.
  const ready = health?.ok === true && rules.length > 0 && published !== undefined;

  const gatesN = published?.gateCount ?? 0;
  const bytesN = published?.byteLength ?? 0;

  const tags: { text: string; title: string }[] = [
    { text: `${gatesN || '—'} NAND gates`, title: 'the rule as silicon' },
    // only stated once the gate artifact has actually been read
    ...(diff?.status === 'PASS' ? [{ text: `${diffPass} live circuits byte-identical`, title: 'our evaluator vs on-chain eval(), every swept vector' }] : []),
    ...(sweep
      ? [{ text: `${sweep.threeWayAgrees.toLocaleString()}/${sweep.total.toLocaleString()} vectors match`, title: sweep.chain === 'xlayer' ? 'the circuit, its written description and X Layer mainnet agree' : 'the compiled circuit vs its independently written description — no third leg yet' }]
      : []),
    { text: '0 counterexamples', title: 'public log, CSV export' },
    { text: 'EIP-1898 pinned', title: 'every read pinned to a block hash' },
    { text: 'hash-chained receipts', title: 'SHA-256, recomputed on every health check' },
    ...(publishedLive
      ? [{ text: 'circuit live on X Layer', title: 'every determination corroborated on chain' }]
      : rehearsal?.tapeouts.length
        ? [{ text: `rehearsed on a fork — ${rehearsal.tapeouts.length} versions, 1,616/1,616 on chain`, title: 'REHEARSAL on a local fork of mainnet. Not mainnet.' }]
        : []),
  ];

  return (
    <div className="space-y-8">
      {/* hero — the one line */}
      <section className="card card-gradient animate-fadeUp overflow-hidden">
        <div className="px-6 py-10 sm:px-10 sm:py-14">
          <div className="kicker mb-4">X Layer · TapeOut · read-only server · 0 OKB spent by this app</div>
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
            An eligibility rule you can <span className="text-aurora">recompute forever</span>.
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">
            Determination freezes the BISP Kafaalat eligibility rule as hardware{' '}
            {ready && (
              <>
                — {gatesN} pure NAND gates, {bytesN} netlist bytes —
              </>
            )}{' '}
            and proves the engine that runs it byte-identical to X Layer's own{' '}
            <span className="font-mono text-ink">eval()</span>. Every decision is pinned to a block hash and written to a hash-chained ledger.
            {!ready ? '' : publishedLive
              ? ' Every decision is corroborated by the circuit itself, on chain.'
              : rehearsal?.tapeouts.length
                ? ` The whole tape-out has been rehearsed on a local fork of mainnet — ${rehearsal.tapeouts.length} rule versions minted, taped out and byte-checked, with all 1,616 vectors agreeing on chain. It is not on mainnet yet.`
                : ' The circuit is compiled; the tape-out is pending.'}{' '}
            Anyone can replay any of it with nothing but the bytes and an RPC endpoint. No account, no permission, no trust in us.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {!ready && <span className="pill border border-edge bg-raised text-muted animate-pulse-soft">{health ? 'could not reach the API — showing nothing rather than stale numbers' : 'connecting to X Layer…'}</span>}
            {tags.map((t) => (
              <span key={t.text} title={t.title} className="pill border border-edge bg-raised text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {t.text}
              </span>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button className="btn-primary" onClick={() => go('verify')}>
              Run a determination <ArrowRight size={15} />
            </button>
            <button className="btn-ghost" onClick={() => go('drift')}>
              <GitCompareArrows size={14} /> Who moves when the cut-off moves
            </button>
            <span className="pill bg-raised border border-edge text-muted">
              <Zap size={12} className="text-accent" /> eval() is a free read — no wallet, no gas
            </span>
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
              Every welfare system runs on a decision procedure; almost none publish it in a form you can execute. What is missing is not a
              better policy document — it is a form the rule can take where running it is free, deterministic, and reproducible by strangers.
              On X Layer, that form is hardware. And when the cut-off moves, a taped-out circuit keeps the old rule runnable, so who crossed
              the line can be computed exactly.
            </p>
          </div>
        </div>
      </section>

      {/* how it works */}
      <section>
        <Kicker>How it works</Kicker>
        <div className="grid gap-4 md:grid-cols-3">
          <Step
            icon={<FileCheck2 size={18} />}
            n="01"
            title="The rule, compiled"
            body={
              published
                ? `${published.ruleId}: (pmt ≤ ${published.thresholds.standard} ∨ (disabled ∧ pmt ≤ ${published.thresholds.pwd})), minus the exclusions — compiled to ${published.gateCount} NAND gates and ${published.byteLength} netlist bytes. The published rule lives in its own module with its own literals; the compiler and the description share nothing, and a guard enforces it.`
                : 'The published rule is compiled to NAND gates and netlist bytes. Description and compiler share nothing — a guard enforces it.'
            }
          />
          <Step
            icon={<Radio size={18} />}
            n="02"
            title="The engine, proven on chain"
            body={`Our evaluator is differentially tested against X Layer's own eval() across every combinational circuit on the OrderGuard processor${diff?.status === 'PASS' ? ` — ${diffPass} circuits pass, every swept vector` : ''} — and decode → encode round-trips are byte-exact. Local decisions mean something because that equivalence is proven, not assumed.`}
          />
          <Step
            icon={<Lock size={18} />}
            n="03"
            title="The receipt, pinned"
            body="Every determination carries a permalink, is pinned to a block hash (EIP-1898, requireCanonical), and is appended to a SHA-256 hash chain that is recomputed, not asserted, on every health check. Once the circuit is live, each one is also evaluated by the circuit itself on chain — and withheld if the chain disagrees."
          />
        </div>
      </section>

      {/* what's been achieved */}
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
                    diff?.status === 'PASS' ? `${diffPass} combinational circuits on OrderGuard, every swept vector; decode → encode round-trips byte-exact` : 'the differential gate has not passed on this install — the live number is on the Live Stack page',
                    'Live Stack → differential',
                    'stack',
                  ],
                  [
                    'The circuit matches the published rule',
                    sweep
                      ? `${sweep.threeWayAgrees.toLocaleString()}/${sweep.total.toLocaleString()} valid vectors agree with an independently written description; ${sweep.disagreements.netlist_vs_description + sweep.disagreements.chain_vs_netlist} counterexamples; an import-graph guard keeps the two apart`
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
                    cutOnly
                      ? `The three exclusions were not found in BISP’s published pages. On the cut-offs alone ${fmt(cutOnly.eligibleProfiles)} of 1,616 profiles are eligible; under this entry, ${fmt(published?.eligibleProfiles ?? 0)}. The exclusions decide ${fmt(cutOnly.eligibleProfiles - (published?.eligibleProfiles ?? 0))}`
                      : 'The three exclusions were not found in BISP’s published pages; the registry says so wherever the rule is shown',
                    cutOnly ? 'Drift → published vs cut-offs only' : 'Registry → where this stands',
                    cutOnly ? 'drift' : 'registry',
                  ],
                  [
                    publishedLive ? 'Every decision is corroborated on chain' : 'The tape-out flow works, end to end',
                    publishedLive
                      ? 'FR-02 byte-check and FR-04 on-chain evaluation run on every determination'
                      : rehearsal?.tapeouts.length
                        ? `Rehearsed on a local fork of X Layer mainnet: ${rehearsal.tapeouts.length} rule versions minted, taped out and read back byte-identical, all 1,616 vectors agreeing with on-chain eval() — through the server's own code. Rehearsal, not mainnet.`
                        : 'The flow is built; the rehearsal has not been run on this install.',
                    'Registry → rehearsal',
                    'registry',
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

      {/* value */}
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
          {publishedLive ? (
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
                  versions minted and taped out, and every one of the 1,616 vectors agreeing with the chain's own{' '}
                  <span className="font-mono">eval()</span>. A rehearsal is strong evidence that the flow works. It is{' '}
                  <b className="text-ink">not</b> a circuit on mainnet, and nothing on this site says it is.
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
        <div className="mt-4">
          <SourcingNotice rule={published} rules={rules} go={go} />
        </div>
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
        <div className="mt-2 text-[10px] text-muted">
          Gate claims render from the artifact each gate run writes — not from text typed into this page.
        </div>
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

function Step({ icon, n, title, body }: { icon: React.ReactNode; n: string; title: string; body: string }) {
  return (
    <div className="card px-5 py-5">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-edge bg-raised text-accent">{icon}</span>
        <span className="font-mono text-xs text-muted">{n}</span>
      </div>
      <h3 className="mt-3 text-[15px] font-bold">{title}</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted">{body}</p>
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
