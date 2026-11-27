# Third-party notices

Determination is MIT licensed. It depends on the following third-party software, each under its own
licence. No third-party trademark is presented as ours.

## Runtime

| Package | Licence | Used for |
|---|---|---|
| [viem](https://github.com/wevm/viem) | MIT | X Layer JSON-RPC, ABI encoding/decoding, EIP-1898 pinned reads |
| [fastify](https://github.com/fastify/fastify) | MIT | HTTP server |
| [@fastify/static](https://github.com/fastify/fastify-static) | MIT | Serving the built web app |
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | MIT | Ledger, determinations, sweeps, census cache |
| [react](https://github.com/facebook/react) / [react-dom](https://github.com/facebook/react) | MIT | Web app |
| [lucide-react](https://github.com/lucide-icons/lucide) | ISC | Icons |

## Build and test

| Package | Licence |
|---|---|
| [typescript](https://github.com/microsoft/TypeScript) | Apache-2.0 |
| [vite](https://github.com/vitejs/vite) · [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react) | MIT |
| [vitest](https://github.com/vitest-dev/vitest) | MIT |
| [tsx](https://github.com/privatenumber/tsx) | MIT |
| [tailwindcss](https://github.com/tailwindlabs/tailwindcss) · [postcss](https://github.com/postcss/postcss) · [autoprefixer](https://github.com/postcss/autoprefixer) | MIT |
| [solc](https://github.com/ethereum/solidity) (anchor contract only) | GPL-3.0 — used as a compiler; its output is not a derivative work |

## External services and protocols

| Thing | Note |
|---|---|
| TapeOut protocol | Third-party, upgradeable and not independently audited. Read-only in normal operation. Trademarks belong to their owners |
| X Layer / OKX | Public RPC endpoints, read-only. Trademarks belong to their owners |
| BISP (Benazir Income Support Programme) | Published pages are quoted with attribution and linked. No affiliation with or endorsement by BISP is claimed or implied |
| [anvil](https://github.com/foundry-rs/foundry) (Foundry) | MIT/Apache-2.0 — local fork rehearsals only, never a dependency of the server |

Run `npm ls --omit=dev` for the exact resolved tree of the shipping dependencies.
