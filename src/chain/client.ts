import { createPublicClient, defineChain, fallback, http } from 'viem';

/**
 * X Layer — OKX's EVM L2, chain id 196.
 * Two public read endpoints; `fallback` transparently fails over between them.
 * The public RPC is rate-limited (100 req/s per IP, undocumented local throttling
 * in practice) and may prune historical state — every repeated read must go
 * through the cache layer, never straight to the chain.
 */
export const xLayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        process.env.X_LAYER_RPC ?? 'https://rpc.xlayer.tech',
        'https://xlayerrpc.okx.com',
      ],
    },
  },
  blockExplorers: {
    default: { name: 'OKLink', url: 'https://www.oklink.com/x-layer' },
  },
});

export const client = createPublicClient({
  chain: xLayer,
  transport: fallback([
    http(process.env.X_LAYER_RPC ?? 'https://rpc.xlayer.tech', {
      retryCount: 2,
      retryDelay: 400,
      timeout: 15_000,
    }),
    http('https://xlayerrpc.okx.com', {
      retryCount: 2,
      retryDelay: 400,
      timeout: 15_000,
    }),
  ]),
});

/** Addresses fixed by the registry entry — see docs/registry.md. */
export const FACTORY = '0x1f09DAeFA827f02CBb40967cc91b259763760761' as const;
export const ORDERGUARD = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355' as const;
