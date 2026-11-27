export function fail(status,message){throw Object.assign(new Error(message),{status})}
export const json=(value,status=200)=>Response.json(value,{status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}})
export const guid=value=>typeof value==="string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value)
export const sql=(env,query,...values)=>env.DB.prepare(query).bind(...values)
export const random=()=>crypto.randomUUID()+crypto.randomUUID()
export async function digest(value){
  const data=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))
  return btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
}
export function cookie(req,name){return (req.headers.get("Cookie")||"").split("; ").find(s=>s.startsWith(name+"="))?.slice(name.length+1)}
export function redirect(path, cookies=[]){
  const headers=new Headers({Location:path,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"})
  for(const c of cookies)headers.append("Set-Cookie",c)
  return new Response(null,{status:303,headers})
}
export const lockCookie=(name,value,seconds)=>name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+seconds
export async function body(req,limit=8192){
  if(!req.headers.get("content-type")?.startsWith("application/json"))fail(415,"Send JSON.")
  const reader=req.body?.getReader(); if(!reader)fail(400,"Missing body.")
  let size=0, chunks=[]
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();fail(413,"Request too large.")}chunks.push(value)}
  try{return JSON.parse(await new Blob(chunks).text())}catch{fail(400,"Invalid JSON.")}
}

