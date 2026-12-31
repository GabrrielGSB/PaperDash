// Documento vinculado a um arquivo: o que fazer quando o app, o arquivo ou os dois mudaram.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const window = { MarkdownStudioBase: {} };
vm.runInNewContext(fs.readFileSync(new URL("../../js/modulos/markdown/markdown-vinculo.js", import.meta.url), "utf8"), { window });
const decide = (content, file, base, auto = true) => window.MarkdownStudioBase.decideLink({ content, file, base, auto }, (text) => `#${text}`);

test("conteúdos iguais só registram a leitura, sem perguntar", () => {
  assert.equal(decide("b", "b", "#a"), "igual");
});

test("só o arquivo mudou: atualiza, ou só avisa com o automático desligado", () => {
  assert.equal(decide("a", "b", "#a"), "aplicar");
  assert.equal(decide("a", "b", "#a", false), "ha-nova");
});

test("só o app mudou: a edição fica", () => {
  assert.equal(decide("b", "a", "#a"), "editado");
});

test("os dois mudaram: conflito, nunca apaga sozinho", () => {
  assert.equal(decide("b", "c", "#a"), "conflito");
  assert.equal(decide("b", "c", undefined), "conflito");
});
