import { test, expect } from "bun:test";
import { unlock, assemble } from "../src/lib/manual-access";
import release from "../src/lib/access-release.json";

test("reject malformed or unrelated access codes before fetching content",async()=>{
  for(const s of ["", "1234", "0".repeat(32)]) await expect(unlock(s)).rejects.toThrow();
});
test("no readable installer in the manuals build",async()=>{
  expect([...new Bun.Glob("**/*.apk").scanSync("public")]).toHaveLength(0);
  const files = [...new Bun.Glob("*.bin").scanSync("public/access/"+release.id)];
  expect(files.length).toBeGreaterThan(0);
  for(const name of files){
    const part=Bun.file("public/access/"+release.id+"/"+name);
    expect(part.size).toBeLessThan(25*1024*1024);
    expect(await part.slice(0,4).text()).not.toBe("PK\x03\x04");
  }
});
if(process.env.PILOT_FILE && process.env.PILOT_CODE_FILE){
  test("release round trip and corrupted part rejection",async()=>{
    const access=await unlock(await Bun.file(process.env.PILOT_CODE_FILE!).text());
    expect(access.name).toBe(Bun.file(process.env.PILOT_FILE!).name!.split(/[\\/]/).pop()!);
    expect(access.sha256.slice(0,20)).toBe(release.id);
    expect(access.count).toBe(Math.ceil(access.size/(20*1024*1024)));
    const fromDisk=(path:string)=>Bun.file("public"+path).arrayBuffer();
    const actual=await assemble(access,fromDisk);
    expect(Buffer.compare(actual,Buffer.from(await Bun.file(process.env.PILOT_FILE!).arrayBuffer()))).toBe(0);
    await expect(assemble(access,async p=>{
      const data=await fromDisk(p);
      new Uint8Array(data)[18]^=1;
      return data;
    })).rejects.toThrow();
  },30000);
}

import { onRequest } from "../functions/api/manual-access";
test("reject requests without authorization and throttle repeated failures",async()=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,"caches");
  const map=new Map<string,string>();
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{
    async match(r:Request){return map.has(r.url)?new Response(map.get(r.url)):undefined},
    async put(r:Request,v:Response){map.set(r.url,await v.text())}
  }}});
  try{
    const secret=crypto.randomUUID();
    const enc=new TextEncoder();
    const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const signature=Buffer.from(await crypto.subtle.sign("HMAC",key,enc.encode("pin:1234"))).toString("base64");
    const env={ANEW_PILOT_V1:JSON.stringify({secret,signature})};
    const check=(code:string,origin="https://anewstyle.cz")=>onRequest({env,request:new Request("https://anewstyle.cz/api/manual-access",{
      method:"POST",headers:{"Content-Type":"application/json","CF-Connecting-IP":"192.0.2.3",Origin:origin},body:JSON.stringify({code})
    })});
    expect((await check("1234","https://example.net")).status).toBe(403);
    const ok=await check("1234");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect((await ok.json()).key).toBe(secret);
    for(let i=0;i<5;i++){
      const denied=await check("0000");
      expect(denied.status).toBe(403);
      expect(await denied.text()).not.toContain(secret);
    }
    expect((await check("1234")).status).toBe(429);
  }finally{
    if(original)Object.defineProperty(globalThis,"caches",original);else delete (globalThis as any).caches;
  }
});
