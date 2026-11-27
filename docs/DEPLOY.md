# Deploy — four ways to run it

Nothing here needs a wallet or credentials. The server never signs and never spends; only the two
operator CLIs can broadcast, and they refuse without an explicit spend confirmation.

## 1 — Localhost, full product

```bash
npm install
npm run seed          # registry, determinations, sweep, census — alive on first open
npm run build:web
npm start             # http://127.0.0.1:19600
```

`npm run seed` matters: without it a reviewer opens an empty ledger and an empty census. With it,
every page is populated before anything is clicked.

Verify as you go:

```bash
npm test              # 179 tests, no network
npm run gates         # six gates, live against X Layer mainnet (~2 min)
npm run check         # tsc --noEmit
```

## 2 — Offline / read-only

The app serves from `data/health-snapshot.json` when the chain is unreachable, and labels every
affected result **unverified against live chain** rather than presenting it as verified. To see that
path, start the server with no network, or point `X_LAYER_RPC` at an unreachable host.

Nothing silently degrades: the banner is the product working correctly, not failing.

## 3 — Fork rehearsal, for the flows that spend

```bash
anvil --fork-url https://rpc.xlayer.tech --chain-id 196      # terminal 1
npm run tapeout:rehearse -- --all                            # terminal 2
npm run anchor:rehearse
```

Real TapeOut contracts, real protocol state, free unlimited writes. A fresh key is generated and
funded per rehearsal — **do not use anvil's default accounts**, whose addresses are EIP-7702 delegated
on mainnet, which the mint path refuses.

Rehearsal records are written with `mode: 'rehearsal-fork'` and the registry refuses to load them as
live circuits. Only `ALLOW_REHEARSAL_LIVE=1` overrides that, and only for a rehearsal's own run.

## 4 — A server

```bash
cp .env.example .env     # set HOST=0.0.0.0 behind a reverse proxy; leave the key fields empty
npm ci && npm run build:web
npm start
```

Put TLS and a reverse proxy in front; the app binds `127.0.0.1` by default on purpose. Persist
`data/` for the ledger. `RATE_LIMIT_PER_MIN` caps determinations per IP, because every determination
appends a ledger row.

## Publishing to mainnet (optional, spends OKB)

```bash
npm run tapeout:plan                 # the exact unsigned transaction and live fees — spends nothing
TAPEOUT_PRIVATE_KEY=0x… TAPEOUT_SPEND_CONFIRM=SPEND-OKB-ON-XLAYER-MAINNET \
  npm run tapeout:execute -- --all
```

Roughly 0.006 OKB per 46-gate circuit. Use an account with **no code at its address**. After it lands,
the circuit's bytes are read back and byte-compared before the registry will call it live.

## Environment

All optional; see [`.env.example`](../.env.example) for the full list with notes. The ones that matter:
`PORT` (19600), `HOST`, `X_LAYER_RPC`, `RATE_LIMIT_PER_MIN`, and the two `*_PRIVATE_KEY` /
`*_SPEND_CONFIRM` pairs used only by the operator CLIs.
