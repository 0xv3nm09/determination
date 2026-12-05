import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import {
  Activity,
  BookOpen,
  CircuitBoard,
  Database,
  FlaskConical,
  GitCompareArrows,
  Github,
  Home as HomeIcon,
  ScrollText,
  ShieldCheck,
} from 'lucide-react';
import { PUBLISHED_RULE_ID, api, type Health } from './lib/types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Home } from './components/Home';
import { Verify } from './components/Verify';
import { Census } from './components/Census';
import { Ledger } from './components/Ledger';
import { StackPage } from './components/Stack';
import { Registry } from './components/Registry';
import { Counterexamples } from './components/Counterexamples';
import { Drift } from './components/Drift';

export type Page = 'home' | 'verify' | 'counterexamples' | 'drift' | 'census' | 'ledger' | 'registry' | 'stack';

/** Short nav labels keep the bar on one line; each page states its full name in its own header. */
const PAGES: Record<Page, string> = {
  home: 'Home',
  verify: 'Verify',
  counterexamples: 'Sweep',
  drift: 'Drift',
  census: 'Census',
  ledger: 'Ledger',
  registry: 'Registry',
  stack: 'Stack',
};

const ICONS: Record<Page, ReactElement> = {
  home: <HomeIcon size={14} />,
  verify: <ShieldCheck size={14} />,
  counterexamples: <FlaskConical size={14} />,
  drift: <GitCompareArrows size={14} />,
  census: <Database size={14} />,
  ledger: <ScrollText size={14} />,
  registry: <BookOpen size={14} />,
  stack: <Activity size={14} />,
};

interface Route {
  page: Page;
  /** path segments after the page name */
  params: string[];
}

/**
 * Hash routing with parameters, so every row in the app is a shareable URL:
 *   #home … #stack                  the pages
 *   #receipt/DET-4-ab12cd34         a determination, recomputed live
 *   #ledger/4                       one ledger entry, expanded
 *   #verify/<ruleId>                the form, with that rule version selected (a DET- id opens that receipt)
 *   #sweep/<ruleId>                 the counterexample log for one version
 *   #drift/<to> · #drift/<from>/<to> a drift finding
 *   #census/<processor>/<circuit>   a circuit
 */
function parseHash(): Route {
  const segments = location.hash.replace(/^#/, '').split('/').filter(Boolean);
  const first = segments[0];
  if (first === 'receipt') return { page: 'verify', params: segments.slice(1) };
  if (first === 'sweep') return { page: 'counterexamples', params: segments.slice(1) };
  const p = (first || 'home') as Page;
  return p in PAGES ? { page: p, params: segments.slice(1) } : { page: 'home', params: [] };
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash);
  const [h, setH] = useState<Health | null>(null);
  const { page, params } = route;

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, params.join('/')]);

  useEffect(() => {
    const refresh = () =>
    api<Health>('/api/health').then((r) => {
      if (r.ok) setH(r);
      else if (r.stale) setH({ ...(r.stale as Health), unverified: true });
      else setH(r);
    }).catch(() =>
      // Keep the last good health and mark it unverified. Replacing it
      // outright emptied `rules`, the footer and every page that reads them on
      // a single transient failure — and bypassed the stale banner built for
      // exactly this, because that needs a payload to show.
      setH((prev) => (prev?.ok ? { ...prev, unverified: true, staleAt: prev.staleAt ?? Date.now() } : { ok: false })),
    );
    refresh();
    const t = setInterval(refresh, 20_000);
    return () => clearInterval(t);
  }, []);

  const go = (p: Page, ...rest: string[]) => {
    location.hash = [p, ...rest].join('/');
  };

  const rules = h?.rules ?? [];
  const published = h?.registry;
  /** nothing has answered yet — as distinct from an API that answered with a failure */
  const connecting = h === null;
  const live = rules.filter((r) => r.circuit.status === 'live').length;
  const stale = h?.unverified === true || (!h?.ok && h?.stale !== undefined);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-edge bg-raised/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2.5 md:flex-nowrap md:overflow-x-auto">
          <button className="flex shrink-0 items-center gap-2 whitespace-nowrap" onClick={() => go('home')}>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-accent to-blue text-bg shadow-glow">
              <CircuitBoard size={17} />
            </span>
            <span className="whitespace-nowrap font-display text-lg font-bold tracking-tight">
              Determination<span className="text-aurora">.</span>
            </span>
            <span className="hidden whitespace-nowrap text-[11px] text-muted 2xl:inline">the rule is hardware</span>
          </button>

          <nav className="flex flex-wrap items-center gap-1 md:ml-auto md:flex-nowrap" aria-label="Pages">
            {(Object.keys(PAGES) as Page[]).map((p) => (
              <NavBtn key={p} active={page === p} onClick={() => go(p)} label={PAGES[p]} icon={ICONS[p]} />
            ))}
          </nav>

          {h?.processor?.drift.changed && (
            <span className="ml-1 hidden shrink-0 whitespace-nowrap rounded-full border border-amber/40 bg-amber/15 px-2.5 py-1 text-[10px] font-bold text-amber xl:inline">
              IMPL DRIFT
            </span>
          )}
          {h?.ok && (
            <span className="ml-1 hidden shrink-0 whitespace-nowrap rounded-full border border-edge bg-surface px-2.5 py-1 text-[10px] text-muted xl:inline">
              X Layer <b className="text-slate-200">{h.chainId}</b> ·{' '}
              {live > 0 ? (
                <span className="text-ok">{live} circuit{live === 1 ? '' : 's'} live</span>
              ) : (
                <span>no circuit on mainnet yet</span>
              )}{' '}
              ·{' '}
              <span className={h.ledger?.intact ? 'text-ok' : 'text-danger'}>
                ledger {h.ledger?.intact ? 'intact' : 'BROKEN'}
              </span>
            </span>
          )}
          <a
            className="ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-edge text-muted hover:text-ink"
            href="https://github.com/0xv3nm09/determination"
            target="_blank"
            rel="noreferrer"
            title="source"
          >
            <Github size={14} />
          </a>
        </div>
      </header>

      {stale && (
        <div className="border-b border-amber/40 bg-amber/10 px-4 py-2 text-center text-[12px] text-amber">
          UNVERIFIED AGAINST LIVE CHAIN — the RPC is unreachable; showing the last good snapshot from{' '}
          {h?.staleAt ? new Date(h.staleAt).toLocaleString() : 'an earlier run'}. Nothing below is live data.
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">
        <ErrorBoundary key={`${page}/${params.join('/')}`}>
        {page === 'home' && <Home health={h} go={go} />}
        {page === 'verify' && <Verify key={params[0] ?? 'form'} initialRuleId={params[0] ?? null} rules={rules} connecting={connecting} go={go} />}
        {page === 'counterexamples' && <Counterexamples key={params[0] ?? PUBLISHED_RULE_ID} initialRuleId={params[0] ?? null} rules={rules} go={go} />}
        {page === 'drift' && (
          <Drift
            key={params.join('/')}
            initialFrom={params.length >= 2 ? params[0] : null}
            initialTo={params.length >= 2 ? params[1] : (params[0] ?? null)}
            rules={rules}
            go={go}
          />
        )}
        {page === 'census' && <Census key={params.join('/')} initialProcessor={params[0] ?? null} initialCircuitId={params[1] ? Number(params[1]) : null} />}
        {page === 'ledger' && <Ledger key={params[0] ?? 'ledger'} focusSeq={params[0] ?? null} health={h} />}
        {page === 'stack' && <StackPage health={h} />}
        {page === 'registry' && <Registry rules={rules} health={h} go={go} />}
        </ErrorBoundary>
      </main>

      <footer className="border-t border-edge py-6 text-center text-[11px] text-muted">
        Determination ·{' '}
        {published
          ? `${published.ruleId}: ${published.gateCount} NAND gates · ${published.byteLength} bytes · ${published.circuit.status === 'live' ? 'live on X Layer' : 'compiled, tape-out pending'}`
          : '—'}{' '}
        · this server never signs and never spends
      </footer>
    </div>
  );
}


function NavBtn({ active, onClick, label, icon }: { active: boolean; onClick: () => void; label: string; icon: ReactElement }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-current={active ? 'page' : undefined}
      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1.5 text-[12px] font-medium transition-colors sm:px-2.5 sm:text-[13px] lg:px-3 ${
        active ? 'bg-edge/40 text-accent-bright border border-edge' : 'text-muted hover:text-ink border border-transparent'
      }`}
    >
      {icon}
      {/* Always shown. Eight unlabelled icons distinguished only by `title` —
          which never appears on a touch device — made every page below 1024px
          a guess, on a product whose eight pages are the argument. */}
      <span>{label}</span>
    </button>
  );
}
