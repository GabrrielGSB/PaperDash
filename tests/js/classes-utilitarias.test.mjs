// O Tailwind do app é um arquivo pronto: uma classe que não está nele não faz nada e não dá erro. Aqui, toda classe com cara de
// utilitário que o app usa precisa ter regra em algum CSS (em geral, no Tailwind ou em css/base/utilitarios.css). As `dark:` têm teste
// próprio (classes-do-tema-escuro.test.mjs).
//   node tests/js/classes-utilitarias.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../..", import.meta.url)), ler = (file) => readFileSync(new URL(`../../${file.replaceAll("\\", "/")}`, import.meta.url), "utf8");
const paginas = [...globSync("js/**/*.js", { cwd }).filter((file) => !file.endsWith("module-manifest.js")), "index.html"];
const classes = (css) => new Set([...css.matchAll(/\.((?:\\.|[\w-])+)/g)].map(([, name]) => name.replace(/\\(.)/g, "$1")));
const existentes = classes([...globSync("css/**/*.css", { cwd }), "vendor/tailwind.min.css", "vendor/katex/katex.min.css"].map(ler).join("\n"));

// Só os formatos do Tailwind: um nome de módulo como "col-resize-handle" não entra
const numero = "(?:\\d+(?:\\.\\d+)?|px|full|auto|screen|\\[[^\\]\\s]+\\])", cor = "(?:(?:slate|gray|amber|orange|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|red|brand)-\\d{2,3}|white|black|transparent)(?:/\\d+)?";
const utilitaria = new RegExp(`^(?:(?:sm|md|lg|xl|hover|focus|focus-visible|active|disabled|group-hover):)*(?:`
  + `(?:bg|text|border|accent|ring|fill|stroke|from|via|to)-${cor}|border-[trblxy](?:-(?:\\d+|transparent))?|`
  + `-?(?:[pm][trblxy]?|w|h|min-w|min-h|max-w|max-h|gap|space-[xy]|top|left|right|bottom|inset)-${numero}|`
  + `(?:opacity|duration|grid-cols|col-span|row-span)-\\d+|z-(?:\\d+|\\[\\d+\\])|max-w-(?:xs|sm|md|lg|[2-7]?xl)|text-(?:xs|sm|base|lg|[2-6]?xl)|leading-(?:none|tight|snug|normal|relaxed|loose)|`
  + `overflow-(?:auto|hidden|visible|scroll)|break-(?:all|words)|whitespace-(?:nowrap|pre|pre-wrap|pre-line)|cursor-(?:default|pointer|grab|text|not-allowed|move|help)|object-(?:cover|contain)|`
  + `items-(?:start|center|end|baseline|stretch)|justify-(?:start|center|end|between)|flex(?:-(?:1|wrap|nowrap|col|row|auto|none))?|select-(?:none|text|all)|animate-(?:spin|pulse|bounce|ping)|align-(?:middle|top|bottom|text-bottom))$`);

/** Os textos que são lista de classes: atributo class, className, classList ou um texto cheio de classes conhecidas */
function listas(texto) {
  const saida = [], trecho = "((?:\\$\\{(?:[^{}]|\\{[^{}]*\\})*\\}|(?!\\1)[^])*?)\\1";
  for (const m of texto.matchAll(new RegExp(`class(?:Name)?\\s*\\+?=\\s*\\\\?(["'\`])${trecho}`, "g"))) saida.push(m[2]);
  for (const m of texto.matchAll(/classList\.(?:add|remove|toggle|replace)\(([^;]*?)\)/g)) saida.push(...[...m[1].matchAll(/["'`]([^"'`]*)["'`]/g)].map((x) => x[1]));
  for (const m of texto.matchAll(/"([^"\n<>=]*)"|'([^'\n<>=]*)'|`([^`<>=]*)`/g)) {
    const t = (m[1] ?? m[2] ?? m[3]).split(/\s+/).filter(Boolean);
    if (t.length >= 2 && t.filter((x) => existentes.has(x)).length * 2 >= t.length) saida.push(m[1] ?? m[2] ?? m[3]);
  }
  const interpolada = /\$\{((?:[^{}]|\{[^{}]*\})*)\}/g;
  return saida.flatMap((s) => {
    const dentro = [...s.matchAll(interpolada)].flatMap((e) => [...e[1].matchAll(/["'`]([^"'`]*)["'`]/g)].map((x) => x[1]));
    return `${s.replace(interpolada, " ")} ${dentro.join(" ")}`.split(/[\s"'`]+/).filter(Boolean);
  });
}

test("toda classe utilitária do app existe em algum CSS", () => {
  const usadas = new Map(); // classe → arquivo em que aparece
  for (const file of paginas) for (const nome of listas(ler(file))) if (utilitaria.test(nome) && !usadas.has(nome)) usadas.set(nome, file);
  assert.ok(usadas.size > 500 && usadas.has("lg:col-span-7") && usadas.has("bg-slate-900"), `leu ${usadas.size} classes`);
  const faltam = [...usadas].filter(([nome]) => !existentes.has(nome)).map(([nome, file]) => `${nome} em ${file}`);
  assert.deepEqual(faltam, [], "Troque por uma que exista, ou acrescente a regra em css/base/utilitarios.css");
});

test("o teste enxerga classe que falta e não confunde nome de módulo", () => {
  const achadas = listas('<div class="p-4 gap-7 ${x ? "bg-pink-500" : ""} col-resize-handle">').filter((nome) => utilitaria.test(nome) && !existentes.has(nome));
  assert.deepEqual(achadas.sort(), ["bg-pink-500", "gap-7"]);
});

test("o arquivo de utilitárias vem depois do Tailwind e antes do CSS do app", () => {
  const links = [...ler("index.html").matchAll(/<link rel="stylesheet" href="\.\/([^"]+)"/g)].map((m) => m[1]), at = links.indexOf("css/base/utilitarios.css");
  assert.ok(at > links.indexOf("vendor/tailwind.min.css") && at < links.indexOf("css/base/tema-escuro.css"));
});
