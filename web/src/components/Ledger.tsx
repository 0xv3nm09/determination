import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Link2, Loader2, ShieldAlert } from 'lucide-react';
import { api, short, OKLINK } from '../lib/types';
import { StatusPill } from './StatusPill';

interface LedgerEntry {
  seq: number;
  ts: number;
  kind: string;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export function Ledger({ focusSeq }: { focusSeq: string | null }) {
  const [items, setItems] = useState<LedgerEntry[]>([]);
  const [verification, setVerification] = useState<{ intact: boolean; brokenAt?: number; length: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<number | null>(focusSeq ? Number(focusSeq) : null);

  const load = () =>
    api<{ items: LedgerEntry[]; verification: { intact: boolean; brokenAt?: number; length: number } }>(
      '/api/ledger?limit=100',
    )
      .then((r) => {
        setItems(r.items);
        setVerification(r.verification);
      })
      .finally(() => setLoading(false));

  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, []);

  // deep-link param changes must propagate to the open entry (audit: chain walk)
  useEffect(() => {
    if (focusSeq) setOpen(Number(focusSeq));
  }, [focusSeq]);

  return (
    <div className="space-y-4">
      <div className="card card-gradient flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-3">
          {verification ? (
            verification.intact ? (
              <CheckCircle2 size={22} className="text-ok" />
            ) : (
              <ShieldAlert size={22} className="text-danger" />
            )
          ) : (
            <Loader2 size={22} className="animate-spin text-muted" />
          )}
          <div>
            <div className="font-display text-lg font-bold">
              {verification ? (verification.intact ? 'Chain intact' : `Chain broken at #${verification.brokenAt}`) : '…'}
            </div>
            <div className="text-[12px] text-muted">
              {verification?.length ?? 0} entries · every hash covers the previous hash · walk the chain by
              opening any entry
            </div>
          </div>
        </div>
        <StatusPill status={verification?.intact ? 'INTACT' : verification ? 'BROKEN' : 'PENDING'} />
      </div>

      <div className="space-y-2">
        {items.map((e) => {
          const expanded = open === e.seq;
          return (
            <div key={e.seq} className={`card animate-fadeUp px-4 py-3 ${expanded ? 'border-accent/40' : ''}`}>
              <button className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-left" onClick={() => setOpen(expanded ? null : e.seq)}>
                <span className="font-mono text-xs font-bold text-accent">#{e.seq}</span>
                <span className="pill bg-raised border border-edge text-muted">{e.kind}</span>
                <span className="text-[11px] text-muted">{new Date(e.ts).toLocaleString()}</span>
                <span className="ml-auto flex items-center gap-2 font-mono text-[11px] text-muted">
                  <Link2 size={10} className="inline" />
                  {short(e.hash, 12)}
                  {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </span>
              </button>

              {!expanded && e.kind === 'determination' && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  <span>
                    vector:{' '}
                    <b className="text-ink">pmt={String((e.payload.vector as Record<string, unknown> | undefined)?.pmt)}</b>
                  </span>
                  <span>
                    decision:{' '}
                    <b className={String(e.payload.decision) === 'ELIGIBLE' ? 'text-ok' : String(e.payload.decision) === 'WITHHELD' ? 'text-amber' : 'text-danger'}>
                      {String(e.payload.decision)}
                    </b>
                  </span>
                  <span>block {String(e.payload.blockNumber)}</span>
                  {(e.payload.liveness as { outcome?: string } | undefined)?.outcome && (
                    <span className="pill border border-accent/30 bg-accent/10 text-accent">
                      liveness {(e.payload.liveness as { outcome: string }).outcome}
                    </span>
                  )}
                </div>
              )}
              {!expanded && e.kind === 'census.scan' && (
                <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
                  <span className="font-mono">{short(String(e.payload.processor), 12)}</span>
                  <span>
                    {String(e.payload.scanned)}/{String(e.payload.total ?? '—')} circuits
                  </span>
                </div>
              )}

              {expanded && (
                <div className="mt-3 space-y-2 border-t border-edge/60 pt-3 text-[12px]">
                  <div className="grid gap-x-6 gap-y-1.5 md:grid-cols-2">
                    <KV k="entry hash" v={e.hash} copy />
                    <KV k="covers (prev hash)" v={e.prevHash} copy />
                    <KV k="block" v={`${e.payload.blockNumber ?? '—'} · ${short((e.payload.blockHash as string) ?? '', 14)}`} link={(e.payload.blockHash as string) ? OKLINK.block(e.payload.blockHash as string) : undefined} />
                    {e.kind === 'determination' && (
                      <>
                        <KV k="packed input" v={String(e.payload.packed ?? '—')} copy />
                        <KV k="decision" v={String(e.payload.decision)} />
                        <KV k="netlist sha" v={short(String(e.payload.netlistSha256 ?? ''), 14)} />
                        <KV k="liveness" v={(e.payload.liveness as { outcome?: string } | undefined)?.outcome ?? '—'} />
                      </>
                    )}
                    {e.kind === 'sweep' && (
                      <>
                        <KV k="sweep id" v={`#${String(e.payload.sweepId)}`} />
                        <KV k="result" v={`${String(e.payload.agree)}/${String(e.payload.total)} agree · ${String(e.payload.disagree)} disagree`} />
                      </>
                    )}
                    {e.kind === 'census.scan' && (
                      <>
                        <KV k="scanned" v={`${String(e.payload.scanned)}/${String(e.payload.total ?? '—')} (cap ${String(e.payload.cap ?? '—')})`} />
                        <KV k="errors" v={String(e.payload.errors)} />
                      </>
                    )}
                  </div>
                  {e.kind === 'determination' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a className="btn-ghost !px-2.5 !py-1 text-[11px]" href={`#receipt/DET-${e.seq}-${String(e.hash).slice(0, 8)}`}>
                        open receipt permalink →
                      </a>
                      {e.prevHash && Number(e.seq) > 1 && (
                        <a className="btn-ghost !px-2.5 !py-1 text-[11px]" href={`#ledger/${e.seq - 1}`}>
                          ← walk to previous entry
                        </a>
                      )}
                      <a
                        className="btn-ghost !px-2.5 !py-1 text-[11px]"
                        href={`${(e.payload.blockHash as string) ? OKLINK.block(e.payload.blockHash as string) : '#'}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        block on OKLink ↗
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!loading && items.length === 0 && (
          <div className="card px-4 py-10 text-center text-[13px] text-muted">
            Ledger empty — run a determination on the Verify page.
          </div>
        )}
        {loading && (
          <div className="card flex items-center justify-center px-4 py-10">
            <Loader2 size={22} className="animate-spin text-muted" />
          </div>
        )}
      </div>
    </div>
  );
}

function KV({ k, v, copy, link }: { k: string; v: string; copy?: boolean; link?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex items-center gap-1.5">
        {link && (
          <a className="text-[10px] text-accent hover:underline" href={link} target="_blank" rel="noreferrer">
            OKLink ↗
          </a>
        )}
        <span className="truncate font-mono text-[11px] text-ink" title={v}>
          {v.length > 40 ? `${v.slice(0, 24)}…${v.slice(-8)}` : v}
        </span>
        {copy && (
          <button
            className="rounded border border-edge bg-raised px-1 text-[9px] text-muted hover:text-accent"
            onClick={() => navigator.clipboard.writeText(v).catch(() => undefined)}
          >
            copy
          </button>
        )}
      </span>
    </div>
  );
}
