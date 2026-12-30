// Copia o emulador compilado para vendor/esp32 e refaz a ROM compacta: blocos de endereço, tamanho e bytes. Ver ../LEIA-ME.md
//   node vendor/esp32/fonte/montar.mjs esp32 paperdash_esp32.wasm [esp32_rev300_rom.elf]
//   node vendor/esp32/fonte/montar.mjs esp32s3 paperdash_esp32.wasm [esp32s3_rev0_rom.elf]   o emulador compilado com "--features s3"
import { readFileSync, writeFileSync } from "node:fs";
const [chip, wasm, rom] = process.argv.slice(2), DROM = { esp32: 0x3ff90000, esp32s3: 0x3ff00000 }[chip];
if (!DROM) throw new Error("Diga o chip: esp32 ou esp32s3.");
const out = new URL("../", import.meta.url), code = readFileSync(wasm);
if (rom) {
  let x;
  const none = () => 0;
  x = new WebAssembly.Instance(new WebAssembly.Module(code), { env: { host_log: (p, n) => console.log(Buffer.from(x.memory.buffer, p, n).toString()), host_i2c: none, host_pin: none, host_jit_compile: none, host_jit_release: none } }).exports;
  x.pd_new(4, 256);
  const elf = readFileSync(rom), at = x.pd_alloc(elf.length), parts = [];
  new Uint8Array(x.memory.buffer).set(elf, at);
  if (x.pd_load(0, 0, at, elf.length)) throw new Error("O emulador não leu a ROM.");
  for (const [i, base] of [[1, 0x40000000], [2, DROM]]) {
    let b = Buffer.from(new Uint8Array(x.memory.buffer, x.pd_region_ptr(i), x.pd_region_len(i))), n = b.length;
    while (n && !b[n - 1]) n--;
    b = b.subarray(0, (n + 3) & ~3);
    const head = Buffer.alloc(8);
    head.writeUInt32LE(base, 0); head.writeUInt32LE(b.length, 4);
    parts.push(head, b);
  }
  writeFileSync(new URL(`${chip}-rom.bin`, out), Buffer.concat(parts));
}
writeFileSync(new URL(`${chip}.wasm`, out), code);
console.log(`${chip}.wasm: ${(code.length / 1e6).toFixed(2)} MB`);
