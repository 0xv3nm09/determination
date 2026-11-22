import { useState } from 'react';
import { Factory, Layers, Microchip, ShieldAlert, ShieldCheck } from 'lucide-react';
import { OKLINK, short, type Health } from '../lib/types';
import { Kicker } from './StatusPill';

export function StackPage({ health }: { health: Health | null }) {
  const r = health?.registry;
  const drift = health?.processor?.drift;
  const gates = health?.gates ?? {};
  const gateOrder = ['day1', 'day2', 'differential', 'bisp', 'description-isolation'];

  return (
    <div className="space-y-4">
      {drift?.changed && (
        <div className="rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-[12px] text-amber">
          <b>IMPLEMENTATION DRIFT DETECTED.</b> The processor's implementation address no longer matches the
          frozen baseline ({short(drift.baseline, 10)} → {short(drift.value, 10)}). Determinations pinned
          before this block may not replay — treat prior receipts as invalidated until re-verified.
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="Chain" icon={<Layers size={15} />}>
          <Row k="network" v="X Layer (OKX)" />
          <Row k="chain id" v={String(health?.chainId ?? '—')} />
          <Row k="block" v={health?.block ? Number(health.block.number).toLocaleString() : '—'} />
          <Row k="block hash" v={short(health?.block?.hash, 12)} mono copy={health?.block?.hash} link={health?.block?.hash ? OKLINK.block(health.block.hash) : undefined} />
        </Panel>
        <Panel title="TapeOut factory" icon={<Factory size={15} />}>
          <Row k="address" v={short(health?.factory?.address, 12)} mono copy={health?.factory?.address} link={health?.factory?.address ? OKLINK.address(health.factory.address) : undefined} />
          <Row k="registered processors" v={health?.factory?.cpuCount ?? '—'} />
          <Row k="sealed" v={health?.factory?.sealed ? 'yes' : 'no'} />
        </Panel>
        <Panel title="Processor (OrderGuard)" icon={<Microchip size={15} />}>
          <Row k="address" v={short(health?.processor?.address, 12)} mono copy={health?.processor?.address} link={health?.processor?.address ? OKLINK.address(health.processor.address) : undefined} />
          <Row k="circuits (nextId-1)" v={health?.processor?.nextId ? String(Number(health.processor.nextId) - 1) : '—'} />
          <Row
            k="implementation"
            v={short(drift?.value, 10)}
            mono
            copy={drift?.value ?? undefined}
          />
          <div
            className={`mt-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
              drift?.changed
                ? 'border-amber/40 bg-amber/10 text-amber'
                : 'border-edge bg-raised text-muted'
            }`}
          >
            <ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber" />
            <span>
              {drift?.readStatus === 'read_failed'
                ? 'FR-11: the beacon-slot read failed — drift detection stays armed on every health snapshot.'
                : drift?.readStatus === 'not_proxy'
                  ? 'FR-11: no EIP-1967 beacon slot — not a beacon proxy; drift detection n/a for this processor.'
                  : drift?.changed
                    ? 'Drift: implementation differs from the frozen baseline — banner raised.'
                    : `FR-11: implementation resolved via the EIP-1967 beacon slot (read on the beacon, not the proxy — implementation() reverts there). Baseline frozen; any swap raises a banner.`}
            </span>
          </div>
        </Panel>
      </div>

      <div className="card px-5 py-5">
        <div className="flex items-center justify-between">
          <Kicker>Registry entry — {r?.ruleId ?? '…'}</Kicker>
          <span className="text-[11px] text-accent">see Registry page for citation + disclosures</span>
        </div>
        <div className="mt-1 font-mono text-[13px] leading-relaxed text-accent-bright">
          {r?.ruleText ?? '—'}
        </div>
        <div className="mt-3 grid gap-2 text-[12px] md:grid-cols-2">
          <Row k="pin order (fixed)" v={r?.pins ?? '—'} />
          <Row k="valid input space" v="101 × 2⁴ = 1,616 vectors" />
          <Row k="compiled size" v={r ? `${r.gateCount} NAND gates · ${r.byteLength} bytes` : '—'} />
          <Row k="circuit status" v={r ? `${r.circuit.status.toUpperCase()} — tape-out deferred (FR-13)` : '—'} />
        </div>
      </div>

      <div className="card px-5 py-5">
        <Kicker>Platform gates — rendered from evidence/gates.json, the artifact each run writes</Kicker>
        <div className="mt-2 space-y-2 text-[13px]">
          {gateOrder.map((g) => {
            const run = gates[g];
            return (
              <div key={g} className="flex items-start gap-3 rounded-lg border border-edge bg-raised px-3 py-2.5">
                <ShieldCheck size={15} className={`mt-0.5 shrink-0 ${run?.status === 'PASS' ? 'text-ok' : 'text-slate-500'}`} />
                <div>
                  <b>{g}</b>{' '}
                  <span className="text-muted">
                    — {run ? `${run.detail}` : 'not yet run on this install'}
                  </span>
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

function Row({ k, v, mono, copy, link }: { k: string; v: string; mono?: boolean; copy?: string; link?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="shrink-0 text-[11px] text-muted">{k}</span>
      <span className="flex items-center gap-1.5">
        {copy && (
          <button
            className="flex items-center gap-1 rounded border border-edge bg-raised px-1.5 py-0.5 text-[10px] text-muted hover:border-accent/50 hover:text-accent"
            onClick={() => navigator.clipboard.writeText(copy).then(() => {
              setDone(true);
              setTimeout(() => setDone(false), 1200);
            }, () => undefined)}
            title={copy}
          >
            {done ? '✓' : 'copy'}
          </button>
        )}
        {link && (
          <a className="text-[10px] text-accent hover:underline" href={link} target="_blank" rel="noreferrer">
            OKLink ↗
          </a>
        )}
        <span className={`truncate text-[12px] ${mono ? 'font-mono text-[11px]' : 'font-semibold'}`} title={v}>
          {v}
        </span>
      </span>
    </div>
  );
}
