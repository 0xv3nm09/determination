import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, BadgeCheck, ChevronDown, Cpu, Loader2, Play, RotateCcw, ScrollText } from 'lucide-react';
import { PUBLISHED_RULE_ID, api, ruleOptionLabel, short, type DeterminationRow, type RecomputeResult, type RuleView, type VerifyResult } from '../lib/types';
import { replayCommands, type Replay } from '../lib/abi';
import { CopyBtn } from './CopyBtn';
import { GateTrace } from './GateTrace';
import { CircuitPill, DecisionPill, RuleLabelPill, StatusPill } from './StatusPill';

type Vector = { pmt: number; disabledMember: boolean; govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean };

const PRESETS: { label: string; v: Vector }[] = [
  { label: 'clean household, PMT 24', v: { pmt: 24, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'standard cut-off, PMT 33', v: { pmt: 33, disabledMember: false, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'PWD window, PMT 35', v: { pmt: 35, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'PWD cut-off, PMT 38', v: { pmt: 38, disabledMember: true, govtEmployee: false, govtEmployeeSpouse: false, largeLandholder: false } },
  { label: 'govt employee, PMT 10', v: { pmt: 10, disabledMember: false, govtEmployee: true, govtEmployeeSpouse: false, largeLandholder: false } },
];

const WITHHELD_BECAUSE: Record<string, string> = {
  disagreement: 'the circuit on chain answered differently from the local engine.',
  netlist_mismatch: 'the bytes on chain are not this rule, so the circuit was never evaluated.',
};

export function Verify({ initialRuleId, rules, connecting, go }: { initialRuleId: string | null; rules: RuleView[]; connecting: boolean; go: (p: 'verify', ...rest: string[]) => void }) {
  // #verify/DET-… opens that receipt; #verify/<ruleId> pre-selects a version
  const openingReceipt = initialRuleId?.startsWith('DET-') ? initialRuleId : null;
  const [ruleId, setRuleId] = useState(openingReceipt ? PUBLISHED_RULE_ID : (initialRuleId ?? PUBLISHED_RULE_ID));
  const [pmt, setPmt] = useState(24);
  const [disabled, setDisabled] = useState(false);
  const [govt, setGovt] = useState(false);
  const [spouse, setSpouse] = useState(false);
  const [land, setLand] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VerifyResult | null>(null);
  /** set when this receipt was replayed from the record rather than issued now */
  const [replay, setReplay] = useState<{ reproduced: boolean; recordedAt: number } | null>(null);
  // the seed's determinations — the right panel shows these until you run one
  const [recent, setRecent] = useState<DeterminationRow[]>([]);

  const rule = rules.find((r) => r.ruleId === ruleId);

  const run = async (vector: Vector, withRuleId: string) => {
    setPmt(vector.pmt);
    setDisabled(vector.disabledMember);
    setGovt(vector.govtEmployee);
    setSpouse(vector.govtEmployeeSpouse);
    setLand(vector.largeLandholder);
    setRuleId(withRuleId);
    setBusy(true);
    setErr(null);
    setReplay(null);
    try {
      const r = await api<VerifyResult>('/api/verify', { method: 'POST', body: JSON.stringify({ ...vector, ruleId: withRuleId }) });
      setRes(r);
      // make the URL shareable without reloading (which would re-run the determination)
      history.replaceState(null, '', `#receipt/${r.receipt}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // A permalink loads that determination's stored inputs and re-runs them live
  // (recompute, never read back a verdict).
  // Guard: React StrictMode double-invokes effects in development — without
  // this, opening a permalink would write the determination to the ledger twice.
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (openingReceipt) return; // the permalink path owns the panel
    api<{ items: DeterminationRow[] }>('/api/determinations?limit=12')
      .then((r) => setRecent(r.items))
      .catch(() => setRecent([]));
  }, []);

  useEffect(() => {
    if (!openingReceipt || opened.current === openingReceipt) return;
    opened.current = openingReceipt;
    (async () => {
      setBusy(true);
      try {
        const r = await api<RecomputeResult>(`/api/determinations/${openingReceipt}`);
        const row = r.row;
        const vector = {
          pmt: Number(row.pmt),
          disabledMember: Number(row.disabledMember) === 1,
          govtEmployee: Number(row.govtEmployee) === 1,
          govtEmployeeSpouse: Number(row.govtEmployeeSpouse) === 1,
          largeLandholder: Number(row.largeLandholder) === 1,
        };
        setPmt(vector.pmt);
        setDisabled(vector.disabledMember);
        setGovt(vector.govtEmployee);
        setSpouse(vector.govtEmployeeSpouse);
        setLand(vector.largeLandholder);
        setRuleId(r.ruleId ?? PUBLISHED_RULE_ID);
        if (r.replay) {
          // Opening a shared receipt must not ISSUE anything. This used to
          // re-POST /api/verify, so every viewer of a link appended another
          // ledger entry and the same receipt was never the same twice. The
          // record is rebuilt and its verdict recomputed instead.
          setRes(r.replay);
          setReplay({ reproduced: r.replay.reproduced, recordedAt: r.replay.recordedAt });
        } else {
          // Seeded while the chain was unreachable, so no verdict was ever
          // recorded. That one is determined live, as the seed note says.
          await run(vector, r.ruleId ?? PUBLISHED_RULE_ID);
        }
      } catch (e) {
        setErr(`could not open receipt ${openingReceipt} — ${(e as Error).message}`);
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openingReceipt]);

  const bits = [...Array.from({ length: 7 }, (_, i) => ((pmt >> i) & 1) === 1), disabled, govt, spouse, land];
  const previewHex = `0x${[bits.slice(0, 8), bits.slice(8, 16)].map((byte) => byte.reduce((acc, on, i) => acc | ((on ? 1 : 0) << i), 0).toString(16).padStart(2, '0')).join('')}`;
  const std = rule?.thresholds.standard ?? 32;
  const pwd = rule?.thresholds.pwd ?? 37;

  return (
    <div className="grid gap-5 lg:grid-cols-[420px_1fr]">
      {/* left: the vector */}
      <div className="space-y-4">
        <div className="card card-gradient px-5 py-5">
          <div className="kicker mb-1">Applicant vector</div>
          <p className="mb-3 text-[12px] text-muted">
            11 pins, LSB first: PMT as 7 bits, then four flags. This bit order is the registry contract — reordering
            pins silently changes every determination.
          </p>

          <div className="mb-4">
            <div className="mb-1.5 text-[11px] font-semibold text-muted">Rule version</div>
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-full !py-1.5 text-[12px]" value={ruleId} onChange={(e) => setRuleId(e.target.value)} disabled={busy} aria-label="Rule version">
                {rules.map((r) => (
                  <option key={r.ruleId} value={r.ruleId}>
                    {ruleOptionLabel(r)}
                  </option>
                ))}
              </select>
              <RuleLabelPill label={rule?.label} ruleId={rule?.ruleId} />
            </div>
          </div>

          <div className="mb-1 flex items-baseline justify-between">
            <label className="text-[13px] font-semibold">PMT score</label>
            <span className="font-mono text-2xl font-bold text-accent">{pmt}</span>
          </div>
          <input type="range" min={0} max={100} value={pmt} onChange={(e) => setPmt(Number(e.target.value))} className="w-full accent-cyan-400" aria-label="PMT score" />
          <div className="mt-1 flex justify-between text-[10px] text-muted">
            <span>0</span>
            <span className="text-ok">standard cut-off {std}</span>
            <span className={pwd > std ? 'text-lime' : 'text-muted'}>{pwd > std ? `PWD ${pwd}` : 'no PWD relaxation'}</span>
            <span>100</span>
          </div>

          <div className="mt-4 space-y-2.5">
            <Flag label="Disabled member" note={pwd > std ? `relaxes the cut-off to ${pwd}` : 'no relaxation under this version'} v={disabled} set={setDisabled} tone="lime" />
            <Flag label="Government employee" note="hard exclusion" v={govt} set={setGovt} tone="danger" />
            <Flag label="Spouse of government employee" note="hard exclusion" v={spouse} set={setSpouse} tone="danger" />
            <Flag label="Large landholder" note="hard exclusion" v={land} set={setLand} tone="danger" />
          </div>

          <div className="mt-4 rounded-lg border border-edge bg-bg/60 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[10px] uppercase tracking-[0.18em] text-muted">packed input (preview)</div>
              <CopyBtn value={previewHex} />
            </div>
            <div className="mt-1 font-mono text-sm text-accent">{previewHex}</div>
            <div className="mt-1 font-mono text-[10px] leading-relaxed">
              {bits.slice(0, 7).map((b, i) => (
                <span key={`p${i}`} className={b ? 'text-accent-bright' : 'text-slate-400'}>{b ? 1 : 0}</span>
              ))}
              <span className="text-slate-600">|</span>
              {bits.slice(7).map((b, i) => (
                <span key={`f${i}`} className={b ? 'text-lime' : 'text-slate-400'}>{b ? 1 : 0}</span>
              ))}
              <span className="ml-2 text-slate-500">pmt b0…b6 | d g s l</span>
            </div>
          </div>

          <button
            className="btn-primary mt-4 w-full"
            disabled={busy || !rule}
            onClick={() => run({ pmt, disabledMember: disabled, govtEmployee: govt, govtEmployeeSpouse: spouse, largeLandholder: land }, ruleId)}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <ArrowRight size={15} />}
            {busy ? 'evaluating…' : 'Determine eligibility'}
          </button>
          {!rule && (
            <div className="mt-3 text-center text-[12px] text-muted" role="status">
              {connecting ? <span className="animate-pulse-soft">connecting to X Layer…</span> : 'no rule versions were returned by the API'}
            </div>
          )}
          {err && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[12px] text-danger" role="alert">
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
                className="flex items-center justify-between rounded-lg border border-edge bg-raised px-3 py-2 text-[12px] text-muted transition-colors hover:border-accent/50 hover:text-ink disabled:opacity-40"
                onClick={() => run(p.v, ruleId)}
                disabled={busy || !rule}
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
        {!res && !busy && !openingReceipt && (
          <div className="card px-5 py-4">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-semibold text-ink">
                {recent.length
                  ? `${recent.length} determinations have already been made — open any one and recompute it live.`
                  : 'No determinations yet on this install.'}
              </p>
            </div>
            <div className="mt-3 space-y-1.5">
              {recent.map((row) => {
                const receipt = `DET-${row.seq}-${row.ledgerHash.slice(0, 8)}`;
                const flags = [row.disabledMember && 'd', row.govtEmployee && 'g', row.govtEmployeeSpouse && 's', row.largeLandholder && 'l']
                  .filter(Boolean)
                  .join('');
                return (
                  <button
                    key={row.seq}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-edge bg-raised px-3 py-2 text-left transition-colors hover:border-accent/50"
                    onClick={() => go('verify', receipt)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <DecisionPill decision={row.decision} />
                      <span className="text-[12px] text-muted">
                        pmt <b className="text-ink">{row.pmt}</b>
                        {flags && <span className="ml-1 font-mono text-[10.5px] text-muted">[{flags}]</span>}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-muted">
                      {row.ruleId.replace('BISP-KAFAALAT-V2', 'V2')}
                      <span className="text-accent">{receipt}</span>
                    </span>
                  </button>
                );
              })}
              {recent.length === 0 && (
                <p className="text-[13px] text-muted">
                  Pick a vector and run it. The receipt has a permalink, and every hash and command on it can be copied.
                </p>
              )}
            </div>
          </div>
        )}
        {busy && !res && (
          <div className="card flex h-full min-h-[300px] items-center justify-center">
            <Loader2 size={28} className="animate-spin text-accent" />
          </div>
        )}
        {res && <Receipt res={res} rules={rules} record={replay} />}
      </div>
    </div>
  );
}

/** Everything a receipt shows, and nothing it cannot back. */
function Receipt({ res, rules, record }: { res: VerifyResult; rules: RuleView[]; record?: { reproduced: boolean; recordedAt: number } | null }) {
  const [showCommands, setShowCommands] = useState(false);
  const [showTrace, setShowTrace] = useState(false);
  useEffect(() => setShowTrace(false), [res.receipt]);
  const circuit = rules.find((r) => r.ruleId === res.rule.ruleId)?.circuit ?? null;
  /** whether the chain was consulted for THIS determination */
  const live = res.corroboration !== null;
  const replay: Replay | null =
    live && circuit?.processor && circuit.circuitId !== null
      ? replayCommands({ processor: circuit.processor, circuitId: circuit.circuitId, packed: res.packed, blockHash: res.block.hash })
      : null;

  return (
    <>
      <div className={`card card-gradient animate-fadeUp overflow-hidden px-6 py-6 ${res.decision === 'ELIGIBLE' ? 'border-ok/40' : res.decision === 'WITHHELD' ? 'border-amber/40' : 'border-danger/40'}`}>
        {record && (
          <div
            className={`mb-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px] ${
              record.reproduced ? 'border-ok/40 bg-ok/10 text-ok' : 'border-danger/40 bg-danger/10 text-danger'
            }`}
            role="status"
          >
            {record.reproduced ? <BadgeCheck size={14} className="mt-0.5 shrink-0" /> : <AlertTriangle size={14} className="mt-0.5 shrink-0" />}
            <span>
              {record.reproduced ? (
                <>
                  <b>Recomputed from the record and still matches.</b> This receipt was issued on{' '}
                  {new Date(record.recordedAt).toLocaleString()}; the verdict above was re-derived from its stored inputs just now. Opening
                  this link issues nothing and appends nothing.
                </>
              ) : (
                <>
                  <b>Does NOT recompute.</b> The verdict recorded on {new Date(record.recordedAt).toLocaleString()} is not what these inputs
                  produce now. Either the rule version changed under the record or the record is wrong — treat it as unreliable.
                </>
              )}
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <DecisionPill decision={res.decision} />
          <RuleLabelPill label={res.rule.label} ruleId={res.rule.ruleId} />
          {/* The circuit's own status, not whether this call reached the
              chain: an RPC failure on a live rule must not relabel it. */}
          <CircuitPill status={circuit?.status ?? (live ? 'live' : 'compiled')} />
        </div>
        {res.decision === 'WITHHELD' && (
          <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-[12px] text-amber" role="alert">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>
              <b>WITHHELD — no verdict is issued,</b> because {WITHHELD_BECAUSE[res.withholdReason ?? 'disagreement']} The local
              engine said <b>{res.localDecision.replace('_', ' ')}</b>.
            </span>
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
          <span className="font-mono">
            {res.receipt} <CopyBtn value={`${location.origin}/#receipt/${res.receipt}`} label="permalink" />
          </span>
          <span>
            block <b className="text-ink">{Number(res.block.number).toLocaleString()}</b>
          </span>
          <span>
            {res.gateCount} gates · {res.byteLength} bytes
          </span>
        </div>
        <div className="mt-1 font-mono text-[11px] text-muted">
          decision over packed input <span className="text-accent-bright">{res.packed}</span> — the bytes the server evaluated
        </div>
      </div>

      {live ? (
        /* ---------- LIVE RULE: the circuit itself was checked and evaluated on chain ---------- */
        <div className="card border-ok/30 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
            <Play size={14} className="text-ok" /> Corroborated on X Layer
          </div>
          <div className="mt-3 grid gap-5 md:grid-cols-2">
            <div>
              <div className="kicker mb-2 text-[10px]">FR-02 · the bytes on chain are this rule</div>
              <KV k="byte-check" status={res.fr02?.status ?? 'unverified'} />
              <KV k="checked at block" v={res.fr02?.blockNumber ?? '—'} />
              <KV k="netlist sha-256" v={res.netlistSha256} copy />
            </div>
            <div>
              <div className="kicker mb-2 text-[10px]">FR-04 · the circuit, evaluated on chain</div>
              <KV k="processor" v={circuit?.processor ?? '—'} copy />
              <KV k="circuit" v={circuit?.circuitId !== null && circuit?.circuitId !== undefined ? `#${circuit.circuitId}` : '—'} />
              <KV k="eval() output" v={res.corroboration?.onChainOutput ?? '—'} />
              <KV k="matches local engine" status={res.corroboration?.matches ? 'verified' : 'mismatch'} />
            </div>
          </div>
        </div>
      ) : (
        /* ---------- COMPILED RULE: say exactly what backs this — and what does not ---------- */
        <div className="grid gap-4 md:grid-cols-2">
          <ReceiptCard
            title={
              <>
                Engine attestation <span className="pill ml-1 border border-lime/40 bg-lime/15 text-lime">PROVEN</span>
              </>
            }
            rows={[
              ['claim', res.attestation.claim],
              ['circuits', String(res.attestation.circuits)],
              ['differential block', res.attestation.block ? short(res.attestation.block, 12) : '—'],
              ['source', res.attestation.source],
            ]}
            mono={['differential block', 'source']}
            footer="Our evaluator is byte-equivalent to X Layer's own eval() across live circuits. That is what makes the local decision meaningful. It is not a check of this rule."
          />
          <ReceiptCard
            title={
              <>
                Chain liveness <StatusPill status={res.liveness?.outcome === 'ok' ? 'alive' : 'unverified'} />
              </>
            }
            rows={[
              ['probe', `OrderGuard circuit #${res.liveness?.circuitId ?? '—'}${res.liveness ? ` (${res.liveness.nIn} inputs — nothing truncated)` : ''}`],
              ['eval() output', res.liveness?.outcome === 'ok' ? (res.liveness.onChainOutput ?? '—') : '—'],
              ['outcome', res.liveness?.outcome ?? 'not run'],
            ]}
            footer="A pinned eval() succeeded, so the on-chain path is alive. It probes a stand-in circuit — it does not verify this rule."
          />
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <ReceiptCard
          title="Pinned read"
          rows={[
            ['block number', Number(res.block.number).toLocaleString()],
            ['block hash', res.block.hash],
            ['requireCanonical', 'true'],
          ]}
          copyable={['block hash']}
          links={[['OKLink ↗', `https://www.oklink.com/x-layer/block/${res.block.hash}`]]}
          footer="Anyone can replay this read at this block hash and get the same bytes, forever."
        />
        <ReceiptCard
          title="Ledger position"
          rows={[
            ['sequence', `#${res.ledgerSeq}`],
            ['entry hash', res.ledgerHash],
            ['covers', res.ledgerPrevHash],
          ]}
          copyable={['entry hash', 'covers']}
          links={[[res.ledgerSeq > 1 ? 'walk to the previous entry ↗' : 'the whole ledger ↗', res.ledgerSeq > 1 ? `#ledger/${res.ledgerSeq - 1}` : '#ledger']]}
          footer="SHA-256 hash chain — this entry's hash covers the previous entry's hash."
        />
        <ReceiptCard
          title="The rule that decided"
          rows={[
            ['rule', res.rule.ruleId],
            ['netlist sha-256', res.netlistSha256],
            ['shape', `${res.gateCount} NAND · ${res.byteLength} bytes`],
          ]}
          copyable={['netlist sha-256']}
          links={[['Registry ↗', '#registry']]}
          footer={
            res.rule.label === 'PUBLISHED'
              ? 'The cut-offs are BISP’s, verbatim. The three exclusions this entry also applies were not found in BISP’s published pages — see the Registry.'
              : res.rule.ruleId === 'BISP-KAFAALAT-V2-CUTONLY'
                ? 'The published cut-offs and nothing else — a comparison version, not a published rule.'
                : 'A what-if compiled by this registry. Not BISP policy.'
          }
        />
        <ReceiptCard
          title="Reproduce this yourself"
          rows={
            replay
              ? [
                  ['call', 'eval(uint256,bytes)'],
                  ['calldata', replay.calldata],
                  ['at block hash', res.block.hash],
                ]
              : [
                  ['circuit on chain', 'not yet'],
                  ['local recompute', `${res.gateCount} NAND over ${res.packed}`],
                  ['netlist bytes', 'Registry → copy netlist hex'],
                ]
          }
          copyable={replay ? ['calldata', 'at block hash'] : []}
          footer={
            replay
              ? 'The exact call, pinned to the block. Replay it against any X Layer node — no key, no permission.'
              : 'There is no circuit on chain to call yet. Take the netlist bytes from the Registry and evaluate them over this packed input; the result is the decision above.'
          }
        >
          {replay && (
            <>
              <button className="btn-ghost mt-3 w-full !px-2.5 !py-1.5 text-[11px]" onClick={() => setShowCommands((s) => !s)} aria-expanded={showCommands}>
                <ChevronDown size={12} className={`transition-transform ${showCommands ? 'rotate-180' : ''}`} /> {showCommands ? 'hide' : 'show'} the exact commands
              </button>
              {showCommands && <CommandBlock replay={replay} />}
            </>
          )}
        </ReceiptCard>
      </div>

      <div className="card px-5 py-4">
        <button className="flex w-full items-center justify-between gap-3 text-left text-[13px] font-bold" onClick={() => setShowTrace((s) => !s)} aria-expanded={showTrace}>
          <span className="flex items-center gap-2">
            <Cpu size={14} className="text-accent" />
            Gate-level evaluation — the value at every one of the {res.gateCount} NAND gates
          </span>
          <span className="flex items-center gap-1 text-[11px] font-normal text-muted">
            {showTrace ? 'hide' : 'show'}
            <ChevronDown size={13} className={`transition-transform ${showTrace ? 'rotate-180' : ''}`} />
          </span>
        </button>
        {showTrace && (
          <div className="mt-3 border-t border-edge/60 pt-3">
            <GateTrace key={res.receipt} ruleId={res.rule.ruleId} vector={res.vector} />
          </div>
        )}
      </div>
    </>
  );
}

function CommandBlock({ replay }: { replay: Replay }) {
  return (
    <div className="mt-3 space-y-3">
      <Command label="JSON-RPC · pinned by block hash (EIP-1898)" value={replay.curl} />
      <Command label="cast" value={replay.cast} />
    </div>
  );
}

function Command({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-[0.14em] text-muted">
        {label} <CopyBtn value={value} />
      </div>
      <pre className="overflow-x-auto rounded-lg border border-edge bg-bg/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-accent-bright">{value}</pre>
    </div>
  );
}

function KV({ k, v, copy, status }: { k: string; v?: string; copy?: boolean; status?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        {copy && v && <CopyBtn value={v} />}
        {status ? (
          <StatusPill status={status} />
        ) : (
          <span className="truncate font-mono text-[11px] text-ink" title={v}>
            {v && v.length > 26 ? short(v, 12) : v}
          </span>
        )}
      </span>
    </div>
  );
}

function Flag({ label, note, v, set, tone }: { label: string; note: string; v: boolean; set: (b: boolean) => void; tone: 'lime' | 'danger' }) {
  return (
    <button type="button" className="flex w-full items-center justify-between gap-3 rounded-lg border border-edge bg-raised px-3 py-2.5 text-left" onClick={() => set(!v)} aria-pressed={v}>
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
  mono = [],
  links = [],
  children,
}: {
  title: React.ReactNode;
  rows: [string, string][];
  footer?: string;
  /** rows whose value is a hash, address or calldata — copyable and truncated */
  copyable?: string[];
  /** further rows to render as monospace and truncate (hashes that need no copy button) */
  mono?: string[];
  links?: [string, string][];
  children?: React.ReactNode;
}) {
  return (
    <div className="card px-5 py-4">
      <div className="flex items-center gap-2 text-[13px] font-bold">
        <ScrollText size={14} className="text-accent" />
        {title}
      </div>
      <div className="mt-3 space-y-1.5">
        {rows.map(([k, v]) => {
          // Middle-truncation is right for a hash and wrong for a sentence:
          // the engine attestation's `claim` IS a sentence, and was rendered
          // as its first 20 characters and last 6.
          const isHash = copyable.includes(k) || mono.includes(k);
          return (
            <div key={k} className="flex items-baseline justify-between gap-3">
              <span className="shrink-0 text-[11px] text-muted">{k}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                {copyable.includes(k) && <CopyBtn value={v} />}
                {isHash ? (
                  <span className="truncate font-mono text-[11px] text-ink" title={v}>
                    {v.length > 40 ? `${v.slice(0, 20)}…${v.slice(-6)}` : v}
                  </span>
                ) : (
                  <span className="text-right text-[11px] leading-relaxed text-ink">{v}</span>
                )}
              </span>
            </div>
          );
        })}
      </div>
      {links.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
          {links.map(([label, href]) =>
            href.startsWith('#') ? (
              <a key={label} className="text-accent hover:underline" href={href}>
                {label}
              </a>
            ) : (
              <a key={label} className="text-accent hover:underline" href={href} target="_blank" rel="noreferrer">
                {label}
              </a>
            ),
          )}
        </div>
      )}
      {children}
      {footer && <p className="mt-3 border-t border-edge/60 pt-2.5 text-[11px] leading-relaxed text-muted">{footer}</p>}
    </div>
  );
}
