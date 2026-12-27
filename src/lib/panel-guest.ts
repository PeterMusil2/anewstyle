// No guest credential in the panel URL. A session is limited by both the
// visitor's fixed deadline and the lifetime of the owner's activation.
interface GuestDb {
  prepare(sql:string):{bind(...p:unknown[]):{first():Promise<unknown>;run():Promise<{meta:{changes:number}}>}}
}

export async function activeVisit(db:GuestDb, owner:string, digest:string){
  if(!digest)return null;
  const now=Date.now();
  const row=await db.prepare("SELECT min(g.expires,p.expires) AS deadline FROM panel_visits g JOIN panel_sessions p ON p.owner=g.owner WHERE g.owner=? AND g.credential=? AND g.approved=1 AND g.expires>? AND p.expires>?")
    .bind(owner,digest,now,now).first() as {deadline:number}|null;
  return row&&row.deadline>Date.now()?row.deadline:null;
}

export function checkedTransport(allowed:()=>Promise<number|null>,send:typeof fetch=fetch){
  const guard=async (url:Parameters<typeof fetch>[0],options?:RequestInit)=>{
    // Reject even an in-flight slider change that is still reading Tuya when time runs out.
    if(options?.method==="POST"&&!await allowed())throw Error("visitEnded");
    return send(url,options);
  };
  return guard as typeof fetch;
}
