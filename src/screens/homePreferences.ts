import { useState, useSyncExternalStore } from 'react'
import type { Conversation } from '../services/types'

export type Folder = { archived?: boolean; book?: string }
type Folders = Record<string, Folder>
const open: Folders = {}

function read(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function watch(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener('jarvis-folders', callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener('jarvis-folders', callback)
  }
}

// The drawer can archive a conversation without remounting the open chat.
// Subscribe to the same account-scoped index so recent rows change immediately.
export function useOrganization(account: string) {
  const key = 'jarvis.organize.' + account
  const raw = useSyncExternalStore(watch, () => account ? read(key) : null, () => null)
  const [problem,setProblem] = useState('')
  let folders: Folders = open
  let corrupt = false
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error()
      folders = parsed
    } catch { corrupt = true }
  }
  function update(id: string, patch: Folder) {
    if (corrupt || !account) return false
    try {
      const next = {...folders, [id]: {...folders[id], ...patch}}
      localStorage.setItem(key, JSON.stringify(next))
      window.dispatchEvent(new Event('jarvis-folders'))
      setProblem('')
      return true
    } catch {
      setProblem('Could not save organization on this device.')
      return false
    }
  }
  return {folders,update,problem: corrupt ? 'The saved notebook index could not be read.' : problem,corrupt}
}

export function currentChats(items: Conversation[], folders: Folders, query = '', archived = false, book = '') {
  const normalized = query.normalize().trim().toLowerCase()
  const matches = (input: string) => input.normalize().toLowerCase().includes(normalized)
  return items.filter(item => !item.temporary && Boolean(folders[item.id]?.archived) === archived
    && (!book || folders[item.id]?.book === book)
    && (!normalized || matches(item.title) || item.messages.some(message => matches(message.text))))
    .sort((a,b) => Number(!!b.pinned)-Number(!!a.pinned) || b.updatedAt-a.updatedAt)
}

export const backgrounds = ['Aurora','Dusk','Lagoon','Plain'] as const
type Wallpaper = { name: typeof backgrounds[number]; motion: boolean }

export function useWallpaper(account: string) {
  const key = 'jarvis.background.' + account
  const [problem,setProblem] = useState('')
  const [local,setLocal] = useState<{key:string;value:Wallpaper}>()
  let value: Wallpaper = {name:'Aurora',motion:true}
  if (local?.key === key) value = local.value
  else if (account) {
    try {
      const stored = JSON.parse(read(key) || '{}')
      if (backgrounds.includes(stored?.name)) value = {name:stored.name,motion:stored.motion === true}
    } catch { /* Invalid values only affect decoration. */ }
  }
  function update(patch: Partial<Wallpaper>) {
    const next = {...value, ...patch}
    setLocal({key,value:next})
    if (!account) return
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setProblem('')
    } catch { setProblem('This background could not be saved on this device.') }
  }
  return {value,update,problem}
}
