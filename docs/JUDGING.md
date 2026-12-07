# For judges — every claim, and where to check it

Five criteria, no published weights. This maps each to what the project actually
has, and to the thing you can open or run to check it. Nothing below is asserted
without somewhere to verify it.

**The fastest route, if you have 60 seconds:** open the standalone verifier —
served live by the demo at `/verifier`, or straight from this repository as
`verifier/index.html` — no server, no install. It carries the rule's netlist bytes,
evaluates them in your browser gate by gate, and calls X Layer's `eval()` itself.

---

## The finding, first

The registry's main entry encodes the BISP Kafaalat household eligibility test.
Its two PMT cut-offs are BISP's, verbatim. The three exclusions it also applies —
government employee, spouse of one, large landholder — **were not found in BISP's
published pages**.

| | Eligible, of the 1,616 valid household profiles |
|---|---|
| The published cut-offs alone | **568** |
| The rule as implemented | **71** |
| Decided by the three unsourced exclusions | **497 — 87.5% of everyone the published cut-offs admit** |

Both versions are compiled circuits in the registry. The Drift page lists all 497
profiles individually and exports them as CSV. That is the whole argument: not
that the rule is wrong, but that the part that is not published decides seven
eighths of it, and until now nobody could measure that.

---

## 1 · User value and commercial potential

| Claim | Check it |
|---|---|
| The programme pays about 9 million families; a rejection today cannot be recomputed by the person it is about | `#home`, the problem section |
| A decision is 46 NAND gates over 11 bits, openable by anyone with no account | `#verify` → run a profile → expand the gate trace |
| The 497-profile finding is a measurement, not a claim | `#drift` → the published cut-offs vs the main entry → CSV |
| Free public read, paid determinations and audit trail for institutions | `#home`, "who this is for" |

**Who pays and why.** The public side — reading the rule, checking a decision, the standalone verifier — is free forever, because free verifiability is what makes the registry credible. The paying side is the institution issuing the determinations: per determination or per seat, for issuing against a frozen rule, for the audit trail that proves which rule applied on the day, and for the evidence pack when a decision is appealed. Appeals do not stop, and proving which rule applied to a decision made eighteen months ago is worth far more than recording it ever cost. On the roadmap, not built: paid pre-deployment rule stress-testing — sweeping a rule's whole input space for cases that contradict its own published description before it ships.

## 2 · Innovation

| Claim | Check it |
|---|---|
| The rule's input space is small enough to verify **exhaustively** — all 1,616 profiles, three ways | `#counterexamples` → run the sweep → CSV |
| The circuit is checked against the publication written out **independently**, sharing no code or constants, enforced by an import-graph guard in both directions | `npm run bisp`, `npm run gates`, `src/description/bisp.ts` |
| Policy drift is computed exactly, not estimated: the precise set of households that cross the line between any two rule versions | `#drift` → pick any two versions |
| The gate trace comes from the run that **decides**, not a second evaluator, and marks the first gate that reads an unsourced pin | `#verify` → gate-level evaluation |
| A frozen circuit keeps an old rule runnable forever, so "who was eligible under the old cut-off" stays answerable | `docs/ARCHITECTURE.md` |

## 3 · Ecosystem integration

| What is used | How | Check it |
|---|---|---|
| TapeOut **circuits** | The rule is compiled to a pure NAND netlist in TapeOut's own encoding and taped out on a TapeOut processor | `#registry` → decode the netlist |
| TapeOut `eval()` | Free `eth_call`. The entire technical foundation: a decision costs nothing to re-run, forever, for anyone | `#verify` → Reproduce this yourself |
| TapeOut **processor + factory** reads | Circuit census, `nextId`, `cpuCount`, `isCPU`, and an EIP-1967 beacon-slot watch on the processor's implementation against a frozen baseline | `#census`, `#stack` |
| **X Layer** pinned reads | EIP-1898 `blockHash` + `requireCanonical`, with a documented fallback that re-checks the hash and throws on a reorg rather than answering wrongly | `src/chain/pinnedCall.ts` |
| TapeOut **REF** composition | The main entry can be built as a circuit that literally **contains** the published rule as a sub-circuit, with the three exclusions bolted on in the netlist bytes — so the finding is structural on chain, not computed by us | `src/rule/compose.ts` |
| An **on-chain anchor and attestations** | `LedgerAnchor` puts the ledger's head hash on X Layer, and attests the sweep, the drift set and the gate runs as event-only records with recomputable roots | `contracts/LedgerAnchor.sol`, `#ledger` |
| **DeWEB-ready** | `verifier/index.html` makes no request to any host but the RPC, so it can be served from a circuit's container on TapeOut DeWEB as well as from any static host | `npm run build:verifier` |

**Stated plainly:** this goes deep on circuits rather than broad across the
ecosystem. It does not use FabX, TapeCode, TapeKit or TapeSend. The event page
says no specific tool is required; depth in one capability is the deliberate
choice, and the verifier page is the piece that is ready for DeWEB.

## 4 · Product readiness and UX

| Claim | Check it |
|---|---|
| Runs in 60 seconds from a clean clone, with every page populated before you click | `npm install && npm run seed && npm run build:web && npm start` |
| 215 tests, no network required; six verification gates that run against **live mainnet** | `npm test`, `npm run gates` |
| Works with the chain unreachable, and says so instead of degrading silently | start it with no network — the banner is the product working correctly |
| Every row is a shareable permalink, and opening one **recomputes** the record rather than issuing a new determination | any receipt → copy permalink → open it again |
| Every hash, address and command can be copied in full, including without HTTPS | any receipt |
| The ledger is recomputed in full on demand, not read from a stored flag | `#ledger` → verify now · `/api/ledger/verify?force=1` |
| Keyboard-operable, labelled navigation, honest empty and error states, no blank page on a render fault | tab through it; `#census` rows respond to Enter |

## 5 · Demo video

Three minutes, built around the 497-profile finding, with the reproducing
`eth_call` run in a terminal beside the browser. Script: §2 of the submission pack.

---

## What this project does NOT claim

Kept here deliberately. Every one of these is checkable, and the product's whole
argument is that it can be checked.

- **The three exclusions are not sourced.** Said on every page that shows the rule, measured at 497 profiles, and the comparison version is in the registry so you can see the gap yourself.
- **BISP's PMT scoring formula is not published.** This freezes the eligibility *test*, not the score that feeds it — which is where accountability should reach next.
- **BISP relaxes the cut-off for transgender applicants. That is not modelled.** There is no pin for it, and the Registry page says so.
- **The differential gate does not sweep composed circuits.** A netlist that REFs a sub-circuit is outside this evaluator — it flattens nothing — so those circuits are counted and printed as `REF-SKIP`, never as agreement. Anyone can tape a composed circuit onto OrderGuard, so this number can grow without anything in this project changing.
- **The differential gate sweeps a capped vector set per circuit** — exhaustive at ≤ 8 inputs, and for wider circuits 256 enumerated plus 64 seeded full-width random vectors. "Every swept vector" means exactly that, not every possible vector.
- **A fork rehearsal is not mainnet.** Everything labelled rehearsal ran against a local fork with real contract code. It is strong evidence the flow works; it is not a circuit on mainnet, and the registry refuses to load rehearsal records as live.
- **TapeOut is third-party, unaudited infrastructure.** Processors are beacon proxies whose implementation the owner can swap; the netlist format is community-reverse-engineered. Both are watched rather than assumed — see `#stack` and the differential gate.
- **`determination.db` is not an institutional system of record.** It is this build's evidence store.

## The documents

| | |
|---|---|
| [`README.md`](../README.md) | What it is, the finding, and the 60-second run path |
| [`SYSTEM_CARD.md`](../SYSTEM_CARD.md) | What the system decides, what it can never do, and how that is enforced |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Modules, data flow, and where the trust boundaries are |
| [`EVIDENCE.md`](EVIDENCE.md) | Every artifact in `evidence/`, and what each one proves |
| [`RESULTS.md`](RESULTS.md) | The numbers, and how each was produced |
| [`TAPEOUT.md`](TAPEOUT.md) | The netlist encoding, and the tape-out and anchor flows |
| [`FEEDBACK.md`](FEEDBACK.md) | What we found out about TapeOut that is documented nowhere, including the EIP-7702 mint trap |
| [`DEPLOY.md`](DEPLOY.md) | Four ways to run it, including offline and on a fork |
| [`DIAGRAMS.md`](DIAGRAMS.md) | The flows, drawn |
