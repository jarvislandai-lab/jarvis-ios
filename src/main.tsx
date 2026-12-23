import React from 'react'
import { createRoot } from 'react-dom/client'
import { IOSApp } from './IOSApp'

const root = document.getElementById('root')
if (!root) throw new Error('JARVIS iOS root element is missing.')
document.title = 'JARVIS'
document.documentElement.dataset.jarvisTarget = 'ios'
createRoot(root).render(<React.StrictMode><IOSApp /></React.StrictMode>)
