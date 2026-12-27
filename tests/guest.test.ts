import {test,expect} from "bun:test";
import {Database} from "bun:sqlite";
import {activeVisit,checkedTransport} from "../src/lib/panel-guest";

test("guest reads never slide expiration and in-flight writes recheck server authorization",async()=>{
  const db=new Database(":memory:");
  try{
    db.exec(await Bun.file("scripts/panel-schema.sql").text());
    db.exec(await Bun.file("scripts/panel-visits.sql").text());
    const time=Date.now();
    db.prepare("INSERT INTO panel_sessions VALUES ('p','owner',?,0)").run(time+360000);
    db.prepare("INSERT INTO panel_visits(owner,credential,approved,expires) VALUES ('p','g',1,?)").run(time+50000);
    const store={prepare:(sql:string)=>({bind:(...args:any[])=>({first:async()=>db.prepare(sql).get(...args),run:async()=>({meta:db.prepare(sql).run(...args)})})})};
    const check=()=>activeVisit(store,"p","g");
    expect(await check()).toBe(time+50000);
    expect(await activeVisit(store,"other","g")).toBeNull();
    expect(await activeVisit(store,"p","")).toBeNull();
    expect(await check()).toBe(time+50000);
    db.exec("UPDATE panel_visits SET approved=0");
    expect(await check()).toBeNull();
    db.exec("UPDATE panel_visits SET approved=1,expires=0");
    let writes=0;
    const send=checkedTransport(check,(async()=>{writes++;return Response.json({})}) as typeof fetch);
    await expect(send("https://example.invalid",{method:"POST"})).rejects.toThrow("visitEnded");
    expect(writes).toBe(0);
    db.prepare("UPDATE panel_visits SET expires=?").run(time+600000);
    expect(await check()).toBe(time+360000);
    db.exec("UPDATE panel_sessions SET expires=0");
    expect(await check()).toBeNull();
  }finally{db.close()}
});
