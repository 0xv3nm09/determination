# Deploy — five ways to run it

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

## 4 — The standalone verifier, on any static host

```bash
npm run build:verifier      # -> verifier/index.html, one file, no dependencies
```

That file is the product's argument without the product: it carries every rule's netlist bytes,
evaluates them in the browser, checks them against the rule written out inside the page, and calls
X Layer's `eval()` directly. It makes no request to any host but the RPC, so it needs no server at
all and can go anywhere static:

- **Served by this app itself, at `/verifier`** — registered as a second static mount in
  `src/server/app.ts`, so a deployment has a working verifier URL with no Pages and no extra
  infrastructure. This is the link the Stack page points at.
- **Straight from the repository** — a judge can open it off disk, no install.
- **GitHub Pages** — publish `verifier/` and the project has a live access link at no cost and with
  no infrastructure. This is the cheapest way to satisfy a submission that asks for one.
- **TapeOut DeWEB** — a circuit's container *is* the site, so the page can live on X Layer itself.

`test/verifier.test.ts` runs all 1,616 profiles through the page's own functions for every rule
version and requires the eligible counts to equal the server's, so the page cannot drift from the
registry it describes.

### On DeWEB specifically

Not done yet, and the numbers below come from other Accelerate entrants' repositories rather than
from official documentation or from our own run — treat them as the right order of magnitude and
confirm before spending. Reported: a gateway serves a site at a name like
`<circuit>-<n>-<processor>.tapekit.org`, reading every file from the `SiteRegistry` contract and
checking it against the SHA-256 stored alongside; **opening a circuit's container is the dominant
cost at around 0.08 OKB**, which is roughly ten times a tape-out; publishing a small static console
has been reported at well under a thousandth of an OKB across a handful of transactions; and name
binding is currently free because `DomainBinding.monthlyFee()` returns zero.

What that buys, beyond a link: DeWEB is a second TapeOut capability rather than a second host, and
the page it would serve is the one that needs no operator. The ordinary tape-out comes first — a
site with no circuit behind it proves nothing.

## 5 — A server

```bash
cp .env.example .env     # bind 127.0.0.1; a same-box proxy reaches it there. Leave the key fields empty
npm ci && npm ci --prefix web     # two package.json files, two lockfiles
npm run build:web && npm run seed && npm start
```

Put TLS and a reverse proxy in front; the app binds `127.0.0.1` by default on purpose. Persist
`data/` for the ledger. `RATE_LIMIT_PER_MIN` caps determinations per IP, because every determination
appends a ledger row. Behind the proxy, set `TRUST_PROXY=1` or every visitor shares the proxy's
rate-limit bucket, and `PUBLIC_DEMO=1` for the judge-facing limits.

On Ubuntu, [`deploy/vm.sh`](../deploy/vm.sh) does all of it — node, clone, install, build, seed,
`.env`, a systemd unit, and a caddy block with a free sslip.io TLS name — and is safe to re-run
after every push:

```bash
sudo bash deploy/vm.sh 139.84.166.142
# → https://determination.139-84-166-142.sslip.io
```

While the repo is private, `git clone` on the server cannot work; deploy the way the live box was
deployed on 2026-12-06: `rsync` the tree (minus `.git`, `node_modules`, `data`, `.env`), build
`web/dist` on the operator machine and rsync that too (the box has well under 1 GB free RAM, so
vite builds elsewhere), then `npm ci`, seed once, `.env`, systemd, and append the caddy block —
validating the config before any reload. That deployment is live:
**https://determination.139-84-166-142.sslip.io**

## Publishing to mainnet (optional, spends OKB)

```bash
npm run tapeout:plan                 # the exact unsigned transaction and live fees — spends nothing
TAPEOUT_PRIVATE_KEY=0x… TAPEOUT_SPEND_CONFIRM=SPEND-OKB-ON-XLAYER-MAINNET \
  npm run tapeout:execute -- --all
```

Both operator CLIs also read the key and confirmation from `.env` if it exists — inline
variables on the command line always win over the file, so a stale `.env` line can never
override an explicit one.

Roughly 0.006 OKB per 46-gate circuit. Use an account with **no code at its address**. After it lands,
the circuit's bytes are read back and byte-compared before the registry will call it live.

## Environment

All optional; see [`.env.example`](../.env.example) for the full list with notes. The ones that matter:
`PORT` (19600), `HOST`, `X_LAYER_RPC`, `RATE_LIMIT_PER_MIN`, and the two `*_PRIVATE_KEY` /
`*_SPEND_CONFIRM` pairs used only by the operator CLIs.
