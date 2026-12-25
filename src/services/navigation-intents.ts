import type { DotId } from './types'

export type NavigationIntent =
  | { kind: 'chat' }
  | { kind: 'assistant' }
  | { kind: 'dot'; dot: DotId }
  | { kind: 'connections'; query?: string; view?: 'marketplace' | 'overview' }
  | { kind: 'video-studio' }
  | { kind: 'learning' }
  | { kind: 'actions' }

const DOT_NAMES: Array<[DotId, RegExp]> = [
  ['jarvis', /\b(?:jarvis(?:\s+dot)?|main assistant)\b/i],
  ['code', /\bcode(?:\s+dot)?\b/i],
  ['research', /\bresearch(?:\s+dot)?\b/i],
  ['business', /\bbusiness(?:\s+dot)?\b/i],
  ['security', /\bsecurity(?:\s+dot)?\b/i],
  ['computer', /\bcomputer control(?:\s+dot)?\b/i],
  ['personal', /\bpersonal assistant(?:\s+dot)?\b/i],
]

export function parseNavigationIntent(input: string): NavigationIntent | undefined {
  const text = input.trim().replace(/^(?:(?:hey|ok|okay)\s+)?jarvis[,\s]+/i, '').replace(/[.!?]+$/u, '')
  if (/^(?:go\s+back\s+to|return\s+to|open|switch\s+to|show\s+me)\s+(?:the\s+)?(?:main\s+)?chat$/i.test(text) || /^(?:back\s+to\s+chat|chat)$/i.test(text)) return { kind: 'chat' }
  if (/^(?:open|show|go\s+to)\s+(?:my\s+)?personal assistant(?:\s+workspace)?$/i.test(text)) return { kind: 'assistant' }
  if (/^(?:show|list)\s+(?:my\s+)?available actions$/i.test(text)) return { kind: 'actions' }
  if (/^(?:open|show|go\s+to)\s+(?:the\s+)?(?:video\s+studio|video editor)$/i.test(text)) return { kind: 'video-studio' }
  if (/^(?:open|show|go\s+to)\s+(?:the\s+)?(?:learning dashboard|learning and improvement)$/i.test(text)) return { kind: 'learning' }
  if (/^(?:show|list)\s+(?:my\s+)?connected applications$/i.test(text)) return { kind: 'connections', view: 'overview' }
  const connect = text.match(/^(?:connect|open|disconnect)\s+(.+)$/i)
  if (connect && /^(?:gmail|google drive|google calendar|github|slack|notion)$/i.test(connect[1].trim())) return { kind: 'connections', query: connect[1].trim() }
  const showConnection = text.match(/^(?:which applications can you connect to|search for)\s*(.*)$/i)
  if (showConnection) return { kind: 'connections', query: showConnection[1].trim() || undefined }
  if (/^(?:open|show|switch to|go to)\s+(?:the\s+)?connections?(?:\s+tab)?$/i.test(text)) return { kind: 'connections' }
  if (/^(?:open|show|switch to|go to)\s+(?:the\s+)?dots?$/i.test(text)) return { kind: 'dot', dot: 'jarvis' }
  if (/^(?:open|show(?:\s+me)?|switch to|go to|activate|use)\s+(.+)$/i.test(text)) {
    const target = text.replace(/^(?:open|show(?:\s+me)?|switch to|go to|activate|use)\s+/i, '').replace(/^the\s+/i, '')
    const match = DOT_NAMES.find(([, pattern]) => pattern.test(target))
    if (match) return { kind: 'dot', dot: match[0] }
  }
  const match = DOT_NAMES.find(([, pattern]) => pattern.test(text) && /\b(?:open|show|switch|activate|use)\b/i.test(text))
  return match ? { kind: 'dot', dot: match[0] } : undefined
}
