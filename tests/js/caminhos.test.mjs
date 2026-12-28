// Confere js/ sem abrir o app: sintaxe de todos os arquivos e se todo caminho citado existe, com o nome
// exato (o GitHub Pages diferencia maiúsculas de minúsculas, o Windows não).
//   node tests/js/caminhos.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import vm from "node:vm";

// A sintaxe dos arquivos com import/export só é conferida com esta opção do Node
if (!vm.SourceTextModule) {
  const { status } = spawnSync(process.execPath, ["--experimental-vm-modules", "--no-warnings", fileURLToPath(import.meta.url)], { stdio: "inherit" });
  process.exit(status ?? 1);
}

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(root + file, "utf8");
const walk = (dir) => readdirSync(root + dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

const real = new Set([...readdirSync(root, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name), ...["js", "css", "vendor", "icons", "tests", "server", "Tutoriais", "ferramentas"].flatMap(walk)]);
const folders = new Set([...real].flatMap((file) => file.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/"))));
const scripts = [...real].filter((file) => file.startsWith("js/") && file.endsWith(".js"));
const texts = [...real].filter((file) => /^(js|tests|css|ferramentas)\/.*\.(m?js|py|html|css)$/.test(file) || /^[^/]+\.(html|js)$/.test(file));

test("sintaxe", () => {
  const errors = [];
  for (const file of scripts) {
    const code = read(file);
    try {
      if (/^\s*(import\s*["'{*\w]|export\s)/m.test(code) && !/^\s*\(?(function|\(\) =>)/.test(code.replace(/^(\s*(\/\/.*|\/\*[\s\S]*?\*\/))*/, ""))) new vm.SourceTextModule(code, { identifier: file });
      else new vm.Script(code, { filename: file });
    } catch (error) { errors.push(`${file}: ${error.message}`); }
  }
  assert.deepEqual(errors, []);
});

test("todo caminho citado existe", () => {
  const errors = [];
  for (const file of texts) {
    const dir = posix.dirname(file), code = read(file);
    // Entre aspas, começando por ./ ou ../: relativo ao arquivo ou, nos scripts da página, à raiz
    for (const [, path] of code.matchAll(/["'`](\.{1,2}\/[\w./-]+\.(?:m?js|wasm|css|html|mjs))["'`]/g)) {
      const near = posix.normalize(posix.join(dir, path)), page = posix.normalize(path);
      if (!real.has(near) && !(path.startsWith("./") && real.has(page))) errors.push(`${file}: ${path}`);
    }
    // Pasta fixa com o nome do arquivo montado depois
    for (const [, path] of code.matchAll(/["'`](\.{1,2}\/(?:\.\.\/)*[\w-][\w./-]*\/)(?:\$\{|["'`])/g)) {
      const near = posix.normalize(posix.join(dir, path)).replace(/\/$/, ""), page = posix.normalize(path).replace(/\/$/, "");
      if (!folders.has(near) && !(path.startsWith("./") && folders.has(page))) errors.push(`${file}: ${path}`);
    }
    // js/... em qualquer lugar, inclusive nos comentários
    for (const [path] of code.matchAll(/(?<![\w./-])(?:\.\/)?js\/[\w/-]+\.(?:js|html)\b/g)) if (!real.has(posix.normalize(path))) errors.push(`${file}: ${path}`);
  }
  assert.deepEqual([...new Set(errors)], []);
});

test("arquivos da Modelagem 3D chamados só pelo nome", () => {
  const all = scripts.filter((file) => file.includes("model3d/")), find = (name) => all.find((file) => file.endsWith(`/${name}`));
  const cache = read(find("meshcache.js")), folder = /fetch\(`\.\/([\w/]+)\/\$\{name\}\.js`/.exec(cache)[1];
  const kernel = JSON.parse(/const KERNEL = (\[[^\]]+\])/.exec(cache)[1]);
  assert.ok(kernel.length > 10);
  assert.deepEqual(kernel.filter((name) => !real.has(`${folder}/${name}.js`)), [], "motor");
  // Tudo o que o motor importa entra na marca: senão, mudar um deles reaproveitaria formas antigas
  const seen = new Set(), visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, path] of read(file).matchAll(/^import .*?["'](\.[^"']+)["']/gm)) if (!path.includes("vendor/")) visit(posix.normalize(posix.join(posix.dirname(file), path)));
  };
  visit(find("kernel-worker.js"));
  assert.deepEqual([...seen].filter((file) => !kernel.includes(posix.basename(file, ".js"))), [], "fora da marca do motor");
  const workers = /new Worker\(`\.\/([\w/]+)\/\$\{file\}`/.exec(read(find("inspect.js")))[1];
  const names = all.flatMap((file) => [...read(file).matchAll(/\.background\("([^"]+)"/g)].map((m) => m[1]));
  assert.ok(names.length > 2);
  assert.deepEqual(names.filter((name) => !real.has(`${workers}/${name}`)), [], "segundo plano");
});

test("os scripts da página não repetem nomes globais, e os botões do index.html chamam funções que existem", () => {
  const html = read("index.html"), names = new Map(), twice = [];
  for (const [, file] of html.matchAll(/<script defer src="\.\/(js\/[^"]+)"/g)) {
    for (const [, name] of read(file).matchAll(/^(?:async function|function|const|let|var|class) ([\w$]+)/gm)) {
      if (names.has(name)) twice.push(`${name}: ${names.get(name)} e ${file}`);
      names.set(name, file);
    }
  }
  assert.deepEqual(twice, []);
  const all = scripts.map(read).join("\n"), missing = new Set();
  for (const [, code] of html.matchAll(/\son[a-z]+="([^"]+)"/g)) {
    for (const [, name] of code.matchAll(/(?<![\w.$])([A-Za-z_$][\w$]*)(?=\(|\.)/g)) {
      if (["if", "this", "event", "document", "window", "return", "JSON", "Math", "console"].includes(name) || names.has(name)) continue;
      if (!new RegExp(`(window|root)\\.${name} = |^(const|function|class) ${name}\\b`, "m").test(all)) missing.add(name);
    }
  }
  assert.deepEqual([...missing], []);
});

// Num objeto, a segunda função com o mesmo nome vale no lugar da primeira, sem aviso nenhum
test("nenhum objeto tem dois membros com o mesmo nome", () => {
  const found = [];
  for (const file of scripts) {
    let names = null, indent = "";
    read(file).split(/\r?\n/).forEach((line, i) => {
      const start = /^(\s{0,2})(?:Object\.assign\([^{]*, \{|(?:const|let|var|window\.|root\.)\s*[\w$.]+ = \{)$/.exec(line);
      if (start) { names = new Map(); indent = start[1]; return; }
      if (names && line.startsWith(`${indent}}`)) { names = null; return; }
      const name = names && line.startsWith(`${indent}  `) && /^(?:async )?([A-Za-z_$][\w$]*)(?:\([^()]*\) \{|:)/.exec(line.slice(indent.length + 2))?.[1];
      if (!name) return;
      if (names.has(name)) found.push(`${file}:${i + 1} ${name} (já está na linha ${names.get(name)})`);
      names.set(name, i + 1);
    });
  }
  assert.deepEqual(found, []);
});
