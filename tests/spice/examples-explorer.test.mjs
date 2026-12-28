import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Explorer = require("../../js/modulos/spice/exemplos/spice-examples-explorer.js");

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test("SpiceExamplesExplorer faz seed de pastas por categoria e arquivos SIMU", () => {
  globalThis.localStorage = makeMemoryStorage();
  const fs = Explorer.loadFS();
  assert.ok(fs.folders.length >= 4, "esperava pastas das categorias dos templates");
  assert.ok(fs.files.length >= 7, "esperava arquivos dos templates");
  assert.ok(fs.folders.some(f => f.name === "Potência" && f.parentId === null));
  assert.ok(fs.files.every(fl => fl.parentId !== null));
});

test("SpiceExamplesExplorer permite criar subpastas, mover itens e bloqueia ciclos", () => {
  globalThis.localStorage = makeMemoryStorage();
  const p1 = Explorer.createFolder(null, "Meus Circuitos");
  const p2 = Explorer.createFolder(p1.id, "Subpasta");
  assert.equal(p2.parentId, p1.id);

  // Não pode mover pasta para dentro de si mesma ou de um descendente
  assert.equal(Explorer.moveItem("folder", p1.id, p1.id), false);
  assert.equal(Explorer.moveItem("folder", p1.id, p2.id), false);

  const f = Explorer.saveFile({
    parentId: null,
    name: "Teste RC",
    schematic: { components: [{ id: "R1", kind: "resistor", x: 0, y: 0, value: "1k" }], wires: [] },
    netlist: "R1 a b 1k\n.op\n.end"
  });
  assert.equal(Explorer.moveItem("file", f.id, p2.id), true);

  const afterMove = Explorer.loadFS();
  assert.equal(afterMove.files.find(x => x.id === f.id)?.parentId, p2.id);

  // Renomear arquivo e pasta
  assert.equal(Explorer.renameItem("file", f.id, "Teste RC Renomeado"), true);
  assert.equal(Explorer.renameItem("folder", p2.id, "Fontes DC"), true);
  const afterRename = Explorer.loadFS();
  assert.equal(afterRename.files.find(x => x.id === f.id)?.name, "Teste RC Renomeado");
  assert.equal(afterRename.folders.find(x => x.id === p2.id)?.name, "Fontes DC");

  // Excluir pasta pai remove subpasta e arquivo dentro dela
  assert.equal(Explorer.deleteItem("folder", p1.id), true);
  const afterDel = Explorer.loadFS();
  assert.equal(afterDel.folders.some(x => x.id === p1.id || x.id === p2.id), false);
  assert.equal(afterDel.files.some(x => x.id === f.id), false);
});

test("SpiceExamplesExplorer saveExampleToRoot salva fora de qualquer pasta com nome informado", () => {
  globalThis.localStorage = makeMemoryStorage();
  const saved = Explorer.saveExampleToRoot({
    name: "Meu Filtro",
    schematic: { components: [], wires: [] },
    netlist: "* Meu Filtro\n.op\n.end"
  });
  assert.equal(saved.parentId, null);
  assert.equal(saved.name, "Meu Filtro");

  // Salvar novamente com mesmo nome na raiz atualiza em vez de duplicar
  const updated = Explorer.saveExampleToRoot({
    name: "Meu Filtro",
    schematic: { components: [{ id: "R1", kind: "resistor", x: 0, y: 0, value: "2k" }], wires: [] },
    netlist: "* Meu Filtro\nR1 a b 2k\n.op\n.end"
  });
  assert.equal(updated.id, saved.id);
  assert.equal(updated.parentId, null);
  assert.equal(updated.schematic.components.length, 1);
});
