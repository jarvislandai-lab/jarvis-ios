export type Channel = 'gmail' | 'mail' | 'whatsapp' | 'telegram' | 'sms'
export type Command =
  | { kind: 'open'; app: string }
  | { kind: 'compose'; channel: Channel; to: string; body: string }
  | { kind: 'call'; to: string }
  | { kind: 'search'; query: string }
  | { kind: 'look'; source: 'screenshot' | 'photos' }
  | { kind: 'inbox' }

const CHANNELS: Record<string, Channel> = { gmail: 'gmail', email: 'mail', mail: 'mail', whatsapp: 'whatsapp', "what's app": 'whatsapp', telegram: 'telegram', message: 'sms', messages: 'sms', imessage: 'sms', sms: 'sms', text: 'sms' }
const APP = "(gmail|email|mail|whatsapp|what's app|telegram|imessage|messages|message|sms|text)"
const SAYING = '(?:\\s*:\\s*|\\s*,?\\s+(?:and\\s+)?(?:saying|say|that says|tell (?:him|her|them)(?: that)?)\\s+)'

export function parseCommand(input: string): Command | null {
  const text = input.trim().replace(/^(?:(?:hey|ok|okay)\s+)?jarvis[,\s]+/i, '').replace(/^(?:please|can you|could you)\s+/i, '').replace(/[.!]+$/, '')
  let m: RegExpMatchArray | null
  if (/^(?:look at|read|check|see)\s+(?:my\s+|the\s+|this\s+)?(?:screen|screenshot)\b/i.test(text)) return { kind: 'look', source: 'screenshot' }
  if (/^(?:check|look at|read|show)\s+(?:my\s+|the\s+)?(?:new|latest|recent)\s+(?:photos?|images?|pictures?|screenshots)\b/i.test(text)) return { kind: 'look', source: 'photos' }
  if (/^(?:check|read)\s+(?:my\s+)?(?:inbox(?:es)?|e-?mails?|messages)\??$/i.test(text)) return { kind: 'inbox' }

  const compose = (app: string, to: string, body = ''): Command => ({ kind: 'compose', channel: CHANNELS[app.toLowerCase()], to: to.trim(), body: body.trim() })
  // "write (to) Anna on Gmail saying ..."
  if ((m = text.match(new RegExp(`^(?:write|send)\\s+(?:(?:a|an)\\s+(?:message|e-?mail)\\s+)?(?:to\\s+)?(.+?)\\s+(?:on|with|in|via|using)\\s+${APP}(?:${SAYING}(.+))?$`, 'is')))) return compose(m[2], m[1], m[3])
  // "send a WhatsApp to Anna saying ..."
  if ((m = text.match(new RegExp(`^(?:write|send)\\s+(?:a|an)\\s+${APP}\\s+to\\s+(.+?)(?:${SAYING}(.+))?$`, 'is')))) return compose(m[1], m[2], m[3])
  // "email Anna saying ...", "text Anna: ..."
  if ((m = text.match(new RegExp(`^(e-?mail|gmail|whatsapp|telegram|message|text)\\s+(.+?)${SAYING}(.+)$`, 'is')))) return compose(/^e-/i.test(m[1]) ? 'email' : m[1], m[2], m[3])

  if ((m = text.match(/^(?:call|phone|ring)\s+(?!me\b|it\b|this\b)([+\d][\d\s()-]{3,}|[\p{L}'-]+(?:\s[\p{L}'-]+)?)$/iu))) return { kind: 'call', to: m[1] }
  if ((m = text.match(/^(?:search(?:\s+the web)?(?:\s+for)?|google)\s+(.+)$/i))) return { kind: 'search', query: m[1] }
  if ((m = text.match(/^(?:open|launch)\s+(?:the\s+|my\s+)?([^?,]+?)(?:\s+app)?$/i)) && m[1].split(/\s+/).length <= 3) return { kind: 'open', app: m[1] }
  return null
}

// Apps with a public link. Anything else is handed to a Shortcut named "Open <app>".
const APPS: Record<string, string[]> = {
  gmail: ['googlegmail://', 'https://mail.google.com'], mail: ['message://'], whatsapp: ['whatsapp://', 'https://web.whatsapp.com'],
  telegram: ['tg://', 'https://web.telegram.org'], youtube: ['youtube://', 'https://youtube.com'], instagram: ['instagram://', 'https://instagram.com'],
  facebook: ['fb://', 'https://facebook.com'], tiktok: ['snssdk1233://', 'https://tiktok.com'], spotify: ['spotify://', 'https://open.spotify.com'],
  music: ['music://'], maps: ['maps://'], 'google maps': ['comgooglemaps://', 'https://maps.google.com'], photos: ['photos-redirect://'],
  calendar: ['calshow://'], notes: ['mobilenotes://'], reminders: ['x-apple-reminderkit://'], messages: ['sms:'], phone: ['tel:'],
  facetime: ['facetime:'], shortcuts: ['shortcuts://'], chrome: ['googlechrome://'], safari: ['https://www.google.com'],
  x: ['twitter://', 'https://x.com'], twitter: ['twitter://', 'https://x.com'], discord: ['discord://'], zoom: ['zoomus://'], viber: ['viber://'],
}
export function appLinks(app: string): string[] {
  const name = app.toLowerCase().trim()
  return APPS[name] || [`shortcuts://run-shortcut?name=${encodeURIComponent(`Open ${app.trim()}`)}`]
}

export function composeLinks(channel: Channel, address: string, body: string): string[] {
  const to = encodeURIComponent(address), text = encodeURIComponent(body), phone = address.replace(/\D/g, '')
  if (channel === 'gmail') return [`googlegmail:///co?to=${to}&body=${text}`, `mailto:${to}?body=${text}`]
  if (channel === 'mail') return [`mailto:${to}?body=${text}`]
  if (channel === 'whatsapp') return [`whatsapp://send?${phone ? `phone=${phone}&` : ''}text=${text}`]
  if (channel === 'telegram') return [`tg://msg?text=${text}`]
  return [`sms:${address.replace(/[^+\d]/g, '')}&body=${text}`]
}
