import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('home composer controls stay horizontal and the JARVIS orb is larger', async () => {
  const home = await read('src/screens/HomeScreen.tsx')
  const css = await read('src/ios-app.css')
  assert.match(home, /const size = Math\.min\(320, Math\.max\(232/)
  assert.match(home, /className="home-orb-wrap" aria-label=\{copy\.talk\} onClick=\{\(\) => onVoice\(dot\)\}/)
  assert.match(css, /home-composer-top button\{writing-mode:horizontal-tb/)
  assert.match(css, /home-composer-top \.home-tools-trigger\{width:auto;min-width:72px/)
  assert.match(css, /grid-template-rows:auto auto auto/)
  assert.match(css, /home-orb-wrap\{width:min\(60vw,244px\)/)
})

test('drawer exposes tools in a readable two-column touch layout', async () => {
  const drawer = await read('src/screens/NavigationDrawer.tsx')
  const css = await read('src/design.css')
  for (const label of ['Dots', 'Team Mode', 'Personal assistant', 'Notes', 'Phone Control', 'Connections']) assert.ok(drawer.includes(label))
  assert.match(css, /\.drawer-more>nav\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css, /\.drawer-more>nav button\{display:flex;align-items:center;justify-content:flex-start;gap:10px/)
  assert.match(drawer, /'Pinned':'Recent'/)
  assert.match(await read('src/screens/useDrawer.ts'), /shouldCloseDrawer/)
})

test('account dashboard metrics adapt to narrow screens and recent images remain actionable', async () => {
  const dashboard = await read('src/screens/Dashboard.tsx')
  const css = await read('src/design.css')
  assert.match(dashboard, /className="metrics"/)
  assert.match(dashboard, /onClick=\{\(\)=>source\?open\(source\):go\('images'\)\}/)
  assert.match(dashboard, /onClick=\{\(\)=>go\('dots'\)\}/)
  assert.match(dashboard, /onClick=\{\(\)=>go\('settings'\)\}/)
  assert.match(css, /@media\(max-width:480px\)\{#root \.profile-sheet \.metrics\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css, /#root :is\(\.jarvis-drawer,\.jarvis-account-menu\) :is\([\s\S]*?width:44px;height:44px;min-width:44px;min-height:44px/)
  assert.match(css, /\.drawer-search\{min-height:48px;height:auto\}/)
  assert.match(css, /\.profile-sheet \.metrics>button:active\{border-color:var\(--accent\)\}/)
  assert.doesNotMatch(css, /\.drawer-more>nav button:active\{transform:/)
})

test('account dashboard localizes its main overview while preserving the selected JARVIS locale', async () => {
  const [dashboard, accountMenu, app] = await Promise.all([read('src/screens/Dashboard.tsx'), read('src/screens/AccountMenu.tsx'), read('src/IOSApp.tsx')])
  assert.match(dashboard, /dashboardCopy\s*=\s*\{[\s\S]*?en:\s*\{[\s\S]*?hy:\s*\{[\s\S]*?ru:\s*\{/)
  assert.match(dashboard, /const text=dashboardCopy\[locale\]/)
  assert.match(dashboard, /aria-label=\{text\.workspace\}/)
  assert.match(dashboard, /\{text\.computerOffline\}/)
  assert.match(dashboard, /\{choice\(prefs\.style\)\} · \{choice\(prefs\.detail\)\}/)
  assert.match(dashboard, /prefs\.memory\?text\.memoryOn:text\.memoryOff/)
  assert.match(app, /<Dashboard[\s\S]*?prefs=\{prefs\} locale=\{locale\}/)
  assert.match(accountMenu, /const copy=\{[\s\S]*?en:\s*\{[\s\S]*?hy:\s*\{[\s\S]*?ru:\s*\{/)
  assert.match(accountMenu, /locale:'en'\|'hy'\|'ru'/)
  assert.match(app, /<AccountMenu[\s\S]*?locale=\{locale\}/)
})

test('Home background and active navigation use layered navy colors instead of pure black', async () => {
  const css = await read('src/ios-app.css')
  assert.match(css, /\.mobile-shell\.is-home\{background:linear-gradient\(180deg,#0d1022 0%,#10182b/)
  assert.match(css, /\.mobile-shell\.is-home \.mobile-nav-item\.is-active\{color:#102344/)
  assert.doesNotMatch(css, /\.mobile-shell\.is-home\{background:[^}]*#000(?:000)?(?:\s|[,;)])/i)
})

test('shared buttons have restrained tactile states, accessible focus, and reduced-motion fallbacks', async () => {
  const css = await read('src/design.css')
  assert.match(css, /#root button:not\(:disabled\)[\s\S]*?transition:transform 160ms/)
  assert.match(css, /@media \(hover:hover\)[\s\S]*?#root button:not\(:disabled\):hover[\s\S]*?transform:translateY\(-1px\)[\s\S]*?box-shadow:0 5px 14px/)
  assert.match(css, /#root button:active:not\(:disabled\)[\s\S]*?transform:translateY\(1px\) scale\(\.985\)[\s\S]*?box-shadow:0 1px 4px/)
  assert.match(css, /:focus-visible \{ outline:2px solid var\(--accent\); outline-offset:2px/)
  assert.match(css, /prefers-reduced-motion:reduce\)[\s\S]*?#root button:not\(:disabled\):is\(:hover,:active\) \{ transform:none/)
  assert.match(css, /html\[data-reduce=true\] #root button:not\(:disabled\):is\(:hover,:active\) \{ transform:none/)
})
