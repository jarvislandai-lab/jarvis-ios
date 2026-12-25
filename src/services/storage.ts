import { restorable } from './history-queue.ts'
import { DOTS } from './types.ts'
import type { CloudProviderId, Conversation, DotId, ProviderId } from './types'

const CONVERSATIONS = 'jarvis.mobile.conversations.v1'
const accountConversationsKey = (userId: string) => `jarvis.mobile.conversations.v2.${userId}`
const SETTINGS = 'jarvis.mobile.settings.v1'
const SKYDIVE_HISTORY = 'jarvis.mobile.skydive.v1'
export type MobileTheme = 'midnight' | 'blue' | 'violet' | 'cyan' | 'glass' | 'minimal' | 'light' | 'system'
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
export function validHistory(data: unknown): Conversation[] {
  if (!Array.isArray(data)) return []
  return data.filter(item => item && typeof item.id === 'string' && typeof item.title === 'string'
    && !item.temporary && Number.isFinite(item.updatedAt) && Math.abs(item.updatedAt)<=8640000000000000
    && (item.dot === 'chat' || DOTS.some(dot=>dot.id === item.dot))
    && Array.isArray(item.messages) && item.messages.every((m:Conversation['messages'][number]) =>
      m && typeof m.id === 'string' && typeof m.text === 'string' && ['assistant','user'].includes(m.role)
      && (!m.generatedImageIds || (Array.isArray(m.generatedImageIds)&&m.generatedImageIds.every(id=>typeof id==='string'))))).map(restorable)
}
export const loadConversations = (userId?: string): Conversation[] => validHistory(read(userId ? accountConversationsKey(userId) : CONVERSATIONS, []))
export const saveConversations = (items: Conversation[], userId?: string) => localStorage.setItem(userId ? accountConversationsKey(userId) : CONVERSATIONS, JSON.stringify(items.filter(item=>!item.temporary)))
export function loadSettings(owner?: string): MobileSettings {
  const legacy=read<Partial<MobileSettings>>(SETTINGS,{})
  const raw = owner ? read<Partial<MobileSettings>>(SETTINGS+'.'+owner, {
    ...legacy, provider:'foundation', selectionMode:'automatic', selectedModel:'', localOnly:true,
    autonomousLearning:false, ollamaEndpoint:'', userName:'',
  }) : legacy
  const config = {...DEFAULT_SETTINGS}
  if (raw && typeof raw === 'object') for (const key of Object.keys(config) as (keyof MobileSettings)[]) {
    if(typeof raw[key] === typeof config[key]) Object.assign(config,{[key]:raw[key]})
  }
  if (!['foundation','ollama','llama',...CLOUD_PROVIDERS.map(item=>item.id)].includes(config.provider)) {
    config.provider='foundation'; config.selectedModel=''; config.localOnly=true
  }
  if (!DOTS.some(item=>item.id===config.selectedDot)) config.selectedDot=DEFAULT_SETTINGS.selectedDot
  if (!['auto','hy-AM','ru-RU','en-US'].includes(config.language)) config.language='auto'
  if (!['midnight','blue','violet','cyan','glass','minimal','light','system'].includes(config.theme)) config.theme='system'
  if (!['manual','automatic'].includes(config.selectionMode)) config.selectionMode='automatic'
  config.speechRate=Math.min(.58,Math.max(.38,config.speechRate))
  return config
}
export const saveSettings = (settings: MobileSettings, owner?:string) => localStorage.setItem(owner?SETTINGS+'.'+owner:SETTINGS, JSON.stringify(settings))
export const loadSkydiveHistory = (id:string): SkydiveRecord[] => {
  const rows = read<SkydiveRecord[]>(SKYDIVE_HISTORY+'.'+id, [])
  return Array.isArray(rows) ? rows.filter(row=>row && Array.isArray(row.steps) && typeof row.task==='string') : []
}
export const saveSkydiveHistory = (items: SkydiveRecord[], id:string) => localStorage.setItem(SKYDIVE_HISTORY+'.'+id, JSON.stringify(items.slice(0, 40)))

export function newConversation(dot: Conversation['dot'] = 'chat'): Conversation {
  return { id: crypto.randomUUID(), title: 'New conversation', dot, messages: [], updatedAt: Date.now() }
}
