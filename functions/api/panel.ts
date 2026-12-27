import {activeVisit,checkedTransport} from "../../src/lib/panel-guest";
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
  const input=await request.json().catch(()=>null) as {tag:string;action:string;ticket?:string;code?:string;state?:Light}|null;
  if(!input||!["read","claim","check","set","invite","revoke","ask","visits","approve","stopVisits","visitStatus"].includes(input.action)||!/^AS[A-Z0-9]{6,24}$/.test(input.tag))return reply(400,{error:"invalid"});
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
        await db.prepare("DELETE FROM panel_visits WHERE owner=?").bind(owner).run();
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
    const member=primary||!!token&&!!await db.prepare("SELECT 1 FROM panel_browsers b JOIN panel_sessions p ON p.owner=b.owner WHERE b.owner=? AND b.slot!='pending' AND b.credential=? AND b.expires>? AND p.expires>?")
      .bind(owner,digest,now,now).first();
    const guest=request.headers.get("Cookie")?.match(/(?:^|; *)__Host-visit=([a-f0-9]{32})(?:;|$)/)?.[1];
    const visitDigest=guest?await hash(guest):"";
    const allowed=()=>activeVisit(db,owner,visitDigest);
    if(["visits","approve","stopVisits"].includes(input.action)){
      if(!primary)return reply(403,{error:"denied"});
      if(input.action==="stopVisits"){
        await db.prepare("DELETE FROM panel_visits WHERE owner=?").bind(owner).run();
        return reply(200,{stopped:true});
      }
      if(input.action==="approve"){
        if(!/^[a-f0-9]{32}$/.test(input.ticket||""))return reply(400,{error:"invalid"});
        const result=await db.prepare("UPDATE panel_visits SET approved=1,expires=? WHERE owner=? AND ticket=? AND approved=0 AND expires>?")
          .bind(now+1800000,owner,input.ticket,now).run();
        return result.meta.changes?reply(200,{approved:true}):reply(409,{error:"visitGone"});
      }
      const list=await db.prepare("SELECT json_group_array(ticket) AS tickets FROM panel_visits WHERE owner=? AND approved=0 AND expires>?")
        .bind(owner,now).first() as {tickets:string};
      return reply(200,{tickets:JSON.parse(list.tickets)});
    }
    if(input.action==="visitStatus"||input.action==="ask"){
      if(primary)return reply(403,{error:"denied"});
      const current=visitDigest?await db.prepare("SELECT ticket,approved,expires FROM panel_visits WHERE owner=? AND credential=? AND expires>?")
        .bind(owner,visitDigest,now).first() as {ticket:string;approved:number;expires:number}|null:null;
      if(current)return reply(200,{approved:!!current.approved,reference:current.ticket.slice(0,6).toUpperCase(),wait:current.expires-now});
      if(input.action==="visitStatus")return reply(401,{error:"visitEnded"});
      const session=crypto.randomUUID().replace(/-/g,"");
      const ticket=crypto.randomUUID().replace(/-/g,"");
      await db.prepare("DELETE FROM panel_visits WHERE owner=? AND expires<=?").bind(owner,now).run();
      // One pending request per browser. Never grant a session just by opening a URL.
      const added=await db.prepare("INSERT INTO panel_visits(owner,credential,ticket,expires) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM panel_sessions WHERE owner=? AND expires>?) AND (SELECT count(*) FROM panel_visits WHERE owner=? AND approved=0)<8 AND NOT EXISTS(SELECT 1 FROM panel_visits WHERE owner=? AND substr(ticket,1,6)=?)")
        .bind(owner,await hash(session),ticket,now+120000,owner,now,owner,owner,ticket.slice(0,6)).run();
      if(!added.meta.changes)return reply(429,{error:"visitLimit"});
      const pending=reply(200,{approved:false,reference:ticket.slice(0,6).toUpperCase(),wait:120000});
      pending.headers.set("Set-Cookie","__Host-visit="+session+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=1920");
      return pending;
    }
    const deadline=member?null:await allowed();
    if(!member&&!deadline)return reply(401,{error:guest?"visitEnded":"login"});
    if(input.action==="read"){
      const state=await operate(c);
      if(!member&&!await allowed())return reply(401,{error:"visitEnded"});
      return reply(200,{state,primary,remainingMs:deadline?Math.max(0,deadline-Date.now()):0});
    }
    if(!input.state||!valid(input.state))return reply(400,{error:"invalid"});
    const until=now+45000;
    const locked=await db.prepare("UPDATE panel_sessions SET busy=? WHERE owner=? AND busy<=?").bind(until,owner,now).run();
    if(!locked.meta.changes)return reply(409,{error:"busy"});
    try{
      await operate(c,input.state,member?fetch:checkedTransport(allowed));
      return reply(200,{sent:true});
    }finally{
      await db.prepare("UPDATE panel_sessions SET busy=0 WHERE owner=? AND busy=?").bind(owner,until).run();
    }
  }catch(e){
    const reason=e instanceof Error?e.message:"cloud";
    if(reason==="visitEnded")return reply(401,{error:reason});
    return reply(502,{error:["offline","schema","config"].includes(reason)?reason:"cloud"});
  }
}
