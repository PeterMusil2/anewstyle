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
    range.style.setProperty("--pct",n+"%");
  }
  for(const k of ["front","rear","both"])$('[data-action="'+k+'"]').setAttribute("aria-pressed",String(k==="front"?front&&!rear:k==="rear"?rear&&!front:front&&rear));
}
function message(key:string){status.textContent=labels[key]||labels.cloud}
async function request(action:string){
  const res=await fetch("/api/panel",{method:"POST",headers:{"Content-Type":"application/json"},redirect:"error",cache:"no-store",
    body:JSON.stringify({tag,action,code:action==="claim"?pin.value:undefined,state:action==="set"?state:undefined}),signal:AbortSignal.timeout(48000)});
  const body=await res.json();
  if(!res.ok)throw Error(body.error);
  return body.state as Light;
}
function matches(a:Light,b:Light){
  return a.power===b.power&&(!a.power||a.front===b.front&&a.rear===b.rear&&(!a.front||a.face===b.face)&&
    (!a.rear||a.temp===b.temp&&(a.front?a.mix===b.mix:a.white===b.white)));
}
async function sync(action="read"){
  if(busy)return;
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
    control.hidden=false;gate.hidden=true;
    $("#leave").hidden=iphone||!demo;
    render();
  }catch(e){
    const key=e instanceof Error?e.message:"cloud";
    control.hidden=true;gate.hidden=false;
    form.hidden=!(["login","denied"].includes(key)||(action==="claim"&&key!=="claimed"));
    $("#retry").hidden=false;$("#preview").hidden=false;
    message(key);
  }finally{
    pin.value="";
    busy=false;
    lockControls(false);
  }
}
form.onsubmit=e=>{e.preventDefault();void sync("claim")};
$("#retry").onclick=()=>sync();
$("#preview").onclick=()=>{sessionStorage.setItem("pilotBack",tag);location.hash="demo"};
$("#leave").onclick=()=>{location.hash=sessionStorage.getItem("pilotBack")||""};
window.addEventListener("hashchange",()=>location.reload());
$("#power").onclick=()=>{state.power=!state.power;void sync("set")};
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
