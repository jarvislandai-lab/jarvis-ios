import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('home composer controls stay horizontal and the JARVIS orb is larger', async () => {
  const home = await read('src/screens/HomeScreen.tsx')
  const css = await read('src/ios-app.css')
  assert.match(home, /const size = 168/)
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
})

test('account dashboard metrics adapt to narrow screens and recent images remain actionable', async () => {
  const dashboard = await read('src/screens/Dashboard.tsx')
  const css = await read('src/design.css')
  assert.match(dashboard, /className="metrics"/)
  assert.match(dashboard, /onClick=\{\(\)=>source\?open\(source\):go\('images'\)\}/)
  assert.match(dashboard, /onClick=\{\(\)=>go\('dots'\)\}/)
  assert.match(dashboard, /onClick=\{\(\)=>go\('settings'\)\}/)
  assert.match(css, /@media\(max-width:480px\)\{#root \.profile-sheet \.metrics\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
  assert.match(css, /\.profile-sheet \.metrics>button:active\{transform:scale\(\.975\)/)
})
