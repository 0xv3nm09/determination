#!/usr/bin/env python3
"""
The facts the generated images are allowed to state.

Everything here is READ from an artifact: the registry comes out of
verifier/index.html (which the compiler itself generates), the gate results out
of evidence/gates.json, the rehearsal out of evidence/*rehearsal*.json. No
number in a poster or diagram is typed by hand, for the same reason none is
typed into the web app: a figure that cannot go stale is a figure that cannot
be checked.
"""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _read(p, default=None):
    try:
        with open(os.path.join(ROOT, p), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def rules():
    """The registry, lifted from the generated verifier page."""
    p = os.path.join(ROOT, "verifier", "index.html")
    with open(p, encoding="utf-8") as f:
        html = f.read()
    m = re.search(r"const RULES = (\[.*?\]);\s*\n", html, re.S)
    if not m:
        raise SystemExit("verifier/index.html has no baked registry — run `npm run build:verifier` first")
    return json.loads(m.group(1))


def gates():
    return _read("evidence/gates.json", {}) or {}


def rehearsal():
    return _read("evidence/tapeout-rehearsal.json", {}) or {}


def anchor_rehearsal():
    return _read("evidence/anchor-rehearsal-run.json", {}) or {}


def live_circuits():
    """Circuits actually taped out on X Layer mainnet, by circuit id."""
    rows = _read("evidence/circuit-live.json", []) or []
    rows = rows if isinstance(rows, list) else [rows]
    return sorted((r for r in rows if r.get("mode") == "mainnet"),
                  key=lambda r: int(r.get("circuitId") or 0))


def anchor_live():
    return _read("evidence/anchor-live.json", {}) or {}


class Facts:
    def __init__(self):
        self.rules = rules()
        self.gates = gates()
        self.rehearsal = rehearsal()
        self.anchor = anchor_rehearsal()
        self.live = live_circuits()
        self.anchor_live = anchor_live()
        self.tests = tests()
        self.main = next(r for r in self.rules if r["kind"] == "main")
        self.cutonly = next(r for r in self.rules if r["kind"] == "comparison")
        self.whatifs = [r for r in self.rules if r["kind"] == "what-if"]

    # --- the headline ---
    @property
    def profiles(self):
        return self.main["eligibleProfiles"]

    @property
    def space(self):
        # 101 PMT scores x 2^4 flags, as the rule declares it
        return 101 * 2 ** 4

    @property
    def published_admits(self):
        return self.cutonly["eligibleProfiles"]

    @property
    def implemented_admits(self):
        return self.main["eligibleProfiles"]

    @property
    def decided_by_unsourced(self):
        return self.published_admits - self.implemented_admits

    @property
    def decided_pct(self):
        return 100.0 * self.decided_by_unsourced / self.published_admits

    # --- gates ---
    def gate(self, name):
        return self.gates.get(name, {})

    def gate_count(self, name, key, default=0):
        return (self.gate(name).get("counts") or {}).get(key, default)

    @property
    def diff_circuits(self):
        g = self.gate("differential").get("counts") or {}
        return int(g.get("circuitsPass", 0)) + int(g.get("circuitsPartial", 0))

    @property
    def gates_pass(self):
        return sum(1 for g in self.gates.values() if g.get("status") == "PASS")

    @property
    def gates_total(self):
        return len(self.gates) or 6

    def fmt(self, n):
        return f"{int(n):,}"


if __name__ == "__main__":
    f = Facts()
    print(f"rules            {len(f.rules)}")
    print(f"space            {f.fmt(f.space)}")
    print(f"published admits {f.fmt(f.published_admits)}")
    print(f"implemented      {f.fmt(f.implemented_admits)}")
    print(f"unsourced decide {f.fmt(f.decided_by_unsourced)}  ({f.decided_pct:.1f}%)")
    print(f"main             {f.main['gateCount']} NAND / {f.main['byteLength']} bytes / sha {f.main['netlistSha256'][:12]}")
    print(f"gates            {f.gates_pass}/{f.gates_total} PASS")
    print(f"differential     {f.diff_circuits} circuits")
    print(f"chain-sweep      {f.gate_count('chain-sweep','answered')}/{f.gate_count('chain-sweep','vectors')} @ circuit #{f.gate_count('chain-sweep','circuitId')}")
    print(f"rehearsal        {len(f.rehearsal.get('tapeouts', []))} tapeouts on a fork")


# ---------------------------------------------------------------- evaluation
def _decode(hex_s):
    """NAND-only netlist decode — the same codec the verifier page ships."""
    b = bytes.fromhex(hex_s[2:])
    out, i = [], 0
    while i < len(b):
        op = b[i]; i += 1
        if op == 0x00:
            a = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2]; i += 3
            c = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2]; i += 3
            out.append((a, c))
        else:
            raise ValueError(f"opcode 0x{op:02x} is not NAND")
    return out


def _run(records, n_in, bits):
    s = [False, True] + list(bits)
    for a, c in records:
        s.append(not (s[a] and s[c]))
    return s[-1]


def _vectors():
    """The declared space, in canonical order: by pmt, then by flags."""
    for pmt in range(101):
        for flags in range(16):
            bits = [bool((pmt >> i) & 1) for i in range(7)] + [
                bool(flags & 1), bool(flags & 2), bool(flags & 4), bool(flags & 8)
            ]
            yield pmt, flags, bits


def outcomes(rule):
    """Every profile's verdict under one version, from its actual netlist bytes."""
    rec = _decode(rule["netlistHex"])
    return [_run(rec, 11, bits) for _, _, bits in _vectors()]


def drift(a, b):
    """Exactly who crosses the line between two versions. gained = eligible
    under b but not a."""
    oa, ob = outcomes(a), outcomes(b)
    gained = sum(1 for x, y in zip(oa, ob) if not x and y)
    lost = sum(1 for x, y in zip(oa, ob) if x and not y)
    return {"gained": gained, "lost": lost, "moved": gained + lost,
            "unchanged": len(oa) - gained - lost, "total": len(oa)}


def tests():
    """The real vitest summary, written by `npm test -- --reporter=json`."""
    return _read("evidence/tests.json", {}) or {}
