import {hash,operate,valid,type Connection,type Light} from "../../src/lib/panel-cloud";
interface Db {
  prepare(sql:string):{bind(...p:unknown[]):{first():Promise<unknown>;run():Promise<{meta:{changes:number}}>}}
}
interface Env{ PANEL_OWNER?:Db; PANEL_TUYA?:string }
type Config=Connection&{tag:string;claimHash:string};
function reply(status:number,data:unknown,cookie?:string){
  return Response.json(data,{status,headers:{
    "Cache-Control":"private, no-store","X-Robots-Tag":"noindex","X-Content-Type-Options":"nosniff",
    ...(cookie?{"Set-Cookie":"__Host-panel="+cookie+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000"}:{})
  }});
}
export async function onRequest({request,env}:{request:Request;env:Env}){
  if(request.method!=="POST")return reply(405,{error:"method"});
  const url=new URL(request.url);
  if(request.headers.get("Origin")!==url.origin||request.headers.get("Content-Type")!=="application/json")return reply(403,{error:"origin"});
  if(Number(request.headers.get("Content-Length"))>1024)return reply(413,{error:"invalid"});
  const input=await request.json().catch(()=>null) as {tag:string;action:string;code?:string;state?:Light}|null;
  if(!input||!["read","claim","check","set","invite","revoke"].includes(input.action)||!/^AS[A-Z0-9]{6,24}$/.test(input.tag))return reply(400,{error:"invalid"});
  const db=env.PANEL_OWNER;
  if(!db||!env.PANEL_TUYA)return reply(503,{error:"config"});
  try{
    const c=JSON.parse(env.PANEL_TUYA) as Config;
    if(input.tag!==c.tag)return reply(404,{error:"tag"});
    const owner=await hash(c.tag+":"+c.device+":"+c.claimHash);
    const now=Date.now();
    const token=request.headers.get("Cookie")?.match(/(?:^|; *)__Host-panel=([a-f0-9]{32})(?:;|$)/)?.[1];
    const digest=token?await hash(token):"";
    const primary=!!token && !!await db.prepare("SELECT 1 FROM panel_sessions WHERE owner=? AND session=? AND expires>?")
      .bind(owner,digest,now).first();
    if(input.action==="invite"||input.action==="revoke"){
      if(!primary)return reply(403,{error:"denied"});
      if(input.action==="revoke"){
        await db.prepare("DELETE FROM panel_browsers WHERE owner=?").bind(owner).run();
        return reply(200,{revoked:true});
      }
      const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,"0")).join("").toUpperCase();
      await db.prepare("INSERT OR REPLACE INTO panel_browsers(owner,slot,credential,expires) VALUES (?,'pending',?,?)")
        .bind(owner,await hash(owner+":"+code),now+300000).run();
      return reply(200,{code});
    }
    if(input.action==="claim"||input.action==="check"){
      const code=String(input.code||"").replace(/[ -]/g,"").toUpperCase();
      if(input.action==="claim"&&/^[A-F0-9]{16}$/.test(code)){
        if(primary)return reply(409,{error:"claimed"});
        const key=await hash(owner+":"+code);
        const match="owner=? AND slot='pending' AND credential=? AND expires>? AND EXISTS (SELECT 1 FROM panel_sessions WHERE owner=? AND expires>?)";
        if(!await db.prepare("SELECT 1 FROM panel_browsers WHERE "+match).bind(owner,key,now,owner,now).first())return reply(403,{error:"denied"});
        const state=await operate(c);
        const session=crypto.randomUUID().replace(/-/g,"");
        const at=Date.now();
        // Atomic redemption also checks expiry after the network round trip.
        const used=await db.prepare("UPDATE panel_browsers SET slot=?,credential=?,expires=? WHERE "+match)
          .bind(crypto.randomUUID(),await hash(session),at+2592000000,owner,key,at,owner,at).run();
        if(!used.meta.changes)return reply(403,{error:"denied"});
        return reply(200,{state,primary:false},session);
      }
      if(!/^[A-F0-9]{32}$/.test(code)||await hash(code)!==c.claimHash)return reply(403,{error:"denied"});
      // Only before activation. Never return panel values or a session from the connectivity check.
      if(input.action==="check"){
        if(await db.prepare("SELECT 1 FROM panel_sessions WHERE owner=?").bind(owner).first())return reply(409,{error:"claimed"});
        await operate(c);
        return reply(200,{ready:true});
      }
      const state=await operate(c);
      const session=crypto.randomUUID().replace(/-/g,"");
      const r=await db.prepare("INSERT OR IGNORE INTO panel_sessions(owner,session,expires,busy) VALUES (?,?,?,0)")
        .bind(owner,await hash(session),now+2592000000).run();
      if(!r.meta.changes)return reply(409,{error:"claimed"});
      return reply(200,{state,primary:true},session);
    }
    if(!primary&&(!token||!await db.prepare("SELECT 1 FROM panel_browsers b JOIN panel_sessions p ON p.owner=b.owner WHERE b.owner=? AND b.slot!='pending' AND b.credential=? AND b.expires>? AND p.expires>?")
      .bind(owner,digest,now,now).first()))return reply(401,{error:"login"});
    if(input.action==="read")return reply(200,{state:await operate(c),primary});
    if(!input.state||!valid(input.state))return reply(400,{error:"invalid"});
    const until=now+45000;
    const locked=await db.prepare("UPDATE panel_sessions SET busy=? WHERE owner=? AND busy<=?").bind(until,owner,now).run();
    if(!locked.meta.changes)return reply(409,{error:"busy"});
    try{
      await operate(c,input.state);
      return reply(200,{sent:true});
    }finally{
      await db.prepare("UPDATE panel_sessions SET busy=0 WHERE owner=? AND busy=?").bind(owner,until).run();
    }
  }catch(e){
    const reason=e instanceof Error?e.message:"cloud";
    return reply(502,{error:["offline","schema","config"].includes(reason)?reason:"cloud"});
  }
}
