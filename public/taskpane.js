const el=id=>document.getElementById(id)
const previousSession = sessionStorage.getItem("quadrila.author")
if (previousSession) {
  if (!localStorage.getItem("quadrila.author")) localStorage.setItem("quadrila.author", previousSession)
  sessionStorage.removeItem("quadrila.author")
}
let token=localStorage.getItem("quadrila.author"),loaded=false
async function api(path,data){
  const options={headers:{}}
  if(token)options.headers.Authorization="Bearer "+token
  if(data!==undefined){options.method="POST";options.headers["Content-Type"]="application/json";options.body=JSON.stringify(data)}
  const res=await fetch(path,options), result=await res.json()
  if(!res.ok){if(res.status===401){token=null;localStorage.removeItem("quadrila.author");signedOut()}throw Error(result.error)}
  return result
}
function signedOut(){
  document.body.classList.remove('authenticated', 'expired')
  el("upgradeCopy").hidden=true
  el("login").hidden=false;el("logout").hidden=true;el("editor").hidden=true;el("upgrade").hidden=true
  el("access").textContent="Sign in to start your seven day trial"
}
async function refresh(){
  if(!token)return signedOut()
  const a=await api("/api/access")
  el("access").textContent=a.mode==="paid"?"Author seat active":a.mode==="trial"?"Trial ends "+new Date(a.ends*1000).toLocaleString():"Your trial has ended"
  document.body.classList.add('authenticated')
  document.body.classList.toggle('expired', a.mode === 'expired')
  el("upgradeCopy").hidden = a.mode !== 'expired'
  el("login").hidden=true;el("logout").hidden=false
  el("upgrade").hidden=a.mode!=="expired";el("editor").hidden=a.mode==="expired"
  if(a.mode!=="expired"&&!loaded){await import("./editor.js");loaded=true}
}
function report(err){el("access").textContent=err.message}
window.generateSlide=async(html,png)=>{
  try{return (await api("/api/build",{html,png})).b64}catch(err){await refresh().catch(report);throw err}
}
el("login").onclick=()=>{
  el("login").disabled=true
  Office.context.ui.displayDialogAsync(location.origin+"/dialog.html",{height:65,width:45,displayInIframe:false},result=>{
    if(result.status!==Office.AsyncResultStatus.Succeeded){el("login").disabled=false;return report(result.error)}
    const dialog=result.value
    dialog.addEventHandler(Office.EventType.DialogEventReceived,()=>{el("login").disabled=false})
    dialog.addEventHandler(Office.EventType.DialogMessageReceived,async event=>{
      dialog.close();el("login").disabled=false
      if(event.origin&&event.origin!==location.origin)return
      try{token=(await api("/api/redeem",{ticket:event.message})).token;localStorage.setItem("quadrila.author",token);await refresh()}catch(err){report(err)}
    })
  })
}
el("upgrade").onclick = event => {
  event.preventDefault()
  try {
    Office.context.ui.openBrowserWindow("https://www.quadrila.com/html-slides")
  } catch {
    report(new Error("Open https://www.quadrila.com/html-slides in your browser to upgrade."))
  }
}
el("logout").onclick=async()=>{try{await api("/api/logout",{});token=null;localStorage.removeItem("quadrila.author");signedOut()}catch(err){report(err)}}
Office.onReady(async info=>{
  if(info.host!==Office.HostType.PowerPoint){el("access").textContent="Open this add-in in PowerPoint to create or edit slides.";return}
  await refresh().catch(report)
  setInterval(()=>{if(token&&!document.hidden)refresh().catch(report)},60000)
})

