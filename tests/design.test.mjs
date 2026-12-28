import test from 'node:test'
import assert from 'node:assert/strict'
import {parseReminder} from '../src/services/assistant-data.ts'
import {defaults,cleanPreferences,shapes,gradients,themes,effects} from '../src/services/preferences.ts'
test('stored design choices and invalid defaults',()=>{
  assert.deepEqual([shapes.length,gradients.length,Object.keys(themes).length,effects.length],[6,9,12,6])
  for(const shape of shapes){
    const p={...defaults,shape,color:'#ff702d',palette:'Copper',effect:'Rain',blur:60}
    assert.deepEqual(cleanPreferences(p),p)
  }
  assert.deepEqual(cleanPreferences({color:'invalid',palette:'constructor',photo:'bad',blur:101}),defaults)
})
test('clock-first, relative, to-do and time-only replies',()=>{
 const now=new Date(2026,11,27,20,50)
 for(const t of ['Remind me today at 23:07 call mam','Set a reminder for 11:07 PM to call mam','Add a to-do: call mam at 23:07']){
   assert.deepEqual(parseReminder(t,now),{title:'call mam',dueAt:new Date(2026,11,27,23,7).toISOString()})
 }
 assert.equal(parseReminder('remind me to call in 10 seconds',now).dueAt,new Date(+now+10000).toISOString())
 assert.equal(parseReminder('in 5 minutes',now,'Remind me to call').title,'call')
 assert.equal(parseReminder('remind me every day at 23:00 to call',now),undefined)
})
