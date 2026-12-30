/* =========================================================================
   SPICE Studio — arduino/arduino-registers.js
   Janela de Registradores do Arduino e do ESP32: cada bit do chip, com nome e explicação, o que mudou desde a última
   parada, edição, passo a passo e curvas. O mapa está em atmega328p-map.js e em
   ../esp32/esp32-map.js (M.wide: bits de cada registrador, se não são 8 ou 16; M.dataOf: onde os valores estão no estado); o estado vem do Worker, numa cópia.
   Exposto em window.ArduinoRegisters (edit também em module.exports, para testes).
========================================================================= */
(function (root) {
  "use strict";

  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  /* O que escrever para inverter um bit: { value } ou { reason }, se não dá. value: o registrador agora */
  function flip(r, bit, value) {
    const info = r.bits?.[(r.size || 8) - 1 - bit], mask = 1 << bit;
    if (r.readOnly || info?.fixed) return { reason: "Só o chip muda este valor." };
    if (r.bits && !info) return { reason: "Bit reservado." };
    if (r.toggles) return { value: mask }; // PINx: escrever 1 inverte a saída
    const flags = (r.bits || []).reduce((m, b) => m | (b?.clears ? 1 << b.bit : 0), 0);
    if (info?.clears) return value & mask ? { value: ((value & ~flags) | mask) >>> 0 } : { reason: "Só o chip põe este bit em 1. Clicar nele em 1 escreve 1, e isso o zera." };
    return { value: ((value & ~flags) ^ mask) >>> 0 };
  }
  // "0x1F", "0b101", "31" → número, ou null
  function parse(text, wide) {
    const t = String(text).trim().replace(/[\s_]/g, ""), v = /^0x[\da-f]+$/i.test(t) || /^0b[01]+$/i.test(t) || /^\d+$/.test(t) ? Number(t) : NaN;
    return v >= 0 && v <= (wide === 32 ? 0xffffffff : wide ? 0xffff : 0xff) ? v : null; // wide: 32, ou verdadeiro para 16 bits
  }
  const hexOf = (v, wide) => `0x${v.toString(16).toUpperCase().padStart(wide === 32 ? 8 : wide ? 4 : 2, "0")}`, wideOf = (r) => (r.size === 32 ? 32 : r.wide);

  if (typeof module !== "undefined" && module.exports) { module.exports = { flip, parse, hexOf }; return; }

  const ICON = {
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3.600"/>',
    step: '<path d="M5 12h9M10.500 7.500L15 12l-4.500 4.500M19 6v12"/>', over: '<path d="M4 14a7.500 7.500 0 0 1 14.500-2.500M19 6v5.500h-5.500"/><circle cx="11.500" cy="18" r="1.600" fill="currentColor"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.340-5.660L4 8.500M4 3.500v5h5"/>', wave: '<path d="M2 12h4l3-7 4 14 3-7h6"/>', stop: '<path d="M8.500 3.500h7l5 5v7l-5 5h-7l-5-5v-7z"/><path d="M9 12h6"/>'
  };
  const icon = (name) => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

  /* host: { get() → componente, set(mudanças), live() → null | { paused }, run(), pause(), order(ordem), reset(), wave(curva), breaks → lista de arduino-breaks.js, toast } */
  function mount(container, host) {
    const mapOf = () => { const chip = root.AvrChips.ofPart(host.get()); return root[chip.map || chip.name]; }; // ATmega328P, ATmega2560, ESP32 ou ESP32S3
    let M = mapOf();
    const OPEN = new Set(["fav", "portb", "portd", "timer1", "gpio", "ledc"]);
    let state = null, before = null, filter = "all", query = "", rows = [], groups = [];

    container.innerHTML = `
      <div class="ard-bar">
        <button type="button" class="spice-btn spice-btn-primary" data-do="run"></button>
        <button type="button" class="spice-btn" data-do="step" title="Executa uma instrução, com o circuito junto">${icon("step")}Instrução</button>
        <button type="button" class="spice-btn" data-do="over" title="Se a próxima instrução chama uma função, roda até ela voltar">${icon("over")}Pular função</button>
        <button type="button" class="spice-btn" data-do="reset" title="Começar o programa de novo, sem parar o circuito">${icon("reset")}Reiniciar</button>
      </div>
      <div class="ard-bar reg-find">
        <input type="search" class="spice-inp" data-role="query" placeholder="Buscar nome, bit ou endereço" aria-label="Buscar registrador">
        <div class="reg-filter" role="group" aria-label="Mostrar">${[["all", "Todos"], ["changed", "Mudaram"], ["fav", "Favoritos"]].map(([id, t]) => `<button type="button" class="spice-btn" data-filter="${id}" aria-pressed="${id === "all"}">${t}</button>`).join("")}</div>
      </div>
      <div class="reg-cpu" data-role="cpu"><span><i data-cpu="pcname">PC</i> <b data-cpu="pc">–</b></span><span><i data-cpu="spname">SP</i> <b data-cpu="sp">–</b></span><span>Ciclos <b data-cpu="cycles">–</b></span><span>t = <b data-cpu="time">–</b></span><span class="reg-sreg" data-role="sreg"></span></div>
      <div class="reg-list" data-role="list"></div>`;
    const el = (role) => container.querySelector(`[data-role="${role}"]`), list = el("list"), cpu = (k) => container.querySelector(`[data-cpu="${k}"]`);
    const favorites = () => new Set(host.get()?.favorites || []);

    /* ---------- desenho ---------- */
    function bitCells(r) {
      const n = r.size || (r.wide ? 16 : 8);
      return Array.from({ length: n }, (_, i) => {
        const bit = n - 1 - i, info = r.bits?.[i], none = r.bits && !info;
        const tip = none ? "Reservado" : `${info ? `${info.name}${info.text ? `: ${info.text}` : ""}` : `Bit ${bit}`}${info?.clears ? " Zera ao receber 1." : info?.fixed || r.readOnly ? " Só o chip muda." : ""}`;
        return `<button type="button" class="reg-bit${none ? " is-none" : ""}${info?.fixed || r.readOnly ? " is-fixed" : ""}${info?.clears ? " is-clear" : ""}" data-bit="${bit}" title="${esc(tip)}" aria-label="${esc(tip)}"${none ? " disabled" : ""}></button>`;
      }).join("");
    }
    const rowHtml = (r) => `<div class="reg-row${r.off ? " is-off" : ""}" data-reg="${r.id}">
        <button type="button" class="reg-star" data-do="star" title="Fixar no topo" aria-label="Fixar ${r.name} no topo">★</button>
        <span class="reg-name" title="${esc(r.text + (r.off ? " O emulador ainda não simula este registrador." : ""))}">${r.name}</span><span class="reg-addr">${r.addr >= 0xc0000000 ? "" : hexOf(r.addr)}</span>
        <button type="button" class="reg-hex" data-do="edit" title="${r.readOnly ? "Só o chip muda este valor" : "Mudar o valor"}"${r.readOnly ? " disabled" : ""}></button><span class="reg-dec"></span>
        <span class="reg-bits${r.size === 32 ? " is-long" : r.wide ? " is-wide" : ""}">${bitCells(r)}</span>
        <button type="button" class="reg-wave" data-do="wave" title="Pôr nas Formas de onda. Com Shift, clique em um bit para a curva dele" aria-label="Curva de ${r.name}">${icon("wave")}</button>
        ${M.wide === 32 ? "" : `<button type="button" class="reg-wave" data-do="stop" title="Parar quando…" aria-label="Parar por ${r.name}">${icon("stop")}</button>`}</div>`;

    function build() {
      M = mapOf();
      const fav = favorites(), pinned = [...fav].map((id) => M.BY_ID.get(id)).filter(Boolean);
      const all = [...(pinned.length ? [{ id: "fav", title: "Favoritos", regs: pinned }] : []), ...M.GROUPS, ...(M.CORE.length ? [{ id: "core", title: "R0 a R31, X, Y e Z", regs: M.CORE }] : [])];
      list.innerHTML = all.map((g) => `<section class="reg-group" data-group="${g.id}"><button type="button" class="reg-title" data-do="fold"><i aria-hidden="true">▶</i><b>${esc(g.title)}</b><span data-role="summary"></span></button><div class="reg-rows">${g.regs.map(rowHtml).join("")}</div></section>`).join("");
      container.dataset.wide = String(M.wide || "");
      if (M.SREG) el("sreg").innerHTML = `SREG ${M.SREG.bits.map((b) => `<button type="button" class="reg-bit" data-bit="${b.bit}" title="${esc(`${b.name}: ${b.text}`)}"><small>${b.name}</small><span></span></button>`).join("")}`; else el("sreg").innerHTML = "";
      groups = [...list.querySelectorAll(".reg-group")].map((node) => ({ node, id: node.dataset.group, summary: node.querySelector('[data-role="summary"]') }));
      rows = [...list.querySelectorAll(".reg-row")].map((node) => ({ node, r: M.BY_ID.get(node.dataset.reg), group: node.closest(".reg-group"), hex: node.querySelector(".reg-hex"), dec: node.querySelector(".reg-dec"), bits: [...node.querySelectorAll(".reg-bit")], value: null, diff: null }));
      rows.forEach((x) => x.node.querySelector(".reg-star").setAttribute("aria-pressed", String(fav.has(x.r.id))));
      layout();
    }

    const dataOf = (s) => (M.dataOf ? M.dataOf(s) : s.data);
    const changed = (r) => (state && before ? M.valueOf(dataOf(state), r) ^ M.valueOf(before, r) : 0);
    function matches(r) {
      const q = query.toLowerCase();
      return !q || r.name.toLowerCase().includes(q) || hexOf(r.addr).toLowerCase() === q || (r.bits || []).some((b) => b?.name.toLowerCase().includes(q));
    }
    // Quais linhas e grupos aparecem
    function layout() {
      const fav = favorites(), hunting = filter !== "all" || !!query;
      const shown = new Map();
      for (const x of rows) {
        const id = x.group.dataset.group, see = matches(x.r) && (filter === "all" || (id !== "fav" && (filter === "fav" ? fav.has(x.r.id) : changed(x.r) !== 0)));
        if (x.node.hidden === see) x.node.hidden = !see;
        if (see) shown.set(id, (shown.get(id) || 0) + 1);
      }
      for (const g of groups) {
        const some = shown.has(g.id), open = some && (hunting || OPEN.has(g.id));
        g.node.hidden = !some;
        g.node.dataset.open = String(open);
        g.node.querySelector(".reg-title").setAttribute("aria-expanded", String(open));
      }
      draw();
    }
    function drawBits(bits, value, diff) {
      bits.forEach((b) => {
        const on = (value >> Number(b.dataset.bit)) & 1, text = b.lastElementChild || b;
        if (!b.disabled || b.title !== "Reservado") text.textContent = on;
        b.dataset.on = on; b.dataset.changed = (diff >> Number(b.dataset.bit)) & 1;
      });
    }
    function draw() {
      const live = host.live(), run = container.querySelector('[data-do="run"]'), going = live && !live.paused;
      const label = going ? "Pausar" : "Rodar";
      if (run.dataset.label !== label) { run.dataset.label = label; run.innerHTML = `${icon(going ? "pause" : "play")}${label}`; }
      container.dataset.live = String(!!live);
      for (const k of ["step", "over"]) container.querySelector(`[data-do="${k}"]`).disabled = !live;
      container.querySelector('[data-do="over"]').hidden = M.wide === 32;
      if (!state) return;
      const data = dataOf(state), set = (k, t) => { const n = cpu(k); if (n.textContent !== t) n.textContent = t; };
      const [first, second] = M.head ? M.head(state).map(([name, v]) => [name, hexOf(v >>> 0, 32)]) : [["PC", hexOf(state.pc * 2, true)], ["SP", hexOf(data[0x5d] | (data[0x5e] << 8), true)]];
      set("pcname", first[0]); set("pc", first[1]); set("spname", second[0]); set("sp", second[1]);
      set("cycles", String(state.cycles).replace(/\B(?=(\d{3})+$)/g, " ")); set("time", root.SpiceUtils.formatSI(state.time, "s", 5));
      if (M.SREG) drawBits([...el("sreg").querySelectorAll(".reg-bit")], data[0x5f], changed(M.SREG));
      for (const g of groups) if (!g.node.hidden && g.id !== "fav") { const t = M.summary(g.id, data); if (g.summary.textContent !== t) g.summary.textContent = t; }
      for (const x of rows) {
        if (x.node.hidden || x.group.dataset.open !== "true") continue;
        const v = M.valueOf(data, x.r), diff = changed(x.r);
        if (v === x.value && diff === x.diff) continue;
        x.value = v; x.diff = diff;
        if (!x.hex.querySelector("input")) x.hex.textContent = hexOf(v, wideOf(x.r));
        x.dec.textContent = v;
        x.node.dataset.changed = String(diff !== 0);
        drawBits(x.bits, v, diff);
      }
    }

    /* ---------- ações ---------- */
    const mark = () => { before = state ? dataOf(state) : null; }; // daqui em diante, o que mudar fica colorido
    function write(r, value) {
      if (!host.live()) return host.toast("Rode a simulação para mudar um registrador.", "info");
      if (host.live().paused) mark();
      host.order({ act: "poke", addr: r.addr, value, wide: r.wide });
    }
    function edit(x) {
      const r = x.r, input = Object.assign(document.createElement("input"), { value: x.hex.textContent, spellcheck: false });
      let done = false;
      const end = (save) => {
        if (done) return;
        done = true;
        const v = parse(input.value, wideOf(r));
        x.value = null;
        x.hex.textContent = hexOf(M.valueOf(dataOf(state), r), wideOf(r));
        if (save && v === null) host.toast(`Escreva um número de 0 a ${r.size === 32 ? 4294967295 : r.wide ? 65535 : 255}, como 32, 0x20 ou 0b100000.`, "error"); else if (save) write(r, v);
      };
      x.hex.replaceChildren(input);
      input.select();
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); };
      input.onblur = () => end(false);
    }
    const curve = (r, bit) => { const name = bit === undefined ? r.id : `${r.id}.${bit}`; return { key: `reg(${name})`, label: bit === undefined ? r.name : r.bits?.[(r.size || 8) - 1 - bit]?.name || `${r.name}.${bit}`, addr: r.addr, wide: r.wide, bit, ...(r.size ? { size: 4, kind: "u", reg: true } : {}) }; };

    container.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-filter]"), bit = e.target.closest(".reg-bit"), act = e.target.closest("[data-do]")?.dataset.do, node = e.target.closest(".reg-row"), x = node && rows.find((q) => q.node === node);
      if (chip) {
        filter = chip.dataset.filter;
        container.querySelectorAll("[data-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b === chip)));
        return layout();
      }
      if (bit && state) {
        const r = x ? x.r : M.SREG, n = Number(bit.dataset.bit);
        if (e.shiftKey) return host.wave(curve(r, n));
        const next = flip(r, n, M.valueOf(dataOf(state), r));
        return next.reason ? host.toast(next.reason, "info") : write(r, next.value);
      }
      if (act === "run") { const l = host.live(); if (!l) host.run(); else host.pause(); }
      else if (act === "step" || act === "over") { mark(); host.order({ act }, true); }
      else if (act === "reset") { mark(); host.reset(); }
      else if (act === "fold") { const id = e.target.closest(".reg-group").dataset.group; if (OPEN.has(id)) OPEN.delete(id); else OPEN.add(id); layout(); }
      else if (act === "star") { const f = favorites(); if (f.has(x.r.id)) f.delete(x.r.id); else f.add(x.r.id); host.set({ favorites: f.size ? [...f] : undefined }); OPEN.add("fav"); build(); }
      else if (act === "edit" && state && !x.hex.querySelector("input")) edit(x);
      else if (act === "wave") host.wave(curve(x.r));
      else if (act === "stop") root.ArduinoBreaks.ask(e.target.closest("button"), { label: x.r.name, addr: x.r.addr, wide: x.r.wide || undefined, access: x.r.group !== "core" }, (b) => { host.breaks.add(b); host.toast("Parada criada. A lista está na janela de Memória, em Paradas.", "success"); }, (x.r.bits || []).filter(Boolean));
    });
    el("query").oninput = (e) => { query = e.target.value.trim(); layout(); };
    el("query").addEventListener("keydown", (e) => e.stopPropagation());
    build();

    return {
      setState(s) { if (M.dataOf && !dataOf(s)) return; state = s; before ||= dataOf(s); if (filter === "changed") layout(); else draw(); },
      // Voltou a andar: o que mudar daqui em diante é novidade
      resumed() { mark(); draw(); },
      refresh: draw,
      sync() { if (mapOf() !== M) this.clear(); }, // outra placa
      // Outro circuito, ou a simulação recomeçou
      clear() { state = before = null; rows.forEach((x) => { x.value = null; }); build(); }
    };
  }

  root.ArduinoRegisters = { mount, flip, parse, hexOf };
})(typeof window !== "undefined" ? window : globalThis);
