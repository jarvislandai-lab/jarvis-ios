import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.jarvisdots.mobile',
  appName: 'JARVIS',
  webDir: 'dist',
  // SwiftUI owns keyboard avoidance. Nested HTML regions own scrolling.
  ios: { contentInset: 'never', scrollEnabled: false },
}
export default config
