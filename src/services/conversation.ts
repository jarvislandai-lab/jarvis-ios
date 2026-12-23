import type { ChatMessage, Conversation } from './types'

export type ConversationRoute = 'conversation' | 'dot-chat'
export function conversationRouteFor(dot: Conversation['dot']): ConversationRoute {
  return dot === 'chat' ? 'conversation' : 'dot-chat'
}

export function buildConversationContext(messages: ChatMessage[], specialist?: string): string {
  const name = specialist || 'JARVIS'
  return messages.slice(-10).map(message => `${message.role === 'user' ? 'User' : name}: ${message.text}`).join('\n')
}

export function cleanTextForSpeech(text: string): string {
  return text.replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[*_~>#]/g, '').replace(/\s+/g, ' ').trim()
}

export const LANGUAGE_DIRECTIVE = 'Language: detect the language used in the latest user message and answer in that language by default (Armenian, Russian, or English). Follow a natural language switch mid-conversation, preserve prior context, and handle mixed-language wording naturally. Do not translate the user’s request unless asked.'

export type VoiceUiState = 'off' | 'listening' | 'speaking' | 'paused'
export function transitionVoiceState(state: VoiceUiState, event: 'listen' | 'partial' | 'final' | 'speak' | 'pause' | 'resume' | 'stop' | 'error'): VoiceUiState {
  if (event === 'listen') return state === 'listening' ? 'off' : 'listening'
  if (event === 'partial' || event === 'final') return 'off'
  if (event === 'speak') return 'speaking'
  if (event === 'pause') return state === 'speaking' ? 'paused' : state
  if (event === 'resume') return state === 'paused' ? 'speaking' : state
  return 'off'
}

