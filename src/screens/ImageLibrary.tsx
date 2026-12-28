import {useEffect,useRef,useState} from 'react'
import {ImagePlus} from 'lucide-react'
import {recentImages,type GeneratedImage} from '../services/generated-images'
import {GeneratedImageCard} from './GeneratedImageCard'

export function ImageLibrary({usage,userId,create,regenerate,open}:{usage:string;userId:string;create:()=>void;regenerate:(image:GeneratedImage)=>void;open:(id:string)=>void}){
  const [page,setPage]=useState(0)
  const [data,setData]=useState<Awaited<ReturnType<typeof recentImages>>>()
  const [error,setError]=useState('')
  const [retry,setRetry]=useState(0)
  const heading=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    let active=true
    setData(undefined);setError('')
    heading.current?.focus()
    void recentImages(userId,page*8).then(result=>{if(active)setData(result)})
      .catch(()=>{if(active)setError('The local image library could not be read.')})
    return ()=>{active=false}
  },[page,userId,retry])
  return <section className="mobile-page image-library-page">
    <div className="image-library-heading"><span className="mobile-eyebrow">YOUR LIBRARY</span>
      <h1 tabIndex={-1} ref={heading}>Generated images</h1>
      <p>{usage}</p>{data&&<p>{data.total} saved on this device</p>}
    </div>
    {error?<div role="alert">{error}<button onClick={()=>setRetry(v=>v+1)}>Try again</button></div>
    :!data?<p role="status">Loading images…</p>
    :data.total?<><div className="image-library-grid">{data.images.map(image=>
      <div key={image.id}><GeneratedImageCard image={image} onRegenerate={regenerate}/>
        <button onClick={()=>open(image.conversationId)}>Open source chat</button></div>)}</div>
      <nav className="library-pager" aria-label="Image pages">
        {page>0&&<button onClick={()=>setPage(page-1)}>Previous</button>}
        <span>{page+1} / {Math.ceil(data.total/8)}</span>
        {(page+1)*8<data.total&&<button onClick={()=>setPage(page+1)}>Next</button>}
      </nav></>
    :<div className="image-library-empty"><ImagePlus size={24}/><strong>No generated images yet</strong><span>Images you create in chat will appear here.</span><button className="mobile-primary" onClick={create}>Create an image in chat</button></div>}
  </section>
}
