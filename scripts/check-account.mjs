import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Exercise the real Supabase client with isolated, local HTTP fixtures only.
const api='https://fixture.supabase.co'
const server=await createServer({cacheDir:'node_modules/.vite-account',optimizeDeps:{entries:['src/main.tsx','src/screens/RichText.tsx'],include:['react-markdown','remark-math','remark-gfm','rehype-katex','rehype-highlight','react-dom/client','@capacitor/app','@capacitor/core','@capacitor/camera','@capacitor/browser','@capacitor/filesystem','@capacitor/haptics','@capacitor/share','@supabase/supabase-js','lucide-react','fflate','mammoth','xlsx','jspdf','pdfjs-dist/legacy/build/pdf.mjs']},envFile:false,define:{
  'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(api),
  'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('public-test-value')
},server:{host:'127.0.0.1',port:0}})
await server.listen()
let browser
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
  const page=await browser.newPage({viewport:{width:375,height:740},reducedMotion:'reduce'})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('dialog',dialog=>dialog.accept('QA notebook'))
  let user={id:'11111111-1111-4111-8111-111111111111',email:'qa@example.com',aud:'authenticated',role:'authenticated',user_metadata:{display_name:'Aram'},email_confirmed_at:new Date().toISOString()}
  const history=[{user_id:user.id,id:'22222222-2222-4222-8222-222222222222',title:'Planning',dot:'chat',updated_at:new Date().toISOString(),messages:[{id:'one',role:'user',text:'Բարև мир',createdAt:1},{id:'two',role:'assistant',text:'## Answer\n\nAll set',createdAt:2}]}]
  const calls=[]
  const writes=[]
  await page.route('**/*',async route=>{
    const req=route.request()
    if(req.url().startsWith(server.resolvedUrls.local[0]))return route.continue()
    if(!req.url().startsWith(api+'/'))return route.abort()
    const path=new URL(req.url()).pathname
    const respond=(json,status=200)=>route.fulfill({status,json,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'}})
    if(req.method()==='OPTIONS')return respond({})
    calls.push(path)
    if(path.endsWith('/signup')){
      const data=req.postDataJSON()
      user={...user,email:data.email,user_metadata:data.data,identities:[{provider:'email'}]}
      return respond(user)
    }
    if(path.endsWith('/token')){
      if(req.postDataJSON().email==='fail@example.com')return respond({message:'Invalid login credentials'},400)
      return respond({user,expires_in:3600,token_type:'bearer',access_token:'fixture-only',refresh_token:'fixture-only'})
    }
    if(path.endsWith('/user')){
      if(req.method()==='PUT')user={...user,user_metadata:{...user.user_metadata,...req.postDataJSON().data}}
      return respond(user)
    }
    if(path.endsWith('jarvis_conversations')){
      if(req.method()==='POST')writes.push(...req.postDataJSON())
      return respond(req.method()==='GET'?history:[])
    }
    if(path.includes('quota'))return respond({limit:3,used:1,remaining:2})
    return respond({})
  })
  const shot=async name=>page.screenshot({path:join(tmpdir(),'jarvis-'+name+'.png')})
  const click=name=>page.getByRole('button',{name,exact:true}).first().click()
  const field=page.locator('.home-ask textarea')
  await page.goto(server.resolvedUrls.local[0],{timeout:45000})
  await page.locator('.identity').waitFor()
  await shot('login')
  await click('Create account')
  await page.locator('[autocomplete=name]').fill('Test User')
  await page.locator('[autocomplete=new-password]').first().fill('example-value')
  await page.locator('[autocomplete=new-password]').last().fill('mismatch')
  await page.getByText('Passwords do not match.').waitFor()
  await click('Back to sign in')
  await click('Forgot password?')
  await page.locator('[type=email]').fill(user.email)
  await click('Send reset link')
  await page.getByText(/check your inbox for a reset/i).waitFor()
  await click('Back to sign in')
  const login=async email=>{
    await page.locator('[type=email]').fill(email)
    await page.locator('[type=password]').fill('test-only')
    await click('Sign in')
  }
  await login('fail@example.com')
  await page.locator('.identity [role=alert]').waitFor()
  await login(user.email)
  await field.waitFor()
  await click('Open account menu')
  await click('Manage account')
  await page.locator('.profile-sheet').waitFor()
  await shot('dashboard')
  await page.getByText('Edit profile',{exact:true}).click()
  await page.getByLabel('Display name').fill('Լուսինե')
  await click('Save profile')
  await page.getByText('Display name saved.').waitFor()
  assert.equal(user.user_metadata.display_name,'Լուսինե')
  await click('Close dashboard')
  await click('Open navigation drawer')
  await shot('drawer')
  await page.locator('.drawer-chat-open').first().click()
  await page.getByText('Բարև мир').waitFor()
  await page.getByRole('heading',{name:'Answer'}).waitFor()
  await click('Branch text conversation')
  await page.getByText(/Text branch created/).waitFor()
  await click('Open navigation drawer')
  await page.locator('.jarvis-drawer-foot button').first().click()
  await page.locator('.preferences').waitFor()
  await shot('before')
  await page.getByRole('combobox',{name:'Appearance',exact:true}).selectOption('light')
  await page.getByRole('combobox',{name:'Interface and reply language'}).selectOption('hy')
  await page.getByLabel('Use saved memory').uncheck()
  await page.getByText('Sync response preferences').click()
  await click('Save to account')
  await page.getByText('Response preferences saved to your account.').waitFor()
  assert.deepEqual(user.user_metadata.jarvis_replies,{language:'hy',style:'natural',detail:'adaptive'})
  await page.getByRole('combobox',{name:'Interface and reply language'}).selectOption('ru')
  await click('Restore from account')
  await page.getByText('Response preferences restored.').waitFor()
  assert.equal(await page.getByRole('combobox',{name:'Interface and reply language'}).inputValue(),'hy')
  await page.getByText('Display and accessibility').click()
  const scale=page.getByRole('slider',{name:/Text size/})
  await scale.focus()
  await scale.press('End')
  await page.locator('html[data-large=true]').waitFor()
  assert.equal(await page.locator('.mobile-content').evaluate(el=>el.scrollWidth-el.clientWidth),0)
  await scale.press('Home')
  await page.getByText('Images and reminders').click()
  await page.getByLabel('Default local image quality').selectOption('quality')
  await shot('settings')
  await page.reload()
  await field.waitFor()
  assert.equal(await page.locator('.mobile-shell').getAttribute('data-theme'),'light')
  assert.equal(await field.getAttribute('placeholder'),'Հարցրեք ցանկացած բան…')
  await click('Open image generation')
  assert.equal(await page.locator('.studio select').last().inputValue(),'quality')
  await click('Close image generation')
  for(const [route,label] of [['Library','library'],['Scheduled','tasks'],['Videos','video'],['Images','images'],['Dots','dots'],['Notes','notes'],['Connections','connections'],['Phone Control','phone'],['Team workflow','team']]){
    await click('Open navigation drawer')
    if(['dots','notes','connections','phone','team'].includes(label))await page.getByText('Tools and notebooks').click()
    await page.locator('.jarvis-drawer').getByRole('button',{name:route,exact:true}).click()
    await page.locator('.mobile-page').first().waitFor()
    await shot(label)
    const overflow=await page.locator('.mobile-content').evaluate(el=>el.scrollWidth-el.clientWidth)
    console.log(label,'horizontal overflow',overflow)
    assert.equal(overflow,0,label+' must fit the viewport')
    await click('Return to current chat')
  }
  assert.ok(!writes.some(item=>item.id===history[0].id),'Unchanged server chat was uploaded')
  await page.locator('input[accept*=".markdown"]').last().setInputFiles({name:'sample.txt',mimeType:'text/plain',buffer:Buffer.from('Private file')})
  await click('Remove sample.txt')
  assert.equal(await page.locator('.home-file-preview').count(),0)
  await field.fill('Add a task: check dashboard')
  await click('Send')
  await page.getByText('Task saved on this device. No notification was scheduled.').waitFor()
  await click('Open navigation drawer')
  await page.locator('.jarvis-drawer-foot button').last().click()
  await field.fill('saved draft')
  await page.reload()
  await field.waitFor()
  assert.equal(await field.inputValue(),'saved draft')
  await click('Start temporary chat')
  await page.locator('input[accept*=".markdown"]').last().setInputFiles({name:'private.txt',mimeType:'text/plain',buffer:Buffer.from('temporary document')})
  await page.getByRole('button',{name:'Remove private.txt'}).waitFor()
  await field.fill('Summarize this document')
  await click('Send')
  await page.locator('.home-inline-message.assistant').waitFor()
  const records=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('jarvis-local-attachments-v1')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      if(!db.objectStoreNames.contains('conversation-attachments')){db.close();return resolve([])}
      const query=db.transaction('conversation-attachments').objectStore('conversation-attachments').getAll()
      query.onsuccess=()=>{db.close();resolve(query.result)}
    }
  }))
  assert.ok(!JSON.stringify(records).includes('temporary document'))
  await field.fill('temporary content')
  assert.ok(!(await page.evaluate(()=>JSON.stringify(localStorage))).includes('temporary content'))
  await click('Open account menu')
  await click('Log out')
  await page.locator('.identity').waitFor()
  user={...user,id:'33333333-3333-4333-8333-333333333333',email:'other@example.com',user_metadata:{}}
  await login(user.email)
  await field.waitFor()
  assert.equal(await field.inputValue(),'')
  assert.equal(await page.locator('.home-inline-message').count(),0)
  assert.ok(!JSON.stringify(writes).includes('private.txt'))
  assert.ok(!JSON.stringify(writes).includes('temporary content'))
  await click('Open account menu')
  await click('Manage account')
  await page.locator('.profile-sheet').waitFor()
  assert.match(await page.locator('.metrics').innerText(),/0\s*Active tasks/)
  await click('Close dashboard')
  await click('Open account menu')
  await click('Log out')
  await page.locator('.identity').waitFor()
  user={...user,id:'44444444-4444-4444-8444-444444444444',email:'new@example.com'}
  await click('Create account')
  await page.locator('[autocomplete=name]').fill('Новый пользователь')
  await page.locator('[type=email]').fill(user.email)
  await page.locator('[autocomplete=new-password]').first().fill('example-value')
  await page.locator('[autocomplete=new-password]').last().fill('example-value')
  await page.locator('.identity form').evaluate(form=>{form.requestSubmit();form.requestSubmit()})
  await page.getByRole('heading',{name:'Verify your email'}).waitFor()
  assert.equal(calls.filter(path=>path.endsWith('/signup')).length,1)
  await click('Resend verification email')
  await page.getByText('Check your inbox for the new link.').waitFor()
  await click('Back to sign in')
  await login(user.email)
  await page.locator('.welcome-tour').waitFor()
  await click('Skip introduction')
  await field.waitFor()
  await page.reload()
  await field.waitFor()
  assert.equal(await page.locator('.welcome-tour').count(),0)
  assert.ok(calls.includes('/auth/v1/recover'))
  assert.deepEqual(errors,[])
  console.log('Account, recovery, dashboard, history, branch, settings, draft and privacy checks passed.')
}finally{await browser?.close();await server.close()}
