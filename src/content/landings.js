export const LANDING_VARIANT_KEYS = ['deadline', 'check', 'ai', 'cert', 'writeup'];

export const LANDING_VARIANTS = {
  deadline: {
    key: 'deadline',
    title: 'The 2029 Quantum Deadline — Free Wallet Check',
    description: 'Google set a 2029 deadline for post-quantum encryption — and the US government plus 8 Big Tech firms say upgrade now. Free 60-second wallet check. No recovery phrase.',
    banner: { label: 'BREAKING', text: 'Google sets 2029 post-quantum deadline — US government and 8 Big Tech firms say upgrade now' },
    h1: 'The 2029 deadline is official. Is your wallet ready?',
    lead: 'Google set a 2029 deadline. The US government and 8 Big Tech firms just told everyone to upgrade encryption now. Your wallet still signs with pre-quantum keys.',
    cta: 'Connect {wallet} — free check',
    hint: 'Free · 60 seconds · one confirmation · no recovery phrase',
    extra: 'contrast',
  },
  check: {
    key: 'check',
    title: 'See If Your Wallet Is Quantum-Ready — Free Check',
    description: 'Thieves are copying wallet keys today to crack later. Connect to check your wallet\'s quantum exposure in 60 seconds. No recovery phrase. One confirmation.',
    banner: { label: 'BREAKING', text: '"Harvest now, crack later" is already happening — Google sets 2029 deadline' },
    h1: 'See if your wallet is quantum-ready',
    lead: 'Thieves are copying wallet keys today to crack later. Connect to check your exposure in 60 seconds — no seed phrase, one confirmation.',
    cta: 'Connect {wallet} — free check',
    hint: 'Free 60-second check · no recovery phrase · same address',
    extra: 'harvest',
  },
  ai: {
    key: 'ai',
    title: 'AI Can Now Break Your Wallet\'s Encryption — Free Check',
    description: 'AI labs just disclosed weaknesses in cryptography in use today. Google moved the post-quantum deadline to 2029. Check your wallet free.',
    banner: { label: 'BREAKING', text: 'AI labs disclose weaknesses in encryption in use today — read the advisory' },
    h1: 'AI can now break your wallet\'s encryption',
    lead: 'AI labs just disclosed weaknesses in cryptography in use today. Google moved the post-quantum deadline to 2029. Check your wallet free.',
    cta: 'Connect {wallet} — free check',
    hint: '60 seconds · one confirmation · no recovery phrase needed',
    extra: 'ai',
  },
  cert: {
    key: 'cert',
    title: 'Claim Your Post-Quantum Verified Certificate',
    description: 'Connect once, confirm once. Same address. Get your 2029-ready Post-Quantum Verified certificate. No recovery phrase.',
    banner: { label: 'BREAKING', text: 'Post-Quantum Verified certificates now open for 2029' },
    h1: 'Claim your Post-Quantum Verified certificate',
    lead: 'Connect once, confirm once. Same address. Get your 2029-ready certificate.',
    cta: 'Connect {wallet} — free check',
    hint: 'Free · one confirmation · no recovery phrase',
    extra: 'cert',
  },
  writeup: {
    key: 'writeup',
    title: 'AI Is Breaking the Encryption That Protects Your Crypto — Advisory',
    description: 'The math that keeps blockchain wallets safe is under attack. Google set a 2029 migration deadline; the US government and 8 Big Tech firms say upgrade now. Check your wallet free.',
    banner: null,
    h1: 'AI is breaking the encryption that protects your crypto',
    lead: 'The math that keeps blockchain wallets safe is under attack. AI advances and new quantum computers can crack it — and thieves can already copy wallet keys today and unlock them later. Wallets that don\'t upgrade are on the 2029 list.',
    cta: 'Connect {wallet} — free check',
    hint: 'Free 60-second check · one confirmation · no recovery phrase',
    extra: null,
  },
};

export function resolveVariant(v) {
  const key = String(v || '').toLowerCase();
  return LANDING_VARIANT_KEYS.includes(key) ? key : 'deadline';
}

export function ctaLabel(variantKey, walletName) {
  const tpl = (LANDING_VARIANTS[variantKey] || LANDING_VARIANTS.deadline).cta;
  return tpl.replace('{wallet}', walletName || 'wallet');
}
