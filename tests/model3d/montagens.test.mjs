// Montagens: criar, ligar, tirar, atualizar sozinho e continuar ligado depois de importar. Sem navegador e sem o motor
// node tests/model3d/montagens.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = (path) => readFileSync(new URL(`../../js/${path}`, import.meta.url), "utf8");
const plain = (v) => JSON.parse(JSON.stringify(v));

// Um estúdio com o que as montagens usam; o motor e a tela ficam de fora
function openStudio() {
  let next = 0;
  const toasts = [], saved = new Map(), timers = [];
  const studio = {
    models: [], images: [], selection: [], toasts, uid: (prefix) => `${prefix}_${++next}`, isFlat: (f) => f.type === "sketch",
    newModel(name) { return { model_id: this.uid("m"), name, units: "mm", features: [] }; },
    freeName(name) { let n = name; for (let i = 2; this.models.some((m) => m.name === n); i++) n = `${name} ${i}`; return n; },
    persist() {}, saveImages() {}, imageUrl: async () => null,
    openModel(id) { this.model = this.models.find((m) => m.model_id === id); },
    deleteModel(id) { this.models = this.models.filter((m) => m.model_id !== id); },
    // Como no app: a mudança vale e o passo é anotado
    change(mutate) { (this.steps ||= []).push(this.stepNote?.label); mutate(this.model.features); },
    refresh() {},
    componentOf(source, op = "group") {
      return { id: this.uid("f"), type: "group", params: { op }, position: [0, 0, 0], rotation: [0, 0, 0], visible: true, children: plain(source.features).map((f) => ({ ...f, id: this.uid("f") })) };
    },
  };
  const context = {
    console, structuredClone, btoa, atob, Uint8Array, Float32Array, ArrayBuffer,
    setTimeout: (run) => { timers.push(run); return timers.length; }, clearTimeout() {},
    localStorage: { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, String(v)) },
    showToast: (text) => toasts.push(text), escapeHtml: String, DB: { available: false },
    Model3DStudio: studio, Model3DFiles: { folders: [], saveFolders() {} }, addEventListener() {},
  };
  context.window = context;
  vm.createContext(context);
  for (const file of ["base/backup.js", "modulos/model3d/montagem/assembly.js", "modulos/model3d/montagem/montagens.js", "modulos/model3d/montagem/montagens-tela.js", "modulos/model3d/pecas/tools.js"]) vm.runInContext(code(file), context);
  // tools.js completa o estúdio com o que é dele; o isFlat de mentira continua valendo
  studio.isFlat = (f) => f.type === "sketch";
  // Os de verdade: excluir um modelo e o Desfazer
  vm.runInContext(code("modulos/model3d/studio-models.js"), context);
  const pick = (file, name) => { const text = code(file), at = text.search(new RegExp(`^  ${name}\\(`, "m")); return text.slice(at, text.indexOf("\n  },", at) + 5); };
  vm.runInContext(`Object.assign(Model3DStudio, { ${pick("modulos/model3d/model3d-studio.js", "step")} })`, context);
  Object.assign(context.DB, { deleteModel3d: async () => {} });
  Object.assign(studio, { saveTimers: {}, save() {}, resetHistory() {}, openModel(id) { this.model = this.models.find((m) => m.model_id === id); }, call: async () => ({ vertices: [-5, 0, 0, 5, 0, 0] }) });
  return { studio, folders: context.Model3DFiles.folders, run: () => timers.splice(0).forEach((t) => t()) };
}

const box = (x = 10) => ({ id: "c", type: "box", name: "Caixa", params: { x, y: 10, z: 10 }, position: [0, 0, 0], rotation: [0, 0, 0], visible: true });
const draft = { title: "Robô", folders: [{ id: "a", name: "Braços", parentId: null }, { id: "b", name: "Mão", parentId: "a" }], files: [{ name: "Base", folderId: null }, { name: "Dedo", folderId: "b" }] };

// Uma montagem com a primeira subpeça modelada e trazida para o principal, que fica aberto
function built() {
  const env = openStudio(), { studio } = env;
  const id = studio.createAssembly(draft), main = studio.models.find((m) => m.model_id === id);
  const [part, other] = studio.partsOf(main.model_id);
  part.features = [box()];
  studio.model = main;
  const group = studio.componentOf(part, "component");
  group.source = studio.sourceMark(part, group);
  group.position = [50, 0, 0];
  main.features.push(group);
  return { ...env, main, part, other, group };
}

test("criar faz a pasta, as subpastas, o principal e as subpeças vazias", () => {
  const { studio, folders } = openStudio();
  const id = studio.createAssembly(draft), main = studio.models.find((m) => m.model_id === id);
  const path = (folderId) => { const out = []; for (let f = folders.find((i) => i.id === folderId); f; f = folders.find((i) => i.id === f.parentId)) out.unshift(f.name); return out.join("/"); };
  assert.ok(main.assembly);
  assert.equal(path(main.folder_id), "Robô");
  assert.deepEqual(plain(studio.partsOf(id).map((m) => [m.name, path(m.folder_id), m.features.length])), [["Base", "Robô", 0], ["Dedo", "Robô/Braços/Mão", 0]]);
  assert.deepEqual(plain(studio.assemblyProgress(main)), { total: 2, modeled: 0, changed: 0 });
  assert.equal(studio.createAssembly({ title: "  " }), null);
});

test("renomear e mover não desfazem a ligação", () => {
  const { studio, main, part } = built();
  part.name = "Outro nome";
  part.folder_id = null;
  assert.equal(studio.parentOf(part), main);
  assert.equal(studio.usesOf(main, part.model_id).length, 1);
});

test("subpeça que mudou atualiza sozinha, no mesmo lugar, e o aviso se desliga", () => {
  const { studio, main, part, group, run } = built();
  assert.equal(studio.assemblyProgress(main).changed, 0);
  part.features = [box(30)];
  assert.equal(studio.assemblyProgress(main).changed, 1);
  studio.checkLinked();
  run();
  assert.equal(group.children[0].params.x, 30);
  assert.deepEqual(plain(group.position), [50, 0, 0]);
  assert.equal(studio.toasts.length, 1);
  assert.match(studio.toasts[0], /Base/);
  studio.toggleAssemblyNotice();
  part.features = [box(40)];
  studio.linkedChecked = null;
  studio.checkLinked();
  run();
  assert.equal(group.children[0].params.x, 40);
  assert.equal(studio.toasts.length, 1, "sem aviso");
});

test("no meio de um esboço a atualização espera", () => {
  const { studio, part, group, run } = built();
  part.features = [box(30)];
  studio.sketch = {};
  studio.checkLinked();
  run();
  assert.equal(group.children[0].params.x, 10);
  studio.sketch = null;
  studio.checkLinked();
  run();
  assert.equal(group.children[0].params.x, 30);
});

test("tirar desliga e guarda o arquivo; apagar é só quando pedido; as cópias ficam", () => {
  const kept = built();
  kept.studio.detachPart(kept.part.model_id, false);
  assert.ok(kept.studio.models.includes(kept.part));
  assert.equal(kept.part.partOf, undefined);
  assert.equal(kept.group.source, undefined);
  assert.equal(kept.main.features.length, 1);
  const erased = built();
  erased.studio.detachPart(erased.part.model_id, true);
  assert.ok(!erased.studio.models.some((m) => m.model_id === erased.part.model_id));
  assert.equal(erased.main.features.length, 1);
});

test("adicionar um modelo que já existia", () => {
  const { studio, main, other } = built();
  const loose = studio.newModel("Solto");
  studio.models.push(loose);
  assert.equal(studio.addExistingPart(loose.model_id, main.model_id), "ok");
  assert.equal(loose.folder_id, main.folder_id);
  const second = studio.createAssembly({ title: "Carro" });
  assert.equal(studio.addExistingPart(other.model_id, second), "other");
  assert.equal(studio.addExistingPart(main.model_id, second), "no");
});

test("principal excluído: a subpeça vira um modelo comum", () => {
  const { studio, main, part } = built();
  studio.deleteModel(main.model_id);
  assert.equal(studio.parentOf(part), null);
});

test("importar um backup mantém as ligações com os identificadores novos", async () => {
  const from = built();
  const data = { type: "backup", model3d: { models: plain(from.studio.models), folders: plain(from.folders) } };
  const to = openStudio();
  to.studio.uid("x"); // outro aparelho: os identificadores não coincidem
  await to.studio.importModelJSON({ name: "backup.json", text: async () => JSON.stringify(data) });
  const main = to.studio.assemblies()[0], parts = to.studio.partsOf(main.model_id);
  assert.notEqual(main.model_id, from.main.model_id);
  assert.equal(parts.length, 2);
  assert.equal(to.studio.usesOf(main, parts[0].model_id).length, 1);
  assert.equal(to.studio.assemblyProgress(main).changed, 0);
  assert.equal(to.studio.model, main, "abre o principal");
  // Uma subpeça importada sozinha entra como modelo comum
  const alone = openStudio();
  await alone.studio.importModelJSON({ name: "Base.json", text: async () => JSON.stringify({ type: "paperdash-model3d", model: plain(from.part) }) });
  assert.equal(alone.studio.models[0].partOf, undefined);
});

// Os defeitos achados pelo TESTER, um a um
const notices = (env) => env.studio.toasts.splice(0);

test("peça ligada a um modelo que não é subpeça continua avisando na montagem", () => {
  const env = built(), { studio, main, run } = env, loose = studio.newModel("Solto");
  loose.features = [box()];
  studio.models.push(loose);
  const copy = studio.componentOf(loose, "component");
  copy.source = studio.sourceMark(loose, copy);
  main.features.push(copy);
  loose.features = [box(50)];
  studio.linkedChecked = null;
  studio.checkLinked();
  run();
  assert.match(notices(env)[0], /Solto|mudou/);
});

test("importar só o principal, no mesmo aparelho, dá um modelo comum", async () => {
  const { studio, main } = built();
  await studio.importModelJSON({ name: "r.json", text: async () => JSON.stringify({ type: "paperdash-model3d", model: plain(main) }) });
  assert.notEqual(studio.model, main);
  assert.equal(studio.model.assembly, undefined);
});

test("dois cliques em Trazer não empilham duas cópias no mesmo lugar", async () => {
  const { studio, main, part } = built();
  main.features = [];
  await Promise.all([studio.bringParts([part.model_id]), studio.bringParts([part.model_id])]);
  await studio.bringParts([part.model_id]);
  assert.equal(main.features.length, 2);
  assert.notEqual(main.features[0].position[0], main.features[1].position[0]);
});

test("rascunho: nomes novos não se repetem, nem os de subpeça tirada voltam", () => {
  const { studio } = openStudio();
  studio.renderAssemblies = () => {};
  studio.asmWin = { form: { title: "Robô", count: 3 }, draft: null, picked: new Set(), view: "name" };
  studio.startDraft();
  const win = studio.asmWin, names = () => win.draft.files.map((f) => f.name);
  studio.draftRemove([`file:${win.draft.files[0].id}`]);
  studio.draftAdd(false);
  studio.draftAdd(true);
  studio.draftAdd(true);
  assert.equal(studio.draftProblem(), null);
  studio.draftRemove([`file:${win.draft.files.at(-1).id}`]);
  studio.backToName();
  studio.startDraft();
  assert.deepEqual(plain(names()), ["Subpeça 2", "Subpeça 3"]);
});

test("rascunho: concluir no meio de um nome usa o nome digitado", () => {
  const { studio } = openStudio();
  studio.renderAssemblies = () => {};
  studio.asmWin = { form: { title: "Robô", count: 1 }, draft: null, picked: new Set(), view: "name" };
  studio.startDraft();
  const win = studio.asmWin;
  win.renaming = `file:${win.draft.files[0].id}`;
  win.el = { querySelector: () => ({ value: "Garra" }) };
  studio.finishAssembly();
  assert.equal(win.draft.files[0].name, "Garra");
});

test("excluir pelo gerenciador deixa as cópias sem vínculo, não com vínculo quebrado", () => {
  const { studio, main, part, group } = built();
  studio.deleteModel(part.model_id);
  assert.equal(group.source, undefined);
  assert.equal(main.features.length, 1);
});

test("Desfazer o tirar devolve a subpeça, e Refazer tira de novo", () => {
  const { studio, main, part } = built();
  // Como no app: o estado de antes fica guardado para o Desfazer
  const undo = [], redo = [];
  studio.change = function (mutate) { undo.push(JSON.stringify([this.model.features, []])); mutate(this.model.features); };
  studio.detachPart(part.model_id, false);
  assert.equal(studio.parentOf(part), null);
  studio.step(undo, redo);
  assert.equal(studio.parentOf(part), main);
  studio.step(redo, undo);
  assert.equal(studio.parentOf(part), null);
});

test("a montagem não entra na própria subpeça", () => {
  const { studio, main, part } = built();
  studio.model = part;
  assert.equal(studio.canInsert(main), false);
  // Um arquivo antigo que já tenha o círculo não cresce a cada atualização
  const inside = studio.componentOf(main, "component");
  inside.source = studio.sourceMark(main, inside);
  part.features.push(inside);
  studio.model = main;
  assert.equal(studio.sourceState(main.features[0]), "loop");
});
