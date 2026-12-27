import type {Light} from "./panel-cloud";
const $=<T extends HTMLElement=HTMLElement>(s:string)=>document.querySelector<T>(s)!;
const main=$("main"), labels=JSON.parse(main.dataset.labels!);
const status=$("#status"),gate=$("#gate"),form=$("form"),control=$("#controller"),surface=$("#surface");
const pin=$<HTMLInputElement>("#claim");
const iphone=new URLSearchParams(location.search).get("iphone")==="preview";
if(iphone){
  const manifest=document.createElement("link");
  manifest.rel="manifest";
  manifest.href="/as-"+document.documentElement.lang+".webmanifest";
  document.head.append(manifest);
  $<HTMLAnchorElement>("#language").search="?iphone=preview";
}
const tag=iphone?"demo":location.hash.slice(1);
$<HTMLAnchorElement>("#language").hash=iphone?"":tag;
const demo=tag==="demo";
main.classList.toggle("demo",demo);
let state:Light={power:true,front:true,rear:true,face:92,mix:85,temp:12,white:100};
let busy=false;
// Keep the panel itself in hit testing while Tuya confirms a command.
// Otherwise the next swipe lands on the scrollable page behind it.
function lockControls(locked:boolean){
  gate.inert=locked;
  for(const el of control.querySelectorAll<HTMLElement>("#surface > *, nav, #leave"))el.inert=locked;
  control.setAttribute("aria-busy",String(locked));
}
function render(){
  const s=state;
  const front=s.power&&s.front,rear=s.power&&s.rear;
  const level=s.front?s.mix:s.white;
  const glow=(s.front?s.face/100:1)*level/100;
  const rgb=s.temp<=50?[255,169+s.temp*1.48,73+s.temp*2.92]:[255-(s.temp-50)*1.66,243-(s.temp-50)*.58,219+(s.temp-50)*.72];
  const a=front?s.face/100:0;
  surface.style.background="linear-gradient(145deg,rgba(218,214,203,"+a+"),rgba(255,253,244,"+a+"),rgba(233,230,219,"+a+")),#28292c";
  surface.style.boxShadow=rear?"0 0 29px 9px rgba("+rgb.join(",")+","+glow+")":"none";
  surface.classList.toggle("day",a>.42);
  $("#power").setAttribute("aria-pressed",String(s.power));
  $("#sw-front").setAttribute("aria-checked",String(front));
  $("#sw-rear").setAttribute("aria-checked",String(rear));
  for(const [id,n,enabled] of [["face",s.face,front],["level",level,rear],["temp",s.temp,rear]] as const){
    const range=$<HTMLInputElement>("#"+id);
    range.value=String(n);
    range.disabled=!enabled;
    const min=Number(range.min);
    range.parentElement!.style.setProperty("--pct",((n-min)*100/(100-min))+"%");
  }
  for(const k of ["front","rear","both"])$('[data-action="'+k+'"]').setAttribute("aria-pressed",String(k==="front"?front&&!rear:k==="rear"?rear&&!front:front&&rear));
}
function message(key:string){status.textContent=labels[key]||labels.cloud}
async function api(action:string,ticket?:string){
  const res=await fetch("/api/panel",{method:"POST",headers:{"Content-Type":"application/json"},redirect:"error",cache:"no-store",
    body:JSON.stringify({tag,action,ticket,code:action==="claim"?pin.value:undefined,state:action==="set"?state:undefined}),signal:AbortSignal.timeout(48000)});
  const body=await res.json();
  if(!res.ok)throw Error(body.error);
  return body;
}
const manage=$<HTMLButtonElement>("#manage");
const dialog=$<HTMLDialogElement>("#access-panel");
const out=$("#temporary"),feedback=$("#feedback");
const issue=$<HTMLButtonElement>("#issue"),revoke=$<HTMLButtonElement>("#revoke");
let expiry=0;
function clearCode(){
  clearTimeout(expiry);
  out.textContent=feedback.textContent="";
}
dialog.onclose=clearCode;
manage.onclick=()=>{clearCode();dialog.showModal();void visitors()};
$("#close").onclick=()=>dialog.close();
window.addEventListener("pagehide",()=>{if(dialog.open)dialog.close();clearCode()});
async function access(action:"invite"|"revoke"){
  if(issue.disabled||busy)return;
  if(action==="revoke"&&!confirm(labels.confirmRevoke))return;
  clearCode();
  issue.disabled=revoke.disabled=true;
  try{
    const body=await api(action);
    if(!dialog.open)return;
    if(action==="invite"){
      out.textContent=body.code.match(/.{4}/g).join(" ");
      feedback.textContent=labels.validFor;
      expiry=window.setTimeout(()=>{clearCode();feedback.textContent=labels.expired},300000);
    }else feedback.textContent=labels.revoked;
  }catch{feedback.textContent=labels.cloud}
  finally{issue.disabled=revoke.disabled=false}
}
issue.onclick=()=>access("invite");
revoke.onclick=()=>access("revoke");
const ask=$<HTMLButtonElement>("#visit-request");
const pending=$("#visit-pending"),list=$("#visits"),note=$("#visit-note");
let polling=0,refreshVisits=0;
let waiting=false;
async function waitForOwner(first=false){
  if(waiting||busy)return;
  waiting=true;
  ask.disabled=true;
  clearTimeout(polling);
  try{
    const r=await api(first?"ask":"visitStatus");
    if(r.approved){
      pending.hidden=true;
      ask.hidden=true;
      await sync();
      return;
    }
    form.hidden=ask.hidden=$("#retry").hidden=$("#preview").hidden=true;
    pending.hidden=false;
    $("#reference").textContent=r.reference;
    message("waiting");
    polling=window.setTimeout(()=>void waitForOwner(),3000);
  }catch(e){
    pending.hidden=true;
    form.hidden=ask.hidden=false;
    $("#retry").hidden=false;
    message(e instanceof Error&&e.message==="visitEnded"?"visitGone":e instanceof Error&&e.message==="visitLimit"?"visitLimit":"cloud");
  }finally{ask.disabled=false;waiting=false}
}
ask.onclick=()=>void waitForOwner(true);
let visitBusy=false;
async function visitors(action="visits",ticket?:string){
  if(visitBusy||!dialog.open||manage.hidden)return;
  visitBusy=true;
  clearTimeout(refreshVisits);
  try{
    if(action!=="visits"){
      await api(action,ticket);
      note.textContent=labels[action==="approve"?"accepted":"stopped"];
    }
    const {tickets}=await api("visits");
    if(!dialog.open)return;
    const ids:string[]=tickets;
    if(list.dataset.ids!==ids.join(",")){
      list.replaceChildren();
      list.dataset.ids=ids.join(",");
      for(const id of ids){
        const b=document.createElement("button");
        b.className="primary";
        b.textContent=labels.allow+" · "+id.slice(0,6).toUpperCase();
        b.onclick=()=>void visitors("approve",id);
        list.append(b);
      }
    }
    $("#no-requests").hidden=ids.length>0;
  }catch(e){
    note.textContent=e instanceof Error&&e.message==="visitGone"?labels.visitGone:labels.cloud;
  }finally{
    visitBusy=false;
    if(dialog.open)refreshVisits=window.setTimeout(()=>void visitors(),4000);
  }
}
$("#stop-visits").onclick=()=>{if(confirm(labels.confirmStop))void visitors("stopVisits")};
dialog.addEventListener("close",()=>{clearTimeout(refreshVisits);list.replaceChildren();delete list.dataset.ids;note.textContent=""});
window.addEventListener("pageshow",e=>{if(e.persisted&&!pending.hidden)void waitForOwner()});

let guestUntil=0;
let guestClock=0;
function endVisit(){
  clearInterval(guestClock);
  $("#visit-time").hidden=true;
  guestUntil=0;
  manage.hidden=control.hidden=true;
  gate.hidden=form.hidden=false;
  $("#preview").hidden=false;
  ask.hidden=false;message("visitEnded");
}
function remaining(){
  if(!guestUntil)return;
  const seconds=Math.ceil((guestUntil-Date.now())/1000);
  if(seconds<=0){endVisit();return}
  if(!busy&&!control.hidden)$("#visit-time").textContent=labels.visitor+" · "+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}
function trackVisit(ms:number){
  clearInterval(guestClock);
  guestUntil=ms>0?Date.now()+ms:0;
  $("#visit-time").hidden=!guestUntil;
  if(guestUntil)guestClock=window.setInterval(remaining,1000);
}
window.addEventListener("pageshow",e=>{if(e.persisted&&guestUntil){control.hidden=true;void sync()}});
document.addEventListener("visibilitychange",()=>{
  if(guestUntil&&!document.hidden)remaining();
});

async function request(action:string){
  const body=await api(action);
  if(action!=="set"){manage.hidden=body.primary!==true;trackVisit(Number(body.remainingMs)||0)}
  return body.state as Light;
}
function matches(a:Light,b:Light){
  return a.power===b.power&&(!a.power||a.front===b.front&&a.rear===b.rear&&(!a.front||a.face===b.face)&&
    (!a.rear||a.temp===b.temp&&(a.front?a.mix===b.mix:a.white===b.white)));
}
async function sync(action="read"){
  if(busy||ask.disabled&&action==="claim")return;
  busy=true;
  lockControls(true);
  try{
    let key="demo";
    if(!demo){
      message(action==="set"?"sending":"loading");
      if(action==="set"){
        await request("set");
        await new Promise(resolve=>setTimeout(resolve,950));
      }
      const reported=await request(action==="claim"?"claim":"read");
      key=action==="set"&&!matches(state,reported)?"mismatch":"online";
      if(!reported.power&&action==="set")state.power=false;
      else {
        if(action==="set"&&!reported.front)reported.mix=state.mix;
        state=reported;
      }
    }
    message(key);
    ask.hidden=pending.hidden=true;control.hidden=false;gate.hidden=true;
    $("#leave").hidden=iphone||!demo;
    render();
  }catch(e){
    const key=e instanceof Error?e.message:"cloud";
    trackVisit(0);manage.hidden=true;control.hidden=true;gate.hidden=false;
    form.hidden=!(["login","denied","claimed","visitEnded"].includes(key)||(action==="claim"&&key!=="claimed"));
    ask.hidden=form.hidden;
    $("#retry").hidden=false;$("#preview").hidden=false;
    message(key);
  }finally{
    pin.value="";
    busy=false;
    lockControls(false);remaining();
  }
}
form.onsubmit=e=>{e.preventDefault();void sync("claim")};
$("#retry").onclick=()=>sync();
$("#preview").onclick=()=>{sessionStorage.setItem("pilotBack",tag);location.hash="demo"};
$("#leave").onclick=()=>{location.hash=sessionStorage.getItem("pilotBack")||""};
window.addEventListener("hashchange",()=>location.reload());
// WebKit can retarget a nearby tap to the button. Preserve keyboard activation.
const power=$("#power");
let beganOnPower=true;
document.addEventListener("pointerdown",e=>{beganOnPower=power.contains(e.target as Node)},true);
power.onclick=e=>{
  if(e.detail&&!beganOnPower)return;
  state.power=!state.power;
  void sync("set");
};
for(const channel of ["front","rear"] as const){
  $("#sw-"+channel).onclick=()=>{
    if(!state.power){state.power=true;state.front=channel==="front";state.rear=!state.front}
    else if(!state[channel==="front"?"rear":"front"]&&state[channel])state.power=false;
    else state[channel]=!state[channel];
    void sync("set");
  };
}
for(const el of document.querySelectorAll<HTMLInputElement>(".levels input")){
  el.oninput=()=>{
    if(el.id==="temp")state.temp=el.valueAsNumber;
    else if(el.id==="face")state.face=el.valueAsNumber;
    else if(state.front)state.mix=el.valueAsNumber;
    else state.white=el.valueAsNumber;
    render();
  };
  el.onchange=()=>sync("set");
  // Use one physical vertical axis even when a browser lays out range inputs horizontally.
  let active:number|undefined;
  let start=0;
  function move(e:PointerEvent){
    const box=el.getBoundingClientRect();
    const fraction=Math.min(1,Math.max(0,(box.bottom-11-e.clientY)/Math.max(1,box.height-22)));
    const min=Number(el.min);
    el.valueAsNumber=Math.round(min+fraction*(Number(el.max)-min));
    el.dispatchEvent(new Event("input",{bubbles:true}));
  }
  el.onpointerdown=e=>{
    if(el.disabled||busy||active!==undefined||!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    active=e.pointerId;
    start=el.valueAsNumber;
    el.setPointerCapture(active);
    move(e);
  };
  el.onpointermove=e=>{if(active===e.pointerId)move(e)};
  el.onpointerup=e=>{
    if(active!==e.pointerId)return;
    move(e);
    active=undefined;
    if(start!==el.valueAsNumber)void sync("set");
  };
  el.onlostpointercapture=el.onpointercancel=e=>{
    if(active!==e.pointerId)return;
    active=undefined;
    el.valueAsNumber=start;
    el.dispatchEvent(new Event("input",{bubbles:true}));
  };
}
for(const el of document.querySelectorAll<HTMLButtonElement>("[data-action]")){
  el.onclick=()=>{
    const k=el.dataset.action;
    if(k==="read")return void sync();
    state.power=true;state.front=k!=="rear";state.rear=k!=="front";
    if(k==="max")state.face=state.mix=100;
    void sync("set");
  };
}
if(demo||/^AS[A-Z0-9]{6,24}$/.test(tag))void sync();
else {message("tag");$("#preview").hidden=false}
