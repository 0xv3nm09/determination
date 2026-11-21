# Determination

**The rule is hardware.** BISP Kafaalat eligibility, compiled to pure NAND gates, with the engine proven byte-equivalent to live on-chain circuits on X Layer (OKX), every decision pinned to a block hash, and every decision written to a hash-chained evidence ledger.

Built for the OKX Challenge / TapeOut track. Read-only: no wallet, no signing, no gas — `eval()` on a TapeOut processor is a free read, and that is the entire technical foundation.

---

## What is real here (audit v3.1 — all critical findings resolved)

| Piece | Status | Proof |
|---|---|---|
| X Layer connection, factory ABI | **verified live** | `npm run gates` — day 1: chain 196, 435 registered processors, OrderGuard registered, negative control false |
| Processor ABI, eval truth table, EIP-1898 pinning | **verified live** | day 2: Risk Alert Gate truth table 4/4, pinned read at block hash, `"no circuit"` revert |
| Netlist decoder + local evaluator | **verified live** | differential: 19/19 combinational OrderGuard circuits match on-chain `eval()` on every swept vector (up to 33 inputs, 119 gates); decode→encode round-trips byte-exact |
| Rule matches the **publication** | **verified independently** | BISP compiler sweep: 1,616/1,616 valid vectors agree with `src/description/bisp.ts` — written from the publication with its own literals, sharing **no code or constants** with the compiler (import-graph guard enforces it) |
| Counterexample sweep | **built** | `#counterexamples` — exhaustive sweep, per-row evidence, CSV export |
| Server + ledger + census cache | **running** | fastify + better-sqlite3 on `:19600`, SHA-256 hash chain re-verified on every health check |
| Web UI | **running** | Mandate design language, chip-lab dark scheme, 7 hash-routed pages, deep-linked receipts |

Gate claims render from `evidence/gates.json` — the artifact each gate run writes — not from static text.

## The rule (registry entry `BISP-KAFAALAT-V2`)

```
eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37))
           ∧ ¬govtEmployee ∧ ¬govtEmployeeSpouse ∧ ¬largeLandholder
```

- **Source (published):** BISP Benazir Kafaalat — NSER PMT cut-off 32; relaxed to 37 where the household contains a differently abled person; excluded: government employee, spouse of a government employee, large landholder.
- **Pins (11, LSB-first into `eval()`):** `pmt[0..6]` little-endian 7-bit field, `disabledMember(7)`, `govtEmployee(8)`, `govtEmployeeSpouse(9)`, `largeLandholder(10)`
- **Valid space:** 101 × 2⁴ = 1,616 vectors (PMT > 100 is rejected at validation, never packed)
- **Compiled:** 46 NAND gates, 322 bytes
- **Not published:** the PMT scoring formula itself. This freezes the eligibility test, not the score computation — see the Registry page disclosures.

## Verification framing (the honest part)

Three distinct claims, never conflated:

1. **Engine attestation** — the local evaluator is byte-equivalent to X Layer's own `eval()` across 19 live circuits. This is the verification that exists today and it is proven, not asserted.
2. **Chain liveness** — every receipt carries a pinned `eval()` probe against OrderGuard circuit #18 (19-in/1-out, so the vector is never truncated). A liveness probe is not rule corroboration.
3. **Corroboration** — only exists once the BISP circuit is taped out (`REGISTRY.circuit.status = 'live'`): the real circuit is evaluated on-chain, outputs are compared bit-for-bit, and the decision is **WITHHELD** on disagreement (FR-04). That path is implemented and dormant until tape-out.

Tape-out (~0.006 OKB) is deferred until a wallet is provisioned (FR-13). The compiled netlist bytes and their SHA-256 are published on the Registry page; anyone can decode and re-run them today.

## Run it

```bash
npm install
npm run gates         # all five gates, live chain (~3 min; writes evidence/gates.json)
npm run bisp          # compiler sweep vs the independent description (instant)
npm run build:web     # build the UI
npm run seed          # cold start: sweep + 12 determinations + census (best-effort online)
npm start             # serve api + ui on http://127.0.0.1:19600
```

Environment: copy `.env.example` to `.env` — `PORT` (19600), `HOST` (`127.0.0.1`; `0.0.0.0` only behind a reverse proxy on a VPS), `X_LAYER_RPC` (secondary provider override), `RATE_LIMIT_PER_MIN`.

If the RPC is down, `/api/health` serves the last good snapshot flagged **UNVERIFIED AGAINST LIVE CHAIN** (banner in the UI) — an outage degrades to honesty, not a blank app.

## Pages

| Route | What it does |
|---|---|
| `#home` | pitch, live stats, artifact-driven gate pills |
| `#verify` | determination + receipt: permalink, copyable hashes, attestation + liveness cards |
| `#receipt/DET-n-hash` | **shareable receipt permalink** — re-runs the stored vector live (recompute, never read back) |
| `#census` | processor census: scan (batched, capped), netlist hex, decoded gate list |
| `#ledger` | hash-chained evidence, walkable: expand an entry, copy hashes, jump to prev/next, OKLink |
| `#stack` | live chain state, drift detection vs frozen baseline, gate artifact |
| `#registry` | rule + citation, pin table, frozen bytes, disclosures (FR-14) |
| `#counterexamples` | exhaustive sweep vs the published description, CSV export |

## Layout

```
src/
  chain/        client.ts (viem, dual-endpoint fallback) · abi.ts · pinnedCall.ts (EIP-1898 + reorg-safe fallback)
  engine/       netlist.ts — decode / encode / local eval (NAND·LATCH·REF, u24 big-endian)
  description/  bisp.ts — THE PUBLISHED RULE, independent of the compiler (FR-07/C2)
  rule/         pack.ts (LSB-first packing) · bisp.ts (NAND compiler)
  verify/       day1 · day2 · differential · bisp · description-isolation · gates-artifact
  server/       index.ts · verify.ts (determination engine) · ledger.ts · sweep.ts · census.ts · seed.ts · db.ts
web/            React + Vite + Tailwind — 7 pages, deep-linked, chip-lab dark
evidence/       gates.json — the gate-run artifact the UI renders
```

## Deploy (VPS)

```bash
npm ci && npm run build:web && npm run seed
HOST=0.0.0.0 PORT=19600 npm start   # behind nginx/caddy with TLS
```

## Sources the build stands on

- [tapemkt NETLIST-FORMAT.md](https://github.com/xm1319/tapemkt) — reverse-engineered netlist spec, verified against OrderGuard on mainnet
- [viem](https://viem.sh/docs/actions/public/call) — native EIP-1898 (`blockHash` + `requireCanonical`) support
- [EIP-1898](https://eips.ethereum.org/EIPS/eip-1898) — pinned reads
- [X Layer RPC docs](https://web3.okx.com/onchainos/dev-docs/xlayer/developer/rpc-endpoints/rpc-endpoints) — endpoints + 100 req/s/IP limit
- [BISP](https://www.bisp.gov.pk/) — Kafaalat eligibility cut-offs (32; 37 with a differently abled member)
