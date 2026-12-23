import { registerPlugin } from '@capacitor/core'
import { appLinks, composeLinks, type Command } from './commands'

export type Contact = { name: string; emails: string[]; phones: string[] }
const Device = registerPlugin<any>('JarvisVoice')
const PHOTOS_SEEN = 'jarvis.ios.photos-seen.v1'

async function openFirst(links: string[]) {
  for (const url of links) if ((await Device.openURL({ url })).opened) return true
  return false
}

async function resolve(to: string, field: 'emails' | 'phones') {
  if (field === 'emails' ? to.includes('@') : /^[+\d][\d\s()-]+$/.test(to)) return to
  const { contacts } = await Device.findContact({ name: to }) as { contacts: Contact[] }
  const found = contacts.filter(item => item[field].length)
  const exact = found.filter(item => item.name.toLowerCase() === to.toLowerCase())
  const matches = exact.length ? exact : found
  if (!matches.length) throw new Error(`I couldn't find ${field === 'emails' ? 'an email address' : 'a phone number'} for ${to} in your contacts.`)
  if (matches.length > 1) throw new Error(`More than one contact matches: ${matches.slice(0, 4).map(item => item.name).join(', ')}. Say the full name.`)
  return matches[0][field][0]
}

export async function runCommand(command: Exclude<Command, { kind: 'look' }>): Promise<string> {
  if (command.kind === 'inbox') return 'iOS does not let me read other apps\u2019 inboxes. Open your inbox, take a screenshot, then come back and say \u201clook at my screen\u201d.'
  if (command.kind === 'open') return await openFirst(appLinks(command.app)) ? `Opening ${command.app}.` : `I couldn't open ${command.app}. Check that it is installed.`
  if (command.kind === 'search') return await openFirst([`https://www.google.com/search?q=${encodeURIComponent(command.query)}`]) ? `Searching for ${command.query}.` : 'I could not open the search.'
  if (command.kind === 'call') {
    const number = await resolve(command.to, 'phones')
    return await openFirst([`tel:${number.replace(/[^+\d]/g, '')}`]) ? `Calling ${command.to}. Confirm on screen.` : 'This device cannot make calls.'
  }
  const email = command.channel === 'gmail' || command.channel === 'mail'
  // Telegram links cannot pick the recipient, so no contact lookup is needed.
  const to = command.channel === 'telegram' ? '' : await resolve(command.to, email ? 'emails' : 'phones')
  if (!await openFirst(composeLinks(command.channel, to, command.body))) return 'I could not open that app. Check that it is installed.'
  return command.channel === 'telegram' ? `Telegram is open. Choose ${command.to}, check the message and tap Send.` : `Your draft to ${command.to} is ready. Check it and tap Send.`
}

export async function readImages(source: 'screenshot' | 'photos'): Promise<{ text: string; count: number }> {
  const since = source === 'photos' ? Number(localStorage.getItem(PHOTOS_SEEN)) || Date.now() / 1000 - 86400 : 0
  const { images } = await Device.readImages({ screenshotsOnly: source === 'screenshot', since, limit: source === 'screenshot' ? 1 : 8 }) as { images: { created: number; text: string }[] }
  if (source === 'photos' && images.length) localStorage.setItem(PHOTOS_SEEN, String(Math.max(...images.map(item => item.created))))
  const text = images.map((item, i) => `Image ${i + 1}, taken ${new Date(item.created * 1000).toLocaleString()}:\n${item.text.slice(0, Math.floor(6000 / images.length)) || '(no readable text)'}`).join('\n\n')
  return { text, count: images.length }
}
