import {test,expect} from "bun:test";
import {plan,readPanel,operate,valid,type Light} from "../src/lib/panel-cloud";
import {onRequest} from "../functions/api/panel";
const s:Light={power:true,front:true,rear:true,face:92,mix:85,temp:12,white:100};
const values=[true,"colour",1000,120,"00f000960398"];
const props=values.map((value,i)=>({dp_id:20+i,code:"dp_"+(20+i),value}));
test("E3-WR conversion uses Android DP values and fast sequence",()=>{
  expect(readPanel(props)).toEqual(s);
  expect(plan(s,s)).toEqual([{20:true,21:"colour",24:"00f000960398"}]);
  expect(plan({...s,temp:90},s)).toEqual([{20:true,21:"white",22:1000,23:900},{20:true,21:"colour",24:"00f000960398"}]);
  expect(plan({...s,power:false},s)).toEqual([{20:false}]);
  expect(plan({...s,rear:false},s)[0]["24"]).toBe("00f003e80398");
  expect(plan({...s,front:false},s)).toEqual([{20:true,21:"white",22:1000,23:120}]);
  expect(valid({...s,mix:0})).toBe(false);
  expect(()=>readPanel(props.slice(0,4))).toThrow();
});
test("no command on read, property code mapping and no command when offline",async()=>{
  let online=true;
  const posts:any[]=[];
  const fetcher=async (path:string,opts:RequestInit)=>{
    expect(opts.redirect).toBe("manual");
    if(opts.body)posts.push(JSON.parse(JSON.parse(String(opts.body)).properties));
    return Response.json({success:true,result:path.includes("/token?")?{access_token:"test-only",expire_time:3600}:path.endsWith("properties")?{properties:props}:{is_online:online}});
  };
  const c={region:"eu" as const,client:"test",secret:"unit-test",device:"panel123"};
  expect(await operate(c,undefined,fetcher as any)).toEqual(s);
  expect(posts).toHaveLength(0);
  await operate(c,{...s,temp:50},fetcher as any);
  expect(posts).toEqual([{dp_20:true,dp_21:"white",dp_22:1000,dp_23:500},{dp_20:true,dp_21:"colour",dp_24:"00f000960398"}]);
  online=false;
  await expect(operate(c,s,fetcher as any)).rejects.toThrow("offline");
  expect(posts).toHaveLength(2);
});
test("no commands without authorization or without Cloud configuration",async()=>{
  const send=(origin:string,env:any)=>onRequest({env,request:new Request("https://anewstyle.cz/api/panel",{method:"POST",
    headers:{origin,"Content-Type":"application/json"},body:JSON.stringify({tag:"AS8K72F9",action:"set",state:s})})});
  expect((await send("https://other.invalid",{})).status).toBe(403);
  expect((await send("https://anewstyle.cz",{})).status).toBe(503);
  expect((await send("https://anewstyle.cz",{PANEL_OWNER:{},PANEL_TUYA:JSON.stringify({tag:"AS8K72F9"})})).status).toBe(401);
});

import { Database } from "bun:sqlite";
import { hash } from "../src/lib/panel-cloud";
test("owner claim is atomic, scoped to tag and expires",async()=>{
  const db=new Database(":memory:");
  db.exec(await Bun.file("scripts/panel-schema.sql").text());
  db.exec(await Bun.file("scripts/panel-browsers.sql").text());
  db.exec(await Bun.file("scripts/panel-visits.sql").text());
  const code=crypto.randomUUID().replaceAll("-","").toUpperCase();
  const tag="AS8K72F9";
  const env={PANEL_TUYA:JSON.stringify({tag,claimHash:await hash(code),region:"eu",device:"pilot123",client:"fake",secret:"mock"}),
    PANEL_OWNER:{prepare:(sql:string)=>({bind:(...args:any[])=>({first:async()=>db.prepare(sql).get(...args),run:async()=>({meta:db.prepare(sql).run(...args)})})})}};
  const original=globalThis.fetch;
  let writes=0;
  globalThis.fetch=(async (url:string,opts:RequestInit)=>{
    if(opts.body)writes++;
    return Response.json({success:true,result:url.includes("/token?")?{access_token:"test-only",expire_time:3600}:url.endsWith("properties")?{properties:props}:{is_online:true}});
  }) as any;
  const call=(action:string,cookie="",panel=tag,claim=code)=>onRequest({env,request:new Request("https://anewstyle.cz/api/panel",{method:"POST",
    headers:{origin:"https://anewstyle.cz","Content-Type":"application/json",cookie},body:JSON.stringify({action,code:claim,tag:panel,state:s})})});
  try{
    expect((await call("claim","",tag,"0000")).status).toBe(403);
    expect((await call("check","",tag,"0000")).status).toBe(403);
    const check=await call("check");
    expect(check.headers.has("set-cookie")).toBe(false);
    expect(await check.json()).toEqual({ready:true});
    const ok=await call("claim");
    expect(ok.status).toBe(200);
    const cookie=ok.headers.get("set-cookie")!.split(";")[0];
    expect((await call("claim")).status).toBe(409);
    expect((await call("check")).status).toBe(409);
    expect((await call("read",cookie)).status).toBe(200);
    expect((await call("read",cookie,"AS000000")).status).toBe(404);
    expect((await call("invite")).status).toBe(403);
    const invite=async()=>((await (await call("invite",cookie)).json()) as {code:string}).code;
    const redeem=(key:string)=>call("claim","",tag,key);
    const expired=await invite();
    db.exec("UPDATE panel_browsers SET expires=0");
    expect((await redeem(expired)).status).toBe(403);
    const replaced=await invite();
    const key=await invite();
    expect((await redeem(replaced)).status).toBe(403);
    expect((await call("claim",cookie,tag,key)).status).toBe(409);
    const pair=await Promise.all([redeem(key),redeem(key)]);
    expect(pair.map(r=>r.status).sort()).toEqual([200,403]);
    const second=pair.find(r=>r.ok)!.headers.get("set-cookie")!.split(";")[0];
    expect((await call("read",second)).status).toBe(200);
    expect((await call("invite",second)).status).toBe(403);
    expect((await call("revoke",second)).status).toBe(403);
    const visit=(action:string,cookie="",ticket?:string)=>onRequest({env,request:new Request("https://anewstyle.cz/api/panel",{method:"POST",
      headers:{origin:"https://anewstyle.cz","Content-Type":"application/json",cookie},body:JSON.stringify({action,tag,ticket,state:s})})});
    const requestGuest=async()=>{
      const response=await visit("ask");
      expect(response.status).toBe(200);
      const ref=(await response.json() as {reference:string}).reference;
      const guest=response.headers.get("set-cookie")!.split(";")[0];
      const list=await (await visit("visits",cookie)).json() as {tickets:string[]};
      const ticket=list.tickets.find(t=>t.slice(0,6).toUpperCase()===ref)!;
      expect(ticket).toHaveLength(32);
      return {guest,ticket};
    };
    const g1=await requestGuest(),g2=await requestGuest();
    expect((await visit("read",g1.guest)).status).toBe(401);
    expect((await visit("approve",second,g1.ticket)).status).toBe(403);
    expect((await visit("approve",g1.guest,g1.ticket)).status).toBe(403);
    expect((await visit("approve",cookie,g1.ticket)).status).toBe(200);
    expect((await visit("approve",cookie,g1.ticket)).status).toBe(409);
    expect((await visit("read",g2.guest)).status).toBe(401);
    const granted=await (await visit("read",g1.guest)).json() as {remainingMs:number;primary:boolean};
    expect(granted.primary).toBe(false);
    expect(granted.remainingMs).toBeGreaterThan(1790000);
    expect(granted.remainingMs).toBeLessThanOrEqual(1800000);
    expect((await visit("invite",g1.guest)).status).toBe(403);
    expect((await visit("set",g1.guest)).status).toBe(200);
    expect(writes).toBe(1);
    db.exec("UPDATE panel_visits SET expires=0");
    for(const action of ["read","set","visitStatus"])expect((await visit(action,g1.guest)).status).toBe(401);
    expect((await visit("read")).status).toBe(401);
    expect((await visit("approve",cookie,g2.ticket)).status).toBe(409);
    const again=await requestGuest();
    expect((await visit("read",again.guest)).status).toBe(401);
    expect((await visit("approve",cookie,again.ticket)).status).toBe(200);
    expect((await visit("stopVisits",cookie)).status).toBe(200);
    expect((await visit("set",again.guest)).status).toBe(401);
    expect((await visit("read",second)).status).toBe(200);
    expect(writes).toBe(1);
    writes=0;
    expect((await call("revoke",cookie)).status).toBe(200);
    expect((await call("read",second)).status).toBe(401);
    expect(writes).toBe(0);
    expect((await call("set",cookie)).status).toBe(200);
    expect(writes).toBe(1);
    db.exec("UPDATE panel_sessions SET expires=0");
    expect((await call("set",cookie)).status).toBe(401);
    expect(writes).toBe(1);
  }finally{globalThis.fetch=original;db.close()}
});

test("reject a redirect on the Tuya token endpoint without following it",async()=>{
  let calls=0;
  const redirect=async (_url:string,opts:RequestInit)=>{
    calls++;
    expect(opts.redirect).toBe("manual");
    return Response.redirect("https://example.invalid/",302);
  };
  await expect(operate({region:"we",client:"redirect-test",secret:"mock",device:"panel123"},undefined,redirect as any)).rejects.toThrow("cloud");
  expect(calls).toBe(1);
});
