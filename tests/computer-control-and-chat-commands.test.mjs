import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { routeConversationIntent } from '../src/services/intent-router.ts'
import { CHAT_COMMANDS, filterChatCommands, parseChatCommand } from '../src/services/chat-commands.ts'
import { computerControlLanguage, computerControlReply } from '../src/services/computer-control.ts'

test('PC and desktop operations route to Computer Control', () => {
  for (const prompt of ['How control PC?', 'How can I control my PC?', 'Control my computer', 'Open Chrome', 'Open Notepad', 'Move my mouse', 'Click the search bar', 'Type something', 'Scroll down', 'Take a screenshot', 'Find a file', 'Open Downloads', 'Close an application', 'Control Windows using JARVIS', 'Can you operate my desktop?']) {
    assert.equal(routeConversationIntent(prompt).kind, 'COMPUTER_CONTROL', prompt)
  }
})

test('a correction keeps the recent Computer Control context', () => {
  const route = routeConversationIntent('No, in this application', { previousMessages: [{ role: 'user', text: 'How control PC?' }, { role: 'assistant', text: 'I am the Computer Control Dot inside JARVIS.' }] })
  assert.equal(route.kind, 'COMPUTER_CONTROL')
})

test('PC limitation replies follow English, Armenian, and Russian message language', () => {
  assert.equal(computerControlLanguage('How control PC?'), 'en')
  assert.equal(computerControlLanguage('Ինչպե՞ս կառավարել համակարգիչը'), 'hy')
  assert.equal(computerControlLanguage('Как управлять компьютером?'), 'ru')
  assert.match(computerControlReply('en'), /no authenticated Windows companion connection/i)
  assert.doesNotMatch(computerControlReply('en'), /Control Center|screen mirroring/i)
  assert.match(computerControlReply('ru'), /сопряжён/i)
})

test('slash commands expose real chat handlers and filter by typed text', () => {
  assert.deepEqual(filterChatCommands('comp').map(command => command.name), ['/computer'])
  assert.equal(parseChatCommand('/image a blue robot')?.prompt, 'a blue robot')
  assert.equal(parseChatCommand('/dot computer Open Notepad')?.prompt, 'computer Open Notepad')
  assert.equal(parseChatCommand('/unavailable'), undefined)
  assert.ok(CHAT_COMMANDS.some(command => command.name === '/team' && command.action === 'team'))
  assert.ok(CHAT_COMMANDS.some(command => command.name === '/video' && command.action === 'video'))
})

test('the chat Dot selector is visual, includes all Dots, and persists the active selection', async () => {
  const home = await readFile(new URL('../src/screens/HomeScreen.tsx', import.meta.url), 'utf8')
  const app = await readFile(new URL('../src/IOSApp.tsx', import.meta.url), 'utf8')
  assert.match(home, /Choose a Dot/)
  assert.match(home, /DOTS\.filter\(item => item\.id !== 'jarvis'\)\.map\(item =>/)
  assert.match(home, /onActiveDotChange\?\./)
  assert.match(home, /selectDot\('chat'\)/)
  assert.match(app, /jarvis\.chat\.active-dot\.v1/)
  assert.match(app, /onTeamCommand=/)
  assert.doesNotMatch(app.slice(app.indexOf('const nav = ['), app.indexOf('return <div className={`mobile-shell')), /label: 'Dots'|label: 'Video'/)
})

test('offline companion status remains explicit and no desktop action is claimed', async () => {
  const phone = await readFile(new URL('../src/screens/PhoneControlScreen.tsx', import.meta.url), 'utf8')
  assert.match(phone, /Not connected/)
  assert.match(phone, /No authenticated native phone session is active/)
  assert.match(phone, /Native in-app authenticated remote control is not implemented/)
  assert.match(computerControlReply('en'), /I cannot currently open desktop apps/)
  assert.match(computerControlReply('en'), /I won’t report a PC action as completed/)
})
