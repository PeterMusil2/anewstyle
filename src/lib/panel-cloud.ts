// One E3-WR per pilot. No caller-supplied device IDs or arbitrary Tuya commands.
export type Light={power:boolean;front:boolean;rear:boolean;face:number;white:number;mix:number;temp:number};
export type Property={dp_id:number;code:string;value:unknown};
export type Connection={client:string;secret:string;device:string;region:"eu"|"we"};
export const valid=(s:Light)=>s && typeof s.power==="boolean" && typeof s.front==="boolean" && typeof s.rear==="boolean"
  && (s.front||s.rear) && [s.face,s.white,s.mix,s.temp].every((n,i)=>Number.isInteger(n)&&n>=(i===3?0:1)&&n<=100);
export function readPanel(list:Property[]){
  const p=(n:number)=>list.find(r=>r.dp_id===n);
  const v=(n:number)=>p(n)?.value;
  if(![20,21,22,23,24].every(n=>/^[a-zA-Z0-9_]+$/.test(p(n)?.code||""))||
     typeof v(20)!=="boolean"||!["colour","white"].includes(String(v(21)))) throw Error("schema");
  const hsv=String(v(24));
  if(!/^[a-f0-9]{12}$/i.test(hsv))throw Error("schema");
  const sat=parseInt(hsv.slice(4,8),16);
  const front=v(21)==="colour";
  const light={power:v(20) as boolean, front,rear:!front||sat<1000,
    face:Math.max(1,Math.round(parseInt(hsv.slice(8),16)/10)),white:Math.round(Number(v(22))/10),
    mix:sat===1000?100:Math.max(1,100-Math.round(sat/10)),temp:Math.round(Number(v(23))/10)};
  if(!valid(light)||sat>1000)throw Error("schema");
  return light;
}
export function plan(s:Light,reported:Light){
  if(!valid(s))throw Error("invalid");
  const rows:Record<string,string|boolean|number>[]=[];
  if(!s.power)return [{"20":false}] as typeof rows;
  if(!s.front||(s.rear&&s.temp!==reported.temp))rows.push({"20":true,"21":"white","22":s.white*10,"23":s.temp*10});
  if(s.front)rows.push({"20":true,"21":"colour","24":[240,s.rear?(100-s.mix)*10:1000,s.face*10].map(n=>n.toString(16).padStart(4,"0")).join("")});
  return rows;
}
const utf=new TextEncoder();
const hex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
export async function hash(s:string){return hex(await crypto.subtle.digest("SHA-256",utf.encode(s)))}
let cached:{identity:string;token:string;end:number}|undefined;
export async function operate(c:Connection,desired?:Light,send:typeof fetch=fetch){
  const host={eu:"https://openapi.tuyaeu.com",we:"https://openapi-weaz.tuyaeu.com"}[c.region];
  if(!host||!c.client||!c.secret||!/^[a-zA-Z0-9_-]{6,80}$/.test(c.device))throw Error("config");
  const key=await crypto.subtle.importKey("raw",utf.encode(c.secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const identity=await hash(c.client+":"+c.secret+":"+host);
  async function api(path:string,token="",body=""){
    const method=body?"POST":"GET",t=String(Date.now());
    const signed=c.client+token+t+method+"\n"+await hash(body)+"\n\n"+path;
    const sign=hex(await crypto.subtle.sign("HMAC",key,utf.encode(signed))).toUpperCase();
    const res=await send(host+path,{method,headers:{client_id:c.client,t,sign,sign_method:"HMAC-SHA256",
      ...(token?{access_token:token}:{}),"Content-Type":"application/json"},body:body||undefined,redirect:"manual",signal:AbortSignal.timeout(8000)});
    // Workers support manual redirects. Reject every non-2xx response before parsing.
    if(!res.ok)throw Error("cloud");
    const j=await res.json() as {success:boolean;result:any};
    if(!j.success){cached=undefined;throw Error("cloud")}
    return j.result;
  }
  if(!cached||identity!==cached.identity||Date.now()>=cached.end){
    const auth=await api("/v1.0/token?grant_type=1");
    if(!auth?.access_token)throw Error("cloud");
    cached={identity,token:auth.access_token,end:Date.now()+1000*(Number(auth.expire_time||60)-60)};
  }
  const token=cached.token,base="/v2.0/cloud/thing/"+c.device;
  if((await api(base,token)).is_online!==true)throw Error("offline");
  const props:Property[]=(await api(base+"/shadow/properties",token)).properties;
  if(!Array.isArray(props))throw Error("schema");
  const before=readPanel(props);
  if(!desired)return before;
  for(const row of plan(desired,before)){
    const mapped=Object.fromEntries(Object.entries(row).map(([id,value])=>[props.find(p=>p.dp_id===Number(id))!.code,value]));
    await api(base+"/shadow/properties/issue",token,JSON.stringify({properties:JSON.stringify(mapped)}));
  }
  return desired;
}
