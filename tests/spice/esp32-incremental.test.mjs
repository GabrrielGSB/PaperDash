// A cópia incremental do estado do ESP32: o emulador reescrito marca as páginas que escreve (esp32-dirty.js),
// os blocos do JIT nascem reescritos do mesmo jeito, e o save/load copia só o que mudou. A prova é equivalência
// byte a byte contra a cópia completa (com o JIT no mesmo estado dos dois lados), nos mesmos pontos, incluindo
// voltar no tempo e continuar rodando. Rode com: node ferramentas/testar.mjs esp32-incremental
// (com o emulador antigo, sem o mapa de páginas, o teste confere o caminho de reserva e pula o resto)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { program, FAMILIES, F, prepare } from "./esp32/placa.mjs";
import { transformDirty } from "../../js/modulos/spice/esp32/esp32-dirty.js";

/* ---------- o transformador, num módulo montado à mão ---------- */
const uleb = (n) => { const out = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return out; };
const section = (id, payload) => { const flat = payload.flat(); return [id, ...uleb(flat.length), ...flat]; };
const nm = (s) => { const b = [...new TextEncoder().encode(s)]; return [...uleb(b.length), ...b]; };
const func = (body) => { const b = [0, ...body, 0x0b]; return [...uleb(b.length), ...b]; }; // sem locais declarados

function handModule(extraBody) {
  const types = section(1, [5,
    0x60, 2, 0x7f, 0x7f, 0,          // 0: (i32, i32) -> ()
    0x60, 0, 1, 0x7f,               // 1: () -> i32
    0x60, 1, 0x7f, 0,               // 2: (i32) -> ()
    0x60, 3, 0x7f, 0x7f, 0x7f, 0,   // 3: (i32, i32, i32) -> ()
    0x60, 3, 0x7f, 0x7f, 0x7f, 1, 0x7f]); // 4: (i32, i32, i32) -> i32
  const imports = section(2, [1, ...nm("env"), ...nm("host"), 0, 2]);
  const functions = section(3, [7, 0, 1, 3, 3, 0, 4, 0]);
  const memory = section(5, [1, 0, 2]); // 2 páginas
  const globals = section(6, [1, 0x7f, 1, 0x41, 7, 0x0b]); // global definido mutável, nasce 7
  const exports_ = section(7, [9,
    ...nm("memory"), 2, 0, ...nm("g"), 3, 0,
    ...nm("store"), 0, 1, ...nm("gval"), 0, 2, ...nm("copy"), 0, 3, ...nm("fill"), 0, 4,
    ...nm("atomic"), 0, 5, ...nm("cmpxchg"), 0, 6, ...nm("cross"), 0, 7]);
  const code = section(10, [7,
    func([0x20, 0, 0x20, 1, 0x36, 0, 0, 0x20, 1, 0x24, 0, 0x20, 0, 0x10, 0]), // store: grava, põe no global, chama o host
    func([0x23, 0]),                                                          // gval
    func([0x20, 0, 0x20, 1, 0x20, 2, 0xfc, 10, 0, 0]),                        // memory.copy
    func([0x20, 0, 0x20, 1, 0x20, 2, 0xfc, 11, 0]),                           // memory.fill
    func([0x20, 0, 0x20, 1, 0xfe, 0x17, 2, 0]),                               // i32.atomic.store
    func([0x20, 0, 0x20, 1, 0x20, 2, 0xfe, 0x48, 2, 0]),                      // i32.atomic.rmw.cmpxchg
    func(extraBody || [0x20, 0, 0x20, 1, 0xad, 0x37, 0, 0])]);                // i64.store (valor estendido)
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...types, ...imports, ...functions, ...memory, ...globals, ...exports_, ...code]);
}

test("transformador: marca store, cruzamento de página, faixa e atômicos, nas duas formas", () => {
  // A forma de hoje (um byte por página, sem cache, mapa de 4 GB) e a do emulador antigo (um bit por página,
  // com o cache da última página, global definido andando +1)
  for (const form of [{}, { byte: false, cache: true, pages: 65536 }]) {
    const dirtyPtr = 0x8000, seen = [];
    const bytes = transformDirty(handModule(), dirtyPtr, form);
    assert.ok(WebAssembly.validate(bytes), "módulo reescrito válido");
    const imports = WebAssembly.Module.imports(new WebAssembly.Module(bytes)).map((i) => i.name);
    assert.equal(imports.includes("pd_last_page"), !!form.cache, "só a forma com cache importa o global");
    const last = new WebAssembly.Global({ value: "i32", mutable: true }, -1);
    const x = new WebAssembly.Instance(new WebAssembly.Module(bytes),
      { env: { host: (v) => seen.push(v), pd_last_page: last } }).exports;
    const mem = new Uint8Array(x.memory.buffer), word = (at) => new DataView(x.memory.buffer).getUint32(at, true);
    const marked = (page) => form.byte === false ? !!(mem[dirtyPtr + (page >> 3)] & (1 << (page & 7))) : mem[dirtyPtr + page] === 1;
    assert.equal(x.g.value, 7, "global definido continua o mesmo");
    x.store(0x1000, 0x11223344);
    assert.equal(word(0x1000), 0x11223344);
    assert.ok(marked(1), "página do store marcada");
    assert.equal(last.value, form.cache ? 1 : -1, form.cache ? "e no cache" : "sem cache, o global nem é importado");
    assert.equal(x.gval(), 0x11223344, "global.set/get reescritos apontam para o global certo");
    assert.deepEqual(seen, [0x1000], "call para o import continua certo");
    x.store(0x1ffe, 0x55667788); // cruza da página 1 para a 2
    assert.ok(marked(1) && marked(2), "store cruzando marca as duas páginas");
    assert.equal(last.value, form.cache ? 2 : -1);
    x.cross(0x2ffc, 0x99); // i64.store cruzando da 2 para a 3
    assert.ok(marked(3), "i64 cruzando marca a página do fim");
    x.fill(0x5000, 0xab, 0x2000);
    assert.ok(marked(5) && marked(6) && mem[0x5000] === 0xab && mem[0x6fff] === 0xab, "memory.fill marca a faixa");
    x.copy(0x11000, 0x5000, 0x100);
    assert.ok(marked(0x11) && mem[0x11000] === 0xab, "memory.copy marca o destino");
    x.atomic(0x4000, 99);
    assert.ok(marked(4) && word(0x4000) === 99, "store atômico marca");
    assert.equal(x.cmpxchg(0x4000, 99, 123), 99);
    assert.equal(word(0x4000), 123, "cmpxchg grava o valor novo (temporários não se atropelam)");
    assert.throws(() => transformDirty(handModule([0x20, 0, 0xfd, 0x0b, 0, 0]), dirtyPtr, form), /desconhecido/, "SIMD: erro, para cair na cópia completa");
    if (form.cache) assert.throws(() => transformDirty(bytes, dirtyPtr, form), /já reescrito/, "reescrever duas vezes é erro");
  }
});

/* ---------- o bloco do JIT: nasce marcado, e o que a reescrita não conhece é recusado ---------- */
// Um bloco como os que o emulador entrega: importa memória e tabela, exporta run
function jitBlock(body) {
  const types = section(1, [1, 0x60, 2, 0x7f, 0x7f, 0]); // (i32, i32) -> ()
  const imports = section(2, [2, ...nm("env"), ...nm("memory"), 2, 0, 1, ...nm("env"), ...nm("table"), 1, 0x70, 0, 0]);
  const functions = section(3, [1, 0]);
  const exports_ = section(7, [1, ...nm("run"), 0, 0]);
  const code = section(10, [1, ...func(body)]);
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...types, ...imports, ...functions, ...exports_, ...code]);
}
test("bloco do JIT: store marca a página; bloco desconhecido é recusado e registrado", async (t) => {
  const uno = make("esp32", await program("blink"), ["d2"], true);
  if (!uno.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  const place = (bytes) => { const p = uno.x.pd_alloc(bytes.length); new Uint8Array(uno.x.memory.buffer, p, bytes.length).set(bytes); return p; };
  const good = jitBlock([0x20, 0, 0x20, 1, 0x36, 2, 0]); // run(addr, valor): i32.store
  const slot = uno.jit.compile(place(good), good.length);
  assert.ok(slot > 0, "bloco conhecido compila");
  const at = uno.x.pd_alloc(16), page = at >> 12;
  uno.clearDirty();
  uno.x.__indirect_function_table.get(slot)(at, 0x12345678);
  const mem = new Uint8Array(uno.x.memory.buffer);
  assert.equal(new DataView(uno.x.memory.buffer).getUint32(at, true), 0x12345678, "o store do bloco grava");
  assert.ok(uno.dirtyByte ? mem[uno.dirtyPtr + page] === 1 : mem[uno.dirtyPtr + (page >> 3)] & (1 << (page & 7)), "e marca a página no mapa");
  assert.equal(uno.lastPage.value, uno.dirtyCache ? page : -1, uno.dirtyCache ? "o cache de última página é o da placa" : "sem cache, marca sempre");
  const bad = jitBlock([0x20, 0, 0xfd, 0x0b, 0, 0, 0x1a]); // v128.load: a reescrita não conhece
  const refused = uno.jit.refused;
  assert.equal(uno.jit.compile(place(bad), bad.length), 0, "bloco sem marcação possível não roda traduzido");
  assert.equal(uno.jit.refused, refused + 1, "a recusa fica registrada");
  assert.match(uno.jit.lastRefusal, /desconhecido/);
  assert.equal(uno.jit.compile(place(bad), bad.length), 0, "recusado de novo, pelo cache");
  assert.equal(uno.jit.refused, refused + 1, "sem contar duas vezes");
});

/* ---------- equivalência nos cenários ---------- */
function make(board, prog, wired, incremental, jit = true) {
  const uno = FAMILIES[board].make(prog, { wired, heard: wired, incremental, jit });
  uno.guess = new Array(64).fill(uno.code(1.65)); // leitura analógica responde 1,65 V, como na espiada do setup
  return uno;
}
function assertSameMemory(a, b, what) {
  const ma = new Uint8Array(a.x.memory.buffer), mb = new Uint8Array(b.x.memory.buffer);
  assert.equal(ma.length, mb.length, `${what}: tamanho da memória`);
  let diff = 0, first = -1;
  for (let i = 0; i < ma.length; i++) {
    if (a.dirtyPtr && i >= a.dirtyPtr && i < a.dirtyPtr + a.dirtyBytes) continue; // o mapa é só do incremental
    if (ma[i] !== mb[i]) { diff++; if (first < 0) first = i; }
  }
  assert.equal(diff, 0, `${what}: ${diff} bytes diferentes, primeiro em 0x${first.toString(16)}`);
}
async function equiv(t, name, board, wired, times, act, jit = true) {
  const prog = await program(name);
  const a = make(board, prog, wired, true, jit), b = make(board, prog, wired, false, jit); // JIT igual dos dois lados: só a cópia difere
  if (!a.incremental) { // emulador antigo: a reserva é a cópia completa, e ela tem que funcionar
    const s = a.save();
    assert.ok(s.memory?.length > 0, "sem bitmap, save é a cópia completa");
    a.run(times[0] * F); a.load(s);
    t.skip("emulador sem pd_dirty_ptr: só o caminho de reserva foi conferido");
    return;
  }
  const [t1, t2, t3] = times;
  a.run(t1 * F); b.run(t1 * F);
  assertSameMemory(a, b, `${name} em ${t1}s`);
  const s1a = a.save(), s1b = b.save();
  assert.ok(s1a.inc && s1a.pages.size === 0, `${name}: primeira cópia é a foto base`);
  act?.(a); act?.(b);
  a.run(t2 * F); b.run(t2 * F);
  assertSameMemory(a, b, `${name} em ${t2}s`);
  const s2a = a.save(), s2b = b.save(); // duas cópias vivas, dividindo a foto base
  assert.ok(s2a.base === s1a.base && s2a.pages !== s1a.pages, `${name}: foto base dividida, mapas próprios`);
  a.run(t3 * F); b.run(t3 * F);
  assertSameMemory(a, b, `${name} em ${t3}s`);
  a.load(s1a); b.load(s1b); // volta no tempo
  assertSameMemory(a, b, `${name} depois de voltar a ${t1}s`);
  assert.equal(a.now, b.now, `${name}: relógio depois da volta`);
  act?.(a); act?.(b);
  a.run(t2 * F); b.run(t2 * F); // refaz o trecho
  assertSameMemory(a, b, `${name} refeito até ${t2}s`);
  a.load(s2a); b.load(s2b); // e pula para a cópia mais nova, que continuava viva
  assertSameMemory(a, b, `${name} depois de pular a ${t2}s`);
  a.run(t3 * F); b.run(t3 * F);
  assertSameMemory(a, b, `${name} refeito até ${t3}s`);
  assert.equal(a.edges.length, b.edges.length, `${name}: bordas`);
  assert.deepEqual(a.serial, b.serial, `${name}: serial`);
  assert.ok(a.incStats.pages > 0 && a.incStats.loads >= 2, `${name}: páginas copiadas ${a.incStats.pages}`);
  if (jit) {
    assert.ok(a.jit.count > 0 && b.jit.count > 0, `${name}: blocos traduzidos ${a.jit.count}/${b.jit.count}`);
    assert.equal(a.jit.refused, 0, `${name}: nenhum bloco recusado (${a.jit.lastRefusal})`);
  } else assert.equal(a.jit.count, 0, `${name}: sem JIT, nenhum bloco`);
}

test("blink: incremental com JIT igual ao completo com JIT, com volta no tempo", async (t) => {
  await equiv(t, "blink", "esp32", ["d2"], [0.15, 0.23, 0.31]);
});
test("adc_pwm: leitura analógica e botão no meio do trecho", async (t) => {
  await equiv(t, "adc_pwm", "esp32", ["d34", "d25", "d4"], [0.15, 0.23, 0.31], (uno) => uno.input(4, 0));
});
test("perifericos: DAC, UART, SPI e DMA escrevendo na SRAM", async (t) => {
  await equiv(t, "perifericos", "esp32", ["d25", "tx2", "rx2", "d23", "d22", "d18", "d5", "d4", "d19"], [0.2, 0.32, 0.44],
    (uno) => uno.input(4, 0));
});
test("s3_blink: o outro chip também", async (t) => {
  await equiv(t, "s3_blink", "esp32s3", ["2"], [0.15, 0.23, 0.31]);
});
test("sem JIT (jit: false): o caminho da etapa 1 continua igual", async (t) => {
  await equiv(t, "blink", "esp32", ["d2"], [0.15, 0.23, 0.31], null, false);
  await equiv(t, "perifericos", "esp32", ["d25", "tx2", "rx2", "d23", "d22", "d18", "d5", "d4", "d19"], [0.2, 0.32, 0.44],
    (uno) => uno.input(4, 0), false);
});

test("o padrão do trecho: save reaproveitando a cópia anterior, com voltas", async (t) => {
  const prog = await program("blink");
  const a = make("esp32", prog, ["d2"], true), b = make("esp32", prog, ["d2"], false);
  if (!a.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  let sa = null, sb = null;
  for (let k = 1; k <= 12; k++) {
    sa = a.save(sa); sb = b.save(sb);
    a.run((0.1 + k * 0.02) * F); b.run((0.1 + k * 0.02) * F);
    if (k % 3 === 0) { a.load(sa); b.load(sb); a.run((0.1 + k * 0.02) * F); b.run((0.1 + k * 0.02) * F); }
    assertSameMemory(a, b, `trecho ${k}`);
  }
  assert.equal(a.edges.length, b.edges.length, "bordas no padrão do trecho");
  assert.ok(a.jit.count > 0 && a.jit.refused === 0, `blocos traduzidos no trecho: ${a.jit.count}, recusados ${a.jit.refused}`);
});

test("cache do kit: a segunda placa reaproveita os blocos, reset e programa diferente também", async (t) => {
  const prog = await program("blink");
  const a = make("esp32", prog, ["d2"], true);
  if (!a.incremental) { t.skip("emulador sem pd_dirty_ptr"); return; }
  a.run(0.23 * F);
  const b = make("esp32", prog, ["d2"], true); // mesma placa de novo: nenhum bloco reescrito nem recompilado
  const initial = b.save();
  b.run(0.23 * F);
  assertSameMemory(a, b, "segunda placa, mesmo programa");
  assert.ok(b.jit.hits > 0 && b.jit.misses === 0, `blocos do kit: ${b.jit.hits} reaproveitados, ${b.jit.misses} novos`);
  assert.equal(b.jit.refused, 0);
  b.load(initial); // reset pela cópia inicial, e roda de novo com os blocos que já tinha: o heap do emulador
  b.run(0.23 * F);  // não aloca os blocos outra vez (a memória cresce menos), mas o programa vê o mesmo
  assert.deepEqual(b.ram(), a.ram(), "depois do reset: SRAM igual");
  assert.deepEqual(b.serial, a.serial, "depois do reset: serial igual");
  assert.equal(b.edges.length, a.edges.length, "depois do reset: bordas iguais");
  assert.equal(b.now, a.now, "depois do reset: relógio igual");
  const c = make("esp32", await program("adc_pwm"), ["d34", "d25", "d4"], true); // programa diferente no mesmo kit
  const d = make("esp32", await program("adc_pwm"), ["d34", "d25", "d4"], false);
  c.run(0.23 * F); d.run(0.23 * F);
  assertSameMemory(c, d, "programa diferente depois do cache quente");
  assert.ok(c.jit.count > 0 && c.jit.refused === 0, `blocos do programa diferente: ${c.jit.count}, recusados ${c.jit.refused}`);
});

test("prepare repetido com os mesmos arquivos devolve o kit que já existe", async () => {
  const kitFile = (n) => readFileSync(new URL(`../../vendor/esp32/${n}`, import.meta.url));
  const files = { wasm: kitFile("esp32.wasm"), rom: kitFile("esp32-rom.bin"), boot: kitFile("bootloader.bin"), table: kitFile("partitions.bin") };
  const first = await prepare(files);
  const again = await prepare(files);
  assert.equal(again, first, "o mesmo kit, sem reescrever o módulo");
  assert.ok(first.cachedPrepares >= 1, "a repetição saiu pelo cache");
});
