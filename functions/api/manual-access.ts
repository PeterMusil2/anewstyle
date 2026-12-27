interface Context {
  request: Request;
  env: { ANEW_PILOT_V1?: string };
}

function reply(status:number, data:Record<string,string> = {}) {
  return Response.json(data,{status,headers:{
    "Cache-Control":"private, no-store",
    "X-Robots-Tag":"noindex, nofollow",
    "X-Content-Type-Options":"nosniff",
    ...(status===429?{"Retry-After":"900"}:{})
  }});
}

export async function onRequest({request,env}:Context) {
  const url = new URL(request.url);
  if(request.method!=="POST") return reply(405);
  if(request.headers.get("Origin")!==url.origin ||
     request.headers.get("Content-Type")!=="application/json") return reply(403);
  const ip=request.headers.get("CF-Connecting-IP");
  const cache=(caches as unknown as { default:Cache }).default;
  if(!env.ANEW_PILOT_V1 || !ip || !cache) return reply(503);
  if(Number(request.headers.get("Content-Length"))>128) return reply(413);
  try {
    const {secret,signature}=JSON.parse(env.ANEW_PILOT_V1);
    const enc=new TextEncoder();
    const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
    const digest=new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode("ip:"+ip)));
    const ref=new Request(url.origin+"/api/manual-access/limit/"+Array.from(digest).join("-"));
    const hit=await cache.match(ref);
    const count=hit?Number(await hit.text()):0;
    if(count>=5) return reply(429);
    const input=await request.json().catch(()=>null) as {code?:unknown}|null;
    const pin=input?.code;
    if(typeof pin!=="string"||!/^\d{4}$/.test(pin)||
       !await crypto.subtle.verify("HMAC",key,Uint8Array.from(atob(signature),c=>c.charCodeAt(0)),enc.encode("pin:"+pin))){
      await cache.put(ref,new Response(String(count+1),{headers:{"Cache-Control":"public, max-age=900"}}));
      return reply(403);
    }
    return reply(200,{key:secret,panel:"AS8K72F9"});
  }catch{return reply(503);}
}
