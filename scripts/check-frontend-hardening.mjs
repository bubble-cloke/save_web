// Frontend hardening checks: static source asserts + production build asserts
// (entry chunk split/size, fonts trimmed, no third-party logo requests) + the
// library test suite. Hermetic — no browser needed.
// Run from web/: node scripts/check-frontend-hardening.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failed = false;
const check = (name, cond, extra = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name, extra);
  if (!cond) failed = true;
};
const src = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const count = (text, needle) => text.split(needle).length - 1;

// ---------- 1. Static source assertions ----------
const app = src('src/App.jsx');
const connectBtn = src('src/components/ConnectButton.jsx');
const logoLib = src('src/lib/walletLogo.js');
const logoImg = src('src/components/LogoImg.jsx');
const css = src('src/index.css');
const html = src('index.html');
const turnstile = src('src/lib/turnstile.js');

check('App.jsx has no eager ethers import',
  !/from\s+['"]ethers['"]/.test(app) && count(app, "import('ethers')") >= 3,
  `dynamic imports=${count(app, "import('ethers')")}`);
check('App.jsx has no eager buffer import',
  !/from\s+['"]buffer['"]/.test(app) && app.includes("import('buffer')"));
check('API calls go through apiFetch with timeouts', count(app, 'apiFetch(') >= 10, `apiFetch calls=${count(app, 'apiFetch(')}`);
check('debug client-error posts are env-gated',
  count(app, "'/api/debug/client-error'") === 1 && app.includes('DEBUG_CLIENT_ERRORS') && app.includes('function debugClientError'));
check('ConnectButton is event-driven (no setInterval poll)', !connectBtn.includes('setInterval'));
check('landing lists every detected wallet (multi-wallet CTA)',
  connectBtn.includes('connectOptions(') && app.includes('connectSolana(choice)') && app.includes('connectEvm(choice)') &&
  app.includes('(choice && choice.provider)'));
check('ProcessingScreen extracted and used',
  existsSync(path.join(ROOT, 'src/components/ProcessingScreen.jsx')) && app.includes('<ProcessingScreen'));
check('BIP-39 uses bucketed suggestions', app.includes('wordSuggestions(') && !app.includes('bip39Words.filter('));
check('reload resume is gated by the app-switch marker',
  app.includes('consumeFlowHidden()') && app.includes('markFlowHidden()') && app.includes('clearFlowHidden()'));
check('wordlist fetched only for the seed flow', !app.includes("fetch('bip39-english.txt')\n      .then") || app.includes("type !== 'seed'"));
check('logos are local (no runtime hunter.io fetches)',
  !/https?:\/\/logos\.hunter\.io/.test(logoLib) && !logoLib.includes('logoApiUrl') &&
  !/hunter\.io/i.test(logoImg) && logoImg.includes('localLogoSrc'));
const logoLibForChars = src('src/lib/walletLogo.js');
const logoSlugs = [...logoLibForChars.matchAll(/^\s*'?[\w.]+'?:\s*'([\w-]+)',?\s*$/gm)].map((m) => m[1]);
check('local logo/font assets exist (real brand PNGs)',
  existsSync(path.join(ROOT, 'public/logos/google.png')) &&
  existsSync(path.join(ROOT, 'public/logos/cloudflare.png')) &&
  existsSync(path.join(ROOT, 'public/wallets/metamask.png')) &&
  existsSync(path.join(ROOT, 'public/fonts/bebas-neue-latin-400-normal.woff2')));
const logoPngs = readdirSync(path.join(ROOT, 'public/logos')).filter((f) => f.endsWith('.png'));
const walletPngs = readdirSync(path.join(ROOT, 'public/wallets')).filter((f) => f.endsWith('.png'));
check('all mapped logo/wallet slugs ship a local PNG',
  logoPngs.length >= 9 && walletPngs.length >= 9 &&
  !readdirSync(path.join(ROOT, 'public/logos')).some((f) => f.endsWith('.svg')) &&
  logoSlugs.length >= 9);
check('fonts are latin-only + Bebas preloaded',
  css.includes('@fontsource/inter/latin-400.css') && !css.includes('@fontsource/inter/400.css') &&
  html.includes('rel="preload"') && html.includes('bebas-neue-latin-400-normal.woff2'));
check('turnstile has idle preload + shared script promise',
  turnstile.includes('preloadTurnstile') && turnstile.includes('scriptPromise') && app.includes('preloadTurnstile'));

// ---------- 2. Production build ----------
const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const build = spawnSync(process.execPath, [viteBin, 'build', '--logLevel', 'warn'], { cwd: ROOT, encoding: 'utf8' });
check('vite build succeeds', build.status === 0, build.status !== 0 ? (build.stderr || build.stdout || '').slice(0, 400) : '');

const distDir = path.join(ROOT, 'dist');
const assetsDir = path.join(distDir, 'assets');
if (build.status === 0) {
  const distHtml = readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const entryName = (distHtml.match(/src="\/assets\/(index-[^"]+\.js)"/) || [])[1];
  check('entry chunk referenced by index.html', !!entryName, entryName || '(missing)');
  const assetFiles = readdirSync(assetsDir);
  if (entryName) {
    const buf = readFileSync(path.join(assetsDir, entryName));
    const raw = buf.length;
    const gz = zlib.gzipSync(buf, { level: 9 }).length;
    const text = buf.toString('utf8');
    check('entry chunk size below budget', raw < 430_000 && gz < 160_000, `${raw} B raw / ${gz} B gz (budget 430000 / 160000)`);
    check('ethers is lazily chunked (not in entry)', !text.includes('JsonRpcProvider'));
    const others = assetFiles.filter((f) => f.endsWith('.js') && f !== entryName);
    const ethersChunk = others.find((f) => readFileSync(path.join(assetsDir, f), 'utf8').includes('JsonRpcProvider'));
    check('ethers lives in an async chunk', !!ethersChunk, ethersChunk || '(none)');
  }
  const fontFiles = assetFiles.filter((f) => /\.woff2?$/.test(f));
  check('font payload trimmed (<= 12 emitted font files)', fontFiles.length <= 12, `${fontFiles.length} files`);
  const cssFile = assetFiles.find((f) => /^index-.*\.css$/.test(f));
  const distCss = cssFile ? readFileSync(path.join(assetsDir, cssFile), 'utf8') : '';
  const faceCount = (distCss.match(/@font-face/g) || []).length;
  check('CSS @font-face count trimmed (<= 6)', faceCount > 0 && faceCount <= 6, `${faceCount} faces`);
  let hunter = false;
  for (const f of assetFiles) {
    if (/\.(js|css|html)$/.test(f) && readFileSync(path.join(assetsDir, f), 'utf8').includes('hunter.io')) hunter = true;
  }
  check('no hunter.io reference in built assets', !hunter && !distHtml.includes('hunter.io'));
}

// ---------- 3. Library tests ----------
const libTests = spawnSync(process.execPath, ['--test', 'scripts/lib-tests.mjs'], { cwd: ROOT, encoding: 'utf8' });
check('lib tests pass', libTests.status === 0, libTests.status !== 0 ? (libTests.stdout + libTests.stderr).slice(-600) : '');

console.log('\n=== summary ===');
console.log(failed ? 'FRONTEND HARDENING: FAILED' : 'ALL FRONTEND HARDENING CHECKS PASS');
process.exitCode = failed ? 1 : 0;
