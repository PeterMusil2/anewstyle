declare module "three/addons/libs/fflate.module.js" {
  type StoredFile = [Uint8Array, { extra: Record<number, Uint8Array> }];
  export function zipSync(
    files: Record<string, StoredFile>,
    options: { level: 0 },
  ): Uint8Array;
}
