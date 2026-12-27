import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
const panel = await readFile(new URL('../src/screens/Preferences.tsx', import.meta.url), 'utf8')
const css = await readFile(new URL('../src/screens/settings.css', import.meta.url), 'utf8')
const workspaceCss = await readFile(new URL('../src/workspace.css', import.meta.url), 'utf8')

test('Settings renders the approved groups with responsive, reduced-motion styling', () => {
  for (const section of ['personal', 'voice', 'models', 'tasks', 'alerts', 'privacy', 'support', 'storage', 'diagnostics']) {
    assert.match(panel, new RegExp(`id="${section}"`))
  }
  assert.match(panel, /Dashboard theme/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
  assert.doesNotMatch(css, /(?:background|background-color)\s*:\s*#000(?:000)?\b/i)
  assert.doesNotMatch(workspaceCss, /\[data-theme=light\][^{]*\{[^}]*color-scheme:\s*dark/i)
})

test('Data and privacy and support sections expose real actions and label unavailable services honestly', () => {
  assert.match(panel, /privacy:'Data & privacy'/)
  assert.match(panel, /support:'Get support'/)
  assert.match(panel, /support\.history\(props\.items\.length\)/)
  assert.match(panel, /onClick=\{props\.onManage\}><Brain[\s\S]*?\{support\.memory\}/)
  assert.match(panel, /navigator\.clipboard\.writeText\(report\.join\(' \/ '\)\)/)
  assert.match(panel, /support\.helpUnavailable/)
  assert.match(panel, /support\.publicLinks/)
  assert.match(panel, /Capacitor\.getPlatform\(\)/)
  assert.match(css, /\.settings-about-row/)
})

test('Settings uses the authenticated profile and real task, automation, provider, and temporary-chat routes', () => {
  assert.match(app, /owner=\{accountUser\.id\}/)
  assert.match(app, /onTasks=\{\(\) => \{ setAssistantStartPage\('tasks'\); setTab\('assistant'\) \}\}/)
  assert.match(app, /onAutomation=\{\(\) => \{ setAssistantStartPage\('automation'\); setTab\('assistant'\) \}\}/)
  assert.match(app, /onTemporary=\{\(\) => startNewChat\(true\)\}/)
  assert.match(app, /selectModel\(event\.target\.value\)/)
  assert.match(app, /void testLocalModel\(\)/)
  assert.match(app, /void installLocalModel\(\)/)
})

test('Settings voice controls persist the chosen native voice and expose actual capability data', () => {
  assert.match(app, /setVoice=\{patch => setSettings\(old => \(\{ \.\.\.old, \.\.\.patch \}\)\)\}/)
  assert.match(app, /capabilities=\{voiceCapabilities\}/)
  assert.match(panel, /Recognition language/)
  assert.match(panel, /Speaking voice/)
})

test('Settings exposes confirmed all-preferences reset, measured cache cleanup, and iOS notification settings handoff', () => {
  assert.match(panel, /resetAppSettings:\s*\(\)=>void/)
  assert.match(panel, /confirmText=\{copy\[7\]\}[\s\S]*props\.resetAppSettings\(\)/)
  assert.match(panel, /cacheSizeBytes\(\)/)
  assert.match(panel, /clearCacheStorage\(\)/)
  assert.match(panel, /Chats, attachments, and account data will stay in place/)
  assert.match(panel, /openAppSettings\(\)/)
  for (const key of ['reduceMotion','haptics','contrast','textSize']) assert.match(panel,new RegExp(`${key}:'[^']+'`))
  assert.match(panel, /type="range" min="1" max="1\.6"/)
})

test('Personalization controls are localized in supported app languages and use compact accessible form spacing', () => {
  assert.match(panel, /personalizationCopy\s*=\s*\{[\s\S]*?en:\s*\{[\s\S]*?hy:\s*\{[\s\S]*?ru:\s*\{/)
  assert.match(panel, /sectionCopy\s*=\s*\{[\s\S]*?en:\s*\{[\s\S]*?hy:\s*\{[\s\S]*?ru:\s*\{/)
  assert.match(panel, /const sections=sectionCopy\[locale\]/)
  assert.match(panel, /settingsText\s*=\s*\{[\s\S]*?en:\s*\{[\s\S]*?hy:\s*\{[\s\S]*?ru:\s*\{/)
  assert.match(panel, /const ui=settingsText\[locale\]/)
  assert.match(panel, /memoryActions\[locale\]\.use/)
  assert.match(panel, /ui\.temporaryNote/)
  assert.match(panel, /ui\.diagnosticNote/)
  assert.match(panel, /localeFor\(p\.language,navigator\.language\)/)
  assert.match(panel, /text\.languageNote/)
  assert.match(css, /#root \.preferences \.control-body>label[^\{]*\{[^}]*margin:0/)
  assert.match(css, /#root \.preferences \.control-body select[^\{]*\{[^}]*min-height:48px/)
  assert.match(css, /:focus-visible/)
  assert.match(css, /#root \.preferences \.control-section>summary:focus-visible\{[^}]*outline-offset:-4px/)
})
