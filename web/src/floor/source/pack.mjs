// Makes the models from fixtures.py small enough for a phone: node pack.mjs <in> <out>
// Needs @gltf-transform/core, extensions and functions, and meshoptimizer. The app itself doesn't.
import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const [from, to] = process.argv.slice(2);
const about = {};
for (const file of fs.readdirSync(from).filter((f) => f.endsWith(".glb")).sort()) {
  const doc = await io.read(`${from}/${file}`);
  for (const mesh of doc.getRoot().listMeshes()) for (const part of mesh.listPrimitives()) {
    // Blender puts the painted colours second. Kept as square roots, so dark colours survive in 8 bits. The app squares them again.
    const paint = part.getAttribute("COLOR_1") ?? part.getAttribute("COLOR_0");
    const small = new Uint8Array(paint.getCount() * 4);
    for (let i = 0; i < paint.getCount(); i++) paint.getElement(i, []).forEach((v, k) => { small[i * 4 + k] = Math.round((k < 3 ? Math.sqrt(Math.max(0, v)) : v) * 255); });
    part.setAttribute("COLOR_1", null).setAttribute("COLOR_0", doc.createAccessor().setType("VEC4").setArray(small).setNormalized(true));
  }
  await doc.transform(dedup(), weld(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: "high", quantizeColor: 8, quantizeNormal: 8, quantizePosition: 12 }));
  await io.write(`${to}/rooms/${file}`, doc);
  const kind = file.replace(".glb", "");
  about[kind] = JSON.parse(fs.readFileSync(`${from}/${kind}.json`, "utf8"), (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v));
  console.log(kind, fs.statSync(`${to}/rooms/${file}`).size);
}
fs.writeFileSync(`${to}/fixtures.json`, JSON.stringify(about));
