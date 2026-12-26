export type DotId = 'jarvis' | 'code' | 'research' | 'business' | 'security' | 'computer' | 'personal'
export type ProviderId = 'foundation' | 'llama' | 'ollama' | 'openai' | 'gemini' | 'claude' | 'deepseek' | 'grok'
export type CloudProviderId = Extract<ProviderId, 'openai' | 'gemini' | 'claude' | 'deepseek' | 'grok'>
export type ChatMessage = { id: string; role: 'user' | 'assistant'; text: string; createdAt: number; dot?: DotId; generatedImageIds?: string[]; presentation?: import('./presentation').DeckSpec }
export type Conversation = { id: string; title: string; dot: DotId | 'chat'; messages: ChatMessage[]; updatedAt: number; pinned?: boolean; temporary?: boolean }
export type DeviceCapabilities = {
  nativeApp: boolean
  deviceIdentifier?: string
  osVersion?: string
  installedMemoryBytes?: number
  availableStorageBytes?: number
  metalDevice?: string | null
  coreMLFrameworkAvailable?: boolean
  foundationCompatible: boolean
  foundationSystemAvailable: boolean
  foundationReady: boolean
  foundationModelName?: string
  foundationReason?: string
  downloadedModels: Array<{ id: string; name: string; bytes: number; verified: boolean }>
}
export type ProviderStatus = { id: string; name: string; available: boolean; detail: string; onDevice: boolean; requiresDownload: boolean; initializing?: boolean; capabilities?: DeviceCapabilities }
export type GenerateInput = { prompt: string; system: string; conversationId: string; model?: string; images?: { mimeType: string; dataBase64: string }[]; signal?: AbortSignal; onText?: (text: string) => void }

export interface InferenceProvider {
  status(): Promise<ProviderStatus>
  initialize?(): Promise<ProviderStatus>
  generate(input: GenerateInput): Promise<string>
  cancel(conversationId: string): Promise<void>
  hasKey?(): Promise<boolean>
  storeKey?(key: string): Promise<void>
  deleteKey?(): Promise<void>
  listModels?(): Promise<{ id: string; name: string; sizeBytes?: number }[]>
  configure?(value: string): Promise<void>
}

export const DOTS: { id: DotId; name: string; role: string; color: string; icon: string; system: string }[] = [
  { id: 'jarvis', name: 'JARVIS Dot', role: 'Central AI coordinator', color: '#7cc9ff', icon: '✦', system: 'You are JARVIS, the central assistant and coordinator. Help directly and accurately, use only connected capabilities, and never claim an action was completed unless its tool confirms success.' },
  { id: 'code', name: 'Code Dot', role: 'Software engineering', color: '#71d9ff', icon: '⌘', system: 'You are Code Dot, a careful software engineering assistant. Explain assumptions and give practical, correct code help.' },
  { id: 'research', name: 'Research Dot', role: 'Analysis and synthesis', color: '#b89bff', icon: '◎', system: 'You are Research Dot. Separate known facts from uncertainty. You have no web access unless the user explicitly enables an online provider.' },
  { id: 'business', name: 'Business Dot', role: 'Planning and analysis', color: '#ffbf72', icon: '◈', system: 'You are Business Dot. Make calculations transparent and label estimates clearly.' },
  { id: 'security', name: 'Security Dot', role: 'Defensive security', color: '#ff7684', icon: '⬡', system: 'You are Security Dot. Focus on defensive security, privacy, and safe coding guidance.' },
  { id: 'computer', name: 'Computer Control Dot', role: 'iPhone-supported actions', color: '#72e6c0', icon: '⌖', system: 'You are Computer Control Dot on iOS. Never claim unrestricted control of other applications. Only suggest actions supported by iOS and explain permission needs.' },
  { id: 'personal', name: 'Personal Assistant Dot', role: 'Planning and daily help', color: '#f08fcd', icon: '✳', system: 'You are Personal Assistant Dot. Help organize the user’s plans and remember only information the user asks to save.' },
]
