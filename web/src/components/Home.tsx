import { ArrowRight, FileCheck2, Lock, Radio, Zap } from 'lucide-react';
import type { Health } from '../lib/types';
import type { Page } from '../App';
import { Kicker } from './StatusPill';

export function Home({ health, go }: { health: Health | null; go: (p: Page) => void }) {
  const r = health?.registry;
  const gates = health?.gates ?? {};
  const gateOrder = ['day1', 'day2', 'differential', 'bisp', 'description-isolation'];
  const gateLabels: Record<string, string> = {
    day1: 'day 1 gate — chain + factory',
    day2: 'day 2 gate — ABI + truth table + pinning',
    differential: 'differential — engine vs eval()',
    bisp: 'BISP compiler — vs published description',
    'description-isolation': 'description isolation — import-graph guard',
  };

  return (
    <div className="space-y-8">
      {/* hero */}
      <section className="card card-gradient animate-fadeUp overflow-hidden">
        <div className="px-6 py-10 sm:px-10 sm:py-14">
          <div className="kicker mb-4">X Layer · TapeOut · read-only</div>
          <h1 className="max-w-3xl font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
            The rule is <span className="text-aurora">hardware</span>.
            <br />
            Eligibility you can recompute forever.
          </h1>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">
            Determination compiles the BISP Kafaalat eligibility rule into a netlist of pure NAND gates —
            the same form circuits take on TapeOut, OKX's X Layer silicon market. The rule runs as a free
            on-chain read, every decision is pinned to a block hash, and every decision lands in a
            hash-chained ledger anyone can verify without trusting us.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button className="btn-primary" onClick={() => go('verify')}>
              Run a determination <ArrowRight size={15} />
            </button>
            <span className="pill bg-raised border border-edge text-muted">
              <Zap size={12} className="text-accent" /> eval() is a free read — no wallet, no gas
            </span>
          </div>
        </div>
      </section>

      {/* live stats strip */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="chain" value={`X Layer · ${health?.chainId ?? '—'}`} sub="chain id 196" />
        <Stat label="registered processors" value={health?.factory?.cpuCount ?? '—'} sub="TapeOut factory" />
        <Stat
          label="circuits on OrderGuard"
          value={health?.processor ? String(Number(health.processor.nextId) - 1) : '—'}
          sub="live test corpus"
        />
        <Stat
          label="counterexample sweep"
          value={health?.sweep ? `${health.sweep.agree.toLocaleString()}/${health.sweep.total.toLocaleString()}` : '—'}
          sub={health?.sweep ? (health.sweep.disagree === 0 ? '0 disagreements vs publication' : `${health.sweep.disagree} COUNTEREXAMPLES`) : 'not yet run'}
          ok={health?.sweep ? health.sweep.disagree === 0 : undefined}
        />
      </section>

      {/* how it works */}
      <section className="grid gap-4 md:grid-cols-3">
        <Step
          icon={<FileCheck2 size={18} />}
          n="01"
          title="The rule, compiled"
          body={
            r
              ? `The BISP rule — PMT cutoffs, the PWD window, government-employee and landholder exclusions — is compiled into ${r.gateCount} NAND gates and ${r.byteLength} netlist bytes. No model, no judgment call: a pure function over 11 packed bits.`
              : 'The BISP rule is compiled into NAND gates and netlist bytes. No model, no judgment call: a pure function over 11 packed bits.'
          }
        />
        <Step
          icon={<Radio size={18} />}
          n="02"
          title="The engine, proven on-chain"
          body="Our evaluator is differentially tested against X Layer's own eval() across every live OrderGuard circuit (19 today) — every swept vector matches, decode→encode round-trips are byte-exact. That equivalence is what makes local determinations meaningful."
        />
        <Step
          icon={<Lock size={18} />}
          n="03"
          title="The receipt, pinned"
          body="Every determination is pinned to a block hash (EIP-1898, requireCanonical), appended to a SHA-256 hash-chained ledger, and given a permalink. Tamper with one entry and the whole chain breaks, visibly."
        />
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
          The BISP circuit exists today as <b className="text-ink">compiled bytes</b> — verified by a
          1,616-vector sweep against the published description (cut-off 32; relaxed to 37 where the
          household contains a differently abled person). Tape-out (~0.006 OKB) is{' '}
          <b className="text-ink">deliberately deferred</b> until a wallet is provisioned; until then, no
          per-determination corroboration is claimed — what exists instead is the engine attestation
          (byte-equivalence with on-chain eval()) and a chain-liveness probe on every receipt. The PMT
          scoring formula itself is not published — this freezes the eligibility test, not the score.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          {gateOrder.map((g) => {
            const run = gates[g];
            const ok = run?.status === 'PASS';
            return (
              <span
                key={g}
                title={run ? `${run.detail} (${new Date(run.ts).toLocaleString()})` : 'gate not yet run'}
                className={`pill border ${ok ? 'border-ok/30 bg-ok/10 text-ok' : run ? 'border-danger/40 bg-danger/10 text-danger' : 'border-amber/40 bg-amber/10 text-amber'}`}
              >
                {ok ? '✓' : run ? '✗' : '…'} {gateLabels[g]}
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

function Stat({ label, value, sub, ok }: { label: string; value: string; sub: string; ok?: boolean }) {
  return (
    <div className="card card-gradient px-4 py-4">
      <div className="kicker mb-1.5 text-[10px]">{label}</div>
      <div className={`font-display text-2xl font-bold ${ok === false ? 'text-danger' : ''}`}>{value}</div>
      <div className="mt-0.5 text-[11px] text-muted">{sub}</div>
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
