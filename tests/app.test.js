import test from "node:test"
import assert from "node:assert/strict"
import {DatabaseSync} from "node:sqlite"
import {readFileSync} from "node:fs"
import JSZip from "jszip"
import {build} from "../src/build.js"
import {entitlement,seat,list} from "../src/license.js"
import {body} from "../src/common.js"
const user={tenant:"company",oid:"a0000000-0000-4000-8000-000000000001"}
const other={tenant:"other",oid:user.oid}
const sub="b0000000-0000-4000-8000-000000000001"
function database(){
  const db=new DatabaseSync(":memory:")
  db.exec(readFileSync(new URL("../migrations/0001.sql",import.meta.url),"utf8"))
  return {db,DB:{prepare(query){return {bind(...args){const s=db.prepare(query);return {first:()=>s.get(...args),run:()=>({meta:s.run(...args)}),all:()=>({results:s.all(...args)})}}}}}}
}
function purchase(e){e.db.prepare("INSERT INTO subscriptions VALUES(?,?,?,'Subscribed',1,unixepoch(),1)").run(sub,user.tenant,user.oid)}
test("trial starts only once and expires precisely at seven days",async()=>{
  const e=database()
  e.db.prepare("INSERT INTO authors VALUES(?,?,unixepoch()-604799)").run(user.tenant,user.oid)
  assert.equal((await entitlement(e,user)).mode,"trial")
  e.db.exec("UPDATE authors SET started=unixepoch()-604800")
  e.db.prepare("INSERT OR IGNORE INTO authors VALUES(?,?,unixepoch())").run(user.tenant,user.oid)
  assert.equal((await entitlement(e,user)).mode,"expired")
})
test("paid author requires an active, fresh, same-tenant assigned seat",async()=>{
  const e=database();purchase(e)
  await seat(e,user,{action:"assign",oid:user.oid,id:sub})
  assert.equal((await entitlement(e,user)).mode,"paid")
  assert.equal((await entitlement(e,other)).mode,"expired")
  const second="c0000000-0000-4000-8000-000000000002"
  await assert.rejects(seat(e,user,{action:"assign",oid:second,id:sub}))
  for(const status of ["Suspended","Unsubscribed","PendingFulfillmentStart","UnsupportedPlan"]){
    e.db.prepare("UPDATE subscriptions SET status=?").run(status)
    assert.equal((await entitlement(e,user)).mode,"expired")
  }
  e.db.exec("UPDATE subscriptions SET status='Subscribed',checked=unixepoch()-1801")
  assert.equal((await entitlement(e,user)).mode,"expired")
  e.db.exec("UPDATE subscriptions SET checked=unixepoch(),quantity=2")
  await seat(e,user,{action:"assign",oid:second,id:sub})
  e.db.exec("UPDATE subscriptions SET quantity=1")
  assert.equal((await entitlement(e,{...user,oid:second})).mode,"expired")
  await seat(e,other,{action:"remove",oid:user.oid,id:sub})
  assert.equal((await list(e,user))[0].seats.length,2)
  await seat(e,user,{action:"remove",oid:user.oid,id:sub})
  assert.equal((await entitlement(e,{...user,oid:second})).mode,"paid")
})
test("generated PowerPoint contains HTML viewer, fallback image and slide relationship",async()=>{
  const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+O+UAAAAASUVORK5CYII="
  const html="<html><body><h1>One & two</h1></body></html>"
  const zip=await JSZip.loadAsync(await build(html,png,true),{base64:true,checkCRC32:true})
  const xml=await zip.file("ppt/webextensions/webextension1.xml").async("string")
  assert.match(xml,/fa000000210/);assert.match(xml,/One &amp; two/);assert.match(xml,/contentBlockHtml/)
  assert.equal(await zip.file("ppt/media/image1.png").async("base64"),png)
  assert.match(await zip.file("ppt/slides/_rels/slide1.xml.rels").async("string"),/webextensions\/webextension1.xml/)
})
test("request limit also covers bodies without Content-Length",async()=>{
  const r=new Request("https://localhost",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({x:"a".repeat(50)})})
  await assert.rejects(body(r,12),e=>e.status===413)
})
