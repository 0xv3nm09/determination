<p align="center">
  <img src="docs/media/determination-banner.png" width="100%" alt="Determination banner. On a near-black circuit-grid field, a two-line headline reads “The cut-offs are published. The exclusions are not.”, the second line in amber. Beneath it: BISP Kafaalat pays about 9 million families, and whether a household qualifies is 46 NAND gates over 11 bits, compiled to hardware on X Layer so the rule can be re-run by anyone, free, forever. A bordered card prints the main entry exactly as compiled — eligible = (pmt ≤ 32 ∨ (disabledMember ∧ pmt ≤ 37)) ∧ ¬govtEmployee ∧ ¬govtEmployeeSpouse ∧ ¬largeLandholder — with 46 NAND, 322 bytes and the netlist SHA-256. To its right a grid of 1,616 small squares shows every household profile in the space, 101 PMT scores across by 16 flag combinations down: bright cyan for the 71 eligible as implemented, green for the 497 removed by the unsourced exclusions, dark for the 1,048 ineligible either way. An amber-bordered note records that widening the published cut-off from 32 to 35 moves 3 households while the three criteria that were never published move 497 — and only ever outward: 497 lose, 0 gain. A six-column stat strip closes it: 1,616 profiles in the space, 568 admitted by the published cut-offs, 71 as implemented, 497 decided by the unsourced, 0 counterexamples against an independent reference, and 6 of 6 gates passing on mainnet.">
</p>

<p align="center">
  <img alt="TapeOut on X Layer" src="https://img.shields.io/badge/TapeOut-X%20Layer%20%C2%B7%20chain%20196-00d1b2?style=flat-square&labelColor=0b1116">
  <img alt="the main entry is 46 NAND gates in 322 bytes" src="https://img.shields.io/badge/main%20entry-46%20NAND%20%C2%B7%20322%20B-7cf2a0?style=flat-square&labelColor=0b1116">
  <img alt="six of six gates pass" src="https://img.shields.io/badge/gates-6%2F6%20pass-7cf2a0?style=flat-square&labelColor=0b1116">
  <img alt="215 of 215 tests pass across 22 files" src="https://img.shields.io/badge/tests-215%2F215-7cf2a0?style=flat-square&labelColor=0b1116">
  <img alt="the three unsourced exclusions decide 497 of 568 profiles" src="https://img.shields.io/badge/the%20finding-497%20of%20568-ffc53d?style=flat-square&labelColor=0b1116">
  <img alt="eval is a free read, requiring no wallet" src="https://img.shields.io/badge/eval()-a%20free%20read-00d1b2?style=flat-square&labelColor=0b1116">
  <img alt="MIT licensed" src="https://img.shields.io/badge/licence-MIT-8a93a6?style=flat-square&labelColor=0b1116">
</p>

# Determination

**The rule is hardware.** A published eligibility rule, compiled to pure NAND gates for TapeOut on X Layer (OKX) — with the engine that runs it proven byte-identical to the chain's own `eval()`, every decision pinned to a block hash, and every decision written to a hash-chained ledger anyone can recompute.

Built for the OKX Challenge / TapeOut track. Read-only: the server never signs and never spends. `eval()` on a TapeOut processor is a free read, and that is the entire technical foundation.

**Live on X Layer mainnet (chain 196)** — [Open the app ↗](https://determination.139-84-166-142.sslip.io) · [Verify it with no server ↗](https://0xv3nm09.github.io/determination/) (GitHub Pages — talks to the RPC only) · [replay any decision yourself ↗](https://www.oklink.com/xlayer/address/0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355) (every `eval()` is a free read)

| | |
|---|---|
| **Main entry** | **circuit #49** — `BISP-KAFAALAT-V2`, 46 NAND · 322 B — [tape-out tx ↗](https://www.oklink.com/xlayer/tx/0x6287a5654a54d8953c09f3d0d122f8e01cf33a6c806cc7c5e2990153fa813fa9) |
| **Published cut-offs** | **circuit #48** — 37 NAND · 259 B — [tape-out tx ↗](https://www.oklink.com/xlayer/tx/0xeb72647e61c11d787222ac9a1d25760cf48d42aad7aec5aa852b4cd479fdaec3) |
| **Processor** | OrderGuard [`0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`](https://www.oklink.com/xlayer/address/0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355) |
| **Ledger anchor** | [`0x99913085b21690948a318e332cd0a68dd762dae3`](https://www.oklink.com/xlayer/address/0x99913085b21690948a318e332cd0a68dd762dae3) — head anchored, seven findings attested |

## What it does, in five points

1. **Freezes a real government rule as hardware.** The BISP Kafaalat household eligibility test — the rule behind cash transfers to about 9 million families — compiled to 46 pure NAND gates and **live on X Layer mainnet** (OrderGuard circuit #49; the published cut-offs alone are #48). → [docs/TAPEOUT.md](docs/TAPEOUT.md)
2. **Anyone can recompute any decision, free, forever.** `eval()` on a TapeOut processor is a read — no wallet, no gas, no trust in this server. The [standalone verifier](https://0xv3nm09.github.io/determination/) replays the rule in your browser and calls the chain directly; every receipt prints the exact replay commands. → [docs/DEPLOY.md](docs/DEPLOY.md)
3. **The headline finding, measured exactly.** The published cut-offs admit 568 of the 1,616 possible household profiles; the rule as implemented admits 71 — **497 households, 87.5% of everyone the published rule lets in, are decided by three criteria that appear nowhere in BISP's publication.** Not an estimate: every affected profile is listed. → [docs/RESULTS.md](docs/RESULTS.md) · the Drift page
4. **Verification is exhaustive and three-way.** All 1,616 profiles are checked against the compiled netlist, against an independently written reading of the publication (enforced by an import-graph guard), and against X Layer's own `eval()` — zero disagreements, with the whole sweep pinned to one block. Six gates, each recording the block it read. → [docs/EVIDENCE.md](docs/EVIDENCE.md)
5. **Every decision stays accountable, and the limits stay visible.** Receipts are pinned by block hash and written to a hash-chained ledger whose head is anchored on chain (contract + six attested findings); the unsourced exclusions are declared on every screen, and what the project does not claim is written down as plainly as what it does. → [SYSTEM_CARD.md](SYSTEM_CARD.md)

**Where to go deeper** — judges' 60-second route and the claim-to-evidence map: [docs/JUDGING.md](docs/JUDGING.md) · all findings and their status: [docs/RESULTS.md](docs/RESULTS.md) · how to run it: [docs/DEPLOY.md](docs/DEPLOY.md) · architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · diagrams: [docs/DIAGRAMS.md](docs/DIAGRAMS.md)

---

<p align="center">
  <img src="docs/media/determination-technical-poster.png" width="100%" alt="Technical poster. Header: DETERMINATION — The rule is hardware, and anyone can re-run it — LIVE · X LAYER MAINNET · 196 — TAPEOUT CIRCUITS #49 + #48 · ORDERGUARD · PINNED EVAL(). Headline: “46 NAND gates decide. Anyone can re-run them.” with stat cards: 497 set by 3 exclusions not in the published pages, 568 admitted by the published cut-offs, 71 admitted by the rule as implemented, 1,616 of 1,616 cases agree three ways, 39 on-chain circuits match eval(), 215 tests pass with 6/6 mainnet gates. Section 01, one decision in run order: applicant 11 input bits — netlist 46 NAND · 322 bytes, frozen byte-for-byte — tape-out circuit #49 live on OrderGuard chain 196 with #48 as cut-offs only — eval() a free pinned read, no wallet, no gas, reorg throws — receipt and ledger: gate-by-gate trace, SHA-256 hash chain, head anchored on chain. Section 02, mainnet proof: both circuit IDs with their tape-out transactions, the OrderGuard processor address, the ledger anchor contract with six findings attested. Section 03, the five criteria in one line each. Section 04, who and model: free to read, paid to issue — applicants checking a decision, auditors and oversight bodies, benefit, grant and aid programmes. Sources: evidence/circuit-live.json, evidence/gates.json, evidence/tests.json, docs/JUDGING.md; try it at determination.139-84-166-142.sslip.io and github.com/0xv3nm09/determination.">
</p>

---

## What it looks like

The real application — every figure on screen is live from the API, the gate artifact or the registry; nothing is typed in. A public deployment runs for the whole judging window, and the standalone verifier (`verifier/index.html`, also served at `/verifier` by the deployment) needs neither this server nor any server.

| | |
|---|---|
| <img src="docs/media/ui-drift.png?v=3" width="480" alt="Drift — the finding. Policy drift computed exactly: from the main entry to the published cut-offs alone, gain eligibility 497 of 1,616 profiles, lose 0, unchanged 1,119. The explainer sentence names the rule — BISP Kafaalat, the published cut-offs (32; 37 with a differently abled member) plus three exclusions from the build guide — and states that both versions are compiled circuits, each checked against its own reference on every vector before it is used here, and that the what-if is not BISP policy. Below: PROFILES THAT CROSS THE LINE — 497, the table listing every moved household with GAINED pills, PMT score, disabled flag, packed bytes and copy buttons, and buttons for the CSV, “Prove each one on chain”, and “Pin this finding to the ledger”."> | <img src="docs/media/ui-verify-receipt.png?v=3" width="480" alt="Verify, a determination corroborated by the live circuit. Left: applicant vector, PMT slider, four flag toggles, packed input 0x1800, boundary presets. Receipt: “Corroborated on X Layer”, ELIGIBLE, “LIVE ON X LAYER”, DET-26-0770e306 with permalink at block 77,899,902, 46 gates, 322 bytes. Cards: FR-02 byte-check verified — the bytes on chain are this rule, netlist sha-256 35f8dc52…; FR-04 · the circuit, evaluated on chain — OrderGuard 0x57F3…a355, circuit #49, eval() output 0x01, matches local engine: verified; pinned read with requireCanonical true and an OKLink link; ledger position #26 covering #25; the rule that decided; and “Reproduce this yourself” — the full eval(uint256,bytes) calldata with the block hash, plus the exact replay commands, and a gate-level evaluation expander for all 46 NAND gates."> |
| <img src="docs/media/ui-sweep-trace.png?v=3" width="480" alt="Sweep, three legs on mainnet. Header: 1,616/1,616 vectors agree — across the compiled netlist, the independent description and X Layer mainnet itself — every vector pinned at block 77,896,557. Three tiles: netlist = description 1,616/1,616; circuit answered on chain 1,616/1,616, 0 unanswered — RPC weather, not evidence; chain = local engine 1,616/1,616 — “the strongest claim: X Layer's own eval() agrees with this machine”. The sourcing banner carries the finding — 568 admitted by the cut-offs alone, 71 under the entry, 497 decided by the unsourced — and the evidence table shows all 1,616 rows with green ELIGIBLE/AGREE cells in the on-chain column, sweep #7, 46 gates."> | <img src="docs/media/ui-ledger-walk.png?v=3" width="480" alt="Ledger. Chain intact — 27 entries, INTACT. Anchored on X Layer: #20 is anchored — the root on chain equals the head recomputed here — with the contract on OKLink, and an honest note that 7 entries are newer than the last anchor, real but not yet timestamped. Findings attested on X Layer — 7 on chain: the policy-drift set, the gate runs and the exhaustive sweep, each with its versioned root, a copy button and a tx link to OKLink. At the bottom, entries #27 and #26: determinations, NOT ELIGIBLE and ELIGIBLE, pmt=24, block 77899905, both corroborated on chain."> |

---

## Live on X Layer mainnet

Both rules are taped out. The rule is hardware, and you can run it yourself without this repository,
without a wallet and without asking us — `eval()` is a free read.

| | Circuit ID | Rule | Size |
|---|---|---|---|
| **Main entry** | **49** | `BISP-KAFAALAT-V2` | 46 NAND · 322 bytes |
| **Published cut-offs only** | **48** | `BISP-KAFAALAT-V2-CUTONLY` | 37 NAND · 259 bytes |

- **Processor contract (OrderGuard):** `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`
- **Ledger anchor contract:** `0x99913085b21690948a318e332cd0a68dd762dae3` — the ledger's head hash is anchored on chain and matches the head recomputed here, and seven findings are attested on the same contract: the exhaustive sweep, the policy-drift set and the gate runs, each a versioned SHA-256 root recomputable from the exported artifacts ([OKLink](https://www.oklink.com/xlayer/address/0x99913085b21690948a318e332cd0a68dd762dae3))
- Tape-out transactions: [main](https://www.oklink.com/xlayer/tx/0x6287a5654a54d8953c09f3d0d122f8e01cf33a6c806cc7c5e2990153fa813fa9) · [cut-offs only](https://www.oklink.com/xlayer/tx/0xeb72647e61c11d787222ac9a1d25760cf48d42aad7aec5aa852b4cd479fdaec3)
- Check it without us: the **standalone verifier** at **https://0xv3nm09.github.io/determination/** (GitHub Pages — one self-contained file that talks to no host but the RPC), or at `/verifier` on the [live deployment](https://determination.139-84-166-142.sslip.io)

Each circuit was read back from chain **byte-identical** to the compiled netlist, then evaluated on
chain across **all 1,616 valid profiles — 1,616 of 1,616 agreeing** with the local engine, 0
unanswered. Full record in [`docs/TAPEOUT.md`](docs/TAPEOUT.md), raw in
[`evidence/circuit-live.json`](evidence/circuit-live.json).

Because they are live, the three-way sweep runs on **three** legs rather than two: the compiled
netlist, the independently written reading of the publication, and X Layer's own `eval()`. The four
remaining what-if versions stay `compiled` on purpose — they exist to measure drift, and taping them
out would add nothing the frozen bytes and published SHA-256 do not already give.

---

## Read this first: where the rule stands against the publication

The registry's main entry encodes the BISP Kafaalat household eligibility test. BISP's own pages were read directly on 2026-11-26 (the [Kafaalat programme page](https://bisp.gov.pk/Detail/YTgzNjkxM2YtN2ViMC00MjA5LWI0MDMtNzM4ZWJmMGVlNzc5), the [NSER page](https://bisp.gov.pk/Detail/Y2M0MjU2MDctYzE3My00YTNkLWFlODctMWNmNDM0ODhjZGFj), and the [Kifaalat guide, 2022](https://www.bisp.gov.pk/SiteImage/Misc/files/KifalatEngUrdu_2022.pdf)). This is what they establish — and the app says the same thing on every page that shows the rule.

| Part of the entry | Status |
|---|---|
| Cut-off 32; 37 with a differently abled member | **BISP's, verbatim**: *"The current PMT cut-off score of 32 was approved by the BISP Board in its 52nd meeting held on 23rd September, 2021."* … *"for families with a differently abled person, the PMT cut-off score is set at 37 for eligibility."* |
| Exclusions: government employee, spouse of a government employee, large landholder | **Not found in the publication.** They come from the build guide. BISP refers to a "profiling" step (*"cleared from profiling"*) without publishing what it contains |
| Relaxation of the cut-off for transgender applicants | **In the publication, not modelled** — the entry has no pin for it |

The size of that gap is a number, not a worry:

| | Eligible, of 1,616 valid profiles |
|---|---|
| The published cut-offs alone | **568** |
| The main entry (cut-offs + the three exclusions) | **71** |
| Decided by the three unsourced exclusions | **497 — 87.5% of everyone the published cut-offs admit** |

Both versions are **live on X Layer mainnet** (circuits #49 and #48 above). The main entry is the registry's published rule and the cut-offs-only version runs beside it as the comparison — exactly what the registry publishes is exactly what is on chain. If the exclusions ever do surface in a BISP document, the citation belongs in `src/description/bisp.ts`.

### Every version, in numbers

All six registry versions are compiled circuits with frozen bytes; eligible counts are evaluated over the full 1,616-profile input space, never sampled. The two live ones are on chain; the four what-ifs stay compiled by choice — they exist to measure drift.

| Rule | Cut-offs | Change | Gates | Bytes | Eligible |
|---|---|---|---|---|---|
| `BISP-KAFAALAT-V2` — **live, #49** | 32 / 37 | published cut-offs + three exclusions | 46 | 322 | **71** |
| `…-CUTONLY` — **live, #48** | 32 / 37 | published cut-offs alone | 37 | 259 | **568** |
| `…-C30` | 30 / 37 | standard cut-off tightened to 30 | 43 | 301 | 69 |
| `…-C35` | 35 / 37 | standard cut-off widened to 35 | 40 | 280 | 74 |
| `…-NOPWD` | 32 for all | PWD relaxation removed | 27 | 189 | 66 |
| `…-PWD40` | 32 / 40 | PWD cut-off widened to 40 | 49 | 343 | 74 |

### What moves when the rule moves

| Change | Households that move, of 1,616 |
|---|---|
| Remove the three unsourced exclusions | **497** |
| Remove the PWD relaxation | 5 |
| Widen the standard cut-off 32 → 35 | 3 |
| Widen the PWD cut-off 37 → 40 | 3 |
| Tighten 32 → 30 | 2 |

Every cut-off anyone argues about moves between 2 and 5 households. The three criteria that are not published move 497 — 87.5% of everyone the published cut-offs admit. The Drift page computes any of these exactly and lists every moved profile; the CSV export carries all of them.

### The finding, and the evidence behind it

<p align="center">
  <img src="docs/media/determination-poster.png" width="100%" alt="Determination finding poster. The header carries the wordmark, the tagline “The rule is hardware”, a gates-pass pill and an X Layer TapeOut Accelerate 2026 badge. The headline reads “Move the cut-off three points: 3 households” over “The criteria nobody published: 497” in amber. A full-width map plots all 1,616 household profiles, one cell each, 101 PMT scores across by 16 flag combinations down. Section 01 lays out all six registry versions as cards with their cut-offs, eligible count, NAND count, byte length and netlist SHA-256. Section 02 ranks what moves when the rule moves, as proportion bars: removing the three unsourced exclusions moves 497, removing the PWD relaxation 5, widening 32 to 35 moves 3, widening 37 to 40 moves 3, tightening 32 to 30 moves 2. An amber callout states that every cut-off anyone argues about moves between 2 and 5 households while the three criteria never published move 497, or 87.5% of everyone the published rule admits. Section 03 shows how each number is known, as six gate cards with their counts and the block hash each read at.">
</p>

<p align="center">
  <img src="docs/media/determination-evidence-poster.png" width="100%" alt="Determination evidence poster. The headline reads “Six gates. Two circuits. One chain.” over “All of it on X Layer mainnet.” A six-tile stat band gives 214 tests passing across 22 files, 6 of 6 gates passing, 47 circuits on OrderGuard, 37 swept against eval() with zero disagreements, 3 composed circuits counted but not swept, and 2 circuits live on mainnet. Section 01 presents the six gates as cards — day1, day2, differential, chain-sweep, bisp and description-isolation — each with what it proves, its own counts, a mainnet or local pill, and the block hash it read at. Section 02, headed “taped out on mainnet”, tabulates circuits #48 and #49 with their rule, size in NAND and bytes, a 1,616 of 1,616 on-chain sweep and a byte-identical read-back, followed by a panel recording the deployed ledger anchor and the fork rehearsal that preceded it. Section 03 lists what the project does not claim: not an eligibility decision, not every version live, not a legal source, and not sampled.">
</p>

<p align="center">
  <img src="docs/media/determination-criteria-poster.png" width="100%" alt="Determination judging sheet, titled “Against the brief”. The headline reads “Five criteria. Here is the evidence for each,” over a note that nothing on the sheet is a claim about intent: each line names the file, address or command that produces it. Section 01, user value and commercial, gives 9M families paid by the programme this rule governs, 497 households decided by criteria never published at 87.5%, and free forever to read the rule and check any determination because eval() is a read. Section 02, innovation, gives 1,616 profiles checked three ways exhaustively with no sampling, 46 NAND gates compiling a public policy to hardware rather than a model, and gate-level traces showing the exact NAND that flips a decision. Section 03, ecosystem integration, is six cards naming where the product touches TapeOut and the number each produces: eval() as a free read at 1,616 on-chain evaluations per sweep for zero OKB; circuits #48 and #49 taped out on OrderGuard and read back byte-identical; EIP-1898 pinned reads with a reorg fallback; FR-02 byte-compare of the on-chain netlist against compiled bytes on every determination; a factory census of 49 circuits with 39 swept against eval() and zero disagreements; and a beacon-drift watch on upgradeable processor proxies. Section 04, product readiness, gives eight pages with no login that work offline, 215 tests across 22 files with 6 of 6 gates passing on mainnet, and a one-file verifier needing no server or dependency. Section 05, demo video, records all five required topics covered, the finding landing at 1:05 and a real eth_call reproducing a decision at 1:58. A closing amber panel headed “where this is thin” states there is no pilot or named customer, four of six rule versions stay compiled, composed circuits are skipped rather than claimed, and BISP’s PMT formula is unpublished.">
</p>

The third sheet answers the hackathon's five judging criteria directly, with the file, address or
command behind every figure — and a closing panel saying where this project is thin, because a
scorecard that lists only strengths gives a judge nothing to check.

All three sheets are generated, never drawn by hand. `scripts/gen-posters.py` reads the registry out
of `verifier/index.html`, the gate results out of `evidence/gates.json`, the test counts out of
`evidence/tests.json` and the live circuits out of `evidence/circuit-live.json`, then evaluates the
real netlist bytes to compute every number on them. The generator refuses to draw at all if its own
evaluator and the registry disagree on even one version's eligible count.

---

## What is real here

| Claim | Status | Check it |
|---|---|---|
| Connected to X Layer; factory ABI; OrderGuard registered | **verified on mainnet** | `npm run gates` → day 1 |
| Processor ABI; `eval()` truth table; EIP-1898 pinned reads | **verified on mainnet** | day 2 |
| Local engine = on-chain `eval()` | **verified on mainnet**: every *flat* combinational circuit on OrderGuard, on every vector the chain answered. Composed circuits — ones whose netlist REFs a sub-circuit — are **not swept**: this engine does not resolve sub-circuits, and the gate counts them separately as `circuitsRefUnsupported` rather than claiming agreement it has not tested — exhaustively at ≤ 8 inputs, and for wider ones 256 enumerated vectors plus 64 seeded full-width random vectors, so the swept set is not one corner of the space. Decode → encode round-trips byte-exact; latch circuits round-trip only. The circuit counts are in `evidence/gates.json`, not typed here, because OrderGuard grows | differential |
| A whole sweep pinned to one block, on the public RPC | **verified on mainnet**: all 256 input vectors of an existing 8-input circuit evaluated at one block hash, 256 of 256 equal to the local engine, in 8.1 s | chain-sweep |
| Each version's circuit = its independently written reference | **verified locally**: 1,616 of 1,616 vectors, every version | bisp; `npm test` |
| The description shares nothing with the compiler | **enforced** by an import-graph guard | description-isolation |
| Tape-out: mint, tape out, read the bytes back, evaluate all 1,616 vectors on chain | **done on X Layer mainnet.** The main entry is circuit **#49** and the published-cut-offs comparison is circuit **#48**, both on OrderGuard. Each was read back byte-identical to the compiled netlist and then evaluated on chain against all 1,616 vectors — 1,616/1,616 agreeing, 0 unanswered | `evidence/circuit-live.json` |
| Live-circuit checks (FR-02 byte-compare, FR-04 corroboration, withholding) | **built and rehearsed on the fork**; `npm test` covers every path with the chain mocked | `test/verify-live.test.ts` |
| Ledger anchor contract | **deployed on X Layer mainnet** at `0x99913085b21690948a318e332cd0a68dd762dae3`, with the ledger head anchored and read back, plus on-chain attestations of the drift and gate roots | `evidence/anchor-live.json` |
| Server, ledger, sweep, drift, census, eight-page web app | **running** | `npm start` |

A rehearsal is strong evidence that a flow works. It is not a circuit on X Layer mainnet, and nothing in the app says otherwise.

## For judges — no install at all

Open [`verifier/index.html`](verifier/index.html) from this repository, straight off disk. One
file, 29 KiB, no server, no build step, no dependency and no account. It carries the netlist bytes
of every rule version, decodes them, evaluates them in your browser one NAND gate at a time, checks
the answer against the rule written out independently *inside the page*, recomputes the netlist's
SHA-256 with Web Crypto, calls X Layer's own `eval()` directly when a circuit is live, and will
re-walk a ledger export's hash chain. It makes no request to any host but the RPC you choose —
`view-source:` is the whole of it.

That page is the strongest form of the claim this project makes: you do not have to trust the
operator, and here is the operator removed from the path. Because it needs nothing but an RPC it can
be served from any static host, or from a circuit's own container on TapeOut DeWEB.

Rebuild it from the compiler at any time — the bytes are generated, never hand-copied:

```bash
npm run build:verifier
```

## For judges — run the whole product in 60 seconds

```bash
npm install && npm run seed && npm run build:web && npm start   # http://127.0.0.1:19600
```

No wallet, no keys, no credentials, no sign-in. `npm run seed` is the important one: without it you
open an empty ledger and an empty census; with it every page is populated before you click anything.

Then, in order, the three things worth seeing:

1. **`#drift`** — compare *the published cut-offs alone* against *the main entry*. 568 profiles
   against 71, and the 497 the difference decides. Every one listed, exportable.
2. **`#verify`** — run PMT 24 with no flags, then toggle the government-employee pin. Expand the gate
   trace and watch the gate that reads an unsourced pin flip the output.
3. **`#receipt/<id>`** — copy the `eth_call` and run it yourself against any X Layer node. `eval()` is
   a free read; you need nothing from us.

Want the proof rather than the product? `npm test` (215 tests, no network) and `npm run gates` (six
gates, live against X Layer mainnet, about two minutes).

## The registry — rules as data

One family (BISP Kafaalat), six versions. To add one, add an entry in `src/registry/rules.ts`.

| Version | Cut-offs | Exclusions | Eligible of 1,616 | Circuit |
|---|---|---|---|---|
| `BISP-KAFAALAT-V2` — main entry | 32 / 37 | all three | 71 | 46 NAND, 322 bytes |
| `…-CUTONLY` — the published cut-offs alone | 32 / 37 | none | 568 | 37 NAND, 259 bytes |
| `…-C30` — standard cut-off tightened | 30 / 37 | all three | 69 | 43 NAND |
| `…-C35` — standard cut-off widened | 35 / 37 | all three | 74 | 40 NAND |
| `…-NOPWD` — PWD relaxation removed | 32 / 32 | all three | 66 | 27 NAND |
| `…-PWD40` — PWD cut-off widened | 32 / 40 | all three | 74 | 49 NAND |

- **Pins (11, LSB-first into `eval()`):** `pmt[0..6]` little-endian 7-bit field · `disabledMember(7)` · `govtEmployee(8)` · `govtEmployeeSpouse(9)` · `largeLandholder(10)`
- **Valid space:** 101 × 2⁴ = 1,616 vectors. Scores above 100 are rejected at validation, never packed.
- **Independence:** the published description lives in `src/description/bisp.ts` with its own literals and imports nothing from the compiler — in either direction. A guard test fails the build if that changes.

## What backs a determination

The app never claims more than it has.

**While the circuit is not on chain** (now):
1. The local decision, checked against the rule's independently written reference on every call.
2. **Engine attestation** — the local evaluator's byte-equivalence with X Layer's own `eval()` across live circuits, read from `evidence/gates.json`.
3. **Chain liveness** — a pinned `eval()` on a stand-in circuit, showing the on-chain path is alive. It is not a check of this rule, and it is labelled that way.

**Once the circuit is taped out**, automatically:
- **FR-02** — the on-chain netlist is read back and byte-compared with the compiled artifact before any determination.
- **FR-04** — the circuit itself is evaluated on chain at the pinned block and compared bit-for-bit. A disagreement **withholds** the verdict. If the chain cannot be reached, no determination is issued at all.

## Three-way exhaustive sweep

Every valid vector is evaluated by the compiled netlist and by the independent description — and, once live, by the circuit itself on X Layer, all 1,616 at **one pinned block hash**. A sweep without the third leg is labelled `2-of-3 · circuit not live`; it never borrows the authority of a third. Disagreements are distinguished: `netlist_vs_description`, `chain_vs_netlist`, `chain_unavailable` (RPC weather, not evidence). The full log exports as CSV.

## Gate-level trace

Any determination, and any row of the sweep, can be expanded to the value at every one of its NAND gates — `g37  NAND(s10=1, s10=1) → s50   1 1 → 0`. The values are read from the single run that produces the decision, not from a second evaluator. Pins that are not found in the publication are marked, and the first gate that reads one is pointed out, so it is visible exactly where an unsourced condition changes the outcome.

## Policy drift — who moves when the cut-off moves

Because the input space can be enumerated, the exact set of profiles that gain or lose eligibility between any two versions is computed, not estimated. Each moved profile carries the bytes that show it. A finding can be pinned to the ledger.

## Ledger

SHA-256 hash-chained, recomputed in full on every health check (not a stored flag). Every hash and command in the UI can be copied in full. `LedgerAnchor` (`contracts/LedgerAnchor.sol`) puts the ledger's head hash on chain so a third party can prove *when* an entry existed; it is keyed per anchoring address, because a single shared sequence would let anyone permanently block every other ledger.

## Tape-out

Both rules are on X Layer mainnet: the main entry is **circuit #49** and the published cut-offs alone are **#48** (record: [`docs/TAPEOUT.md`](docs/TAPEOUT.md), raw: [`evidence/circuit-live.json`](evidence/circuit-live.json)). The whole run cost about **0.0122 OKB** plus gas, one command per rule once a wallet was funded:

```bash
npm run tapeout:plan      # the exact unsigned transactions, fees read live from the chain. No key.
TAPEOUT_PRIVATE_KEY=… TAPEOUT_SPEND_CONFIRM=SPEND-OKB-ON-XLAYER-MAINNET \
  npm run tapeout:execute # mints the NAND transistors, tapes out, reads the bytes back (FR-02),
                          # evaluates all 1,616 vectors on chain, then writes evidence/circuit-live.json
```

The server picks the circuit up from that file and turns on FR-02, FR-04 and the third leg of the sweep.

- The wallet must be a **plain account with no code**. TapeOut's mint checks whether the sender has code, so an EIP-7702-delegated wallet cannot mint directly.
- Minting is permissionless for such an account: 0.0001 OKB per NAND plus a 0.00066 OKB protocol fee, and 0.0013 OKB to tape out.
- Creating a processor through the factory reverts for an ordinary wallet, so the circuit goes onto an existing processor (OrderGuard, which has supply).

## Run it

```bash
npm install
npm test                # 215 tests, no network
npm run gates           # the six mainnet gates; writes evidence/gates.json (~5 min)
npm run build:web       # the UI
npm run seed            # cold start: a sweep per version + 12 pinned determinations + the census
npm start               # http://127.0.0.1:19600
```

Environment (all optional; see `.env.example`): `PORT`, `HOST`, `X_LAYER_RPC`, `RATE_LIMIT_PER_MIN`,
`TRUST_PROXY` (set it to `1` **only** behind a reverse proxy — without it every visitor shares the
proxy's address and one person's sweep rate-limits everyone else; with it and no proxy in front, a
caller can spoof `X-Forwarded-For` and mint a fresh bucket per request).

### Rehearse everything for free, on a local fork of mainnet

```bash
anvil --fork-url https://rpc.xlayer.tech --chain-id 196 --port 8546
npm run tapeout:rehearse -- --all   # every version: mint, tape out, byte-check, 1,616 vectors on chain,
                                    # three-way sweep, FR-02, FR-04, drift — via the server's own code
npm run anchor:rehearse              # deploy, anchor, read back, then try to break it
```

Nothing real is touched: the rehearsal refuses any node that is not a local anvil fork, uses a key that has never been used anywhere, and writes its evidence as `mode: rehearsal-fork`, which the server never loads as a live circuit. Do not use anvil's default test keys — those addresses are EIP-7702-delegated on X Layer mainnet, so the mint treats them as contracts.

### Pages

| Route | What it is |
|---|---|
| `#home` | the claim → proof → where-to-check table |
| `#verify` · `#receipt/DET-n-hash` | a determination and its permalink, recomputed live on open; expandable to every gate's value |
| `#counterexamples` · `#sweep/<ruleId>` | the exhaustive sweep and its evidence |
| `#drift/<from>/<to>` | a drift finding |
| `#census/<processor>/<id>` | the circuits of a processor, decoded |
| `#ledger/<seq>` | the chain, walkable entry by entry |
| `#registry` | the rule, its citation, where it stands against the publication, the tape-out quote |
| `#stack` | what is on mainnet, drift detection, the gate artifact |

## Layout

```
src/
  chain/        client · abi · pinnedCall (EIP-1898) · onchainEval (pinned batch) · guards (spend) · tapeoutAbi
  engine/       netlist.ts — decode / encode / local eval (NAND · LATCH · REF, u24 big-endian)
  description/  bisp.ts — the rule written from the publication, with its own literals
  rule/         bisp.ts (NAND compiler) · pack.ts · space.ts (the 1,616 vectors)
  registry/     rules.ts (versions as data) · fr02.ts (byte-check of a live circuit)
  verify/       the six gates · gates-artifact.ts
  tapeout/      plan (unsigned) · flow (guarded) · evidence · cli
  server/       app · verify (determination engine) · ledger · sweep · drift · anchor · census · seed · db
  anchor/       cli (deploy, anchor, rehearse)
contracts/     LedgerAnchor.sol
test/           215 tests
evidence/       gates.json, rehearsal runs, the unsigned tape-out plan
docs/           architecture · evidence · results · tapeout · judging · feedback · deploy
  diagrams/     five generated SVGs
  media/        the banner and the two posters, generated
scripts/        gen-diagrams.py · gen-posters.py · poster_kit.py · facts.py (reads evidence/, never hand-typed)
verifier/       index.html — one standalone file, no server, no build, no dependency
web/            React + Vite + Tailwind — eight pages
```

## X Layer TapeOut Accelerate rules compliance (judge checklist)

- **Uses TapeOut circuits, contracts or onchain data on X Layer** — read-only and continuously, with
  addresses disclosed: factory `isCPU` / `cpuCount` / `cpuAt` / `isSealed`; processor `nextId` /
  `circuitInfo` / `netlist` / `eval`; circuit-beacon `implementation()` for drift. Verified live by
  six gates that record the block hash they read at ([`docs/EVIDENCE.md`](docs/EVIDENCE.md),
  [`docs/TAPEOUT.md`](docs/TAPEOUT.md)).
- **Meaningful use, not decorative** — the local engine is proven byte-identical to the chain's own
  `eval()` across 39 combinational circuits on OrderGuard (of 49 — latched ones round-trip only, composed ones counted separately), every swept vector, round-trips byte-exact;
  and a whole input space has been evaluated at a single pinned block. `eval()` being a free read is
  the project's entire technical foundation.
- **Addresses provided** — mainnet addresses in [`docs/TAPEOUT.md`](docs/TAPEOUT.md). Circuit status is
  on `#stack`. The two that matter are **live on X Layer mainnet**: the main entry is circuit
  `#49` and the published-cut-offs comparison is circuit `#48`, both on
  OrderGuard `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355`. The remaining four what-if versions stay `compiled` with frozen bytes and a
  published SHA-256 — they exist to measure drift, and nothing is gained by spending on them.
- **Functional demo** — the repo run steps above; the app works offline with zero credentials and
  labels any unverified result rather than presenting it as verified.
- **Open source + licence** — MIT at the repo root; third-party licences in
  [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md).
- **Video (≤3 min)** — built around the 497-profile finding, with the reproducing `eth_call` run on
  camera.
- **New work during the event** — the whole project. Commit history is the record.
- **Scope stated, not implied** — what this does not establish is on the first page of this README and
  in [`SYSTEM_CARD.md`](SYSTEM_CARD.md): the PMT formula is unpublished, three of the rule's criteria
  are unsourced, and a published relaxation is not modelled.

## Diagrams

Five SVGs, generated by `scripts/gen-diagrams.py` from the same facts the posters use. For the
hand-written, module-by-module Mermaid diagrams of the code itself, see
[`docs/DIAGRAMS.md`](docs/DIAGRAMS.md) — these draw the findings, those draw the source.

| Diagram | What it shows |
|---|---|
| [`the-497-finding.svg`](docs/diagrams/the-497-finding.svg) | 1,616 profiles, with the 568 / 71 / 497 split drawn to scale |
| [`decision-flow.svg`](docs/diagrams/decision-flow.svg) | one determination end to end: inputs, pinned read, three legs, ledger entry, permalink |
| [`three-way-sweep.svg`](docs/diagrams/three-way-sweep.svg) | the on-chain `eval()`, the local engine and the independent reference, and what agreement means |
| [`tapeout-flow.svg`](docs/diagrams/tapeout-flow.svg) | mint, tape out, read back, sweep, anchor — and which steps are rehearsed rather than live |
| [`system-zones.svg`](docs/diagrams/system-zones.svg) | what signs, what only reads, and where the trust boundary sits |

Regenerate everything:

```bash
python3 scripts/gen-diagrams.py   # -> docs/diagrams/
python3 scripts/gen-posters.py    # -> docs/media/
```

## Documentation map

| Document | What it covers |
|---|---|
| [`docs/JUDGING.md`](docs/JUDGING.md) | Every claim mapped to the five judging criteria, with the thing to open or run for each — and what the project does not claim |
| [`SYSTEM_CARD.md`](SYSTEM_CARD.md) | What the system decides, what it can never do, how that is enforced, and what it does not establish |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Zones, the decision path, module boundaries, the refusal contract, swap seams |
| [`docs/EVIDENCE.md`](docs/EVIDENCE.md) | Every claim mapped to the command that re-establishes it, and where each number comes from |
| [`docs/RESULTS.md`](docs/RESULTS.md) | The eight findings, each badged by how far it is established |
| [`docs/TAPEOUT.md`](docs/TAPEOUT.md) | What this uses from TapeOut and X Layer, the ABI as verified, the netlist format, fees read from the chain |
| [`docs/DIAGRAMS.md`](docs/DIAGRAMS.md) | Mermaid diagrams, each naming the module that owns it |
| [`docs/FEEDBACK.md`](docs/FEEDBACK.md) | Build retrospective — nine items, badged and graded, with what would have helped |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Four ways to run it, and the optional publish-to-mainnet path |
| [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md) | Dependencies and their licences |

## Not built

- **A second rule (BISP Taleemi Wazaif).** The publication was checked and is clear enough to encode honestly — the [programme page](https://bisp.gov.pk/Detail/YzNlY2Q2ZGYtNjIwZS00MjNiLWFhMmEtZGM5NWNkMjZhMjQ3) states the Kafaalat-beneficiary link, the age bands (4–12 primary, 8–18 secondary, 13–22 higher secondary), school admission, mandatory B-form verification, 70% quarterly attendance from the second quarter, and suspension after three consecutive non-compliant quarters. It has not been built; it is the natural next step once the Kafaalat question above is settled.
- REF composition (a reusable comparator circuit) and publishing the verifier to DeWEB.
- Accounts, multi-tenancy, third-party rule submission, counterexample bounties, and anything with a model in it. The decision path stays deterministic.

## Sources

- BISP: [Kafaalat](https://bisp.gov.pk/Detail/YTgzNjkxM2YtN2ViMC00MjA5LWI0MDMtNzM4ZWJmMGVlNzc5) · [NSER](https://bisp.gov.pk/Detail/Y2M0MjU2MDctYzE3My00YTNkLWFlODctMWNmNDM0ODhjZGFj) · [Kifaalat guide 2022](https://www.bisp.gov.pk/SiteImage/Misc/files/KifalatEngUrdu_2022.pdf) · [Taleemi Wazaif](https://bisp.gov.pk/Detail/YzNlY2Q2ZGYtNjIwZS00MjNiLWFhMmEtZGM5NWNkMjZhMjQ3) — read 2026-11-26
- [tapemkt NETLIST-FORMAT.md](https://github.com/xm1319/tapemkt) — the netlist encoding, community-reverse-engineered and re-verified here against the chain
- [viem](https://viem.sh/docs/actions/public/call) · [EIP-1898](https://eips.ethereum.org/EIPS/eip-1898) · [X Layer RPC](https://web3.okx.com/onchainos/dev-docs/xlayer/developer/rpc-endpoints/rpc-endpoints)

Licence: MIT.

## Feedback

Nine numbered items from building on TapeOut — what we hit, what we did, and what would have saved us
the time — are in [`docs/FEEDBACK.md`](docs/FEEDBACK.md), each badged by how well we established it.
Three are graded *reported by others* or *observed* on purpose: we did not confirm them ourselves.

The single highest-value one, if only one gets read: **reading a circuit is free, needs no wallet, and
works on mainnet today.** Several teams in this hackathon built against mocks or lost days to the
absence of a testnet. One sentence at the top of the TapeOut docs would have changed that.

## License

MIT — see [LICENSE](LICENSE). Third-party licences in
[`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md). No affiliation with or endorsement by BISP, OKX or
TapeOut is claimed or implied; their pages are quoted with attribution and linked.
