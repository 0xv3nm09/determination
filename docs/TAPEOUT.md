# TapeOut and X Layer — what this uses, and how it was verified

TapeOut tokenises the building blocks of digital logic: NAND gates and LATCHes are tokens, taping out
burns them and mints a Circuit NFT whose stored bytes *are* the wiring, and a processor contract
executes those bytes on request. This document records exactly what Determination touches.

**The whole technical foundation is one sentence: `eval()` is a free read.** No wallet, no gas, no
signature, no permission. Everything else here follows from that.

## What we call, and what it establishes

| Contract | Function | Used for |
|---|---|---|
| Factory | `isCPU(address)`, `cpuCount()`, `cpuAt(uint256)`, `isSealed()` | Processor discovery and the census; `isSealed()` is read and reported because it is false |
| Processor | `nextId()` | Enumerating circuits |
| Processor | `circuitInfo(uint256)` | Shape and gate count. Reverts `no circuit` for a missing id |
| Processor | `netlist(uint256)` | The rule itself — read back and byte-compared before any determination |
| Processor | `eval(uint256, bytes)` | The decision, and whole sweeps. A free `eth_call` |
| Processor | `tapeout(bytes, uint32, uint32)` | Publishing a circuit. Operator CLI only |
| Circuit beacon | `implementation()` | Drift detection, because processors are upgradeable proxies |

### Addresses (X Layer mainnet, chain 196)

| Item | Address |
|---|---|
| TapeOut factory | `0x1f09DAeFA827f02CBb40967cc91b259763760761` |
| OrderGuard processor (our verification corpus) | `0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355` |
| Transistors (ERC-1155) | `0x8e71FC45ff47E5a7bA1ad2960793ebAdD2739D9e` |

## The ABI is a hypothesis we tested, not a document we read

TAP-02 defines the netlist encoding and the processor interface, and is referenced by several
projects — but the TAPs repository carries only TAP-01 and TAP-10. There is no merged, citable
definition of either.

So `src/chain/abi.ts` ships with that stated in its header, and `circuitInfo`'s return shape marked
UNCONFIRMED until the day-2 gate settles it against a live processor. The gates are how we know the
ABI is right:

- **day2** — `eval()` against a documented truth table, 4 of 4. OrderGuard circuit #1 is published as
  a 2-input, 1-output, 3-NAND gate computing `NOT(a AND b)`, so four calls validate the ABI, the bit
  order and the output position at once.
- **differential** — 25 of 25 combinational circuits on OrderGuard match our local evaluator on every
  swept vector, up to 33 inputs and 119 gates, with decode → encode round-trips byte-exact.

## The netlist format, as we read it

Signals are u24, big-endian. Signal 0 is constant zero and 1 is constant one; inputs are `2 .. 2+nIn-1`;
gate *i* writes signal `2+nIn+i`; the last `nOut` signals are the outputs, so the output is produced by
the last gate.

| Opcode | Record | Bytes |
|---|---|---|
| `0x00` | NAND, `u24 a`, `u24 b` | 7 |
| `0x01` | LATCH, `u24 d` | 4 |
| `0x02` | REF — `addr20`, `u64 id`, `u8 nIn`, `u8 nOut`, `nIn × u24` | variable |

Inputs to `eval()` are bit-packed **LSB first**: input 0 is bit 0 of byte 0.

`src/engine/netlist.ts` decodes, encodes and evaluates this. It refuses to locally evaluate a netlist
containing LATCH or REF rather than guessing at sequential or composed semantics — the rules in this
registry are pure Boolean, and the differential gate only claims the combinational circuits.

## Pinned reads

A receipt that says "the rule said no" is worth little. One that says "at block hash `0x…`, circuit
*n* on processor `0x…` returned these bits for these inputs" is reproducible by anyone, forever.

`src/chain/pinnedCall.ts` uses EIP-1898 — `{ blockHash, requireCanonical: true }` — with a documented
fallback: resolve the hash to a block number, call by number, then re-check that the number still
resolves to the same hash, and throw on a reorg rather than return a stale answer. Both branches are
exercised; the object form works on the public endpoint.

## Fees, read from the chain

Priced live by `npm run tapeout:plan` against the processor, not taken from documentation.

| Action | Cost |
|---|---|
| Tape out a circuit | 0.0013 OKB |
| Each NAND transistor | 0.0001 OKB |
| Protocol fee | 0.00066 OKB |
| Create your own processor | 0.0066 OKB — **not needed**; a circuit can be taped out onto an existing registered processor |

A 46-gate rule is therefore roughly 0.006 OKB plus gas.

## What we deliberately do not use

DeWEB, TapeKit, TapeSend, TapeCode and FabX are all in scope for the ecosystem and out of scope for
this build. Publishing the verifier to DeWEB and composing a reusable comparator via REF are both
written up as roadmap rather than claimed.
