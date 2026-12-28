/* Desempenho: janela que mede FPS, travadas, animações, memória e pressão do processador, e grava testes de
   qualquer ação. Plano: Planos/Visualizador_de_Desempenho.md. Carregada só no primeiro clique do botão; fechada e sem
   gravação, não mede nada. */
(() => {
  "use strict";
  const KEY = "paperdash-perf-window", TESTS = "paperdash-perf-tests", MAX_TESTS = 10;
  const RATES = [30, 48, 50, 60, 75, 90, 100, 120, 144, 165, 180, 240];
  const SPAN = 10000; // o gráfico ao vivo mostra os últimos 10 s
  const CHEAP = new Set(["transform", "opacity", "translate", "rotate", "scale", "offset", "easing", "composite", "computedOffset"]);
  const PRESSURE = { nominal: ["tranquilo", 0], fair: ["moderado", 1], serious: ["alto", 2], critical: ["crítico", 3] };
  const NA = "não disponível neste navegador";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const n0 = (v) => Math.round(v).toLocaleString("pt-BR");
  const n1 = (v) => (Math.round(v * 10) / 10).toLocaleString("pt-BR");
  const clock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const lasted = (ms) => (ms < 60000 ? `${n1(ms / 1000)} segundos` : `${Math.floor(ms / 60000)} min ${Math.round(ms / 1000) % 60} s`);
  const types = window.PerformanceObserver?.supportedEntryTypes || [];
  const LOAF = types.includes("long-animation-frame");

  /* ---------- coleta ---------- */
  const RING = 2400;
  const ring = { t: new Float64Array(RING), dt: new Float32Array(RING), n: 0 };
  let on = false, raf = 0, last = 0, rate = 0, ticker = 0, slow = 0, cost = 0, costFrames = 0;
  let observers = [], pressureObserver = null;
  let session = null, rec = null;
  const fresh = () => ({ start: performance.now(), frames: 0, late: 0, min: Infinity, hitches: [], actions: [], event: null, worstEvent: null, shifts: 0, memory: [], pressure: null, pressures: [] });

  const budget = () => 1000 / (rate || 60);

  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const t0 = performance.now();
    if (last) {
      const dt = ts - last;
      if (dt > 0.5) {
        const i = ring.n++ % RING;
        ring.t[i] = ts;
        ring.dt[i] = dt;
        session.frames++;
        if (rec) record(ts, dt);
      }
    }
    last = ts;
    cost += performance.now() - t0;
    costFrames++;
  }

  // Quadros dos últimos `ms`, do mais antigo ao mais novo
  function recent(ms) {
    const out = [], from = performance.now() - ms;
    for (let k = ring.n - 1; k >= Math.max(0, ring.n - RING); k--) {
      const i = k % RING;
      if (ring.t[i] < from) break;
      out.push(ring.dt[i]);
    }
    return out.reverse();
  }

  // A taxa da tela é a mais alta em que os quadros já chegaram com regularidade
  function guessRate() {
    const dts = recent(1500).sort((a, b) => a - b);
    if (dts.length < 25) return;
    const hz = 1000 / dts[Math.floor(dts.length * 0.3)];
    const near = RATES.reduce((a, b) => (Math.abs(b - hz) < Math.abs(a - hz) ? b : a));
    if (Math.abs(near - hz) / hz < 0.08 && near > rate) rate = near;
  }

  function stats(dts) {
    if (!dts.length) return null;
    const sum = dts.reduce((a, b) => a + b, 0), sorted = Float32Array.from(dts).sort(), b = budget();
    const at = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    let late = 0, lost = 0;
    for (const d of dts) if (d > b * 1.5) { late++; lost += Math.max(1, Math.round(d / b) - 1); }
    const tail = Math.max(1, Math.ceil(sorted.length * 0.01));
    const worst1 = sorted.slice(-tail).reduce((x, y) => x + y, 0) / tail;
    return { fps: dts.length / sum * 1000, median: at(0.5), p95: at(0.95), worst: sorted[sorted.length - 1], low1: 1000 / worst1, late, lost, good: (dts.length - late) / Math.max(dts.length, sum / b), sum };
  }

  function moduleLabel() {
    if (APP.activeTab === "storage") return "Armazenamento";
    try { return getOrderedModules().find(m => m.id === APP.activeTab)?.label || ""; } catch (_) { return ""; }
  }

  // O que você estava fazendo: serve para dizer depois de que ação veio cada travada. Teclas nunca são identificadas
  let press = null, wheelAt = 0, keyAt = 0;
  function act(text) {
    const a = { t: performance.now(), text, module: moduleLabel() };
    session.actions.push(a);
    if (session.actions.length > 60) session.actions.shift();
    if (rec) rec.actions.push(a);
  }
  const own = (e) => e.target?.closest?.("#perf-win, #header-perf-btn");
  function nameOf(target) {
    const b = target?.closest?.("button, a, summary, [role='button'], [role='menuitem'], [role='tab'], select, input[type='checkbox'], input[type='range']");
    const label = b && (b.getAttribute("aria-label") || b.title || (b.tagName !== "SELECT" && b.textContent) || "").replace(/\s+/g, " ").trim();
    return label ? `“${label.length > 42 ? `${label.slice(0, 40)}…` : label}”` : "";
  }
  const listeners = {
    pointerdown(e) { if (!own(e)) press = { x: e.clientX, y: e.clientY, name: nameOf(e.target) }; },
    pointerup(e) {
      if (!press) return;
      const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8;
      act(moved ? "arraste" : press.name ? `clique em ${press.name}` : "clique na tela");
      press = null;
    },
    pointermove(e) {
      if (press && !press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { press.dragging = true; act("início de arraste"); }
    },
    keydown(e) { if (!own(e) && performance.now() - keyAt > 500) { keyAt = performance.now(); act("digitação ou atalho"); } },
    wheel(e) { if (!own(e) && performance.now() - wheelAt > 700) { wheelAt = performance.now(); act(e.ctrlKey ? "zoom" : "rolagem"); } }
  };

  const fileOf = (url) => { const f = String(url || "").split(/[?#]/)[0].split("/").pop(); return f || ""; };
  function hitch(e) {
    if (e.startTime < session.start + 400) return; // abrir a própria janela não conta
    const scripts = (e.scripts || []).map(s => ({
      file: fileOf(s.sourceURL), fn: s.sourceFunctionName || "", via: s.invoker || s.invokerType || "", ms: s.duration, forced: s.forcedStyleAndLayoutDuration || 0
    })).sort((a, b) => b.ms - a.ms);
    const end = e.startTime + e.duration, code = scripts.reduce((a, s) => a + s.ms, 0);
    const layout = e.styleAndLayoutStart ? Math.max(0, end - e.styleAndLayoutStart) : 0;
    const before = [...session.actions].reverse().find(a => a.t <= end && end - a.t < Math.max(3000, e.duration + 1500));
    const h = { t: e.startTime, ms: e.duration, scripts, code, layout, other: Math.max(0, e.duration - code - layout), action: before?.text || "", module: moduleLabel(), when: new Date().toLocaleTimeString("pt-BR") };
    if (scripts[0]?.file === "perf-monitor.js") return; // a própria janela não entra na conta
    session.hitches.unshift(h);
    if (session.hitches.length > 60) session.hitches.pop();
    if (rec?.warm && h.t >= rec.start) rec.hitches.push(h);
  }

  const EVENTS = { click: "clique", pointerdown: "clique", pointerup: "clique", mousedown: "clique", mouseup: "clique", keydown: "tecla", keyup: "tecla", keypress: "tecla", input: "digitação" };
  function response(e) {
    if (!e.interactionId || !EVENTS[e.name] || e.target?.closest?.("#perf-win, #header-perf-btn")) return;
    const r = { ms: e.duration, what: EVENTS[e.name], name: EVENTS[e.name] === "clique" ? nameOf(e.target) : "", t: e.startTime };
    session.event = r;
    if (!session.worstEvent || r.ms > session.worstEvent.ms) session.worstEvent = r;
    if (rec && (!rec.worstEvent || r.ms > rec.worstEvent.ms)) rec.worstEvent = r;
  }

  function watch(type, fn, extra = {}) {
    if (!types.includes(type)) return;
    try {
      const o = new PerformanceObserver(list => { const t0 = performance.now(); if (session) list.getEntries().forEach(fn); cost += performance.now() - t0; });
      o.observe({ type, ...extra });
      observers.push(o);
    } catch (_) { /* métrica ausente: a janela avisa */ }
  }

  function start() {
    if (on) return;
    on = true;
    session = fresh();
    ring.n = 0;
    last = 0;
    watch(LOAF ? "long-animation-frame" : "longtask", hitch);
    watch("event", response, { durationThreshold: 16 });
    watch("layout-shift", e => { if (!e.hadRecentInput) { session.shifts++; if (rec) rec.shifts++; } });
    if ("PressureObserver" in window) {
      try {
        pressureObserver = new PressureObserver(list => {
          const state = list[list.length - 1].state;
          if (!session) return;
          session.pressure = state;
          session.pressures.push(PRESSURE[state]?.[1] ?? 0);
          if (session.pressures.length > 300) session.pressures.shift();
          if (rec && (PRESSURE[state]?.[1] ?? 0) > rec.pressure) rec.pressure = PRESSURE[state][1];
        });
        pressureObserver.observe("cpu", { sampleInterval: 1000 })?.catch?.(() => { pressureObserver = null; });
      } catch (_) { pressureObserver = null; }
    }
    for (const [type, fn] of Object.entries(listeners)) document.addEventListener(type, fn, { capture: true, passive: true });
    document.addEventListener("visibilitychange", visibility);
    raf = requestAnimationFrame(frame);
    ticker = setInterval(tick, 250);
  }

  function stop() {
    if (!on) return;
    on = false;
    cancelAnimationFrame(raf);
    clearInterval(ticker);
    observers.forEach(o => o.disconnect());
    observers = [];
    pressureObserver?.disconnect();
    pressureObserver = null;
    for (const [type, fn] of Object.entries(listeners)) document.removeEventListener(type, fn, { capture: true });
    document.removeEventListener("visibilitychange", visibility);
    resumeAnimations();
    light(null);
    session = null;
    button();
  }

  // Aba do navegador em segundo plano: o navegador para de desenhar, e isso não é queda de FPS
  function visibility() {
    last = 0;
    if (!rec) return;
    if (document.hidden) rec.away = performance.now();
    else if (rec.away) { rec.gaps.push([rec.away - rec.start, performance.now() - rec.start]); rec.away = 0; }
  }

  function tick() {
    const t0 = performance.now();
    if (!document.hidden) {
      guessRate();
      if (++slow % 4 === 0) {
        const m = performance.memory?.usedJSHeapSize;
        if (m) {
          session.memory.push(m / 1048576);
          if (session.memory.length > 600) session.memory.shift();
          if (rec) { rec.memory[0] ??= m / 1048576; rec.memory[1] = m / 1048576; }
        }
      }
      if (win && !win.hidden) paint(slow % 4 === 0);
      button();
    }
    cost += performance.now() - t0;
    if (costFrames > 400) { cost /= 2; costFrames /= 2; }
  }

  /* ---------- gravação ---------- */
  function record(ts, dt) {
    if (!rec.warm) { if (ts - rec.start > 250) { rec.warm = true; rec.start = ts; rec.actions = []; } return; } // o clique em Gravar fica de fora
    if (rec.n === rec.t.length) {
      const t = new Float32Array(rec.n * 2), d = new Float32Array(rec.n * 2);
      t.set(rec.t); d.set(rec.dt); rec.t = t; rec.dt = d;
    }
    rec.t[rec.n] = ts - rec.start;
    rec.dt[rec.n++] = dt;
  }

  function startTest() {
    start();
    rec = { start: performance.now(), warm: false, t: new Float32Array(4096), dt: new Float32Array(4096), n: 0, hitches: [], actions: [], gaps: [], away: 0, worstEvent: null, shifts: 0, memory: [], pressure: -1, module: moduleLabel() };
    window.addEventListener("beforeunload", leaving);
    render();
    button();
  }

  function leaving(e) {
    e.preventDefault();
    e.returnValue = "";
  }

  // `at`: quando o botão Parar foi apertado; o que veio depois não faz parte do teste
  function stopTest(at = performance.now()) {
    if (!rec) return;
    const r = rec;
    rec = null;
    window.removeEventListener("beforeunload", leaving);
    const cut = at - r.start;
    let n = r.n;
    while (n && r.t[n - 1] > cut) n--;
    if (!r.warm || n < 10) {
      showToast("Gravação curta demais para medir. Grave pelo menos um segundo.", "info");
      if (!open) stop(); else render();
      return button();
    }
    const result = analyse({ ...r, n, hitches: r.hitches.filter(h => h.t < at), cut });
    const list = tests();
    result.name = `Teste ${1 + Math.max(0, ...list.map(t => Number(/^Teste (\d+)/.exec(t.name)?.[1]) || 0))}`;
    list.unshift(result);
    saveTests(list);
    view.tab = "tests";
    view.test = result.id;
    show();
    render();
  }

  function analyse(r) {
    const dts = r.dt.subarray(0, r.n), ts = r.t.subarray(0, r.n), s = stats(Array.from(dts));
    const away = r.gaps.reduce((a, [x, y]) => a + (Math.min(y, r.cut) - x), 0);
    // Linha do tempo: FPS em faixas iguais; null onde não houve medição
    const bins = Math.max(10, Math.min(160, Math.round(r.cut / 250))), size = r.cut / bins, count = new Array(bins).fill(0), time = new Array(bins).fill(0), peak = new Array(bins).fill(0);
    for (let i = 0; i < r.n; i++) {
      const b = Math.min(bins - 1, Math.floor(ts[i] / size));
      count[b]++;
      time[b] += dts[i];
      if (dts[i] > peak[b]) peak[b] = dts[i];
    }
    const fps = count.map((c, i) => (time[i] ? Math.round(c / time[i] * 1000) : null));
    // FPS mínimo: o pior segundo inteiro
    let min = Infinity;
    for (let i = 0, j = 0, acc = 0; i < r.n; i++) { acc += dts[i]; while (acc - dts[j] >= 1000) acc -= dts[j++]; if (acc >= 1000) min = Math.min(min, (i - j + 1) / acc * 1000); }
    const guilty = new Map();
    r.hitches.forEach(h => h.scripts.forEach(x => {
      const key = x.fn ? `${x.fn} (${x.file})` : x.file ? `${x.file} · ${x.via}` : x.via || "navegador";
      const g = guilty.get(key) || { key, ms: 0, times: 0 };
      g.ms += x.ms;
      g.times++;
      guilty.set(key, g);
    }));
    const hitches = r.hitches.map(h => ({ at: h.t - r.start, ms: Math.round(h.ms), action: h.action, module: h.module, code: Math.round(h.code), layout: Math.round(h.layout), who: h.scripts[0] ? (h.scripts[0].fn ? `${h.scripts[0].fn} (${h.scripts[0].file})` : h.scripts[0].file || h.scripts[0].via) : "" }));
    // Quadro perfeito é o que chega no ritmo da tela; vale o pior entre a proporção deles e o pior quadro
    const level = Math.max(s.good >= 0.95 ? 0 : s.good >= 0.8 ? 1 : 2, s.worst <= 50 ? 0 : s.worst <= 150 ? 1 : 2);
    return {
      id: `${Date.now().toString(36)}`, date: new Date().toISOString(), module: r.module, level, rate: rate || 60, length: r.cut - away, total: r.cut,
      fps: s.fps, min: min === Infinity ? s.fps : min, good: s.good, median: s.median, p95: s.p95, worst: s.worst, lost: s.lost, frames: r.n,
      count: r.hitches.length, blocked: r.hitches.reduce((a, h) => a + h.ms, 0),
      hitches: hitches.sort((a, b) => b.ms - a.ms).slice(0, 25), guilty: [...guilty.values()].sort((a, b) => b.ms - a.ms).slice(0, 6).map(g => ({ ...g, ms: Math.round(g.ms) })),
      event: r.worstEvent && { ms: r.worstEvent.ms, what: r.worstEvent.what, name: r.worstEvent.name }, shifts: r.shifts,
      memory: r.memory.length ? r.memory.map(v => Math.round(v * 10) / 10) : null, pressure: r.pressure,
      line: fps, gaps: r.gaps.map(([a, b]) => [Math.round(a), Math.round(b)]),
      actions: r.actions.filter(a => a.t - r.start >= 0 && a.t - r.start < r.cut).slice(-120).map(a => [Math.round(a.t - r.start), a.text, a.module])
    };
  }

  const tests = () => { try { const v = JSON.parse(localStorage.getItem(TESTS)); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
  function saveTests(list) {
    try { localStorage.setItem(TESTS, JSON.stringify(list.slice(0, MAX_TESTS))); } catch (_) { showToast("Não foi possível guardar o teste neste aparelho.", "error"); }
  }

  const LEVELS = [["Leve.", "ok"], ["Pesou um pouco.", "warn"], ["Pesado.", "bad"]];
  function verdict(t) {
    const many = t.count === 1 ? "Uma travada" : t.count ? `${n0(t.count)} travadas` : "Nenhuma travada";
    const who = t.hitches[0]?.who, top = who ? `, ${t.count === 1 ? "em" : "a maior em"} ${who}` : "";
    return `${lasted(t.length)} gravados. FPS médio ${n0(t.fps)} de ${t.rate}; pior quadro ${n0(t.worst)} ms. ${many}${top}.`;
  }

  /* ---------- janela ---------- */
  let win = null, open = false;
  const view = { tab: "now", test: null, compare: [], paused: new Map() };
  const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
  const keep = (patch) => { try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...patch })); } catch (_) { /* só não lembra a posição */ } };
  const ICON = {
    small: '<path d="M4 12h16"/>', big: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
    back: '<path d="M20 12H4m7-7l-7 7 7 7"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'
  };
  const icon = (id) => `<svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg>`;

  function build() {
    win = document.createElement("section");
    win.id = "perf-win";
    win.dataset.tourUi = ""; // não entra na gravação dos tutoriais
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", "Desempenho");
    document.body.appendChild(win);
    const s = saved();
    win.dataset.compact = String(!!s.compact);
    if (s.w) win.style.setProperty("--w", `${s.w}px`);
    if (s.h) win.style.setProperty("--h", `${s.h}px`);
    win.addEventListener("click", click);
    win.addEventListener("pointerdown", grab);
    win.addEventListener("change", e => { if (e.target.dataset.rename) { const list = tests(), t = list.find(x => x.id === e.target.dataset.rename); if (t) { t.name = e.target.value.trim() || t.name; saveTests(list); render(); } } });
    win.addEventListener("pointerover", e => { const row = e.target.closest("[data-anim]"); light(row ? groups.get(row.dataset.anim) : null); });
    win.addEventListener("pointerleave", () => light(null));
    win.addEventListener("pointermove", hoverLine);
    window.addEventListener("resize", () => { if (open) place(); });
  }

  function place(x = saved().x, y = saved().y) {
    const w = win.offsetWidth, h = win.offsetHeight;
    x ??= window.innerWidth - w - 24;
    y ??= 84;
    win.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, x)))}px`;
    win.style.top = `${Math.round(Math.max(8, Math.min(window.innerHeight - h - 8, y)))}px`;
  }

  // Arrasta pela barra de cima (ou por qualquer ponto livre, no modo compacto) e redimensiona pelo canto
  function grab(e) {
    if (e.target.closest("[data-do='rec']") && rec) rec.stopAt = performance.now();
    if (e.button !== 0) return;
    const size = e.target.closest(".perf-size");
    if (!size && (e.target.closest("button, input, a, canvas, label") || !e.target.closest(".perf-head, .perf-pill"))) return;
    e.preventDefault();
    const box = win.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    const move = (ev) => {
      if (size) {
        win.style.setProperty("--w", `${Math.max(330, Math.min(window.innerWidth - box.left - 8, box.width + ev.clientX - x0))}px`);
        win.style.setProperty("--h", `${Math.max(300, Math.min(window.innerHeight - box.top - 8, box.height + ev.clientY - y0))}px`);
      } else place(box.left + ev.clientX - x0, box.top + ev.clientY - y0);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const now = win.getBoundingClientRect();
      keep(size ? { w: Math.round(now.width), h: Math.round(now.height) } : { x: now.left, y: now.top });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  function click(e) {
    const b = e.target.closest("[data-do]");
    if (!b) return;
    const [what, arg] = [b.dataset.do, b.dataset.arg];
    if (what === "close") hide();
    else if (what === "compact") { const c = win.dataset.compact !== "true"; win.dataset.compact = String(c); keep({ compact: c }); render(); place(); }
    else if (what === "tab") { view.tab = arg; view.test = null; view.compare = []; render(); }
    else if (what === "rec") rec ? stopTest(rec.stopAt || performance.now()) : startTest();
    else if (what === "test") { view.test = arg; render(); }
    else if (what === "back") { view.test = null; view.compare = []; render(); }
    else if (what === "pick") { view.compare = view.compare.includes(arg) ? view.compare.filter(i => i !== arg) : [...view.compare, arg].slice(-2); render(); }
    else if (what === "drop") { saveTests(tests().filter(t => t.id !== arg)); view.test = null; view.compare = view.compare.filter(i => i !== arg); render(); }
    else if (what === "pause") toggleAnimation(arg);
    else if (what === "copy") navigator.clipboard.writeText(report()).then(() => showToast("Relatório copiado.", "success"), () => showToast("O navegador não deixou copiar.", "error"));
  }

  function show() {
    if (!win) build();
    start();
    open = true;
    win.hidden = false;
    render();
    place();
    button();
  }

  function hide() {
    open = false;
    win.hidden = true;
    light(null);
    resumeAnimations();
    if (!rec) stop();
    button();
  }

  // O botão do menu superior: a bolinha diz como a interface está, e pisca durante uma gravação
  function health() {
    const s = on && stats(recent(2000));
    if (!s) return "";
    return s.good < 0.8 || s.worst > 150 ? "bad" : s.good < 0.95 || s.worst > 50 ? "warn" : "ok";
  }
  function button() {
    const b = document.getElementById("header-perf-btn");
    if (!b) return;
    const state = on ? health() : "", recording = String(!!rec), active = String(open);
    if (b.dataset.health !== state) b.dataset.health = state;
    if (b.dataset.recording !== recording) { b.dataset.recording = recording; b.title = rec ? "Parar a gravação do teste" : "Desempenho"; }
    if (b.dataset.active !== active) b.dataset.active = active;
  }

  const TABS = [["now", "Agora"], ["hitches", "Travadas"], ["anims", "Animações"], ["system", "Sistema"], ["tests", "Testes"]];
  function render() {
    if (!win || win.hidden) return;
    const recLabel = () => (rec ? `<i></i>Parar <span data-v="rectime">0:00</span>` : "<i></i>Gravar um teste");
    if (win.dataset.compact === "true") {
      win.innerHTML = `<div class="perf-pill"><u data-v="dot"></u><b data-v="fps">–</b><span>FPS</span><em data-v="median"></em><canvas data-c="spark" width="150" height="36"></canvas>
        <button type="button" data-do="rec" class="perf-rec" data-on="${!!rec}" title="${rec ? "Parar" : "Gravar um teste"}">${rec ? recLabel() : "<i></i>"}</button>
        <button type="button" data-do="compact" title="Janela completa" aria-label="Janela completa">${icon("big")}</button></div>`;
      return paint(true);
    }
    win.innerHTML = `
      <header class="perf-head"><strong>Desempenho</strong>
        <button type="button" data-do="compact" title="Modo compacto" aria-label="Modo compacto">${icon("small")}</button>
        <button type="button" data-do="close" title="Fechar" aria-label="Fechar">${icon("close")}</button></header>
      <div class="perf-cards">
        <div><b data-v="fps">–</b><span data-v="of"></span></div><div><b data-v="median">–</b><span>por quadro</span></div>
        <div><b data-v="hitches">0</b><span>travadas</span></div><div><b data-v="cpu" class="is-text">–</b><span>processador</span></div>
      </div>
      <canvas data-c="live" class="perf-live" title="Tempo de cada quadro nos últimos 10 segundos. A linha é o limite para acompanhar a tela"></canvas>
      <nav class="perf-tabs">${TABS.map(([id, label]) => `<button type="button" data-do="tab" data-arg="${id}" aria-pressed="${view.tab === id}">${label}</button>`).join("")}</nav>
      <div class="perf-body" data-tab="${view.tab}"></div>
      <footer class="perf-foot"><button type="button" data-do="rec" class="perf-rec" data-on="${!!rec}">${recLabel()}</button>
        <button type="button" data-do="copy">Copiar relatório</button><small data-v="cost" title="Quanto a própria janela gasta"></small></footer>
      <span class="perf-size" title="Redimensionar"></span>`;
    body(true);
    paint(true);
  }

  const set = (name, text) => win.querySelectorAll(`[data-v="${name}"]`).forEach(el => { if (el.textContent !== text) el.textContent = text; });
  function paint(second) {
    if (!on || !win || win.hidden) return;
    const s = stats(recent(1000)), ten = stats(recent(SPAN));
    if (s) {
      set("fps", n0(Math.min(s.fps, (rate || 999) * 1.02)));
      set("median", `${n1(s.median)} ms`);
      session.min = Math.min(session.min, session.frames > 90 ? s.fps : Infinity);
    }
    set("of", `FPS de ${rate || "…"} Hz`);
    set("hitches", n0(session.hitches.length));
    set("cpu", session.pressure ? PRESSURE[session.pressure][0] : "–");
    set("cost", `esta janela: ${n1(cost / Math.max(1, costFrames)) === "0" ? "menos de 0,1" : n1(cost / Math.max(1, costFrames))} ms por quadro`);
    if (rec) set("rectime", clock(performance.now() - rec.start));
    win.querySelectorAll('[data-v="dot"]').forEach(el => { el.dataset.health = health(); });
    const live = win.querySelector('[data-c="live"], [data-c="spark"]');
    if (live) drawLive(live);
    if (second || view.tab === "now") body(false, ten);
  }

  const css = (name) => getComputedStyle(win).getPropertyValue(name).trim();
  function sized(canvas) {
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return [ctx, w, h];
  }

  function drawLive(canvas) {
    const [ctx, w, h] = sized(canvas), now = performance.now(), b = budget(), cols = Math.max(20, Math.floor(w / 3)), peak = new Float32Array(cols);
    for (let k = ring.n - 1; k >= Math.max(0, ring.n - RING); k--) {
      const i = k % RING, age = now - ring.t[i];
      if (age > SPAN) break;
      const c = Math.max(0, Math.min(cols - 1, cols - 1 - Math.floor(age / SPAN * cols)));
      if (ring.dt[i] > peak[c]) peak[c] = ring.dt[i];
    }
    const top = Math.max(b * 3, 50), color = [css("--ok"), css("--warn"), css("--bad")];
    for (let c = 0; c < cols; c++) {
      if (!peak[c]) continue;
      const tall = Math.max(2, Math.min(1, peak[c] / top) * (h - 2));
      ctx.fillStyle = color[peak[c] <= b * 1.5 ? 0 : peak[c] <= b * 3.5 ? 1 : 2];
      ctx.fillRect(c * (w / cols), h - tall, Math.max(1, w / cols - 1), tall);
    }
    if (h > 40) { ctx.strokeStyle = css("--line"); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(0, h - b / top * (h - 2)); ctx.lineTo(w, h - b / top * (h - 2)); ctx.stroke(); }
  }

  // Miniatura de histórico: valores do mais antigo ao mais novo
  function spark(canvas, values, top) {
    if (!canvas || values.length < 2) return;
    const [ctx, w, h] = sized(canvas), max = top || Math.max(...values) * 1.1, min = top ? 0 : Math.min(...values) * 0.9;
    ctx.strokeStyle = css("--brand");
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    values.forEach((v, i) => { const x = i / (values.length - 1) * w, y = h - 2 - (v - min) / Math.max(1e-6, max - min) * (h - 4); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke();
  }

  const row = (label, value, hint = "") => `<div class="perf-row"${hint ? ` title="${esc(hint)}"` : ""}><span>${label}</span><b>${value}</b></div>`;
  let shown = "";
  function body(force, ten = null) {
    const host = win.querySelector(".perf-body");
    if (!host) return;
    if (host.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return; // renomeando um teste
    const html = { now: nowHTML, hitches: hitchesHTML, anims: animsHTML, system: systemHTML, tests: testsHTML }[view.tab](ten || stats(recent(SPAN)));
    const changed = force || html !== shown;
    if (changed) { const top = force ? 0 : host.scrollTop; host.innerHTML = shown = html; host.scrollTop = top; }
    if (view.tab === "system") { spark(host.querySelector('[data-c="mem"]'), session.memory); spark(host.querySelector('[data-c="cpu"]'), session.pressures, 3.2); }
    if (view.tab === "tests" && changed) host.querySelectorAll("canvas[data-line]").forEach(c => drawLine(c));
  }

  function nowHTML(s) {
    if (!s) return `<p>Medindo…</p>`;
    const ev = session.event, worst = session.worstEvent;
    const reply = (e) => (e ? `${n0(e.ms)} ms · ${e.what}${e.name ? ` em ${esc(e.name)}` : ""}` : types.includes("event") ? "nenhuma ainda" : NA);
    return `<h4>Últimos 10 segundos</h4>
      ${row("FPS médio", n0(s.fps))}
      ${row("1% piores quadros", `${n0(s.low1)} FPS`, "O FPS que você teria se todos os quadros fossem como os 1% mais lentos")}
      ${row("Quadro típico", `${n1(s.median)} ms`)}
      ${row("5% piores passam de", `${n1(s.p95)} ms`)}
      ${row("Quadros perdidos", n0(s.lost), "Quadros que a tela esperava e não chegaram a tempo")}
      <h4>Desde que a janela abriu</h4>
      ${row("Menor FPS em um segundo", session.min === Infinity ? "–" : n0(session.min))}
      ${row("Resposta da última ação", reply(ev), "Do clique ou tecla até a tela mudar. Até 200 ms parece imediato; só aparece a partir de 16 ms")}
      ${row("Resposta mais lenta", reply(worst))}
      ${row("Saltos de layout", types.includes("layout-shift") ? n0(session.shifts) : NA, "Elementos que mudaram de lugar sozinhos")}
      <p class="perf-hint">Mede o que trava a interface. Uma cena pesada só para a placa de vídeo pode aparecer pouco aqui.</p>`;
  }

  function hitchHTML(h) {
    const who = h.scripts[0];
    const parts = [["código", h.code], ["layout e desenho", h.layout], ["outros", h.other]].filter(([, ms]) => ms >= 1);
    return `<li data-level="${h.ms > 150 ? "bad" : "warn"}"><div><b>${n0(h.ms)} ms</b><span>${h.when} · ${esc(h.module)}${h.action ? ` · após ${esc(h.action)}` : ""}</span></div>
      ${who ? `<p><code>${esc(who.fn || who.via || "código")}</code>${who.file ? ` ${esc(who.file)}` : ""} · ${n0(who.ms)} ms${who.forced > 5 ? ` (${n0(who.forced)} ms refazendo o layout)` : ""}</p>` : LOAF ? "<p>Sem código do app no meio: desenho da página ou trabalho do navegador.</p>" : ""}
      ${LOAF ? `<small>${parts.map(([n, ms]) => `${n} ${n0(ms)} ms`).join(" · ")}</small>` : ""}</li>`;
  }
  function hitchesHTML() {
    if (!LOAF && !types.includes("longtask")) return `<p>O registro de travadas ${NA}.</p>`;
    if (!session.hitches.length) return `<p>Nenhuma travada desde que a janela abriu. Entra aqui todo quadro que segura a interface por mais de 50 ms.</p>`;
    return `<ul class="perf-list">${session.hitches.map(hitchHTML).join("")}</ul><p class="perf-hint">${LOAF ? "A função é a que o navegador chamou; o tempo inclui tudo o que ela chamou por dentro." : `O nome da função responsável ${NA}.`}</p>`;
  }

  /* ---------- animações ---------- */
  let groups = new Map(), overlay = null;
  const describe = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${!el.id && el.classList?.length ? `.${[...el.classList].slice(0, 2).join(".")}` : ""}` : "elemento");
  function collect() {
    groups = new Map();
    for (const a of document.getAnimations?.() || []) {
      const el = a.effect?.target;
      if (!el || el.closest("#perf-win, #header-perf-btn, .perf-spot") || (a.playState !== "running" && !view.paused.has(a))) continue;
      const kind = a.animationName ? "animação" : a.transitionProperty ? "transição" : "animação do app", name = a.animationName || a.transitionProperty || a.id || "sem nome";
      const key = `${name}|${describe(el)}${a.effect.pseudoElement || ""}`;
      const g = groups.get(key) || { key, name, kind, target: describe(el) + (a.effect.pseudoElement || ""), list: [], costly: new Set(), timing: a.effect.getComputedTiming() };
      g.list.push(a);
      if (g.list.length === 1) (a.effect.getKeyframes?.() || []).forEach(k => Object.keys(k).forEach(p => { if (!CHEAP.has(p) && k[p] !== undefined) g.costly.add(p); }));
      groups.set(key, g);
    }
  }
  function animsHTML() {
    const bAnim = window.BoardEditor?.getActiveAnimationStats?.();
    const boardCard = bAnim && (bAnim.playing || bAnim.tracks > 0 || bAnim.totalAnimations > 0)
      ? `<div class="perf-board-anim" data-level="${bAnim.avgTickMs > 6 ? "warn" : "ok"}"><b>Lousa · ${bAnim.playing ? "tocando" : "parada"}</b> · ${n0(bAnim.tracks)} ${bAnim.tracks === 1 ? "faixa ativa" : "faixas ativas"} · ${n0(bAnim.totalAnimations)} ${bAnim.totalAnimations === 1 ? "animação" : "animações"} · média ${n1(bAnim.avgTickMs || 0)} ms/quadro</div>`
      : "";
    if (!document.getAnimations) return `${boardCard}<p>A lista de animações ${NA}.</p>`;
    collect();
    if (!groups.size) return `${boardCard}<p>Nenhuma animação CSS rodando agora. As rápidas aparecem só enquanto duram; para medi-las, grave um teste.</p><p class="perf-hint">Desenhos em canvas, como a cena 3D e o giz, não entram nesta lista.</p>`;
    return `${boardCard}<ul class="perf-list">${[...groups.values()].sort((a, b) => b.costly.size - a.costly.size || b.list.length - a.list.length).slice(0, 40).map(g => {
      const paused = view.paused.has(g.list[0]), d = g.timing.duration, loops = g.timing.iterations === Infinity;
      return `<li data-anim="${esc(g.key)}" data-level="${g.costly.size ? "warn" : "ok"}"><div><b>${esc(g.name)}</b><span>${g.kind} · ${esc(g.target)}${g.list.length > 1 ? ` · ${g.list.length} cópias` : ""}</span>
        <button type="button" data-do="pause" data-arg="${esc(g.key)}">${paused ? "Continuar" : "Pausar"}</button></div>
        <small>${typeof d === "number" ? `${n0(d)} ms` : ""}${loops ? " · sem fim" : ""}${g.costly.size ? ` · mexe em ${[...g.costly].slice(0, 4).map(p => `<code>${esc(p)}</code>`).join(", ")}: mais pesado que mover ou esmaecer` : " · leve"}</small></li>`;
    }).join("")}</ul><p class="perf-hint">Passe o mouse para ver onde está. Desenhos em canvas não entram nesta lista.</p>`;
  }
  function toggleAnimation(key) {
    const g = groups.get(key);
    if (!g) return;
    const paused = view.paused.has(g.list[0]);
    g.list.forEach(a => { if (paused) { view.paused.delete(a); a.play(); } else { view.paused.set(a, true); a.pause(); } });
    body(true);
  }
  function resumeAnimations() {
    view.paused.forEach((_, a) => { try { a.play(); } catch (_e) { /* o elemento já saiu da tela */ } });
    view.paused.clear();
  }
  function light(group) {
    overlay?.remove();
    overlay = null;
    if (!group) return;
    overlay = document.createElement("div");
    overlay.className = "perf-spot";
    group.list.slice(0, 30).forEach(a => {
      const r = a.effect?.target?.getBoundingClientRect?.();
      if (!r || !r.width) return;
      const box = document.createElement("i");
      box.style.cssText = `left:${r.left - 3}px;top:${r.top - 3}px;width:${r.width + 6}px;height:${r.height + 6}px`;
      overlay.appendChild(box);
    });
    document.body.appendChild(overlay);
  }

  /* ---------- sistema ---------- */
  function memoryNote(m) {
    if (m.length < 60) return "";
    const q = Math.floor(m.length / 4), first = Math.min(...m.slice(0, q)), end = Math.min(...m.slice(-q));
    return end > first * 1.3 && end - first > 20 ? `<p class="perf-alert">A memória só cresceu desde que a janela abriu: de ${n0(first)} para ${n0(end)} MB. Se continuar assim sem você abrir nada novo, algo não está sendo liberado.</p>` : "";
  }
  function scene3d() {
    try { return window.Model3DStudio?.view?.stats?.() || null; } catch (_) { return null; }
  }
  function systemHTML() {
    const files = performance.getEntriesByType("resource"), size = files.reduce((a, f) => a + (f.decodedBodySize || 0), 0), m = session.memory, scene = scene3d();
    return `<h4>Processador</h4>
      ${row("Pressão no computador", session.pressure ? PRESSURE[session.pressure][0] : "PressureObserver" in window ? "esperando" : NA, "Vale para o computador inteiro, não só para o PaperDash. O navegador não informa a porcentagem")}
      ${session.pressures.length > 1 ? '<canvas data-c="cpu" class="perf-spark"></canvas>' : ""}
      <h4>Memória do JavaScript</h4>
      ${row("Em uso", m.length ? `${n0(m[m.length - 1])} MB` : performance.memory ? "medindo" : NA, "Valor aproximado. Não inclui imagens nem a placa de vídeo")}
      ${m.length > 1 ? '<canvas data-c="mem" class="perf-spark"></canvas>' : ""}${memoryNote(m)}
      <h4>Página</h4>
      ${row(`Elementos${moduleLabel() ? ` em ${esc(moduleLabel())}` : ""}`, n0((document.getElementById("main-content") || document.body).getElementsByTagName("*").length))}
      ${row("Elementos na página toda", n0(document.getElementsByTagName("*").length), "Acima de uns 5 mil, mudanças de layout começam a pesar")}
      ${row("Arquivos carregados", `${n0(files.length)}${size ? ` · ${n1(size / 1048576)} MB` : ""}`, "Só os que o navegador ainda lembra")}
      <h4>Cena 3D</h4>
      ${scene ? row("Triângulos por quadro", n0(scene.triangles)) + row("Chamadas de desenho", n0(scene.calls)) + row("Formas e texturas na placa", `${n0(scene.geometries)} e ${n0(scene.textures)}`) : "<p>Abra a Modelagem 3D para ver.</p>"}
      <h4>Aparelho</h4>
      ${row("Taxa da tela", rate ? `${rate} Hz` : "medindo", "Estimada pelos quadros")}
      ${row("Núcleos", navigator.hardwareConcurrency || NA)}
      ${row("Memória do aparelho", navigator.deviceMemory ? `${navigator.deviceMemory} GB ou mais` : NA, "O navegador arredonda este valor de propósito")}
      ${row("Navegador", esc((navigator.userAgent.match(/(Edg|OPR|Firefox|Chrome|Version)\/[\d]+/) || ["desconhecido"])[0].replace("Edg", "Edge").replace("OPR", "Opera").replace("Version", "Safari").replace("/", " ")))}`;
  }

  /* ---------- testes ---------- */
  function testsHTML() {
    const list = tests(), pair = view.compare.map(id => list.find(t => t.id === id)).filter(Boolean);
    if (pair.length === 2) return compareHTML(...pair.sort((a, b) => a.date.localeCompare(b.date)));
    const t = view.test && list.find(x => x.id === view.test);
    if (t) return testHTML(t);
    if (!list.length) return `<p>Nenhum teste ainda. Clique em <b>Gravar um teste</b>, faça qualquer coisa no PaperDash pelo tempo que quiser e clique em <b>Parar</b>: o resultado aparece aqui.</p>`;
    return `<ul class="perf-list">${list.map(x => `<li data-level="${LEVELS[x.level][1]}"><div><label title="Marcar para comparar"><input type="checkbox" data-do="pick" data-arg="${x.id}" ${view.compare.includes(x.id) ? "checked" : ""}></label>
      <button type="button" class="perf-open" data-do="test" data-arg="${x.id}"><b>${esc(x.name)}</b><span>${new Date(x.date).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })} · ${esc(x.module)} · ${LEVELS[x.level][0].slice(0, -1)} · ${n0(x.fps)} FPS</span></button></div></li>`).join("")}</ul>
      <p class="perf-hint">Marque dois para comparar. Ficam guardados os ${MAX_TESTS} últimos.</p>`;
  }

  function testHTML(t) {
    const mem = t.memory ? t.memory[1] - t.memory[0] : null;
    return `<div class="perf-bar"><button type="button" data-do="back" title="Todos os testes" aria-label="Todos os testes">${icon("back")}</button>
        <input type="text" value="${esc(t.name)}" data-rename="${t.id}" maxlength="40" aria-label="Nome do teste"><button type="button" data-do="drop" data-arg="${t.id}" title="Apagar o teste" aria-label="Apagar o teste">${icon("trash")}</button></div>
      <p class="perf-verdict" data-level="${LEVELS[t.level][1]}"><b>${LEVELS[t.level][0]}</b> ${esc(verdict(t))}</p>
      <h4>FPS do começo ao fim</h4>
      <canvas class="perf-line" data-line="${t.id}"></canvas><p class="perf-hint" data-tip="${t.id}">Passe o mouse para ver o que você fazia em cada momento.</p>
      ${t.hitches.length ? `<h4>Maiores travadas</h4><ul class="perf-list">${t.hitches.slice(0, 6).map(h => `<li data-level="${h.ms > 150 ? "bad" : "warn"}"><div><b>${n0(h.ms)} ms</b><span>aos ${clock(h.at)} · ${esc(h.module)}${h.action ? ` · após ${esc(h.action)}` : ""}</span></div>${h.who ? `<p><code>${esc(h.who)}</code></p>` : ""}</li>`).join("")}</ul>` : ""}
      ${t.guilty.length ? `<h4>Quem mais segurou a interface</h4>${t.guilty.map(g => row(`<code>${esc(g.key)}</code>`, `${n0(g.ms)} ms${g.times > 1 ? ` em ${g.times} vezes` : ""}`)).join("")}` : ""}
      <h4>Números</h4>
      ${row("Quadros no ritmo da tela", `${n0(t.good * 100)}%`)}${row("Menor FPS em um segundo", n0(t.min))}
      ${row("Quadro típico · 5% piores", `${n1(t.median)} · ${n1(t.p95)} ms`)}${row("Quadros perdidos", n0(t.lost))}
      ${row("Resposta mais lenta", t.event ? `${n0(t.event.ms)} ms · ${t.event.what}${t.event.name ? ` em ${esc(t.event.name)}` : ""}` : types.includes("event") ? "nenhuma acima de 16 ms" : NA)}
      ${row("Memória", mem === null ? NA : `${mem >= 0 ? "+" : "−"}${n1(Math.abs(mem))} MB`)}
      ${row("Maior pressão no processador", t.pressure >= 0 ? Object.values(PRESSURE)[t.pressure][0] : "PressureObserver" in window ? "sem leitura" : NA)}
      ${t.gaps.length ? row("Fora da conta", `${lasted(t.total - t.length)} em outra aba`) : ""}`;
  }

  function compareHTML(a, b) {
    const better = (x, y, up, unit = "", f = n0) => { const d = y - x, near = Math.abs(d) < Math.max(0.5, Math.abs(x) * 0.03); return [f(x) + unit, f(y) + unit, near ? "igual" : `${d > 0 ? "+" : "−"}${f(Math.abs(d))}${unit}`, near ? "" : (d > 0) === up ? "ok" : "bad"]; };
    const rows = [["FPS médio", ...better(a.fps, b.fps, true)], ["Menor FPS", ...better(a.min, b.min, true)], ["No ritmo da tela", ...better(a.good * 100, b.good * 100, true, "%")], ["Quadro típico", ...better(a.median, b.median, false, " ms", n1)], ["5% piores", ...better(a.p95, b.p95, false, " ms", n1)], ["Pior quadro", ...better(a.worst, b.worst, false, " ms")],
      ["Travadas por minuto", ...better(a.count / a.length * 60000, b.count / b.length * 60000, false, "", n1)], ...(a.event && b.event ? [["Resposta mais lenta", ...better(a.event.ms, b.event.ms, false, " ms")]] : [])];
    return `<div class="perf-bar"><button type="button" data-do="back" title="Todos os testes" aria-label="Todos os testes">${icon("back")}</button><strong>Comparação</strong></div>
      <table class="perf-table"><thead><tr><th></th><th>${esc(a.name)}</th><th>${esc(b.name)}</th><th>mudou</th></tr></thead>
      <tbody><tr><td>Resultado</td><td>${LEVELS[a.level][0].slice(0, -1)}</td><td>${LEVELS[b.level][0].slice(0, -1)}</td><td></td></tr>${rows.map(([n, x, y, d, c]) => `<tr><td>${n}</td><td>${x}</td><td>${y}</td><td data-level="${c}">${d}</td></tr>`).join("")}</tbody></table>
      <canvas class="perf-line" data-line="${a.id}"></canvas><p class="perf-hint" data-tip="${a.id}">${esc(a.name)}</p><canvas class="perf-line" data-line="${b.id}"></canvas><p class="perf-hint" data-tip="${b.id}">${esc(b.name)}</p>`;
  }

  function drawLine(canvas, at = null) {
    const t = tests().find(x => x.id === canvas.dataset.line);
    if (!t) return;
    const [ctx, w, h] = sized(canvas), n = t.line.length, top = t.rate * 1.08;
    ctx.fillStyle = css("--soft");
    t.gaps.forEach(([a, b]) => ctx.fillRect(a / t.total * w, 0, Math.max(2, (b - a) / t.total * w), h));
    t.line.forEach((v, i) => {
      if (v === null) return;
      ctx.fillStyle = v >= t.rate * 0.9 ? css("--ok") : v >= t.rate * 0.6 ? css("--warn") : css("--bad");
      const tall = Math.max(2, Math.min(1, v / top) * (h - 4));
      ctx.fillRect(i / n * w, h - tall, Math.max(1, w / n - 0.6), tall);
    });
    ctx.fillStyle = css("--bad");
    t.hitches.forEach(x => { const px = x.at / t.total * w; ctx.beginPath(); ctx.moveTo(px - 4, 0); ctx.lineTo(px + 4, 0); ctx.lineTo(px, 6); ctx.fill(); });
    if (at !== null) { ctx.fillStyle = css("--text"); ctx.fillRect(at * w, 0, 1, h); }
  }
  function hoverLine(e) {
    const canvas = e.target.closest?.("canvas[data-line]");
    if (!canvas) return;
    const t = tests().find(x => x.id === canvas.dataset.line), r = canvas.getBoundingClientRect(), at = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width));
    if (!t) return;
    const ms = at * t.total, fps = t.line[Math.floor(at * t.line.length)], did = [...t.actions].reverse().find(([x]) => x <= ms + 150), stuck = t.hitches.find(x => Math.abs(x.at + x.ms / 2 - ms) < Math.max(x.ms / 2, t.total / r.width * 5));
    drawLine(canvas, at);
    const tip = win.querySelector(`[data-tip="${t.id}"]`);
    if (tip) tip.textContent = `${clock(ms)} · ${fps === null ? "sem medição" : `${fps} FPS`}${stuck ? ` · travada de ${n0(stuck.ms)} ms` : ""}${did ? ` · ${did[1]}${did[2] ? `, em ${did[2]}` : ""}` : ""}`;
  }

  function report() {
    const t = view.tab === "tests" && view.test && tests().find(x => x.id === view.test), lines = ["PaperDash · Desempenho", new Date(t ? t.date : Date.now()).toLocaleString("pt-BR"), `Tela ${rate || "?"} Hz · ${navigator.hardwareConcurrency || "?"} núcleos · ${navigator.userAgent}`, ""];
    if (t) {
      lines.push(`${t.name} (${t.module}): ${LEVELS[t.level][0]} ${verdict(t)}`, `No ritmo da tela: ${n0(t.good * 100)}% · menor FPS: ${n0(t.min)} · típico ${n1(t.median)} ms · 5% piores ${n1(t.p95)} ms · perdidos ${n0(t.lost)}`);
      t.guilty.forEach(g => lines.push(`  ${g.key}: ${n0(g.ms)} ms em ${g.times}`));
      t.hitches.slice(0, 10).forEach(h => lines.push(`  ${clock(h.at)} ${n0(h.ms)} ms · ${h.module} · ${h.action || "sem ação"} · ${h.who || "navegador"}`));
    } else {
      const s = stats(recent(SPAN));
      if (s) lines.push(`Últimos 10 s: ${n0(s.fps)} FPS · típico ${n1(s.median)} ms · 5% piores ${n1(s.p95)} ms · perdidos ${n0(s.lost)}`);
      lines.push(`Processador: ${session.pressure ? PRESSURE[session.pressure][0] : "–"} · memória JS: ${session.memory.length ? `${n0(session.memory[session.memory.length - 1])} MB` : "–"} · elementos: ${n0(document.getElementsByTagName("*").length)}`, "Travadas:");
      session.hitches.slice(0, 12).forEach(h => lines.push(`  ${h.when} ${n0(h.ms)} ms · ${h.module} · ${h.action || "sem ação"} · ${h.scripts[0] ? `${h.scripts[0].fn || h.scripts[0].via} ${h.scripts[0].file}` : "navegador"}`));
    }
    return lines.join("\n");
  }

  window.PerfMonitor = {
    // Botão do menu superior: com a janela fechada e um teste gravando, o clique para o teste
    toggle() {
      if (rec && !open) stopTest();
      else open ? hide() : show();
    }
  };
})();
