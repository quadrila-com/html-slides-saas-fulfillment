import {createRemoteJWKSet,decodeJwt,jwtVerify} from "jose"
import {fail,guid,sql,random,digest,cookie,redirect,lockCookie} from "./common.js"
const login="https://login.microsoftonline.com"
const v2keys=createRemoteJWKSet(new URL(login+"/common/discovery/v2.0/keys"))
const v1keys=createRemoteJWKSet(new URL(login+"/common/discovery/keys"))
import {resource} from "./market.js"
const personalTenant="9188040d-6c67-4c5b-b112-36a304b66dad"
export async function checkWebhook(req,e){
  const raw=req.headers.get("Authorization")?.replace(/^Bearer /i,"")||""
  try{
    const v1=decodeJwt(raw).ver==="1.0"
    const {payload:p,protectedHeader:h}=await jwtVerify(raw,v1?v1keys:v2keys,{issuer:v1?"https://sts.windows.net/"+e.TENANT+"/":login+"/"+e.TENANT+"/v2.0",audience:e.FULFILLMENT_ID,algorithms:["RS256"],requiredClaims:["exp","tid"]})
    if(!h.kid||p.tid!==e.TENANT||(p.azp||p.appid)!==resource)throw Error()
  }catch{fail(401,"Invalid Marketplace authorization.")}
}
export async function begin(req,e,kind){
  const url=new URL(req.url), state=random(), browser=random(), verifier=random(), nonce=random()
  const client=kind==="addin"?e.ADDIN_ID:e.LANDING_ID
  const token=kind==="landing"?url.searchParams.get("token"):null
  if(token?.length>10000)fail(400,"Invalid purchase token.")
  await sql(e,"INSERT INTO flows VALUES(?,?,unixepoch()+900)",state,JSON.stringify({kind,verifier,nonce,token,browser:await digest(browser)})).run()
  const params=new URLSearchParams({client_id:client,response_type:"code",redirect_uri:e.ORIGIN+"/auth/"+kind+"/callback",response_mode:"query",scope:"openid profile email",state,nonce,code_challenge:await digest(verifier),code_challenge_method:"S256",prompt:"select_account"})
  return redirect(login+"/common/oauth2/v2.0/authorize?"+params,[lockCookie("__Host-qflow",browser,900)])
}
export async function callback(req,e,kind){
  const u=new URL(req.url),state=u.searchParams.get("state")||""
  const row=await sql(e,"SELECT data FROM flows WHERE state=? AND expires>unixepoch()",state).first()
  if(!row)fail(400,"Sign-in expired. Open sign-in again.")
  const f=JSON.parse(row.data)
  if(f.kind!==kind||f.browser!==await digest(cookie(req,"__Host-qflow")||""))fail(403,"Sign-in browser mismatch.")
  const used=await sql(e,"DELETE FROM flows WHERE state=?",state).run()
  if(!used.meta.changes||!u.searchParams.get("code"))fail(400,"Sign-in was cancelled or already used.")
  const client=kind==="addin"?e.ADDIN_ID:e.LANDING_ID
  const response=await fetch(login+"/common/oauth2/v2.0/token",{method:"POST",body:new URLSearchParams({client_id:client,client_secret:kind==="addin"?e.ADDIN_SECRET:e.LANDING_SECRET,code:u.searchParams.get("code"),code_verifier:f.verifier,grant_type:"authorization_code",redirect_uri:e.ORIGIN+"/auth/"+kind+"/callback"})})
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    const code = error?.error_codes?.find?.(Number.isSafeInteger)
    const reason = code ? "AADSTS" + code : "HTTP " + response.status
    fail(502, "Microsoft rejected the sign-in code exchange (" + reason + ").")
  }
  const {id_token}=await response.json()
  let principal
  try{
    const tid=decodeJwt(id_token).tid
    if(!guid(tid))throw Error()
    // Tenant-specific discovery keys also enforce Microsoft's signing-key issuer scope.
    const keys=createRemoteJWKSet(new URL(login+"/"+tid+"/discovery/v2.0/keys"))
    const {payload:p}=await jwtVerify(id_token,keys,{issuer:login+"/"+tid+"/v2.0",audience:client,algorithms:["RS256"],requiredClaims:["exp","iat","oid","nonce"]})
    if(p.nonce!==f.nonce||p.tid!==tid||!guid(p.oid))throw Error()
    principal={tenant:tid.toLowerCase(),oid:p.oid.toLowerCase(),email:typeof p.email==="string"?p.email:typeof p.preferred_username==="string"?p.preferred_username:null}
  }catch{fail(403,"Microsoft identity could not be verified.")}
  if(kind==="landing"&&principal.tenant===personalTenant)fail(403,"Open the Marketplace configuration link with your purchasing organization account.")
  const ticket=random()
  await sql(e,"INSERT INTO sessions VALUES(?,?,?,?,unixepoch()+?)",await digest(ticket),principal.tenant,principal.oid,kind,kind==="addin"?120:3600).run()
  const cookies=[lockCookie("__Host-qflow","",0)]
  if(kind==="addin"){
    await sql(e,"INSERT INTO authors (tenant,oid,started,email) VALUES(?,?,unixepoch(),?) ON CONFLICT(tenant,oid) DO UPDATE SET email=excluded.email",principal.tenant,principal.oid,principal.email).run()
    return redirect("/dialog.html#"+ticket,cookies)
  }
  cookies.push(lockCookie("__Host-qmanage",ticket,3600))
  if(f.token)await sql(e,"INSERT INTO flows VALUES(?,?,unixepoch()+900)","purchase:"+await digest(ticket),f.token).run()
  return redirect("/manage.html",cookies)
}
export async function session(req,e,kind){
  const token=kind==="landing"?cookie(req,"__Host-qmanage"):req.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1]
  if(!token)fail(401,"Sign in to continue.")
  const hash=await digest(token)
  const user=await sql(e,"SELECT tenant,oid FROM sessions WHERE hash=? AND kind=? AND expires>unixepoch()",hash,kind).first()
  if(!user)fail(401,"Session expired. Sign in again.")
  return {...user,hash}
}
export async function redeem(e,ticket){
  const user=await sql(e,"DELETE FROM sessions WHERE hash=? AND kind='addin' AND expires>unixepoch() RETURNING tenant,oid",await digest(ticket)).first()
  if(!user)fail(401,"Sign-in ticket expired.")
  const token=random()
  await sql(e,"INSERT INTO sessions VALUES(?,?,?,?,unixepoch()+?)",await digest(token),user.tenant,user.oid,"author",30 * 24 * 60 * 60).run()
  return {token}
}
