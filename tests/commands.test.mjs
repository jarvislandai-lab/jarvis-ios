import test from 'node:test'
import assert from 'node:assert/strict'
import { appLinks, composeLinks, parseCommand } from '../src/services/commands.ts'

test('spoken phone commands are recognised', () => {
  assert.deepEqual(parseCommand('Jarvis, open YouTube.'), { kind: 'open', app: 'YouTube' })
  assert.deepEqual(parseCommand('write to Anna with Gmail saying I will be late'), { kind: 'compose', channel: 'gmail', to: 'Anna', body: 'I will be late' })
  assert.deepEqual(parseCommand('send a WhatsApp to David'), { kind: 'compose', channel: 'whatsapp', to: 'David', body: '' })
  assert.deepEqual(parseCommand('email bob@example.com saying hello'), { kind: 'compose', channel: 'mail', to: 'bob@example.com', body: 'hello' })
  assert.deepEqual(parseCommand('call Anna'), { kind: 'call', to: 'Anna' })
  assert.deepEqual(parseCommand('look at my screen'), { kind: 'look', source: 'screenshot' })
  assert.deepEqual(parseCommand('check my new images'), { kind: 'look', source: 'photos' })
})
test('ordinary questions still go to the model', () => {
  for (const text of ['write an essay about space', 'how do I open a bank account?', 'open source software is popular because it is free', 'call me Bob', 'text me a joke']) assert.equal(parseCommand(text), null, text)
})
test('links escape message text and unknown apps use a Shortcut', () => {
  assert.equal(composeLinks('gmail', 'a@b.com', 'a & b')[0], 'googlegmail:///co?to=a%40b.com&body=a%20%26%20b')
  assert.equal(appLinks('Bank')[0], 'shortcuts://run-shortcut?name=Open%20Bank')
})
