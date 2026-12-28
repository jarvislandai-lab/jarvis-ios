import {useEffect,useState,useRef,type CSSProperties} from 'react'
import {Capacitor} from '@capacitor/core'
import {Eye,X,Search,PanelLeft,SquarePlus,Stars,CloudRain,Snowflake,Leaf,Flower2,Bug} from 'lucide-react'
import {themes,bases,effects,gradients,shapes,defaultOrb,designDefaults,type Preferences} from '../services/preferences'
import {appIcon} from '../services/reminders'
import {VoiceOrb,OrbContext} from './VoiceOrb'

type Props={prefs:Preferences; change:(patch:Partial<Preferences>)=>void}
const angles=['ellipse at 85% 0%','ellipse at 50% 110%','ellipse at 95% 105%','ellipse at 0% 90%','ellipse at 45% -20%','ellipse at 10% 50%','ellipse at 0% 0%','ellipse at 100% 38%','ellipse at 50% 0%']
const accent=(p:Preferences)=>themes[p.palette]||'#619bff'
const gradient=(name:string,color:string)=>'radial-gradient('+angles[gradients.indexOf(name)]+','+color+'55,transparent 73%)'
export function designStyle(p:Preferences){
  const a=accent(p)
  const base=({Dark:'#0d0e13',Color:a+'16',Graphite:'#26272c',AMOLED:'#000000'} as Record<string,string>)[p.base]
  return {
    '--tone':a,
    ...(base?{'--base':p.base==='Color'?'color-mix(in srgb, '+a+' 10%, #07090d)':base}:{}),
    ...(p.palette?{'--accent':'color-mix(in srgb,'+a+' 74%,white)','--action':'color-mix(in srgb,'+a+' 54%,black)','--tile':'color-mix(in srgb,'+a+' 17%,#101015)','--panel':'color-mix(in srgb,'+a+' 10%,#0e1014)','--line':'color-mix(in srgb,'+a+' 26%,#262631)'}:{})
  } as CSSProperties
}

const symbols=['✦','╱','❄','🍂','🌸','🦋']
export function Backdrop({prefs:p,voice=false}:{prefs:Preferences;voice?:boolean}){
  const i=effects.indexOf(p.effect)
  return <div aria-hidden="true" className="scenery">
    <div className="scenery-art" style={{
      backgroundImage:[p.glow?gradient(p.gradient,accent(p)):'',p.photo?'linear-gradient(#05091385,#050913bd),url('+p.photo+')':''].filter(Boolean).join(','),
      filter:p.blur?'blur('+p.blur*.22+'px)':'none',inset:p.blur?'-40px':'0'
    }}>
      {i>=0 && !(voice&&p.quietVoice) && Array.from({length:i===0?56:i<3?34:15},(_,n)=>
        <i key={n} style={{left:(n*37.1%100)+'%',top:(n*23.47%100)+'%',fontSize:(i===0?3+n%6:i===1?14:9+n%10)+'px',
          animationName:['twinkling','rainfall','falling','falling','falling','flutter'][i],animationDuration:(i===1?1+n%3*.23:4+n%9)+'s',animationDelay:-n*.73+'s'}}>{symbols[i]}</i>)}
    </div>
  </div>
}

export function Rail({left,search,menu,create}:{left:boolean;search:()=>void;menu:()=>void;create:()=>void}){
  return <nav aria-label="Sidebar shortcuts" className={'rail '+(left?'left':'')}>
    <button aria-label="Search conversations" onClick={search}><Search/></button>
    <button aria-label="Open drawer" onClick={menu}><PanelLeft/></button>
    <button aria-label="New chat" onClick={create}><SquarePlus/></button>
  </nav>
}

async function photoData(file:File){
  if(!file.type.startsWith('image/')||file.size>25000000) throw Error('Choose an image under 25 MB.')
  const image=new Image()
  const url=URL.createObjectURL(file)
  try{
    image.src=url
    await image.decode()
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d')
    if(!ctx)throw Error('Unable to prepare this image.')
    for(const max of [1600,1200,900,640]){
      const scale=Math.min(1,max/Math.max(image.width,image.height))
      canvas.width=Math.max(1,Math.round(image.width*scale))
      canvas.height=Math.max(1,Math.round(image.height*scale))
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      const result=canvas.toDataURL('image/jpeg',.76)
      if(result.length<=380000)return result
    }
    throw Error('Choose a smaller image.')
  }finally{URL.revokeObjectURL(url)}
}

function Icons(){
  const [icon,setIcon]=useState<{available:boolean;light:boolean}>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  async function update(light?:boolean){
    setBusy(true);setError('')
    try{setIcon(await appIcon(light))}
    catch{setError('iOS could not confirm the icon. Try again while JARVIS is active.')}
    finally{setBusy(false)}
  }
  useEffect(()=>{if(Capacitor.isNativePlatform())void update()},[])
  return <><h2>App icon</h2><div className="duo">{['Dark','Light'].map((title,i)=>
    <button key={title} disabled={!icon?.available||busy} aria-pressed={icon?.light===!!i} onClick={()=>void update(!!i)}>
      <span className={'icon-sample icon-'+i}>◎</span>{title}</button>)}</div>
    {error?<p role="alert">{error}</p>:!icon?.available&&!busy&&<small>Requires an iPhone with alternate icons enabled.</small>}</>
}

const swatches=['auto','#ff702d','#ffc044','#42dfab','#00d9ff','#427aff','#a16fff','#ff5587','#ffffff']
const icons=[Stars,CloudRain,Snowflake,Leaf,Flower2,Bug]
export function Design({prefs:p,change}:Props){
  const [large,setLarge]=useState(false)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(false)
  const zoom=useRef<HTMLDialogElement>(null)
  const a=accent(p)
  const toggle=(key:'fill'|'hideOrb'|'quietVoice'|'glow'|'rail'|'leftRail',title:string)=>
    <label className="switch-line">{title}<input role="switch" type="checkbox" checked={p[key]} onChange={e=>change({[key]:e.target.checked})}/></label>
  return <div className="designer">
    <div className="design-stage">
      <Backdrop prefs={p}/>
      <VoiceOrb size={240} phase="idle"/>
      <button aria-label="Preview design" onClick={()=>{setLarge(true);zoom.current?.showModal()}}><Eye/></button>
    </div>
    <dialog ref={zoom} className="design-full" onClose={()=>setLarge(false)}>
      {large&&<><Backdrop prefs={p}/>{!p.hideOrb&&<VoiceOrb phase="idle" size={Math.min(340,innerWidth*.88)}/>}
        <button aria-label="Close preview" onClick={()=>zoom.current?.close()}><X/></button></>}
    </dialog>
    <h2>Orb style</h2>
    <div className="shape-grid">{shapes.map(shape=><button key={shape} aria-pressed={p.shape===shape} onClick={()=>change({shape})}>
      <OrbContext.Provider value={{...p,shape}}><VoiceOrb phase="idle" size={54} frozen/></OrbContext.Provider>{shape}
    </button>)}</div>
    <h2>Orb color <small>{p.color==='auto'?'Automatic':p.color}</small></h2>
    <div className="swatches">{swatches.map((color,i)=><button key={color} aria-label={['Auto','Copper','Gold','Mint','Cyan','Blue','Violet','Rose','White'][i]} aria-pressed={p.color===color} onClick={()=>change({color})}><i style={{background:i?color:'conic-gradient(red,gold,cyan,blue,red)'}}/></button>)}</div>
    <input className="color-strip" type="range" aria-label="Orb color spectrum" min="0" max="8" step="1" value={Math.max(0,swatches.indexOf(p.color))} onChange={e=>change({color:swatches[e.target.valueAsNumber]})}/>
    <label>Custom color<input type="color" value={p.color==='auto'?a:p.color} onChange={e=>change({color:e.target.value})}/></label>
    {!['Classic','Galaxy'].includes(p.shape)&&toggle('fill','Inner particles')}
    {toggle('hideOrb','Hide orb in chat')}
    <button onClick={()=>change(defaultOrb)}>Reset orb</button>
    <h2>Theme</h2>
    <div className="theme-samples">{Object.entries(themes).map(([palette,tone])=>
      <button key={palette} aria-pressed={palette===p.palette} onClick={()=>change({palette,color:tone,base:'Color',glow:true})}>
        <i style={{background:gradient('Volume',tone),color:tone}}><b/><em/></i>{palette}
      </button>)}</div>
    <h2>Background</h2>
    <div className="base-grid">{bases.map(base=><button key={base} aria-pressed={base===p.base&&!p.photo} onClick={()=>change({base,photo:'',glow:base==='Color'})}>{base}</button>)}</div>
    <label className="upload-art">{loading?'Preparing…':'Upload background'}<span aria-hidden="true">＋</span><input disabled={loading} type="file" accept="image/*" onChange={async e=>{
      const file=e.target.files?.[0];e.target.value=''
      if(!file)return
      setError('');setLoading(true)
      try{change({photo:await photoData(file),base:'Dark'})}
      catch(cause){setError(String(cause))}
      finally{setLoading(false)}
    }}/></label>
    {error&&<p role="alert">{error}</p>}
    {p.photo&&<button onClick={()=>change({photo:''})}>Remove photo</button>}
    {toggle('glow','Gradient')}
    {p.glow&&<div className="gradient-grid">{gradients.map(name=><button key={name} aria-pressed={p.gradient===name} onClick={()=>change({gradient:name})}><i style={{backgroundImage:gradient(name,a)}}/>{name}</button>)}</div>}
    <h2>Animation</h2>
    <div className="effect-grid">{effects.map((name,i)=>{const Icon=icons[i];return <button key={name} aria-pressed={p.effect===name} onClick={()=>change({effect:p.effect===name?'':name})}><Icon size={16}/>{name}</button>})}</div>
    <label className="blur-control">Background blur <span>{p.blur}%</span><input aria-label="Background blur" type="range" min="0" max="100" value={p.blur} onChange={e=>change({blur:e.target.valueAsNumber})}/></label>
    {toggle('quietVoice','Hide animations in voice mode')}
    <Icons/>
    <details><summary>Widgets</summary><p>Touch and hold the Home Screen, open the widget gallery and search for JARVIS. Choose small for Chat or medium for Chat, Images and Scheduled tasks.</p></details>
    {toggle('rail','Floating sidebar')}
    {p.rail&&toggle('leftRail','Place sidebar on the left')}
    <button onClick={()=>{if(confirm('Reset this design and remove your background photo?'))change(designDefaults)}}>Reset design</button>
  </div>
}
