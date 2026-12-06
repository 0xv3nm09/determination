import { useState } from 'react';
import { Factory, Layers, Microchip, ShieldAlert, ShieldCheck } from 'lucide-react';
import { OKLINK, PUBLISHED_RULE_ID, fmt, short, type Health } from '../lib/types';
import { CopyBtn } from './CopyBtn';
import { CircuitPill, Kicker, RuleLabelPill, StatusPill } from './StatusPill';
import { SourcingNotice } from './SourcingNotice';

export function StackPage({ health }: { health: Health | null }) {
  const rules = health?.rules ?? [];
  const published = rules.find((r) => r.ruleId === PUBLISHED_RULE_ID) ?? rules[0];
  const drift = health?.processor?.drift;
  const gates = health?.gates ?? {};
  const gateOrder = ['day1', 'day2', 'differential', 'chain-sweep', 'bisp', 'description-isolation'];
  const anchor = health?.anchor ?? null;
  const live = rules.filter((r) => r.circuit.status === 'live');

  return (
    <div className="space-y-4">
      {drift?.changed && (
        <div className="rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-[12px] text-amber" role="alert">
          <b>IMPLEMENTATION DRIFT DETECTED.</b> The processor's implementation no longer matches the frozen baseline ({short(drift.baseline, 10)} →{' '}
          {short(drift.value, 10)}). Reads pinned before this block may not replay — treat prior receipts as unverified until re-checked.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="Chain" icon={<Layers size={15} />}>
          <Row k="network" v="X Layer (OKX)" />
          <Row k="chain id" v={String(health?.chainId ?? '—')} />
          <Row k="block" v={health?.block ? fmt(health.block.number) : '—'} copy={health?.block?.hash} link={health?.block?.hash ? OKLINK.block(health.block.hash) : undefined} />
        </Panel>
        <Panel title="TapeOut factory" icon={<Factory size={15} />}>
          <Row k="registered processors" v={health?.factory?.cpuCount ?? '—'} />
          <Row k="sealed" v={health?.factory?.sealed ? 'yes' : 'no'} />
          <Row k="address" v={short(health?.factory?.address, 12)} copy={health?.factory?.address} link={health?.factory?.address ? OKLINK.address(health.factory.address) : undefined} />
        </Panel>
        <Panel title="Processor · OrderGuard" icon={<Microchip size={15} />}>
          <Row k="circuits" v={health?.processor?.nextId ? String(Number(health.processor.nextId) - 1) : '—'} />
          <Row k="implementation" v={short(drift?.value, 10)} copy={drift?.value ?? undefined} link={drift?.value ? OKLINK.address(drift.value) : undefined} />
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-edge bg-raised px-3 py-2 text-[11px] leading-relaxed text-muted">
            {drift?.changed ? <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" /> : <ShieldCheck size={13} className="mt-0.5 shrink-0 text-ok" />}
            <span>
              {drift?.readStatus === 'read_failed'
                ? 'The implementation could not be read this time. Drift detection stays armed.'
                : drift?.readStatus === 'not_proxy'
                  ? 'Not a beacon proxy — there is no implementation to drift.'
                  : drift?.changed
                    ? 'The implementation differs from the frozen baseline.'
                    : `Drift detection armed: the implementation is resolved through the EIP-1967 beacon slot and compared with a frozen baseline${drift?.baseline ? ` (${short(drift.baseline, 10)})` : ''}.`}
            </span>
          </div>
        </Panel>
      </div>

      {/* what is live */}
      <div className="card px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Kicker>What is on X Layer mainnet</Kicker>
          <span className="text-[11px] text-muted">{live.length === 0 ? 'nothing of ours yet — every rule below is compiled, waiting on a wallet' : `${live.length} of ${rules.length} versions live`}</span>
        </div>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-[12px]">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-[0.14em] text-muted">
                <th className="py-2 pr-4">rule</th>
                <th className="py-2 pr-4">circuit</th>
                <th className="py-2 pr-4">bytes checked (FR-02)</th>
                <th className="py-2 pr-4">corroboration (FR-04)</th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.ruleId} className="border-t border-edge/50">
                  <td className="py-2 pr-4">
                    <span className="font-mono">{r.ruleId}</span> <RuleLabelPill label={r.label} ruleId={r.ruleId} />
                  </td>
                  <td className="py-2 pr-4">
                    {r.circuit.status === 'live' ? (
                      <span className="font-mono text-ok">
                        #{r.circuit.circuitId} <CopyBtn value={r.circuit.processor ?? ''} />{' '}
                        {r.circuit.tapeoutTx && (
                          <a className="whitespace-nowrap text-[10px] text-accent hover:underline" href={OKLINK.tx(r.circuit.tapeoutTx)} target="_blank" rel="noreferrer">
                            tx ↗
                          </a>
                        )}
                      </span>
                    ) : (
                      <CircuitPill status="compiled" />
                    )}
                  </td>
                  <td className="py-2 pr-4">{health?.fr02?.[r.ruleId] ? <StatusPill status={health.fr02[r.ruleId]!.status} /> : <span className="text-slate-500">—</span>}</td>
                  <td className="py-2 pr-4">{r.circuit.status === 'live' ? <span className="text-ok">every determination, pinned</span> : <span className="text-slate-500">starts at tape-out</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* registry entry */}
      {published && (
        <div className="card px-5 py-5">
          <div className="flex items-center justify-between">
            <Kicker>Registry entry — {published.ruleId}</Kicker>
            <span className="text-[11px] text-accent">citation and disclosures are on the Registry page</span>
          </div>
          <div className="mt-1 font-mono text-[13px] leading-relaxed text-accent-bright">{published.ruleText}</div>
          <div className="mt-3">
            <SourcingNotice rule={published} rules={rules} />
          </div>
          <div className="mt-3 grid min-w-0 gap-x-8 gap-y-2 text-[12px] [&>*]:min-w-0 md:grid-cols-2">
            <div className="flex flex-wrap items-baseline gap-x-3 md:col-span-2">
              <span className="shrink-0 text-[11px] text-muted">pin order (fixed)</span>
              <span className="min-w-0 break-words font-mono text-[11px] text-ink">{published.pins}</span>
            </div>
            <Row k="valid input space" v={`101 × 2⁴ = ${fmt(published.validProfiles)} vectors`} />
            <Row k="compiled" v={`${published.gateCount} NAND gates · ${published.byteLength} bytes`} />
            <Row k="registry integrity" v={health?.integrity?.ok ? 'ok — registry, description and compiler agree on the published cut-offs' : (health?.integrity?.problems ?? []).join('; ') || '—'} />
          </div>
        </div>
      )}

      {/* anchoring */}
      <div className={`card px-5 py-5 ${anchor?.matches === false ? 'border-danger/50' : ''}`}>
        <Kicker>Ledger anchoring</Kicker>
        <div className="mt-1 text-[12px] leading-relaxed text-muted">
          {!anchor?.configured
            ? 'The anchor contract is not deployed on mainnet. The ledger is fully recomputable here; anchoring puts its head hash on X Layer so a third party can also prove when an entry existed.'
            : anchor.matches === true
              ? `Ledger head #${fmt(anchor.lastAnchoredSeq)} is anchored on X Layer and matches the root recomputed here.`
              : anchor.matches === false
                ? `MISMATCH: the root on chain for #${fmt(anchor.lastAnchoredSeq)} is not the head recomputed here. Treat the ledger as unreliable until this is understood.`
                : `Anchor status could not be confirmed${anchor.error ? ` — ${anchor.error}` : '.'}`}
        </div>
        {anchor?.contract && (
          <div className="mt-2">
            <Row k="contract" v={short(anchor.contract, 14)} copy={anchor.contract} link={OKLINK.address(anchor.contract)} />
          </div>
        )}
      </div>

      {/* gates */}
      <div className="card px-5 py-5">
        <Kicker>Platform gates — rendered from the artifact each run writes</Kicker>
        <div className="mt-2 space-y-2 text-[13px]">
          {gateOrder.map((g) => {
            const run = gates[g];
            return (
              <div key={g} className="flex items-start gap-3 rounded-lg border border-edge bg-raised px-3 py-2.5">
                {run?.status === 'PASS' ? <ShieldCheck size={15} className="mt-0.5 shrink-0 text-ok" /> : <ShieldAlert size={15} className="mt-0.5 shrink-0 text-slate-500" />}
                <div className="min-w-0">
                  <b className="font-mono text-[12px]">{g}</b> <span className="text-muted">— {run ? run.detail : 'not yet run on this install'}</span>
                  {run && (
                    <span className="ml-2 font-mono text-[10px] text-slate-500">
                      {new Date(run.ts).toLocaleString()}
                      {run.block ? ` @ ${short(run.block, 8)}` : ''}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* the standalone verifier */}
      <div className="card card-gradient px-5 py-5">
        <Kicker>Standalone verifier — this server is not in the path</Kicker>
        <div className="mt-1 text-[12px] leading-relaxed text-muted">
          One self-contained HTML file. It carries every rule version's netlist bytes, evaluates them in your browser one NAND gate at a time against the rule written out
          independently inside the page, recomputes the netlist's SHA-256, makes a pinned <span className="font-mono text-ink">eval()</span> call to X Layer, and re-walks a ledger
          export's hash chain. It talks to no host but the RPC — not even this one. <span className="font-mono text-ink">view-source:</span> is the whole of it.
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px]">
          <a className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 font-semibold text-accent hover:bg-accent/20" href="/verifier" target="_blank" rel="noreferrer">
            Open the standalone verifier ↗
          </a>
          <span className="text-[11px] text-slate-500">also at GitHub Pages once the repo is public · generated by <span className="font-mono">npm run build:verifier</span>, never hand-edited</span>
        </div>
      </div>
    </div>
  );
}

function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="card card-gradient px-5 py-4">
      <div className="mb-3 flex items-center gap-2 text-[13px] font-bold">
        <span className="text-accent">{icon}</span>
        {title}
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Row({ k, v, copy, link }: { k: string; v: string; copy?: string; link?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex min-w-0 items-center gap-1.5">
        {copy && <CopyBtn value={copy} />}
        {link && (
          <a className="whitespace-nowrap text-[10px] text-accent hover:underline" href={link} target="_blank" rel="noreferrer">
            OKLink ↗
          </a>
        )}
        <span className="truncate text-right text-[12px] font-semibold" title={v}>
          {v}
        </span>
      </span>
    </div>
  );
}

