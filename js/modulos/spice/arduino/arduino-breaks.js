/* =========================================================================
   SPICE Studio — arduino/arduino-breaks.js
   Paradas do Arduino: a lista guardada com o circuito, o que cada uma quer dizer em português, o ajuste quando o programa
   é compilado de novo e a janelinha de criar. Quem confere, a cada instrução, é o arduino-core.js, no Worker.
   Exposto em window.ArduinoBreaks (as funções sem tela também em module.exports, para testes).

   { id, on, stale?, type: "line", line, style? } · { ..., type: "pc", at, fn?, offset? } · { ..., type: "access", label, from, to, read, write, var? }
   { ..., type: "value", label, op, value, addr, wide?, bit?, size?, kind?, var? }     stale: o programa mudou, e ela foi desligada
   style: "idf" numa parada do código em ESP-IDF; cada estilo do ESP32 tem as próprias linhas
========================================================================= */
(function (root) {
  "use strict";

  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const Dwarf = () => root.ArduinoDwarf || (typeof require === "function" ? require("./arduino-dwarf.js") : null);
  const hex = (v, n = 4) => `0x${v.toString(16).toUpperCase().padStart(n, "0")}`;
  const OPS = { change: "mudar", eq: "for igual a", ne: "for diferente de", gt: "for maior que", lt: "for menor que" };
  const ACCESS = { write: "o programa escrever", read: "o programa ler", both: "o programa ler ou escrever" };

  // A função em que está um endereço da Flash: { fn, offset } ou null
  function functionAt(at, symbols) {
    let best = null;
    for (const [name, from, size] of symbols?.funcs || []) if (from <= at && (!best || from >= best[1]) && (!size || at < from + size)) best = [name, from];
    return best && { fn: best[0], offset: at - best[1] };
  }
  // "loop, linha 45 (0x077A)", ou só a função e o endereço em código de biblioteca
  const place = (at, symbols) => { const src = symbols?.src, line = src && Dwarf().lineAt(src, at), own = line && src.frames.filter((x) => x.ranges.some(([a, b]) => at >= a && at < b)).sort((a, b) => b.level - a.level)[0]; if (line) return `${own ? `${own.fn}, ` : ""}linha ${line} (${hex(at)})`; const f = functionAt(at, symbols); return `${f ? `${f.fn} ` : ""}(${hex(at)})`; };

  function describe(b, symbols) {
    if (b.type === "line") return `Na linha ${b.line}`;
    if (b.type === "pc") return `Ao chegar em ${place(b.at, symbols)}`;
    if (b.type === "access") return `Quando ${ACCESS[b.read && b.write ? "both" : b.read ? "read" : "write"]} ${b.label}`;
    return `Quando ${b.label} ${OPS[b.op]}${b.op === "change" ? "" : ` ${b.value}`}`;
  }
  // hit: o que o Worker devolveu
  function why(b, hit, symbols) {
    if (!b) return "Parou em uma parada";
    if (b.type === "line" || b.type === "pc") return `Chegou em ${place(hit.at, symbols)}`;
    const where = `em ${place(hit.at, symbols)}`;
    if (b.type === "access") return `${hit.write ? "Escrita" : "Leitura"} de ${b.label}${b.to > b.from ? `, no byte ${hex(hit.addr)}` : ""}, ${where}`;
    return `${b.label} passou de ${hit.old} para ${hit.value}, ${where}`;
  }

  /* O programa mudou: as variáveis e o começo das funções são achados pelo nome; o resto que dependia de endereço é
     desligado, para não parar no lugar errado. Devolve { breaks, lost } */
  function remap(breaks, symbols) {
    let lost = 0;
    const ram = symbols?.data?.[0] ?? 0x100; // abaixo disso são os registradores
    const off = (b) => { if (b.on) lost++; return { ...b, on: false, stale: true }; };
    const list = breaks.map((b) => {
      if (b.type === "line") return b; // o editor já a moveu com o texto
      if (b.type === "pc") {
        const f = b.offset === 0 && symbols?.funcs.find((x) => x[0] === b.fn);
        return f ? { ...b, at: f[1] } : off(b);
      }
      if (b.type === "value" && b.addr < ram || b.type === "access" && b.to < ram) return b; // registradores não mudam de lugar
      const v = b.var && symbols?.vars.find((x) => x[0] === b.var);
      if (!v) return off(b);
      if (b.type === "access") return { ...b, from: v[1], to: v[1] + v[2] - 1 };
      return v[2] >= (b.size || 1) ? { ...b, addr: v[1] } : off(b);
    });
    return { breaks: list, lost };
  }

  /* O texto do código mudou: as paradas por linha andam com ele. O que está antes do trecho mexido fica; o que está depois
     anda o tanto de linhas que entrou ou saiu; o que está no meio fica na primeira linha mexida */
  function shift(breaks, before, after) {
    const a = before.split("\n"), b = after.split("\n");
    let head = 0, tail = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const moved = b.length - a.length, seen = new Set();
    return breaks.map((x) => (x.type !== "line" || x.line <= head || (!moved && x.line <= a.length) ? x : { ...x, line: x.line > a.length - tail ? x.line + moved : Math.min(head + 1, b.length) }))
      .filter((x) => x.type !== "line" || (!seen.has(x.line) && seen.add(x.line)));
  }

  // "-3", "0x1F" ou "2,5" → número que cabe no alvo, ou null
  function parseValue(text, { wide, bit, size, kind }) {
    const s = String(text).trim().replace(",", "."), n = s === "" ? NaN : Number(s), bytes = size || (wide ? 2 : 1);
    if (!Number.isFinite(n)) return null;
    if (kind === "f") return Math.fround(n);
    const top = bit !== undefined ? 2 : 2 ** (8 * bytes), low = kind === "i" ? -top / 2 : 0;
    return Number.isInteger(n) && n >= low && n < (kind === "i" ? top / 2 : top) ? n : null;
  }

  /* A lista de um circuito. host: { get() → componente, set(mudanças) }; changed() é chamado depois de cada mudança */
  function store(host, changed) {
    const list = () => host.get()?.breaks || [], style = () => host.get()?.style;
    const save = (breaks) => { host.set({ breaks: breaks.length ? breaks : undefined }); changed(); };
    const same = (a, b) => ["type", "at", "from", "to", "read", "write", "addr", "bit", "wide", "size", "kind", "op", "value", "line", "style"].every((k) => a[k] === b[k]);
    return {
      list,
      lines: () => list().filter((b) => b.type === "line" && b.style === style()), // as do código à vista
      add(b) {
        const old = list().find((x) => same(x, b));
        if (old) return save(list().map((x) => (x === old ? { ...x, on: true, stale: undefined } : x)));
        const id = 1 + list().reduce((m, x) => Math.max(m, x.id), 0);
        save([...list(), { id, on: true, ...b }]);
      },
      toggle(id, on) { save(list().map((x) => (x.id === id ? { ...x, on, stale: undefined } : x))); },
      all(on) { save(list().map((x) => (on && x.stale ? x : { ...x, on }))); },
      remove(id) { save(list().filter((x) => x.id !== id)); },
      clear() { save([]); },
      // Uma linha do código: cria ou tira
      line(line) { const old = this.lines().find((x) => x.line === line); if (old) this.remove(old.id); else this.add({ type: "line", line, ...(style() ? { style: style() } : {}) }); },
      moved(before, after) { const mine = this.lines(), now = shift(list().filter((x) => x.type !== "line" || mine.includes(x)), before, after).concat(list().filter((x) => x.type === "line" && !mine.includes(x))); if (now.some((x, i) => x !== list()[i]) || now.length !== list().length) save(now); },
      // Um clique na margem do assembly: cria ou tira
      flip(at, symbols) { const old = list().find((x) => x.type === "pc" && x.at === at && !x.stale); if (old) this.remove(old.id); else this.add({ type: "pc", at, ...functionAt(at, symbols) }); }
    };
  }

  const api = { describe, why, remap, shift, place, parseValue, functionAt, store };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }

  /* Janelinha "Parar quando…", ao lado do botão. target: { label, addr, wide?, bit?, size?, kind?, var?, bytes?, access? }
     bits: [{ name, bit }] para escolher um bit só; access: dá para vigiar leituras e escritas */
  function ask(anchor, target, add, bits = []) {
    document.getElementById("ard-break-pop")?.remove();
    const pop = Object.assign(document.createElement("form"), { id: "ard-break-pop", className: "spice-expr-pop ard-break-pop" }), counter = [0x46, 0x84, 0xb2, 0x94, 0xa4, 0x124].includes(target.addr) && target.bit === undefined;
    pop.innerHTML = `<b>Parar quando</b>
      ${bits.length ? `<select data-role="what" aria-label="O quê"><option value="">${esc(target.label)}</option>${bits.map((b) => `<option value="${b.bit}">${esc(b.name)}</option>`).join("")}</select>` : `<span>${esc(target.label)}</span>`}
      <select data-role="op" aria-label="Condição">${Object.entries(OPS).filter(([k]) => !counter || k !== "eq").map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}${target.access ? Object.entries(ACCESS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("") : ""}</select>
      <input data-role="value" placeholder="Valor" aria-label="Valor" hidden>
      <p data-role="error"></p>
      <div><button type="submit">Criar parada</button><button type="button" data-role="cancel">Cancelar</button></div>`;
    document.body.appendChild(pop);
    const el = (r) => pop.querySelector(`[data-role="${r}"]`), a = anchor.getBoundingClientRect(), w = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(root.innerWidth - w - 8, a.right - w))}px`;
    const fit = () => { pop.style.top = `${Math.max(8, Math.min(root.innerHeight - pop.offsetHeight - 8, a.bottom + 6))}px`; };
    fit();
    const close = () => { pop.remove(); document.removeEventListener("pointerdown", outside, true); }, outside = (e) => { if (!pop.contains(e.target) && !e.target.closest?.("#pd-select-popover")) close(); };
    document.addEventListener("pointerdown", outside, true);
    const needsValue = () => ["eq", "ne", "gt", "lt"].includes(el("op").value);
    el("op").onchange = () => { el("value").hidden = !needsValue(); fit(); if (needsValue()) el("value").focus(); };
    el("cancel").onclick = close;
    pop.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Escape") close(); };
    pop.onsubmit = (e) => {
      e.preventDefault();
      const op = el("op").value, chosen = el("what")?.value, bit = chosen ? Number(chosen) : target.bit, { label, addr, wide, size, kind } = target;
      if (ACCESS[op]) { add({ type: "access", label, from: addr, to: addr + (target.bytes || size || (wide ? 2 : 1)) - 1, read: op !== "write", write: op !== "read", var: target.var }); return close(); }
      const t = { addr, wide, size, kind, bit }, value = needsValue() ? parseValue(el("value").value, t) : 0;
      if (value === null) { el("error").textContent = "Este valor não cabe aqui."; return fit(); }
      add({ type: "value", label: chosen ? bits.find((b) => b.bit === bit).name : label, op, value, var: target.var, ...t });
      close();
    };
    el("op").focus();
  }

  root.ArduinoBreaks = { ...api, ask };
})(typeof window !== "undefined" ? window : globalThis);
