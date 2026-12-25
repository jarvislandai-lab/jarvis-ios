import type { CloudProviderId, Conversation, DotId, ProviderId } from './types'

const CONVERSATIONS = 'jarvis.mobile.conversations.v1'
const accountConversationsKey = (userId: string) => `jarvis.mobile.conversations.v2.${userId}`
const SETTINGS = 'jarvis.mobile.settings.v1'
const SKYDIVE_HISTORY = 'jarvis.mobile.skydive.v1'
export type MobileTheme = 'midnight' | 'blue' | 'violet' | 'cyan' | 'glass' | 'minimal' | 'light'
export type MobileSettings = { provider: ProviderId; selectedModel: string; selectionMode: 'automatic' | 'manual'; ollamaEndpoint: string; selectedDot: DotId; voiceEnabled: boolean; speakReplies: boolean; autonomousLearning: boolean; localOnly: boolean; language: string; voiceIdentifier: string; speechRate: number; theme: MobileTheme; userName: string }
export type SkydiveRecord = { id: string; task: string; result: string; createdAt: number; steps: { dot: DotId; state: string }[] }
export const DEFAULT_SETTINGS: MobileSettings = { provider: 'foundation', selectedModel: '', selectionMode: 'automatic', ollamaEndpoint: '', selectedDot: 'personal', voiceEnabled: false, speakReplies: false, autonomousLearning: false, localOnly: true, language: 'auto', voiceIdentifier: '', speechRate: 0.48, theme: 'midnight', userName: '' }

export const CLOUD_PROVIDERS: { id: CloudProviderId; name: string; accent: string; url: string }[] = [
  { id: 'openai', name: 'OpenAI', accent: '#93d7c4', url: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', name: 'Google Gemini', accent: '#91adff', url: 'https://aistudio.google.com/apikey' },
  { id: 'claude', name: 'Claude · Anthropic', accent: '#e2b991', url: 'https://console.anthropic.com/settings/keys' },
  { id: 'deepseek', name: 'DeepSeek', accent: '#8fc7ff', url: 'https://platform.deepseek.com/api_keys' },
  { id: 'grok', name: 'Grok · xAI', accent: '#e3e3e3', url: 'https://console.x.ai/' },
]

function read<T>(key: string, fallback: T): T {
  try { const value = localStorage.getItem(key); return value ? JSON.parse(value) as T : fallback } catch { return fallback }
}
export const loadConversations = (userId?: string): Conversation[] => read(userId ? accountConversationsKey(userId) : CONVERSATIONS, [])
export const saveConversations = (items: Conversation[], userId?: string) => localStorage.setItem(userId ? accountConversationsKey(userId) : CONVERSATIONS, JSON.stringify(items))
export const loadSettings = (): MobileSettings => ({ ...DEFAULT_SETTINGS, ...read<Partial<MobileSettings>>(SETTINGS, {}) })
export const saveSettings = (settings: MobileSettings) => localStorage.setItem(SETTINGS, JSON.stringify(settings))
export const loadSkydiveHistory = (): SkydiveRecord[] => read(SKYDIVE_HISTORY, [])
export const saveSkydiveHistory = (items: SkydiveRecord[]) => localStorage.setItem(SKYDIVE_HISTORY, JSON.stringify(items.slice(0, 40)))

export function newConversation(dot: Conversation['dot'] = 'chat'): Conversation {
  return { id: crypto.randomUUID(), title: 'New conversation', dot, messages: [], updatedAt: Date.now() }
}
