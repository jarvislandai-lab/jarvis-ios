import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import {readFile} from 'node:fs/promises'
import {HistoryQueue,restorable} from '../src/services/history-queue.ts'
import {newConversation,loadSettings,saveSettings,DEFAULT_SETTINGS,validHistory} from '../src/services/storage.ts'
import {cleanPreferences,portablePreferences,guidance,localeFor,labels,profileName,savedDrafts,conversationExport,forkConversation,bounded} from '../src/services/preferences.ts'
import {saveGeneratedImage,recentImages,deleteGeneratedImages} from '../src/services/generated-images.ts'
import {attachmentsFor,migrateOwnedAttachments,saveConversationAttachments,loadConversationAttachments,loadAllConversationAttachments} from '../src/services/conversation-attachments.ts'
import {parseTaskRequest,parseReminder,saveTasks,loadTasks,saveMemories,loadMemories} from '../src/services/assistant-data.ts'
import {providersFor} from '../src/services/provider.ts'
import {routeConversationIntent} from '../src/services/intent-router.ts'

const storage=new Map()
globalThis.localStorage={
  key:i=>[...storage.keys()][i],get length(){return storage.size},
  setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)??null
}
const a={...newConversation(),updatedAt:1,messages:[{role:'user',id:'1',text:'Բարև',createdAt:1}]}
const b={...a,id:'b'}

test('unchanged and temporary conversations never enter an upsert',async()=>{
  const history=new HistoryQueue([a])
  const sent=[]
  await history.sync([a,{...b,temporary:true}],async rows=>sent.push(...rows))
  assert.deepEqual(sent,[])
  await history.sync([a,b],async rows=>sent.push(...rows))
  await history.sync([a,b],async rows=>sent.push(...rows))
  assert.deepEqual(sent,[b])
})
test('sync recovers after a rejected write and deletion wins over queued saves',async()=>{
  const history=new HistoryQueue()
  await assert.rejects(history.sync([a],async()=>{throw Error('offline')}))
  const trace=[]
  const first=history.sync([a],async()=>{await new Promise(r=>setTimeout(r,10));trace.push('saved')})
  const deletion=history.delete([a.id],async()=>trace.push('removed'))
  await Promise.all([first,deletion,history.sync([{...a,updatedAt:3}],async()=>trace.push('wrong'))])
  assert.deepEqual(trace,['saved','removed'])
})
test('recover interrupted turn, strip corrupted entries, retain attachments with no caption',()=>{
  const pending={...a,messages:[...a.messages,{role:'assistant',id:'2',text:''}]}
  assert.deepEqual(restorable(pending),a)
  assert.deepEqual(validHistory([null,a,{...b,temporary:true},{...b,messages:[{role:'user',text:'',id:'3',generatedImageIds:[{}]}]}]),[a])
  pending.messages[1].generatedImageIds=['pic']
  assert.equal(restorable(pending).messages.length,2)
})
test('attachment scope isolates identical conversation IDs and temporary documents stay out of IndexedDB',async()=>{
  const one=attachmentsFor('A','temp'),two=attachmentsFor('B')
  const sample={conversationId:'same',images:[],documents:[{name:'a',text:'private',mimeType:'text/plain',bytes:7}]}
  await one.saveConversationAttachments(sample)
  assert.equal(await two.loadConversationAttachments('same'),undefined)
  await two.deleteConversationAttachments('same')
  assert.equal((await one.loadConversationAttachments('same')).documents[0].text,'private')
  await one.saveConversationAttachments({...sample,conversationId:'temp'})
  assert.ok(!(await loadAllConversationAttachments()).some(row=>row.conversationId.includes('temp')))
  await assert.rejects(two.loadConversationAttachments('A:same'))
})
test('legacy attachment upgrade avoids ambiguous owners and preserves records',async()=>{
  await saveConversationAttachments({conversationId:'legacy',images:[],documents:[]})
  const key='jarvis.mobile.conversations.v2.B'
  storage.set(key,JSON.stringify([{id:'legacy'}]))
  await migrateOwnedAttachments('A',['legacy'],localStorage)
  assert.ok(await loadConversationAttachments('legacy'))
  storage.delete(key)
  await migrateOwnedAttachments('A',['legacy'],localStorage)
  assert.ok(await attachmentsFor('A').loadConversationAttachments('legacy'))
  assert.equal(await loadConversationAttachments('legacy'),undefined)
})
test('image library paginates newest first and deletes only account-owned records',async()=>{
  for(let i=0;i<11;i++)await saveGeneratedImage({userId:i===10?'B':'A',conversationId:'same',id:String(i),createdAt:i,mimeType:'image/png',dataBase64:'eA=='})
  const first=await recentImages('A')
  assert.equal(first.total,10)
  assert.equal(first.images.length,8)
  assert.equal(first.images[0].createdAt,9)
  assert.deepEqual((await recentImages('A',8)).images.map(item=>item.createdAt),[1,0])
  await deleteGeneratedImages('same','A')
  assert.equal((await recentImages('A')).total,0)
  assert.equal((await recentImages('B')).total,1)
})
test('language, style and detail are the only account-portable preferences',()=>{
  const prefs=cleanPreferences({language:'hy',style:'technical',detail:'detailed',instructions:'sample',quality:'quality',scale:99,memory:false,avatar:'invalid'})
  assert.deepEqual(portablePreferences(prefs),{language:'hy',style:'technical',detail:'detailed'})
  assert.equal(prefs.scale,1)
  assert.equal(prefs.avatar,'')
  assert.match(guidance(prefs,false),/Armenian.*[\s\S]*technical.*[\s\S]*sample/)
  assert.doesNotMatch(guidance(prefs,true),/sample/)
  assert.equal(localeFor('auto','ru-RU'),'ru')
  assert.equal(labels.hy.length,labels.en.length)
  assert.equal(profileName({display_name:{}},'test@example.org'),'test')
  assert.equal(cleanPreferences({quality:'unsupported'}).quality,'balanced')
})
test('account-local models, endpoints, memories and tasks do not leak to the next login',()=>{
  saveSettings({...DEFAULT_SETTINGS,theme:'light',provider:'gemini',selectedModel:'test',ollamaEndpoint:'test'},'A')
  assert.equal(loadSettings('A').theme,'light')
  assert.equal(loadSettings('B').provider,'foundation')
  assert.equal(loadSettings('B').ollamaEndpoint,'')
  assert.equal(providersFor('A').gemini.owner,'A')
  saveMemories([{id:'1',text:'private'}],'A')
  saveTasks([{id:'a',title:'one',detail:'',completed:false,dueAt:'',subtasks:[]}],'A')
  assert.equal(loadTasks('A').length,1)
  assert.deepEqual(loadTasks('B'),[])
  assert.equal(loadMemories('A').length,1)
  assert.deepEqual(loadMemories('B'),[])
})
test('draft migration, branching and export exclude private sessions and generated image references on branches',()=>{
  const draft={id:'a',text:'draft'}
  assert.deepEqual(savedDrafts(draft),[draft])
  assert.deepEqual(savedDrafts([{},null,draft]),[draft])
  const branch=forkConversation({...a,messages:[{...a.messages[0],generatedImageIds:['original']}]},0)
  assert.notEqual(branch.messages[0].id,a.messages[0].id)
  assert.equal(branch.messages[0].generatedImageIds,undefined)
  assert.deepEqual(JSON.parse(conversationExport([a,{...b,temporary:true}])).conversations,[a])
})
test('multilingual routing keeps questions conversational and selects explicit tasks',()=>{
  for(const [text,kind] of [['исправь код','CODE_TASK'],['գրիր կոդ','CODE_TASK'],['нарисуй город','IMAGE_GENERATION'],['նկարիր քաղաք','IMAGE_GENERATION'],['как нарисовать город?','CHAT'],['ամփոփիր','DOCUMENT_SUMMARIZE']]){
    assert.equal(routeConversationIntent(text,{hasAttachedDocument:true}).kind,kind)
  }
})
test('timeouts surface a recoverable failure',async()=>{
  await assert.rejects(bounded(new Promise(()=>{}),5),/timed out/)
  assert.equal(await bounded(Promise.resolve(5),5),5)
})
test('native key scope is required for all cloud credential access paths',async()=>{
  const swift=await readFile(new URL('../ios/App/App/CloudAIPlugin.swift',import.meta.url),'utf8')
  assert.equal((swift.match(/let scoped = account\(call, name\)/g)||[]).length,6)
  assert.doesNotMatch(swift,/readKey\(name\)|query\(name\)|readKey\("gemini"\)/)
})

test('task requests stay explicit and invalid future reminders never schedule',()=>{
  assert.equal(parseTaskRequest('Add a task: order samples').title,'order samples')
  assert.equal(parseTaskRequest('List my reminders').reminders,true)
  assert.equal(parseTaskRequest('How do I create a task?'),undefined)
  const now=new Date(2026,0,1,10,0)
  for(const input of ['Remind me today at 9am to call','Remind me tomorrow at 13pm to call','Remind me on 2026-02-30 at 10am to call']){
    assert.equal(parseReminder(input,now),undefined)
  }
})
test('native alert preferences reach separate completion and background download paths',async()=>{
  const native=await readFile(new URL('../ios/App/App/JarvisNotificationsPlugin.swift',import.meta.url),'utf8')
  assert.match(native,/guard UserDefaults.standard.bool\(forKey: downloadSetting\)/)
  assert.match(native,/identifier: "completed." \+ id/)
  assert.match(native,/\.minute, \.second/)
  const view=await readFile(new URL('../src/screens/AssistantScreen.tsx',import.meta.url),'utf8')
  assert.match(view,/completed && props.completionAlerts/)
  assert.equal(cleanPreferences({}).completionAlerts,false)
})

test('server-side account deletion checks fresh authentication, role, ownership and exact confirmation',async()=>{
  const {mayDelete}=await import('../supabase/functions/delete-jarvis-account/authorization.ts')
  const body={account:'a',confirmation:'DELETE'}
  const claims={role:'authenticated',sub:'a',amr:[{method:'password',timestamp:500}]}
  assert.equal(mayDelete('a',claims,body,510),true)
  assert.equal(mayDelete('a',claims,body,801),false)
  assert.equal(mayDelete('a',claims,{...body,account:'b'},510),false)
  assert.equal(mayDelete('a',claims,{...body,confirmation:'yes'},510),false)
  assert.equal(mayDelete('b',claims,body,510),false)
  assert.equal(mayDelete('a',{...claims,role:'anon'},body,510),false)
  assert.equal(mayDelete('a',{...claims,amr:[{method:'token_refresh',timestamp:510}]},body,510),false)
  const edge=await readFile(new URL('../supabase/functions/delete-jarvis-account/index.ts',import.meta.url),'utf8')
  assert.match(edge,/getUser\(token\)[\s\S]*getClaims\(token\)[\s\S]*mayDelete[\s\S]*admin.deleteUser\(data.user.id\)/)
})
test('picture table restricts reads and writes and legacy builds keep remote options off',async()=>{
  const sql=await readFile(new URL('../supabase/migrations/202612260002_private_profile_pictures.sql',import.meta.url),'utf8')
  assert.match(sql,/force row level security/)
  assert.match(sql,/using .*auth.uid[\s\S]*with check .*auth.uid/)
  const {deleteOwnAccount,syncPicture}=await import('../src/services/auth.ts')
  await assert.rejects(deleteOwnAccount('a','DELETE'),/unavailable/)
  await assert.rejects(syncPicture('a','restore'),/configured/)
})

test('invalid or insecure authentication configuration never creates a production client',async()=>{
  const {validAuthEndpoint}=await import('../src/services/auth.ts')
  for(const value of ['bad','http://example.org','https://example.org/?data=x','https://name@example.org'])assert.equal(validAuthEndpoint(value),false)
  assert.equal(validAuthEndpoint('http://localhost:54321'),true)
  assert.equal(validAuthEndpoint('https://example.supabase.co'),true)
})
