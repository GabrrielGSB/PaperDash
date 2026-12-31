// Um ESP32 num circuito, com o ngspice do app, para os testes. Os .bin desta pasta são os programas compilados pela ponte
import { readFileSync } from "node:fs";
import { board, crossings } from "../arduino/board.mjs";
import { ESP, FAMILIES, Esp32, F, prepare, decode, encode, check } from "../../../js/modulos/spice/esp32/esp32-core.js";
export { ESP, FAMILIES, Esp32, F, decode, encode, check, crossings, prepare };
const kit = (n) => readFileSync(new URL(`../../../vendor/esp32/${n}`, import.meta.url));
await prepare({ wasm: kit("esp32.wasm"), rom: kit("esp32-rom.bin"), boot: kit("bootloader.bin"), table: kit("partitions.bin") });
await prepare({ wasm: kit("esp32s3.wasm"), rom: kit("esp32s3-rom.bin"), boot: kit("bootloader-s3.bin"), table: kit("partitions.bin") }, "esp32s3");
// Os que começam por "s3_" são do ESP32-S3
const boardOf = (n) => (n.startsWith("s3_") ? "esp32s3" : "esp32");
export const program = (n) => decode(readFileSync(new URL(`${n}.txt`, import.meta.url), "utf8").trim(), boardOf(n));
export const LED = "Rled d2 led 220\nDled led 0 LED\n.model LED D(IS=1e-20 N=1.8 RS=5)";
// Como board() dos testes do Arduino; b.own: o que o programa escreveu depois das mensagens de início
export async function esp(name, options) {
  const b = await board(null, { family: FAMILIES[boardOf(name)], program: await program(name), board: boardOf(name), ...options });
  Object.defineProperty(b, "own", { get: () => b.text.split(/entry 0x[0-9a-f]+\r?\n/).at(-1) || "" });
  return b;
}
