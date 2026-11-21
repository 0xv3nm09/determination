import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Check,
  Copy,
  Loader2,
  RotateCcw,
  ScrollText,
} from 'lucide-react';
import { api, short, OKLINK, type VerifyResult } from '../lib/types';
import { DecisionPill } from './StatusPill';

const PRESETS = [
  { label: 'clean household, PMT 24', v: { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'PWD window, PMT 35', v: { pmt: 35, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'PWD boundary, PMT 38', v: { pmt: 38, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'govt employee, PMT 10', v: { pmt: 10, disabledMember: false, govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'above both cutoffs, PMT 55', v: { pmt: 55, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
];

type Vector = (typeof PRESETS)[number]['v'];

export function Verify({ initialReceipt }: { initialReceipt: string | null }) {
  const [pmt, setPmt] = useState(24);
  const [disabled, setDisabled] = useState(false);
  const [govt, setGovt] = useState(false);
  const [spouse, setSpouse] = useState(false);
  const [land, setLand] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VerifyResult | null>(null);

  // C4: permalink — #receipt/DET-n-hash loads that determination's stored inputs
  // and re-runs them live (recompute, never read back a verdict).
  // Guard: React 18 StrictMode double-invokes effects in dev — without this,
  // opening a permalink would write the determination to the ledger twice.
  const permalinkLoaded = useRef<string | null>(null);
  useEffect(() => {
    if (!initialReceipt) return;
    if (permalinkLoaded.current === initialReceipt) return;
    permalinkLoaded.current = initialReceipt;
    (async () => {
      try {
        const r = await api<{ row: Record<string, unknown> }>(`/api/determinations/${initialReceipt}`);
        const row = r.row;
        const v: Vector = {
          pmt: Number(row.pmt),
          disabledMember: Number(row.disabledMember) === 1,
          govtEmployee: Number(row.govtEmployee) === 1,
          govtEmployeeSpouse: Number(row.govtEmployeeSpouse) === 1,
          largeLandholder: Number(row.largeLandholder) === 1,
        };
        setPmt(v.pmt);
        setDisabled(v.disabledMember);
        setGovt(v.govtEmployee);
        setSpouse(v.govtEmployeeSpouse);
        setLand(v.largeLandholder);
        await run(v);
      } catch (e) {
        setErr(`receipt ${initialReceipt} not found — ${(e as Error).message}`);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReceipt]);

  const packedBits = [
    ...Array.from({ length: 7 }, (_, i) => ((pmt >> i) & 1) === 1),
    disabled,
    govt,
    spouse,
    land,
  ];
  const previewHex = (() => {
    let b0 = 0;
    let b1 = 0;
    packedBits.forEach((bit, i) => {
      if (bit) (i < 8 ? (b0 |= 1 << i) : (b1 |= 1 << (i - 8)));
    });
    return `0x${b0.toString(16).padStart(2, '0')}${b1.toString(16).padStart(2, '0')}`;
  })();

  const run = async (vector?: Vector) => {
    if (vector) {
      setPmt(vector.pmt);
      setDisabled(vector.disabledMember);
      setGovt(vector.govtEmployee);
      setSpouse(vector.govtEmployeeSpouse);
      setLand(vector.largeLandholder);
    }
    setBusy(true);
    setErr(null);
    try {
      const effective = vector ?? { pmt, disabledMember: disabled, govtEmployee: govt, govtEmployeeSpouse: spouse, largeLandholder: land };
      const r = await api<VerifyResult>('/api/verify', { method: 'POST', body: JSON.stringify(effective) });
      setRes(r);
      history.replaceState(null, '', `#receipt/${r.receipt}`); // C4: the receipt is addressable
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[420px_1fr]">
      {/* left: the vector */}
      <div className="space-y-4">
        <div className="card card-gradient px-5 py-5">
          <div className="kicker mb-1">Applicant vector</div>
          <p className="mb-4 text-[12px] text-muted">
            11 pins, LSB first: PMT as 7 bits, then four exclusion/priority flags. This exact bit order is
            the registry contract — reordering pins silently changes every determination.
          </p>

          <div className="mb-1 flex items-baseline justify-between">
            <label className="text-[13px] font-semibold">PMT score</label>
            <span className="font-mono text-2xl font-bold text-accent">{pmt}</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={pmt}
            onChange={(e) => setPmt(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
          <div className="mt-1 flex justify-between text-[10px] text-muted">
            <span>0</span>
            <span className="text-ok">std cutoff 32</span>
            <span className="text-lime">PWD 37</span>
            <span>100</span>
          </div>

          <div className="mt-4 space-y-2.5">
            <Flag label="Disabled member" note="relaxed window: PMT ≤ 37 (BISP published)" v={disabled} set={setDisabled} tone="lime" />
            <Flag label="Government employee" note="hard exclusion" v={govt} set={setGovt} tone="danger" />
            <Flag label="Spouse of government employee" note="hard exclusion" v={spouse} set={setSpouse} tone="danger" />
            <Flag label="Large landholder" note="hard exclusion" v={land} set={setLand} tone="danger" />
          </div>

          <div className="mt-4 rounded-lg border border-edge bg-bg/60 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-[0.18em] text-muted">preview of packed input</div>
              <CopyBtn value={previewHex} />
            </div>
            <div className="mt-1 font-mono text-sm text-accent">{previewHex}</div>
            <div className="mt-1 font-mono text-[10px] leading-relaxed">
              {packedBits.map((b, i) => (
                <span key={i} className={b ? 'text-accent-bright' : 'text-slate-400'}>
                  {b ? 1 : 0}
                </span>
              ))}
            </div>
          </div>

          <button className="btn-primary mt-4 w-full" disabled={busy} onClick={() => run()}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
            {busy ? 'evaluating…' : 'Determine eligibility'}
          </button>
          {err && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-danger">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /> {err}
            </div>
          )}
        </div>

        <div className="card px-5 py-4">
          <div className="kicker mb-2">Boundary presets</div>
          <div className="grid gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                className="flex items-center justify-between rounded-lg border border-edge bg-raised px-3 py-2 text-[12px] text-muted transition-colors hover:border-accent/50 hover:text-ink"
                onClick={() => run(p.v)}
                disabled={busy}
              >
                <span>{p.label}</span>
                <RotateCcw size={12} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* right: the receipt */}
      <div className="space-y-4">
        {!res && !busy && (
          <div className="card flex h-full min-h-[300px] flex-col items-center justify-center px-6 py-12 text-center">
            <BadgeCheck size={36} className="text-slate-600" />
            <h3 className="mt-3 font-display text-lg font-bold">No determination yet</h3>
            <p className="mt-1 max-w-sm text-[13px] text-muted">
              Pick a vector and run it. The decision comes from the compiled netlist, the permalink is
              shareable, and every hash on it is copyable.
            </p>
          </div>
        )}
        {busy && !res && (
          <div className="card flex h-full min-h-[300px] items-center justify-center">
            <Loader2 size={28} className="animate-spin text-accent" />
          </div>
        )}
        {res && (
          <>
            <div className={`card card-gradient animate-fadeUp overflow-hidden px-6 py-6 ${res.decision === 'ELIGIBLE' ? 'border-ok/40' : res.decision === 'WITHHELD' ? 'border-amber/40' : 'border-danger/40'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <DecisionPill decision={res.decision} />
                  {res.decision === 'WITHHELD' && (
                    <span className="text-[11px] text-amber">outputs disagreed — verdict withheld (FR-04)</span>
                  )}
                  <span className="font-mono text-xs text-muted">{res.receipt}</span>
                  <CopyBtn value={`${location.origin}/#receipt/${res.receipt}`} label="permalink" />
                </div>
                <span className="text-[11px] text-muted">
                  block <b className="text-ink">{Number(res.block.number).toLocaleString()}</b>
                </span>
              </div>
              <div className="mt-3 font-mono text-[11px] text-muted">
                decision over packed input <span className="text-accent-bright">{res.packed}</span> (server-evaluated
                bytes, not a client repack) · netlist {res.gateCount} gates · {res.byteLength} bytes · sha256{' '}
                {short(res.netlistSha256, 12)}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <ReceiptCard
                title="Pinned read (EIP-1898)"
                rows={[
                  ['block number', res.block.number],
                  ['block hash', res.block.hash],
                  ['requireCanonical', 'true'],
                ]}
                copyable={['block hash']}
                footer="Anyone can replay this read at this block hash and get the same bytes, forever."
              />
              <ReceiptCard
                title={
                  <>
                    Engine attestation{' '}
                    <span className="pill ml-1 border border-lime/40 bg-lime/15 text-lime">PROVEN</span>
                  </>
                }
                rows={[
                  ['claim', res.attestation.claim],
                  ['circuits', String(res.attestation.circuits)],
                  ['differential block', res.attestation.block ?? '—'],
                  ['artifact', res.attestation.source],
                ]}
                footer="This is the verification that exists today: our evaluator is byte-equivalent to X Layer's own eval(). No per-determination corroboration is claimed until the circuit is live."
              />
              <ReceiptCard
                title={
                  <>
                    Chain liveness{' '}
                    <span className={`pill ml-1 border ${res.liveness?.outcome === 'ok' ? 'border-accent/40 bg-accent/15 text-accent' : 'border-amber/40 bg-amber/15 text-amber'}`}>
                      {res.liveness?.outcome?.toUpperCase() ?? 'NOT RUN'}
                    </span>
                  </>
                }
                rows={[
                  ['probe', `OrderGuard #${res.liveness?.circuitId ?? '—'} (19-in — no truncation)`],
                  ['processor', res.liveness?.processor ?? '—'],
                  ['eval() output', res.liveness?.onChainOutput ?? '—'],
                  ['pinned', res.liveness?.pinned ? 'yes' : 'no'],
                ]}
                footer="A liveness probe proves the pinned on-chain path is alive. It is not a check of this rule — see the attestation card."
              />
              <ReceiptCard
                title="Ledger position"
                rows={[
                  ['sequence', `#${res.ledgerSeq}`],
                  ['entry hash', res.ledgerHash],
                  ['covers', res.ledgerPrevHash],
                ]}
                copyable={['entry hash', 'covers']}
                footer="SHA-256 hash chain — this entry's hash covers the previous entry's hash. Walk it on the Ledger page."
              />
              <ReceiptCard
                title="The rule that decided"
                rows={[
                  ['rule id', 'BISP-KAFAALAT-V2'],
                  ['gates', `${res.gateCount} NAND`],
                  ['netlist sha-256', res.netlistSha256],
                ]}
                copyable={['netlist sha-256']}
                footer="eligible = (pmt ≤ 32 ∨ (disabled ∧ pmt ≤ 37)) ∧ ¬govt ∧ ¬spouse ∧ ¬landholder — see Registry for the citation."
              />
              <ReceiptCard
                title="Reproduce this yourself"
                rows={[
                  ['call', 'eval(uint256,bytes)'],
                  ['processor', res.liveness?.processor ?? '—'],
                  ['args', `${res.ledgerSeq}, ${res.packed}`],
                  ['at blockHash', res.block.hash],
                ]}
                copyable={['at blockHash']}
                footer="Recompute locally: 46-gate netlist over the packed bits — or replay the pinned read with any Ethereum client. No key, no permission."
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CopyBtn({ value, label }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="flex items-center gap-1 rounded border border-edge bg-raised px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:border-accent/50 hover:text-accent"
      onClick={() => {
        navigator.clipboard.writeText(value).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          },
          () => undefined,
        );
      }}
      title={value}
    >
      {done ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
      {label ?? 'copy'}
    </button>
  );
}

function Flag({
  label,
  note,
  v,
  set,
  tone,
}: {
  label: string;
  note: string;
  v: boolean;
  set: (b: boolean) => void;
  tone: 'lime' | 'danger';
}) {
  return (
    <button className="flex w-full items-center justify-between gap-3 rounded-lg border border-edge bg-raised px-3 py-2.5 text-left" onClick={() => set(!v)}>
      <span>
        <span className="block text-[13px] font-semibold">{label}</span>
        <span className={`block text-[10px] ${tone === 'danger' ? 'text-danger/80' : 'text-lime/80'}`}>{note}</span>
      </span>
      <span className={`toggle ${v ? 'toggle-on' : ''}`}>
        <span className="toggle-dot" />
      </span>
    </button>
  );
}

function ReceiptCard({
  title,
  rows,
  footer,
  copyable = [],
}: {
  title: React.ReactNode;
  rows: [string, string][];
  footer?: string;
  copyable?: string[];
}) {
  return (
    <div className="card px-5 py-4">
      <div className="flex items-center gap-2 text-[13px] font-bold">
        <ScrollText size={14} className="text-accent" />
        {title}
      </div>
      <div className="mt-3 space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3">
            <span className="shrink-0 text-[11px] text-muted">{k}</span>
            <span className="flex items-center gap-1.5">
              {copyable.includes(k) && <CopyBtn value={v} />}
              <span className="truncate font-mono text-[11px] text-ink" title={v}>
                {v.length > 30 ? short(v, 14) : v}
              </span>
            </span>
          </div>
        ))}
      </div>
      {footer && (
        <p className="mt-3 border-t border-edge/60 pt-2.5 text-[11px] leading-relaxed text-muted">{footer}</p>
      )}
    </div>
  );
}
