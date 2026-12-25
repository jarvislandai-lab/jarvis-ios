import type { DotId } from './types.ts'

export type ChatCommand = { name: string; description: string; dot?: DotId; action: 'dot-picker' | 'select-dot' | 'image' | 'video' | 'team' }

export const CHAT_COMMANDS: ChatCommand[] = [
  { name: '/dot', description: 'Choose an AI Dot', action: 'dot-picker' },
  { name: '/image', description: 'Generate an image on this iPhone', action: 'image' },
  { name: '/video', description: 'Attach a video for available video tools', action: 'video' },
  { name: '/research', description: 'Research and analyze', dot: 'research', action: 'select-dot' },
  { name: '/code', description: 'Write or analyze code', dot: 'code', action: 'select-dot' },
  { name: '/business', description: 'Business planning and analysis', dot: 'business', action: 'select-dot' },
  { name: '/security', description: 'Defensive security help', dot: 'security', action: 'select-dot' },
  { name: '/computer', description: 'Computer Control status and help', dot: 'computer', action: 'select-dot' },
  { name: '/personal', description: 'Personal Assistant', dot: 'personal', action: 'select-dot' },
  { name: '/team', description: 'Run the existing multi-Dot workflow', action: 'team' },
]

export function filterChatCommands(query: string) {
  const needle = query.trim().toLowerCase()
  return CHAT_COMMANDS.filter(command => !needle || `${command.name} ${command.description}`.includes(needle))
}

export function parseChatCommand(value: string): { command: ChatCommand; prompt: string } | undefined {
  const match = value.trim().match(/^\/(dot|image|video|research|code|business|security|computer|personal|team)(?:\s+([\s\S]*))?$/i)
  if (!match) return undefined
  const name = `/${match[1].toLowerCase()}`
  const command = CHAT_COMMANDS.find(item => item.name === name)!
  return { command, prompt: match[2]?.trim() || '' }
}
