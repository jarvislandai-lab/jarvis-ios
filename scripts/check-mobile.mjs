import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const fixture = `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {HomeScreen} from '/src/screens/HomeScreen.tsx'
    import {SettingsSheet} from '/src/screens/SettingsSheet.tsx'
    import {NavigationDrawer} from '/src/screens/NavigationDrawer.tsx'
    import {defaults} from '/src/services/preferences.ts'
    import {OrbContext} from '/src/screens/VoiceOrb.tsx'
    import {designStyle} from '/src/screens/Design.tsx'
    import {ImageMeter} from '/src/screens/ImageMeter.tsx'
    import {trackViewport} from '/src/services/viewport.ts'
    import '/src/ios-app.css'
    import '/src/workspace.css'
    import '/src/design.css'
    import '/src/motion.css'
    import '/src/custom-design.css'
    import '/src/interface.css'
    trackViewport(true)
    const root = createRoot(document.querySelector('#root'))
    const h = React.createElement
    window.renderChat = (count,theme) => root.render(h('div',{className:'mobile-shell is-home','data-theme':theme},
      h('main',{className:'mobile-content'},h(HomeScreen,{name:'Alex',busy:false,
        messages:Array.from({length:count},(_,i)=>({id:String(i),text:'Message '+i+' with details',role:i%2?'assistant':'user'})),
        onGenerateImage:(...args)=>window.generation=args,
        modelChoices:[{label:'Auto',description:'Automatic selection',selected:true,id:'auto'}]}))))
    function Studio(){
      const [prefs,set]=React.useState(defaults)
      return h('div',{className:'mobile-shell',style:designStyle(prefs)},
        h(OrbContext.Provider,{value:prefs},h(SettingsSheet,{title:'Settings',prefs,change:patch=>set(old=>({...old,...patch}))})))
    }
    window.studio=()=>root.render(h(Studio))
    window.drawer=()=>root.render(h('div',{className:'mobile-shell drawer-open'},h(NavigationDrawer,{
      locale:'en',accountId:'fixture',activeConversationId:'0',displayName:'Alex',
      conversations:Array.from({length:12},(_,i)=>({id:String(i),title:'Recent chat '+i,updatedAt:100-i,messages:[]}))})))
    window.meter=activity=>root.render(h(ImageMeter,{activity}))
    renderChat(0,'midnight')
  `
const server = await createServer({cacheDir:'node_modules/.vite-mobile',optimizeDeps:{entries:['src/main.tsx','src/screens/RichText.tsx'],include:['react-markdown','remark-math','remark-gfm','rehype-katex','rehype-highlight','react-dom/client','@capacitor/app','@capacitor/core','@capacitor/camera','@capacitor/browser','@capacitor/filesystem','@capacitor/haptics','@capacitor/share','@supabase/supabase-js','lucide-react','fflate','mammoth','xlsx','jspdf','pdfjs-dist/legacy/build/pdf.mjs']}, plugins:[{name:'chat-fixture',enforce:'pre',load(id){ if(id.endsWith('/src/main.tsx')) return fixture }}], server: { host: '127.0.0.1', port: 0 } })
await server.listen()
let browser
try {
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : { channel: process.env.BROWSER_CHANNEL || 'chrome' })
  const page = await browser.newPage({ viewport: { width:390, height:844 }, reducedMotion:'reduce' })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', error => console.error(error.message) || errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  const field = page.locator('.home-ask textarea')
  await field.waitFor()
  await page.addStyleTag({content:'#root .mobile-shell { padding-top:var(--test-inset) }'})
  await page.evaluate(()=>document.documentElement.style.setProperty('--test-inset','44px'))
  const shot = name => page.screenshot({path:join(tmpdir(),'jarvis-'+name+'.png')})
  await shot('home')
  await page.evaluate(()=>renderChat(1000,'light'))
  await page.getByText('Message 999 with details').waitFor()
  assert.equal(await page.locator('.home-inline-message').count(),40)
  await page.getByText('Show earlier messages').click()
  assert.equal(await page.locator('.home-inline-message').count(),80)
  console.log('Long chat fixture: 1000 messages, 40 mounted initially and 80 after expanding.')
  await page.evaluate(()=>renderChat(30,'light'))
  await page.locator('.home-inline-message').first().waitFor()
  const emptyHeight = (await field.boundingBox()).height
  await field.fill('A')
  assert.equal((await field.boundingBox()).height,emptyHeight)
  await field.fill('Hello\nԲարև\nПривет')
  assert.equal(await field.inputValue(),'Hello\nԲարև\nПривет')
  assert.ok((await field.boundingBox()).height > emptyHeight)
  await field.fill('draft')
  for (const [width,height] of [[320,568],[375,312],[390,470],[844,178],[430,932]]) {
    await page.setViewportSize({width,height})
    const inset = width === 844 ? 0 : 44
    await page.evaluate(value=>document.documentElement.style.setProperty('--test-inset',value+'px'),inset)
    const rect = selector => page.locator(selector).boundingBox()
    const send = await rect('.home-send')
    const head = await rect('.app-topbar')
    const box = await field.boundingBox()
    console.log(width,height,head.y,box.y,send.y+send.height)
    assert.ok(head.y>=inset && box.y>=head.y+head.height && send.y+send.height<=height && send.x+send.width<=width)
    const controls=await page.locator('.home-agent-select,.home-tools-trigger,.home-image-generate-toggle,.home-attach-wrap>button,.home-send').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()))
    assert.equal(controls.length,5)
    for(const [i,control] of controls.entries()){
      assert.ok(control.width>=44 && control.height>=44 && control.x>=0 && control.right<=width && Math.abs(control.y-controls[0].y)<2,JSON.stringify(controls))
      if(i)assert.ok(control.x>=controls[i-1].right-1)
    }
    assert.equal(await field.inputValue(),'draft')
    assert.ok(await field.evaluate(el=>document.activeElement===el))
    await page.locator('.home-agent-select').click()
    const menu = await rect('.chat-dot-selector')
    if (width===375) await shot('menu')
    assert.ok(menu.y>=inset && menu.y+menu.height<=height && menu.x>=0 && menu.x+menu.width<=width)
    assert.ok(await page.locator('.chat-dot-option').evaluateAll(rows=>rows.every(row=>{
      const [icon,label,check]=Array.from(row.children,el=>el.getBoundingClientRect())
      return row.offsetHeight>=44 && icon.right<=label.left && label.right<=check.left
    })))
    await field.click()
    assert.equal(await page.locator('.chat-dot-selector').count(),0)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollTop),0)
    if(width===430) await shot('chat')
  }
  await page.locator('.topbar-model-select').click()
  await field.click()
  assert.equal(await page.locator('.topbar-model-menu').count(),0)
  await page.locator('.home-image-generate-toggle').click()
  await page.locator('.studio summary').click()
  await page.locator('.studio input').first().fill('42')
  await page.locator('.studio-submit').click()
  assert.deepEqual(await page.evaluate(()=>window.generation),['draft','local','balanced',{seed:42,negativePrompt:''}])
  await page.evaluate(()=>meter('Generating locally · 50%'))
  await page.getByRole('progressbar').waitFor()
  assert.equal(await page.locator('progress').getAttribute('value'),'50')
  await page.evaluate(()=>meter('Generating an image with Gemini'))
  await page.getByText('Generating an image with Gemini').waitFor()
  assert.equal(await page.locator('progress').getAttribute('value'),null)
  await page.evaluate(()=>drawer())
  await page.getByRole('button',{name:'Actions for Recent chat 1',exact:true}).click()
  await shot('drawer')
  const foot=page.locator('.jarvis-drawer-foot')
  const box=await foot.boundingBox()
  for(const text of ['Delete','Recent chat 11']){
    const row=page.getByText(text,{exact:true})
    await row.scrollIntoViewIfNeeded()
    const rect=await row.boundingBox()
    assert.ok(rect.y+rect.height<=box.y+1)
    assert.deepEqual(await foot.boundingBox(),box)
  }
  await page.setViewportSize({width:390,height:844})
  await page.evaluate(()=>window.studio())
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('Orb & Design')
  await click('Galaxy')
  const spectrum = page.getByRole('slider',{name:'Orb color spectrum'})
  await spectrum.waitFor({state:'visible'})
  await shot('studio')
  await spectrum.press('End')
  assert.equal(await spectrum.inputValue(),'8')
  await spectrum.press('Home')
  assert.equal(await spectrum.inputValue(),'0')
  await page.locator('.theme-samples').getByText('Copper').click()
  await click('Flow')
  await click('Snow')
  await shot('effects')
  await click('Preview design')
  await page.locator('.design-full[open] canvas[data-orb=Galaxy]').waitFor()
  await click('Close preview')
  await page.setViewportSize({width:320,height:568})
  await page.getByRole('switch',{name:'Floating sidebar'}).click()
  await shot('widgets')
  await page.getByRole('switch',{name:'Place sidebar on the left'}).waitFor()
  assert.ok(await page.locator('.designer').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  assert.deepEqual(errors,[])
} finally {
  await browser?.close()
  await server.close()
}
