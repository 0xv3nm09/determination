import { ShieldCheck, ShieldX, ShieldAlert, FlaskConical, Clock } from 'lucide-react';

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
      {decision.replace('_', ' ')}
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, string> = {
    LIVE: 'bg-ok/15 text-ok border border-ok/30',
    COMPILED: 'bg-accent/15 text-accent border border-accent/30',
    PENDING: 'bg-amber/15 text-amber border border-amber/30',
    STAND_IN: 'bg-amber/15 text-amber border border-amber/30',
    INTACT: 'bg-ok/15 text-ok border border-ok/30',
    BROKEN: 'bg-danger/15 text-danger border border-danger/30',
    PINNED: 'bg-lime/15 text-lime border border-lime/30',
    PROBED: 'bg-slate-700/40 text-slate-300',
  };
  return <span className={`pill ${map[status] ?? 'bg-slate-700/40 text-slate-300'}`}>{status.replace('_', ' ')}</span>;
}

export function ModeBadge({ label, value, ok }: { label: string; value: string; ok?: boolean }) {
  return (
    <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-edge bg-raised px-2.5 py-1 text-[11px] text-muted">
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-ok animate-pulse-soft' : 'bg-accent'}`} />
      {label}: <span className="text-ink font-semibold">{value}</span>
    </span>
  );
}

export function PendingDot() {
  return <Clock size={13} className="text-amber" />;
}

export function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="kicker mb-2">{children}</div>;
}
