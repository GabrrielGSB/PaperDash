// O arquivo .json de um modelo leva tudo o que ele usa e abre igual em outro computador. Sem navegador
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = (path) => readFileSync(new URL(`../../js/${path}`, import.meta.url), "utf8");
const plain = (v) => JSON.parse(JSON.stringify(v));

// Um computador: as imagens do gerenciador e os arquivos delas
function openStudio(images = []) {
  const assets = new Map(images.map((i) => [i.id, `data:image/png;base64,${i.id}`]));
  let next = 0;
  const studio = {
    images, models: [], uid: (prefix) => `${prefix}_novo${++next}`, freeName: (name) => name,
    imageUrl: async (id) => assets.get(id) || null, persist() {}, saveImages() {}, openModel() {},
  };
  const context = {
    console, structuredClone, setTimeout, clearTimeout, btoa, atob, Uint8Array, Float32Array, ArrayBuffer,
    localStorage: { getItem: () => null, setItem() {} }, showToast() {},
    DB: { available: true, getBoardAsset: async (id) => assets.get(id), saveBoardAsset: async (a) => assets.set(a.asset_id, a.data_url) },
    Model3DStudio: studio, Model3DFiles: { folders: [], saveFolders() {} }, addEventListener() {},
  };
  context.window = context;
  vm.createContext(context);
  vm.runInContext(code("base/backup.js"), context);
  vm.runInContext(code("modulos/model3d/pecas/tools.js"), context);
  return { studio, assets };
}

const image = (id) => ({ id, name: `Imagem ${id}`, folder_id: null, w: 10, h: 10 });
const box = (id, extra) => ({ id, type: "box", params: { x: 1, y: 1, z: 1 }, ...extra });
const USED = ["cena", "textura", "decalque", "filha", "passo", "guardado", "versao"];

const model = () => ({
  model_id: "m1", name: "Peça", paper_ref: "paper:p1", folder_id: "pasta",
  features: [box("a", { look: { key: "fosco", image: "textura" }, decals: [{ id: "d1", image: "decalque" }] }), { id: "g", type: "group", children: [box("b", { look: { image: "filha" } })] }],
  images: { cena: { x: 0, y: 0, w: 10, h: 10 } },
  timeline: {
    base: { features: [], joints: [] }, marker: 1, look: {}, branch: "b1",
    steps: [{ id: "h1", ops: [{ list: "features", id: "a", set: { look: { image: "passo" } }, unset: [], params: {}, dropped: [] }] }],
    branches: [{ id: "b1", n: 1, ids: ["h1"] }, { id: "b2", n: 2, ids: ["h2"] }],
    stash: { h2: { id: "h2", off: true, ops: [{ list: "features", id: "a", set: { decals: [{ id: "d2", image: "guardado" }] }, unset: [], params: {}, dropped: [] }] } },
  },
  versions: [{ id: "v1", n: 1, data: { features: [box("a", { look: { image: "versao" } })], joints: [], folders: [], images: {} } }],
});

test("o arquivo leva as imagens da cena, das texturas, dos decalques, dos passos, dos ramos e das versões", async () => {
  const { studio } = openStudio([...USED, "sobra"].map(image));
  const file = await studio.modelFilePayload(model());
  assert.deepEqual(plain(file.images.map((i) => i.id)).sort(), [...USED].sort());
  assert.ok(file.images.every((i) => i.data_url.startsWith("data:image/")));
  assert.equal(file.model.paper_ref, undefined);
});

test("em outro computador, o modelo abre com os passos, as versões e as imagens", async () => {
  const text = JSON.stringify(await openStudio(USED.map(image)).studio.modelFilePayload(model()));
  const { studio, assets } = openStudio();
  await studio.importModelJSON({ name: "Peça.json", text: async () => text });
  const [opened] = plain(studio.models), source = plain(model());
  for (const key of ["features", "images", "timeline", "versions"]) assert.deepEqual(opened[key], source[key], key);
  assert.deepEqual([...assets.keys()].sort(), [...USED].sort());
  assert.deepEqual(plain(studio.images.map((i) => i.id)).sort(), [...USED].sort());
});

test("imagem sem arquivo guardado não impede a exportação", async () => {
  const { studio, assets } = openStudio(USED.map(image));
  assets.delete("textura");
  const file = await studio.modelFilePayload(model());
  assert.equal(file.images.length, USED.length - 1);
});
