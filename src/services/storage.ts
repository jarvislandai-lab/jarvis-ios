import type { Conversation, DotId } from './types'

const CONVERSATIONS = 'jarvis.mobile.conversations.v1'
const SETTINGS = 'jarvis.mobile.settings.v1'
const SKYDIVE_HISTORY = 'jarvis.mobile.skydive.v1'
export type MobileTheme = 'midnight' | 'blue' | 'violet' | 'cyan' | 'glass' | 'minimal'
export type MobileSettings = { provider: 'foundation' | 'llama'; selectedDot: DotId; voiceEnabled: boolean; speakReplies: boolean; localOnly: boolean; language: string; theme: MobileTheme }
export type SkydiveRecord = { id: string; task: string; result: string; createdAt: number; steps: { dot: DotId; state: string }[] }
export const DEFAULT_SETTINGS: MobileSettings = { provider: 'foundation', selectedDot: 'personal', voiceEnabled: false, speakReplies: false, localOnly: true, language: 'en-US', theme: 'midnight' }

function read<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback } catch { return fallback }
}
export const loadConversations = (): Conversation[] => read(CONVERSATIONS, [])
export const saveConversations = (items: Conversation[]) => localStorage.setItem(CONVERSATIONS, JSON.stringify(items))
export const loadSettings = (): MobileSettings => ({ ...DEFAULT_SETTINGS, ...read<Partial<MobileSettings>>(SETTINGS, {}) })
export const saveSettings = (settings: MobileSettings) => localStorage.setItem(SETTINGS, JSON.stringify(settings))
export const loadSkydiveHistory = (): SkydiveRecord[] => read(SKYDIVE_HISTORY, [])
export const saveSkydiveHistory = (items: SkydiveRecord[]) => localStorage.setItem(SKYDIVE_HISTORY, JSON.stringify(items.slice(0, 40)))

export function newConversation(dot: Conversation['dot'] = 'chat'): Conversation {
  return { id: crypto.randomUUID(), title: 'New conversation', dot, messages: [], updatedAt: Date.now() }
}
