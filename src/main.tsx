import React from 'react'
import { createRoot } from 'react-dom/client'
import { Recovery } from './screens/Recovery'
import { IOSApp } from './IOSApp'
import { startAuthLifecycle } from './services/auth-lifecycle'

// OAuth deep links must be observed before React mounts, including cold starts.
void startAuthLifecycle()

const root = document.getElementById('root')
if (!root) throw new Error('JARVIS iOS root element is missing.')
document.title = 'JARVIS'
document.documentElement.dataset.jarvisTarget = 'ios'
createRoot(root).render(<React.StrictMode><Recovery><IOSApp /></Recovery></React.StrictMode>)
import '@fontsource/noto-sans/400.css'
import '@fontsource/noto-sans/700.css'
import '@fontsource/noto-sans-armenian/400.css'
import '@fontsource/noto-sans-armenian/700.css'
