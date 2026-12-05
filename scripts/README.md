# scripts/ — the generated artwork

Nothing in `docs/diagrams/` or `docs/media/` is drawn by hand. These scripts read the project's
own evidence and render SVG, then rasterise it.

| File | What it does |
|---|---|
| `facts.py` | the single source. Reads the rule registry out of the netlist bytes baked into `verifier/index.html`, the gate results out of `evidence/gates.json`, the test counts out of `evidence/tests.json`, and the tape-out and anchor rehearsals out of `evidence/`. It also **decodes and evaluates the real netlist bytes** — `_decode`, `_run`, `outcomes`, `drift` — so every count on a poster is computed from the circuit, not copied from a document |
| `poster_kit.py` | the house grammar: header bar, snapshot line, stat tiles, numbered sections, proportion bars, chips, footer rule, the 1,616-cell profile matrix, and pixel-accurate text measurement and wrapping against the real font |
| `brand.py` | the palette and the SVG canvas used by the diagrams |
| `gen-diagrams.py` | → `docs/diagrams/*.svg` |
| `gen-posters.py` | → `docs/media/*.svg` and `*.png` at 4800 px wide |

`gen-posters.py` **asserts, before it draws anything, that its own evaluator reproduces every
version's `eligibleProfiles` count as the registry states it.** If the two ever disagree it refuses
to render rather than print a number that is not true.

## Requirements

```bash
pip install pillow          # text measurement against the real font
brew install librsvg        # rsvg-convert, for SVG -> PNG   (Linux: apt install librsvg2-bin)
```

Fonts: DM Sans and a mono face, loaded from the system. Measurement happens at a fixed reference
size and is scaled, so fractional type sizes stay accurate.

## Regenerate

```bash
python3 scripts/gen-diagrams.py
python3 scripts/gen-posters.py
```

The test counts come from `npm run test:evidence`, which runs vitest with the JSON reporter and
writes `evidence/tests.json`. Run that before regenerating if the test suite has changed.

If a gate is re-run or a rule changes, re-run both — the artwork follows the evidence, and the
numbers on it will change with it.
