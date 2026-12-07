# Results — what the build found

Eight findings, each badged with how far it is actually established. The badge is the point: a claim
with a grey badge is one we did not verify ourselves, and it says so on its own line.

Re-establish any of them with `npm run gates` (six gates, live against X Layer mainnet) and
`npm test` (215 tests, no network). Claim-to-command mapping is in [EVIDENCE.md](EVIDENCE.md).

A landscape one-finding-per-page PDF of this document is kept alongside the repo for reviewers who
prefer it.

---

## How to read the badges

| Badge | Means |
|---|---|
| **VERIFIED ON MAINNET** | We ran it against X Layer mainnet. A gate records the block hash. |
| **VERIFIED EXHAUSTIVELY** | Computed over every valid input, not a sample. Reproducible locally. |
| **VERIFIED ON A FORK** | Ran end to end against the real contracts on a local fork of mainnet. |
| **READ FROM THE SOURCE** | Quoted from the primary publication, with the page named. |
| **GAP IN THE SOURCE** | We looked for it in the primary source and did not find it. |
| **OBSERVED** | We hit this while building. Not independently confirmed. |
| **REPORTED BY OTHERS** | Reported by other teams. We did not verify it ourselves. |

---

## F-1 — 497 of 568 households are decided by criteria that are not published

**VERIFIED EXHAUSTIVELY**  ·  Headline

**The finding.** BISP publishes two PMT cut-offs. The rule as implemented also applies three exclusions – government employee, spouse of a government employee, large landholder – that we could not find in BISP's published pages. Those three decide the outcome for 87.5 per cent of every household the published cut-offs admit.

**Evidence.** Both rules exist as compiled circuits with frozen bytes. Evaluated over all 1,616 valid household profiles: the published cut-offs alone admit 568, the rule as implemented admits 71, and the difference is 497 profiles. Not an estimate – the input space is 11 bits, so every profile is enumerated and every one of the 497 is listed on the Drift page and exportable as CSV.

**Why it matters.** An applicant refused under this rule cannot read the criterion that refused them, because it is not published. That is the gap the product exists to make visible, and it is measurable rather than rhetorical.

**Check it yourself.** Open the Drift page, compare the cut-offs-only version against the main entry, and read the 497 rows. Then re-run any row against the chain yourself.

---

## F-2 — We went looking for the three exclusions and did not find them

**GAP IN THE SOURCE**  ·  High

**The finding.** The two cut-offs are BISP's, verbatim. The three exclusions are not, as far as three primary sources go. We say so on every page that shows the rule rather than implying the whole rule is published.

**Evidence.** Read directly on 26 November 2026: the Kafaalat programme page, the National Socio-Economic Registry page, and the Kifaalat guide of 2022. The cut-offs appear verbatim – 32, approved at the Board's 52nd meeting on 23 September 2021, and 37 for a family with a differently abled person. The exclusions do not appear. What does appear is a profiling step whose contents are not published, and exclusion filters described only as examples, such as vehicle ownership and frequent air travel.

**Why it matters.** The exclusions may well be real policy. The point is narrower and checkable: they are not published, so nobody outside BISP can verify a decision that turns on them.

**Check it yourself.** Open the three pages, which the Registry page links, and search them. The citation we store quotes only what we found.

---

## F-3 — Our evaluator is byte-identical to X Layer's own eval, across 39 circuits

**VERIFIED ON MAINNET**  ·  High

**The finding.** The netlist format is community-reverse-engineered, with no merged specification. So we proved our reading of it against the chain instead of against a document.

**Evidence.** For every combinational circuit on the OrderGuard processor: read the netlist, decode it, re-encode it and require byte equality, then compare our local evaluation against live eval on every swept vector. 39 of OrderGuard's 49 circuits agree — up to 64 inputs and 224 gates — with round-trips byte-exact. 7 circuits containing latches round-trip only, since sequential semantics are out of scope, and 3 composed (REF) circuits are counted separately, never as agreement. Recorded with its block hash in the gate artifact.

**Why it matters.** This is what licenses every other claim in the product. If the local engine and the chain can disagree, a receipt means nothing.

**Check it yourself.** Run npm run gates. The differential gate re-does all of it against mainnet and writes the block hash it read at.

---

## F-4 — A whole input space can be evaluated on chain, at one block, in seconds

**VERIFIED ON MAINNET**  ·  Medium

**The finding.** Because eval is a free read, verification here can mean every input rather than a sample. We measured whether that is practical on the public endpoint. It is.

**Evidence.** All 256 input vectors of an 8-input circuit on OrderGuard, evaluated at a single pinned block hash, in about eight seconds, every answer equal to the local engine. Batched in chunks of eight against a 100 request per second per IP limit.

**Why it matters.** Our rule's valid space is 1,616 profiles, which is the same order of magnitude. The rule's narrowness, which looks like a limitation, is what makes a complete on-chain proof possible. Most circuits in this ecosystem are far too wide: a 33-input circuit is 8.6 billion vectors.

**Check it yourself.** Run npm run gates. The chain-sweep gate performs the measurement and records the block hash.

---

## F-5 — Every version agrees with an independent reading of the publication, on every input

**VERIFIED EXHAUSTIVELY**  ·  High

**The finding.** A sweep that compares a compiler against a checker written by the same hand, from the same constants, proves nothing. So the checker is a separate module that shares no code, no types and no constants with the compiler, and an import-graph guard fails the build if that ever stops being true.

**Evidence.** 1,616 of 1,616 valid profiles agree, for all six registry versions. The checker carries the cut-offs as literals in its own file, with the citation beside them; the guard also fails if those literals go missing. A third statement of the same numbers sits in the test suite.

**Why it matters.** This is the check that would have caught an earlier defect in this very project, where a cut-off was wrong and a sweep passed anyway because both sides read the same constant.

**Check it yourself.** Run npm test and npm run gates: the bisp gate sweeps, and description-isolation enforces the separation.

---

## F-6 — The score itself is not published, so this freezes the test and not the score

**GAP IN THE SOURCE**  ·  Medium

**The finding.** Eligibility turns on a PMT score between 0 and 100. BISP publishes the cut-offs applied to that score, and states that the score comes from a proxy means test over survey data – but not the formula or the weights.

**Evidence.** Stated on the Kafaalat and NSER pages: the welfare status of a household is determined on a scale between 0 and 100, and the cut-off is decided by the Board on the basis of available fiscal space. No scoring formula is given.

**Why it matters.** We freeze and verify the eligibility test. We cannot verify the score it is applied to, and we say so rather than letting the product imply otherwise. It is also the obvious next thing for accountability to reach.

**Check it yourself.** The Registry page states this limitation beside the rule, without scrolling.

---

## F-7 — A published relaxation that the rule does not model

**READ FROM THE SOURCE**  ·  Low

**The finding.** BISP's pages state that PMT cut-off restrictions are relaxed for transgender applicants whose survey is completed. The registry's main entry has no pin for that and does not model it.

**Evidence.** Quoted from the Kafaalat programme page, read 26 November 2026, and recorded in the description module beside the cut-offs we do model.

**Why it matters.** It cuts the other way from the unsourced exclusions: here the publication says something the implementation does not capture. A rule written down honestly has gaps in both directions, and both belong on the page.

**Check it yourself.** The Registry sourcing panel lists it as in the publication and not modelled.

---

## F-8 — A rule's old versions stay runnable forever, which is what makes drift measurable

**LIVE ON MAINNET**  ·  Closed

**The finding.** A cut-off is a budget decision, not a constant: BISP states the Board sets it according to available fiscal space. A taped-out circuit never disappears, so each version of a rule stays runnable by anyone, free, indefinitely – and the set of households that move between two versions can be computed exactly.

**Evidence.** Six versions compile to frozen netlists with pinned byte counts and hashes. Two of them are now live TapeOut circuits on X Layer mainnet – OrderGuard #48 (the published cut-offs alone) and #49 (the main entry) – taped out on 2026-12-07, with the netlist bytes read back and byte-compared (FR-02) before any determination was issued. All 1,616 valid vectors of the main entry were evaluated by the chain's own eval() at one pinned block and agreed with the local engine and the independent description on every profile (sweep 3-of-3 legs, 1,616/1,616).

**Why it matters.** This is the capability the architecture is for, and the one thing on this list still waiting on a funded wallet rather than on work.

**Check it yourself.** Run npm run tapeout:rehearse to watch the full flow against the real contracts on a fork. The Stack page reports every version as compiled, not live, until it is actually published.

---
