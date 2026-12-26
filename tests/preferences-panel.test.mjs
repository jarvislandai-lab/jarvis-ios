import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
const panel = await readFile(new URL('../src/screens/Preferences.tsx', import.meta.url), 'utf8')
const css = await readFile(new URL('../src/screens/settings.css', import.meta.url), 'utf8')
const workspaceCss = await readFile(new URL('../src/workspace.css', import.meta.url), 'utf8')

test('Settings renders the approved groups with responsive, reduced-motion styling', () => {
  for (const section of ['personal', 'voice', 'models', 'tasks', 'alerts', 'privacy', 'storage', 'diagnostics']) {
    assert.match(panel, new RegExp(`id="${section}"`))
  }
  assert.match(panel, /Dashboard theme/)
  assert.match(css, /prefers-reduced-motion:\s*reduce/)
  assert.doesNotMatch(css, /(?:background|background-color)\s*:\s*#000(?:000)?\b/i)
  assert.doesNotMatch(workspaceCss, /\[data-theme=light\][^{]*\{[^}]*color-scheme:\s*dark/i)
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
