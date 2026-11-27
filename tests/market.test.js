import test from "node:test"
import assert from "node:assert/strict"
import {DatabaseSync} from "node:sqlite"
import {readFileSync} from "node:fs"
import {activate,notify} from "../src/market.js"
test("Marketplace configuration checks beneficiary, activates once, and reconciles duplicate lifecycle notifications",async t=>{
  const db=new DatabaseSync(":memory:")
  db.exec(readFileSync(new URL("../migrations/0001.sql",import.meta.url),"utf8"))
  const id="11111111-1111-4111-8111-111111111111", oid="22222222-2222-4222-8222-222222222222",tenant="33333333-3333-4333-8333-333333333333"
  const opId="44444444-4444-4444-8444-444444444444"
  const e={PUBLISHER:"p",OFFER:"o",PLAN:"per-user",CACHE:{put:async()=>{}},DB:{prepare(q){return {bind(...args){const s=db.prepare(q);return {first:()=>s.get(...args),run:()=>({meta:s.run(...args)})}}}}}}
  const s={id,publisherId:"p",offerId:"o",planId:e.PLAN,quantity:2,saasSubscriptionStatus:"PendingFulfillmentStart",beneficiary:{tenantId:tenant,objectId:oid}}
  let activations=0
  const op={id:opId,subscriptionId:id,publisherId:"p",offerId:"o",planId:e.PLAN,action:"ChangeQuantity",status:"InProgress",quantity:1}
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const p=new URL(url).pathname
    if(p.endsWith("/token"))return Response.json({access_token:"test",expires_in:3600})
    if(p.endsWith("/resolve"))return Response.json({id})
    if(p.endsWith("/activate")){activations++;s.saasSubscriptionStatus="Subscribed";return new Response(null)}
    if(p.endsWith("/operations/"+opId)){
      if(options.method==="PATCH"){assert.equal(JSON.parse(options.body).status,"Success");op.status="Succeeded";s.quantity=1;return new Response(null)}
      return Response.json(op)
    }
    assert.ok(p.endsWith("/"+id));return Response.json(s)
  })
  const user={tenant,oid,hash:"session"}
  const addToken=()=>db.prepare("INSERT INTO flows VALUES('purchase:session','purchase',unixepoch()+900)").run()
  addToken()
  await assert.rejects(activate(e,{...user,oid:id}),e=>e.status===403)
  assert.equal(activations,0)
  await activate(e,user)
  addToken();await activate(e,user)
  assert.equal(activations,1)
  const event={id:opId,subscriptionId:id,action:"ChangeQuantity"}
  await notify(e,event);await notify(e,event)
  assert.equal(db.prepare("SELECT quantity FROM subscriptions").get().quantity,1)
  op.action="Suspend";s.saasSubscriptionStatus="Suspended"
  await notify(e,{...event,action:"Suspend"})
  assert.equal(db.prepare("SELECT status FROM subscriptions").get().status,"Suspended")
  await assert.rejects(notify(e,{...event,action:"Renew"}),e=>e.status===403)
})
