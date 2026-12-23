import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const dist = join(import.meta.dirname, '..', 'dist')
const files = readdirSync(join(dist, 'assets'))
const js = files.filter(file => file.endsWith('.js')).map(file => readFileSync(join(dist, 'assets', file), 'utf8')).join('\n')
const css = files.filter(file => file.endsWith('.css')).map(file => readFileSync(join(dist, 'assets', file), 'utf8')).join('\n')
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const required = ['Dots', 'Skydive', 'Conversation', 'Phone Control', 'Settings']
const missing = required.filter(label => !js.includes(label))
const desktopArtifact = files.find(file => /^(App|HolographicWorkspace|ArcReactorLab|styles)-.*\.(js|css)$/.test(file))
const windowsApi = /127\.0\.0\.1:8000|\/api\/(?:desktop|computer|gesture)|tauri::/.test(js)

if (missing.length || !css.includes('mobile-shell') || !css.includes('phone-control-page') || !html.includes('./assets/') || desktopArtifact || windowsApi) {
  console.error('[JARVIS iOS] Build isolation failed.')
  if (missing.length) console.error(`Missing tabs: ${missing.join(', ')}`)
  if (!css.includes('mobile-shell') || !css.includes('phone-control-page')) console.error('The iOS stylesheet or Phone Control screen was not bundled.')
  if (!html.includes('./assets/')) console.error('The iOS index does not use relative production assets.')
  if (desktopArtifact) console.error(`Desktop bundle found: ${desktopArtifact}`)
  if (windowsApi) console.error('Windows-only endpoints or Tauri code found in the iOS bundle.')
  process.exit(1)
}
console.log('[JARVIS iOS] Verified five-tab application, dedicated iOS assets, and absence of Windows bundles/endpoints.')
