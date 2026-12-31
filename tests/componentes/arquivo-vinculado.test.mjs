// Arquivo vinculado: o que a leitura responde em cada situação. O computador é de mentira, e sem IndexedDB.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function load(picker) {
  const window = { showOpenFilePicker: picker };
  vm.runInNewContext(readFileSync(new URL("../../js/componentes/arquivo-vinculado.js", import.meta.url), "utf8"), { window, console: { warn() {} } });
  return window.LinkedFile;
}
const fail = (name) => { const err = new Error(name); err.name = name; throw err; };
const handle = (over = {}) => ({ kind: "file", name: "a.md", queryPermission: async () => "granted", getFile: async () => ({ name: "a.md", lastModified: 5, size: 9, text: async () => "\uFEFFum\r\ndois" }), ...over });

test("lê sem a marca do começo e com fim de linha único", async () => {
  const files = load(async () => [handle()]);
  const picked = await files.pick();
  assert.equal(picked.name, "a.md");
  const read = await files.read(picked.id);
  assert.equal(read.status, "ok");
  assert.equal(read.text, "um\ndois");
  assert.equal(read.lastModified, 5);
});

test("sem permissão, arquivo movido e vínculo desconhecido", async () => {
  for (const [over, status] of [[{ queryPermission: async () => "prompt" }, "permissao"], [{ getFile: async () => fail("NotFoundError") }, "sumiu"], [{ getFile: async () => fail("Outro") }, "erro"]]) {
    const files = load(async () => [handle(over)]);
    assert.equal((await files.read((await files.pick()).id)).status, status);
  }
  const files = load(async () => [handle()]);
  const { id } = await files.pick();
  await files.unlink(id);
  assert.equal((await files.read(id)).status, "sem-vinculo");
});

test("desistir da escolha não é erro, e a marca muda com o texto", async () => {
  const files = load(async () => fail("AbortError"));
  assert.equal(await files.pick(), null);
  assert.equal((await files.pickMany()).length, 0);
  assert.equal(files.hash("abc"), files.hash("abc"));
  assert.notEqual(files.hash("abc"), files.hash("abd"));
});
