import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

/** Safe Markdown plus KaTeX rendering for model answers, including Armenian Unicode. */
export function MessageContent({ text }: { text: string }) {
  const normalized = text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, equation: string) => `$$\n${equation.trim()}\n$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, equation: string) => `$${equation.trim()}$`)
  return <div className="jarvis-message-content"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>{normalized}</ReactMarkdown></div>
}
