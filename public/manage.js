const byId=id=>document.getElementById(id)
async function request(path,data){
  const r=await fetch(path,data===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)})
  const b=await r.json();if(!r.ok)throw Error(b.error);return b
}
const message=text=>byId("message").textContent=text
async function change(fn){try{await fn();await refresh()}catch(e){message(e.message)}}
function button(label,fn){const b=document.createElement("button");b.textContent=label;b.onclick=()=>change(fn);return b}
async function refresh(){
  const data=await request("/api/manage");byId("activate").hidden=!data.pending
  message(data.pending?"Activate the purchase, then assign the purchased seats.":data.subscriptions.length?"Assign an author using the object ID shown in their PowerPoint add-in.":"No subscriptions for this account. Open Configure account from Marketplace.")
  const root=byId("subscriptions");root.replaceChildren()
  for(const s of data.subscriptions){
    const section=document.createElement("section"),title=document.createElement("h2"),id=document.createElement("p"),input=document.createElement("input")
    title.textContent=s.status+" · "+s.seats.length+" assigned / "+s.quantity+" purchased";id.textContent=s.id
    input.placeholder="Author object ID";input.setAttribute("aria-label","Author object ID")
    section.append(title,id,input,button("Assign seat",()=>request("/api/seat",{action:"assign",oid:input.value.trim(),id:s.id})),button("Assign me",()=>request("/api/seat",{action:"assign",oid:data.oid,id:s.id})))
    s.seats.forEach((oid,i)=>{const p=document.createElement("p");p.append(oid+(i>=s.quantity?" (over seat limit) ":" "),button("Remove",()=>request("/api/seat",{action:"remove",oid,id:s.id})));section.append(p)})
    root.append(section)
  }
}
byId("activate").onclick=()=>change(()=>request("/api/activate",{}))
byId("logout").onclick=async()=>{try{await request("/api/logout",{});location.replace("https://www.quadrila.com")}catch(e){message(e.message)}}
refresh().catch(e=>message(e.message))
