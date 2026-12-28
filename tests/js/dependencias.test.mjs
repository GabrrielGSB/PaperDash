// Ninguém pode contar com um módulo que a pessoa talvez não tenha baixado. O que é de dois módulos vai para
// js/componentes/; o que é mesmo uma ligação entre eles fica declarado em "usa", no modulo.json de quem usa.
//   node tests/js/dependencias.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";

const root = new URL("../../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8").replace(/\r\n/g, "\n");
const page = {};
new Function("self", read("js/module-manifest.js"))(page);
const manifest = page.PAPERDASH_MODULE_MANIFEST, always = new Set([...manifest.core.assets, ...manifest.extras.flatMap((m) => m.assets)]);

// Sem os comentários, que podem citar quem quiserem
const code = (file) => read(file).replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[\s;,{}()])\/\/.*$/gm, "$1");
const cards = new Map(readdirSync(new URL("js/modulos", root)).filter((d) => !d.startsWith("_")).map((d) => [`js/modulos/${d}/`, JSON.parse(read(`js/modulos/${d}/modulo.json`))]));
const ownerOf = (file) => [...cards].find(([dir]) => file.startsWith(dir))?.[1].id;
const files = readdirSync(new URL("js", root), { recursive: true }).map((f) => `js/${f.replaceAll("\\", "/")}`).filter((f) => f.endsWith(".js") && !f.includes("/_") && f !== "js/module-manifest.js");

// Nomes que só existem com o módulo carregado
const names = new Map();
for (const file of files) {
  const id = ownerOf(file);
  if (!id || always.has(`./${file}`) || !manifest.modules.some((m) => m.id === id)) continue;
  for (const [, name] of code(file).matchAll(/\b(?:window|root|globalThis)\.([A-Z][\w$]*) *= /g)) names.set(name, id);
}
for (const file of files) if (always.has(`./${file}`)) for (const [, name] of code(file).matchAll(/\b(?:window|root)\.([A-Z][\w$]*) *= /g)) names.delete(name);

const found = new Map(); // quem usa → Map(módulo usado → onde)
for (const file of files) {
  const me = ownerOf(file) || file.split("/").slice(0, 2).join("/"), uses = found.get(me) || found.set(me, new Map()).get(me);
  const note = (id, line, what) => { if (id && id !== me && manifest.modules.some((m) => m.id === id)) (uses.get(id) || uses.set(id, []).get(id)).push(`${file}:${line} ${what}`); };
  code(file).split("\n").forEach((text, i) => {
    for (const [name] of text.matchAll(/(?<![\w$'"-])[A-Z][\w$]*/g)) note(names.get(name), i + 1, name);
    for (const [, path] of text.matchAll(/["'`]\.\/(js\/modulos\/[\w/.-]+\.js)["'`]/g)) if (!always.has(`./${path}`)) note(ownerOf(path), i + 1, path);
    for (const [, path] of text.matchAll(/(?:from|import\() ?["'](\.\.?\/[\w/.-]+\.js)["']/g)) { const target = posix.normalize(posix.join(posix.dirname(file), path)); if (!always.has(`./${target}`)) note(ownerOf(target), i + 1, target); }
  });
}

test("base e componentes não contam com nenhum módulo baixável", () => {
  assert.ok(names.size > 40, "a leitura dos nomes parou de funcionar");
  for (const me of ["js/base", "js/componentes"]) assert.deepEqual([...found.get(me)].flatMap(([id, where]) => where.map((w) => `${id}: ${w}`)), [], me);
});

test("cada ligação entre módulos está declarada em \"usa\", e nenhuma declaração sobra", () => {
  const errors = [];
  for (const [dir, card] of cards) {
    const uses = found.get(card.id) || new Map(), declared = card.usa || {};
    for (const [id, where] of uses) if (!declared[id]) errors.push(`${dir}modulo.json não declara "${id}": ${where.slice(0, 3).join("; ")}`);
    for (const id of Object.keys(declared)) if (!uses.has(id)) errors.push(`${dir}modulo.json declara "${id}", que não é usado`);
  }
  assert.deepEqual(errors, []);
});
