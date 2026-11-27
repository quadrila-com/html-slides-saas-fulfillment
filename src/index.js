import {build} from "./build.js"
import {body,fail,json,sql,cookie,lockCookie,redirect} from "./common.js"
import {begin,callback,session,redeem,checkWebhook} from "./auth.js"
import {entitlement,list,seat} from "./license.js"
import {activate,notify,maintain,refresh} from "./market.js"
async function access(e,u){
  const state=await entitlement(e,u)
  if(state.mode==="paid")return state
  const stale=await sql(e,"SELECT s.id FROM subscriptions s JOIN seats a ON a.subscription=s.id WHERE s.tenant=? AND a.oid=? AND s.status='Subscribed' AND s.checked<=unixepoch()-1800 ORDER BY s.checked LIMIT 1",u.tenant,u.oid).first()
  if(stale){await refresh(e,stale.id);return entitlement(e,u)}
  return state
}
async function route(req,e){
  const url=new URL(req.url), path=url.pathname
  if(url.origin!==e.ORIGIN)fail(404,"Unknown hostname.")
  if(req.method==="GET"){
    if(path==="/")return redirect("/taskpane.html")
    if(path==="/health")return json({service:"Quadrila HTML Slides",status:"online"})
    if(path==="/marketplace/landing")return begin(req,e,"landing")
    if(path==="/auth/addin/start")return begin(req,e,"addin")
    for(const kind of ["landing","addin"])if(path==="/auth/"+kind+"/callback")return callback(req,e,kind)
    if(path==="/api/access")return json(await access(e,await session(req,e,"author")))
    if(path==="/api/manage"){
      const user=await session(req,e,"landing")
      const pending=await sql(e,"SELECT 1 FROM flows WHERE state=? AND expires>unixepoch()","purchase:"+user.hash).first()
      return json({subscriptions:await list(e,user),pending:!!pending,oid:user.oid})
    }
    return e.ASSETS.fetch(req)
  }
  if(req.method!=="POST")fail(405,"Method unavailable.")
  if(path==="/marketplace/webhook"){await checkWebhook(req,e);await notify(e,await body(req,65536));return json({ok:true})}
  if(req.headers.get("Origin")!==e.ORIGIN)fail(403,"Request origin mismatch.")
  if(path==="/api/redeem"){const b=await body(req);return json(await redeem(e,String(b.ticket)))}
  if(path==="/api/build"){
    const u=await session(req,e,"author")
    if((await access(e,u)).mode==="expired")fail(402,"Your trial has ended. Upgrade or ask your administrator to assign a seat.")
    const {html,png}=await body(req,10*1024*1024)
    if(typeof html!=="string"||html.trim().length<30||new TextEncoder().encode(html).length>900000||typeof png!=="string"||png.length>9000000||!png.startsWith("iVBORw0KGgo")||!/^[A-Za-z0-9+/]+=*$/.test(png))fail(400,"Invalid HTML or PNG preview.")
    return json({b64:await build(html,png,true)})
  }
  if(path==="/api/logout"){
    const user=await session(req,e,req.headers.has("Authorization")?"author":"landing")
    await sql(e,"DELETE FROM sessions WHERE hash=?",user.hash).run()
    const res=json({ok:true});res.headers.append("Set-Cookie",lockCookie("__Host-qmanage","",0));return res
  }
  if(path==="/api/activate"||path==="/api/seat"){
    const user=await session(req,e,"landing")
    if(path==="/api/activate")await activate(e,user)
    else await seat(e,user,await body(req))
    return json({ok:true})
  }
  fail(404,"Unknown endpoint.")
}
export default {
  async fetch(req,env){
    try{return await route(req,env)}catch(err){
      if(!err.status)console.error("Request failed",new URL(req.url).pathname,err.name)
      const message=err.status?err.message:"The service could not complete the request."
      if(new URL(req.url).pathname.startsWith("/auth/")){
        const safe=message.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
        return new Response('<!doctype html><html><head><meta charset="utf-8"><title>Quadrila sign-in</title><script src="https://appsforoffice.microsoft.com/lib/1/hosted/office.js"></script></head><body style="font-family:Segoe UI;padding:24px"><h2>Sign-in could not finish</h2><p>'+safe+'</p><p>Close this window and sign in again.</p></body></html>',{status:err.status||500,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}})
      }
      return json({error:message},err.status||500)
    }
  },
  async scheduled(event,env){await maintain(env)}
}
