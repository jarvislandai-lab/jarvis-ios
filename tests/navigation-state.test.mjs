import test from 'node:test'
import assert from 'node:assert/strict'
import { drawerProgress, shouldCloseDrawer, shouldOpenDrawer } from '../src/services/navigation.ts'

test('drawer edge swipe opens on deliberate distance or quick velocity', () => {
  assert.equal(shouldOpenDrawer({ startX: 8, startTime: 100, endX: 100, endTime: 400 }), true)
  assert.equal(shouldOpenDrawer({ startX: 20, startTime: 100, endX: 45, endTime: 130 }), true)
  assert.equal(shouldOpenDrawer({ startX: 60, startTime: 100, endX: 150, endTime: 250 }), false)
  assert.equal(shouldOpenDrawer({ startX: 12, startTime: 100, endX: 52, endTime: 300 }), false)
})

test('drawer drag close requires horizontal travel or close velocity', () => {
  assert.equal(shouldCloseDrawer({ startX: 240, startTime: 100, endX: 145, endTime: 400 }), true)
  assert.equal(shouldCloseDrawer({ startX: 240, startTime: 100, endX: 220, endTime: 125 }), true)
  assert.equal(shouldCloseDrawer({ startX: 240, startTime: 100, endX: 225, endTime: 400 }), false)
})

test('vertical, tiny and reversing swipes cancel and overdrag is bounded',()=>{
  const swipe={startX:10,endX:150,startTime:0,endTime:200}
  assert.equal(shouldOpenDrawer({...swipe,dy:190}),false)
  assert.equal(shouldOpenDrawer({...swipe,endX:12,endTime:1}),false)
  assert.equal(shouldOpenDrawer({...swipe,velocity:-1}),false)
  assert.equal(drawerProgress(false,150,300),.5)
  assert.ok(drawerProgress(true,500,300)<1.05)
  assert.ok(drawerProgress(false,-500,300)>-.05)
})
