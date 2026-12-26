import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { createCanvas, Image, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { makePresentation, parseDeckSpec, renderPreview, slideLayouts } from '../src/services/presentation.ts'

// pdfjs-dist's installed Skia canvas renders actual pixels. Browser font loading
// and mobile file sharing are exercised separately from this Node test.
GlobalFonts.registerFromPath('src/assets/resume-fonts/NotoSans-Cyrillic.ttf','Noto Sans')
GlobalFonts.registerFromPath('src/assets/resume-fonts/NotoSans-Armenian.ttf','Noto Sans Armenian')
globalThis.Image = Image
globalThis.document = { createElement(tag) { assert.equal(tag,'canvas'); return createCanvas(1,1) } }
const cases = [
  ['en','Artificial Intelligence','Examples','Purpose','Prepare a validation set.'],
  ['hy','Հայաստանի պատմություն','Օրինակներ','Նպատակ','Նշեք ժամանակաշրջանը։'],
  ['ru','Современные технологии','Примеры','Цель','Объясните цель исследования.'],
]
const signal = new AbortController().signal
const decoder = new TextDecoder()
const outline = (visual) => JSON.stringify({title:'Sample', slides:[{title:'Slide', bullets:['First'], visual}]})

test('presentation parser preserves all three languages, notes and theme, and excludes model image sources', () => {
  for (const [language, title, example, end, notes] of cases) {
    const spec = parseDeckSpec(JSON.stringify({title, theme:'research', slides:[
      {title,bullets:[example],notes,layout:'hero',imageDataUri:'file://not-local',visualPrompt:example},
      {title:end,bullets:[example]},
    ]}),language)
    assert.equal(spec.language,language)
    assert.equal(spec.title,title)
    assert.equal(spec.theme,'research')
    assert.equal(spec.slides[0].notes,notes)
    assert.equal(spec.slides[0].layout,'hero')
    assert.equal(spec.slides[0].visualPrompt,example)
    assert.equal(spec.slides[0].imageDataUri,undefined)
  }
  assert.throws(()=>parseDeckSpec('not json','en'))
  assert.throws(()=>parseDeckSpec('{"title":"X","slides":[]}','en'))
  assert.throws(()=>parseDeckSpec(outline({kind:'pie',labels:['A','B'],values:[-1,2]}),'en'))
  assert.throws(()=>parseDeckSpec(outline({kind:'bar',labels:['A','B'],values:[1]}),'en'))
  assert.throws(()=>parseDeckSpec(outline({kind:'line',labels:['A','B'],values:[1,null]}),'en'))
  assert.throws(()=>parseDeckSpec(outline({kind:'process',nodes:['only']}),'en'))
  assert.equal(parseDeckSpec(outline({kind:'line',labels:['A','B'],values:[-5,10]}),'en').slides.length,1)
})

test('native canvas produces three-language PPTX, real 16:9 PDF pages, notes, and preview pixels', async () => {
  for (const [language, title, example, end, notes] of cases) {
    const spec = parseDeckSpec(JSON.stringify({title,theme:'education',slides:[
      {title,bullets:[example],notes},
      {title:end,bullets:[example],visual:{kind:'timeline',nodes:['2010 | '+example,'2020 | '+end]}},
    ]}),language)
    const output=await makePresentation(spec,()=>{},signal)
    const entries=unzipSync(new Uint8Array(await output.pptx.arrayBuffer()))
    const first=decoder.decode(entries['ppt/slides/slide1.xml'])
    assert.ok(entries['ppt/presentation.xml'])
    assert.ok(entries['ppt/slides/slide2.xml'])
    assert.ok(first.includes(title))
    assert.ok(first.includes(language==='hy'?'Noto Sans Armenian':'Noto Sans'))
    assert.ok(decoder.decode(entries['ppt/notesSlides/notesSlide1.xml']).includes(notes))
    const pdf=Buffer.from(await output.pdf.arrayBuffer()).toString('latin1')
    assert.match(pdf,/^%PDF-/)
    assert.equal((pdf.match(/\/Type \/Page\b/g)||[]).length,2)
    assert.equal((pdf.match(/\/Width 1600\b/g)||[]).length,2)
    assert.equal((pdf.match(/\/Height 900\b/g)||[]).length,2)
    const pixels=await loadImage(await renderPreview(spec,0,signal))
    assert.equal(pixels.width,1600)
    const canvas=createCanvas(200,112),ctx=canvas.getContext('2d')
    ctx.drawImage(pixels,0,0,200,112)
    const rgba=ctx.getImageData(10,22,180,36).data
    assert.ok(rgba.some((c,i)=>i%4===0&&c<150),'Cover title region is blank')
  }
})

test('bar, line and pie retain their own workbook, labels, data, and graph type',async()=>{
  const slides=['bar','line','pie'].map(kind=>({
    title:'Study', bullets:['Analysis'], chart:{kind, labels:['A','B','C'], values:kind==='pie'?[2,3,4]:[-7,0,11]},
  }))
  const files=await makePresentation({title:'Data',language:'en',theme:'technology',slides},()=>{},signal)
  const entries=unzipSync(new Uint8Array(await files.pptx.arrayBuffer()))
  assert.equal(Object.keys(entries).filter(path=>path.endsWith('.xlsx')).length,3)
  slides.forEach(({chart},i)=>{
    const xml=decoder.decode(entries['ppt/charts/chart'+(i+1)+'.xml'])
    assert.ok(xml.includes('<c:'+chart.kind+'Chart>'))
    for(const value of [...chart.labels,...chart.values]) assert.ok(xml.includes('>'+value+'</c:v>'))
  })
})

test('actual image crop fills hero and split layouts, survives PPTX packaging and overrides stale visuals',async()=>{
  const canvas=createCanvas(500,250),ctx=canvas.getContext('2d')
  ctx.fillStyle='#e6230a';ctx.fillRect(0,0,500,250)
  const imageDataUri=canvas.toDataURL('image/png')
  const slides=['hero','split'].map(layout=>({
    title:'Photo',layout,bullets:['Description'],imageDataUri,chart:{kind:'bar',values:[1,2],labels:['A','B']},
  }))
  const spec={title:'Images',language:'en',theme:'minimal',slides}
  const files=await makePresentation(spec,()=>{},signal)
  const entries=unzipSync(new Uint8Array(await files.pptx.arrayBuffer()))
  assert.equal(Object.keys(entries).filter(path=>path.includes('ppt/media/')&&entries[path].length).length,2)
  assert.equal(Object.keys(entries).filter(path=>path.endsWith('.xlsx')).length,0)
  const preview=await loadImage(await renderPreview(spec,1,signal))
  ctx.drawImage(preview,0,0,500,250)
  for (const [x,y] of [[299,3],[450,245]]) {
    const [r,g]=ctx.getImageData(x,y,1,1).data
    assert.ok(r>195&&g<70,'Image did not fill the split crop')
  }
})

test('diagram layouts render all nodes and retain slide text in PowerPoint',async()=>{
  const slides = ['comparison','process','architecture','infographic','statistics','timeline'].map(kind=>({
    title:'Topic', diagram:{kind,nodes:['One','Two','Three']},bullets:['Explanation'],
  }))
  const files=await makePresentation({title:'Flow',language:'en',theme:'corporate',slides},()=>{},signal)
  const entries=unzipSync(new Uint8Array(await files.pptx.arrayBuffer()))
  slides.forEach((slide,i)=>{
    const xml=decoder.decode(entries['ppt/slides/slide'+(i+1)+'.xml'])
    assert.ok(slideLayouts.includes(slide.diagram.kind))
    for (const word of [...slide.bullets,...slide.diagram.nodes])assert.ok(xml.includes(word))
  })
})

test('invalid images, excessive content, and cancellation stop export',async()=>{
  const spec={title:'Tests',language:'en',theme:'minimal',slides:[{title:'Hello',bullets:[]},{title:'Goodbye',bullets:[]}]}
  const controller=new AbortController()
  await assert.rejects(makePresentation(spec,()=>controller.abort(),controller.signal),{name:'AbortError'})
  spec.slides[0].imageDataUri='https://example.org/photo.jpg'
  await assert.rejects(renderPreview(spec,0,signal),/Replace this image/)
  spec.slides[0]={title:'Title',bullets:Array(6).fill('word '.repeat(60))}
  await assert.rejects(renderPreview(spec,0,signal),/Too much text/)
})
