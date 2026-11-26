import {
  createPublicClient,
  createWalletClient,
  defineChain,
  fallback,
  http,
  type Account,
  type PublicClient,
  type Transport,
  type WalletClient,
} from 'viem';

/**
 * X Layer — OKX's EVM L2, chain id 196.
 * Two public read endpoints; `fallback` transparently fails over between them.
 * The public RPC is rate-limited (100 req/s per IP, undocumented local throttling
 * in practice) and may prune historical state — every repeated read must go
 * through the cache layer, never straight to the chain.
 */
export const PRIMARY_RPC = process.env.X_LAYER_RPC ?? 'https://rpc.xlayer.tech';
const SECONDARY_RPC = 'https://xlayerrpc.okx.com';

export const xLayer = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: {
    default: { http: [PRIMARY_RPC] },
  },
  blockExplorers: {
    default: { name: 'OKLink', url: 'https://www.oklink.com/x-layer' },
  },
});

/** A node on this machine — an anvil fork of mainnet or a dev chain. */
export function isLocalRpc(url: string): boolean {
  try {
    return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

const httpOptions = { retryCount: 2, retryDelay: 400, timeout: 15_000 } as const;

/**
 * The default read client. A local node NEVER fails over to a public
 * endpoint: a rehearsal against a fork must not quietly read mainnet.
 */
export const client = createPublicClient({
  chain: xLayer,
  transport: isLocalRpc(PRIMARY_RPC)
    ? http(PRIMARY_RPC, httpOptions)
    : fallback([http(PRIMARY_RPC, httpOptions), http(SECONDARY_RPC, httpOptions)]),
});

/** A read client bound to one RPC URL. */
export function createPublic(rpcUrl: string): PublicClient {
  return createPublicClient({ chain: xLayer, transport: http(rpcUrl, httpOptions) });
}

/**
 * A read client and a signing client bound to one RPC URL. The account is a
 * local Account (from a private key): signing always happens here, never on
 * the node.
 */
export function createClients(rpcUrl: string, account: Account): {
  publicClient: PublicClient;
  walletClient: WalletClient<Transport, typeof xLayer, Account>;
} {
  const transport = http(rpcUrl, httpOptions);
  return {
    publicClient: createPublicClient({ chain: xLayer, transport }),
    walletClient: createWalletClient({ account, chain: xLayer, transport }),
  };
}

/** Addresses fixed by the registry entry — see docs/registry.md. */
export const FACTORY = '0x1f09DAeFA827f02CBb40967cc91b259763760761' as const;
export const ORDERGUARD = '0x57F319CF056F72F48cF1dbb670F2A3DB007Aa355' as const;
