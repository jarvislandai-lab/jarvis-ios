import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const fixture = `
    import React from 'react'
    import {createRoot} from 'react-dom/client'
    import {HomeScreen} from '/src/screens/HomeScreen.tsx'
    import {trackViewport} from '/src/services/viewport.ts'
    import '/src/ios-app.css'
    import '/src/workspace.css'
    import '/src/design.css'
    import '/src/motion.css'
    trackViewport(true)
    const root = createRoot(document.querySelector('#root'))
    const h = React.createElement
    window.renderChat = (count,theme) => root.render(h('div',{className:'mobile-shell is-home','data-theme':theme},
      h('main',{className:'mobile-content'},h(HomeScreen,{name:'Alex',busy:false,
        messages:Array.from({length:count},(_,i)=>({id:String(i),text:'Message '+i+' with details',role:i%2?'assistant':'user'})),
        onGenerateImage:(...args)=>window.generation=args,
        modelChoices:[{label:'Auto',description:'Automatic selection',selected:true,id:'auto'}]}))))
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
  await field.fill('Hello\nԲարև\nПривет')
  assert.equal(await field.inputValue(),'Hello\nԲարև\nПривет')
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
  assert.deepEqual(errors,[])
} finally {
  await browser?.close()
  await server.close()
}
