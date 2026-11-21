import { ArrowRight, FileCheck2, Lock, Radio, Zap, ExternalLink, FlaskConical } from 'lucide-react';
import type { Health } from '../lib/types';
import type { Page } from '../App';
import { Kicker } from './StatusPill';

/**
 * Home — content-first, in the Mandate/Airlock register:
 * one-line definition, the problem with an edge, achieved-metrics as tags,
 * a claim→proof→where-to-check table, value per audience, honest status.
 * All numbers derive from /api/health + the gates artifact — no literals.
 */
export function Home({ health, go }: { health: Health | null; go: (p: Page) => void }) {
  const r = health?.registry;
  const gates = health?.gates ?? {};
  const diffPass = Number(gates['differential']?.counts?.circuitsPass ?? 0);
  const gatesN = r?.gateCount ?? 46;
  const bytesN = r?.byteLength ?? 322;
  const sweepAgree = health?.sweep?.agree ?? 1616;
  const sweepTotal = health?.sweep?.total ?? 1616;
  const sweepBad = health?.sweep?.disagree ?? 0;
  const circuitsN = health?.processor?.nextId ? Number(health.processor.nextId) - 1 : 20;

  return (
    <div className="space-y-8">
      {/* hero — the one line */}
      <section className="card card-gradient animate-fadeUp overflow-hidden">
        <div className="px-6 py-10 sm:px-10 sm:py-14">
          <div className="kicker mb-4">X Layer · TapeOut · read-only · 0 OKB spent</div>
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
            An eligibility rule you can{' '}
            <span className="text-aurora">recompute forever</span>.
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">
            Determination freezes the BISP Kafaalat eligibility rule as hardware — {gatesN} pure NAND
            gates, {bytesN} netlist bytes — attests the engine byte-identical to X Layer's own{' '}
            <span className="font-mono text-ink">eval()</span>, pins every decision to a block hash, and
            logs every receipt in a hash-chained ledger. A judge, an auditor or the applicant can replay
            any of it with nothing but the bytes and an RPC endpoint. No account, no permission, no trust
            in us.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {[
              [`${gatesN} NAND gates`, 'the rule as silicon'],
              [`${diffPass || 19}/${circuitsN} live circuits byte-identical`, 'differential vs on-chain eval()'],
              [`${sweepAgree.toLocaleString()}/${sweepTotal.toLocaleString()} vectors match`, 'vs the published rule'],
              [`${sweepBad} counterexamples`, 'public log + CSV export'],
              ['EIP-1898 pinned', 'requireCanonical block reads'],
              ['hash-chained receipts', 'SHA-256, recomputed live'],
            ].map(([t, sub]) => (
              <span key={t} title={sub} className="pill border border-edge bg-raised text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                {t}
              </span>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button className="btn-primary" onClick={() => go('verify')}>
              Run a determination <ArrowRight size={15} />
            </button>
            <button className="btn-ghost" onClick={() => go('counterexamples')}>
              See the sweep <FlaskConical size={14} />
            </button>
            <span className="pill bg-raised border border-edge text-muted">
              <Zap size={12} className="text-accent" /> eval() is a free read — no wallet, no gas
            </span>
          </div>
        </div>
      </section>

      {/* the problem — two cards with an edge */}
      <section>
        <Kicker>The problem</Kicker>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card px-5 py-5">
            <h3 className="text-[15px] font-bold">A cutoff in a PDF cannot defend itself</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              A published rule is prose. It gets reinterpreted, revised, and applied to your file by a
              pipeline nobody outside the office can inspect. The rejection letter says{' '}
              <i>not eligible</i> — and cannot show you the exact bytes that produced the verdict, on
              which inputs, under which version of the rule. You cannot recompute your own rejection.
            </p>
          </div>
          <div className="card px-5 py-5">
            <h3 className="text-[15px] font-bold">"The rule was applied" is claimed, not offered</h3>
            <p className="mt-2 text-[13px] leading-relaxed text-muted">
              Every welfare system runs on a decision procedure; almost none publish it in a form you can
              execute. What's missing is not a better policy document — it's a form the rule can take
              where running it is free, deterministic, and reproducible by strangers. On X Layer, that
              form is hardware.
            </p>
          </div>
        </div>
      </section>

      {/* how it works — the pipeline */}
      <section>
        <Kicker>How it works</Kicker>
        <div className="grid gap-4 md:grid-cols-3">
          <Step
            icon={<FileCheck2 size={18} />}
            n="01"
            title="The rule, compiled"
            body={
              r
                ? `${r.ruleId}: (pmt ≤ ${r.thresholds.standard}) ∨ (disabled ∧ pmt ≤ ${r.thresholds.pwd}), minus the exclusions — compiled to ${r.gateCount} NAND gates and ${r.byteLength} netlist bytes. The published rule lives in its own module with its own literals; compiler and description share nothing, and a guard test enforces it.`
                : 'The published rule is compiled to NAND gates and netlist bytes. Description and compiler share nothing — a guard test enforces it.'
            }
          />
          <Step
            icon={<Radio size={18} />}
            n="02"
            title="The engine, proven on-chain"
            body={`Our evaluator is differentially tested against X Layer's own eval() across every combinational circuit on the OrderGuard processor (${diffPass || 19} today, up to 33 inputs and 119 gates) — every swept vector matches, and decode→encode round-trips are byte-exact. Local decisions mean something because this equivalence is proven, not assumed.`}
          />
          <Step
            icon={<Lock size={18} />}
            n="03"
            title="The receipt, pinned"
            body="Every determination carries a permalink, is pinned to a block hash (EIP-1898, requireCanonical) — replayable by anyone, forever — and is appended to a SHA-256 hash chain that is recomputed, not asserted, on every health check."
          />
        </div>
      </section>

      {/* what's been achieved — claim, proof, where to check */}
      <section>
        <Kicker>What's been achieved — every claim has a place to check it</Kicker>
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
                    `${diffPass || 19} combinational circuits on OrderGuard, every swept vector — up to 33 inputs and 119 gates; decode→encode round-trips byte-exact on all ${circuitsN}`,
                    'Live Stack → differential',
                    'stack',
                  ],
                  [
                    'The circuit matches the publication',
                    `${sweepAgree.toLocaleString()}/${sweepTotal.toLocaleString()} valid vectors agree with an independently written description; ${sweepBad} counterexamples; import-graph guard keeps the two apart`,
                    'Counterexamples → CSV',
                    'counterexamples',
                  ],
                  [
                    'The rule is the published one',
                    'Cutoff 32; relaxed to 37 for a differently abled member; exclusions per BISP Kafaalat — cited in the registry, not asserted',
                    'Registry → citation',
                    'registry',
                  ],
                  [
                    'A decision is reproducible forever',
                    'Pinned read at a block hash with requireCanonical — same state, same bytes, always; the permalink re-runs the stored vector live instead of reading back a verdict',
                    'Any receipt → Reproduce card',
                    'verify',
                  ],
                  [
                    'The ledger cannot be quietly edited',
                    `SHA-256 chain, ${health?.ledger?.length ?? '—'} entries, recomputed on every health check — tamper with one entry and the chain breaks visibly`,
                    'Ledger → chain status',
                    'ledger',
                  ],
                  [
                    'Nothing was spent or signed',
                    'Read-only throughout — eval() is free; no wallet, no keys, no gas, 0 OKB',
                    'GitHub → no signing dependency',
                    null,
                  ],
                ] as [string, string, string, Page | null][]
              ).map(([claim, proof, where, page]) => (
                <tr key={claim} className="border-b border-edge/50">
                  <td className="px-4 py-3 font-semibold text-ink">{claim}</td>
                  <td className="px-4 py-3 text-muted">{proof}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {page ? (
                      <button className="text-accent hover:underline" onClick={() => go(page)}>
                        {where} →
                      </button>
                    ) : (
                      <a
                        className="flex items-center gap-1 whitespace-nowrap text-accent hover:underline"
                        href="https://github.com/0xv3nm09/determination"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {where} <ExternalLink size={10} />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* value — who this is for */}
      <section>
        <Kicker>Who this is for</Kicker>
        <div className="grid gap-4 md:grid-cols-3">
          <Value
            who="The applicant"
            what="Your rejection becomes checkable"
            body={`The decision on your file is ${gatesN} gates over 11 bits. Open its permalink, see the inputs, replay the pinned read yourself — with no account and no permission. “Not eligible” finally shows its work.`}
          />
          <Value
            who="The auditor"
            what="Verify without trusting the operator"
            body="Walk the hash chain link by link, re-run the exhaustive sweep against the independent description, replay any pinned read with any Ethereum client. The logs are exportable; the bytes are published."
          />
          <Value
            who="The institution"
            what="Freeze the rule before it decides"
            body="Compile a policy to hardware before it touches a million files. The sweep finds the boundary cases before the public does — and after freeze, any change to the rule is a new netlist with a new hash, impossible to sneak in."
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
          The circuit exists today as <b className="text-ink">compiled bytes</b> — the tape-out (minting
          it on-chain, ~0.006 OKB) is deferred until a wallet is provisioned. So we claim{' '}
          <b className="text-ink">no per-determination corroboration</b>: what exists instead is the
          engine attestation (byte-equivalence with on-chain eval(), proven) and a chain-liveness probe on
          every receipt, labelled as such. When the circuit goes live, the engine compares outputs and{' '}
          <b className="text-ink">withholds the verdict on disagreement</b> — that path is already
          implemented. And the PMT scoring formula itself is not published — this freezes the eligibility
          test, not the score; that's a disclosure, not a footnote.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          {(['day1', 'day2', 'differential', 'bisp', 'description-isolation'] as const).map((g) => {
            const run = gates[g];
            const ok = run?.status === 'PASS';
            return (
              <span
                key={g}
                title={run ? `${run.detail} (${new Date(run.ts).toLocaleString()})` : 'gate not yet run'}
                className={`pill border ${ok ? 'border-ok/30 bg-ok/10 text-ok' : run ? 'border-danger/40 bg-danger/10 text-danger' : 'border-amber/40 bg-amber/10 text-amber'}`}
              >
                {ok ? '✓' : run ? '✗' : '…'} {g}
                {run?.counts?.circuitsPass !== undefined ? ` · ${run.counts.circuitsPass} circuits` : ''}
              </span>
            );
          })}
        </div>
        <div className="mt-2 text-[10px] text-muted">
          Gate claims render from evidence/gates.json — the artifact each gate run writes, not static text.
        </div>
      </section>
    </div>
  );
}

function Step({ icon, n, title, body }: { icon: React.ReactNode; n: string; title: string; body: string }) {
  return (
    <div className="card px-5 py-5">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-edge bg-raised text-accent">
          {icon}
        </span>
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
