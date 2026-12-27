import test from 'node:test'
import assert from 'node:assert/strict'
import {persistPreferences,resetPreferences} from '../src/services/settings-store.ts'
import {defaults,readPreferences} from '../src/services/preferences.ts'
import {DEFAULT_SETTINGS,loadSettings} from '../src/services/storage.ts'

test('appearance and accessibility persist independently for each profile',()=>{
  const values=new Map()
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)
  }})
  try {
    persistPreferences('alex',{...DEFAULT_SETTINGS,theme:'system'},{...defaults,scale:1.5,reduced:true,haptics:false})
    assert.equal(loadSettings('alex').theme,'system')
    assert.equal(readPreferences('alex').scale,1.5)
    assert.equal(readPreferences('alex').reduced,true)
    assert.equal(readPreferences('alex').haptics,false)
    assert.deepEqual(readPreferences('other'),defaults)
    assert.throws(()=>persistPreferences('',DEFAULT_SETTINGS,defaults))
  } finally {delete globalThis.localStorage}
})
test('reset preserves identity, connection, privacy and reminder choices',()=>{
  const before={...defaults,avatar:'photo',onboarded:true,memory:false,reminders:false,scale:1.6,instructions:'example'}
  const result=resetPreferences({...DEFAULT_SETTINGS,ollamaEndpoint:'local',theme:'blue'},before)
  assert.deepEqual(result.prefs,{...before,scale:1,instructions:''})
  assert.equal(result.settings.ollamaEndpoint,'local')
  assert.equal(result.settings.theme,DEFAULT_SETTINGS.theme)
  assert.equal(before.scale,1.6)
})
