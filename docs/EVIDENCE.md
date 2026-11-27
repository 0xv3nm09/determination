# Evidence

Every claim this project makes, and the command that re-establishes it. Nothing here asks to be taken on trust.

Run everything: `npm run gates` (six gates, against live X Layer mainnet) and `npm test` (179 tests, no network).

## The gates

Each gate writes its outcome, its counts and the block hash it read at into `evidence/gates.json`, which the app serves at `/api/gates` and renders on the Stack page. A claim with no gate behind it is not made.

| Gate | Command | What it establishes | Recorded |
|---|---|---|---|
| `day1` | `npm run day1` | Connected to X Layer (chain 196); the TapeOut factory ABI decodes; OrderGuard is a registered processor; a negative control returns false; the factory reports `isSealed()` false | block hash, `cpuCount`, `chainId` |
| `day2` | `npm run day2` | The processor ABI is right: `eval()` reproduces a documented truth table 4/4; EIP-1898 pinned reads work; a missing circuit reverts with `no circuit` | block hash, `nextId` |
| `description-isolation` | part of `npm run gates` | `src/description/**` imports nothing from `src/rule/**` or `src/engine/**`, in either direction, and still carries its cut-offs as in-file literals | file count |
| `bisp` | `npm run bisp` | The compiled netlist agrees with the independently written published description on all 1,616 valid vectors, for every registry version | agree / disagree, gates, bytes |
| `differential` | `npm run differential` | Our decoder, encoder and evaluator against the chain's own `eval()`: 25 of 25 combinational circuits on OrderGuard match on every swept vector, up to 33 inputs and 119 gates; decode → encode round-trips byte-exact; 4 latch circuits round-trip only | block hash, pass / round-trip-only / fail |
| `chain-sweep` | part of `npm run gates` | A whole input space pinned to one block: all 256 vectors of an 8-input circuit evaluated by `eval()` at a single block hash, every answer equal to the local engine | block hash, vectors |

## The rehearsals

The flows that spend OKB are rehearsed end to end against the real contracts on a local fork of mainnet, so the code path that would run on mainnet is the code path that was exercised.

| Rehearsal | Command | Covers | Evidence file |
|---|---|---|---|
| Tape-out | `npm run tapeout:rehearse --all` | Mint, tape out, read the bytes back and require byte equality, then evaluate all 1,616 vectors on chain — for all six versions | `evidence/tapeout-rehearsal.json`, `evidence/circuit-rehearsal.json` |
| Ledger anchor | `npm run anchor:rehearse` | Deploy `LedgerAnchor`, anchor a root, read it back, and attempt to break it — including a non-increasing sequence | `evidence/anchor-rehearsal.json`, `evidence/anchor-rehearsal-run.json` |
| Unsigned plan | `npm run tapeout:plan` | The exact unsigned transaction, with fees read live from the processor, stopping at the authorisation boundary | `evidence/tapeout-plan.json` |

A rehearsal is strong evidence that a flow works. **It is not a circuit on X Layer mainnet, and nothing in the app says otherwise** — a fork record carries `mode: 'rehearsal-fork'` and the registry refuses to load it as live.

## Claims you can check without us

| Claim | How to check it yourself |
|---|---|
| The rule's bytes are what we say | Read `netlist(circuitId)` from the processor and SHA-256 the bytes. The Registry page shows the hash and the block hash it was read at |
| A determination is reproducible | Open any receipt; it prints the exact `eth_call`. Run it against any X Layer node — `eval()` is a free read, no wallet needed |
| The sweep is exhaustive, not sampled | `GET /api/counterexamples.csv` exports every row of the valid space, uncapped |
| The ledger has not been edited | `GET /api/ledger` recomputes the whole SHA-256 chain on every request and reports where it breaks if it does |
| The cut-offs are BISP's | The Registry page links the three BISP pages we read on 2026-11-26 and quotes them verbatim |
| The three exclusions are not BISP's | Open those same pages and search them. Our citation quotes only what we found |
| The exclusions decide most outcomes | The Drift page lists all 497 affected profiles, exportable as CSV |

## Where the numbers come from

| Number | Meaning | Source |
|---|---|---|
| 1,616 | Valid household profiles (101 PMT scores × 2⁴ flags) | `src/rule/space.ts`; PMT 101–127 is rejected at validation, never packed |
| 46 / 322 | NAND gates and netlist bytes of the main entry | `compileBisp()`, pinned in `test/rules.test.ts` |
| 568 / 71 / 497 | Eligible under the published cut-offs alone / under the main entry / the difference | computed exhaustively; asserted in `test/rules.test.ts` |
| 87.5% | 497 as a share of 568 | same test |
| 25 of 25 | Combinational circuits where our engine matches `eval()` | `differential` gate |
| 179 | Tests | `npm test` |
| 6 | Gates passing against mainnet | `evidence/gates.json` |
