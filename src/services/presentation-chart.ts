import type { SlideSpec } from './presentation.ts'
import type { Surface } from './presentation-renderer.ts'

type Chart = NonNullable<SlideSpec['chart']>
const numberText = (value:number) => String(value)
const colors = ['FF927D','9686EB','49B6A0','E7B33C','C573B5','3279AA','A3B957']

export function chartPlot(d:Surface,chart:Chart,x:number,y:number,w:number,h:number) {
  const {accent,ink,muted,rule,bg}=d.colors
  const {kind,values,labels,unit}=chart
  const palette = [accent,...colors]
  const pie = kind==='pie'
  const n=values.length
  const bounds = (x:number,y:number,w:number,h:number) => ({x:x/120,y:y/120,w:w/120,h:h/120})
  if(unit) {
    d.text(unit,x,y,w,45,{size:24,color:muted,min:19})
    y+=55; h-=55
  }
  const plotW=pie?Math.min(w*.5,h):w
  const plotX=pie ? x+(w>1200?90:0):x
  const head=Math.max(0,...values)
  const bottom=Math.min(0,...values)
  const range = (head-bottom)||1
  const floor = bottom<0?bottom-.18*range:0
  const ceiling = head>0 || bottom===0?head+.18*range:0
  const name = unit || labels.join(' / ')
  // Preserve the chart workbook and actual series in the editable PowerPoint.
  d.page?.addChart(kind,[{name,labels,values}],{
    ...bounds(plotX,y,plotW,h),lang:d.lang,showLegend:false,showTitle:false,showLabel:false,
    chartArea:{fill:{color:bg}},plotArea:{fill:{color:bg}},
    chartColors:pie?palette:[accent],barDir:'col',catAxisLabelPos:'low',catAxisLabelFontFace:d.font,
    catAxisLabelColor:ink,catAxisLabelFontSize:n>5?11:14,catAxisLineShow:true,catAxisLineColor:rule,
    valAxisLabelFontFace:d.font,valAxisLabelColor:muted,valAxisLabelFontSize:11,
    valAxisMinVal:floor,valAxisMaxVal:ceiling,valAxisLineShow:false,valGridLine:{color:rule,size:1},
    showValue:!pie,dataLabelFontFace:d.font,dataLabelColor:ink,dataLabelFontSize:12,
    dataLabelPosition:kind==='bar'?'outEnd':kind==='line'?'t':undefined,
    dataLabelFormatCode:'General',lineSize:3,lineDataSymbol:'circle',lineDataSymbolSize:7,
  })
  const c=d.ctx
  if (pie) {
    const total=values.reduce((a,b)=>a+b,0)
    let start=-Math.PI/2
    const cx=plotX+plotW/2
    const cy=y+h/2
    const legX=plotX+plotW+54
    values.forEach((value,i)=>{
      const end=start+2*Math.PI*value/total
      c.fillStyle='#'+palette[i]
      c.beginPath()
      c.moveTo(cx,cy)
      c.arc(cx,cy,plotW*.47,start,end)
      c.closePath()
      c.fill()
      start=end
      // A separate legend keeps labels clear of narrow sectors in both exports.
      const rowH=Math.min(90,h/n)
      const row=y+(h-rowH*n)/2+i*rowH
      d.rect(legX,row+rowH/2-9,18,18,palette[i])
      d.text(labels[i]+'   '+numberText(value),legX+34,row,x+w-legX-34,rowH,{size:27,min:16})
    })
    return
  }
  const axis=80
  const step=(w-axis)/n
  const labelHeight=n>5?108:82
  const plotH=h-labelHeight
  const ypos=(v:number)=> y+(ceiling-v)/(ceiling-floor)*plotH
  const xpos=(i:number)=> x+axis+step*(i+.5)
  const zero=ypos(0)
  c.fillStyle='#'+rule
  c.fillRect(x+axis,zero,w-axis,2)
  // The preview and PDF render the native chart's data from the same signed scale.
  // Do not add the canvas labels twice on the PowerPoint chart.
  const page=d.page
  d.page=undefined
  try {
    d.text('0',x,zero-19,axis-18,38,{size:19,color:muted,align:'right'})
    if(kind==='line') {
      c.beginPath()
      values.forEach((v,i)=> i?c.lineTo(xpos(i),ypos(v)):c.moveTo(xpos(i),ypos(v)))
      c.strokeStyle='#'+accent
      c.lineWidth=5
      c.stroke()
    }
    values.forEach((v,i)=>{
      const cx=xpos(i)
      const cy=ypos(v)
      if(kind==='line') d.point(cx,cy,8,accent)
      else if(v!==0) d.rect(cx-step*.27,Math.min(zero,cy),step*.54,Math.abs(zero-cy),accent)
      d.text(numberText(v),cx-step/2,v<0?cy+8:cy-47,step,40,{size:24,min:15,bold:true,align:'center'})
      d.text(labels[i],cx-step/2+3,y+plotH+10,step-6,labelHeight-14,{size:23,min:15,align:'center',top:true})
    })
  } finally { d.page=page }
}
