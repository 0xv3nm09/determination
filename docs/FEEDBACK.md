# Feedback — building on TapeOut, and what it cost

Nine numbered items from hands-on use between 19 and 27 November 2026: what we hit, what we did about
it, and what would have saved us the time. Written for the TapeOut and X Layer teams as much as for
reviewers.

Each item carries a badge for how well we established it and a severity. Three are graded **REPORTED
BY OTHERS** or **OBSERVED** on purpose — we did not confirm them ourselves, and a retrospective that
blurs that line is worth less than one that does not.

The failures are documentation too. Most of them became a gate, a guard or a line in
`.env.example` rather than a patch.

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
| **LIVE ON MAINNET** | Executed on X Layer mainnet: taped out, read back byte-identical, and swept on chain. |

---

## P-1 — TAP-02 is the spec everyone needs and the one that is not merged

**VERIFIED ON MAINNET**  ·  High

**The finding.** The netlist encoding and the processor interface are what every application touches first. Several projects cite TAP-02 for both, but the TAPs repository lists only TAP-01 and TAP-10. There is no merged, citable definition of the byte format or the ABI.

**Evidence.** Read the TAPs repository directly: TAP-01 (process) and TAP-10 (DeWEB access and messaging) are the only entries; TAP-10 is still a pull request. The fullest public description of the netlist format is a reverse-engineered NETLIST-FORMAT.md in a third-party hackathon repo.

**Why it matters.** Every team re-derives the same format independently, and each one carries its own risk of a subtly different reading. We built a decoder, an encoder and an evaluator, then proved them against the chain because we could not prove them against a document.

**What would help.** Merge TAP-02, even as a draft that only describes current behaviour. One page of byte layout and one ABI block would remove the single largest source of duplicated effort in the ecosystem.

---

## P-2 — circuitInfo's return shape has to be guessed, then confirmed by probing

**VERIFIED ON MAINNET**  ·  High

**The finding.** netlist and eval are straightforward to infer. circuitInfo is not: nothing published states what it returns or in what order, so the only way to learn it is to call it and look.

**Evidence.** We shipped the ABI as an explicit hypothesis, with circuitInfo's return shape marked UNCONFIRMED in the source, and settled it against the OrderGuard processor on mainnet. A missing circuit id reverts with the string 'no circuit', which is a useful probe.

**Why it matters.** A wrong return shape fails as 'could not decode result data' rather than as a clear error, which is a confusing first experience for a new builder.

**What would help.** Verify the processor and factory sources on OKLink so the ABI is readable from the explorer. That alone would have saved us most of a day.

---

## P-3 — There is no testnet deployment, and the workaround is not obvious

**REPORTED BY OTHERS**  ·  High

**The finding.** Several teams independently report the same thing: TapeOut is not deployed on a testnet, X Layer testnet carries a mock, and some rehearsed on a local fork of mainnet instead.

**Evidence.** Reported in other teams' repositories, not verified by us. We did not need a testnet, because our work is read-only and reads are free; but that is not what a new builder assumes.

**Why it matters.** Teams lose days to mocks that encode their own guess at an undocumented format, which is worse than testing against the real chain. Others may not enter at all.

**What would help.** Either deploy to testnet, or put one sentence at the top of the docs: reading a circuit costs nothing, needs no wallet, and works on mainnet today. The second option is free and would change how several teams built.

---

## P-4 — Minting refuses an EIP-7702 delegated account, and anvil's default keys are delegated

**VERIFIED ON A FORK**  ·  Medium

**The finding.** The natural way to rehearse a tape-out is a local fork with anvil's default accounts. Those addresses are EIP-7702 delegated on X Layer mainnet, and the mint path refuses an account with code at its address, so the rehearsal fails for a reason that has nothing to do with your code.

**Evidence.** Hit during fork rehearsal, and worked around by generating a fresh key per rehearsal and funding it on the fork. The constraint is documented in our .env.example so the next person does not lose the same hour.

**Why it matters.** The failure presents as a mint revert on a fork that is otherwise behaving correctly. Easy to misread as a bug in your own transaction building.

**What would help.** State the no-code-at-address requirement in the tape-out docs, and give the revert a reason string that names it.

---

## P-5 — Processors are upgradeable proxies and the factory is not sealed

**VERIFIED ON MAINNET**  ·  Medium

**The finding.** A taped-out circuit is often described as immutable. The netlist bytes are, but the code that evaluates them is behind a beacon proxy whose implementation the owner can swap, and the factory reports isSealed() as false.

**Evidence.** Read on mainnet in our day-1 gate: isSealed() returns false, and we record the beacon's implementation() address with every health snapshot so a swap surfaces as drift.

**Why it matters.** Any application that pins a circuit must also pin the implementation, or its guarantee is weaker than it reads. Honest products have to qualify the word immutable, which blunts the pitch.

**What would help.** Publish the upgrade policy: who can swap an implementation, under what notice. A sealing timeline would let applications make a stronger claim than they currently can.

---

## P-6 — Which RPC methods X Layer supports is not written down anywhere

**VERIFIED ON MAINNET**  ·  Low

**The finding.** Pinning a read to a block hash is what makes a result reproducible later. EIP-1898's object form works on the public endpoint, but nothing documents that, so every team discovers it by trying.

**Evidence.** Verified in our day-2 gate: eth_call with { blockHash, requireCanonical: true } succeeds on the public endpoint. We still ship a fallback that resolves the hash to a number and re-checks the hash, because other nodes reject the object form. Separately, other builders report that no default X Layer node serves eth_getProof at a pinned block.

**Why it matters.** Reproducibility is the main reason to build on this stack at all, and the method that delivers it is undocumented.

**What would help.** A short supported-methods table in the X Layer developer docs, including EIP-1898 and the state of eth_getProof.

---

## P-7 — Exhaustive on-chain verification is practical, and nobody says so

**VERIFIED ON MAINNET**  ·  Low

**The finding.** Because eval is a free read, the entire input space of a small circuit can be evaluated on chain. This is a genuinely distinctive capability and it appears nowhere in the material.

**Evidence.** Measured on mainnet: all 256 input vectors of an 8-input circuit on OrderGuard evaluated at a single pinned block hash in about eight seconds on the public endpoint, every answer equal to our local engine. The published rate limit is 100 requests per second per IP, and batching in chunks of eight is enough to stay inside it comfortably.

**Why it matters.** Teams assume on-chain verification means a sample. For circuits under roughly 20 inputs it can mean every input, which is a much stronger claim.

**What would help.** Say it in the docs, with the batching note. It is the most compelling property of the protocol for anyone building verification rather than games.

---

## P-8 — Transistor supply can be exhausted on a processor, and you find out late

**REPORTED BY OTHERS**  ·  Medium

**The finding.** Taping out burns transistors minted on the chosen processor. Other builders report that supply on some processors is sold out, which blocks a tape-out after the design work is finished.

**Evidence.** Reported by other teams for specific processors; we read supply caps and minted counts before planning, but did not hit an exhausted processor ourselves.

**Why it matters.** A team can complete and verify a circuit and then be unable to publish it on the processor they designed against.

**What would help.** Surface remaining supply in the factory listing, so a processor can be chosen on that basis before the work starts rather than after.

---

## P-9 — The cost of publishing a circuit is low enough to be worth advertising

**OBSERVED**  ·  Low

**The finding.** The read-only path is free, and publishing is cheaper than most builders expect. Priced from the chain rather than from documentation, a modest rule costs well under a cent of OKB plus gas.

**Evidence.** Read live from the processor while building an unsigned plan: tape-out 0.0013 OKB, NAND mint 0.0001 OKB each, protocol fee 0.00066 OKB, and creating your own processor 0.0066 OKB – which is unnecessary, since a circuit can be taped out onto an existing registered processor.

**Why it matters.** We deferred publishing for longer than the cost justified, because the cost was not stated anywhere we could find it before building the quote ourselves.

**What would help.** Put a worked example in the docs: a 40-gate circuit, at today's fees, onto an existing processor. The number is small and it removes a real hesitation.

---
