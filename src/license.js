import {sql,fail,guid} from "./common.js"
export const paidQuery=`SELECT s.id FROM subscriptions s JOIN seats a ON a.subscription=s.id
 WHERE s.tenant=? AND a.oid=? AND s.status='Subscribed' AND s.checked>unixepoch()-1800
 AND (SELECT COUNT(*) FROM seats prior WHERE prior.subscription=s.id AND prior.rowid<=a.rowid)<=s.quantity LIMIT 1`
export const assignQuery=`INSERT OR IGNORE INTO seats(subscription,oid)
 SELECT id,? FROM subscriptions WHERE id=? AND tenant=? AND manager=? AND status='Subscribed'
 AND checked>unixepoch()-1800 AND (SELECT COUNT(*) FROM seats WHERE subscription=id)<quantity`
export async function entitlement(e,u){
  const paid=await sql(e,paidQuery,u.tenant,u.oid).first()
  const author=await sql(e,"SELECT started+604800 AS ends,unixepoch() AS now FROM authors WHERE tenant=? AND oid=?",u.tenant,u.oid).first()
  return {mode:paid?"paid":author&&author.now<author.ends?"trial":"expired",ends:author?.ends,oid:u.oid,tenant:u.tenant}
}
export async function seat(e,u,b){
  if(!guid(b.id)||!guid(b.oid)||!["assign","remove"].includes(b.action))fail(400,"Enter the author’s Entra object ID.")
  const oid=b.oid.toLowerCase()
  if(b.action==="assign"){
    const result=await sql(e,assignQuery,oid,b.id,u.tenant,u.oid).run()
    if(!result.meta.changes)fail(409,"No available seat, duplicate assignment, or subscription unavailable. Refresh the list.")
  }else{
    await sql(e,"DELETE FROM seats WHERE subscription=? AND oid=? AND EXISTS(SELECT 1 FROM subscriptions WHERE id=? AND tenant=? AND manager=?)",b.id,oid,b.id,u.tenant,u.oid).run()
  }
}
export async function list(e,u){
  const {results}=await sql(e,"SELECT id,status,quantity FROM subscriptions WHERE tenant=? AND manager=? ORDER BY id",u.tenant,u.oid).all()
  for(const s of results)s.seats=(await sql(e,"SELECT oid FROM seats WHERE subscription=? ORDER BY rowid",s.id).all()).results.map(r=>r.oid)
  return results
}
