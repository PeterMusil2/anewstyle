import { readFile,writeFile,mkdir } from "node:fs/promises";
import { randomBytes,createHash } from "node:crypto";
import { basename,resolve } from "node:path";

// Run locally only. Keep both inputs outside the deployment tree.
const [apk, credentials] = process.argv.slice(2);
if (!apk || !credentials || [apk, credentials].some(p=>resolve(p).startsWith(process.cwd())))
  throw Error("Provide an external APK path and a private code file outside this repo.");
const name = basename(apk);
if(!/^AnewStyle-\d+\.\d+\.\d+\.apk$/.test(name)) throw Error("Unexpected filename");
const bytes = await readFile(apk);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const id = sha256.slice(0,20);
const root = "public/access/" + id;
await mkdir(root,{recursive:true});
try {
  const code=randomBytes(16).toString("hex").toUpperCase().match(/.{4}/g).join("-");
  await writeFile(credentials,code+"\n",{flag:"wx",mode:0o600});
} catch(error){ if(error.code!=="EEXIST") throw error; }
const code=(await readFile(credentials,"utf8")).trim().replaceAll("-","");
if(!/^[A-F0-9]{32}$/.test(code)) throw Error("Invalid private code file");
const key=await crypto.subtle.importKey("raw",Buffer.from(code,"hex"),"AES-GCM",false,["encrypt"]);
async function seal(data,label){
  const iv=randomBytes(12);
  const additionalData=Buffer.from(id+":"+label);
  const result=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData},key,data);
  return Buffer.concat([iv,Buffer.from(result)]);
}
const size=20*1024*1024;
const count=Math.ceil(bytes.length/size);
for(let i=0;i<count;i++){
  await writeFile(root+"/"+i+".bin",await seal(bytes.subarray(i*size,(i+1)*size),i));
}
const meta=await seal(Buffer.from(JSON.stringify({name,sha256,count,size:bytes.length})),"info");
await writeFile("src/lib/access-release.json",JSON.stringify({id,info:meta.toString("base64")})+"\n");
