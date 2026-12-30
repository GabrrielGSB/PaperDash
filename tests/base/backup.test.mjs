// O backup não pode mudar de formato nem perder nada, mesmo com todos os módulos fechados. A referência
// (backup-referencia.json) foi gravada com o código de antes de cada módulo cuidar da sua parte.
//   GRAVAR=1 node tests/base/backup.test.mjs   grava uma referência nova (só se a mudança for de propósito)
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "./app.mjs";

const FILE = new URL("backup-referencia.json", import.meta.url), record = !!process.env.GRAVAR;
const expected = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
const at = "2026-01-02T03:04:05.000Z", image = "data:image/png;base64,AAAA";

// Compara sem a ordem das chaves e sem as horas de agora; binários viram listas
const plain = (value) => JSON.parse(JSON.stringify(value, (k, v) => {
  if (v instanceof ArrayBuffer || Object.prototype.toString.call(v) === "[object ArrayBuffer]") return { bytes: [...new Uint8Array(v)] };
  if (ArrayBuffer.isView(v)) return { [Object.prototype.toString.call(v)]: [...v] };
  if (typeof v === "string" && /^20\d\d-\d\d-\d\dT/.test(v) && v !== at) return "agora";
  if (v && typeof v === "object" && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)));
  return v;
}));
const check = (name, value) => { if (record) expected[name] = plain(value); else assert.deepEqual(plain(value), expected[name], name); };

const paper = (id) => ({ paper_id: id, meta: { title: `Artigo ${id}` }, sections: [{ id: "s1", deep_dive: [{ id: "d1", content: "figura ![x](pd-asset://img_estudo)" }] }], glossary: [], technical_vault: [], flashcards: [] });
const board = (id, assetId) => ({ board_id: id, updated_at: at, viewport: { panX: 1, panY: 2, zoom: 1.5 }, nodes: [{ id: "n1", type: "image", assetId, x: 0, y: 0 }], arrows: [], strokes: [{ id: "t1", points: [[0, 0], [1, 1]] }], cadShapes: [] });
const model = (id, ref) => ({ model_id: id, name: "Peça", paper_ref: ref, updated_at: at, features: [{ id: "f1", type: "mesh" }], meshes: { f1: new Float32Array([1, 2, 3]).buffer }, extra: new Uint8Array([7, 8]) });
const world = () => ({
  stores: {
    papers: [paper("p1"), paper("p2")],
    user_states: [{ paper_id: "p1", section_status: { s1: "reading" } }],
    boards: [board("paper:p1", "img_a"), board("paper:p1#b2", "img_b"), board("paper:p2", "img_a"), board("global-board", "img_a")],
    board_assets: ["img_a", "img_b", "img_estudo", "img_3d"].map((asset_id) => ({ asset_id, data_url: image, mime: "image/png", created_at: at })),
    kanbans: ["paper:p1", "global"].map((kanban_id) => ({ kanban_id, updated_at: at, labels: [], lists: [{ id: "l1", title: "Minha lista" }], cards: [{ id: "c1", list_id: "l1", title: "Cartão" }], coverPalette: ["#fff"] })),
    circuits: [{ circuit_id: "c1", title: "RC", paper_ref: "paper:p1", netlist: "R1", results: [1], _cache: 1 }, { circuit_id: "c2", title: "Outro", paper_ref: "paper:p2" }, { circuit_id: "c3", title: "Solto", paper_ref: "global" }],
    models3d: [model("m1", "paper:p1"), model("m2", "paper:p2"), { model_id: "m3", name: "Modelo 1", paper_ref: "paper:p1", features: [], updated_at: at }],
    graphs: [{ graph_id: "g1", name: "Seno", paper_ref: "paper:p1", updatedAt: 5 }, { graph_id: "g2", name: "Outro", paper_ref: "paper:p2", updatedAt: 5 }],
    graph_presets: [{ preset_id: "gp1", presetNumber: 1 }], graph_style_snapshots: [{ style_id: "gs1", name: "IEEE" }],
    pdf_annotations: [{ pdf_key: "a.pdf::10", updatedAt: at, items: [{ id: "h1" }] }]
  },
  local: {
    "paperdash-legacy-owner": "p1", "paperdash-model3d-folders:p1": JSON.stringify([{ id: "fo1", name: "Peças" }]), "paperdash-model3d-images:p1": JSON.stringify([{ id: "img_3d", name: "Ref" }]), "paperdash-model3d-last:p1": "m1",
    "paperdash-graficos-last:p1": "g1", "paperdash-markdown-documentos:p1": JSON.stringify({ docs: [{ id: "x" }] }), "paperdash-markdown-documentos:p2": "{}"
  }
});
const open = async (id) => {
  const app = openApp(world());
  app.APP.scopeId = id;
  if (id) {
    app.APP.currentPaper = await app.DB.getPaper(id);
    app.APP.currentUserState = await app.DB.getUserState(id);
    app.APP.currentPdfRecord = { fileName: "a.pdf", size: 10 };
    app.APP.currentPdfAnnotations = [{ id: "h1", page: 2 }];
    // Segunda lousa, com nome e pasta
    app.ctx.BoardIndex.write({ files: [{ id: "paper:p1", name: "Lousa 1", folderId: null }, { id: "paper:p1#b2", name: "Rascunho", folderId: "pa" }], folders: [{ id: "pa", name: "Pasta", parentId: null }], current: "paper:p1" }, "paper:p1");
  }
  return app;
};

test("exporta o documento aberto com tudo o que é dele", async () => {
  const { ctx, APP, warnings } = await open("p1"), { payload, extras } = await ctx.buildPaperBackupPayload(APP.currentPaper);
  check("documento", { payload, extras });
  assert.deepEqual(warnings, []);
});

test("exporta um documento que não está aberto", async () => {
  const { ctx, DB, warnings } = await open("p1"), { payload, extras } = await ctx.buildPaperBackupPayload(await DB.getPaper("p2"));
  check("outro documento", { payload, extras });
  assert.deepEqual(warnings, []);
});

test("exporta o que está solto, sem documento", async () => {
  const { ctx } = await open(null), { payload, extras } = await ctx.buildPaperBackupPayload(null, { allowNoPaper: true });
  check("sem documento", { payload, extras });
});

for (const [name, id] of [["documento", "p1"], ["sem documento", null]]) test(`restaura num app vazio: ${name}`, async () => {
  const source = await open(id), { payload } = await source.ctx.buildPaperBackupPayload(id ? source.APP.currentPaper : null, { allowNoPaper: true });
  const target = openApp();
  const items = await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  check(`restaurado: ${name}`, { items: [...items].sort(), ...target.dump() });
  assert.deepEqual(target.warnings, []);
  // De novo por cima: nada se repete
  const before = plain(target.dump());
  await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(plain(target.dump()), before);
});

// O que a lousa tem além dos elementos: camadas, animações e variáveis do desenho técnico
const boardExtras = () => ({
  layers: [{ id: "base", name: "Camada 1", pos: 0 }, { id: "l2", name: "Cotas", pos: 1, hidden: true }],
  animations: [{ id: "an1", name: "Entrada", duration: 3, fps: 24, loop: "loop", tracks: [{ id: "fx1", targetId: "n1", keys: [{ prop: "x", t: 0, v: 0 }, { prop: "x", t: 3, v: 50 }] }], marks: [{ t: 1, name: "meio" }] }],
  cadVariables: [{ name: "largura", expr: "40" }, { name: "furo", expr: "largura / 4" }]
});
for (const count of [1, 2]) test(`camadas, animações e variáveis de CAD voltam iguais: ${count === 1 ? "uma lousa" : "várias lousas"}`, async () => {
  const boards = ["paper:p1", "paper:p1#b2"].slice(0, count).map((id) => ({ ...board(id, "img_a"), ...boardExtras() }));
  const source = openApp({ stores: { papers: [paper("p1")], boards } });
  source.APP.currentPaper = paper("p1");
  if (count > 1) source.ctx.BoardIndex.write({ files: [{ id: "paper:p1", name: "Lousa", folderId: null }, { id: "paper:p1#b2", name: "Rascunho", folderId: null }], folders: [], current: "paper:p1" }, "paper:p1");
  const { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  assert.equal(!!payload.board_files, count > 1);
  const target = openApp();
  await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(plain(target.dump().stores.boards), plain(boards));
  assert.deepEqual(plain(target.APP.boardMemory["paper:p1"]), plain(boards[0]), "também na memória, que a Lousa lê primeiro");
});

test("backup antigo ou estragado, sem animações nem variáveis de CAD, continua abrindo", async () => {
  for (const extra of [{}, { animations: null, cadVariables: "x", layers: {} }]) {
    const target = openApp(), old = board("paper:p1", "img_a");
    const items = await target.ctx.restoreBackupPayload({ type: "backup", paper_data: paper("p1"), board: { ...old, ...extra } });
    assert.ok(items.includes("Lousa do documento restaurada"), items.join("; "));
    assert.deepEqual(plain(target.dump().stores.boards), [plain(old)]);
  }
});

test("restaurar não troca uma versão mais nova pela antiga", async () => {
  const source = await open("p1"), { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  const newer = { ...world().stores.models3d[0], name: "Mais nova", updated_at: "2026-02-02T00:00:00.000Z" };
  const target = openApp({ stores: { models3d: [newer], graphs: [{ graph_id: "g1", name: "Mais novo", updatedAt: 9 }] } });
  await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  const { stores } = target.dump();
  assert.equal(stores.models3d.find((m) => m.model_id === "m1").name, "Mais nova");
  assert.equal(stores.graphs[0].name, "Mais novo");
});

test("recusa um arquivo que não é backup", async () => {
  const { ctx } = openApp();
  for (const bad of [null, {}, { type: "init" }, { type: "backup" }, { type: "backup", paper_data: {} }]) await assert.rejects(ctx.restoreBackupPayload(bad), /Backup inválido/);
});

test("passa o conteúdo de um projeto para outro", async () => {
  const { ctx, DB, dump } = await open("p1");
  if (ctx.migrateSpiceCircuitsPaperRef) { // antes, quem chamava cuidava destes três
    await DB.saveBoard({ ...(await DB.getBoard("paper:p1")), board_id: "paper:novo" });
    await DB.saveKanban({ ...(await DB.getKanban("paper:p1")), kanban_id: "paper:novo" });
    await ctx.migrateSpiceCircuitsPaperRef("p1", "novo");
  }
  await ctx.moveProjectContent("p1", "novo");
  check("movido", dump());
});

test("apaga o conteúdo de um projeto e deixa o dos outros", async () => {
  const { ctx, DB, dump } = await open("p1");
  if (ctx.getSpiceCircuitsForPaper) { // antes, quem chamava cuidava destes dois
    for (const c of await ctx.getSpiceCircuitsForPaper("p1")) await DB.deleteCircuit(c.circuit_id);
    await DB.deleteKanban("paper:p1");
  }
  await ctx.deleteProjectContent("p1");
  check("apagado", dump());
});

/* ---- Markdown, LaTeX e C/C++ ---- */
const doc = (id, extra) => ({ id, title: `${id}.md`, content: `texto ${id}`, parentId: null, tags: [], createdAt: 1, updatedAt: 5, ...extra });
const welcome = { id: "bv", title: "Bem-vindo.md", content: "# Bem-vindo", parentId: "geral", createdAt: 3, updatedAt: 3 };
const tex = (id, ref, extra) => ({ id, name: id, paper_ref: ref, entrypoint: "main.tex", createdAt: 1, updatedAt: 5, files: [{ id: "f", path: "main.tex", kind: "tex", content: `\\section{${id}}` }, { id: "i", path: "fig.png", kind: "image", content: image }], ...extra });
const starter = (ref) => tex("inicial", ref, { name: "Artigo_SBC_2026", createdAt: 9, updatedAt: 9 });
const writing = () => ({
  stores: { papers: [paper("p1"), paper("p2")], user_states: [{ paper_id: "p1", cpp_studio: { code: "int main(){}" } }] },
  local: {
    "paperdash-legacy-owner": "p1", "paperdash-markdown-documentos:p1": JSON.stringify({ docs: [welcome, doc("a", { parentId: "pasta" }), doc("b")], folders: [{ id: "geral", name: "Geral", parentId: null }, { id: "pasta", name: "Pasta", parentId: null }], foldersV2Applied: true, activeDocId: "a", viewMode: "editor" }),
    "paperdash-markdown-documentos:p2": JSON.stringify({ docs: [welcome], folders: [], foldersV2Applied: true }), "paperdash-cpp-studio-standalone": JSON.stringify({ code: "// solto" })
  },
  latex: [tex("t1", "paper:p1"), tex("t2", "paper:p2"), starter("paper:p1"), tex("antigo", undefined)]
});
const openWriting = async (id) => {
  const app = openApp(writing());
  app.APP.scopeId = id;
  if (id) { app.APP.currentPaper = await app.DB.getPaper(id); app.APP.currentUserState = (await app.DB.getUserState(id)) || { paper_id: id }; }
  return app;
};
const md = (app, id) => JSON.parse(app.dump().local[`paperdash-markdown-documentos${id ? ":" + id : ""}`]);

test("Markdown, LaTeX e C/C++ vão e voltam, sem os exemplos que ninguém mexeu", async () => {
  const source = await openWriting("p1"), { payload, extras } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  assert.deepEqual([...payload.markdown.docs].map((d) => d.id), ["a", "b"]);
  assert.deepEqual([...payload.latex.projects].map((p) => p.id), ["t1", "antigo"], "o projeto sem dono é adotado pelo primeiro documento");
  assert.equal(payload.user_state.cpp_studio.code, "int main(){}");
  for (const name of ["documentos do Markdown", "projetos LaTeX"]) assert.ok(extras.includes(name), name);
  assert.deepEqual(source.warnings, []);

  const target = openApp({ local: { "paperdash-markdown-documentos:p1": JSON.stringify({ docs: [welcome], folders: [], viewMode: "preview" }) } });
  const items = await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.ok(items.includes("2 documento(s) do Markdown restaurado(s)") && items.includes("2 projeto(s) LaTeX restaurado(s)"), items.join("; "));
  const saved = md(target, "p1");
  assert.deepEqual(saved.docs.map((d) => [d.id, d.content, d.parentId]), [["a", "texto a", "pasta"], ["b", "texto b", null]]);
  assert.ok(saved.folders.some((f) => f.id === "pasta") && saved.activeDocId === "a" && saved.viewMode === "preview");
  assert.equal(target.dump().latex.find((p) => p.id === "t1").files[1].content, image);
  assert.equal(target.dump().stores.user_states[0].cpp_studio.code, "int main(){}");
  assert.deepEqual(target.warnings, []);
  const before = plain(target.dump());
  await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(plain(target.dump()), before, "de novo por cima, nada se repete");
});

test("restaurar junta com o que já existe e não troca o mais novo pelo antigo", async () => {
  const source = await openWriting("p1"), { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  const target = openApp({ local: { "paperdash-markdown-documentos:p1": JSON.stringify({ docs: [doc("a", { content: "mais novo", updatedAt: 9 }), doc("meu")], folders: [], foldersV2Applied: true, activeDocId: "meu" }) }, latex: [tex("t1", "paper:p1", { name: "mais novo", updatedAt: 9 }), tex("meu", "paper:p1")] });
  await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.deepEqual(md(target, "p1").docs.map((d) => [d.id, d.content]), [["a", "mais novo"], ["meu", "texto meu"], ["b", "texto b"]]);
  assert.equal(md(target, "p1").activeDocId, "meu");
  assert.deepEqual(target.dump().latex.map((p) => p.name).sort(), ["antigo", "mais novo", "meu"]);
});

test("sem documento, o código solto do C/C++ vai no backup", async () => {
  const source = await openWriting(null), { payload, extras } = await source.ctx.buildPaperBackupPayload(null, { allowNoPaper: true });
  assert.ok(extras.includes("código C/C++"));
  const target = openApp();
  assert.ok((await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)))).includes("Código C/C++ restaurado"));
  assert.equal(JSON.parse(target.dump().local["paperdash-cpp-studio-standalone"]).code, "// solto");
});

test("importar um documento sobre um projeto em branco leva o texto e o código junto", async () => {
  const { ctx, DB, dump } = await openWriting("p1");
  await ctx.moveProjectContent("p1", "novo");
  assert.equal((await DB.getUserState("novo")).cpp_studio.code, "int main(){}");
  const after = dump();
  assert.deepEqual(after.latex.filter((p) => p.paper_ref === "paper:novo").map((p) => p.id), ["t1", "inicial"]);
  assert.equal(JSON.parse(after.local["paperdash-markdown-documentos:novo"]).docs.length, 3);
  assert.equal(after.latex.find((p) => p.id === "t2").paper_ref, "paper:p2");
});

test("documentos do Markdown no formato antigo mantêm a pasta", async () => {
  const old = { docs: [{ id: "v", title: "Velho.md", content: "x", folder: "Aulas", updatedAt: 2 }] };
  const source = openApp({ stores: { papers: [paper("p1")] }, local: { "paperdash-markdown-documentos:p1": JSON.stringify(old) } });
  source.APP.currentPaper = paper("p1");
  const { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  const folder = payload.markdown.folders.find((f) => f.id === payload.markdown.docs[0].parentId);
  assert.equal(folder.name, "Aulas");
});

test("falta de espaço não interrompe a restauração", async () => {
  const source = await openWriting("p1"), { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  const target = openApp(), store = target.ctx.localStorage, set = store.setItem;
  Object.defineProperty(target.ctx, "localStorage", { value: new Proxy(store, { get: (t, k) => (k === "setItem" ? (key, v) => { if (key.startsWith("paperdash-markdown")) throw new Error("QuotaExceededError"); set(key, v); } : t[k]) }) });
  const items = await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.ok(items.some((i) => /NÃO restaurados/.test(i)), items.join("; "));
  assert.equal(target.dump().stores.papers.length, 1);
});

/* ---- excluir um documento ---- */
test("excluir apaga as lousas e os projetos LaTeX do documento, e só os dele", async () => {
  const { ctx, dump, warnings } = await open("p1");
  for (const name of ["projects", "snapshots"]) ctx.indexedDB.stores.set(name, new Map());
  for (const project of writing().latex) ctx.indexedDB.stores.get("projects").set(project.id, project);
  await ctx.deleteProjectContent("p1");
  const after = dump();
  assert.deepEqual(after.stores.boards.map((b) => b.board_id), ["global-board", "paper:p2"]);
  assert.deepEqual(after.latex.map((p) => p.id).sort(), ["antigo", "t2"], "o projeto sem dono fica");
  assert.deepEqual(after.stores.papers.length, 2, "o documento em si quem apaga é a tela");
  assert.deepEqual(warnings, []);
});

test("o que estava aberto não volta depois de excluir", async () => {
  const { ctx, DB, APP, dump } = await open("p1"), log = [];
  // Como os módulos fazem: ao trocar de projeto, gravam o que está na memória
  const studio = (id, save) => { let live = true; ctx[ctx.PAPERDASH_MODULE_MANIFEST.modules.find((m) => m.id === id).global] = { async leaveProject() { log.push(`${id} ${APP.scopeId}`); if (live) await save(); }, enterProject() { live = false; } }; };
  studio("graficos", async () => DB.saveGraph({ graph_id: "g1", name: "Seno", paper_ref: "paper:p1" }));
  studio("model3d", async () => DB.saveModel3d(model("m1", "paper:p1")));
  ctx.vmBoard = board("paper:p1", "img_a");
  vm.runInContext("var BoardEditor = { board: vmBoard, pending: true, async flushBoardSave() { if (this.pending) { this.pending = false; await DB.saveBoard(this.board); } } }", ctx);
  await ctx.deleteProjectContent("p1");
  await ctx.loadPaperById("p2");
  const { stores } = dump();
  for (const [name, list] of Object.entries({ boards: stores.boards.map((b) => b.board_id), graphs: stores.graphs.map((g) => g.paper_ref), models3d: stores.models3d.map((m) => m.paper_ref) })) assert.ok(!list.some((ref) => ref.startsWith("paper:p1")), `${name}: ${list}`);
  assert.equal(log[0].split(" ")[1], "p1");
  assert.equal(APP.scopeId, "p2");
});

test("excluir um documento que não está aberto não fecha o que está", async () => {
  const { ctx, APP, dump } = await open("p1");
  let left = 0;
  ctx.GraficosStudio = { leaveProject() { left++; }, enterProject() { left++; } };
  await ctx.deleteProjectContent("p2");
  assert.deepEqual([left, APP.scopeId], [0, "p1"]);
  assert.deepEqual(dump().stores.boards.map((b) => b.board_id), ["global-board", "paper:p1", "paper:p1#b2"]);
});

test("o aviso diz o que vai junto", async () => {
  const app = await open("p1"), warn = async (id) => [...(await Promise.all((await app.ctx.ProjectContent.all()).map((p) => p.warning?.(id)))).filter(Boolean)];
  assert.deepEqual(await warn("p1"), ["2 lousas", "1 quadro", "1 circuito SPICE"]);
  assert.deepEqual(await warn("nenhum"), []);
  const latex = await openWriting("p1"), part = (await latex.ctx.ProjectContent.all()).find((p) => p.id === "latex");
  assert.equal(await part.warning("p1"), "1 projeto LaTeX", "sem o artigo de exemplo que ninguém mexeu");
});

/* ---- coleções que valem para todos os projetos ---- */
const SHAPES = "paperdash-lousa-formas", SUBFLOWS = "paperdash-lousa-subfluxos", SIMULATIONS = "paperdash-spice-simulacoes";
const shape = (id, extra) => ({ id, name: id, elements: { baseW: 10 }, createdAt: at, ...extra }), subflow = (id) => ({ id, name: id, innerNodes: [{ id: "n" }], savedAt: at });
const again = (value) => JSON.parse(JSON.stringify(value));
// As simulações como a janela do SPICE as grava, com os exemplos de fábrica
function simulations(change, time = Date.parse("2026-12-01T00:00:00.000Z")) {
  let raw = null, now = time;
  const ctx = { console, Math, JSON, localStorage: { getItem: () => raw, setItem: (k, v) => { raw = v; } }, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now++])); } static now() { return now++; } } };
  ctx.window = ctx;
  for (const file of ["spice-templates.js", "spice-examples-explorer.js"]) vm.runInNewContext(readFileSync(new URL(`../../js/modulos/spice/exemplos/${file}`, import.meta.url), "utf8"), ctx);
  ctx.SpiceExamplesExplorer.loadFS();
  now += 60000;
  change?.(ctx.SpiceExamplesExplorer, () => { now += 5000; });
  return raw;
}
const sims = (app) => JSON.parse(app.dump().local[SIMULATIONS]);
const factoryId = JSON.parse(simulations()).files[0].id;
const mySimulations = () => simulations((ex, wait) => {
  const outer = ex.createFolder(null, "Minhas"), inner = ex.createFolder(outer.id, "Filtro"); ex.createFolder(null, "Vazia"); wait();
  ex.saveFile({ name: "Meu RC", parentId: inner.id, netlist: "R1 a b 1k" }); wait();
  ex.renameItem("file", factoryId, "Exemplo mudado"); wait();
});
const openLibrary = (local, id = "p1") => {
  const app = openApp({ stores: { papers: [paper("p1")] }, local });
  if (id) app.APP.currentPaper = paper(id);
  return app;
};

for (const id of ["p1", null]) test(`formas, subfluxos e simulações vão e voltam: ${id ? "documento" : "sem documento"}`, async () => {
  const source = openLibrary({ [SHAPES]: JSON.stringify([shape("cs_1")]), [SUBFLOWS]: JSON.stringify([subflow("sf_1"), subflow("sf_2")]), [SIMULATIONS]: mySimulations() }, id);
  const { payload, extras } = await source.ctx.buildPaperBackupPayload(null, { allowNoPaper: true });
  assert.deepEqual([...payload.spice_simulations.files].map((f) => f.name).sort(), ["Exemplo mudado", "Meu RC"], "sem os exemplos que ninguém mexeu");
  for (const name of ["formas próprias", "subfluxos", "simulações salvas do SPICE"]) assert.ok(extras.join(", ").includes(name), name);
  const target = openApp(), items = await target.ctx.restoreBackupPayload(again(payload));
  assert.ok(items.includes("Coleção da Lousa restaurada: 1 forma própria e 2 subfluxos") && items.includes("2 simulação(ões) salva(s) do SPICE restaurada(s)"), items.join("; "));
  const { local } = target.dump(), fs = sims(target), folder = (name) => fs.folders.find((f) => f.name === name);
  assert.deepEqual(JSON.parse(local[SHAPES]), [shape("cs_1")]);
  assert.deepEqual(JSON.parse(local[SUBFLOWS]).map((s) => s.id), ["sf_1", "sf_2"]);
  assert.equal(fs.files.find((f) => f.name === "Meu RC").parentId, folder("Filtro").id);
  assert.equal(folder("Filtro").parentId, folder("Minhas").id);
  assert.ok(folder("Vazia") && fs.seededTemplateIds.includes(factoryId.slice(5)), "o SPICE não recria o exemplo alterado");
  assert.deepEqual([...source.warnings, ...target.warnings], []);
  const before = plain(target.dump());
  await target.ctx.restoreBackupPayload(again(payload));
  assert.deepEqual(plain(target.dump()), before, "de novo por cima, nada se repete");
});

test("restaurar as coleções junta com o que já existe e não troca o mais novo pelo antigo", async () => {
  const source = openLibrary({ [SHAPES]: JSON.stringify([shape("cs_1"), shape("cs_2")]), [SIMULATIONS]: mySimulations() });
  const { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  // Outro computador, aberto depois: o exemplo de fábrica de lá é mais recente, mas ninguém mexeu nele
  const later = simulations((ex) => ex.saveFile({ name: "Deste computador", netlist: "R2" }), Date.parse("2026-12-20T00:00:00.000Z"));
  const target = openApp({ local: { [SHAPES]: JSON.stringify([shape("cs_1", { name: "mais nova", updatedAt: "2026-05-05T00:00:00.000Z" }), shape("minha")]), [SIMULATIONS]: later } });
  await target.ctx.restoreBackupPayload(again(payload));
  assert.deepEqual(JSON.parse(target.dump().local[SHAPES]).map((s) => s.name), ["mais nova", "minha", "cs_2"]);
  const files = sims(target).files, before = JSON.parse(later).files.length;
  assert.equal(files.find((f) => f.id === factoryId).name, "Exemplo mudado");
  assert.ok(files.some((f) => f.name === "Deste computador") && files.length === before + 1);
  // Exemplo alterado lá depois do backup: fica o de lá
  const edited = openApp({ local: { [SIMULATIONS]: simulations((ex) => ex.renameItem("file", factoryId, "Mudado lá"), Date.parse("2026-12-20T00:00:00.000Z")) } });
  await edited.ctx.restoreBackupPayload(again(payload));
  assert.equal(sims(edited).files.find((f) => f.id === factoryId).name, "Mudado lá");
});

test("só exemplos de fábrica não contam como conteúdo, e um tutorial não leva as coleções de quem gravou", async () => {
  const fresh = openLibrary({ [SIMULATIONS]: simulations() }, null);
  assert.deepEqual([...(await fresh.ctx.buildPaperBackupPayload(null, { allowNoPaper: true })).extras], []);
  const app = openLibrary({ [SHAPES]: JSON.stringify([shape("cs_1")]), [SIMULATIONS]: mySimulations() });
  const { payload } = await app.ctx.buildPaperBackupPayload(null, { allowNoPaper: true, library: false });
  assert.ok(!payload.custom_shapes && !payload.spice_simulations);
});

test("falta de espaço nas coleções é avisada, e o que já existia fica", async () => {
  const source = openLibrary({ [SHAPES]: JSON.stringify([shape("cs_1")]), [SIMULATIONS]: mySimulations() }), { payload } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  const target = openApp({ local: { [SHAPES]: JSON.stringify([shape("minha")]) } }), store = target.ctx.localStorage;
  Object.defineProperty(target.ctx, "localStorage", { value: new Proxy(store, { get: (t, k) => (k === "setItem" ? (key, v) => { if ([SHAPES, SIMULATIONS].includes(key)) throw new Error("QuotaExceededError"); t.setItem(key, v); } : t[k]) }) });
  const items = await target.ctx.restoreBackupPayload(again(payload));
  assert.equal(items.filter((i) => /NÃO restaurada/.test(i)).length, 2, items.join("; "));
  assert.deepEqual(JSON.parse(target.dump().local[SHAPES]).map((s) => s.id), ["minha"]);
});

/* ---- modelos próprios do SPICE ---- */
const MODELS = "paperdash-spice-modelos";
// O gerenciador de verdade, sobre os dados de um app
function manager(raw, hour = 0) {
  let text = raw, now = Date.parse("2026-12-01T00:00:00.000Z") + hour * 3600000;
  const ctx = { console, localStorage: { getItem: () => text, setItem: (k, v) => { text = v; } }, Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now += 1000])); } static now() { return now += 1000; } } };
  ctx.window = ctx;
  for (const file of ["spice-utils.js", "esquematico/spice-symbols.js", "modelos/spice-digital-models.js", "modelos/spice-models-explorer.js"]) vm.runInNewContext(readFileSync(new URL(`../../js/modulos/spice/${file}`, import.meta.url), "utf8"), ctx);
  ctx.SpiceModelsExplorer.loadTree();
  return { ex: ctx.SpiceModelsExplorer, symbols: ctx.SpiceSymbols, raw: () => text, items: () => [...ctx.SpiceModelsExplorer.loadTree().items] };
}
const named = (items, name, type = "model_code") => items.filter((i) => i.type === type && i.name === name);
const digital = manager(null).items().find((i) => i.lib && i.type === "model_code").name;
function myModels(hour) {
  const m = manager(null, hour), folder = m.ex.createFolder("fld_code_analogico", "Meus");
  m.ex.createModelCode(folder.id, { name: "MEU_AMP", code: ".subckt MEU_AMP IN OUT\nR1 IN OUT 2k\n.ends MEU_AMP\n" });
  m.ex.createModelDesign("fld_des_analogico", { name: "MEU_AMP" });
  m.ex.updateModelCode("mdl_resistor", { code: "* mudei\n.model RESISTOR R()\n" });
  m.ex.updateModelDesign(named(m.items(), digital, "model_design")[0].id, { shapes: [{ kind: "rect", x: 0, y: 0, w: 9, h: 9 }] });
  return m;
}
const modelsBackup = async () => {
  const source = openLibrary({ [MODELS]: myModels().raw() }), { payload, extras } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  assert.ok(extras.join(", ").includes("modelos do SPICE"));
  assert.deepEqual(source.warnings, []);
  return again(payload);
};
const duplicated = (items) => { const seen = new Set(); return items.filter((i) => i.type !== "folder").filter((i) => { const k = i.type + i.name.toLowerCase(), had = seen.has(k); seen.add(k); return had; }).map((i) => i.name); };

test("modelos próprios vão e voltam, sem os de fábrica, num app em que o SPICE nunca abriu", async () => {
  const payload = await modelsBackup(), sent = payload.spice_models.items;
  assert.deepEqual(sent.filter((i) => i.type !== "folder").map((i) => i.name).sort(), ["MEU_AMP", "MEU_AMP", "RESISTOR", digital].sort());
  assert.ok(JSON.stringify(sent).length < 6000 && !sent.some((i) => i.svgBody));
  const target = openApp(), message = await target.ctx.restoreBackupPayload(again(payload));
  assert.ok(message.includes("3 modelo(s) próprio(s) do SPICE restaurado(s)"), message.join("; "));
  assert.deepEqual(target.warnings, []);
  const before = plain(target.dump());
  await target.ctx.restoreBackupPayload(again(payload));
  assert.deepEqual(plain(target.dump()), before, "de novo por cima, nada se repete");
  // Ao abrir, o gerenciador põe os de fábrica em volta
  const opened = manager(target.dump().local[MODELS]), items = opened.items(), fresh = manager(null).items();
  assert.equal(items.length, fresh.length + 3, "a pasta e o MEU_AMP a mais");
  assert.deepEqual(duplicated(items), []);
  assert.match(items.find((i) => i.id === "mdl_resistor").code, /mudei/);
  assert.equal(named(items, digital, "model_design")[0].shapes.length, 1);
  assert.ok(named(items, digital)[0].code, "o código de fábrica do par continua");
  assert.equal(items.find((i) => i.id === named(items, "MEU_AMP")[0].parentId).name, "Meus");
  assert.ok(!JSON.parse(opened.raw()).partial);
  // O circuito acha o modelo e o desenho pelo nome
  assert.equal(opened.ex.resolveModelBindings(items).byCodeId.get(named(items, "MEU_AMP")[0].id).status, "linked");
  opened.ex.syncSymbols();
  assert.ok(opened.symbols.listCustomSymbols().some((s) => s.label === "MEU_AMP" && s.svgBody));
});

test("restaurar modelos junta com os que já existem", async () => {
  const payload = await modelsBackup();
  // Aberto depois, com um modelo de lá, outro MEU_AMP mais novo e o resistor de fábrica
  const later = manager(null, 48);
  later.ex.createModelCode(null, { name: "DE_LA", code: ".model DE_LA D()" });
  later.ex.createModelCode(null, { name: "meu_amp", code: "* mais novo" });
  const target = openApp({ local: { [MODELS]: later.raw() } });
  await target.ctx.restoreBackupPayload(again(payload));
  const items = manager(target.dump().local[MODELS], 72).items();
  assert.equal(named(items, "DE_LA").length, 1);
  assert.equal(named(items, "meu_amp")[0].code, "* mais novo");
  assert.match(items.find((i) => i.id === "mdl_resistor").code, /mudei/, "o de fábrica de lá não vale como mais novo");
  assert.deepEqual(duplicated(items), []);
  // Um mais antigo, com outro id, é atualizado no lugar
  const older = manager(null, -48), rec = older.ex.createModelCode(null, { name: "MEU_AMP", code: "* antigo" });
  const other = openApp({ local: { [MODELS]: older.raw() } });
  await other.ctx.restoreBackupPayload(again(payload));
  const updated = named(manager(other.dump().local[MODELS]).items(), "MEU_AMP");
  assert.deepEqual(updated.map((i) => [i.id, /2k/.test(i.code)]), [[rec.id, true]]);
});

test("modelos que só estão no banco também contam, e os de fábrica sozinhos não", async () => {
  const row = (raw) => ({ spice_models: [{ model_id: "__spice_models_tree_v1__", content: raw }] });
  const source = openApp({ stores: row(myModels().raw()) }), { payload } = await source.ctx.buildPaperBackupPayload(null, { allowNoPaper: true });
  assert.ok(payload.spice_models.items.some((i) => i.name === "MEU_AMP"));
  const fresh = openApp({ local: { [MODELS]: manager(null).raw() } });
  assert.deepEqual([...(await fresh.ctx.buildPaperBackupPayload(null, { allowNoPaper: true })).extras], []);
  const target = openApp({ stores: row(manager(null).raw()) });
  await target.ctx.restoreBackupPayload(again(payload));
  const { local, stores } = target.dump();
  assert.equal(stores.spice_models[0].content, local[MODELS], "o banco e o localStorage ficam iguais");
  assert.ok(!JSON.parse(local[MODELS]).partial);
});

test.after(() => { if (record) writeFileSync(FILE, JSON.stringify(expected, null, 1) + "\n"); });

test("as marcações e áreas de todos os PDFs vão e voltam, e as mais novas daqui não são apagadas", async () => {
  const area = { id: "ar", kind: "area", name: "Circuito", page: 1, x: 0, y: 0, w: 0.5, h: 0.5 };
  const { ctx, APP, DB } = await open("p1");
  await DB.savePdfAnnotations({ pdf_key: "b.pdf::20", updatedAt: at, items: [area] });
  await DB.savePdfAnnotations({ pdf_key: "vazio.pdf::1", updatedAt: at, items: [] });
  const { payload } = await ctx.buildPaperBackupPayload(APP.currentPaper);
  assert.deepEqual(plain(payload.pdf_annotations.map((r) => [r.pdf_key, r.items.length])), [["a.pdf::10", 1], ["b.pdf::20", 1]]);

  const saved = JSON.stringify(payload), marks = async (app) => plain((await app.DB.getPdfAnnotations("b.pdf::20")).items);
  const empty = openApp();
  await empty.ctx.restoreBackupPayload(JSON.parse(saved));
  assert.deepEqual(await marks(empty), plain([area]), "em outro aparelho, a área volta inteira");
  for (const [when, kept] of [["2027-01-01T00:00:00.000Z", "daqui"], ["2025-01-01T00:00:00.000Z", "ar"]]) {
    const other = openApp();
    await other.DB.savePdfAnnotations({ pdf_key: "b.pdf::20", updatedAt: when, items: [{ id: "daqui" }] });
    await other.ctx.restoreBackupPayload(JSON.parse(saved));
    assert.equal((await marks(other))[0].id, kept);
  }
});

test("músicas no backup global: links, pastas e ordem vão e voltam sem arquivos de áudio", async () => {
  const ytVideo = { track_id: "yt_v1", kind: "yt-video", name: "Lo-fi", videoId: "abc123", playlistId: null, url: "https://youtu.be/abc123", mime: "video/youtube", size: 0, added_at: at };
  const ytList = { track_id: "yt_p1", kind: "yt-playlist", name: "Estudo", videoId: null, playlistId: "PL999", url: "https://www.youtube.com/playlist?list=PL999", mime: "video/youtube", size: 0, added_at: at };
  const localAudio = { track_id: "trk_loc1", kind: "local", name: "Musica local", mime: "audio/mpeg", size: 12345, blob: new Blob(["abc"], { type: "audio/mpeg" }), added_at: at };
  const folders = [{ id: "mf1", name: "Foco", parentId: null }, { id: "mf2", name: "Instrumentais", parentId: "mf1" }];
  const where = { yt_v1: "mf2", yt_p1: "mf1", trk_loc1: "mf1" };
  const order = ["yt_p1", "trk_loc1", "yt_v1"];

  const source = openApp({
    stores: { papers: [paper("p1")], audio_tracks: [ytVideo, ytList, localAudio] },
    local: {
      "paperdash-musica-files": JSON.stringify({ folders, where }),
      "paperdash-musica-order": JSON.stringify(order)
    }
  });
  source.APP.currentPaper = paper("p1");

  // Com library: false, as músicas não entram
  const withoutLib = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper, { library: false });
  assert.equal(withoutLib.payload.music, undefined);

  // No backup global, entram somente links, pastas e ordem (nenhum áudio local)
  const { payload, extras } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  assert.ok(extras.includes("músicas"));
  assert.deepEqual(plain(payload.music), plain({
    links: [ytVideo, ytList],
    folders,
    where: { yt_v1: "mf2", yt_p1: "mf1" },
    order: ["yt_p1", "yt_v1"]
  }));

  // Restaura em um app vazio e garante idempotência
  const target = openApp();
  const items = await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.ok(items.includes("2 link(s) de música restaurado(s)"), items.join("; "));
  assert.deepEqual(plain(target.dump().stores.audio_tracks), plain([ytList, ytVideo]));
  assert.deepEqual(plain(JSON.parse(target.dump().local["paperdash-musica-files"])), plain({ folders, where: { yt_v1: "mf2", yt_p1: "mf1" } }));
  assert.deepEqual(JSON.parse(target.dump().local["paperdash-musica-order"]), ["yt_p1", "yt_v1"]);

  const before = plain(target.dump());
  const second = await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.ok(!second.some((m) => /música/i.test(m)), second.join("; "));
  assert.deepEqual(plain(target.dump()), before);

  // Mescla com dados já existentes, preservando faixa local, pasta e ordem anteriores
  const localOther = { track_id: "trk_aqui", kind: "local", name: "Aqui", mime: "audio/mpeg", size: 50, added_at: at };
  const merged = openApp({
    stores: { audio_tracks: [localOther] },
    local: {
      "paperdash-musica-files": JSON.stringify({ folders: [{ id: "mf_aqui", name: "Minhas", parentId: null }], where: { trk_aqui: "mf_aqui" } }),
      "paperdash-musica-order": JSON.stringify(["trk_aqui"])
    }
  });
  await merged.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  const mergedDump = merged.dump();
  assert.deepEqual(mergedDump.stores.audio_tracks.map((t) => t.track_id), ["trk_aqui", "yt_p1", "yt_v1"]);
  const mergedFiles = JSON.parse(mergedDump.local["paperdash-musica-files"]);
  assert.deepEqual(mergedFiles.folders.map((f) => f.id), ["mf_aqui", "mf1", "mf2"]);
  assert.equal(mergedFiles.where.trk_aqui, "mf_aqui");
  assert.equal(mergedFiles.where.yt_v1, "mf2");
  assert.equal(mergedFiles.where.yt_p1, "mf1");
  assert.deepEqual(JSON.parse(mergedDump.local["paperdash-musica-order"]), ["trk_aqui", "yt_p1", "yt_v1"]);
});

test("configurações gerais, preferências dos módulos e menus do botão direito vão e voltam no backup global", async () => {
  const local = {
    "paperdash-theme": "dark",
    "paperdash-show-header-gdrive": "1",
    "paperdash-voz-mode": "comando",
    "paperdash-backup-inspector": "1",
    "paperdash-lousa-prefs": JSON.stringify({ grid: true }),
    "paperdash-latex-prefs": JSON.stringify({ fontSize: 14 }),
    "paperdash-model3d-snap": "0.5",
    "paperdash-musica-prefs": JSON.stringify({ volume: 0.6 }),
    "paperdash-lousa-menu-circular": JSON.stringify(["pen", "eraser"]),
    "paperdash-pdf-menu-circular": JSON.stringify(["hl"]),
    "paperdash-model3d-radial-menu": JSON.stringify(["box"]),
    // Não podem entrar aqui:
    "paperdash-gdrive-client-id": "segredo-nao-exportar",
    "paperdash-last-tab": "lousa",
    "paperdash-conversao": "{}",
    "paperdash-model3d-last:p1": "m1",
    "paperdash-lousa-formas": JSON.stringify([{ id: "f1" }])
  };

  const source = openApp({ stores: { papers: [paper("p1")] }, local });
  source.APP.currentPaper = paper("p1");

  // Com library: false, nada disso entra
  const withoutLib = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper, { library: false });
  assert.equal(withoutLib.payload.app_settings, undefined);
  assert.equal(withoutLib.payload.module_settings, undefined);
  assert.equal(withoutLib.payload.radial_menus, undefined);

  const { payload, extras } = await source.ctx.buildPaperBackupPayload(source.APP.currentPaper);
  const extrasText = extras.join(", ");
  for (const label of ["configurações gerais", "configurações dos módulos", "menus do botão direito"]) {
    assert.ok(extrasText.includes(label), extrasText);
  }
  assert.deepEqual(Object.keys(payload.app_settings).sort(), [
    "paperdash-backup-inspector",
    "paperdash-show-header-gdrive",
    "paperdash-theme",
    "paperdash-voz-mode"
  ]);
  assert.deepEqual(Object.keys(payload.module_settings).sort(), [
    "paperdash-latex-prefs",
    "paperdash-lousa-prefs",
    "paperdash-model3d-snap",
    "paperdash-musica-prefs"
  ]);
  assert.deepEqual(Object.keys(payload.radial_menus).sort(), [
    "paperdash-lousa-menu-circular",
    "paperdash-model3d-radial-menu",
    "paperdash-pdf-menu-circular"
  ]);

  // Injeta chaves proibidas para garantir que restore ignora
  const tampered = JSON.parse(JSON.stringify(payload));
  tampered.app_settings["paperdash-gdrive-client-id"] = "malicioso";
  tampered.module_settings["paperdash-model3d-last:p1"] = "invadido";
  tampered.radial_menus["chave-desconhecida"] = "x";

  const target = openApp();
  const items = await target.ctx.restoreBackupPayload(tampered);
  assert.ok(items.includes("Configurações gerais restauradas"), items.join("; "));
  assert.ok(items.includes("Configurações dos módulos restauradas"), items.join("; "));
  assert.ok(items.includes("Menus do botão direito restaurados"), items.join("; "));
  const dumped = target.dump().local;
  assert.equal(dumped["paperdash-theme"], "dark");
  assert.equal(dumped["paperdash-latex-prefs"], JSON.stringify({ fontSize: 14 }));
  assert.equal(dumped["paperdash-lousa-menu-circular"], JSON.stringify(["pen", "eraser"]));
  assert.equal(dumped["paperdash-gdrive-client-id"], undefined);
  assert.equal(dumped["paperdash-model3d-last:p1"], undefined);
  assert.equal(dumped["chave-desconhecida"], undefined);

  // Idempotência: restaurar de novo não repete nem gera mensagens de alteração
  const second = await target.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)));
  assert.ok(!second.some((m) => /Configurações|Menus do botão direito/.test(m)), second.join("; "));
});
