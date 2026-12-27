import { publicUrl } from '../content/site.js';

const env = import.meta.env || {};
const DEFAULT_MODULE = 'https://esm.sh/@walletconnect/ethereum-provider@2.26.2';

let instance = null;
let connecting = null;

export function hasWalletConnect() {
  return !!env.VITE_WALLETCONNECT_PROJECT_ID;
}

export async function getWalletConnectProvider() {
  const projectId = env.VITE_WALLETCONNECT_PROJECT_ID;
  if (!projectId) throw new Error('WalletConnect is not configured');
  if (instance) return instance;
  if (connecting) return connecting;
  const moduleUrl = env.VITE_WALLETCONNECT_MODULE_URL || DEFAULT_MODULE;
  connecting = (async () => {
    const mod = await import(/* @vite-ignore */ moduleUrl);
    const EthereumProvider = mod.EthereumProvider || mod.default;
    const provider = await EthereumProvider.init({
      projectId,
      chains: [1],
      optionalChains: [1, 10, 137, 42161, 8453, 11155111],
      showQrModal: true,
      metadata: {
        name: 'Post-Quantum Wallet Security',
        description: 'Free 2029 wallet checkup',
        url: publicUrl(),
        icons: [publicUrl() + '/og.png'],
      },
    });
    if (!provider.session) await provider.connect();
    else if (typeof provider.enable === 'function') { try { await provider.enable(); } catch {} }
    instance = provider;
    return provider;
  })().finally(() => { connecting = null; });
  return connecting;
}
