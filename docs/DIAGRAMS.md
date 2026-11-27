# Diagrams

Each diagram names the module that owns the behaviour it draws. They render in GitHub and VS Code.

## 1 — Zones and trust boundaries

Owner: the whole system. Dashed = synthetic or not yet on mainnet.

```mermaid
flowchart LR
  subgraph Z1["Zone 1 · Applicant and public<br/>owns nothing: no wallet, no account"]
    A1["Web app<br/>registry · rule · verify · receipt<br/>sweep · drift · census · ledger · stack"]
  end
  subgraph Z2["Zone 2 · Determination service<br/>owns the facts, the gate, the records"]
    B1["server/app.ts<br/>21 routes"]
    B2["server/verify.ts<br/>determine · recompute · trace"]
    B3["engine/netlist.ts<br/>decode · encode · evalCombinational"]
    B4["registry/rules.ts<br/>six versions, frozen bytes"]
    B5["description/bisp.ts<br/>the publication, independent"]
    B6["server/sweep.ts · drift.ts<br/>exhaustive · symmetric difference"]
    B7["server/ledger.ts<br/>SHA-256 hash chain"]
    B8[("SQLite")]
  end
  subgraph Z3["Zone 3 · X Layer mainnet · chain 196<br/>owns the rule and the public re-run path"]
    C1["Factory<br/>isCPU · cpuCount · cpuAt · isSealed"]
    C2["Processor<br/>nextId · circuitInfo · netlist · eval"]
    C3["Circuit NFT<br/>netlist bytes = the rule"]
    C4["Beacon<br/>implementation&#40;&#41; — drift"]
    C5["LedgerAnchor"]
  end
  subgraph Z4["Zone 4 · Institution<br/>owns applicant data · SYNTHETIC"]
    D1["PMT, disability, exclusions"]
  end

  A1 -->|"HTTPS · no auth, no wallet"| B1
  B1 --> B2 --> B3
  B2 --> B4 --> B5
  B1 --> B6 --> B3
  B2 --> B7 --> B8
  B2 -->|"eth_call · EIP-1898 pinned"| C2
  B1 -->|"eth_call"| C1
  B1 -->|"eth_call implementation&#40;&#41;"| C4
  C2 --- C3
  B7 -.->|"anchor root · not deployed"| C5
  D1 -.-> B1
  A1 -.->|"anyone may repeat the same<br/>eth_call directly — no permission"| C2

  classDef ext stroke-dasharray: 5 5
  class Z4,D1,C5 ext
```

## 2 — One determination

Owner: `src/server/verify.ts`.

```mermaid
sequenceDiagram
  autonumber
  participant U as Applicant / caseworker
  participant S as Determination service
  participant X as X Layer processor
  U->>S: inputs (pmt, disability, exclusions)
  S->>S: validate against the declared pin range
  alt circuit is live
    S->>X: eth_call netlist(circuitId) @ pinned blockHash
    X-->>S: netlist bytes
    S->>S: SHA-256 compare against the frozen bytes
    alt bytes differ
      S-->>U: REFUSE — rule identity unconfirmed. No record written
    end
  end
  S->>S: evalCombinational over the compiled netlist
  S->>S: cross-check against description/bisp.ts
  S->>X: eth_call eval(circuitId, packed) @ same blockHash
  X-->>S: output bytes
  alt chain disagrees with local
    S-->>U: verdict WITHHELD; discrepancy recorded
  else agree, or chain unavailable (labelled)
    S->>S: append to the hash chain, write the record
    S-->>U: receipt + the exact call to repeat
  end
```

## 3 — The exhaustive sweep

Owner: `src/server/sweep.ts`.

```mermaid
flowchart TD
  S1["Load a version<br/>registry/rules.ts"] --> S2["Enumerate the valid space<br/>rule/space.ts — 101 x 2^4 = 1,616"]
  S2 --> S3["Leg 1: compiled netlist<br/>engine/netlist.ts"]
  S2 --> S4["Leg 2: the publication<br/>description/bisp.ts — no shared code"]
  S2 --> S5["Leg 3: on-chain eval&#40;&#41;<br/>chain/onchainEval.ts — when live"]
  S3 --> S6{"all three agree?"}
  S4 --> S6
  S5 --> S6
  S6 -->|yes| S7["AGREE — row stored with its block hash"]
  S6 -->|no| S8["DISAGREEMENT — vector and both outputs stored"]
  S7 --> S9["Public log · per-row evidence · uncapped CSV"]
  S8 --> S9
```

## 4 — Policy drift

Owner: `src/server/drift.ts`.

```mermaid
flowchart LR
  D1["Version A"] --> D3["Evaluate both over<br/>all 1,616 profiles"]
  D2["Version B"] --> D3
  D3 --> D4{"outputs differ?"}
  D4 -->|no| D5["unchanged"]
  D4 -->|"B eligible"| D6["gained"]
  D4 -->|"A eligible"| D7["lost"]
  D6 --> D8["Symmetric difference<br/>every profile listed, CSV"]
  D7 --> D8
  D8 -.->|"both live"| D9["Each moved profile on BOTH<br/>circuits at one pinned block"]
```

Before either version is used for drift, each is re-checked against its own description on every
vector — a broken compiler cannot silently produce a drift finding.

## 5 — The ledger

Owner: `src/server/ledger.ts`.

```mermaid
flowchart LR
  G["genesis<br/>64 zeros"] --> E1["#1<br/>hash = SHA-256&#40;prev | seq | ts | kind | payload&#41;"]
  E1 --> E2["#2"] --> E3["#3"] --> EN["#n"]
  EN -.->|"verifyChain&#40;&#41; recomputes<br/>the whole chain per request"| V["intact, or the seq where it breaks"]
  EN -.->|"roadmap"| A["LedgerAnchor.anchor&#40;seq, root&#41;<br/>on X Layer"]
```
