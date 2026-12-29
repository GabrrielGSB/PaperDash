// O Tailwind do app é um arquivo pronto: uma classe que não está nele não faz nada e não dá erro. No tema escuro, isso deixa a cor do
// claro, e o texto some. Aqui, toda classe `dark:` do app precisa existir no Tailwind ou em css/base/tema-escuro.css.
//   node tests/js/classes-do-tema-escuro.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cwd = fileURLToPath(new URL("../..", import.meta.url)), ler = (file) => readFileSync(new URL(`../../${file.replaceAll("\\", "/")}`, import.meta.url), "utf8");
const paginas = [...globSync("js/**/*.js", { cwd }).filter((file) => !file.endsWith("module-manifest.js")), "index.html"];

// As classes que têm regra em um CSS, sem as barras de escape: `.dark\:bg-sky-900\/80` é "dark:bg-sky-900/80"
const classes = (file) => new Set([...ler(file).matchAll(/\.((?:\\.|[\w-])+)/g)].map(([, name]) => name.replace(/\\(.)/g, "$1")));
const tailwind = classes("vendor/tailwind.min.css"), nossas = classes("css/base/tema-escuro.css");
const usadas = new Map(); // classe → arquivo em que aparece
for (const file of paginas) for (const [name] of ler(file).matchAll(/(?<![\w:-])dark:(?:[a-z-]+:)*-?[a-z][\w/.[\]#%-]*/g)) if (!usadas.has(name)) usadas.set(name, file);

test("toda classe dark: do app existe em algum CSS", () => {
  assert.ok(usadas.size > 200 && tailwind.has("dark:bg-slate-900"), `leu ${usadas.size} classes`);
  const faltam = [...usadas].filter(([name]) => !tailwind.has(name) && !nossas.has(name)).map(([name, file]) => `${name} em ${file}`);
  assert.deepEqual(faltam, [], "Troque por uma que exista, ou acrescente a cor em css/base/tema-escuro.css");
});

test("o arquivo de cores do tema escuro só tem o que falta no Tailwind e é usado, e vem antes do CSS dos módulos", () => {
  const sobram = [...nossas].filter((name) => name.startsWith("dark:") && (!usadas.has(name) || tailwind.has(name)));
  assert.deepEqual(sobram, []);
  const links = [...ler("index.html").matchAll(/<link rel="stylesheet" href="\.\/([^"]+)"/g)].map((m) => m[1]), at = links.indexOf("css/base/tema-escuro.css");
  assert.ok(at > links.indexOf("vendor/tailwind.min.css") && at < links.indexOf("css/base/base.css"));
});

test("toda cor --cpp-… dos blocos tem um valor para o claro e outro para o escuro", () => {
  const css = ler("css/modulos/lousa/blocos-cpp.css"), nomes = (bloco) => new Set([...(css.match(bloco)?.[1] || "").matchAll(/(--cpp-[\w-]+):/g)].map((m) => m[1]));
  const claro = nomes(/:root \{([^}]*)\}/), escuro = nomes(/html\.dark \{([^}]*)\}/), cores = new Set();
  for (const file of paginas) for (const [, name] of ler(file).matchAll(/var\((--cpp-[\w-]+)/g)) cores.add(name);
  assert.ok(cores.size > 5);
  for (const name of cores) assert.ok(claro.has(name) && escuro.has(name), name);
});
