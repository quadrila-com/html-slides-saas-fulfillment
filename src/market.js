import {sql,fail,guid} from "./common.js"
export const resource="20e940b3-4c77-4b0b-9a53-9e16a1b010a7"
let credential
async function publisher(e){
  if(credential?.expires>Date.now())return credential.token
  const r=await fetch("https://login.microsoftonline.com/"+e.TENANT+"/oauth2/v2.0/token",{method:"POST",body:new URLSearchParams({client_id:e.FULFILLMENT_ID,client_secret:e.FULFILLMENT_SECRET,scope:resource+"/.default",grant_type:"client_credentials"})})
  if(!r.ok)fail(502,"Marketplace publisher authentication failed.")
  const t=await r.json();credential={token:t.access_token,expires:Date.now()+(t.expires_in-120)*1000};return credential.token
}
async function api(e,path,method="GET",data,headers={}){
  const r=await fetch("https://marketplaceapi.microsoft.com/api/saas/subscriptions"+path+"?api-version=2018-08-31",{method,headers:{Authorization:"Bearer "+await publisher(e),"Content-Type":"application/json","x-ms-requestid":crypto.randomUUID(),...headers},body:data===undefined?undefined:JSON.stringify(data)})
  if(!r.ok)throw Object.assign(new Error("Marketplace request failed ("+r.status+"). Reopen Configure account or retry shortly."),{status:502,upstream:r.status})
  const text=await r.text();return text?JSON.parse(text):null
}
function validate(e,s){
  if(!guid(s.id)||s.publisherId!==e.PUBLISHER||s.offerId!==e.OFFER)fail(403,"Purchase belongs to a different offer.")
}
async function persist(e,s,revision){
  validate(e,s)
  const b=s.beneficiary
  if(!guid(b?.tenantId)||!guid(b?.objectId))fail(409,"Marketplace beneficiary identity is unavailable.")
  const status=s.planId===e.PLAN?s.saasSubscriptionStatus:"UnsupportedPlan"
  const qty=Number.isSafeInteger(s.quantity)&&s.quantity>=0?s.quantity:0
  const result=await sql(e,`INSERT INTO subscriptions(id,tenant,manager,status,quantity,checked,revision) VALUES(?,?,?,?,?,unixepoch(),1)
  ON CONFLICT(id) DO UPDATE SET status=excluded.status,tenant=excluded.tenant,manager=excluded.manager,quantity=excluded.quantity,checked=unixepoch(),revision=revision+1 WHERE revision=?`,s.id,b.tenantId.toLowerCase(),b.objectId.toLowerCase(),status,qty,revision).run()
  if(result.meta.changes){
    try{await e.CACHE.put("subscription:"+s.id,JSON.stringify({status,quantity:qty,checked:new Date().toISOString()}),{expirationTtl:86400})}catch{console.warn("Subscription cache update deferred",s.id)}
  }
}
export async function refresh(e,id){
  const previous=await sql(e,"SELECT revision FROM subscriptions WHERE id=?",id).first()
  const s=await api(e,"/"+id)
  await persist(e,s,previous?.revision??0)
  return s
}
export async function activate(e,u){
  const key="purchase:"+u.hash
  const f=await sql(e,"SELECT data FROM flows WHERE state=? AND expires>unixepoch()",key).first()
  if(!f)fail(410,"Reopen Configure account from Microsoft Marketplace.")
  const resolved=await api(e,"/resolve","POST",undefined,{"x-ms-marketplace-token":f.data})
  if(!guid(resolved.id))fail(502,"Invalid subscription identifier.")
  const s=await api(e,"/"+resolved.id)
  validate(e,s)
  if(s.beneficiary?.tenantId?.toLowerCase()!==u.tenant||s.beneficiary?.objectId?.toLowerCase()!==u.oid)fail(403,"Sign in as the Marketplace beneficiary to configure this purchase.")
  if(s.planId!==e.PLAN||!(s.quantity>0))fail(409,"This purchase does not match the configured per-author plan.")
  if(s.saasSubscriptionStatus==="PendingFulfillmentStart"){
    await refresh(e,s.id)
    await api(e,"/"+s.id+"/activate","POST",{planId:s.planId,quantity:s.quantity})
  }
  await refresh(e,s.id)
  await sql(e,"DELETE FROM flows WHERE state=?",key).run()
}
export async function notify(e,b){
  if(!guid(b.id)||!guid(b.subscriptionId))fail(400,"Invalid operation identifiers.")
  const op=await api(e,"/"+b.subscriptionId+"/operations/"+b.id)
  if(op.id!==b.id||op.subscriptionId!==b.subscriptionId||op.offerId!==e.OFFER||op.publisherId!==e.PUBLISHER||op.action!==b.action)fail(403,"Operation mismatch.")
  const change=["ChangePlan","ChangeQuantity"].includes(op.action)
  if(change&&op.status==="InProgress"){
    const supported=op.planId===e.PLAN&&(op.action!=="ChangeQuantity"||Number.isSafeInteger(op.quantity)&&op.quantity>0)
    await api(e,"/"+b.subscriptionId+"/operations/"+b.id,"PATCH",{status:supported?"Success":"Failure"})
  }
  // Store work before acknowledging delivery. Retry against Microsoft's current state.
  await sql(e,"INSERT OR IGNORE INTO events VALUES(?,?,?,unixepoch())",b.id,b.subscriptionId,op.action).run()
  await processEvent(e,b.id,b.subscriptionId)
}
async function processEvent(e,id,subscription){
  await refresh(e,subscription)
  await sql(e,"DELETE FROM events WHERE id=?",id).run()
}
export async function maintain(e){
  await e.DB.batch(["DELETE FROM flows WHERE expires<=unixepoch()","DELETE FROM sessions WHERE expires<=unixepoch()"].map(q=>e.DB.prepare(q)))
  const events=(await sql(e,"SELECT * FROM events ORDER BY received LIMIT 8").all()).results
  for(const v of events){try{await processEvent(e,v.id,v.subscription)}catch{console.warn("Marketplace operation retry pending",v.id)}}
  const subs=(await sql(e,"SELECT id FROM subscriptions WHERE checked<unixepoch()-300 AND status!='Unsubscribed' ORDER BY checked LIMIT 12").all()).results
  for(const v of subs){try{await refresh(e,v.id)}catch{console.warn("Subscription reconciliation pending",v.id)}}
}
