/* =========================================================================
   SPICE Studio — arduino/arduino-memory.js
   Janela de Memória do Arduino e do ESP32: SRAM com mapa de uso, Flash em assembly e em bytes, EEPROM e variáveis pelo nome.
   O estado vem do Worker, numa cópia; os nomes, do .elf (arduino-elf.js). Só as linhas visíveis são desenhadas.
   No ESP32, os endereços daqui contam a partir de chip.shift, e a "EEPROM" é a partição nvs da Flash. A Flash dele só se vê em bytes.
   Exposto em window.ArduinoMemory (as funções sem tela também em module.exports, para testes).
========================================================================= */
(function (root) {
  "use strict";

  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const RAM328 = [0x100, 0x900], hexN = (v, n) => v.toString(16).toUpperCase().padStart(n, "0"), addrText = (a) => `0x${hexN(a, 4)}`;

  /* ---------- sem tela ---------- */
  // Texto de um .hex ou .eep → bytes, com 0xFF onde não há nada
  function hexBytes(text, size) {
    const out = new Uint8Array(size).fill(0xff);
    let base = 0;
    for (const line of String(text || "").split(/\r?\n/)) {
      const b = /^:([0-9a-f]{2}){5,}\s*$/i.test(line) ? line.trim().slice(1).match(/../g).map((x) => parseInt(x, 16)) : null;
      if (!b) continue;
      if (b[3] === 2) base = (b[4] * 256 + b[5]) * 16; else if (b[3] === 4) base = (b[4] * 256 + b[5]) * 65536;
      else if (b[3] === 0) for (let i = 0; i < b[0]; i++) { const a = base + b[1] * 256 + b[2] + i; if (a < size) out[a] = b[4 + i]; }
    }
    return out;
  }
  const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes)), fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

  const KINDS = { 1: ["byte", "int8", "char", "bool"], 2: ["int", "unsigned int"], 4: ["long", "unsigned long", "float"] };
  const TYPE = { byte: [1, "u"], int8: [1, "i"], char: [1, "u"], bool: [1, "u"], int: [2, "i"], "unsigned int": [2, "u"], long: [4, "i"], "unsigned long": [4, "u"], float: [4, "f"] };
  function valueAt(data, addr, kind) {
    const [size, t] = TYPE[kind], v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (addr + size > data.length) return null;
    if (t === "f") return v.getFloat32(addr, true);
    const n = size === 4 ? v.getUint32(addr, true) : size === 2 ? v.getUint16(addr, true) : data[addr];
    return t === "i" && n >= 2 ** (8 * size - 1) ? n - 2 ** (8 * size) : n;
  }
  const printable = (b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : ".");
  function show(value, kind) {
    if (value === null) return "–";
    if (kind === "char") return value >= 32 && value < 127 ? `'${String.fromCharCode(value)}'` : String(value);
    if (kind === "bool") return value === 0 ? "false" : value === 1 ? "true" : String(value);
    return kind === "float" ? String(Number(value.toPrecision(7))) : String(value);
  }
  // O que foi digitado → bytes daquele tipo, ou null
  function bytesOf(text, kind) {
    const [size, t] = TYPE[kind], s = String(text).trim();
    let n = kind === "bool" && /^(true|false)$/i.test(s) ? Number(/^t/i.test(s)) : kind === "char" && /^'.'$/.test(s) ? s.charCodeAt(1) : s === "" ? NaN : Number(s.replace(",", "."));
    if (!Number.isFinite(n)) return null;
    const out = new Uint8Array(size), v = new DataView(out.buffer);
    if (t === "f") { v.setFloat32(0, n, true); return [...out]; }
    const top = 2 ** (8 * size);
    if (!Number.isInteger(n) || n < -(top / 2) || n >= top || (t === "i" && n >= top / 2) || (t === "u" && n < 0)) return null;
    n = n < 0 ? n + top : n;
    for (let i = 0; i < size; i++) out[i] = Math.floor(n / 256 ** i) & 0xff;
    return [...out];
  }

  /* Para onde ir: o nome de uma variável, um endereço (0x0106), um "texto", bytes (48 65 6C) ou um número, procurado como
     byte ou int. from: começa a procurar daqui. Devolve { addr, size } ou null */
  function find(text, data, { names = [], from = 0, base = 0, shift = 0 } = {}) {
    const t = String(text).trim();
    if (!t) return null;
    const known = names.find((v) => v[0] === t) || names.find((v) => v[0].toLowerCase() === t.toLowerCase()) || (/^[a-z_]\w+$/i.test(t) && !/^[\da-f]{2}$/i.test(t) ? names.find((v) => v[0].toLowerCase().startsWith(t.toLowerCase())) : null);
    if (known) return { addr: known[1], size: known[2] || 1 };
    if (/^0x[\da-f]{3,}$/i.test(t)) { const a = Number(t) - (Number(t) >= shift ? shift : 0); return a >= base && a < data.length ? { addr: a, size: 1 } : null; }
    const quoted = /^"(.*)"$/s.exec(t);
    let wanted;
    if (quoted) wanted = [[...new TextEncoder().encode(quoted[1])]];
    else if (/^[\da-f]{2}(\s+[\da-f]{2})+$/i.test(t)) wanted = [t.split(/\s+/).map((x) => parseInt(x, 16))];
    else if (/^(0x[\da-f]{1,2}|-?\d+)$/i.test(t)) { const n = Number(t); if (n < -32768 || n > 65535) return null; wanted = n >= 0 && n < 256 ? [[n]] : [[n & 0xff, (n >> 8) & 0xff]]; }
    else wanted = [[...new TextEncoder().encode(t)]];
    const [bytes] = wanted, last = data.length - bytes.length;
    if (!bytes.length) return null;
    for (let k = 0, span = last - base + 1; k < span; k++) { const a = base + ((from - base + k + span) % span); if (bytes.every((b, i) => data[a + i] === b)) return { addr: a, size: bytes.length }; }
    return null;
  }

  /* Uso da SRAM. low: o ponto mais fundo da pilha. Devolve { parts: [[nome, de, até]], free, reserve }: livre agora, e o que
     sobrou entre o heap e a pilha no pior momento. Sem símbolos, só a pilha */
  function usage(data, symbols, low, RAM = RAM328, esp = false) {
    if (esp) { // cada tarefa tem a própria pilha, dentro do heap: não há um "livre" para medir de fora
      const [a, b] = symbols?.data || [0, 0], [c, d] = symbols?.bss || [0, 0], heap = symbols?.heap || 0;
      return { parts: (heap ? [[".data", a, b], [".bss", c, d], ["heap", heap, RAM[1]]] : [["?", RAM[0], RAM[1]]]).filter(([, x, y]) => y > x), free: null, reserve: null };
    }
    const sp = data[0x5d] | (data[0x5e] << 8), stack = Math.min(RAM[1], Math.max(RAM[0], sp + 1));
    if (!symbols) return { parts: [["?", RAM[0], stack], ["pilha", stack, RAM[1]]], free: null, reserve: null };
    const brk = symbols.brk ? data[symbols.brk] | (data[symbols.brk + 1] << 8) : 0, top = symbols.bss[1], heap = brk > top && brk < RAM[1] ? brk : top;
    const parts = [[".data", symbols.data[0], symbols.data[1]], [".bss", symbols.bss[0], symbols.bss[1]], ["heap", top, heap], ["livre", heap, Math.max(heap, stack)], ["pilha", Math.max(heap, stack), RAM[1]]];
    return { parts: parts.filter(([, a, b]) => b > a), free: Math.max(0, stack - heap), reserve: Math.min(low, sp) + 1 - heap };
  }

  if (typeof module !== "undefined" && module.exports) { module.exports = { hexBytes, valueAt, show, bytesOf, find, usage, KINDS }; return; }

  /* ---------- lista que só desenha o que se vê ---------- */
  const ROW = 20;
  function virtual(box, draw) {
    box.innerHTML = '<div class="mem-space"><div class="mem-rows"></div></div>';
    const space = box.firstChild, rows = space.firstChild;
    let count = 0, first = -1, held = false;
    // Redesenhar com o botão do mouse apertado trocaria o que está embaixo dele, e o clique se perderia
    box.addEventListener("pointerdown", () => { held = true; root.addEventListener("pointerup", () => setTimeout(() => { held = false; paint(); }), { once: true }); root.addEventListener("pointercancel", () => { held = false; }, { once: true }); });
    const paint = () => {
      if (held && first >= 0) return;
      const from = Math.max(0, Math.floor(box.scrollTop / ROW) - 2), to = Math.min(count, from + Math.ceil(box.clientHeight / ROW) + 5);
      first = from;
      rows.style.transform = `translateY(${from * ROW}px)`;
      let html = "";
      for (let i = from; i < to; i++) html += draw(i);
      rows.innerHTML = html;
    };
    box.addEventListener("scroll", () => { if (Math.abs(Math.floor(box.scrollTop / ROW) - 2 - first) >= 1) paint(); });
    return {
      paint,
      size(n) { count = n; space.style.height = `${n * ROW}px`; paint(); },
      get busy() { return held || box.matches(":hover"); },
      reveal(i) { const y = i * ROW; if (y < box.scrollTop + ROW || y > box.scrollTop + box.clientHeight - 3 * ROW) box.scrollTop = Math.max(0, y - box.clientHeight / 3); paint(); }
    };
  }

  const CORE = /^(timer0_|Serial$|HardwareSerial|__|Wire|TwoWire|SPI)/; // variáveis do próprio Arduino: ficam no fim da lista

  /* host: { circuit(), get() → componente, set(mudanças), live() → null | { paused }, order(ordem), wave(curva), breaks → lista de arduino-breaks.js, setEeprom(bytes), toast } */
  function mount(container, host) {
    let tab = "sram", base = "hex", cols = 16, heat = "written", asm = true, follow = true, state = null, owner = null, hexText = null;
    let chip = root.AvrChips.of("uno"), RAM = chip.ram;
    const esp = () => chip.family === "esp32", at4 = (a) => (esp() ? hexN(a + (tab === "sram" ? chip.shift : tab === "flash" ? 0x10000 : 0x9000), 8) : hexN(a, 4)), place = (a) => (esp() ? `0x${at4(a)}` : addrText(a)); // o endereço de verdade
    let selected = { sram: RAM[0], eeprom: 0, flash: 0 }, half = "", copy = null, asmRows = [], asmIndex = new Map(), lastFind = { text: "", addr: -1 };
    let flash = new Uint8Array(0), eeprom = new Uint8Array(chip.eeprom).fill(0xff), symbols = null;
    const heats = { written: new Float64Array(0x60000), read: new Float64Array(0x2200) };

    container.innerHTML = `
      <div class="ard-bar">
        <div class="mem-tabs" role="tablist">${[["sram", "SRAM"], ["flash", "Flash"], ["eeprom", "EEPROM"], ["vars", "Variáveis"], ["stops", "Paradas"]].map(([id, t]) => `<button type="button" role="tab" class="spice-btn" data-tab="${id}">${t}</button>`).join("")}</div>
        <form data-role="find" class="mem-find"><input type="search" class="spice-inp" data-role="query" aria-label="Ir para ou procurar" title="Nome de variável, endereço (0x0106), número, bytes (48 65) ou texto entre aspas. Enter de novo vai para o próximo"></form>
      </div>
      <div class="ard-bar mem-tools">
        <span class="mem-group" data-for="sram eeprom flashhex"><select data-role="cols" title="Colunas" aria-label="Colunas"><option>8</option><option selected>16</option><option>32</option></select>
          <select data-role="base" title="Como mostrar os bytes" aria-label="Base"><option value="hex">Hex</option><option value="dec">Dec</option><option value="bin">Bin</option></select></span>
        <span class="mem-group" data-for="sram" data-role="heatbox"><select data-role="heat" title="O que fica colorido por alguns instantes" aria-label="Colorir"><option value="written">Escritas</option><option value="read">Leituras</option></select></span>
        <span class="mem-group" data-for="sram eeprom"><button type="button" class="spice-btn" data-do="compare" aria-pressed="false" title="Guarda uma cópia agora e marca os bytes que ficarem diferentes dela">Comparar</button><button type="button" class="spice-btn" data-do="next" hidden></button></span>
        <span class="mem-group" data-for="flash"><button type="button" class="spice-btn" data-do="asm" aria-pressed="true">Assembly</button><button type="button" class="spice-btn" data-do="bytes" aria-pressed="false">Bytes</button><button type="button" class="spice-btn" data-do="follow" aria-pressed="true" title="Rola a lista até a instrução atual, menos com o mouse sobre ela">Acompanhar</button></span>
        <span class="mem-group" data-for="eeprom"><button type="button" class="spice-btn" data-do="save">Salvar em arquivo</button><button type="button" class="spice-btn" data-do="load">Carregar</button><input type="file" accept=".bin,.eep,.hex" data-role="file" hidden></span>
      </div>
      <div class="mem-map" data-role="map" data-for="sram"></div>
      <p class="mem-note" data-role="note" hidden></p>
      <div class="mem-head" data-role="head"></div>
      <div class="mem-list" data-role="list" tabindex="0"></div>
      <div class="mem-vars" data-role="vars" hidden></div>
      <div class="mem-vars" data-role="stops" hidden></div>
      <div class="mem-foot" data-role="foot"></div>`;
    const el = (r) => container.querySelector(`[data-role="${r}"]`), box = el("list"), foot = el("foot"), note = el("note"), varsBox = el("vars");
    const list = virtual(box, (i) => (tab === "flash" && asm ? asmLine(i) : byteLine(i)));

    /* ---------- dados ---------- */
    const view = () => (tab === "eeprom" ? { data: eeprom, from: 0, to: eeprom.length, key: "eeprom" } : tab === "flash" ? { data: flash, from: 0, to: flash.length, key: "flash" } : { data: state?.data || new Uint8Array(RAM[1]), from: RAM[0], to: RAM[1], key: "sram" });
    const varAt = (a) => (symbols?.vars || []).find((v) => a >= v[1] && a < v[1] + v[2]);
    const nameOf = (list, a) => list?.find((f) => f[1] === a)?.[0];

    // Outro circuito, ou outro programa no mesmo
    function sync() {
      const c = host.get(), id = host.circuit();
      if (!c) return;
      const now = root.AvrChips.ofPart(c);
      if (now !== chip) { chip = now; RAM = chip.ram; owner = null; selected = { sram: RAM[0], eeprom: 0, flash: 0 }; }
      if (owner !== id) { owner = id; state = null; copy = null; heats.written.fill(0); heats.read.fill(0); hexText = null; eeprom = c.eeprom ? fromBase64(c.eeprom) : new Uint8Array(chip.eeprom).fill(0xff); }
      if (hexText !== (c.hex || "")) {
        hexText = c.hex || "";
        symbols = c.symbols || null;
        lastHit = null;
        dress();
        flash = esp() ? new Uint8Array(0) : hexBytes(hexText, chip.flash);
        if (esp() && hexText) { const mine = hexText; root.Esp32Chips.decode(mine, chip.id).then((bin) => { if (hexText === mine) { flash = bin; resize(); } }, () => {}); }
        asmRows = []; asmIndex = new Map();
        for (const r of hexText && !esp() ? root.AvrDisasm.listing(flash, symbols) : []) {
          const name = nameOf(symbols?.funcs, r.at) || nameOf(symbols?.tables, r.at);
          if (name) asmRows.push({ label: name, at: r.at });
          asmIndex.set(r.at, asmRows.length);
          asmRows.push(r);
        }
        setTab(tab);
      }
    }

    // O que a janela oferece para cada família
    function dress() {
      const on = esp(), tab = (id) => container.querySelector(`[data-tab="${id}"]`);
      tab("eeprom").textContent = on ? "NVS" : "EEPROM";
      tab("eeprom").title = on ? "A parte da Flash em que o programa guarda dados: Preferences, EEPROM e nvs" : "";
      for (const k of ["asm", "bytes", "follow"]) container.querySelector(`[data-do="${k}"]`).hidden = on;
      el("heatbox").style.display = on ? "none" : ""; // o emulador do ESP32 não anota as leituras, só as escritas
      if (on) { asm = false; heat = "written"; } else if (dress.was) asm = true;
      dress.was = on;
    }

    /* ---------- desenho ---------- */
    const cell = (b) => (base === "hex" ? hexN(b, 2) : base === "dec" ? String(b) : b.toString(2).padStart(8, "0"));
    const width = () => (base === "bin" ? Math.min(cols, 8) : cols);
    function byteLine(i) {
      const { data, from, to, key } = view(), n = width(), at = from + i * n, sel = selected[key], now = performance.now(), hot = key === "sram" && state ? heats[heat] : null, still = host.live()?.paused, end = varAt(sel);
      let cells = "", text = "";
      for (let a = at; a < Math.min(to, at + n); a++) {
        const b = data[a], age = hot && hot[a] ? (still ? 0 : now - hot[a]) : 1e9, cls = `${a === sel ? " is-sel" : key === "sram" && end && a >= end[1] && a < end[1] + end[2] ? " is-var" : ""}${age < 500 ? " is-hot3" : age < 1500 ? " is-hot2" : age < 3500 ? " is-hot1" : ""}${copy && copy.key === key && copy.data[a] !== b ? " is-diff" : ""}`;
        cells += `<i data-a="${a}"${cls ? ` class="${cls.slice(1)}"` : ""}${copy && copy.key === key && copy.data[a] !== b ? ` title="Antes: 0x${hexN(copy.data[a], 2)}"` : ""}>${a === sel && half ? `${half}_` : cell(b)}</i>`;
        text += esc(printable(b));
      }
      return `<div class="mem-row" data-base="${base}"><b>${at4(at)}</b><span>${cells}</span><code>${text}</code></div>`;
    }
    function asmLine(i) {
      const r = asmRows[i], M = root[chip.name];
      const stop = !r.label && host.breaks.list().find((b) => b.type === "pc" && b.at === r.at && !b.stale), mark = `<b data-break="${r.at}" class="${stop ? (stop.on ? "is-stop" : "is-stop is-off") : ""}" title="${stop ? "Tirar a parada" : "Parar aqui"}">${hexN(r.at, 4)}</b>`;
      if (r.label) return `<div class="mem-row is-label"><b>${hexN(r.at, 4)}</b><span>${esc(r.label)}:</span></div>`;
      const raw = Array.from(flash.subarray(r.at, r.at + r.size), (b) => hexN(b, 2)).join(" "), now = state && state.pc * 2 === r.at;
      if (r.bytes) return `<div class="mem-row is-asm is-data${now ? " is-pc" : ""}" data-at="${r.at}"><b>${hexN(r.at, 4)}</b><small>${raw}</small><span>${esc(Array.from(flash.subarray(r.at, r.at + r.size), printable).join(""))}</span></div>`;
      const reg = r.io !== undefined || (r.data !== undefined && r.data < RAM[0]) ? M.ALL.find((x) => x.addr === (r.io ?? r.data) || (x.wide && x.group !== "core" && x.addr + 1 === (r.io ?? r.data))) : null;
      const special = { 0x5d: "SPL", 0x5e: "SPH" }[r.io ?? r.data], v = r.data >= RAM[0] ? varAt(r.data) : null;
      const to = r.target !== undefined ? nameOf(symbols?.funcs, r.target) : null;
      const say = special || (reg ? reg.name + (reg.wide ? ((r.io ?? r.data) === reg.addr ? "L" : "H") : "") : v ? v[0] + (r.data > v[1] ? `+${r.data - v[1]}` : "") : to);
      const bit = reg?.bits && /^(sbi|cbi|sbic|sbis)$/.test(r.name) ? reg.bits[7 - Number(r.args.slice(-1))]?.name : null;
      return `<div class="mem-row is-asm${now ? " is-pc" : ""}" data-at="${r.at}">${mark}<small>${raw}</small><span><em>${r.name}</em> ${r.target !== undefined ? `<u data-go="${r.target}">${esc(r.args)}</u>` : esc(r.args)}</span><code>${esc(bit || say || "")}</code></div>`;
    }
    function drawHead() {
      const n = width();
      el("head").hidden = tab === "vars" || tab === "stops" || (tab === "flash" && asm);
      el("head").innerHTML = `<div class="mem-row" data-base="${base}"><b></b><span>${Array.from({ length: n }, (_, i) => `<i>${hexN(i, 2)}</i>`).join("")}</span><code>Texto</code></div>`;
    }
    function drawMap() {
      const map = el("map");
      map.hidden = tab !== "sram" || !state;
      if (map.hidden) return;
      const u = usage(state.data, symbols, state.low, RAM, esp()), tip = { ".data": "variáveis com valor inicial", ".bss": "variáveis que começam em zero", heap: "memória pedida com new, malloc ou String", livre: "livre", pilha: "chamadas e variáveis locais", "?": "sem nomes: não dá para dizer o que há aqui" };
      const deep = symbols && state.low < RAM[1] ? `<s style="left:${((100 * (state.low + 1 - RAM[0])) / (RAM[1] - RAM[0])).toFixed(2)}%" title="Até aqui a pilha já chegou"></s>` : "";
      const html = `<div class="mem-bar">${u.parts.map(([n, a, b]) => `<i data-part="${n}" style="flex:${b - a} 0 0" title="${n}: ${tip[n]}, ${b - a} bytes, de ${place(a)} a ${place(b - 1)}"></i>`).join("")}${deep}</div><div class="mem-legend">${u.parts.map(([n, a, b]) => `<span data-part="${n}">${n} ${b - a}</span>`).join("")}${u.reserve === null ? "" : `<span>menor folga até agora: ${u.reserve} bytes</span>`}</div>`;
      if (map.dataset.html !== html) { map.dataset.html = html; map.innerHTML = html; }
      const tight = u.reserve !== null && u.reserve < 128;
      say(tight ? `A pilha chegou ${u.reserve <= 0 ? "a entrar nas variáveis" : `a ${u.reserve} bytes das variáveis`}. É uma causa comum de travamentos no Arduino: use menos variáveis grandes, ou guarde textos na Flash com F("...").` : "", u.reserve <= 0);
    }
    let noted = "";
    function say(text, bad) { if (text === noted) return; noted = text; note.hidden = !text; note.textContent = text; note.dataset.bad = String(!!bad); }

    function drawFoot() {
      if (tab === "vars" || tab === "stops" || (tab === "flash" && asm)) { foot.hidden = true; return; }
      const { data, key } = view(), a = selected[key], b = data[a], v = key === "sram" ? varAt(a) : null, fixed = key === "flash" || (key === "sram" && !host.live());
      foot.hidden = false;
      const as = (k) => show(valueAt(data, a, k), k);
      foot.innerHTML = `<div><b>${place(a)}</b>${v ? `<span class="mem-name">${esc(v[0])}${a > v[1] ? ` + ${a - v[1]}` : ""}</span>` : ""}<span>${b} · 0x${hexN(b, 2)}${b >= 32 && b < 127 ? ` · ${esc(show(b, "char"))}` : ""}</span>
        <span class="reg-bits">${Array.from({ length: 8 }, (_, i) => `<button type="button" class="reg-bit${fixed ? " is-fixed" : ""}" data-bit="${7 - i}" data-on="${(b >> (7 - i)) & 1}" title="Bit ${7 - i}"${fixed ? " disabled" : ""}>${(b >> (7 - i)) & 1}</button>`).join("")}</span></div>
        <div><span>int <b>${as("int")}</b></span><span>long <b>${as("long")}</b></span><span>float <b>${as("float")}</b></span>${key === "sram" ? `<button type="button" class="spice-btn" data-do="stop">Parar quando…</button>` : ""}${fixed ? "" : "<small>Clique em um byte e digite em hexadecimal para mudar</small>"}</div>`;
    }

    /* ---------- variáveis ----------
       Com as informações do compilador (src, de arduino-dwarf.js), o tipo é o do código, e vetores, estruturas e ponteiros se
       abrem. Sem elas, só se sabe o tamanho, e a pessoa escolhe o tipo */
    const kindOf = (v) => host.get()?.kinds?.[v[0]] || KINDS[v[2]]?.[0];
    const D = root.ArduinoDwarf, src = () => symbols?.src, opened = new Set();
    let varRows = [], localRows = "", scope = [];
    // Tipo simples do código → o nome usado para mudar e mostrar o valor
    function kindFor(type) {
      const { types } = src(), s = D.simple(types, type), name = D.typeName(types, type);
      if (!s) return null;
      if (name === "bool" || name === "boolean") return "bool";
      if (name === "char") return "char";
      return s[1] === "f" ? "float" : { 1: ["byte", "int8"], 2: ["unsigned int", "int"], 4: ["unsigned long", "long"] }[s[0]]?.[s[1] === "i" ? 1 : 0] || null;
    }
    const nameAt = (real) => { const a = real - (chip.shift || 0), v = varAt(a); return v ? `${v[0]}${a > v[1] ? ` + ${a - v[1]}` : ""}` : null; };
    // Uma variável ou parte dela: { path, label, addr, type (do código) ou v (só o tamanho), depth, bits?, bytes? (local sem endereço) }
    function nodeOf(v) { const t = src()?.vars.find((x) => x[0] === v[1]); return { path: v[0], label: v[0], addr: v[1], size: v[2], v, depth: 0, type: t && D.sizeOf(src().types, t[1]) ? t[1] : undefined }; }
    function kidsOf(n) {
      if (n.type === undefined || n.bits) return [];
      const { types } = src(), name = (k) => (k[0] === "[" ? `${n.path}${k}` : `${n.path}.${k}`);
      let t = types[n.type];
      while (t.k === "d") t = types[t.t];
      if (t.k === "p" || t.k === "r") { // aponta para a SRAM: mostra o que há lá
        const to = textOf(n) && bytesAt(n) ? D.number(bytesAt(n), 0, t.s || 2, "u") - (chip.shift || 0) : 0, size = D.sizeOf(types, t.t);
        return size && to >= RAM[0] && to + size <= RAM[1] ? [{ path: `*${n.path}`, label: `*${n.label}`, addr: to, size, type: t.t, depth: n.depth + 1 }] : [];
      }
      return D.children(types, n.type).map((k) => ({ path: name(k.name), label: k.name, addr: n.addr === undefined ? undefined : n.addr + k.at, bytes: n.bytes && n.bytes.slice(k.at), size: D.sizeOf(types, k.type), type: k.type, bits: k.bits, depth: n.depth + 1 }));
    }
    const bytesAt = (n) => (n.addr !== undefined ? state && state.data.subarray(n.addr, n.addr + n.size) : n.bytes);
    function textOf(n) {
      if (n.addr !== undefined && !state) return "–";
      if (n.addr === undefined && !n.bytes) return "não guardada aqui";
      if (n.bits) return D.member(src().types, [n.bits[0], n.bits[1], 0, n.bits[3], n.bits[4]], bytesAt(n), 0, nameAt, 0);
      if (n.type !== undefined) return D.format(src().types, n.type, bytesAt(n), 0, nameAt);
      const { v } = n;
      return KINDS[v[2]] ? show(valueAt(state.data, v[1], kindOf(v)), kindOf(v)) : Array.from(bytesAt(n).subarray(0, 12), (b) => hexN(b, 2)).join(" ") + (v[2] > 12 ? " …" : "");
    }
    const editKind = (n) => (n.addr === undefined || n.bits ? null : n.type !== undefined ? kindFor(n.type) : KINDS[n.v[2]] ? kindOf(n.v) : null);

    const SVG = (d) => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    function rowsOf(n, prefix, out) {
      const key = `${prefix}${n.path}`, composite = n.type !== undefined && (() => { let t = src().types[n.type]; while (t.k === "d") t = src().types[t.t]; return ["s", "a", "p", "r"].includes(t.k); })(), open = composite && opened.has(key);
      out.push({ n, key, composite, open });
      if (open && n.depth < 6) for (const k of kidsOf(n)) rowsOf(k, prefix, out);
    }
    function rowHtml({ n, key, composite, open }) {
      const kind = editKind(n), type = n.type !== undefined ? `<span title="${esc(D.typeName(src().types, n.type))}">${esc(D.typeName(src().types, n.type))}</span>` : KINDS[n.v[2]] ? `<select aria-label="Tipo de ${esc(n.label)}" title="O compilador só disse o tamanho: escolha o tipo">${KINDS[n.v[2]].map((k) => `<option${k === kindOf(n.v) ? " selected" : ""}>${k}</option>`).join("")}</select>` : `<span>${n.v[2]} bytes</span>`;
      return `<div class="mem-var" data-key="${esc(key)}" style="--deep:${n.depth}"><span class="mem-label">${composite ? `<button type="button" class="mem-open" data-do="open" aria-expanded="${open}" aria-label="${open ? "Fechar" : "Abrir"} ${esc(n.label)}">▶</button>` : ""}<button type="button" class="mem-go" title="${n.addr === undefined ? "Está em registradores" : "Ver na SRAM"}"${n.addr === undefined ? " disabled" : ""}>${esc(n.label)}</button></span>${type}<span class="mem-at">${n.addr === undefined ? "" : addrText(n.addr)}</span><button type="button" class="mem-value" title="Mudar o valor"${kind ? "" : " disabled"}></button>${kind ? `<button type="button" class="reg-wave" data-do="wave" title="Pôr nas Formas de onda" aria-label="Curva de ${esc(n.label)}">${SVG("M2 12h4l3-7 4 14 3-7h6")}</button>` : "<span></span>"}${n.addr !== undefined && !n.bits ? `<button type="button" class="reg-wave" data-do="stop" title="Parar quando…" aria-label="Parar por ${esc(n.label)}">${SVG("M8.500 3.500h7l5 5v7l-5 5h-7l-5-5v-7zM9 12h6")}</button>` : "<span></span>"}</div>`;
    }
    // As funções do código em que o programa está parado
    function findScope() {
      const c = host.get(), at = host.live()?.paused && state && src() && !esp() ? D.here(src(), state, flash) : null;
      return at && c ? D.scopes(src(), state, at.at).map((f) => ({ fn: f.fn, line: at.line, vars: f.vars.map((v) => ({ path: v.name, label: v.name, type: v.type, size: D.sizeOf(src().types, v.type), addr: v.addr >= 0x20 ? v.addr : undefined, bytes: v.bytes, depth: 0 })) })) : [];
    }
    function buildVars() {
      const q = el("query").value.trim().toLowerCase();
      if (!symbols) { varsBox.innerHTML = `<p>${host.get()?.hexFile ? "Um .hex aberto de fora não traz os nomes das variáveis. Compile o código aqui para vê-los." : "Compile o programa para ver as variáveis pelo nome."}</p>`; varRows = []; return; }
      const all = symbols.vars.filter((v) => !q || v[0].toLowerCase().includes(q)), own = src() ? new Set(src().frames.flatMap((f) => f.vars.map((v) => v[0]))) : null, mine = all.filter((v) => !CORE.test(v[0])), core = all.filter((v) => CORE.test(v[0]));
      const make = (list, prefix) => { const out = []; for (const n of list) rowsOf(n, prefix, out); return out; };
      scope = findScope();
      const locals = scope.map((f, i) => ({ f, rows: make(f.vars.filter((n) => !q || n.label.toLowerCase().includes(q)), `${f.fn}/`), i })), a = make(mine.map(nodeOf), ""), b = make(core.map(nodeOf), "");
      const html = (list) => list.map(rowHtml).join("");
      localRows = signature();
      varsBox.innerHTML = (locals.length ? locals.map(({ f, rows, i }) => `<h4>${i ? "Chamada por" : "Em"} ${esc(f.fn)}${i ? "" : `, linha ${f.line}`}</h4>${rows.length ? html(rows) : `<p>${q ? "Nenhuma local com esse nome." : "Sem variáveis locais."}</p>`}`).join("") : src()?.frames.length && host.live() && !host.live().paused && own.size ? "<p>Pause para ver as variáveis locais da função em que o programa estiver.</p>" : "")
        + (a.length ? `<h4>Do seu programa</h4>${html(a)}` : `<p>${q ? "Nenhuma variável com esse nome." : "O programa não tem variáveis globais na SRAM. As que nunca mudam o compilador troca pelo valor."}</p>`) + (b.length ? `<h4>Do Arduino</h4>${html(b)}` : "");
      const rows = [...locals.flatMap((l) => l.rows), ...a, ...b];
      varRows = [...varsBox.querySelectorAll(".mem-var")].map((node, i) => ({ node, ...rows[i], value: node.querySelector(".mem-value"), text: null }));
      paintVars();
    }
    // Muda quando é preciso refazer as linhas, e não só os valores: outra função, ou um ponteiro aberto que aponta para outro lugar
    const signature = () => `${host.live()?.paused}|${scope.map((f) => `${f.fn}:${f.vars.map((v) => `${v.label}${v.addr ?? ""}`)}`)}|${varRows.filter((x) => x.open).map((x) => kidsOf(x.n).map((k) => k.addr).join()).join(";")}`;
    function drawVars() {
      if (varsBox.querySelector(".mem-value input")) return paintVars();
      const before = scope;
      scope = findScope();
      if (signature() !== localRows) return buildVars();
      // Os valores das locais são os de agora
      if (before.length) { const fresh = new Map(scope.flatMap((f) => f.vars.map((n) => [`${f.fn}/${n.path}`, n]))); for (const x of varRows) if (x.n.depth === 0 && fresh.has(x.key)) x.n = fresh.get(x.key); }
      paintVars();
    }
    function paintVars() {
      for (const x of varRows) {
        if (x.value.querySelector("input")) continue;
        const text = textOf(x.n);
        if (text !== x.text) { x.node.dataset.changed = String(x.text !== null && x.text !== "–"); x.text = x.value.textContent = text; x.value.title = text; x.value.classList.toggle("is-lost", x.n.addr === undefined && !x.n.bytes); } else if (!host.live()?.paused) x.node.dataset.changed = "false";
      }
    }
    function editVar(x) {
      const kind = editKind(x.n), input = Object.assign(document.createElement("input"), { value: show(valueAt(state.data, x.n.addr, kind), kind), spellcheck: false });
      let done = false;
      const end = (save) => {
        if (done) return;
        done = true;
        const names = x.n.type !== undefined && src().types[x.n.type].k === "e" ? src().types[x.n.type].v.find((v) => v[0].toLowerCase() === input.value.trim().toLowerCase()) : null;
        const bytes = save && bytesOf(names ? names[1] : input.value, kind);
        x.text = null; x.value.textContent = "";
        if (save && !bytes) host.toast(`Este valor não cabe em um ${kind}.`, "error"); else if (bytes) write("sram", x.n.addr, bytes);
        drawVars();
      };
      x.value.replaceChildren(input);
      input.select();
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); };
      input.onblur = () => end(false);
    }

    /* ---------- paradas ---------- */
    let lastHit = null;
    function drawStops() {
      const B = root.ArduinoBreaks, all = host.breaks.list();
      const html = (all.length ? `<div class="mem-stopbar"><button type="button" class="spice-btn" data-stops="on">Ligar todas</button><button type="button" class="spice-btn" data-stops="off">Desligar todas</button><button type="button" class="spice-btn" data-stops="clear">Apagar todas</button></div>` : `<p>Nenhuma parada. Para criar uma:</p><ul><li>na Flash, clique no endereço de uma instrução;</li><li>em Variáveis, na SRAM ou na janela de Registradores, clique em Parar quando….</li></ul>`)
        + all.map((b) => `<div class="mem-stop${lastHit?.id === b.id ? " is-hit" : ""}" data-id="${b.id}"><label><input type="checkbox"${b.on ? " checked" : ""}><span>${esc(B.describe(b, symbols))}${b.stale ? "<small>Desligada: o programa mudou, e este lugar pode ser outro.</small>" : lastHit?.id === b.id ? `<small>${esc(B.why(b, lastHit, symbols))}</small>` : ""}</span></label>${b.type === "pc" ? '<button type="button" class="spice-btn" data-stops="see">Ver</button>' : ""}<button type="button" class="spice-btn" data-stops="remove" aria-label="Apagar esta parada">Apagar</button></div>`).join("");
      if (el("stops").dataset.html !== html) { el("stops").dataset.html = html; el("stops").innerHTML = html; } // refazer sem mudar perderia o clique
    }
    el("stops").addEventListener("change", (e) => { const row = e.target.closest(".mem-stop"); if (row) host.breaks.toggle(Number(row.dataset.id), e.target.checked); });
    el("stops").addEventListener("click", (e) => {
      const what = e.target.closest("[data-stops]")?.dataset.stops, id = Number(e.target.closest(".mem-stop")?.dataset.id);
      if (what === "on" || what === "off") host.breaks.all(what === "on");
      else if (what === "clear") host.breaks.clear();
      else if (what === "remove") host.breaks.remove(id);
      else if (what === "see") { const i = asmIndex.get(host.breaks.list().find((b) => b.id === id).at); asm = true; setTab("flash"); if (i !== undefined) list.reveal(i); }
    });
    function askStop(anchor, n, a) { // n: variável ou parte dela; a: ou só um byte
      const v = n && { 0: n.path, 1: n.addr, 2: n.size }, kind = n && editKind(n), [size, t] = kind ? TYPE[kind] : [], add = (b) => { host.breaks.add(b); host.toast("Parada criada.", "success"); };
      if (v && !kind && esp()) return host.toast("Abra a variável e escolha uma parte dela: no ESP32, a parada é por valor, de até 4 bytes.", "info");
      if (v && !kind) return root.ArduinoBreaks.ask(anchor, { label: v[0], addr: v[1], bytes: v[2], var: n.v ? v[0] : undefined, access: true }, add); // vigia o conjunto; os valores são do primeiro byte
      root.ArduinoBreaks.ask(anchor, v ? { label: v[0], addr: v[1], size, kind: t, var: n.v ? v[0] : undefined, access: !esp() } : { label: `o byte ${place(a)}`, addr: a, access: !esp() }, add);
    }

    function draw() {
      const empty = tab === "flash" ? !hexText && "Compile o programa para ver a Flash." : tab === "sram" ? !state && "Rode a simulação para ver a SRAM." : "";
      box.hidden = tab === "vars" || tab === "stops" || !!empty;
      if (empty) { say(empty); foot.hidden = el("head").hidden = true; el("map").hidden = true; return; }
      if (tab !== "sram") say(""); // o aviso da pilha é da SRAM
      drawHead(); drawMap(); drawFoot();
      if (tab === "vars") drawVars(); else if (tab === "stops") drawStops(); else list.paint();
      const next = container.querySelector('[data-do="next"]'), n = copy && copy.key === view().key ? diffs().length : 0;
      next.hidden = !n; next.textContent = `${n} diferente${n === 1 ? "" : "s"} · próximo`;
    }
    const diffs = () => { const { data, from, to } = view(), out = []; for (let a = from; a < to; a++) if (data[a] !== copy.data[a]) out.push(a); return out; };
    function resize() { const { from, to } = view(); if (tab !== "vars" && tab !== "stops") list.size(tab === "flash" && asm ? asmRows.length : Math.ceil((to - from) / width())); draw(); }
    function setTab(next) {
      if (next !== tab) el("query").value = ""; // em Variáveis, a busca é um filtro
      tab = next; half = "";
      container.querySelectorAll("[data-tab]").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.tab === tab)); b.setAttribute("aria-selected", String(b.dataset.tab === tab)); });
      const here = [tab, tab === "flash" && !asm ? "flashhex" : ""];
      container.querySelectorAll(".mem-group").forEach((g) => { g.hidden = !g.dataset.for.split(" ").some((x) => here.includes(x)); });
      container.querySelector(".mem-tools").hidden = tab === "vars" || tab === "stops";
      el("find").style.visibility = tab === "stops" ? "hidden" : "";
      el("stops").hidden = tab !== "stops";
      varsBox.hidden = tab !== "vars";
      el("query").placeholder = tab === "vars" ? "Filtrar pelo nome" : tab === "flash" ? "Função ou endereço" : 'Nome, 0x0106, 42 ou "texto"';
      if (tab === "vars") buildVars();
      resize();
      if (tab === "flash" && asm) showPc(true);
    }
    function showPc(force) { const i = state && asmIndex.get(state.pc * 2); if (i !== undefined && i !== null && (force || (follow && !(host.live() && !host.live().paused && list.busy)))) list.reveal(i); else if (tab === "flash") list.paint(); } // com o mouse em cima, a lista não foge dele
    function select(a, reveal = true) {
      const { from, to, key } = view();
      half = "";
      selected[key] = Math.min(to - 1, Math.max(from, a));
      if (reveal) list.reveal(Math.floor((selected[key] - from) / width())); else list.paint();
      drawFoot();
    }

    /* ---------- escrever ---------- */
    function write(key, addr, bytes) {
      if (key === "eeprom") {
        eeprom = eeprom.slice();
        bytes.forEach((b, i) => { if (addr + i < eeprom.length) eeprom[addr + i] = b; });
        host.setEeprom(eeprom);
        if (host.live()) host.order({ act: "write", where: "eeprom", addr, bytes });
        return draw();
      }
      if (!host.live() || !state) return host.toast("Rode a simulação para mudar a SRAM.", "info");
      state.data = state.data.slice();
      bytes.forEach((b, i) => { state.data[addr + i] = b; });
      host.order({ act: "write", where: "sram", addr, bytes });
      draw();
    }

    /* ---------- ações ---------- */
    container.addEventListener("click", (e) => {
      const b = e.target.closest("button"), act = b?.dataset.do, byte = e.target.closest("i[data-a]"), go = e.target.closest("[data-go]"), row = e.target.closest(".mem-var"), x = row && varRows.find((r) => r.node === row);
      if (b?.dataset.tab) return setTab(b.dataset.tab);
      if (byte) { select(Number(byte.dataset.a), false); return box.focus({ preventScroll: true }); }
      if (go) { const i = asmIndex.get(Number(go.dataset.go)); if (i !== undefined) list.reveal(i); return; }
      if (b?.dataset.bit !== undefined) { const { data, key } = view(), a = selected[key]; return write(key, a, [data[a] ^ (1 << Number(b.dataset.bit))]); }
      if (act === "open") { if (opened.has(x.key)) opened.delete(x.key); else opened.add(x.key); return buildVars(); }
      if (x && b?.classList.contains("mem-go")) { const a = x.n.addr; selected.sram = Math.max(RAM[0], a); setTab("sram"); if (state) select(a); return; }
      if (x && b?.classList.contains("mem-value") && !b.querySelector("input")) return state && host.live() ? editVar(x) : host.toast("Rode a simulação para mudar uma variável.", "info");
      if (act === "stop") { if (x) return askStop(b, x.n); const a = selected.sram, v = varAt(a), n = v && nodeOf(v); return askStop(b, n && editKind(n) ? n : null, a); }
      const gutter = e.target.closest("[data-break]");
      if (gutter) { host.breaks.flip(Number(gutter.dataset.break), symbols); return; }
      if (act === "wave") { const [size, t] = TYPE[editKind(x.n)]; return host.wave({ key: `mem(${x.n.path.toLowerCase()}@${x.n.addr},${t}${size})`, label: x.n.path, addr: x.n.addr, size, kind: t }); }
      if (act === "asm" || act === "bytes") { asm = act === "asm"; container.querySelector('[data-do="asm"]').setAttribute("aria-pressed", String(asm)); container.querySelector('[data-do="bytes"]').setAttribute("aria-pressed", String(!asm)); return setTab("flash"); }
      if (act === "follow") { follow = !follow; b.setAttribute("aria-pressed", String(follow)); return showPc(); }
      if (act === "compare") {
        const { data, key } = view();
        copy = copy ? null : { key, data: data.slice() };
        b.setAttribute("aria-pressed", String(!!copy));
        if (copy) host.toast("Cópia guardada. Os bytes que mudarem daqui em diante ficam marcados.", "info");
        return draw();
      }
      if (act === "next") { const d = diffs(), a = selected[view().key]; if (d.length) select(d.find((y) => y > a) ?? d[0]); return; }
      if (act === "save") {
        const url = URL.createObjectURL(new Blob([eeprom], { type: "application/octet-stream" }));
        Object.assign(document.createElement("a"), { href: url, download: esp() ? "nvs.bin" : "eeprom.bin" }).click();
        return setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      if (act === "load") el("file").click();
    });
    el("file").onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f) return;
      const bytes = new Uint8Array(await f.arrayBuffer()), text = bytes[0] === 58 ? new TextDecoder("latin1").decode(bytes) : null; // ":" é um .eep, em texto
      if (!text && bytes.length > eeprom.length) return host.toast(`Este arquivo é maior que a ${esp() ? "partição nvs" : "EEPROM"}: não é desta placa.`, "error");
      const all = text ? hexBytes(text, eeprom.length) : new Uint8Array(eeprom.length).fill(0xff);
      if (!text) all.set(bytes);
      write("eeprom", 0, [...all]);
      host.toast(`${f.name} carregado na ${esp() ? "NVS" : "EEPROM"}.`, "success");
    };
    varsBox.addEventListener("change", (e) => {
      const node = e.target.closest(".mem-var"), x = node && varRows.find((r) => r.node === node);
      if (!x) return;
      host.set({ kinds: { ...host.get()?.kinds, [x.n.v[0]]: e.target.value } });
      x.text = null;
      paintVars();
    });
    el("cols").onchange = (e) => { cols = Number(e.target.value); resize(); };
    el("base").onchange = (e) => { base = e.target.value; resize(); };
    el("heat").onchange = (e) => { heat = e.target.value; list.paint(); };
    el("query").addEventListener("input", () => { if (tab === "vars") buildVars(); });
    el("query").addEventListener("keydown", (e) => e.stopPropagation());
    el("find").onsubmit = (e) => {
      e.preventDefault();
      const text = el("query").value.trim();
      if (!text || tab === "vars") return;
      const { data, from, to, key } = view();
      if (tab === "flash" && asm) {
        const f = [...(symbols?.funcs || []), ...(symbols?.tables || [])], hit = f.find((x) => x[0].toLowerCase() === text.toLowerCase()) || f.find((x) => x[0].toLowerCase().includes(text.toLowerCase())), at = hit ? hit[1] : /^0x[\da-f]+$/i.test(text) ? Number(text) & ~1 : null;
        const i = at === null ? undefined : asmIndex.get(at) ?? asmIndex.get(at - 2);
        if (i === undefined) return host.toast("Não encontrei essa função nem esse endereço.", "info");
        follow = false; container.querySelector('[data-do="follow"]').setAttribute("aria-pressed", "false");
        return list.reveal(i);
      }
      const again = lastFind.text === text && lastFind.key === key, hit = find(text, data.subarray(0, to), { names: key === "sram" ? symbols?.vars : key === "flash" && !esp() ? symbols?.funcs : [], shift: esp() ? (key === "sram" ? chip.shift : key === "flash" ? 0x10000 : 0x9000) : 0, from: again ? selected[key] + 1 : from, base: from });
      lastFind = { text, key };
      if (!hit) return host.toast("Não encontrei nesta memória.", "info");
      select(hit.addr);
    };
    // Setas andam pelos bytes; dois dígitos hexadecimais mudam o selecionado
    box.addEventListener("keydown", (e) => {
      if (tab === "flash" && asm) return;
      const { key, data } = view(), a = selected[key], move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -width(), ArrowDown: width() }[e.key];
      if (move) { e.preventDefault(); e.stopPropagation(); return select(a + move); }
      if (e.ctrlKey || e.metaKey || !/^[\da-f]$/i.test(e.key)) { if (e.key === "Escape" && half) { half = ""; e.stopPropagation(); list.paint(); } return; }
      e.preventDefault(); e.stopPropagation();
      if (key === "flash") return host.toast("A Flash só muda compilando.", "info");
      if (key === "sram" && !host.live()) return host.toast("Rode a simulação para mudar a SRAM.", "info");
      if (!half) { half = e.key.toUpperCase(); return list.paint(); }
      const value = parseInt(half + e.key, 16);
      half = "";
      if (value !== data[a]) write(key, a, [value]);
      select(a + 1);
    });
    new ResizeObserver(() => { if (box.clientHeight) list.paint(); }).observe(box);
    setTab("sram");

    return {
      sync,
      setState(s) {
        const now = performance.now(), still = host.live()?.paused, first = !state;
        if (s.written) for (const k of s.read ? ["written", "read"] : ["written"]) { if (still) heats[k].fill(0); s[k].forEach((on, a) => { if (on) heats[k][a] = now; }); }
        state = s;
        if (s.eeprom) eeprom = s.eeprom;
        if (first) resize(); else draw();
        if (tab === "flash" && asm) showPc();
      },
      setEeprom(bytes) { eeprom = bytes; if (tab === "eeprom") draw(); },
      refresh: draw, resize,
      // A lista mudou, ou uma parada valeu (hit) ou deixou de valer (null)
      stops(hit) { if (hit !== undefined) lastHit = hit; const n = host.breaks.list().filter((b) => b.on).length; container.querySelector('[data-tab="stops"]').textContent = n ? `Paradas (${n})` : "Paradas"; draw(); },
      // A simulação começou de novo
      clear() { state = null; heats.written.fill(0); heats.read.fill(0); draw(); }
    };
  }

  root.ArduinoMemory = { mount, toBase64, fromBase64, hexBytes };
})(typeof window !== "undefined" ? window : globalThis);
