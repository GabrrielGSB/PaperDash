// Os textos já transformados em HTML ficam guardados por tamanho (js/base/texto.js): muitos curtos são aproveitados, e um texto
// longo sendo escrito não enche a memória.
// node tests/base/textos-prontos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { openApp } from "./app.mjs";

function abrir() {
  const { ctx } = openApp(), conta = { feitos: 0 };
  for (const arquivo of ["vendor/marked/marked.min.js", "vendor/katex/katex.min.js"]) vm.runInContext(readFileSync(new URL(`../../${arquivo}`, import.meta.url), "utf8"), ctx);
  ctx.DOMPurify = { sanitize: (html) => { conta.feitos++; return html; } }; // só roda quando o texto é montado de novo
  const ver = vm.runInContext("() => ({ textos: [..._mdRenderCache.keys()], letras: [..._mdRenderCache].reduce((s, [a, b]) => s + a.length + b.length, 0), contadas: _mdRenderLetters, limite: MD_RENDER_CACHE_MAX })", ctx);
  return { mostrar: ctx.renderMarkdownRichText, conta, ver };
}

test("400 textos curtos mostrados de novo não são refeitos", () => {
  const { mostrar, conta } = abrir(), textos = Array.from({ length: 400 }, (_, i) => `**Texto ${i}** com $x_{${i}}$ e uma [ligação](https://exemplo.org/${i})`);
  const antes = textos.map(mostrar);
  assert.equal(conta.feitos, 400);
  assert.deepEqual(textos.map(mostrar), antes);
  assert.equal(conta.feitos, 400);
});

test("as versões de um texto longo param no limite, e as últimas continuam prontas", () => {
  const { mostrar, conta, ver } = abrir(), longo = "palavra ".repeat(40000);
  for (let i = 0; i < 60; i++) mostrar(longo + i);
  const { textos, letras, contadas, limite } = ver();
  assert.ok(letras <= limite && letras > limite / 2, `${letras} letras`);
  assert.equal(contadas, letras);
  assert.equal(textos.at(-1), longo + 59);
  mostrar(longo + 59);
  assert.equal(conta.feitos, 60);
  mostrar(longo + 0);
  assert.equal(conta.feitos, 61, "a primeira versão já tinha saído");
});

test("sai o que não é usado há mais tempo", () => {
  const { mostrar, conta, ver } = abrir(), longo = "palavra ".repeat(40000);
  mostrar("curto");
  for (let i = 0; i < 60; i++) { mostrar(longo + i); mostrar("curto"); }
  assert.equal(conta.feitos, 61);
  assert.ok(ver().textos.includes("curto"));
});

test("um texto maior que o limite fica sozinho, e a conta recomeça certa", () => {
  const { mostrar, conta, ver } = abrir(), enorme = "palavra ".repeat(700000);
  mostrar("antes"); mostrar(enorme); mostrar(enorme);
  assert.equal(conta.feitos, 2);
  assert.deepEqual(ver().textos.length, 1);
  mostrar("depois");
  assert.deepEqual([...ver().textos], ["depois"]);
  assert.equal(ver().contadas, ver().letras);
});
