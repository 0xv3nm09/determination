import { AlertTriangle, ShieldAlert, ShieldCheck, ShieldX } from 'lucide-react';
import { CUT_ONLY_RULE_ID, type CircuitStatus, type RuleLabel, type RowStatus } from '../lib/types';

export function DecisionPill({ decision }: { decision?: string | null }) {
  if (!decision) return <span className="pill bg-slate-700/40 text-slate-300">—</span>;
  const cls =
    decision === 'ELIGIBLE'
      ? 'bg-ok/15 text-ok border border-ok/30'
      : decision === 'WITHHELD'
        ? 'bg-amber/15 text-amber border border-amber/30'
        : 'bg-danger/15 text-danger border border-danger/30';
  return (
    <span className={`pill ${cls}`}>
      {decision === 'ELIGIBLE' ? <ShieldCheck size={12} /> : decision === 'WITHHELD' ? <ShieldAlert size={12} /> : <ShieldX size={12} />}
      {decision.replace(/_/g, ' ')}
    </span>
  );
}

/**
 * What kind of version this is — and never more than is true.
 *
 * The main entry's cut-offs are BISP's but its three exclusions are not
 * found in the publication; the comparison version is the published
 * cut-offs alone; every other version is a what-if.
 */
export function RuleLabelPill({ label, ruleId }: { label: RuleLabel | undefined; ruleId?: string }) {
  if (!label) return null;
  if (label === 'PUBLISHED') {
    return (
      <span className="pill border border-amber/40 bg-amber/10 text-amber" title="The cut-offs are BISP’s, verbatim. The three exclusions are not found in BISP’s published pages.">
        <ShieldCheck size={11} className="text-ok" /> MAIN ENTRY · CUT-OFFS PUBLISHED
        <AlertTriangle size={11} /> EXCLUSIONS UNSOURCED
      </span>
    );
  }
  if (ruleId === CUT_ONLY_RULE_ID) {
    return (
      <span className="pill border border-ok/30 bg-ok/10 text-ok" title="Exactly the two PMT cut-offs BISP publishes, and nothing else.">
        <ShieldCheck size={11} /> COMPARISON · THE PUBLISHED CUT-OFFS ALONE
      </span>
    );
  }
  return (
    <span className="pill border border-amber/40 bg-amber/10 text-amber" title="A what-if compiled by this registry. Not BISP policy.">
      <AlertTriangle size={11} /> HYPOTHETICAL — NOT BISP POLICY
    </span>
  );
}

export function CircuitPill({ status }: { status: CircuitStatus | undefined }) {
  if (!status) return null;
  return status === 'live' ? (
    <span className="pill border border-ok/30 bg-ok/10 text-ok">
      <span className="h-1.5 w-1.5 rounded-full bg-ok animate-pulse-soft" /> LIVE ON X LAYER
    </span>
  ) : (
    <span className="pill border border-edge bg-raised text-muted">COMPILED — NOT ON CHAIN YET</span>
  );
}

const STATUS_CLS: Record<string, string> = {
  INTACT: 'bg-ok/15 text-ok border border-ok/30',
  BROKEN: 'bg-danger/15 text-danger border border-danger/30',
  PINNED: 'bg-lime/15 text-lime border border-lime/30',
  verified: 'bg-ok/15 text-ok border border-ok/30',
  alive: 'bg-accent/15 text-accent border border-accent/30',
  mismatch: 'bg-danger/15 text-danger border border-danger/30',
  unverified: 'bg-amber/15 text-amber border border-amber/30',
  not_applicable: 'bg-slate-700/40 text-slate-300',
};

export function StatusPill({ status }: { status: string }) {
  const text = status === 'alive' ? 'PATH ALIVE' : status.replace(/_/g, ' ');
  return <span className={`pill ${STATUS_CLS[status] ?? 'bg-slate-700/40 text-slate-300'}`}>{text}</span>;
}

const ROW: Record<RowStatus, { cls: string; text: string }> = {
  agree: { cls: 'bg-ok/15 text-ok border border-ok/30', text: 'AGREE' },
  netlist_vs_description: { cls: 'bg-danger/15 text-danger border border-danger/30', text: 'CIRCUIT ≠ DESCRIPTION' },
  chain_vs_netlist: { cls: 'bg-danger/25 text-danger border border-danger/50', text: 'CHAIN ≠ CIRCUIT' },
  chain_unavailable: { cls: 'bg-amber/15 text-amber border border-amber/30', text: 'CHAIN UNAVAILABLE' },
};

export function RowStatusPill({ status }: { status: RowStatus }) {
  const r = ROW[status];
  return <span className={`pill ${r.cls}`}>{r.text}</span>;
}

export function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="kicker mb-2">{children}</div>;
}
