// Only pass claims from a verified Supabase access token. A refresh by itself
// must never count as a fresh login.
export function mayDelete(owner:string,claims:{sub?:unknown;amr?:unknown;role?:unknown},body:unknown,now:number){
  if(!owner || claims.sub!==owner || claims.role!=='authenticated')return false
  if(!body || typeof body!=='object')return false
  const request=body as Record<string,unknown>
  if(request.confirmation!=='DELETE' || request.account!==owner)return false
  return Array.isArray(claims.amr) && claims.amr.some(item=>
    ['password','oauth','otp'].includes(item?.method) && Number.isSafeInteger(item?.timestamp)
    && now>=item.timestamp && now-item.timestamp<=300)
}
