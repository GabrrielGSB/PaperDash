/* =========================================================================
   SPICE Studio — arduino/arduino-code.js
   Janela de código do Arduino e do ESP32: editor com cores e erros na linha, compilação e instalação pela ponte local
   (server/arduino_bridge.py), uso da memória e Monitor Serial.
   Exposto em window.ArduinoCode (highlight e SerialLog também em module.exports, para testes).
========================================================================= */
(function (root) {
  "use strict";

  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const hash = (text) => root.ArduinoExamples.hash(String(text || ""));
  const LINE = 18, PAD = 10; // altura da linha e folga de cima do editor (.spice-textarea)

  /* ---------- cores do código ---------- */
  const words = (s) => new Set(s.split(" "));
  const KEYWORDS = words("if else for while do switch case break continue return default goto struct class enum union typedef public private protected virtual template typename new delete this sizeof static const volatile extern inline using namespace operator true false nullptr HIGH LOW INPUT OUTPUT INPUT_PULLUP LED_BUILTIN CHANGE RISING FALLING DEC HEX OCT BIN");
  const TYPES = words("void bool boolean byte char int long short float double unsigned signed word String size_t int8_t uint8_t int16_t uint16_t int32_t uint32_t auto");
  const CALLS = words("setup loop pinMode digitalWrite digitalRead analogRead analogWrite analogReference delay delayMicroseconds millis micros attachInterrupt detachInterrupt digitalPinToInterrupt interrupts noInterrupts map constrain min max abs random randomSeed tone noTone pulseIn shiftOut shiftIn bitRead bitWrite bitSet bitClear Serial Wire SPI EEPROM ISR touchRead dacWrite ledcAttach ledcWrite analogReadMilliVolts analogWriteFrequency");
  // Do ESP-IDF: app_main, as tarefas e os drivers, que têm o nome do assunto na frente
  const IDF_CALL = /^(app_main|pdMS_TO_TICKS|printf|v(Task|Queue|Semaphore)\w+|x(Task|Queue|Semaphore|Event)\w+|ESP_(LOG|ERROR)\w*|(gpio|ledc|adc|dac|i2c|spi|uart|esp|nvs|touch)_\w+)$/, IDF_TYPE = /^(esp_err_t|\w+_(config|handle|num|channel)_t|TaskHandle_t|QueueHandle_t|TickType_t)$/;
  const TOKEN = /(\/\*[\s\S]*?(?:\*\/|(?![\s\S]))|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?)|(^[ \t]*#[^\n]*?(?=\/[/*]|\n|$))|(\b(?:0[xX][\da-fA-F]+|0[bB][01]+|\d+\.?\d*(?:[eE][+-]?\d+)?)[uUlLfF]*\b)|([A-Za-z_]\w*)/gm;
  function highlight(code) {
    let out = "", at = 0;
    for (const m of String(code).matchAll(TOKEN)) {
      const kind = m[1] ? "comment" : m[2] ? "str" : m[3] ? "directive" : m[4] ? "num" : KEYWORDS.has(m[5]) ? "directive" : TYPES.has(m[5]) ? "type" : CALLS.has(m[5]) ? "inst" : IDF_TYPE.test(m[5]) ? "type" : IDF_CALL.test(m[5]) ? "inst" : null;
      out += esc(code.slice(at, m.index)) + (kind ? `<span class="spice-hl-${kind}">${esc(m[0])}</span>` : esc(m[0]));
      at = m.index + m[0].length;
    }
    return out + esc(code.slice(at));
  }

  /* ---------- Monitor Serial ----------
     Guarda as linhas com o instante de circuito do primeiro byte. Com uma velocidade diferente da do programa, sai lixo, como na placa */
  class SerialLog {
    constructor(max = 1000) { this.max = max; this.clear(); }
    clear() { this.lines = []; this.open = null; this.version = 0; }
    push(bytes, at, garbled = false) {
      bytes.forEach((b, i) => {
        if (!this.open) { this.open = { t: at[i], bytes: [] }; this.lines.push(this.open); if (this.lines.length > this.max) this.lines.shift(); }
        if (b === 10 && !garbled) this.open = null;
        else if (b !== 13 || garbled) this.open.bytes.push(garbled ? 0xff : b);
        if (this.open?.bytes.length >= 2000) this.open = null; // linha sem fim
      });
      this.version++;
    }
    text(line) { return new TextDecoder().decode(Uint8Array.from(line.bytes)); }
    toString(times) { return this.lines.map((l) => (times ? `${l.t.toFixed(4).padStart(9)} s  ` : "") + this.text(l)).join("\n"); }
  }
  const BAUDS = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000];
  const sameBaud = (a, b) => Math.abs(a / b - 1) < 0.045;

  if (typeof module !== "undefined" && module.exports) { module.exports = { highlight, SerialLog, sameBaud }; return; }

  // "Servo.h: No such file or directory" → "Servo.h"
  const missingHeader = (e) => /^([\w./+-]+\.h(?:pp)?): No such file/.exec(e.message || "")?.[1] || "";

  // Nomes e endereços, para a janela de Memória; sem eles o programa roda do mesmo jeito
  function symbolsOf(elf) { 
    try {
      const bytes = root.ArduinoMemory.fromBase64(elf), symbols = root.ArduinoElf.read(bytes);
      try { symbols.src = root.ArduinoDwarf.read(bytes) || undefined; } catch (e) { console.warn("Sem as linhas do código:", e); }
      return symbols;
    } catch (e) { return undefined; }
  }

  /* No ESP32 há dois códigos, um por estilo: `code`, com setup() e loop(), e `codeIdf`, com app_main(). style: "idf" se é este que está à
     vista; hexStyle: o mesmo, para o programa compilado, que é um só */
  const isEsp = (c) => !!root.SpiceSymbols?.getSymbol(c?.kind)?.esp, isIdf = (c) => isEsp(c) && c.style === "idf";
  const chipOf = (c) => root.Esp32Chips?.of(root.SpiceSymbols?.getSymbol(c?.kind)?.board), boardName = (c) => (isEsp(c) ? chipOf(c).name : "Arduino"), codeKey = (c) => (isIdf(c) ? "codeIdf" : "code"), codeOf = (c) => c?.[codeKey(c)] || "";
  const sameStyle = (c) => isIdf(c) === (isEsp(c) && c.hexStyle === "idf");
  // O programa guardado é deste código, ou veio de um arquivo?
  // hexFrom: um exemplo do ESP32 cujo programa ainda não foi lido (Esp32Chips.sample)
  const ready = (c) => (!!c?.hex || !!c?.hexFrom) && (!!c.hexFile || (sameStyle(c) && c.hexOf === hash(codeOf(c))));

  /* host: { circuit() → id do circuito aberto, get() → componente, set(mudanças), run(), reset(), send(texto), bridge() → endereço, toast(texto, tipo),
     live() → null | { paused }, pause(), line("into" | "over" | "out"), breaks → lista de arduino-breaks.js } */
  function mount(container, host) {
    container.innerHTML = `
      <div class="ard-bar">
        <button type="button" class="spice-btn" data-do="compile" title="Compilar (Ctrl+S)">Compilar</button>
        <button type="button" class="spice-btn spice-btn-primary" data-do="run" title="Compilar, se preciso, e rodar com o circuito (Ctrl+Enter)">Rodar</button>
        <button type="button" class="spice-btn" data-do="reset" title="Começar o programa de novo, sem parar o circuito">Reiniciar</button>
        <span class="ard-status" data-role="status" role="status"></span>
        <button type="button" class="spice-btn" data-do="libs" aria-pressed="false" title="Procurar, instalar e remover bibliotecas">Bibliotecas</button>
        <button type="button" class="spice-btn" data-do="hex" title="Usar um programa compilado em outro lugar">Abrir .hex</button>
        <input type="file" accept=".hex" data-role="file" hidden>
      </div>
      <div class="ard-style" data-role="style" hidden><span>Estilo</span><div role="radiogroup" aria-label="Estilo do código"><button type="button" class="spice-btn" role="radio" data-style="arduino">Arduino</button><button type="button" class="spice-btn" role="radio" data-style="idf">ESP-IDF</button></div><small data-role="styleNote"></small></div>
      <div class="ard-bar ard-debug" data-role="debug" hidden>
        <button type="button" class="spice-btn" data-do="pause"></button>
        <button type="button" class="spice-btn" data-do="over" title="Roda até a próxima linha desta função (F10)">Próxima linha</button>
        <button type="button" class="spice-btn" data-do="into" title="Roda até a próxima linha, entrando nas suas funções (F11)">Entrar</button>
        <button type="button" class="spice-btn" data-do="out" title="Roda até sair desta função (Shift+F11)">Sair</button>
        <span class="ard-status" data-role="where" role="status"></span>
      </div>
      <div class="ard-setup hidden" data-role="setup"></div>
      <div class="ard-libs hidden" data-role="libs">
        <form class="ard-lib-find" data-role="libform"><input type="search" class="spice-inp" data-role="libquery" placeholder="Procurar uma biblioteca, como Servo" aria-label="Procurar biblioteca"><button type="submit" class="spice-btn">Procurar</button></form>
        <div class="ard-lib-list" data-role="liblist" aria-live="polite"></div>
      </div>
      <div class="ard-editor spice-code-area">
        <div class="spice-gutter" data-role="gutter" title="Clique em uma linha para parar nela"></div>
        <div class="spice-code-stack">
          <div class="ard-marks" data-role="marks" aria-hidden="true"></div>
          <pre class="spice-hl-layer" data-role="hl" aria-hidden="true"></pre>
          <textarea class="spice-textarea" data-role="code" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Código do Arduino"></textarea>
        </div>
      </div>
      <div class="ard-errors hidden" data-role="errors"></div>
      <div class="ard-split" data-role="split" title="Arraste para mudar a altura"></div>
      <div class="ard-serial" data-role="serial">
        <div class="ard-serial-head">
          <b>Monitor Serial</b><span data-role="baudnote"></span>
          <select data-role="baud" title="Velocidade do monitor: tem de ser a do Serial.begin" aria-label="Velocidade"><option value="0">Automática</option>${BAUDS.map((b) => `<option>${b}</option>`).join("")}</select>
          <button type="button" class="spice-btn" data-do="times" aria-pressed="false" title="Mostrar o instante do circuito em que cada linha começou">Horário</button>
          <button type="button" class="spice-btn" data-do="clear">Limpar</button>
        </div>
        <pre class="ard-serial-out" data-role="out" tabindex="0" aria-live="off"></pre>
        <form class="ard-serial-in" data-role="form">
          <input type="text" data-role="text" placeholder="Enviar ao Arduino" autocomplete="off" aria-label="Texto para o Arduino">
          <select data-role="ending" title="O que vai no fim do texto" aria-label="Fim de linha"><option value="&#10;">Nova linha</option><option value="">Nada</option><option value="&#13;&#10;">CR + LF</option></select>
          <button type="submit" class="spice-btn">Enviar</button>
        </form>
      </div>`;
    const el = (role) => container.querySelector(`[data-role="${role}"]`), code = el("code"), hl = el("hl"), gutter = el("gutter"), marks = el("marks"), errorsBox = el("errors"), status = el("status"), setup = el("setup"), out = el("out");
    const log = new SerialLog();
    const board = { name: null, places: {} }; // a placa que a janela mostra, e onde o texto de cada estilo estava
    let owner = null, typed = false; // de que circuito é o texto do editor, e se há algo nele por gravar
    let errors = [], busy = false, baud = 0, real = 0, times = false, timer = null, saveTimer = null, installTimer = null;

    /* ---------- editor ---------- */
    function paint() {
      hl.innerHTML = highlight(code.value) + "\n";
      const stops = new Map(host.breaks.lines().map((b) => [b.line, b]));
      const bad = new Map(errors.filter((e) => e.line).map((e) => [e.line, e]));
      gutter.innerHTML = code.value.split("\n").map((_, i) => { const e = bad.get(i + 1); const stop = stops.get(i + 1); return `<span data-line="${i + 1}" class="${e ? `is-${e.severity} ` : ""}${stop ? (stop.on ? "is-stop" : "is-stop is-off") : ""}"${e ? ` title="${esc(e.message)}"` : ""}>${i + 1}</span>`; }).join("\n");
      marks.innerHTML = [...bad.values()].map((e) => `<i class="is-${e.severity}" style="top:${PAD + (e.line - 1) * LINE}px"></i>`).join("") + (spot ? `<i class="is-now${spot.inside ? " is-inside" : ""}" style="top:${PAD + (spot.line - 1) * LINE}px"></i>` : "");
      scroll();
    }
    function scroll() { hl.scrollTop = gutter.scrollTop = code.scrollTop; hl.scrollLeft = code.scrollLeft; marks.style.transform = `translateY(${-code.scrollTop}px)`; }
    function showErrors(list) {
      errors = list;
      errorsBox.classList.toggle("hidden", !list.length);
      errorsBox.innerHTML = list.map((e, i) => `<button type="button" data-error="${i}" class="is-${e.severity}">${e.line ? `<b>Linha ${e.line}</b>` : ""}${esc(e.message)}</button>${missingHeader(e) ? `<button type="button" class="ard-find-lib" data-header="${esc(missingHeader(e))}">Procurar a biblioteca de ${esc(missingHeader(e))}</button>` : ""}`).join("");
      paint();
    }
    function goTo(line, column) {
      const lines = code.value.split("\n"), at = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + Math.max(0, column - 1);
      code.focus();
      code.setSelectionRange(at, at);
      code.scrollTop = Math.max(0, (line - 4) * LINE);
    }
    /* ---------- linha atual ---------- */
    let spot = null, last = null, shown = "", flash = null, flashOf = "";
    // state: do Worker, com tudo parado; null: rodando, ou sem simulação
    function setState(state) {
      last = state;
      const c = host.get(), src = sameStyle(c) ? c?.symbols?.src : null, live = host.live(), same = c && sameStyle(c) && c.hexOf === hash(code.value);
      const bar = el("debug"), pause = container.querySelector('[data-do="pause"]');
      bar.hidden = !live;
      if (live) pause.textContent = live.paused ? "Continuar" : "Pausar";
      for (const k of ["over", "into", "out"]) container.querySelector(`[data-do="${k}"]`).disabled = !src;
      if (!isEsp(c) && flashOf !== (c?.hex || "")) { flashOf = c?.hex || ""; flash = root.ArduinoMemory.hexBytes(flashOf, root.AvrChips.ofPart(c).flash); }
      const at = live?.paused && state && src && same ? (isEsp(c) ? root.Esp32Symbols.here(src, state) : root.ArduinoDwarf.here(src, state, flash)) : null, moved = at && at.line !== spot?.line;
      if ((at?.line || 0) !== (spot?.line || 0) || at?.inside !== spot?.inside) { spot = at; paint(); }
      if (moved && (at.line * LINE < code.scrollTop + LINE || at.line * LINE > code.scrollTop + code.clientHeight - 2 * LINE)) { code.scrollTop = Math.max(0, at.line * LINE - code.clientHeight / 2); scroll(); }
      const fn = at && (isEsp(c) ? null : root.ArduinoDwarf.scopes(src, state, at.at)[0]?.fn);
      const text = !live ? "" : !live.paused ? (c && !sameStyle(c) && !c.hexFile ? `Rodando o código em ${isIdf(c) ? "Arduino" : "ESP-IDF"}` : "Rodando") : at ? `Linha ${at.line}${fn ? `, em ${fn}` : ""}${at.inside ? ", dentro de uma função que ela chamou" : ""}` : c && !sameStyle(c) ? `Rodando o código em ${isIdf(c) ? "Arduino" : "ESP-IDF"}` : !src ? "Este programa não traz as linhas do código" : !same ? "O código mudou: compile para ver a linha atual" : isEsp(c) ? "Fora do seu código: o programa espera, ou está numa biblioteca" : "Fora do seu código";
      if (text !== shown) el("where").textContent = shown = text;
    }

    // Só grava o que foi digitado aqui, e só no circuito em que foi digitado
    function saveCode() {
      clearTimeout(saveTimer);
      const c = host.get(), mine = typed && owner === host.circuit();
      typed = false;
      if (c && mine && codeOf(c) !== code.value) host.set({ [codeKey(c)]: code.value, hexFile: undefined });
      say();
    }
    // O que muda na janela com a placa e com o estilo
    function dress(c) {
      const esp = isEsp(c), idf = isIdf(c), libs = container.querySelector('[data-do="libs"]');
      el("style").hidden = !esp;
      container.querySelectorAll("[data-style]").forEach((b) => { const on = (b.dataset.style === "idf") === idf; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; });
      el("styleNote").textContent = idf ? "app_main() e FreeRTOS" : "setup() e loop()";
      libs.disabled = idf;
      libs.title = idf ? "As bibliotecas valem só para o estilo Arduino" : "Procurar, instalar e remover bibliotecas";
      if (idf) showLibs(false);
      const name = boardName(c);
      if (board.name === name) return;
      board.name = name;
      code.setAttribute("aria-label", `Código do ${name}`);
      el("text").placeholder = `Enviar ao ${name}`;
      el("text").setAttribute("aria-label", `Texto para o ${name}`);
      container.querySelector('[data-do="hex"]').textContent = esp ? "Abrir .bin" : "Abrir .hex";
      el("file").accept = esp ? ".bin" : ".hex";
    }
    // Troca o código à vista. Nada se perde: cada estilo tem o seu, com o lugar em que estava
    function setStyle(style) {
      let c = host.get();
      if (!isEsp(c) || isIdf(c) === (style === "idf")) return;
      saveCode();
      board.places[codeKey(c)] = [code.selectionStart, code.selectionEnd, code.scrollTop];
      host.set({ style: style === "idf" ? "idf" : undefined, ...(style === "idf" && !c.codeIdf ? { codeIdf: chipOf(c).idf } : {}) });
      c = host.get();
      spot = null;
      sync();
      const place = board.places[codeKey(c)];
      if (place) { code.setSelectionRange(place[0], place[1]); code.scrollTop = place[2]; scroll(); }
      setState(last);
    }
    el("style").addEventListener("click", (e) => { const b = e.target.closest("[data-style]"); if (b) setStyle(b.dataset.style); });
    el("style").addEventListener("keydown", (e) => {
      if (!/^Arrow/.test(e.key)) return;
      e.preventDefault(); e.stopPropagation();
      setStyle(isIdf(host.get()) ? "arduino" : "idf");
      container.querySelector('[data-style][aria-checked="true"]').focus();
    });

    function sync() {
      const c = host.get(), same = owner === host.circuit();
      if (c) dress(c);
      if (!c || (same && typed)) return;
      if (!same) { owner = host.circuit(); typed = false; clearTimeout(saveTimer); closeCard(); board.places = {}; }
      if (code.value !== codeOf(c) || !same) { code.value = before = codeOf(c); showErrors([]); } else paint();
      say();
    }
    function say(text, tone = "") {
      const c = host.get(), u = c?.usage, part = (x) => `${Math.round((100 * x.used) / x.max)}%`;
      status.dataset.tone = tone;
      status.textContent = text ?? (!c ? "" : c.hexFile ? `Programa: ${c.hexFile}` : !c.hex && !c.hexFrom ? "Ainda não compilado" : !sameStyle(c) ? `Compilado em ${isIdf(c) ? "Arduino" : "ESP-IDF"}` : ready(c) ? (u?.flash ? `Flash ${part(u.flash)}, SRAM ${part(u.sram)}` : "Compilado") : "Mudou depois de compilar");
    }

    let before = "";
    code.addEventListener("input", () => { typed = true; spot = null; if (host.breaks.lines().length) { saveCode(); host.breaks.moved(before, code.value); } before = code.value; if (errors.length) showErrors([]); else paint(); clearTimeout(saveTimer); saveTimer = setTimeout(saveCode, 400); if (host.live()?.paused) setState(last); });
    code.addEventListener("blur", saveCode);
    code.addEventListener("scroll", scroll);
    code.addEventListener("keydown", (e) => {
      const ctrl = e.ctrlKey || e.metaKey, { selectionStart: a, selectionEnd: b, value } = code;
      const put = (text, from = a, to = b, mode = "end") => { e.preventDefault(); code.setRangeText(text, from, to, mode); code.dispatchEvent(new Event("input")); };
      if (ctrl && e.key === "Enter") { e.preventDefault(); host.run(); }
      else if (ctrl && e.key.toLowerCase() === "s") { e.preventDefault(); compile(); }
      else if (ctrl && e.key === "/") {
        const from = value.lastIndexOf("\n", a - 1) + 1, to = value.indexOf("\n", b) < 0 ? value.length : value.indexOf("\n", b), lines = value.slice(from, to).split("\n");
        const all = lines.every((l) => !l.trim() || /^\s*\/\//.test(l));
        put(lines.map((l) => (!l.trim() ? l : all ? l.replace(/^(\s*)\/\/ ?/, "$1") : `// ${l}`)).join("\n"), from, to, "select");
      } else if (e.key === "Tab") {
        const from = value.lastIndexOf("\n", a - 1) + 1;
        if (a === b && !e.shiftKey) put("  ");
        else put(value.slice(from, b).split("\n").map((l) => (e.shiftKey ? l.replace(/^ {1,2}/, "") : l && `  ${l}`)).join("\n"), from, b, "select");
      } else if (e.key === "Enter" && !e.shiftKey) {
        const line = value.slice(value.lastIndexOf("\n", a - 1) + 1, a), pad = /^\s*/.exec(line)[0] + (/\{\s*$/.test(line) ? "  " : "");
        put(`\n${pad}`);
      } else if (e.key === "}" && a === b && /(^|\n) {2,}$/.test(value.slice(0, a))) put("}", a - 2, a);
      e.stopPropagation(); // os atalhos do esquemático não valem aqui
    });
    gutter.addEventListener("click", (e) => { const n = Number(e.target.closest("[data-line]")?.dataset.line); if (n) host.breaks.line(n); });
    // Teclas de depuração, com o foco em qualquer lugar da janela
    container.addEventListener("keydown", (e) => {
      const act = { F9: "stop", F10: "over", F11: e.shiftKey ? "out" : "into" }[e.key];
      if (!act) return;
      e.preventDefault(); e.stopPropagation();
      if (act === "stop") host.breaks.line(code.value.slice(0, code.selectionStart).split("\n").length); else if (host.live() && host.get()?.symbols?.src) host.line(act);
    }, true);
    errorsBox.addEventListener("click", (e) => { const find = e.target.closest("[data-header]"); if (find) return openLibs(find.dataset.header); const b = e.target.closest("[data-error]"), x = b && errors[Number(b.dataset.error)]; if (x?.line) goTo(x.line, x.column); });

    /* ---------- ponte ---------- */
    async function ask(path, body) {
      let res;
      try { res = await fetch(`${host.bridge()}/arduino/${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" }); }
      catch (e) { throw Object.assign(new Error("A ponte local não está rodando."), { offline: true }); }
      const data = await res.json().catch(() => ({}));
      if (res.status === 404) throw Object.assign(new Error("A ponte local aberta é de uma versão anterior."), { old: true });
      if (!res.ok) throw new Error(data.error || `A ponte respondeu ${res.status}.`);
      return data;
    }
    const windows = /win/i.test(navigator.platform || "");
    const bridgeHelp = (e) => {
      const file = windows ? "server\\start_cpp_bridge.bat" : "./server/start_cpp_bridge.sh";
      card(`<b>${esc(e.message)}</b><span>${e.offline ? `Para compilar, abra <code>${file}</code> neste computador e tente de novo.` : e.old ? `Feche a janela dela e abra <code>${file}</code> de novo.` : ""} Os programas já compilados rodam sem ela.</span>`, [["Tentar de novo", compile, true]]);
    };
    function card(html, buttons = []) {
      setup.innerHTML = `${html}<div>${buttons.map(([text, , main], i) => `<button type="button" class="spice-btn${main ? " spice-btn-primary" : ""}" data-card="${i}">${esc(text)}</button>`).join("")}</div>`;
      setup.classList.remove("hidden");
      setup.querySelectorAll("[data-card]").forEach((b) => { b.onclick = () => buttons[Number(b.dataset.card)][1](); });
    }
    const closeCard = () => { clearTimeout(installTimer); setup.classList.add("hidden"); };

    const size = (mb) => (mb >= 1000 ? `${(mb / 1000).toFixed(1).replace(".", ",")} GB` : `${Math.round(mb)} MB`);
    async function offerInstall() {
      const s = await ask("status"), esp = isEsp(host.get()), kind = esp ? chipOf(host.get()).id : "", pack = esp ? s[kind] : s, more = kind === "esp32s3" && s.esp32?.installed; // more: só falta a parte do S3
      if (!pack) throw Object.assign(new Error("A ponte local aberta é de uma versão anterior."), { old: true });
      if (pack.installed) return compile();
      if (s.install.state === "running") return followInstall();
      if (!s.supported) return card(`<b>Não há instalação automática para este sistema.</b><span>Compile em outro lugar e use Abrir ${esp ? ".bin" : ".hex"}.</span>`, [["Fechar", closeCard]]);
      const failed = s.install.state === "error" ? `<em>${esc(s.install.error)}${more ? " O ESP32 comum continua funcionando." : ""}</em>` : "";
      card(more ? `<b>Falta a parte do ESP32-S3</b><span>O pacote do ESP32 já está instalado. São mais ${size(pack.download_mb)} para baixar dos endereços oficiais da Espressif, e ${size(pack.disk_mb)} em disco, na pasta <code>${esc(s.dir)}</code>. Os exemplos já compilados rodam sem ela.</span>${failed}`
        : `<b>Falta o ${esp ? "pacote do ESP32" : "compilador do Arduino"}</b><span>São cerca de ${size(pack.download_mb)} para baixar dos endereços oficiais ${esp ? "da Espressif" : "do Arduino"}, e ${size(pack.disk_mb)} em disco, na pasta <code>${esc(s.dir)}</code>. Não instala drivers.${kind === "esp32s3" ? " Já inclui a parte do ESP32-S3." : ""}${esp ? " Os exemplos já compilados rodam sem ele." : ""}</span>${failed}`,
        [[s.install.state === "error" ? "Tentar de novo" : esp ? `Instalar (${size(pack.download_mb)})` : "Instalar", async () => {
          try { const r = await ask("install", { confirm: true, ...(esp ? { pack: kind } : {}) }); if (r.ok) followInstall(); else card(`<b>${esc(r.error)}</b>`, [["Fechar", closeCard]]); } catch (e) { bridgeHelp(e); }
        }, true], ["Agora não", closeCard]]);
    }
    async function followInstall() {
      clearTimeout(installTimer);
      let s;
      try { s = await ask("status"); } catch (e) { return bridgeHelp(e); }
      const { state, phase, done, total } = s.install, esp = isEsp(host.get()), kind = esp ? chipOf(host.get()).id : "";
      if (state !== "running") { if (esp ? s[kind]?.installed : s.installed) { closeCard(); host.toast(kind === "esp32s3" ? "Parte do ESP32-S3 instalada." : esp ? "Pacote do ESP32 instalado." : "Compilador do Arduino instalado.", "success"); return compile(); } if (state === "error") return offerInstall(); return closeCard(); }
      const pct = total ? Math.min(99, Math.round((100 * done) / total)) : 0;
      const unpacking = total > 0 && done >= total * 0.98;
      card(`<b>${unpacking ? "Descompactando" : esc(phase)}…</b><progress max="100"${unpacking ? "" : ` value="${pct}"`}></progress><span>${unpacking ? "Pode levar alguns minutos" : total ? `${Math.round(done / 1e6)} de ${size(total / 1e6)}` : ""}</span>`, [["Cancelar", async () => { try { await ask("cancel", {}); } catch (e) { /* a próxima consulta mostra */ } followInstall(); }]]);
      installTimer = setTimeout(followInstall, 600);
    }

    // Verdadeiro se o programa está pronto para rodar
    async function compile() {
      const c = host.get(), opened = host.circuit();
      if (!c || busy) return false;
      saveCode();
      sync();
      busy = true;
      container.querySelector('[data-do="compile"]').disabled = true;
      closeCard();
      say("Compilando…", "busy");
      const source = code.value, { board } = root.SpiceSymbols.getSymbol(c.kind), esp = isEsp(c), idf = isIdf(c);
      if (esp) say("Compilando… a primeira vez leva alguns minutos", "busy");
      try {
        const r = await ask("compile", { files: { [idf ? "main.c" : "programa.ino"]: source }, board, ...(esp ? { style: idf ? "idf" : "arduino" } : {}) });
        if (r.missing) { say("Falta o compilador", "err"); await offerInstall(); return false; }
        if (host.circuit() !== opened || isIdf(host.get()) !== idf) { say(); return false; }
        showErrors((r.errors || []).filter((e) => e.severity === "error" || r.ok).slice(0, 30));
        if (!r.ok) { say("Não compilou", "err"); if (!errors.length) showErrors([{ severity: "error", line: 0, message: r.error || "A compilação falhou." }]); return false; }
        if (host.circuit() !== opened || host.get()?.id !== c.id || code.value !== source) { say(); return false; } // mudou enquanto compilava
        if (esp) {
          const hex = await root.Esp32Chips.encode(root.ArduinoMemory.fromBase64(r.bin));
          if (host.circuit() !== opened || host.get()?.id !== c.id || code.value !== source || isIdf(host.get()) !== idf) { say(); return false; }
          host.set({ hex, hexFrom: undefined, hexOf: hash(source), hexFile: undefined, hexStyle: idf ? "idf" : undefined, usage: r.usage, symbols: root.Esp32Symbols.read(r.elf, board) });
        } else host.set({ hex: r.hex, hexOf: hash(source), hexFile: undefined, usage: r.usage, symbols: symbolsOf(r.elf) });
        say();
        return true;
      } catch (e) { say(e.offline || e.old ? "Sem a ponte local" : "Não compilou", "err"); bridgeHelp(e); return false; }
      finally { busy = false; container.querySelector('[data-do="compile"]').disabled = false; }
    }

    /* ---------- bibliotecas ---------- */
    let libs = [], libJob = 0, wantedHeader = "";
    const libBox = el("libs"), libList = el("liblist");
    function showLibs(on) {
      libBox.classList.toggle("hidden", !on);
      container.querySelector('[data-do="libs"]').setAttribute("aria-pressed", String(on));
      if (!on) wantedHeader = "";
    }
    function openLibs(header = "") {
      closeCard();
      showLibs(true);
      wantedHeader = header;
      el("libquery").value = header;
      loadLibs(header ? "lib_search" : "libraries", header ? { header, board: boardOf() } : null);
      el("libquery").focus();
    }
    const boardOf = () => root.SpiceSymbols.getSymbol(host.get()?.kind)?.board;
    async function loadLibs(path, body) {
      const job = ++libJob;
      libList.innerHTML = `<p>${body ? "Procurando…" : "Lendo as bibliotecas instaladas…"}</p>`;
      try {
        const r = await ask(path, body);
        if (job !== libJob) return;
        if (r.missing) { showLibs(false); return offerInstall(); }
        if (!r.ok) throw new Error(r.error);
        libs = r.libraries;
        drawLibs(!!body, r.total);
      } catch (e) {
        if (job !== libJob) return;
        if (e.offline || e.old) { showLibs(false); bridgeHelp(e); } else libList.innerHTML = `<p class="is-error">${esc(e.message)}</p>`;
      }
    }
    // confirm: a posição da que espera a confirmação
    function drawLibs(found, total, confirm = -1) {
      if (!libs.length) { libList.innerHTML = `<p>${found ? "Nenhuma biblioteca para esta placa com esse nome." : "Nenhuma."}</p>`; return; }
      libList.innerHTML = `<p>${found ? `${total > libs.length ? `As ${libs.length} primeiras de ${total}` : `${total} encontrada${total === 1 ? "" : "s"}`}` : "Instaladas"}</p>` + libs.map((l, i) => {
        const have = found ? l.installed : l.version, newer = found && have && have !== l.version;
        const act = l.builtin ? "<em>Já vem</em>" : i === confirm ? "" : !have || newer ? `<button type="button" class="spice-btn" data-lib="${i}">${newer ? "Atualizar" : "Instalar"}</button>` : `<button type="button" class="spice-btn" data-lib="${i}" data-remove>Remover</button>`;
        const depends = (l.depends || []).filter((d) => !libs.some((x) => x.name === d && x.installed));
        const asking = i === confirm ? `<div class="ard-lib-ask"><span>${have && !newer ? `Remover ${esc(l.name)}?` : `Baixar ${esc(l.name)} ${esc(l.version)} do repositório oficial do Arduino?${depends.length ? ` Ela traz junto: ${depends.map(esc).join(", ")}.` : ""}`}</span><button type="button" class="spice-btn spice-btn-primary" data-lib="${i}" data-yes>${have && !newer ? "Remover" : newer ? "Atualizar" : "Instalar"}</button><button type="button" class="spice-btn" data-no>Cancelar</button></div>` : "";
        return `<div class="ard-lib"><div><b>${esc(l.name)}</b> <small>${esc(newer ? `${have} → ${l.version}` : l.version)} · ${esc(String(l.author || "").replace(/\s*<[^>]*>/g, ""))}</small><p>${esc(l.sentence)}</p></div>${act}${asking}</div>`;
      }).join("");
    }
    async function changeLib(i) {
      const l = libs[i], found = "installed" in l, removing = found ? l.installed === l.version : true, header = wantedHeader, job = ++libJob;
      libList.innerHTML = `<p>${removing ? "Removendo" : "Instalando"} ${esc(l.name)}…</p>`;
      try {
        const r = await ask(removing ? "lib_remove" : "lib_install", { name: l.name, version: l.version, confirm: true });
        if (!r.ok) throw new Error(r.error);
        host.toast(`${l.name} ${removing ? "removida" : "instalada"}.`, "success");
        if (job !== libJob) return;
        if (header && !removing) { showLibs(false); compile(); return; } // veio de um erro: tenta de novo
        libs = r.libraries;
        el("libquery").value = "";
        drawLibs(false);
      } catch (e) { if (job !== libJob) return; if (e.offline || e.old) { showLibs(false); bridgeHelp(e); } else libList.innerHTML = `<p class="is-error">${esc(e.message)}</p>`; }
    }
    libList.addEventListener("click", (e) => {
      const b = e.target.closest("button"), found = libs.length > 0 && "installed" in libs[0], total = libs.length;
      if (!b) return;
      if (b.hasAttribute("data-no")) drawLibs(found, total); else if (b.hasAttribute("data-yes")) changeLib(Number(b.dataset.lib)); else { drawLibs(found, total, Number(b.dataset.lib)); libList.querySelector("[data-yes]").focus(); }
    });
    el("libform").onsubmit = (e) => { e.preventDefault(); const query = el("libquery").value.trim(); if (!query) loadLibs("libraries"); else loadLibs("lib_search", /\.h(pp)?$/i.test(query) ? { header: query, board: boardOf() } : { query, board: boardOf() }); };
    el("libquery").addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") showLibs(false); });

    /* ---------- Serial ---------- */
    function drawSerial() {
      timer = null;
      const end = out.scrollHeight - out.scrollTop - out.clientHeight < 24;
      out.textContent = log.toString(times);
      if (end) out.scrollTop = out.scrollHeight;
    }
    const laterSerial = () => { timer ||= setTimeout(drawSerial, 80); };
    function noteBaud() { el("baudnote").textContent = !real ? "" : baud && !sameBaud(baud, real) ? `O programa usa ${BAUDS.find((b) => sameBaud(b, real)) || real}` : `${BAUDS.find((b) => sameBaud(b, real)) || real} bauds`; }
    el("baud").onchange = (e) => { baud = Number(e.target.value); noteBaud(); };
    el("form").onsubmit = (e) => { e.preventDefault(); const t = el("text"); if (host.send(t.value + el("ending").value)) t.value = ""; };
    el("text").addEventListener("keydown", (e) => e.stopPropagation());

    container.addEventListener("click", (e) => {
      const act = e.target.closest("[data-do]")?.dataset.do;
      if (act === "compile") compile();
      else if (act === "run") host.run();
      else if (act === "reset") host.reset();
      else if (act === "pause") host.pause();
      else if (act === "over" || act === "into" || act === "out") host.line(act);
      else if (act === "libs") { if (libBox.classList.contains("hidden")) openLibs(); else showLibs(false); }
      else if (act === "hex") el("file").click();
      else if (act === "clear") { log.clear(); drawSerial(); }
      else if (act === "times") { times = !times; e.target.setAttribute("aria-pressed", String(times)); drawSerial(); }
    });
    el("file").onchange = async (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f) return;
      if (isEsp(host.get())) {
        try { host.set({ hex: await root.Esp32Chips.encode(root.Esp32Chips.check(new Uint8Array(await f.arrayBuffer()), chipOf(host.get()).id)), hexFrom: undefined, hexFile: f.name, hexOf: undefined, hexStyle: undefined, usage: undefined, symbols: undefined }); }
        catch (err) { return host.toast(err.message, "error"); }
        say();
        return host.toast(`${f.name} aberto. Clique em Rodar.`, "success");
      }
      const text = await f.text();
      if (!/^:[0-9a-f]{10,}/im.test(text) || !/^:00000001FF\s*$/im.test(text)) return host.toast("Este arquivo não é um .hex completo.", "error");
      host.set({ hex: text.replace(/\r/g, ""), hexFile: f.name, hexOf: undefined, usage: undefined, symbols: undefined });
      say();
      host.toast(`${f.name} aberto. Clique em Rodar.`, "success");
    };
    el("split").addEventListener("pointerdown", (e) => {
      const box = el("serial"), h = box.offsetHeight, handle = e.currentTarget;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      handle.onpointermove = (ev) => { box.style.height = `${Math.max(90, Math.min(container.clientHeight - 170, h + e.clientY - ev.clientY))}px`; };
      handle.onpointerup = handle.onpointercancel = () => { handle.onpointermove = null; };
    });

    return {
      compile, ready: () => ready(host.get()),
      sync, // outro circuito, ou o mesmo mudado por fora
      flush: saveCode, setState, repaint: paint,
      serial(bytes, at, rate) { real = rate; log.push(bytes, at, !!baud && !sameBaud(baud, rate)); noteBaud(); laterSerial(); },
      clearSerial() { log.clear(); real = 0; noteBaud(); drawSerial(); },
      showSerial() { el("text").focus(); }
    };
  }

  root.ArduinoCode = { mount, highlight, SerialLog, ready, boardName, codeOf };
})(typeof window !== "undefined" ? window : globalThis);
