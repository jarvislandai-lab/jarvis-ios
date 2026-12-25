import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('viewport stays responsive without disabling accessibility zoom', async () => {
  const html = await read('index.html')
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover"/)
  assert.doesNotMatch(html, /maximum-scale\s*=\s*1|user-scalable\s*=\s*no/i)
})

test('every iOS text control uses at least 16px and text autosizing remains stable', async () => {
  const css = await read('src/ios-app.css')
  assert.match(css, /input,textarea,select\{font-size:16px!important\}/)
  assert.match(css, /-webkit-text-size-adjust:100%/)
  assert.match(await read('src/auth.css'), /\.auth-form input/)
  assert.match(await read('src/resume.css'), /\.resume-export-card select/)
})

test('visual viewport tracking keeps the app shell and composer in the visible keyboard viewport', async () => {
  const app = await read('src/services/viewport.ts')
  const css = await read('src/ios-app.css')
  assert.match(app, /window\.visualViewport/)
  assert.match(app, /--jarvis-viewport-height/)
  assert.match(app, /focusin/)
  assert.match(app, /focusout/)
  assert.match(css, /height:var\(--jarvis-viewport-height,100dvh\)/)
  assert.match(css, /body\.jarvis-keyboard-open \.mobile-nav\{display:none\}/)
  assert.match(css, /\.mobile-content\{height:auto\}/)
})

test('navigation transitions keep their existing translate/fade motion and do not scale pages', async () => {
  const css = await read('src/ios-app.css')
  assert.match(css, /@keyframes screen-in\{from\{opacity:[^}]+;transform:translateY\(/)
  assert.match(css, /\.mobile-page\{[^}]*animation:screen-in/)
  assert.doesNotMatch(css, /@keyframes screen-in\{[^}]*scale\(/)
})

test('responsive shell prevents horizontal overflow and accounts for safe areas and landscape', async () => {
  const css = await read('src/ios-app.css')
  const plist = await read('ios/App/App/Info.plist')
  assert.match(css, /\.mobile-shell\{[^}]*overflow:hidden/)
  assert.match(css, /\.mobile-content\{width:100%;max-width:560px/)
  assert.match(css, /env\(safe-area-inset-top\)/)
  assert.match(css, /env\(safe-area-inset-bottom\)/)
  assert.match(css, /@media\(orientation:landscape\)/)
  assert.match(plist, /UIInterfaceOrientationLandscapeLeft/)
  assert.match(plist, /UIInterfaceOrientationLandscapeRight/)
})

test('native resize, browser keyboard, rotation, pinch and dismissal use a single frame', async () => {
  const {viewportFrame} = await import('../src/services/viewport.ts')
  const keyboard = {height:360,offsetTop:56,scale:1}
  assert.deepEqual(viewportFrame(false,844,keyboard), {height:360,top:56})
  assert.deepEqual(viewportFrame(true,422,keyboard), {height:422,top:0})
  assert.deepEqual(viewportFrame(false,390,{...keyboard,height:190}), {height:190,top:56})
  assert.deepEqual(viewportFrame(false,844,{...keyboard,scale:2}), {height:844,top:0})
  assert.deepEqual(viewportFrame(false,844,null), {height:844,top:0})
})
