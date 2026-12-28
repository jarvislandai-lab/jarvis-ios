export const isImageStage=(activity:string)=>/generating locally|generating an image with gemini|preparing core ml inference|secure image credits|recording the image credit|saving the image in/i.test(activity)
export function ImageMeter({activity}:{activity:string}){
  const value=activity.match(/(\d+)%$/)?.[1]
  return <div role="status">{activity}<progress aria-label={activity} style={{width:'100%',accentColor:'var(--accent)'}} max={100} value={value===undefined?undefined:Number(value)}/></div>
}
