import {test,expect} from "bun:test";
for (const lang of ["cs","en"]) {
  test("iPhone opens an isolated preview with local icons: "+lang,async()=>{
    const app=await Bun.file("public/as-"+lang+".webmanifest").json();
    expect(app.display).toBe("standalone");
    expect(app.start_url).toBe((lang==="cs"?"/p/":"/en/p/")+"?iphone=preview");
    expect(app.lang).toBe(lang);
    for(const icon of app.icons){
      const png=new DataView(await Bun.file("public"+icon.src).arrayBuffer());
      expect(png.getUint32(0)).toBe(0x89504e47);
      expect(png.getUint32(16)+"x"+png.getUint32(20)).toBe(icon.sizes);
    }
  });
}
