import { useEffect, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Link2, Loader2, ShieldAlert } from 'lucide-react';
import { ATTEST_LABEL, OKLINK, api, fmt, short, type Health } from '../lib/types';
import { CopyBtn } from './CopyBtn';
import { DecisionPill, StatusPill } from './StatusPill';

interface LedgerEntry {
  seq: number;
  ts: number;
  kind: string;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

const KIND_LABEL: Record<string, string> = {
  determination: 'determination',
  'determination.offline-seed': 'seeded offline',
  sweep: 'sweep',
  'drift.finding': 'drift finding',
  'census.scan': 'census scan',
};

export function Ledger({ focusSeq, health }: { focusSeq: string | null; health: Health | null }) {
  const [items, setItems] = useState<LedgerEntry[]>([]);
  const [verification, setVerification] = useState<{ intact: boolean; brokenAt?: number; length: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<number | null>(focusSeq ? Number(focusSeq) : null);

  const load = () =>
    api<{ items: LedgerEntry[]; verification: { intact: boolean; brokenAt?: number; length: number } }>('/api/ledger?limit=200')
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

  // a changed deep link (#ledger/N) must open that entry — this is how the chain is walked
  useEffect(() => {
    if (focusSeq) setOpen(Number(focusSeq));
  }, [focusSeq]);

  // The poll uses the memoized verification; this forces a full recompute —
  // the strong guarantee, on demand.
  const [verifying, setVerifying] = useState(false);
  const verifyNow = () => {
    setVerifying(true);
    api<{ verification: { intact: boolean; brokenAt?: number; length: number } }>('/api/ledger/verify?force=1')
      .then((r) => setVerification(r.verification))
      .catch(() => undefined)
      .finally(() => setVerifying(false));
  };

  const anchor = health?.anchor ?? null;
  const attestations = anchor?.attestations ?? [];

  return (
    <div className="space-y-4">
      <div className="card card-gradient flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-3">
          {verification ? verification.intact ? <CheckCircle2 size={22} className="text-ok" /> : <ShieldAlert size={22} className="text-danger" /> : <Loader2 size={22} className="animate-spin text-muted" />}
          <div>
            <div className="font-display text-lg font-bold">
              {verification ? (verification.intact ? 'Chain intact' : `Chain broken at #${verification.brokenAt}`) : '…'}
            </div>
            <div className="text-[12px] text-muted">
              {fmt(verification?.length)} entries · every hash covers the previous hash · open an entry to walk the chain
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <StatusPill status={verification?.intact ? 'INTACT' : verification ? 'BROKEN' : 'PENDING'} />
          <button
            className="text-[10.5px] text-accent hover:underline disabled:opacity-40"
            onClick={verifyNow}
            disabled={verifying || loading}
            title="Recompute every hash right now — bypasses the memoized fast path"
          >
            {verifying ? 'recomputing…' : 'verify now — full recompute'}
          </button>
        </div>
      </div>

      {/* anchoring: the chain proves consistency; an anchor proves time */}
      <div className={`card flex flex-wrap items-center justify-between gap-3 px-5 py-4 ${anchor?.matches === true ? 'border-ok/30' : anchor?.matches === false ? 'border-danger/40' : ''}`}>
        <div className="min-w-0">
          <div className="kicker text-[10px]">Anchored on X Layer</div>
          {!anchor?.configured ? (
            <div className="mt-1 text-[12px] text-muted">
              Not deployed yet. The hash chain proves the ledger is internally consistent; anchoring its head on chain is what proves <i>when</i> an entry
              existed. {health?.rehearsal?.anchor && <span className="text-amber">The anchor contract passed a rehearsal on a local fork.</span>}
            </div>
          ) : anchor.matches === true ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
              <span className="text-ok">
                <b>#{fmt(anchor.lastAnchoredSeq)}</b> is anchored — the root on chain equals the head recomputed here.
              </span>
              <span className="font-mono text-[11px] text-muted">
                {short(anchor.anchoredRoot, 12)} <CopyBtn value={anchor.anchoredRoot ?? ''} />
              </span>
              {anchor.contract && (
                <a className="whitespace-nowrap text-[11px] text-accent hover:underline" href={OKLINK.address(anchor.contract)} target="_blank" rel="noreferrer">
                  contract on OKLink ↗
                </a>
              )}
            </div>
          ) : (
            <div className="mt-1 text-[12px] text-danger">
              The root on chain does <b>not</b> match the ledger recomputed here for #{fmt(anchor.lastAnchoredSeq)}.{' '}
              {anchor.error ? `(${anchor.error})` : 'Treat the ledger as unreliable until this is understood.'}
            </div>
          )}
          {anchor?.configured && anchor.pending > 0 && (
            <div className="mt-1 text-[11px] text-amber">
              {fmt(anchor.pending)} entr{anchor.pending === 1 ? 'y is' : 'ies are'} newer than the last anchor — real, but not yet timestamped on chain.
            </div>
          )}
        </div>
      </div>

      {/* Attested findings. The hash chain proves the ledger is consistent and
          the anchor proves when an entry existed; an attestation does the same
          for a finding that is not a sequence — the sweep, the drift set, the
          gate runs. Each root is recomputable from the matching export. */}
      {anchor?.configured && (
        <div className="card px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="kicker !mb-0 text-[10px]">Findings attested on X Layer</div>
            <span className="text-[10.5px] text-muted">{attestations.length === 0 ? 'none yet' : `${attestations.length} on chain`}</span>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-muted">
            Each root is a SHA-256 over the exact bytes the matching export serves — the sweep CSV, the drift CSV, the gate artifact — so
            anyone can rebuild the artifact from the export and recompute the same hash. The kind is a versioned label, so a root attested
            under one version can never read as a match for another.
          </p>
          {attestations.length === 0 ? (
            <p className="mt-2 text-[11px] text-muted">
              The contract is deployed but nothing has been attested yet. <span className="font-mono text-ink">npm run anchor</span> writes
              the three roots.
            </p>
          ) : (
            <div className="mt-3 space-y-1.5">
              {attestations.map((a) => (
                <div key={a.tx} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-edge bg-raised px-3 py-2 text-[11px]">
                  <span className="pill border border-lime/30 bg-lime/15 text-lime">{a.kind}</span>
                  <span className="text-muted">{ATTEST_LABEL[a.kind] ?? a.kind}</span>
                  <span className="font-mono text-muted">{short(a.root, 12)}</span>
                  <CopyBtn value={a.root} label="root" />
                  <span className="ml-auto flex items-center gap-2 whitespace-nowrap text-muted">
                    block {fmt(a.blockNumber)}
                    <a className="text-accent hover:underline" href={OKLINK.tx(a.tx)} target="_blank" rel="noreferrer">
                      tx ↗
                    </a>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        {items.map((e) => {
          const expanded = open === e.seq;
          const blockHash = typeof e.payload.blockHash === 'string' ? e.payload.blockHash : null;
          return (
            <div key={e.seq} className={`card animate-fadeUp px-4 py-3 ${expanded ? 'border-accent/40' : ''}`}>
              <button className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-left" onClick={() => setOpen(expanded ? null : e.seq)} aria-expanded={expanded}>
                <span className="font-mono text-xs font-bold text-accent">#{e.seq}</span>
                <span className="pill bg-raised border border-edge text-muted">{KIND_LABEL[e.kind] ?? e.kind}</span>
                <span className="text-[11px] text-muted">{new Date(e.ts).toLocaleString()}</span>
                {e.kind === 'determination' && <DecisionPill decision={String(e.payload.decision ?? '')} />}
                <span className="ml-auto flex items-center gap-2 font-mono text-[11px] text-muted">
                  <Link2 size={10} className="inline" />
                  {short(e.hash, 12)}
                  {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </span>
              </button>

              {!expanded && <Summary e={e} />}

              {expanded && (
                <div className="mt-3 space-y-2 border-t border-edge/60 pt-3 text-[12px]">
                  <div className="grid gap-x-6 gap-y-1.5 md:grid-cols-2">
                    <KV k="entry hash" v={e.hash} copy />
                    <KV k="covers (prev hash)" v={e.prevHash} copy link={e.seq > 1 ? `#ledger/${e.seq - 1}` : undefined} linkLabel={e.seq > 1 ? `#${e.seq - 1} ↗` : undefined} />
                    {blockHash && (
                      <KV k="block" v={`${String(e.payload.blockNumber ?? '—')} · ${short(blockHash, 14)}`} copy={blockHash} link={OKLINK.block(blockHash)} linkLabel="OKLink ↗" />
                    )}
                    {e.kind === 'determination' && <Summary e={e} detail />}
                    {e.kind === 'sweep' && (
                      <>
                        <KV k="sweep" v={`#${String(e.payload.sweepId)} · ${e.payload.label ?? ''}`} />
                        <KV k="result" v={`${String(e.payload.threeWayAgrees ?? e.payload.netlistAgrees)}/${String(e.payload.total)} agree · ${e.payload.legs ?? 2} legs`} />
                      </>
                    )}
                    {e.kind === 'drift.finding' && (
                      <>
                        <KV k="from → to" v={`${String((e.payload.from as { ruleId?: string })?.ruleId)} → ${String((e.payload.to as { ruleId?: string })?.ruleId)}`} />
                        <KV k="moved" v={`${String(e.payload.gained)} gained · ${String(e.payload.lost)} lost of ${String(e.payload.total)}`} />
                      </>
                    )}
                    {e.kind === 'census.scan' && (
                      <>
                        <KV k="processor" v={short(String(e.payload.processor), 14)} copy={String(e.payload.processor)} />
                        <KV k="scanned" v={`${String(e.payload.scanned)}/${String(e.payload.total ?? '—')} circuits`} />
                      </>
                    )}
                    <KV k="payload" v={JSON.stringify(e.payload).length + ' bytes'} />
                  </div>
                  <details className="text-[11px] text-muted">
                    <summary className="cursor-pointer hover:text-ink">full payload</summary>
                    <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-accent-bright">
                      {JSON.stringify(e.payload, null, 2)}
                    </pre>
                  </details>
                  {e.kind === 'determination' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <a className="btn-ghost !px-2.5 !py-1 text-[11px]" href={`#receipt/DET-${e.seq}-${e.hash.slice(0, 8)}`}>
                        open the receipt ↗
                      </a>
                      {e.seq > 1 && (
                        <a className="btn-ghost !px-2.5 !py-1 text-[11px]" href={`#ledger/${e.seq - 1}`}>
                          ← walk to the previous entry
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {!loading && items.length === 0 && (
          <div className="card px-4 py-10 text-center text-[13px] text-muted">Ledger empty — run a determination on the Verify page.</div>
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

function Summary({ e, detail }: { e: LedgerEntry; detail?: boolean }) {
  if (e.kind === 'determination') {
    const p = e.payload;
    const withheld = p.decision === 'WITHHELD';
    const verdict = withheld ? String(p.withholdReason ?? 'WITHHELD').replace(/_/g, ' ') : String(p.decision);
    return (
      <div className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted ${detail ? 'contents' : ''}`}>
        <span>
          rule <span className="font-mono text-ink">{String(p.ruleId)}</span>
        </span>
        <span>
          vector: <b className="text-ink">pmt={String((p.vector as { pmt?: number } | undefined)?.pmt)}</b>
        </span>
        <span className="font-mono text-accent">{String(p.packed)}</span>
        <span>
          verdict <b className={withheld ? 'text-amber' : p.decision === 'ELIGIBLE' ? 'text-ok' : 'text-danger'}>{verdict}</b>
          {withheld && <span className="text-muted"> (local engine said {String(p.localDecision).replace(/_/g, ' ')})</span>}
        </span>
        <span>block {String(p.blockNumber)}</span>
        {p.corroboration ? (
          <span className="pill border border-ok/30 bg-ok/10 text-ok">corroborated on chain</span>
        ) : (
          <span className="pill border border-edge bg-raised text-muted">no circuit on chain — local + attested</span>
        )}
      </div>
    );
  }
  if (e.kind === 'sweep') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
        <span>
          sweep #{String(e.payload.sweepId)} · <span className="font-mono text-ink">{String(e.payload.ruleId)}</span>
        </span>
        <span>
          {String(e.payload.netlistAgrees)}/{String(e.payload.total)} netlist = description
        </span>
        {e.payload.legs === 3 && <span className="pill border border-ok/30 bg-ok/10 text-ok">3 legs · on chain</span>}
      </div>
    );
  }
  if (e.kind === 'drift.finding') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
        <span>
          {String((e.payload.from as { ruleId?: string })?.ruleId)} → {String((e.payload.to as { ruleId?: string })?.ruleId)}
        </span>
        <span>
          <b className="text-ok">{String(e.payload.gained)} gained</b> · <b className="text-danger">{String(e.payload.lost)} lost</b>
        </span>
      </div>
    );
  }
  if (e.kind === 'census.scan') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
        <span className="font-mono">{short(String(e.payload.processor), 12)}</span>
        <span>
          {String(e.payload.scanned)}/{String(e.payload.total ?? '—')} circuits cached
        </span>
      </div>
    );
  }
  if (e.kind === 'determination.offline-seed') {
    return <div className="mt-2 text-[11px] text-muted">seeded without a verdict — the chain was unreachable</div>;
  }
  return null;
}

/** `copy` on its own copies `v`; a string copies that instead. */
function KV({ k, v, copy, link, linkLabel }: { k: string; v: string; copy?: string | boolean; link?: string; linkLabel?: string }) {
  const copyValue = typeof copy === 'string' ? copy : copy ? v : undefined;
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        {copyValue && <CopyBtn value={copyValue} />}
        {link &&
          (link.startsWith('#') ? (
            <a className="whitespace-nowrap text-[10px] text-accent hover:underline" href={link}>
              {linkLabel ?? 'open ↗'}
            </a>
          ) : (
            <a className="whitespace-nowrap text-[10px] text-accent hover:underline" href={link} target="_blank" rel="noreferrer">
              {linkLabel ?? 'OKLink ↗'}
            </a>
          ))}
        <span className="truncate font-mono text-[11px] text-ink" title={v}>
          {v}
        </span>
      </span>
    </div>
  );
}
