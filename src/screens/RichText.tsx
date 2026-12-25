import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import { useRef, useState, type ComponentProps } from 'react'
import 'katex/dist/katex.min.css'

function Snippet({children}:ComponentProps<'pre'>) {
  const code=useRef<HTMLPreElement>(null)
  const [status,setStatus]=useState('Copy code')
  return <div className="snippet"><button onClick={async()=>{
    try { await navigator.clipboard.writeText(code.current?.textContent || ''); setStatus('Copied') }
    catch { setStatus('Select code to copy') }
  }}>{status}</button><pre ref={code} tabIndex={0}>{children}</pre></div>
}
export function RichText({text}:{text:string}){
  return <ReactMarkdown remarkPlugins={[remarkGfm,remarkMath]} rehypePlugins={[rehypeKatex,[rehypeHighlight,{detect:false}]]}
    components={{pre:Snippet,table:({children})=><div className="table-scroll" tabIndex={0}><table>{children}</table></div>,
    img:({alt})=><span>{alt}</span>,a:({href,children})=>href && /^https?:\/\//i.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children}</a>:<span>{children}</span>}}>{text}</ReactMarkdown>
}
