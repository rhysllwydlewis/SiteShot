import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const failures = [];
const notes = [];

function filePath(file) {
  return path.join(root, file);
}

function exists(file) {
  return fs.existsSync(filePath(file));
}

function read(file) {
  return fs.readFileSync(filePath(file), 'utf8');
}

function readJson(file) {
  try {
    return JSON.parse(read(file));
  } catch (error) {
    fail(`${file} is not valid JSON: ${error.message}`);
    return null;
  }
}

function fail(message) {
  failures.push(message);
}

function note(message) {
  notes.push(message);
}

function hasNsisTarget(targets) {
  return Array.isArray(targets) && targets.some(target => {
    if (typeof target === 'string') return target === 'nsis';
    return target?.target === 'nsis';
  });
}

function hasDirTarget(targets) {
  return Array.isArray(targets) && targets.some(target => {
    if (typeof target === 'string') return target === 'dir';
    return target?.target === 'dir';
  });
}

const requiredFiles = [
  'package.json',
  'README.md',
  'README FIRST - WINDOWS.txt',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'docs/INSTALLER.md',
  'docs/RELEASE.md',
  'docs/ROADMAP.md',
  'docs/SAFETY.md',
  'docs/TROUBLESHOOTING.md',
  '.gitignore',
  '.github/dependabot.yml',
  '.github/pull_request_template.md',
  '.github/ISSUE_TEMPLATE/bug_report.md',
  '.github/ISSUE_TEMPLATE/feature_request.md',
  '.github/workflows/ci.yml',
  '.github/workflows/build-windows-exe.yml',
  '.github/workflows/release-windows.yml',
  '.github/workflows/run-ultra-audit.yml',
  'examples/eventflow.ultra-audit.json',
  'examples/eventflow-public.ultra-audit.json',
  'examples/eventflow-full.ultra-audit.json',
  'scripts/config-smoke-check.mjs',
  'scripts/installer-smoke-check.mjs',
  'scripts/preflight-check.mjs',
  'BUILD WINDOWS INSTALLER.bat',
  'BUILD WINDOWS EXE.bat',
  'src/lib/playwright-runtime.mjs',
  'src/lib/crawler.mjs'
];

for (const file of requiredFiles) {
  if (!exists(file)) fail(`Missing required file: ${file}`);
}

if (failures.length) {
  console.error('\nPre-merge check failed before file content validation:\n');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

const pkg = readJson('package.json');
const version = pkg?.version;
const build = pkg?.build || {};
const win = build.win || {};
const nsis = build.nsis || {};
const targets = win.target || [];
const packagedFiles = Array.isArray(build.files) ? build.files : [];
const extraResources = Array.isArray(build.extraResources) ? build.extraResources : [];

if (!version) fail('package.json is missing a version.');
if (pkg?.name !== 'siteshot-auditor-studio-ultra') fail('package.json name does not match the product package name.');

for (const script of ['check', 'preflight', 'verify', 'check:repo', 'check:config', 'check:installer', 'install:browsers:bundled', 'dist:installer', 'installer:win', 'audit:eventflow', 'audit:eventflow:public', 'audit:eventflow:full']) {
  if (!pkg?.scripts?.[script]) fail(`Missing npm script: ${script}`);
}

if (!pkg?.scripts?.verify?.includes('npm run check:config')) fail('verify should run config smoke checks.');
if (!pkg?.scripts?.verify?.includes('npm run check:installer')) fail('verify should run installer smoke checks.');
if (!pkg?.scripts?.verify?.includes('npm run preflight')) fail('verify should run preflight checks.');
if (!pkg?.scripts?.['dist:installer']?.includes('install:browsers:bundled')) fail('dist:installer should bundle Playwright browsers before packaging.');
if (!pkg?.scripts?.['dist:installer']?.includes('electron-builder --win nsis --x64')) fail('dist:installer should build the Windows NSIS x64 installer.');
if (!pkg?.scripts?.['install:browsers:bundled']?.includes('PLAYWRIGHT_BROWSERS_PATH=playwright-browsers')) fail('install:browsers:bundled should install browsers into playwright-browsers.');
if (!pkg?.devDependencies?.['cross-env']) fail('cross-env should be present for cross-platform bundled browser installation.');

if (build.appId !== 'uk.siteshot.auditorstudio') fail('package.json build.appId should remain stable.');
if (build.productName !== 'SiteShot Auditor Studio') fail('package.json build.productName should remain stable.');
if (build.artifactName !== 'install.${ext}') fail('Windows installer artifact should be named install.exe.');
if (build.directories?.output !== 'release') fail('Windows installer output should be the release folder.');
if (build.asar !== false) fail('asar should stay disabled for packaged audit engine access.');
if (!build.nsis) fail('NSIS config should be present for the Windows installer.');
if (!hasNsisTarget(targets)) fail('Windows build should include the NSIS installer target.');
if (hasDirTarget(targets)) fail('Windows build should not expose a separate dir target as a release package.');
if (win.requestedExecutionLevel !== 'asInvoker') fail('Windows app should request asInvoker by default.');
if (nsis.createDesktopShortcut !== 'always') fail('Installer should create a desktop shortcut.');
if (nsis.createStartMenuShortcut !== true) fail('Installer should create a Start Menu shortcut.');
if (nsis.shortcutName !== 'SiteShot Auditor Studio') fail('Installer shortcut name should match the product name.');
if (nsis.runAfterFinish !== true) fail('Installer should offer to launch after install.');

for (const packagedFile of ['desktop/**/*', 'src/**/*', 'bin/**/*', 'docs/**/*', 'scripts/**/*', 'package.json', 'README.md', 'README FIRST - WINDOWS.txt']) {
  if (!packagedFiles.includes(packagedFile)) fail(`Packaged app should include: ${packagedFile}`);
}
if (packagedFiles.includes('node_modules/playwright-core/.local-browsers/**/*')) fail('Browser runtime should be packaged as extraResources, not from node_modules local-browsers.');
if (!extraResources.some(resource => resource?.from === 'playwright-browsers' && resource?.to === 'playwright-browsers')) fail('Installer should package playwright-browsers as extraResources.');

const gitignore = read('.gitignore');
if (!gitignore.includes('playwright-browsers/')) fail('playwright-browsers should be ignored from git because it is generated during installer builds.');

const playwrightRuntime = read('src/lib/playwright-runtime.mjs');
if (!playwrightRuntime.includes('configureBundledPlaywrightBrowsers')) fail('Playwright runtime helper should export configureBundledPlaywrightBrowsers.');
if (!playwrightRuntime.includes('hasChromiumBrowser')) fail('Playwright runtime helper should verify Chromium exists before using a browser path.');
if (!playwrightRuntime.includes('resourcesBrowserPath')) fail('Playwright runtime helper should look in Electron resources.');
if (!playwrightRuntime.includes('playwright-browsers')) fail('Playwright runtime helper should use the playwright-browsers resource folder.');
if (!playwrightRuntime.includes('PLAYWRIGHT_BROWSERS_PATH')) fail('Playwright runtime helper should configure PLAYWRIGHT_BROWSERS_PATH.');

const auditRunner = read('src/audit.mjs');
if (!auditRunner.includes('getChromium')) fail('Audit runner should use the bundled Playwright runtime helper.');
if (!auditRunner.includes("version: '3.2.23'")) fail('Audit manifest should record the current app version.');

const doctorRunner = read('src/doctor.mjs');
if (!doctorRunner.includes('getChromium')) fail('Doctor command should use the bundled Playwright runtime helper.');

const desktopMain = read('desktop/main.mjs');
if (!desktopMain.includes('configureBundledPlaywrightBrowsers')) fail('Desktop runtime should configure bundled Playwright browser resolution before discovery imports Playwright.');
if (!desktopMain.includes('ELECTRON_RUN_AS_NODE')) fail('Desktop runtime should use Node mode for packaged audit runner.');
if (!desktopMain.includes('clampNumber(data.maxPages, 80, 1, 250)')) fail('Discovery preview should respect UI max pages with a safe cap.');
if (!desktopMain.includes('discoveryTimeoutMs(maxPages, depth)')) fail('Discovery timeout should scale with UI settings.');
if (!desktopMain.includes('Discovery timeout:')) fail('Discovery log should show active timeout.');

const crawler = read('src/lib/crawler.mjs');
for (const requiredText of ['collectSitemapCandidates', 'crawlCandidates', 'revealNavigationControls', 'harvestAppRouteCandidates', 'routeStringsFromText', 'bundleRoutesFound', 'ASSET_PATH_PREFIXES', 'waitForDiscoveryCandidate']) {
  if (!crawler.includes(requiredText)) fail(`Crawler should include hardened discovery feature: ${requiredText}`);
}

for (const docFile of ['README.md', 'README FIRST - WINDOWS.txt', 'CHANGELOG.md', 'SECURITY.md']) {
  const content = read(docFile);
  if (version && !content.includes(version)) fail(`${docFile} does not mention version ${version}.`);
}

const windowsGuide = read('README FIRST - WINDOWS.txt');
for (const requiredText of ['install.exe', 'Exact pages is the default', 'Auto starts discovery automatically', 'Sitemap starts discovery automatically']) {
  if (!windowsGuide.includes(requiredText)) fail(`Windows guide is missing current flow wording: ${requiredText}`);
}

const readme = read('README.md');
for (const requiredText of ['npm run verify', 'docs/TROUBLESHOOTING.md', 'SECURITY.md', 'CHANGELOG.md']) {
  if (!readme.includes(requiredText)) fail(`README.md is missing support/verification reference: ${requiredText}`);
}

const releaseDoc = read('docs/RELEASE.md');
if (!releaseDoc.includes('package-lock.json')) fail('docs/RELEASE.md should document the package-lock follow-up.');
if (!releaseDoc.includes('npm run verify')) fail('docs/RELEASE.md should refer to npm run verify.');
if (!releaseDoc.includes('install.exe')) fail('docs/RELEASE.md should refer to install.exe.');

const installerDoc = read('docs/INSTALLER.md');
for (const requiredText of ['install.exe', 'desktop shortcut', 'Start Menu', 'npm run dist:installer']) {
  if (!installerDoc.includes(requiredText)) fail(`docs/INSTALLER.md is missing installer guidance: ${requiredText}`);
}
if (installerDoc.includes('SiteShot-Auditor-Studio-Ultra-Setup')) fail('docs/INSTALLER.md should not reference the old versioned setup filename.');

for (const example of ['examples/eventflow.ultra-audit.json', 'examples/eventflow-public.ultra-audit.json', 'examples/eventflow-full.ultra-audit.json']) {
  const json = readJson(example);
  if (!json) continue;
  for (const key of ['name', 'url', 'out', 'devices', 'pages', 'modules', 'reportStyle', 'capture', 'exclude', 'flagText', 'budgets', 'security']) {
    if (!(key in json)) fail(`${example} is missing required key: ${key}`);
  }
  for (const key of ['pages', 'devices', 'modules', 'exclude', 'flagText']) {
    if (!Array.isArray(json[key])) fail(`${example}.${key} must be an array.`);
  }
  if (Array.isArray(json.pages) && json.pages.length === 0) fail(`${example} must include at least one page.`);
  if (Array.isArray(json.devices) && json.devices.length === 0) fail(`${example} must include at least one device.`);
  if (Array.isArray(json.modules) && json.modules.length === 0) fail(`${example} must include at least one module.`);
}

const publicExample = readJson('examples/eventflow-public.ultra-audit.json');
const publicOnlyExample = readJson('examples/eventflow.ultra-audit.json');
const fullExample = readJson('examples/eventflow-full.ultra-audit.json');
const privateRoutes = ['/auth', '/forgot-password', '/reset-password', '/verify'];
if (publicExample && publicOnlyExample && fullExample) {
  for (const route of privateRoutes) {
    if (publicExample.pages.includes(route)) fail(`Public Event-Flow.co.uk example should not include ${route}.`);
    if (publicOnlyExample.pages.includes(route)) fail(`Default Event-Flow.co.uk example should not include ${route}.`);
    if (!publicExample.exclude.includes(route)) fail(`Public Event-Flow.co.uk example should exclude ${route}.`);
    if (!publicOnlyExample.exclude.includes(route)) fail(`Default Event-Flow.co.uk example should exclude ${route}.`);
    if (!fullExample.pages.includes(route)) fail(`Full Event-Flow.co.uk example should include ${route}.`);
  }
}

const ci = read('.github/workflows/ci.yml');
if (!ci.includes('workflow_dispatch')) fail('CI should be manually runnable with workflow_dispatch.');
if (!ci.includes('npm run verify')) fail('CI should run npm run verify.');

for (const workflow of ['.github/workflows/build-windows-exe.yml', '.github/workflows/release-windows.yml']) {
  const content = read(workflow);
  if (!content.includes('npm run verify')) fail(`${workflow} should run npm run verify.`);
  if (!content.includes('npm run dist:installer')) fail(`${workflow} should build the Windows installer.`);
  if (!content.includes('release/install.exe')) fail(`${workflow} should use release/install.exe.`);
  if (!content.includes('chrome-headless-shell.exe')) fail(`${workflow} should check the bundled Chromium executable exists.`);
  if (!content.includes('100MB')) fail(`${workflow} should check install.exe is large enough to include the browser runtime.`);
  if (content.includes('Windows-Unpacked')) fail(`${workflow} should not publish an unpacked Windows artifact.`);
}

for (const workflow of ['.github/workflows/ci.yml', '.github/workflows/build-windows-exe.yml', '.github/workflows/release-windows.yml', '.github/workflows/run-ultra-audit.yml']) {
  const content = read(workflow);
  for (const blockedRef of ['actions/checkout@v4', 'actions/setup-node@v4', 'actions/upload-artifact@v4', 'softprops/action-gh-release@v2']) {
    if (content.includes(blockedRef)) fail(`${workflow} still uses deprecated or warning-prone action reference: ${blockedRef}`);
  }
}

const configSmokeCheck = read('scripts/config-smoke-check.mjs');
if (!configSmokeCheck.includes('CLI URL should win')) fail('Config smoke check should verify workflow/CLI URL handling.');
if (!configSmokeCheck.includes('Invalid maxPages should fall back')) fail('Config smoke check should cover numeric default handling.');

const installerSmokeCheck = read('scripts/installer-smoke-check.mjs');
for (const requiredText of ['createDesktopShortcut', 'createStartMenuShortcut', 'dist:installer', 'PLAYWRIGHT_BROWSERS_PATH=playwright-browsers', 'playwright-browsers', 'extraResources', 'install.${ext}', 'release/install.exe']) {
  if (!installerSmokeCheck.includes(requiredText)) fail(`Installer smoke check should verify: ${requiredText}`);
}

const installerBatch = read('BUILD WINDOWS INSTALLER.bat');
if (!installerBatch.includes('npm.cmd run verify')) fail('BUILD WINDOWS INSTALLER.bat should run full verification.');
if (!installerBatch.includes('npm.cmd run dist:installer')) fail('BUILD WINDOWS INSTALLER.bat should build the setup installer.');
if (!installerBatch.includes('chrome-headless-shell.exe')) fail('BUILD WINDOWS INSTALLER.bat should check the bundled Chromium executable exists.');
if (!installerBatch.includes('100000000')) fail('BUILD WINDOWS INSTALLER.bat should check install.exe is substantial.');
if (!installerBatch.includes('release\\install.exe')) fail('BUILD WINDOWS INSTALLER.bat should expect release\\install.exe.');

const oldExeBatch = read('BUILD WINDOWS EXE.bat');
if (!oldExeBatch.includes('BUILD WINDOWS INSTALLER.bat') || !oldExeBatch.includes('release\\install.exe')) fail('Old EXE batch file should redirect to the installer build route.');

const prTemplate = read('.github/pull_request_template.md');
for (const requiredText of ['Pre-merge checklist', 'Testing notes', 'Follow-up work']) {
  if (!prTemplate.includes(requiredText)) fail(`Pull request template is missing: ${requiredText}`);
}

const dependabot = read('.github/dependabot.yml');
if (!dependabot.includes('open-pull-requests-limit: 2')) fail('Dependabot should use a low PR limit to avoid noisy update bursts.');
if (!dependabot.includes('version-update:semver-major')) fail('Dependabot should explicitly control major update noise.');

if (!exists('package-lock.json')) note('package-lock.json is not present yet. Keep using npm install until a clean lockfile is generated and committed.');

if (failures.length) {
  console.error('\nPre-merge check failed:\n');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Pre-merge repo checks passed.');
if (notes.length) {
  console.log('\nNotes:');
  for (const item of notes) console.log(`- ${item}`);
}
