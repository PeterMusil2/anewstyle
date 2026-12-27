import release from "./access-release.json";

export type Access = { key: CryptoKey; name: string; size: number; count: number; sha256: string };
async function decrypt(key: CryptoKey, label: string, buf: Uint8Array<ArrayBuffer>) {
  const additionalData = new TextEncoder().encode(release.id + ":" + label);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0,12), additionalData }, key, buf.subarray(12));
}

export async function unlock(value: string): Promise<Access> {
  const hex = value.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[0-9A-F]{32}$/.test(hex)) throw Error("code");
  const raw = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair,16));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const info = await decrypt(key, "info", Uint8Array.from(atob(release.info), c => c.charCodeAt(0)));
  const meta = JSON.parse(new TextDecoder().decode(info));
  return { ...meta, key };
}

export async function assemble(access: Access, getPart: (path: string) => Promise<ArrayBuffer>) {
  const bytes = new Uint8Array(access.size);
  let offset = 0;
  for (let i=0; i<access.count; i++) {
    const file = await getPart("/access/" + release.id + "/" + i + ".bin");
    const plain = await decrypt(access.key, String(i), new Uint8Array(file));
    bytes.set(new Uint8Array(plain),offset);
    offset += plain.byteLength;
  }
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (offset!==access.size || Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")!==access.sha256) throw Error("integrity");
  return bytes;
}
