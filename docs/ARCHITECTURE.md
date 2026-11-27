# Architecture

Read from the real import graph, not from intent. Every module named here exists; every boundary
described is enforced by a test or a guard.

## The decision path, in full

```
applicant vector
  -> validate()                     src/server/verify.ts   reject outside the declared pin range
  -> packBisp()                     src/rule/pack.ts       11 bits, LSB first, fixed pin order
  -> evalCombinational()            src/engine/netlist.ts  the compiled netlist, gate by gate
  -> decision bit
  -> describe() cross-check         src/description/       the publication, independently written
  -> pinned eval() corroboration    src/chain/             free eth_call at a block hash
  -> ledger append + record         src/server/ledger.ts
  -> receipt                        #receipt/DET-n-hash
```

**There is no model in that path.** No branch of it calls an inference API, and nothing in the
repository does.

## Zones

| Zone | Owns | Contains |
|---|---|---|
| 1 · Applicant and public | nothing — no wallet, no account, no sign-in | the web app: registry, rule, verify, receipt, sweep, drift, census, ledger, stack |
| 2 · Determination service | the facts, the gate, the records | `src/server` (app, verify, sweep, drift, census, ledger, anchor, seed), `src/engine`, `src/rule`, `src/description`, `src/registry` |
| 3 · X Layer mainnet, chain 196 | the rule, and the public re-run path | TapeOut factory, processor, circuit NFTs, circuit beacon, the anchor contract when deployed |
| 4 · Institution | applicant data | synthetic in this build |

Applicant inputs cross from zone 4 into zone 2 and **stop there**. The only thing that reaches zone 3
is a packed input vector inside an `eth_call` — not a transaction, no trace.

## Who owns what

| Owner | Responsibility |
|---|---|
| Deterministic code | Encoding, evaluation, the verdict, the record, byte comparison, sweeps, drift |
| X Layer via `eval()` | Independent corroboration, and the public's free re-run path |
| Nothing | Natural-language generation. Every string in the product is written by hand |

The chain supplies three things local code cannot: the rule's bytes are immutable and public,
evaluation is permissionless so an applicant needs nobody's cooperation, and a result is reproducible
by a third party years later from a block hash. Those three are the whole reason to be on chain.

## Module boundaries, enforced

| Module | Must not import | Enforced by |
|---|---|---|
| `src/description/**` | `src/rule/**`, `src/engine/**` — in either direction | `src/verify/description-isolation.ts`, a gate, and `test/description-isolation.test.ts` |
| `src/engine/netlist.ts` | anything network-related | pure functions over bytes; no RPC import |
| `src/server/**` (request paths) | any signing library | no signing dependency in the server tree; `test/guards.test.ts` |
| `src/tapeout`, `src/anchor` | — | the only code that can broadcast; never imported by the server |

The description guard is the load-bearing one. A sweep that compares a compiler against a checker
written from the same constants proves nothing; this project shipped that exact defect once, and the
guard is why it cannot recur.

## The registry: rules as data

`src/registry/rules.ts` holds one family with six versions. A version is data — thresholds,
exclusions, label, citation — and compiles to its own frozen netlist with pinned bytes and SHA-256.
Adding a version is an entry in an array.

- Exactly one version may be `PUBLISHED`, and it must carry a citation.
- Every other version is `HYPOTHETICAL` and must carry none.
- `registryIntegrity()` asserts both, and cross-checks the published cut-offs against three
  independent sources: the registry entry, the literals in `src/description`, and the compiler default.
- A live circuit is honoured only for a `mainnet` record on chain 196 whose recorded SHA-256 equals
  the bytes actually compiled. A withdrawn record returns the rule to `compiled`.

## The refusal contract

| Condition | Behaviour |
|---|---|
| On-chain netlist bytes differ from the frozen SHA-256 | **Refuse the determination.** No verdict, no record. Disclose both hashes |
| Local and on-chain evaluation disagree | **Withhold the verdict** from the applicant; record the discrepancy |
| Chain unreachable | Report corroboration unavailable. Never present an unverified result as verified |
| Beacon implementation changed since freezing | Surface as drift on the registry and affected receipts |
| Input outside the declared pin range | Reject at validation, before anything is packed |

## Swap seams

| Seam | Today | Swappable to |
|---|---|---|
| Storage | SQLite (`src/server/db.ts`) | Postgres — the ledger is append-only and hash-chained, not relational |
| RPC | two public X Layer endpoints with failover and a read-through cache | any node; `X_LAYER_RPC` overrides the primary |
| Rule source | `src/registry/rules.ts` | more families; the sweep, drift and verify paths are already rule-agnostic |
| Ledger integrity | full recompute, O(n) | on-chain root anchoring, built and rehearsed in `src/anchor` |
