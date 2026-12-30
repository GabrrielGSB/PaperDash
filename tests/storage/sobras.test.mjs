// Sobras de documentos excluídos na página Armazenamento: achar só o que é sobra, e apagar só o que foi mostrado
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "../base/app.mjs";

const at = "2026-01-02T03:04:05.000Z", image = "data:image/png;base64,AAAA";
const paper = (id, text = "") => ({ paper_id: id, meta: { title: id }, sections: [{ id: "s", deep_dive: [{ id: "d", content: text }] }], glossary: [], technical_vault: [], flashcards: [] });
const board = (id, assets = []) => ({ board_id: id, updated_at: at, viewport: {}, nodes: assets.map((assetId, i) => ({ id: `n${i}`, type: "image", assetId })), arrows: [], strokes: [{ id: "t" }], cadShapes: [] });
const world = () => ({
  stores: {
    papers: [paper("vivo", "![](pd-asset://img_secao)"), paper("aberto")],
    user_states: [{ paper_id: "vivo" }, { paper_id: "morto", cpp_studio: { code: "x" } }],
    boards: [board("paper:vivo", ["img_vivo"]), board("paper:vivo#b2"), board("paper:morto", ["img_morto"]), board("paper:morto#b2"), board("global-board", ["img_geral"])],
    kanbans: [{ kanban_id: "paper:morto", cards: [] }, { kanban_id: "global", cards: [] }],
    circuits: [{ circuit_id: "c1", title: "RC", paper_ref: "paper:morto" }, { circuit_id: "c2", paper_ref: "global" }, { circuit_id: "c3" }],
    graphs: [{ graph_id: "g1", name: "Seno", paper_ref: "paper:outro morto", updatedAt: 5 }, { graph_id: "g2", paper_ref: "paper:vivo" }],
    models3d: [{ model_id: "m1", name: "Peça", paper_ref: "paper:vivo", images: { img_chave: { x: 1 } }, meshes: { a: new Uint8Array([1, 2]).buffer } }],
    board_assets: ["img_vivo", "img_secao", "img_morto", "img_geral", "img_chave", "img_lista", "img_desfazer", "img_solta1", "img_solta2"].map((asset_id) => ({ asset_id, data_url: image, mime: "image/png" }))
  },
  local: {
    "paperdash-model3d-images:vivo": JSON.stringify([{ id: "img_lista", name: "Ref" }]), "paperdash-markdown-documentos:morto": JSON.stringify({ docs: [{ id: "a", title: "Notas.md", content: "x" }, { id: "b", title: "b.md", content: "y" }] }),
    "paperdash-markdown-documentos:vivo": JSON.stringify({ docs: [] }), "paperdash-markdown-documentos": JSON.stringify({ docs: [{ id: "geral" }] }), "paperdash-lousa-files:paper:morto": JSON.stringify({ files: [{ id: "paper:morto", name: "L" }] }), "paperdash-lousa-prefs": "{}"
  },
  latex: [{ id: "t1", name: "Artigo", paper_ref: "paper:morto", files: [], createdAt: 1, updatedAt: 9 }, { id: "t2", name: "Vivo", paper_ref: "paper:vivo", files: [] }, { id: "t3", name: "Sem dono", files: [] }]
});
async function open(data = world()) {
  const app = openApp(data);
  app.APP.scopeId = "aberto";
  for (const file of ["sobras.js", "storage-manager.js"]) vm.runInContext(readFileSync(new URL(`../../js/modulos/armazenamento/${file}`, import.meta.url), "utf8"), app.ctx, { filename: file });
  vm.runInContext('var BoardEditor = { board: null, history: [\'{"nodes":[{"assetId":"img_desfazer"}]}\'], async flushBoardSave() {} }', app.ctx);
  return { ...app, left: app.ctx.StorageLeftovers };
}
const plain = (v) => JSON.parse(JSON.stringify(v));

test("lista cada documento excluído com o que sobrou dele", async () => {
  const { left, warnings } = await open(), docs = plain((await left.find()).documents);
  const byId = Object.fromEntries(docs.map((d) => [d.id, d]));
  assert.deepEqual(Object.keys(byId).sort(), ["morto", "outro morto"]);
  assert.deepEqual(byId.morto.parts.sort(), ["1 circuito SPICE", "1 progresso de estudo", "1 projeto LaTeX", "1 quadro", "2 documentos do Markdown", "2 lousas"]);
  assert.ok(byId.morto.names.includes("Artigo") && byId.morto.names.includes("Notas.md") && byId.morto.bytes > 0);
  assert.equal(byId.morto.updated, Date.parse(at));
  assert.deepEqual(warnings, []);
});

test("uma imagem só é sobra se nada guardado nem aberto a cita", async () => {
  const { left } = await open();
  assert.deepEqual(plain((await left.find()).images).map((i) => i.id).sort(), ["img_solta1", "img_solta2"]);
});

test("apagar uma sobra não toca no resto, e a imagem dela vira sobra", async () => {
  const { left, dump } = await open(), before = dump();
  assert.equal(await left.eraseDocument("morto"), true);
  const { stores, local, latex } = dump();
  assert.deepEqual(stores.boards.map((b) => b.board_id), ["global-board", "paper:vivo", "paper:vivo#b2"]);
  assert.deepEqual([stores.kanbans.map((k) => k.kanban_id), stores.circuits.map((c) => c.circuit_id), stores.user_states.map((u) => u.paper_id), latex.map((p) => p.id)], [["global"], ["c2", "c3"], ["vivo"], ["t2", "t3"]]);
  assert.deepEqual(Object.keys(local).sort(), Object.keys(before.local).filter((k) => !k.includes("morto")).sort());
  assert.deepEqual([stores.papers, stores.graphs, stores.models3d.length, stores.board_assets.length], [before.stores.papers, before.stores.graphs, 1, before.stores.board_assets.length]);
  const found = plain(await left.find());
  assert.deepEqual(found.documents.map((d) => d.id), ["outro morto"]);
  assert.deepEqual(found.images.map((i) => i.id).sort(), ["img_morto", "img_solta1", "img_solta2"]);
});

test("o que mudou depois de mostrar a lista não é apagado", async () => {
  const { left, DB, dump } = await open(), { images } = await left.find();
  await DB.savePaper(paper("morto", "voltou, com ![](pd-asset://img_solta1)"));
  assert.equal(await left.eraseDocument("morto"), false);
  assert.equal(await left.eraseImages([...images].map((i) => i.id)), 1);
  const { stores } = dump();
  assert.ok(stores.boards.some((b) => b.board_id === "paper:morto") && stores.board_assets.some((a) => a.asset_id === "img_solta1") && !stores.board_assets.some((a) => a.asset_id === "img_solta2"));
});

test("exportar gera um backup que recupera tudo", async () => {
  const { left } = await open(), target = openApp();
  const payload = plain(await left.backupOf("morto"));
  await target.ctx.restoreBackupPayload(payload);
  const { stores, local, latex } = target.dump();
  assert.equal(stores.papers[0].meta.title, "Recuperado: morto");
  assert.deepEqual(stores.boards.map((b) => b.board_id), ["paper:morto", "paper:morto#b2"]);
  assert.deepEqual([stores.circuits[0].paper_ref, stores.user_states[0].cpp_studio.code, latex.map((p) => p.id), stores.board_assets.map((a) => a.asset_id)], ["paper:morto", "x", ["t1"], ["img_morto"]]);
  assert.equal(JSON.parse(local["paperdash-markdown-documentos:morto"]).docs.length, 2);
});

test("originais de imagens com fundo removido: só as que nada mais mostra", async () => {
  const data = world(), node = (assetId, originalAssetId) => ({ id: assetId, type: "image", assetId, originalAssetId, alt: `Foto ${assetId}` });
  data.stores.boards.push({ ...board("global-board#2"), nodes: [node("img_corte1", "img_solta1"), node("img_corte2", "img_geral"), node("img_corte3", "img_sumiu"), node("img_corte4", "img_secao")] });
  const { ctx, left } = await open(data);
  assert.deepEqual(plain(await ctx.PaperStorage.cutOriginals()).map((i) => [i.id, i.name]), [["img_solta1", "Foto img_corte1"]]);
  assert.deepEqual(plain((await left.find()).images).map((i) => i.id), ["img_solta2"], "e elas não contam como imagens sem uso");
});
