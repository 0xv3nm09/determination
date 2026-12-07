#!/usr/bin/env python3
"""
Generates the diagram SVGs for docs/diagrams/.

    python3 scripts/gen-diagrams.py

Design rules (house standard):
  - VERTICAL layout only; horizontal flows squeeze text.
  - Full-width nodes with wrapped lines; side panels carry per-step detail.
  - Dark brand theme matching the app (web/tailwind.config.js).
  - Exact row-height accounting, so nothing clips at any zoom.
  - Every figure comes from the registry or an evidence artifact (scripts/facts.py).

They render in GitHub and VS Code, and they are plain SVG: no runtime, no font
files, no external request.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from brand import (ACCENT, AMBER, BLUE, BODY, BRIGHT, DANGER, DIM, EDGE, INK, LIME, MONO, MUTED,  # noqa: E402
                   OK, RAISED, SURFACE, Canvas, header, wrap)
from facts import Facts  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "diagrams")
W = 1180
X = 40
COL = W - 2 * X


def save(name, svg):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name)
    with open(p, "w", encoding="utf-8") as f:
        f.write(svg + "\n")
    print(f"  {name:38s} {len(svg)/1024:5.1f} KiB")


# ---------------------------------------------------------------- the finding
def finding(f):
    c = Canvas(W)
    y = header(c, "The finding — what the unpublished part decides",
               f"BISP Kafaalat eligibility over its complete input space: {f.fmt(f.space)} household profiles "
               f"(101 PMT scores x 2⁴ flag combinations). Both versions are compiled circuits in the registry.")

    # the two bars
    bar_x, bar_w, bar_h = X, COL, 54
    scale = (bar_w - 240) / f.published_admits

    y += 8
    c.kicker(bar_x, y, "the rule BISP publishes — two PMT cut-offs, nothing else", fill=OK)
    y += 16
    c.rect(bar_x, y, 240 + f.published_admits * scale, bar_h, fill="#34d39926", stroke=OK, r=8)
    c.text(bar_x + 18, y + 34, f"{f.fmt(f.published_admits)} eligible", size=24, weight=800, fill=OK)
    c.text(bar_x + 250, y + 24, f"pmt ≤ {f.cutonly['thresholds']['standard']}, or pmt ≤ {f.cutonly['thresholds']['pwd']}", size=12.5, fill=BODY)
    c.text(bar_x + 250, y + 40, f"{f.cutonly['gateCount']} NAND gates · {f.cutonly['byteLength']} bytes", size=11.5, fill=MUTED, font=MONO)
    y += bar_h + 18

    c.kicker(bar_x, y, "the rule as implemented — the same cut-offs plus three exclusions", fill=AMBER)
    y += 16
    c.rect(bar_x, y, 240 + f.implemented_admits * scale, bar_h, fill="#fbbf2426", stroke=AMBER, r=8)
    c.text(bar_x + 18, y + 34, f"{f.fmt(f.implemented_admits)}", size=24, weight=800, fill=AMBER)
    c.text(bar_x + 250, y + 24, "government employee · spouse of one · large landholder", size=12.5, fill=BODY)
    c.text(bar_x + 250, y + 40, f"{f.main['gateCount']} NAND gates · {f.main['byteLength']} bytes · not found in BISP's published pages", size=11.5, fill=AMBER)
    y += bar_h + 26

    # the gap
    gap_h = 108
    c.rect(X, y, COL, gap_h, fill="#f8717118", stroke=DANGER, r=12)
    c.kicker(X + 20, y + 24, "the difference", fill=DANGER)
    c.text(X + 20, y + 62, f"{f.fmt(f.decided_by_unsourced)}", size=44, weight=800, fill=DANGER)
    xx = X + 20 + len(f.fmt(f.decided_by_unsourced)) * 27
    c.text(xx, y + 60, "household profiles are decided by criteria that were never published", size=16, weight=700)
    c.text(xx, y + 84, f"{f.decided_pct:.1f}% of everyone the published cut-offs admit. Not an estimate — every one of them is listed and exportable.",
           size=12.5, fill=BODY)
    y += gap_h + 24

    # how it is known
    c.kicker(X, y, "how that is known, and not merely asserted")
    y += 14
    cards = [
        ("BOTH VERSIONS ARE CIRCUITS", "Compiled, not described",
         ["Each version compiles to its own frozen netlist with its own",
          "SHA-256. The difference between them is computed by evaluating",
          f"both over all {f.fmt(f.space)} profiles, not by reasoning about them."], ACCENT),
        ("CHECKED AGAINST THE PUBLICATION", "An independent reference",
         ["The publication is written out in a separate module with its own",
          "literals, sharing no code or constants with the compiler —",
          "enforced in both directions by an import-graph gate."], LIME),
        ("EXHAUSTIVE, NOT SAMPLED", "The whole input space",
         [f"11 bits is small enough to enumerate, so every one of the",
          f"{f.fmt(f.space)} valid profiles is evaluated. There is no sampling",
          "error to argue about and no profile left unexamined."], BRIGHT),
    ]
    cw = (COL - 2 * 16) / 3
    top = y
    hh = 0
    for i, (k, t, lines, a) in enumerate(cards):
        hh = max(hh, c.node(X + i * (cw + 16), top, cw, k, t, lines, accent=a, title_size=14))
    y = top + hh + 22

    c.rect(X, y, COL, 46, fill=SURFACE, stroke=EDGE, r=10)
    c.text(X + 18, y + 29, "The claim is not that the rule is wrong. It is that the part that is not published decides seven eighths of it — and until now nobody outside the office could measure that.",
           size=13, fill=INK, weight=500)
    y += 46
    c.at(y)
    return c.done()


# -------------------------------------------------------------- system zones
def system(f):
    c = Canvas(W)
    y = header(c, "Determination — zones and trust boundaries",
               "What each zone owns, and what crosses between them. Dashed = synthetic, or not yet on mainnet.")
    y += 6

    zones = [
        ("ZONE 1 · APPLICANT AND PUBLIC — OWNS NOTHING: NO WALLET, NO ACCOUNT", ACCENT, [
            ("WEB APP", "Eight pages", ["registry · verify · receipt · sweep", "drift · census · ledger · stack"]),
            ("STANDALONE VERIFIER", "verifier/index.html", ["no server, no dependency", "evaluates the netlist in-browser"]),
        ]),
        ("ZONE 2 · DETERMINATION SERVICE — OWNS THE FACTS, THE GATES AND THE RECORDS", LIME, [
            ("REGISTRY", "rules as data", ["six versions, frozen bytes", "registry/rules.ts"]),
            ("THE PUBLICATION", "independent reference", ["own literals, zero shared code", "description/bisp.ts"]),
            ("ENGINE", "decode · eval · trace", ["pure NAND, one run per decision", "engine/netlist.ts"]),
            ("EVIDENCE", "hash-chained ledger", ["SHA-256 chain, recomputed", "server/ledger.ts · SQLite"]),
        ]),
        ("ZONE 3 · X LAYER MAINNET · CHAIN 196 — OWNS THE RULE AND THE PUBLIC RE-RUN PATH", BRIGHT, [
            ("PROCESSOR", "nextId · netlist · eval", ["eval() is a free read:", "no wallet, no permission"]),
            ("CIRCUIT", "the netlist bytes", ["the bytes ARE the rule", "frozen at tape-out"]),
            ("BEACON", "implementation()", ["watched against a frozen", "baseline — drift is reported"]),
            ("LEDGER ANCHOR", "anchor · attest", ["head hash on chain", "per-sender sequences"]),
        ]),
        ("ZONE 4 · INSTITUTION — OWNS APPLICANT DATA · SYNTHETIC IN THIS BUILD", DIM, [
            ("THE VECTOR", "11 bits", ["PMT score (7 bits) + four flags", "never stored with an identity"]),
        ]),
    ]

    for label, accent, nodes in zones:
        n = len(nodes)
        per_row = min(n, 4)
        nw = (COL - (per_row - 1) * 14) / per_row
        inner_h = 0
        c.kicker(X + 16, y + 26, label, fill=accent, size=10)
        box_top = y
        ny = y + 40
        for i, (k, t, lines) in enumerate(nodes):
            inner_h = max(inner_h, c.node(X + 16 + i * (nw + 14) - 0, ny, nw - 32 / per_row, k, t, lines, accent=accent, title_size=13.5))
        zh = 40 + inner_h + 18
        c.raw(f'<rect x="{X}" y="{box_top}" width="{COL}" height="{zh}" rx="14" fill="{SURFACE}" stroke="{EDGE}" stroke-width="1.2"/>')
        # the zone frame has to sit behind its children
        c.parts.insert(len(c.parts) - 1 - (len(nodes) * 6), c.parts.pop())
        y = box_top + zh
        if label.startswith("ZONE 4"):
            break
        c.line(W / 2, y + 4, W / 2, y + 26)
        y += 34

    c.at(y)
    foot = y + 10
    c.rect(X, foot, COL, 64, fill=RAISED, stroke=EDGE, r=10)
    c.text(X + 16, foot + 26, "What crosses the boundaries", size=13, weight=700)
    c.text(X + 16, foot + 46, "Zone 1 → 2: HTTPS, no auth, no wallet.   Zone 2 → 3: eth_call only, pinned by block hash (EIP-1898, requireCanonical).   Zone 1 → 3: the verifier calls eval() itself.   Nothing in Zone 2 ever signs.",
           size=11.5, fill=BODY)
    c.at(foot + 64)
    return c.done()


# ------------------------------------------------------------- decision flow
def decision(f):
    c = Canvas(W)
    y = header(c, "One determination, end to end",
               f"A pure function: applicant vector → packed bits → compiled netlist → decision bit. "
               f"The model, and any operator choice, is structurally absent.")
    y += 10

    colw = 640
    detx = X + colw + 36
    detw = COL - colw - 36

    steps = [
        ("1 · VALIDATE", "FR-03 — reject before the circuit", ACCENT,
         ["pmt must be an integer 0..100; each flag a boolean.",
          "A score of 101 is representable in 7 bits and outside the",
          "declared space, so it is refused rather than evaluated."],
         "A vector the rule would reject is rejected for the gate trace too, so the two can never diverge."),
        ("2 · PACK", "11 bits, LSB first", BRIGHT,
         ["pmt as 7 bits little-endian, then disabledMember,",
          "govtEmployee, govtEmployeeSpouse, largeLandholder.",
          "This bit order is the registry contract."],
         "Reordering a pin silently changes every determination, so the order is fixed and asserted by the Day 2 known-answer test."),
        ("3 · EVALUATE", f"{f.main['gateCount']} NAND gates, one run", LIME,
         ["Signals: 0 and 1 are constants, inputs 2..12, gate i writes",
          "2+nIn+i. The last signal is the output. The gate trace is read",
          "out of THIS run — it is not a second evaluator."],
         "A trace produced by a different evaluator could disagree with the decision it claims to explain. This one cannot."),
        ("4 · CROSS-CHECK", "against the publication, every call", AMBER,
         ["The netlist's answer is compared with the rule written",
          "independently in src/description. A disagreement throws:",
          "no determination is issued from a rule that fails its reference."],
         "This is the exhaustive sweep's guarantee, enforced at runtime on every single request rather than only in a test."),
        ("5 · PIN", "EIP-1898, requireCanonical", ACCENT,
         ["The receipt is pinned to a block hash. Same block, same state,",
          "same bytes — forever. If a node rejects the object form, the",
          "fallback re-reads the block and throws on a reorg."],
         "This is what makes a decision reproducible by a stranger with any Ethereum client, years later."),
    ]
    for k, t, a, lines, det in steps:
        top = y
        hh = c.node(X, top, colw, k, t, lines, accent=a)
        dh = c.node(detx, top, detw, "WHY", "", wrap(det, 42), accent=EDGE, title_size=1)
        y = top + max(hh, dh)
        c.line(X + colw / 2, y + 4, X + colw / 2, y + 26)
        y += 34

    # the branch
    c.kicker(X, y + 18, "then one of two paths, decided by whether the circuit is live")
    y += 30
    bw = (COL - 20) / 2
    top = y
    h1 = c.node(X, top, bw, "COMPILED — NO CIRCUIT ON CHAIN YET", "Claimed, never overstated", [
        "1. the local decision, cross-checked above",
        f"2. ENGINE ATTESTATION — byte-equivalence with on-chain eval()",
        f"   across {f.diff_circuits} live circuits (evidence/gates.json)",
        "3. CHAIN LIVENESS — a pinned eval() probe showing the path is",
        "   alive. It is NOT a check of this rule, and says so.",
    ], accent=MUTED, title_size=14)
    h2 = c.node(X + bw + 20, top, bw, "LIVE — THE CIRCUIT IS TAPED OUT", "Corroborated, or withheld", [
        "FR-02 the on-chain netlist is read back and byte-compared",
        "       with the compiled artifact BEFORE any determination",
        "FR-04 the circuit itself is evaluated on chain at the pinned",
        "       block and compared bit for bit",
        "A disagreement WITHHOLDS the verdict. If the chain cannot be",
        "reached, no determination is issued at all.",
    ], accent=OK, title_size=14)
    y = top + max(h1, h2) + 20

    c.rect(X, y, COL, 72, fill=RAISED, stroke=EDGE, r=10)
    c.text(X + 18, y + 26, "The record", size=13, weight=700)
    c.text(X + 18, y + 46, "Every determination appends one entry to a SHA-256 hash chain: entry N's hash covers entry N-1's. The receipt carries its ledger position, and opening its permalink",
           size=11.5, fill=BODY)
    c.text(X + 18, y + 62, "RECOMPUTES the stored inputs and compares — it issues nothing and appends nothing, so the same link is the same receipt however often it is followed.",
           size=11.5, fill=BODY)
    c.at(y + 72)
    return c.done()


# ----------------------------------------------------------- three-way sweep
def sweep(f):
    c = Canvas(W)
    cs = f.gate("chain-sweep").get("counts") or {}
    y = header(c, "The exhaustive sweep — three legs, and what each one proves",
               f"Every one of the {f.fmt(f.space)} valid profiles, evaluated three ways. A sweep missing a leg is labelled as "
               f"missing it; it never borrows the authority of a third.")
    y += 10

    legs = [
        ("LEG 1 · LOCAL", "The compiled netlist", ACCENT,
         ["The frozen bytes, evaluated gate by gate by the same engine",
          "that decides. Deterministic and free."],
         "Proves: the circuit computes what the circuit computes. On its own, nothing more."),
        ("LEG 2 · LOCAL, INDEPENDENT", "The rule as published", LIME,
         ["The publication written out in src/description with its own",
          "literals — no shared code, no shared constants, in either",
          "direction, enforced by an import-graph gate."],
         "Proves: the circuit implements the RULE, not merely itself. A disagreement here is a counterexample — the thing this project exists to be able to find."),
        ("LEG 3 · ON CHAIN", "X Layer's own eval()", BRIGHT,
         ["The same circuit, taped out, evaluated by the chain — every",
          "vector at ONE pinned block hash, which makes the whole sweep",
          "a single reproducible artifact.",
          "Available only once the circuit is live."],
         "Proves: a stranger with any client can re-run the identical sweep and get the identical bytes, with no access to this server."),
    ]
    colw = 640
    detx = X + colw + 36
    detw = COL - colw - 36
    for k, t, a, lines, det in legs:
        top = y
        hh = c.node(X, top, colw, k, t, lines, accent=a)
        dh = c.node(detx, top, detw, "WHAT IT PROVES", "", wrap(det, 42), accent=EDGE, title_size=1)
        y = top + max(hh, dh) + 16

    y += 6
    c.kicker(X, y, "how a disagreement is classified — because they mean different things")
    y += 14
    kinds = [
        ("netlist_vs_description", "the circuit does not implement the rule", DANGER),
        ("chain_vs_netlist", "the local engine disagrees with the chain", DANGER),
        ("chain_unavailable", "RPC weather — not evidence either way", AMBER),
        ("agree", "all legs that ran agree", OK),
    ]
    kw = (COL - 3 * 12) / 4
    top = y
    for i, (name, meaning, col) in enumerate(kinds):
        xx = X + i * (kw + 12)
        c.rect(xx, top, kw, 70, fill=RAISED, stroke=col, r=10)
        c.text(xx + 12, top + 26, name, size=11.5, weight=700, fill=col, font=MONO)
        for j, ln in enumerate(wrap(meaning, 30)):
            c.text(xx + 12, top + 44 + j * 14, ln, size=10.5, fill=BODY)
    y = top + 70 + 22

    # what has actually run
    c.rect(X, y, COL, 96, fill=SURFACE, stroke=EDGE, r=12)
    c.kicker(X + 18, y + 24, "what has actually run, read from evidence/gates.json")
    rows = [
        f"bisp · {f.gate_count('bisp','agree')} of {f.fmt(f.space)} profiles agree with the independent reference · {f.gate_count('bisp','disagree')} counterexamples",
        f"differential · {f.diff_circuits} combinational circuits on the processor match on-chain eval() on every vector the chain answered",
        f"chain-sweep · all {cs.get('vectors','—')} input vectors of circuit #{cs.get('circuitId','—')} evaluated on mainnet at one pinned block, {cs.get('answered','—')} answered",
    ]
    for i, r in enumerate(rows):
        c.text(X + 18, y + 48 + i * 17, r, size=11.5, fill=BODY)
    c.at(y + 96)
    return c.done()


# --------------------------------------------------------------- tapeout flow
def tapeout(f):
    c = Canvas(W)
    reh = f.rehearsal.get("tapeouts") or []
    y = header(c, "Tape-out — and how the circuit is proven to be the rule",
               "The only path that spends. It refuses to run in any mode but these two, and nothing is reported until it has been read back from the chain.")
    y += 10

    colw = 640
    detx = X + colw + 36
    detw = COL - colw - 36
    steps = [
        ("GUARD", "Before anything else", DANGER,
         ["Chain id must be 196. A rehearsal must be a local anvil node",
          "(web3_clientVersion is checked). Mainnet needs the exact",
          "confirmation string in the environment, or it refuses."],
         "The only code in the project that can sign lives behind this, and it is reached from the CLI alone — never from the server."),
        ("QUOTE", "Read the real fees", ACCENT,
         ["TAPEOUT_FEE, mintPrice, protocolFee, supplyCap and minted,",
          "read from the chain at a named block. Both transactions are",
          "encoded unsigned, so the plan can be inspected before a wei moves."],
         "A quote that cannot be read is reported as exactly that, never invented."),
        ("MINT", "NAND transistors", BRIGHT,
         [f"{f.main['gateCount']} NAND for the main entry, skipped entirely if the",
          "account already holds enough. Balance is checked against the",
          "total plus a gas buffer first, or it refuses."],
         "The wallet must be a plain account with no code: TapeOut's mint checks for code, so an EIP-7702-delegated wallet is treated as a contract and reverts."),
        ("TAPE OUT", "The bytes become a circuit", LIME,
         ["Simulated first, to learn the circuit id and catch a revert",
          "before paying. Then the real call."],
         "The returned id is not trusted: another tape-out may land in the same window, so the circuit is located BY ITS BYTES."),
        ("FR-02", "Read the bytes back", OK,
         ["The netlist is read back from the chain, pinned to a block",
          "hash, and byte-compared with the compiled artifact. A mismatch",
          "aborts — the circuit on chain is not the rule in the registry."],
         "This is the check every later determination repeats before it will use the circuit at all."),
        ("PROVE", f"All {f.fmt(f.space)} vectors on chain", ACCENT,
         ["Every valid profile evaluated by the chain's own eval() at one",
          "pinned block, compared with the local engine. The flow reports",
          "success only if the read-back matched AND every vector agreed."],
         "Anything less is not a tape-out that proved anything, and is recorded as such."),
    ]
    for k, t, a, lines, det in steps:
        top = y
        hh = c.node(X, top, colw, k, t, lines, accent=a)
        dh = c.node(detx, top, detw, "NOTE", "", wrap(det, 42), accent=EDGE, title_size=1)
        y = top + max(hh, dh)
        c.line(X + colw / 2, y + 4, X + colw / 2, y + 26)
        y += 34

    c.rect(X, y, COL, 92, fill=SURFACE, stroke=AMBER, r=12)
    c.kicker(X + 18, y + 24, "rehearsed on a local fork of mainnet — not mainnet", fill=AMBER)
    if reh:
        ok_n = sum(1 for t in reh if t.get("ok"))
        c.text(X + 18, y + 48, f"{len(reh)} rule versions minted and taped out against real contract code on an anvil fork of X Layer, {ok_n} of {len(reh)} fully green:", size=12, fill=INK)
        c.text(X + 18, y + 68, f"every one read back byte-identical, and every one of the {f.fmt(f.space)} vectors agreeing with the chain's own eval(). Rehearsal records are written with mode 'rehearsal-fork', which the registry refuses to load as a live circuit.",
               size=11.5, fill=BODY)
    else:
        c.text(X + 18, y + 52, "No rehearsal recorded on this install.", size=12, fill=MUTED)
    c.at(y + 92)
    return c.done()


if __name__ == "__main__":
    f = Facts()
    print("docs/diagrams/")
    save("the-497-finding.svg", finding(f))
    save("system-zones.svg", system(f))
    save("decision-flow.svg", decision(f))
    save("three-way-sweep.svg", sweep(f))
    save("tapeout-flow.svg", tapeout(f))
