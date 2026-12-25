import {createClient} from 'npm:@supabase/supabase-js@2.121.0'
import {mayDelete} from './authorization.ts'

const headers={
  'Access-Control-Allow-Origin':'*',
  'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods':'OPTIONS, POST',
  'Cache-Control':'no-store'
}
const result=(status:number,deleted=false)=>Response.json({deleted},{status,headers})

Deno.serve(async request=>{
  if(request.method==='OPTIONS')return new Response(null,{headers})
  if(request.method!=='POST')return result(405)
  const url=Deno.env.get('SUPABASE_URL')
  const anon=Deno.env.get('SUPABASE_ANON_KEY')
  const admin=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if(!url||!anon||!admin||Deno.env.get('JARVIS_ALLOW_ACCOUNT_DELETION')!=='true')return result(503)
  const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if(!token)return result(401)
  try{
    const config={auth:{persistSession:false,autoRefreshToken:false}}
    const client=createClient(url,anon,config)
    const {data,error}=await client.auth.getUser(token)
    if(error||!data.user)return result(401)
    const verified=await client.auth.getClaims(token)
    if(verified.error||!verified.data)return result(401)
    if(!mayDelete(data.user.id,verified.data.claims,await request.json(),Math.floor(Date.now()/1000)))return result(403)
    // The request body never supplies the admin operation's target.
    const service=createClient(url,admin,config)
    const deletion=await service.auth.admin.deleteUser(data.user.id)
    if(deletion.error||deletion.data.user?.id!==data.user.id)return result(502)
    return result(200,true)
  }catch{return result(500)}
})
