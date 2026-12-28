/* Gera js/modulos/spice/arduino/arduino-programs.js: código, .hex e nomes das variáveis dos exemplos de tests/spice/arduino/exemplos.
   Rodar depois de mudar um .ino e compilá-lo de novo (.hex e .elf):  node tests/spice/build_arduino_examples.mjs */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), Elf = require("../../js/modulos/spice/arduino/arduino-elf.js"), Dwarf = require("../../js/modulos/spice/arduino/arduino-dwarf.js"), dir = new URL("arduino/exemplos/", import.meta.url);
const programs = {};
for (const f of readdirSync(dir).filter((x) => x.endsWith(".ino")).sort()) {
  const id = f.slice(0, -4), read = (ext) => readFileSync(new URL(id + ext, dir)), elf = new Uint8Array(read(".elf"));
  programs[id] = { code: read(".ino").toString("utf8").replace(/\r/g, ""), hex: read(".hex").toString("latin1").replace(/\r/g, ""), symbols: { ...Elf.read(elf), src: Dwarf.read(elf) } };
}
writeFileSync(new URL("../../js/modulos/spice/arduino/arduino-programs.js", import.meta.url), `// GERADO por tests/spice/build_arduino_examples.mjs: não editar à mão.
// Programas dos exemplos já compilados, para rodarem sem o compilador.
(function (root) {
  root.ArduinoPrograms = {
${Object.entries(programs).map(([id, p]) => `    ${JSON.stringify(id)}: ${JSON.stringify(p)}`).join(",\n")}
  };
  if (typeof module !== "undefined" && module.exports) module.exports = root.ArduinoPrograms;
})(typeof window !== "undefined" ? window : globalThis);
`);
console.log(Object.keys(programs).length, "programas");
