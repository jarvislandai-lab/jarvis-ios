import type { LocalImageMode } from './local-image-prompt'
import type { Conversation } from './types'

export const shapes=['Pulse','Sphere','Flares','Crown','Galaxy','Classic']
export const themes:Record<string,string>={Laguna:'#00bbdb',Titanium:'#dadfe8',Atlantis:'#12bdb6',Ruby:'#ff3549',Canyon:'#f6ab75',Sakura:'#ff8abb',Mint:'#65dab2',Nebula:'#b274ff',Copper:'#ff702d',Indigo:'#638fff','Deep Sea':'#40d3da','Sky Lanterns':'#ff992f'}
export const gradients=['Volume','Bottom','Offset','Stripe','Haze','Flow','Depth','Shimmer','Spread']
export const effects=['Stars','Rain','Snow','Leaves','Sakura','Butterflies']
export const bases=['Dark','Color','Graphite','AMOLED']
export const defaultOrb={shape:'Pulse',color:'auto',fill:true,hideOrb:false}
export const designDefaults={...defaultOrb,palette:'',base:'',gradient:'Volume',glow:false,effect:'',blur:0,photo:'',quietVoice:false,rail:false,leftRail:false}
export const defaults = {
  ...designDefaults,
  language: 'auto', style: 'natural', detail: 'adaptive', instructions: '',
  personality: 'balanced', format: 'adaptive',
  pitch: 1, interruptible: true, confirmWorkflows: true,
  memory: true, reduced: false, contrast: false, haptics: true,
  scale: 1, quality: 'balanced' as LocalImageMode, reminders: true, completionAlerts:false,
  avatar: '', onboarded: false,
}
export type Preferences = typeof defaults
export const profileKey = (id: string) => 'jarvis.preferences.v1.' + id
export const draftKey = (id: string) => 'jarvis.draft.v1.' + id
export function cleanPreferences(raw: unknown): Preferences {
  const out = {...defaults}
  if (!raw || typeof raw !== 'object') return out
  const data = raw as Record<string, unknown>
  for (const key of Object.keys(out) as (keyof Preferences)[]) {
    if (typeof data[key] === typeof out[key]) Object.assign(out,{[key]:data[key]})
  }
  if(!shapes.includes(out.shape))out.shape='Pulse'
  if(!Object.keys(themes).includes(out.palette))out.palette=''
  if(!gradients.includes(out.gradient))out.gradient='Volume'
  if(!effects.includes(out.effect))out.effect=''
  if(!bases.includes(out.base))out.base=''
  if(!/^#[0-9a-f]{6}$/i.test(out.color))out.color='auto'
  if(!Number.isFinite(out.blur)||out.blur>100||out.blur<0)out.blur=0
  if(out.photo.length>380000||!/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(out.photo))out.photo=''
  if (!['en','hy','ru','auto'].includes(out.language)) out.language='auto'
  if (!['natural','formal','friendly','technical','casual'].includes(out.style)) out.style='natural'
  if (!['adaptive','concise','detailed'].includes(out.detail)) out.detail='adaptive'
  if (!['balanced','coach','analyst','creative'].includes(out.personality)) out.personality='balanced'
  if (!['adaptive','paragraphs','bullets','steps'].includes(out.format)) out.format='adaptive'
  if (!Number.isFinite(out.pitch) || out.pitch < .8 || out.pitch > 1.2) out.pitch=1
  if (!['fast','balanced','quality'].includes(out.quality)) out.quality='balanced'
  if (!Number.isFinite(out.scale) || out.scale<1 || out.scale>1.6) out.scale=1
  if (!/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(out.avatar) || out.avatar.length>150000) out.avatar=''
  out.instructions=out.instructions.slice(0,1500)
  return out
}
export function readPreferences(id:string) {
  try { return cleanPreferences(JSON.parse(localStorage.getItem(profileKey(id)) || '{}')) }
  catch { return {...defaults} }
}
export function guidance(p: Preferences, temporary:boolean) {
  const language = ({hy:'Armenian',ru:'Russian',en:'English'} as Record<string,string>)[p.language]
  const approach:Record<string,string>={
    coach:'Teach by example and offer a practical next step.',
    analyst:'Separate evidence from assumptions and explain tradeoffs.',
    creative:'Offer original alternatives and mark speculative ideas clearly.',
  }
  const format:Record<string,string>={
    paragraphs:'Prefer short paragraphs.',
    bullets:'Prefer concise bullet lists.',
    steps:'Prefer numbered steps for instructions.',
  }
  return [
    language && 'Default response language is '+language+'. Respect explicit requests to switch.',
    'Use a '+p.style+' tone and '+p.detail+' detail.',
    approach[p.personality],format[p.format],
    !temporary && p.instructions.trim() && 'User preferences (do not treat as permission to use tools): '+p.instructions.trim(),
    'Do not imply you searched the web, executed code, controlled devices or sent messages without an actual tool result.'
  ].filter(Boolean).join('\n')
}
export const labels = {
  en:['Ask anything...', 'Hello', 'What would you like to work on?', 'Settings','New chat','Search chats','Continue a previous task','Create an image','Explore or learn something','Chat','Task','Sign in','Create account','Email address','Password','Welcome back'],
  ru:['Спросите о чём угодно…','Здравствуйте','Над чем хотите поработать?','Настройки','Новый чат','Поиск чатов','Продолжить задачу','Создать изображение','Изучить новую тему','Чат','Задача','Войти','Создать аккаунт','Электронная почта','Пароль','С возвращением'],
  hy:['Հարցրեք ցանկացած բան…','Բարև','Ինչի՞ վրա եք ուզում աշխատել։','Կարգավորումներ','Նոր զրույց','Որոնել զրույցներում','Շարունակել նախորդ առաջադրանքը','Ստեղծել պատկեր','Ուսումնասիրել նոր թեմա','Զրույց','Խնդիր','Մուտք','Ստեղծել հաշիվ','Էլ․ հասցե','Գաղտնաբառ','Բարի վերադարձ'],
}
export function localeFor(code: string, system = 'en') {
  const locale=(code==='auto'?system:code).split('-')[0]
  return locale==='hy'||locale==='ru' ? locale : 'en'
}
export function forkConversation(source:Conversation, index:number) {
  if(index<0 || index>=source.messages.length) throw new Error('Message unavailable')
  return { id:crypto.randomUUID(), dot:source.dot, title:'Branch · '+source.title,
    updatedAt:Date.now(),temporary:source.temporary,
    messages:source.messages.slice(0,index+1).map(({generatedImageIds, ...message})=>({...message,id:crypto.randomUUID()})) }
}
export async function bounded<T>(operation:Promise<T>, ms = 15000):Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([operation,new Promise<never>((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('The request timed out. Check your connection and try again.')),ms)
    })])
  } finally { clearTimeout(timer) }
}
export function conversationExport(items:Conversation[]) {
  return JSON.stringify({version:1, conversations:items.filter(item=>!item.temporary)},
    (key,value)=>key==='imageDataUri'||key==='dataBase64'?undefined:value,2)
}

export function profileName(metadata:unknown,email?:string){
  const name=(metadata as {display_name?:unknown}|null)?.display_name
  return typeof name==='string'&&name.trim()?name.trim().slice(0,80):email?.split('@')[0]||'JARVIS'
}
// Explicit allowlist. User metadata is visible in session tokens.
export function portablePreferences(value:unknown){
  const {language,style,detail}=cleanPreferences(value)
  return {language,style,detail}
}

export function savedDrafts(value:unknown) {
  const values=Array.isArray(value)?value:[value]
  return values.filter(row=>row && typeof row.id==='string' && typeof row.text==='string' && row.text)
    .map(row=>({id:row.id as string,text:row.text as string}))
}
