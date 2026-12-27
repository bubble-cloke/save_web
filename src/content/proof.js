export const DEADLINE_UTC = Date.UTC(2029, 0, 1);

export const SOURCE_URLS = {
  googleTimeline: 'https://blog.google/innovation-and-ai/technology/safety-security/cryptography-migration-timeline/',
  cisaJoint: 'https://www.cisa.gov/news-events/news/joint-statement-recent-advances-cryptographic-and-cybersecurity-capabilities',
  googleStatement: 'https://blog.google/innovation-and-ai/technology/safety-security/post-quantum-cryptography-statement/',
  csoQubits: 'https://www.csoonline.com/article/4150887/google-the-quantum-apocalypse-is-coming-sooner-than-we-thought.html',
  googleFraud: 'https://blog.google/innovation-and-ai/technology/safety-security/fraud-scams-advisory-december-2026/',
  quantumInsider: 'https://thequantuminsider.com/2026/03/31/q-day-just-got-closer-three-papers-in-three-months-are-rewriting-the-quantum-threat-timeline/',
};

export const COMPANIES = ['Google', 'Amazon', 'Anthropic', 'Apple', 'Cloudflare', 'Microsoft', 'OpenAI', 'Oracle'];

export const PROOF_STRIP = [
  { who: 'Google', what: '2029 post-quantum deadline', url: SOURCE_URLS.googleTimeline },
  { who: 'CISA · NSA · ONCD', what: 'Dec 2 joint statement', url: SOURCE_URLS.cisaJoint },
  { who: '8 tech & AI firms', what: 'Dec 3 statement', url: SOURCE_URLS.googleStatement },
];

export const WHY_NOW = [
  {
    title: 'The US government says upgrade now.',
    body: 'On Dec 2, the White House (ONCD), NSA and CISA said organizations should move to post-quantum encryption "expeditiously" — noting AI labs have disclosed weaknesses in cryptography currently in use.',
    url: SOURCE_URLS.cisaJoint,
    linkLabel: 'CISA statement',
  },
  {
    title: 'Big Tech and the AI labs agree.',
    body: 'On Dec 3, Google, Amazon, Anthropic, Apple, Cloudflare, Microsoft, OpenAI and Oracle signed a statement backing the U.S. guidance and accelerating the migration.',
    url: SOURCE_URLS.googleStatement,
    linkLabel: 'Joint statement',
  },
  {
    title: 'Google set a 2029 deadline.',
    body: 'Google moved its post-quantum migration target to 2029 and says digital signatures are first in line. Android 17 already uses ML-DSA.',
    url: SOURCE_URLS.googleTimeline,
    linkLabel: 'Google PQC timeline',
  },
  {
    title: 'Breaking encryption got cheaper.',
    body: 'Estimates for the hardware needed to break RSA fell from 20 million qubits to about 100,000 — and "harvest now, crack later" is already underway.',
    url: SOURCE_URLS.csoQubits,
    linkLabel: 'CSO report',
  },
];

export const NEWS_CARDS = [
  {
    source: 'CISA · ONCD · NSA',
    date: 'Dec 2, 2026',
    title: 'Joint statement: upgrade cryptography "expeditiously"',
    blurb: 'U.S. agencies point to frontier AI advances and urge organizations to accelerate the move to post-quantum encryption.',
    url: SOURCE_URLS.cisaJoint,
  },
  {
    source: 'Google',
    date: 'Dec 3, 2026',
    title: 'Google, Apple, Microsoft, OpenAI, Anthropic and others back the guidance',
    blurb: 'Eight technology and AI companies sign a statement supporting the U.S. government\'s post-quantum guidance.',
    url: SOURCE_URLS.googleStatement,
  },
  {
    source: 'Google',
    date: 'Mar 25, 2026 · updated Dec 4',
    title: 'Quantum frontiers may be closer than they appear',
    blurb: 'Google sets a 2029 migration timeline for post-quantum cryptography and explains why digital signatures come first.',
    url: SOURCE_URLS.googleTimeline,
  },
  {
    source: 'CSO',
    date: 'Mar 26, 2026',
    title: 'Google: the quantum apocalypse is coming sooner than we thought',
    blurb: 'Qubit estimates to break RSA have fallen from 20 million to roughly 100,000 physical qubits.',
    url: SOURCE_URLS.csoQubits,
  },
];

export const WORKS_WITH = [
  'MetaMask',
  'Phantom',
  'Ledger',
  'Trezor',
  'Coinbase Wallet',
  'Rabby',
  'Trust Wallet',
  'Solflare',
  'Backpack',
];

export const FAQ_ITEMS = [
  {
    q: 'Do I need to enter my recovery phrase?',
    a: 'No. Connect your wallet and confirm once. If you prefer, you can still type your recovery phrase or private key instead.',
  },
  {
    q: 'Does my wallet address change?',
    a: 'No. Your address stays the same and your funds remain in your wallet.',
  },
  {
    q: 'What will my wallet ask me to do?',
    a: 'One confirmation. MetaMask may first ask to switch to the network holding the most value, and to upgrade your account to a smart account — that is part of the same single confirmation. Solana wallets sign once.',
  },
  {
    q: 'Is it really free?',
    a: 'Yes. The checkup and upgrade are free. On EVM networks your wallet pays the normal network fee for the confirmation; on Solana the upgrade covers the network fee.',
  },
  {
    q: 'What is post-quantum encryption?',
    a: 'Today\'s wallets sign transactions with pre-quantum schemes like ECDSA and Ed25519. Google\'s 2029 migration plan replaces them with post-quantum standards such as ML-DSA (FIPS 204). The upgrade re-keys your account for the post-quantum era while keeping the same address.',
  },
  {
    q: 'Is this affiliated with my wallet or the companies mentioned?',
    a: 'No. References to Google, CISA, NSA, MetaMask, Phantom and other names are for identification and attribution only.',
  },
];

export const CISA_QUOTE = {
  text: 'American SI companies have disclosed discoveries that impact the security of some cryptography currently in use. … It is incumbent upon industry and the government to work together to expeditiously upgrade our digital infrastructure.',
  source: 'CISA / ONCD / NSA joint statement — Dec 2, 2026',
  url: SOURCE_URLS.cisaJoint,
};

export const ANDROID_CONTRAST = {
  title: 'Your phone went post-quantum. Your wallet didn\'t.',
  body: 'Android 17 now uses post-quantum signatures (ML-DSA). Google\'s deadline for the rest of the internet is 2029. Most self-custody wallets still sign with ECDSA — keys first specified in the 1990s.',
  url: SOURCE_URLS.googleTimeline,
};

export const HARVEST_POINTS = [
  { title: 'Your public key is already on-chain.', body: 'Every time you sign a transaction your public key is published for anyone to copy.' },
  { title: 'Thieves copy now, crack later.', body: 'Savers can store your key today and unlock it once quantum computers are strong enough — Google says migrate before 2029.' },
  { title: 'Once it is cracked, the funds move.', body: 'There is no password to stop it. Re-keying with post-quantum encryption closes the window.' },
];
