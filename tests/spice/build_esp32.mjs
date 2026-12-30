/* Compila os programas do ESP32 pela ponte, com o pacote dele instalado:
   - os dos testes, em tests/spice/esp32 (.ino: estilo Arduino; .c: ESP-IDF), para o .txt de mesmo nome, com os nomes e as linhas no .json;
   - os dos exemplos, em tests/spice/esp32/exemplos: o código para js/modulos/spice/esp32/esp32-programs.js, e o programa, comprimido, para
     vendor/esp32/exemplos, de onde só é lido quando o exemplo roda.
   Uso: node tests/spice/build_esp32.mjs [nome...]   sem nomes, todos; "esp_" pega os que começam assim. Os que começam por "s3_" são do ESP32-S3. Cada um leva de meio a três minutos */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import "../../js/modulos/spice/esp32/esp32-chips.js";
import "../../js/modulos/spice/arduino/arduino-elf.js";
import "../../js/modulos/spice/arduino/arduino-dwarf.js";
import "../../js/modulos/spice/esp32/esp32-symbols.js";
const here = new URL("esp32/", import.meta.url), examples = new URL("exemplos/", here), only = process.argv.slice(2);
const bins = new URL("../../vendor/esp32/exemplos/", import.meta.url), out = new URL("../../js/modulos/spice/esp32/esp32-programs.js", import.meta.url);
const python = `import sys, json; sys.path.insert(0, "server"); import arduino_bridge as ab; json.dump({k: v for k, v in ab.compile_sketch(json.load(sys.stdin)).items()}, sys.stdout)`;
const boardOf = (file) => (file.startsWith("s3_") ? "esp32s3" : "esp32");
async function compile(dir, file) {
  const code = readFileSync(new URL(file, dir), "utf8").replace(/\r\n/g, "\n"), idf = file.endsWith(".c");
  const r = spawnSync("python", ["-c", python], { cwd: new URL("../../", import.meta.url), input: JSON.stringify({ files: { [idf ? "main.c" : "programa.ino"]: code }, board: boardOf(file), style: idf ? "idf" : "arduino" }), maxBuffer: 1e9, env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
  const got = JSON.parse(r.stdout.toString() || "{}");
  if (!got.ok) throw new Error(`${file}: ${got.error || r.stderr}\n${got.output || ""}`);
  console.log(`${file}: ${Math.round(got.ms / 1000)} s`);
  return { code, idf, hex: await globalThis.Esp32Chips.encode(new Uint8Array(Buffer.from(got.bin, "base64"))), usage: got.usage, elf: Buffer.from(got.elf, "base64") };
}
const wanted = (f) => /\.(ino|c)$/.test(f) && (!only.length || only.some((o) => f.startsWith(o)));
for (const f of readdirSync(here).filter(wanted)) {
  const { hex, elf } = await compile(here, f), to = (ext) => new URL(f.replace(/\.\w+$/, ext), here);
  writeFileSync(to(".txt"), hex + "\n");
  writeFileSync(to(".json"), JSON.stringify(globalThis.Esp32Symbols.read(new Uint8Array(elf), boardOf(f))) + "\n"); // os nomes e as linhas, sem o .elf, que tem 5 MB
}
const list = readdirSync(examples).filter(wanted);
if (list.length) {
  if (existsSync(out)) await import(out);
  const all = { ...globalThis.Esp32Programs };
  for (const f of list) { const { code, idf, hex, usage } = await compile(examples, f); const id = f.replace(/\.\w+$/, ""); mkdirSync(bins, { recursive: true }); writeFileSync(new URL(`${id}.bin`, bins), Buffer.from(hex.slice(6), "base64")); all[id] = { code, ...(idf ? { idf } : {}), ...(boardOf(f) === "esp32" ? {} : { board: boardOf(f) }), usage }; }
  writeFileSync(out, `// GERADO por tests/spice/build_esp32.mjs: não editar à mão.\n// Código dos exemplos do ESP32. O programa compilado de cada um está em vendor/esp32/exemplos.\n(function (root) {\n  root.Esp32Programs = {\n${Object.keys(all).sort().map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(all[k])}`).join(",\n")}\n  };\n  if (typeof module !== "undefined" && module.exports) module.exports = root.Esp32Programs;\n})(typeof window !== "undefined" ? window : globalThis);\n`);
}
