# Determination — System Card

What the system decides, what it can never do, and how that is enforced. Written for judges and reviewers.

## Identity

Determination freezes a published eligibility rule as hardware. A rule is compiled to a NAND netlist, taped out as a TapeOut circuit on X Layer, and every decision made under it is pinned to a block hash and appended to a hash-chained ledger. Because `eval()` on a TapeOut processor is a free read, anyone can re-run any decision from any X Layer node, with no wallet and no gas.

The registry's first family is Pakistan's Benazir Kafaalat household eligibility test, which governs cash transfers to around 9 million families.

## Hard boundaries (enforced by code, not by prompt)

1. **There is no model.** Not in the decision path, not anywhere. A determination is `vector → packBisp → compiled netlist → bit`, a pure function over 11 packed bits evaluated by `evalCombinational`. No LLM, no embeddings, no heuristics, no operator discretion. Nothing in this repository calls an inference API.
2. **The server never signs and never spends.** No signing dependency is installed in the server's dependency tree and no private key is read on any request path. Keys exist only in two operator CLIs (`src/tapeout`, `src/anchor`) which are never imported by the server, require an explicit `*_SPEND_CONFIRM` value, and are the only code that can broadcast a transaction.
3. **The rule's identity is checked before it is used.** When a circuit is live, `netlist(circuitId)` is read back and SHA-256 compared against the frozen bytes before any determination is issued. A mismatch **refuses the determination** rather than issuing a doubtful one.
4. **A disagreement withholds the answer.** If the local evaluation and the on-chain `eval()` disagree, the verdict is withheld from the applicant — neither answer is shown, because one is wrong and we do not know which — and the discrepancy is recorded.
5. **No verdict is read back.** The verify path recomputes from the record's stored inputs. The stored decision is a list-view cache; `/api/trace` and the recompute path never trust it.
6. **A rehearsal can never be mistaken for mainnet.** A local-fork rehearsal writes the same record shape as a real tape-out. The loader accepts only `mode: 'mainnet'` records for chain 196, and only when the recorded netlist SHA-256 equals the bytes actually compiled. Anything else reports `compiled`, with the reason.
7. **Labelling never overstates.** Exactly one registry version may be PUBLISHED and it must carry a citation; every other version is HYPOTHETICAL and must carry none. `registryIntegrity()` asserts this, and cross-checks the published cut-offs against three independent sources: the registry entry, the literals in `src/description`, and the compiler default.

## What it does not establish

- **The PMT score itself.** BISP publishes the cut-offs applied to the score, and that the score is a proxy means test over survey data, but not the formula or the weights. This freezes the eligibility *test*, not the score computation.
- **Three of the rule's criteria.** The main entry applies government-employee, spouse-of-government-employee and large-landholder exclusions that were not found in BISP's published pages. They are declared unsourced wherever the rule is shown, and their effect is measured: they decide 497 of the 568 profiles the published cut-offs admit.
- **A published relaxation it does not model.** BISP relaxes the cut-off for transgender applicants whose survey is complete. The main entry has no pin for it.
- **Circuits on mainnet, as of this writing.** The main entry (circuit #49) and the published-cut-offs comparison (circuit #48) are **live on OrderGuard**, each read back byte-identical and swept against all 1,616 vectors on chain. The four what-if versions remain `compiled` with frozen bytes: they exist to measure drift, not to be published. The Stack page reports each version's real state rather than a single claim for all of them.

## Data and failure behaviour

- Applicant inputs stop at the server. They are never written to the chain; the only thing that reaches X Layer is a packed input vector inside an `eth_call`, which is not a transaction and leaves no trace.
- Reads are pinned by block hash (EIP-1898, `requireCanonical: true`) with a documented fallback that resolves the hash to a number and re-checks the hash, throwing on a reorg rather than returning a stale answer.
- Two public RPC endpoints with transparent failover; a read-through cache in front of a rate-limited endpoint.
- If the chain is unreachable, corroboration is reported as unavailable and the determination says so. No result is ever presented as verified when it was not.
- Processors are beacon proxies, so `implementation()` is recorded with every health snapshot and a change surfaces as drift.

## Known limitations

Single-operator, no accounts or multi-tenancy. SQLite storage. The ledger's integrity is verified by full recompute, which is O(n); its root is anchored on chain by the LedgerAnchor contract at `0x99913085b21690948a318e332cd0a68dd762dae3`. Sequential circuits (LATCH) and REF composition are decodable but deliberately out of scope for local evaluation — the rules in this registry are pure Boolean. The netlist encoding is community-reverse-engineered, since TAP-02 is not merged upstream; we prove our reading of it against the chain rather than against a document.
