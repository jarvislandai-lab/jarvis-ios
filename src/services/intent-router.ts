import { localizedTask } from './language-intents.ts'
import { parseImageIntent } from './image-intents.ts'
import { parseNavigationIntent } from './navigation-intents.ts'
import { isComputerControlRequest } from './computer-control.ts'

export type ConversationIntent =
  | { kind: 'CHAT'; resetMode: boolean; retrieveDocuments: false }
  | { kind: 'DOCUMENT_CREATE' | 'DOCUMENT_READ' | 'DOCUMENT_SUMMARIZE' | 'DOCUMENT_SEARCH'; resetMode: false; retrieveDocuments: boolean; needsDocumentContent: boolean }
  | { kind: 'WEB_RESEARCH' | 'CODE_TASK' | 'BUSINESS_TASK' | 'SECURITY_TASK' | 'COMPUTER_CONTROL' | 'PERSONAL_ASSISTANT' | 'VIDEO_IMPORT' | 'VIDEO_EDIT' | 'IMAGE_GENERATION' | 'IMAGE_EDIT' | 'NAVIGATION' | 'CLARIFICATION'; resetMode: false; retrieveDocuments: false }

export type ConversationTaskMode = 'NORMAL_CHAT' | 'ACTIVE_DOCUMENT_TASK' | 'ACTIVE_RESEARCH_TASK' | 'ACTIVE_CODE_TASK' | 'ACTIVE_VIDEO_TASK' | 'ACTIVE_COMPUTER_TASK' | 'ACTIVE_IMAGE_TASK' | 'ACTIVE_BUSINESS_TASK' | 'ACTIVE_SECURITY_TASK'

export type IntentContext = { imageAction?: 'generate' | 'edit'; hasAttachedDocument?: boolean; hasDocumentLibrary?: boolean; hasVideo?: boolean; hasImageContext?: boolean; previousMessages?: Array<{ role: string; text: string }>; activeMode?: ConversationTaskMode }

const DOC_REF = /\b(?:this|that|the|attached|uploaded|previous)\s+(?:pdf|document|file|report|spreadsheet|presentation|attachment)\b|\b(?:pdf|document|file|report|spreadsheet|presentation)\s+(?:i|we)\s+(?:attached|uploaded|opened)\b|\bpage\s+\d+\b/i
const DOC_TASK = /\b(?:document|pdf|file|report|spreadsheet|presentation|attachment|csv|xlsx|docx)\b/i

export function routeConversationIntent(input: string, context: IntentContext = {}): ConversationIntent {
  if (context.imageAction) return { kind: context.imageAction === 'edit' ? 'IMAGE_EDIT' : 'IMAGE_GENERATION', resetMode: false, retrieveDocuments: false }
  const text = input.trim()
  if (/^(?:let'?s\s+chat|back\s+to\s+(?:normal\s+)?chat|return\s+to\s+(?:normal\s+)?chat|stop\s+(?:this\s+)?task|cancel\s+(?:this\s+)?task)[.!\s]*$/i.test(text)) return { kind: 'CHAT', resetMode: true, retrieveDocuments: false }

  if (parseNavigationIntent(text)) return { kind: 'NAVIGATION', resetMode: false, retrieveDocuments: false }
  if (isComputerControlRequest(text)) return { kind: 'COMPUTER_CONTROL', resetMode: false, retrieveDocuments: false }
  const localized=localizedTask(text,!!context.hasAttachedDocument||!!context.hasDocumentLibrary)
  if(localized==='DOCUMENT_SUMMARIZE')return {kind:localized,resetMode:false,retrieveDocuments:true,needsDocumentContent:true}
  if(localized)return {kind:localized,resetMode:false,retrieveDocuments:false}
  const hasImageContext = !!context.hasImageContext
  const image = parseImageIntent(text, hasImageContext)
  if (image === 'generate') return { kind: 'IMAGE_GENERATION', resetMode: false, retrieveDocuments: false }
  if (image === 'edit') return { kind: 'IMAGE_EDIT', resetMode: false, retrieveDocuments: false }
  if (/^(?:please\s+)?(?:import|attach|upload|select|choose)\s+(?:(?:this|that|a|the)\s+)?(?:video|clip|footage)\b/i.test(text)) return { kind: 'VIDEO_IMPORT', resetMode: false, retrieveDocuments: false }
  if (context.hasVideo && /\b(?:video|clip|footage|montage|subtitle|transition|watermark)\b/i.test(text) && /\b(?:edit|make|turn|convert|trim|cut|speed|bright|dark|black|white|sepia|cinematic|blur|sharpen|contrast|saturat|vignette|merge|combine|add|create|remove)\b/i.test(text)) return { kind: 'VIDEO_EDIT', resetMode: false, retrieveDocuments: false }

  const hasDocument = !!context.hasAttachedDocument || !!context.hasDocumentLibrary
  const refersToDocument = DOC_REF.test(text) || (hasDocument && /\b(?:in it|from it|what does it say|what is inside|the file|the document|the attachment)\b/i.test(text))
  if (/\b(?:summari[sz]e|give me a summary|key points)\b/i.test(text) && (DOC_TASK.test(text) || context.hasAttachedDocument || refersToDocument)) return { kind: 'DOCUMENT_SUMMARIZE', resetMode: false, retrieveDocuments: true, needsDocumentContent: true }
  if (/\b(?:search|find|look for|locate|which page|where does it mention)\b/i.test(text) && (DOC_TASK.test(text) || refersToDocument)) return { kind: 'DOCUMENT_SEARCH', resetMode: false, retrieveDocuments: true, needsDocumentContent: true }
  if (/\b(?:read|extract|what does .* say|what is in|open and read)\b/i.test(text) && (DOC_TASK.test(text) || refersToDocument)) return { kind: 'DOCUMENT_READ', resetMode: false, retrieveDocuments: true, needsDocumentContent: true }
  if (/\b(?:create|write|draft|generate|make|export)\b/i.test(text) && /\b(?:document|pdf|report|spreadsheet|presentation|resume|résumé)\b/i.test(text)) return { kind: 'DOCUMENT_CREATE', resetMode: false, retrieveDocuments: false, needsDocumentContent: false }
  if (refersToDocument && hasDocument) return { kind: 'DOCUMENT_READ', resetMode: false, retrieveDocuments: true, needsDocumentContent: true }

  if (/\b(?:search|research|look up|find)\b.*\b(?:web|internet|online|latest|current|recent|sources|citations)\b|\b(?:latest|current|recent)\b.*\b(?:news|developments|research|version|price)\b/i.test(text)) return { kind: 'WEB_RESEARCH', resetMode: false, retrieveDocuments: false }
  if (/\b(?:debug|fix|review|write|explain|refactor|compile|test)\b.*\b(?:code|script|function|typescript|javascript|swift|python|bug|error|repository|repo)\b|\b(?:code|script|function)\b.*\b(?:debug|fix|review|write|refactor|test)\b/i.test(text)) return { kind: 'CODE_TASK', resetMode: false, retrieveDocuments: false }
  if (/\b(?:business plan|market analysis|business strategy|competitor analysis|revenue forecast|business task)\b/i.test(text)) return { kind: 'BUSINESS_TASK', resetMode: false, retrieveDocuments: false }
  if (/\b(?:security scan|security audit|vulnerability scan|check.*(?:secure|security)|threat model)\b/i.test(text)) return { kind: 'SECURITY_TASK', resetMode: false, retrieveDocuments: false }
  if (/\b(?:open|launch|tap|click|control)\b.*\b(?:app|application|button|screen|settings|files|photos)\b/i.test(text)) return { kind: 'COMPUTER_CONTROL', resetMode: false, retrieveDocuments: false }
  if (/\b(?:no|not that|i mean|in this app|in this application|here)\b/i.test(text) && context.previousMessages?.some(message => /\b(?:pc|computer|desktop|windows|computer control)\b/i.test(message.text))) return { kind: 'COMPUTER_CONTROL', resetMode: false, retrieveDocuments: false }
  if (/\b(?:remind me|create a reminder|my tasks|my reminders|schedule a task|personal assistant)\b/i.test(text)) return { kind: 'PERSONAL_ASSISTANT', resetMode: false, retrieveDocuments: false }
  if (/^(?:do that|what about it|can you continue|continue|what next)[.!?\s]*$/i.test(text) && context.activeMode && context.activeMode !== 'NORMAL_CHAT') return { kind: 'CLARIFICATION', resetMode: false, retrieveDocuments: false }
  return { kind: 'CHAT', resetMode: false, retrieveDocuments: false }
}

export function shouldRunVideoEditWorkflow(intent: ConversationIntent, detectedVideoEdit: boolean) {
  if (intent.kind === 'IMAGE_GENERATION' || intent.kind === 'IMAGE_EDIT' || intent.kind === 'VIDEO_IMPORT') return false
  return intent.kind === 'VIDEO_EDIT' || detectedVideoEdit
}

export function taskModeForIntent(intent: ConversationIntent): ConversationTaskMode {
  switch (intent.kind) {
    case 'DOCUMENT_CREATE': case 'DOCUMENT_READ': case 'DOCUMENT_SEARCH': case 'DOCUMENT_SUMMARIZE': return 'ACTIVE_DOCUMENT_TASK'
    case 'WEB_RESEARCH': return 'ACTIVE_RESEARCH_TASK'
    case 'CODE_TASK': return 'ACTIVE_CODE_TASK'
    case 'VIDEO_IMPORT': case 'VIDEO_EDIT': return 'ACTIVE_VIDEO_TASK'
    case 'COMPUTER_CONTROL': return 'ACTIVE_COMPUTER_TASK'
    case 'IMAGE_EDIT': case 'IMAGE_GENERATION': return 'ACTIVE_IMAGE_TASK'
    case 'BUSINESS_TASK': return 'ACTIVE_BUSINESS_TASK'
    case 'SECURITY_TASK': return 'ACTIVE_SECURITY_TASK'
    default: return 'NORMAL_CHAT'
  }
}

export function transitionTaskMode(current: ConversationTaskMode, intent: ConversationIntent, event: 'start' | 'complete' | 'cancel'): ConversationTaskMode {
  if (intent.kind === 'CHAT' && intent.resetMode || event !== 'start') return 'NORMAL_CHAT'
  return taskModeForIntent(intent) === 'NORMAL_CHAT' ? current : taskModeForIntent(intent)
}

export function naturalConversationFailure(cause: unknown): string {
  const detail = cause instanceof Error ? cause.message : String(cause)
  if (/KEY_MISSING|save an API key|API key.*Settings/i.test(detail)) return 'I couldn’t answer because the selected provider needs an API key. Add or verify it in Settings, then try again.'
  if (/network|reach|offline|timed out|failed to fetch/i.test(detail)) return 'I couldn’t reach the selected AI provider just now. Check your connection and try again.'
  if (/401|403|unauthorized|forbidden|rejected.*key/i.test(detail)) return 'The selected provider did not authorize this request. Check its connection and permissions in Settings.'
  return 'I couldn’t complete that request with the selected AI provider. Please try again or choose another provider in Settings.'
}
