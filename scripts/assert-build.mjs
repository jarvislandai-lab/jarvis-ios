import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnv } from 'vite'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const env = loadEnv('ios', root, 'VITE_')
const files = readdirSync(join(dist, 'assets'))
const js = files.filter(file => file.endsWith('.js')).map(file => readFileSync(join(dist, 'assets', file), 'utf8')).join('\n')
const css = files.filter(file => file.endsWith('.css')).map(file => readFileSync(join(dist, 'assets', file), 'utf8')).join('\n')
const html = readFileSync(join(dist, 'index.html'), 'utf8')
const dotIds = ['jarvis', 'code', 'research', 'business', 'security', 'computer', 'personal']
const missingDotArtwork = dotIds.filter(id => !existsSync(join(dist, 'dots', `${id}.svg`)))
const required = ['Chat', 'Connections', 'Settings', 'Dots', 'Skydive', 'Conversation', 'Phone Control', 'Video Studio', 'Learning & improvement']
const missing = required.filter(label => !js.includes(label))
const desktopArtifact = files.find(file => /^(App|HolographicWorkspace|ArcReactorLab|styles)-.*\.(js|css)$/.test(file))
const windowsApi = /127\.0\.0\.1:8000|\/api\/(?:desktop|computer|gesture)|tauri::/.test(js)
const supabaseUrl = env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY?.trim()
const missingAuthConfig = !supabaseUrl || !supabaseAnonKey
const authConfigNotBundled = !missingAuthConfig && (!js.includes(supabaseUrl) || !js.includes(supabaseAnonKey))
const missingProtectedChat = !js.includes('Restoring your secure JARVIS session') || !js.includes('JARVIS navigation') || js.includes('mobile-nav')

if (missing.length || missingDotArtwork.length || missingProtectedChat || !css.includes('mobile-shell') || !css.includes('phone-control-page') || !html.includes('./assets/') || desktopArtifact || windowsApi || missingAuthConfig || authConfigNotBundled) {
  console.error('[JARVIS iOS] Build isolation failed.')
  if (missing.length) console.error(`Missing tabs: ${missing.join(', ')}`)
  if (missingDotArtwork.length) console.error(`Missing bundled Dot artwork: ${missingDotArtwork.join(', ')}`)
  if (missingProtectedChat) console.error('Mandatory authentication or chat-first drawer navigation is missing, or a standalone mobile tab bar is still bundled.')
  if (!css.includes('mobile-shell') || !css.includes('phone-control-page')) console.error('The iOS stylesheet or Phone Control screen was not bundled.')
  if (!html.includes('./assets/')) console.error('The iOS index does not use relative production assets.')
  if (desktopArtifact) console.error(`Desktop bundle found: ${desktopArtifact}`)
  if (windowsApi) console.error('Windows-only endpoints or Tauri code found in the iOS bundle.')
  if (missingAuthConfig) console.error('Supabase build configuration is missing. Provide VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY via local .env.local or the build environment.')
  if (authConfigNotBundled) console.error('Supabase build configuration was loaded but not embedded in the iOS bundle.')
  process.exit(1)
}
console.log('[JARVIS iOS] Verified mandatory authentication, chat-first drawer navigation, Dot and Video Studio chat workflows, Learning route, seven bundled Dot artwork assets, dedicated iOS assets, and absence of Windows bundles/endpoints.')
