import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import {
  CircuitBoard,
  Home as HomeIcon,
  ShieldCheck,
  ScrollText,
  Database,
  Activity,
  BookOpen,
  FlaskConical,
  Github,
} from 'lucide-react';
import { api, type Health } from './lib/types';
import { Home } from './components/Home';
import { Verify } from './components/Verify';
import { Census } from './components/Census';
import { Ledger } from './components/Ledger';
import { StackPage } from './components/Stack';
import { Registry } from './components/Registry';
import { Counterexamples } from './components/Counterexamples';

export type Page = 'home' | 'verify' | 'census' | 'ledger' | 'stack' | 'registry' | 'counterexamples';

const PAGES: Record<Page, string> = {
  home: 'Home',
  verify: 'Verify',
  census: 'Census',
  ledger: 'Ledger',
  stack: 'Live Stack',
  registry: 'Registry',
  counterexamples: 'Counterexamples',
};

/**
 * Deep-link routing (audit C4/expansion §4): two-segment hash routes.
 *   #receipt/:id   → Verify, receipt permalink open
 *   #ledger/:seq   → Ledger, that entry expanded
 */
function parseHash(): { page: Page; param: string | null } {
  const [seg0, seg1] = location.hash.replace('#', '').split('/');
  if (seg0 === 'receipt') return { page: 'verify', param: seg1 ?? null };
  if (seg0 === 'ledger') return { page: 'ledger', param: seg1 ?? null };
  const p = (seg0 || 'home') as Page;
  return { page: p in PAGES ? p : 'home', param: null };
}

export default function App() {
  const [{ page, param }, setRoute] = useState(parseHash);
  const [h, setH] = useState<Health | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, param]);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const refresh = () => api<Health>('/api/health').then(setH).catch(() => setH({ ok: false }));
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, []);

  const go = (p: Page, nextParam?: string) => {
    location.hash = nextParam ? `#${p}/${nextParam}` : `#${p}`;
    setRoute({ page: p, param: nextParam ?? null });
  };

  const stale = !h?.ok && h?.stale !== undefined;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-edge bg-raised/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-nowrap items-center gap-2 overflow-x-auto px-4 py-2.5">
          <button className="flex shrink-0 items-center gap-2 whitespace-nowrap" onClick={() => go('home')}>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-blue text-bg shadow-glow">
              <CircuitBoard size={17} />
            </span>
            <span className="whitespace-nowrap font-display text-lg font-bold tracking-tight">
              Determination<span className="text-aurora">.</span>
            </span>
            <span className="hidden whitespace-nowrap text-[11px] text-muted xl:inline">the rule is hardware</span>
          </button>

          <nav className="ml-auto flex flex-nowrap items-center gap-1">
            {(Object.entries(PAGES) as [Page, string][]).map(([p, label]) => (
              <NavBtn key={p} active={page === p} onClick={() => go(p)} label={label} />
            ))}
            {h?.ok && (
              <span className="ml-2 hidden shrink-0 whitespace-nowrap rounded-full border border-edge bg-surface px-2.5 py-1 text-[10px] text-muted xl:inline">
                X Layer <b className="text-slate-200">{h.chainId}</b> · block{' '}
                <b className="text-slate-200">{Number(h.block?.number ?? 0).toLocaleString()}</b> ·{' '}
                <span className={h.ledger?.intact ? 'text-ok' : 'text-danger'}>
                  ledger {h.ledger?.intact ? 'intact' : 'BROKEN'}
                </span>
              </span>
            )}
            {h?.processor?.drift.changed && (
              <span className="ml-1 hidden rounded-full border border-amber/40 bg-amber/15 px-2.5 py-1 text-[10px] font-bold text-amber xl:inline">
                IMPL DRIFT
              </span>
            )}
            <a
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-lg border border-edge text-muted hover:text-ink"
              href="https://github.com/0xv3nm09/determination"
              target="_blank"
              rel="noreferrer"
              title="source"
            >
              <Github size={14} />
            </a>
          </nav>
        </div>
      </header>

      {stale && (
        <div className="border-b border-amber/40 bg-amber/10 px-4 py-2 text-center text-[12px] text-amber">
          UNVERIFIED AGAINST LIVE CHAIN — the RPC is unreachable; showing the last good snapshot from{' '}
          {h?.staleAt ? new Date(h.staleAt).toLocaleString() : 'an earlier run'}. Nothing below is live data.
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">
        {page === 'home' && <Home health={h} go={go} />}
        {page === 'verify' && <Verify initialReceipt={param} />}
        {page === 'census' && <Census />}
        {page === 'ledger' && <Ledger focusSeq={param} />}
        {page === 'stack' && <StackPage health={h} />}
        {page === 'registry' && <Registry health={h} />}
        {page === 'counterexamples' && <Counterexamples />}
      </main>

      <footer className="border-t border-edge py-6 text-center text-[11px] text-muted">
        Determination · {h?.registry ? `${h.registry.gateCount} NAND gates · ${h.registry.byteLength} bytes` : '—'} ·
        read-only on X Layer · nothing here is signed, nothing is spent
      </footer>
    </div>
  );
}

function NavBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  const icons: Record<string, ReactElement> = {
    Home: <HomeIcon size={14} />,
    Verify: <ShieldCheck size={14} />,
    Census: <Database size={14} />,
    Ledger: <ScrollText size={14} />,
    'Live Stack': <Activity size={14} />,
    Registry: <BookOpen size={14} />,
    Counterexamples: <FlaskConical size={14} />,
  };
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
        active ? 'bg-edge/40 text-accent-bright border border-edge' : 'text-muted hover:text-ink border border-transparent'
      }`}
    >
      {icons[label]}
      <span className="hidden lg:inline">{label}</span>
    </button>
  );
}
