/* =========================================================================
   C/C++ STUDIO (EDITOR + DEBUGGER GDB/MI + MODO NOTEBOOK C/C++)
   Carregado sob demanda (lazy loading) ao abrir a aba "C/C++ Studio".
   ========================================================================= */

window.CppStudio = {
  DEFAULT_CODE: `#include <iostream>
#include <vector>
#include <numeric>

int somaVetor(const std::vector<int>& v) {
  int total = 0;
  for (int x : v) {
    total += x;
  }
  return total;
}

int main() {
  std::vector<int> valores = {10, 20, 30, 40};
  int resultado = somaVetor(valores);
  std::cout << "Soma: " << resultado << std::endl;
  return 0;
}
`,

  DEFAULT_PREAMBLE: `#include <iostream>
#include <vector>
#include <string>
#include <algorithm>
using namespace std;`,

  DEFAULT_CELLS: [
    {
      id: "cell_md_1",
      type: "markdown",
      editing: false,
      content: "## Notebook C/C++ (Preâmbulo Compartilhado)\nEscreva anotações em Markdown/LaTeX ($O(n \\log n)$) e teste trechos **C/C++** diretamente abaixo."
    },
    {
      id: "cell_code_1",
      type: "code",
      content: `vector<int> nums = {5, 2, 9, 1, 7};
sort(nums.begin(), nums.end());
for (int n : nums) cout << n << " ";
cout << endl;`,
      lastOutput: null
    }
  ],

  state: null,
  _loadedContextKey: null,
  _saveTimer: null,
  _shortcutsBound: false,
  _urlEditorOpen: false,
  _debugDrawerOpen: false,
  _runningRun: false,
  _runningAllCells: false,

  health: {
    status: "unknown", // "unknown" | "checking" | "online" | "offline"
    tools: null,
    error: ""
  },

  output: {
    stdout: "",
    stderr: "",
    compileMs: null,
    runMs: null,
    exitCode: null,
    errorLines: []
  },

  debug: {
    active: false,
    connecting: false,
    paused: false,
    pausedLine: null,
    reason: "",
    ws: null,
    variables: [],
    stack: [],
    watchValues: {}
  },

  esc(str) { return escapeHtml(str); },

  getContextKey() {
    return APP.currentPaper?.paper_id ? `paper:${APP.currentPaper.paper_id}` : "standalone";
  },

  getPlatformConfig() {
    if (typeof window.PaperDashPlatform !== "undefined" && typeof window.PaperDashPlatform.getConfig === "function") {
      return window.PaperDashPlatform.getConfig();
    }
    return {
      id: "linux",
      label: "Linux",
      startCommand: "python3 server/cpp_bridge.py",
      scriptCommand: "./server/start_cpp_bridge.sh",
      exeLabel: "binário",
      linkMath: true,
      linkPthread: true,
      cppCompiler: "g++",
      cCompiler: "gcc",
      installHint: "sudo apt install g++ gcc gdb",
      mode: "auto"
    };
  },

  applyPlatformConfig(forceSync = false) {
    if (!this.state) return;
    const cfg = this.getPlatformConfig();
    const isAuto = !window.PaperDashPlatform || window.PaperDashPlatform.getMode() === "auto";
    if (forceSync || (isAuto && this.state.osSyncedTarget !== cfg.id)) {
      this.state.linkMath = !!cfg.linkMath;
      this.state.linkPthread = !!cfg.linkPthread;
      this.state.osSyncedTarget = cfg.id;
      this.scheduleSave();
      if (APP.activeTab === "cpp") {
        this.renderWorkspace(true);
      }
    }
  },

  async copyBridgeCommand(cmd) {
    const text = cmd || this.getPlatformConfig().startCommand;
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
    if (typeof showToast === "function") {
      showToast(`Comando copiado: ${text}`, "success");
    }
  },

  defaultState() {
    const cfg = this.getPlatformConfig();
    return {
      mode: "editor",
      serverUrl: "http://127.0.0.1:8765",
      lang: "cpp",
      stdFlag: "-std=c++20",
      optFlag: "-O2",
      warnings: true,
      linkMath: !!cfg.linkMath,
      linkPthread: !!cfg.linkPthread,
      osSyncedTarget: cfg.id,
      detached: false,
      code: this.DEFAULT_CODE,
      stdin: "",
      breakpoints: [7],
      watches: ["resultado", "total"],
      preamble: this.DEFAULT_PREAMBLE,
      preambleOpen: false,
      cells: JSON.parse(JSON.stringify(this.DEFAULT_CELLS))
    };
  },

  normalizeState(raw) {
    const def = this.defaultState();
    const s = raw && typeof raw === "object" ? raw : {};
    const cfg = this.getPlatformConfig();
    const isAuto = !window.PaperDashPlatform || window.PaperDashPlatform.getMode() === "auto";
    const osChanged = isAuto && s.osSyncedTarget !== cfg.id;
    return {
      mode: s.mode === "notebook" ? "notebook" : "editor",
      serverUrl: typeof s.serverUrl === "string" && s.serverUrl.trim() ? s.serverUrl.trim().replace(/\/+$/, "") : def.serverUrl,
      lang: s.lang === "c" ? "c" : "cpp",
      stdFlag: typeof s.stdFlag === "string" ? s.stdFlag : def.stdFlag,
      optFlag: typeof s.optFlag === "string" ? s.optFlag : def.optFlag,
      warnings: typeof s.warnings === "boolean" ? s.warnings : def.warnings,
      linkMath: osChanged ? def.linkMath : (typeof s.linkMath === "boolean" ? s.linkMath : def.linkMath),
      linkPthread: osChanged ? def.linkPthread : (typeof s.linkPthread === "boolean" ? s.linkPthread : def.linkPthread),
      osSyncedTarget: osChanged ? cfg.id : (typeof s.osSyncedTarget === "string" ? s.osSyncedTarget : cfg.id),
      detached: !!s.detached,
      code: typeof s.code === "string" ? s.code : def.code,
      stdin: typeof s.stdin === "string" ? s.stdin : "",
      breakpoints: Array.isArray(s.breakpoints) ? s.breakpoints.map(n => parseInt(n, 10)).filter(n => n > 0) : def.breakpoints,
      watches: Array.isArray(s.watches) ? s.watches.filter(w => typeof w === "string" && w.trim()) : def.watches,
      preamble: typeof s.preamble === "string" ? s.preamble : def.preamble,
      preambleOpen: !!s.preambleOpen,
      cells: Array.isArray(s.cells) && s.cells.length ? s.cells : def.cells
    };
  },

  ensureLoaded() {
    const key = this.getContextKey();
    if (this.state && this._loadedContextKey === key) return;
    if (this.debug.active) this.stopDebug(true);
    this._loadedContextKey = key;

    let raw = null;
    if (APP.currentPaper && APP.currentUserState) {
      raw = APP.currentUserState.cpp_studio || null;
    } else {
      try {
        raw = JSON.parse(localStorage.getItem("paperdash-cpp-studio-standalone") || "null");
      } catch (_) { raw = null; }
    }
    this.state = this.normalizeState(raw);
  },

  scheduleSave() {
    if (!this.state) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 280);
  },

  async saveNow() {
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    if (!this.state) return;
    const snapshot = JSON.parse(JSON.stringify(this.state));
    if (APP.currentPaper && APP.currentUserState) {
      APP.currentUserState.cpp_studio = snapshot;
      if (typeof persistUserState === "function") await persistUserState(APP.currentUserState);
    } else {
      try {
        localStorage.setItem("paperdash-cpp-studio-standalone", JSON.stringify(snapshot));
      } catch (_) { }
    }
  },

  // Troca de projeto ou backup: o que falta gravar ainda é do projeto atual
  async leaveProject() {
    if (this._saveTimer) await this.saveNow();
  },

  // Relê o código na próxima vez que a aba for desenhada (ensureLoaded)
  enterProject() { this._loadedContextKey = null; },

  bindShortcuts() {
    if (this._shortcutsBound) return;
    this._shortcutsBound = true;
    document.addEventListener("keydown", (e) => {
      if (APP.activeTab !== "cpp" || !this.debug.active) return;
      if (e.key === "F5") {
        e.preventDefault();
        this.sendDebugAction("continue");
      } else if (e.key === "F10") {
        e.preventDefault();
        this.sendDebugAction("step_over");
      } else if (e.key === "F11" && e.shiftKey) {
        e.preventDefault();
        this.sendDebugAction("step_out");
      } else if (e.key === "F11") {
        e.preventDefault();
        this.sendDebugAction("step_into");
      }
    });
  },

  getServerUrl() {
    this.ensureLoaded();
    return (this.state.serverUrl || "http://127.0.0.1:8765").replace(/\/+$/, "");
  },

  async checkHealth(silent = false) {
    this.ensureLoaded();
    this.health.status = "checking";
    this.updateHealthPill();
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
    try {
      const res = await fetch(`${this.getServerUrl()}/health`, {
        method: "GET",
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.health = {
        status: data?.ok ? "online" : "offline",
        tools: data?.tools || null,
        platform: data?.platform || null,
        osFamily: data?.os_family || null,
        backend: data?.backend || null,
        error: ""
      };
      if (typeof window.PaperDashPlatform !== "undefined" && typeof window.PaperDashPlatform.setServerHealth === "function") {
        window.PaperDashPlatform.setServerHealth(data);
      }
      if (!silent && typeof showToast === "function") {
        showToast("Servidor local C/C++ conectado.", "success");
      }
    } catch (err) {
      this.health = {
        status: "offline",
        tools: null,
        error: err?.message || "Sem conexão"
      };
      if (!silent && typeof showToast === "function") {
        showToast(`Servidor local não encontrado. Execute ${this.getPlatformConfig().startCommand}`, "info");
      }
    } finally {
      if (timer) clearTimeout(timer);
      this.updateHealthPill();
    }
  },

  updateHealthPill() {
    const pill = document.getElementById("cpp-health-pill");
    if (!pill) return;
    const st = this.health.status;
    const cfg = this.getPlatformConfig();
    if (st === "online") {
      const hasGdb = !!this.health.tools?.gdb;
      const cppTool = this.health.tools?.["g++"] ? "g++" : (this.health.tools?.["clang++"] ? "clang++" : (this.health.tools?.gcc ? "gcc" : (this.health.tools?.clang ? "clang" : null)));
      pill.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70";
      pill.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span><span>Conectado (${this.esc(cfg.label)} • ${cppTool || "sem compilador"} • ${hasGdb ? "gdb" : "sem gdb"})</span>`;
    } else if (st === "checking") {
      pill.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70";
      pill.innerHTML = `<span class="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span><span>Verificando...</span>`;
    } else {
      pill.className = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70";
      pill.innerHTML = `<span class="w-2 h-2 rounded-full bg-rose-500"></span><span>Desconectado (${this.esc(cfg.label)})</span>`;
    }
  },

  buildFlags() {
    const flags = [];
    if (this.state.stdFlag) flags.push(this.state.stdFlag);
    if (this.state.optFlag) flags.push(this.state.optFlag);
    if (this.state.warnings) flags.push("-Wall");
    if (this.state.linkMath) flags.push("-lm");
    if (this.state.linkPthread) flags.push("-pthread");
    return flags;
  },

  parseErrorLines(stderr) {
    if (!stderr) return [];
    const lines = new Set();
    const re = /(?:main\.(?:cpp|c)|<stdin>):(\d+):/g;
    let m;
    while ((m = re.exec(stderr)) !== null) {
      const ln = parseInt(m[1], 10);
      if (ln > 0) lines.add(ln);
    }
    return Array.from(lines);
  },

  async runCode() {
    this.ensureLoaded();
    if (this._runningRun) return;
    this._runningRun = true;
    this.output = { stdout: "", stderr: "", compileMs: null, runMs: null, exitCode: null, errorLines: [] };
    this.renderWorkspace(true);

    try {
      const cfg = this.getPlatformConfig();
      const res = await fetch(`${this.getServerUrl()}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: this.state.code,
          lang: this.state.lang,
          compiler: this.state.lang === "c" ? cfg.cCompiler : cfg.cppCompiler,
          flags: this.buildFlags(),
          stdin: this.state.stdin || "",
          timeout: 8.0,
          detached: !!this.state.detached
        })
      });
      const data = await res.json();
      this.health.status = "online";
      this.output = {
        stdout: data.stdout || "",
        stderr: data.stderr || "",
        compileMs: data.compileMs ?? null,
        runMs: data.runMs ?? null,
        exitCode: data.exitCode ?? null,
        errorLines: this.parseErrorLines(data.stderr || "")
      };
    } catch (err) {
      const cfg = this.getPlatformConfig();
      this.health.status = "offline";
      this.output = {
        stdout: "",
        stderr: `Falha ao conectar em ${this.getServerUrl()}.\nInicie o servidor local (${cfg.label}): ${cfg.startCommand}\nou use o script: ${cfg.scriptCommand}\n(${err?.message || "Erro de rede"})`,
        compileMs: null,
        runMs: null,
        exitCode: null,
        errorLines: []
      };
    } finally {
      this._runningRun = false;
      this.renderWorkspace(true);
    }
  },

  // -------------------- DEBUGGER WEBSOCKET (GDB/MI) --------------------

  getDebugWsUrl() {
    const base = this.getServerUrl();
    if (base.startsWith("https://")) return `wss://${base.slice(8)}/debug`;
    if (base.startsWith("http://")) return `ws://${base.slice(7)}/debug`;
    return `ws://${base}/debug`;
  },

  startDebug() {
    this.ensureLoaded();
    this.stopDebug(true);
    this._debugDrawerOpen = true;

    this.debug = {
      active: true,
      connecting: true,
      paused: false,
      pausedLine: null,
      reason: "Iniciando GDB...",
      ws: null,
      variables: [],
      stack: [],
      watchValues: {}
    };
    this.output = { stdout: "", stderr: "", compileMs: null, runMs: null, exitCode: null, errorLines: [] };
    this.renderWorkspace(true);

    let ws;
    try {
      ws = new WebSocket(this.getDebugWsUrl());
    } catch (err) {
      this.debug.active = false;
      this.debug.connecting = false;
      this.output.stderr = `Erro ao abrir WebSocket: ${err?.message || err}`;
      this.renderWorkspace(true);
      return;
    }

    this.debug.ws = ws;
    ws.onopen = () => {
      this.health.status = "online";
      this.debug.connecting = false;
      ws.send(JSON.stringify({
        action: "start",
        code: this.state.code,
        lang: this.state.lang,
        breakpoints: this.state.breakpoints || []
      }));
      this.renderWorkspace(true);
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      this.handleDebugMessage(msg);
    };

    ws.onerror = () => {
      this.health.status = "offline";
      this.output.stderr += "\nErro de conexão WebSocket com o servidor Python local.";
    };

    ws.onclose = () => {
      if (this.debug.active) {
        this.debug.active = false;
        this.debug.connecting = false;
        this.debug.paused = false;
        this.debug.pausedLine = null;
        this.debug.ws = null;
        this.renderWorkspace(true);
      }
    };
  },

  handleDebugMessage(msg) {
    if (!msg || !msg.type) return;
    if (msg.type === "started") {
      this.debug.reason = "Executando sob GDB...";
      this.renderWorkspace(true);
    } else if (msg.type === "paused") {
      this.debug.paused = true;
      this.debug.pausedLine = msg.line || null;
      this.debug.reason = msg.reason || "paused";
      (this.state.watches || []).forEach(expr => {
        this.sendDebugAction("eval", { expr });
      });
      this.renderWorkspace(true);
    } else if (msg.type === "variables") {
      this.debug.variables = Array.isArray(msg.items) ? msg.items : [];
      this.renderDebugPanelsOnly();
    } else if (msg.type === "stack") {
      this.debug.stack = Array.isArray(msg.frames) ? msg.frames : [];
      this.renderDebugPanelsOnly();
    } else if (msg.type === "eval") {
      if (msg.expr) this.debug.watchValues[msg.expr] = msg.value ?? "";
      this.renderDebugPanelsOnly();
    } else if (msg.type === "stdout") {
      this.output.stdout += msg.data || "";
      const outEl = document.getElementById("cpp-stdout-box");
      if (outEl) {
        outEl.textContent = this.output.stdout || "(sem saída)";
        outEl.scrollTop = outEl.scrollHeight;
      }
    } else if (msg.type === "compile_error") {
      this.output.stderr = msg.stderr || "Erro de compilação.";
      this.output.errorLines = this.parseErrorLines(this.output.stderr);
      this.stopDebug(true);
      this.renderWorkspace(true);
    } else if (msg.type === "error") {
      this.output.stderr += (this.output.stderr ? "\n" : "") + (msg.message || "Erro no GDB.");
      this.renderDebugPanelsOnly();
    } else if (msg.type === "exited" || msg.type === "stopped") {
      this.debug.active = false;
      this.debug.paused = false;
      this.debug.pausedLine = null;
      this.debug.reason = msg.reason || "finalizado";
      try { this.debug.ws?.close(); } catch (_) { }
      this.debug.ws = null;
      this.renderWorkspace(true);
    }
  },

  sendDebugAction(action, extra = {}) {
    const ws = this.debug.ws;
    if (!ws || ws.readyState !== 1) return;
    if (["continue", "step_over", "step_into", "step_out"].includes(action)) {
      this.debug.paused = false;
    }
    ws.send(JSON.stringify({ action, ...extra }));
  },

  stopDebug(silent = false) {
    const ws = this.debug.ws;
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify({ action: "stop" })); } catch (_) { }
    }
    try { ws?.close(); } catch (_) { }
    this.debug.active = false;
    this.debug.connecting = false;
    this.debug.paused = false;
    this.debug.pausedLine = null;
    this.debug.ws = null;
    if (!silent) this.renderWorkspace(true);
  },

  toggleBreakpoint(line) {
    this.ensureLoaded();
    const ln = parseInt(line, 10);
    if (!ln || ln < 1) return;
    const set = new Set(this.state.breakpoints || []);
    if (set.has(ln)) set.delete(ln);
    else set.add(ln);
    this.state.breakpoints = Array.from(set).sort((a, b) => a - b);
    this.scheduleSave();
    if (this.debug.active) {
      this.sendDebugAction("toggle_breakpoint", { line: ln });
    }
    this.refreshEditorGutterAndHighlights();
  },

  addWatchExpression() {
    const inp = document.getElementById("cpp-watch-input");
    const expr = (inp?.value || "").trim();
    if (!expr) return;
    this.ensureLoaded();
    if (!this.state.watches.includes(expr)) {
      this.state.watches.push(expr);
      this.scheduleSave();
    }
    if (inp) inp.value = "";
    if (this.debug.active && this.debug.paused) {
      this.sendDebugAction("eval", { expr });
    }
    this.renderDebugPanelsOnly();
  },

  removeWatchExpression(idx) {
    this.ensureLoaded();
    const removed = this.state.watches.splice(idx, 1)[0];
    if (removed) delete this.debug.watchValues[removed];
    this.scheduleSave();
    this.renderDebugPanelsOnly();
  },

  sendDebugStdin() {
    const inp = document.getElementById("cpp-debug-stdin-input");
    const val = inp?.value ?? "";
    if (!this.debug.active) return;
    this.sendDebugAction("stdin", { data: val });
    this.output.stdout += val + "\n";
    if (inp) inp.value = "";
    const outEl = document.getElementById("cpp-stdout-box");
    if (outEl) outEl.textContent = this.output.stdout || "(sem saída)";
  },

  // -------------------- EDITOR GUTTER & SYNC --------------------

  onCodeInput(ta) {
    this.ensureLoaded();
    this.state.code = ta.value;
    this.output.errorLines = [];
    this.scheduleSave();
    this.refreshEditorGutterAndHighlights();
  },

  onCodeKeyDown(e, ta) {
    if (e.key === "Tab") {
      e.preventDefault();
      const s = ta.selectionStart;
      const end = ta.selectionEnd;
      ta.value = ta.value.slice(0, s) + "  " + ta.value.slice(end);
      ta.selectionStart = ta.selectionEnd = s + 2;
      if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(ta, false);
      this.onCodeInput(ta);
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.runCode();
    }
  },

  syncEditorScroll(ta) {
    const gutter = document.getElementById("cpp-editor-gutter");
    const hl = document.getElementById("cpp-editor-highlights");
    if (gutter) gutter.scrollTop = ta.scrollTop;
    if (hl) hl.scrollTop = ta.scrollTop;
  },

  refreshEditorGutterAndHighlights() {
    const ta = document.getElementById("cpp-code-textarea");
    const gutter = document.getElementById("cpp-editor-gutter");
    const hl = document.getElementById("cpp-editor-highlights");
    if (!ta || !gutter || !hl) return;

    const lineCount = Math.max(1, (this.state.code || "").split("\n").length);
    const bpSet = new Set(this.state.breakpoints || []);
    const errSet = new Set(this.output.errorLines || []);
    const pausedLine = this.debug.pausedLine;

    let gutterHtml = "";
    let hlHtml = "";
    for (let i = 1; i <= lineCount; i++) {
      const hasBp = bpSet.has(i);
      const isPaused = pausedLine === i;
      const isErr = errSet.has(i);
      gutterHtml += `<button type="button" onclick="CppStudio.toggleBreakpoint(${i})" title="Alternar breakpoint na linha ${i}" class="cpp-gutter-line ${hasBp ? "has-bp" : ""} ${isPaused ? "is-paused" : ""}">${hasBp ? `<span class="cpp-bp-dot"></span>` : ""}<span class="cpp-ln">${i}</span></button>`;
      const rowCls = isPaused ? "cpp-line-paused" : (isErr ? "cpp-line-error" : "");
      hlHtml += `<div class="cpp-hl-row ${rowCls}"></div>`;
    }
    gutter.innerHTML = gutterHtml;
    hl.innerHTML = hlHtml;
    this.syncEditorScroll(ta);
  },

  // -------------------- MODO NOTEBOOK C/C++ (OPÇÃO A) --------------------

  assembleCellCode(cellCode) {
    this.ensureLoaded();
    const preamble = (this.state.preamble || "").trim();
    const body = cellCode || "";
    if (/\bint\s+main\s*\(/.test(body)) {
      return preamble ? `${preamble}\n\n${body}` : body;
    }
    const indented = body
      .split("\n")
      .map(l => (l.trim() ? `  ${l}` : ""))
      .join("\n");
    return `${preamble ? preamble + "\n\n" : ""}int main() {\n${indented}\n  return 0;\n}\n`;
  },

  addNotebookCell(type) {
    this.ensureLoaded();
    const id = `cell_${type}_${Date.now().toString(36)}`;
    this.state.cells.push(
      type === "markdown"
        ? { id, type: "markdown", editing: true, content: "### Nova Nota\nEscreva explicações em Markdown ou $LaTeX$." }
        : { id, type: "code", content: `cout << "Nova célula" << endl;`, lastOutput: null }
    );
    this.scheduleSave();
    this.renderWorkspace(true);
  },

  deleteNotebookCell(idx) {
    this.ensureLoaded();
    this.state.cells.splice(idx, 1);
    this.scheduleSave();
    this.renderWorkspace(true);
  },

  moveNotebookCell(idx, delta) {
    this.ensureLoaded();
    const next = idx + delta;
    if (next < 0 || next >= this.state.cells.length) return;
    const [item] = this.state.cells.splice(idx, 1);
    this.state.cells.splice(next, 0, item);
    this.scheduleSave();
    this.renderWorkspace(true);
  },

  duplicateNotebookCell(idx) {
    this.ensureLoaded();
    const src = this.state.cells[idx];
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = `cell_${src.type}_${Date.now().toString(36)}`;
    copy.lastOutput = null;
    this.state.cells.splice(idx + 1, 0, copy);
    this.scheduleSave();
    this.renderWorkspace(true);
  },

  toggleMarkdownCellEdit(idx) {
    this.ensureLoaded();
    const c = this.state.cells[idx];
    if (!c || c.type !== "markdown") return;
    c.editing = !c.editing;
    this.scheduleSave();
    this.renderWorkspace(true);
  },

  async runNotebookCell(idx) {
    this.ensureLoaded();
    const cell = this.state.cells[idx];
    if (!cell || cell.type !== "code") return;
    cell._running = true;
    this.renderWorkspace(true);

    try {
      const cfg = this.getPlatformConfig();
      const res = await fetch(`${this.getServerUrl()}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: this.assembleCellCode(cell.content),
          lang: this.state.lang,
          compiler: this.state.lang === "c" ? cfg.cCompiler : cfg.cppCompiler,
          flags: this.buildFlags(),
          stdin: "",
          timeout: 8.0,
          detached: false
        })
      });
      const data = await res.json();
      this.health.status = "online";
      cell.lastOutput = {
        ok: !!data.ok,
        stdout: data.stdout || "",
        stderr: data.stderr || "",
        compileMs: data.compileMs ?? null,
        runMs: data.runMs ?? null
      };
    } catch (err) {
      this.health.status = "offline";
      cell.lastOutput = {
        ok: false,
        stdout: "",
        stderr: `Falha ao conectar em ${this.getServerUrl()} (${err?.message || "Erro de rede"})`,
        compileMs: null,
        runMs: null
      };
    } finally {
      cell._running = false;
      this.scheduleSave();
      this.renderWorkspace(true);
    }
  },

  async runAllNotebookCells() {
    this.ensureLoaded();
    if (this._runningAllCells) return;
    this._runningAllCells = true;
    this.renderWorkspace(true);
    try {
      for (let i = 0; i < this.state.cells.length; i++) {
        if (this.state.cells[i].type === "code") {
          await this.runNotebookCell(i);
        }
      }
    } finally {
      this._runningAllCells = false;
      this.renderWorkspace(true);
    }
  },

  debugNotebookCell(idx) {
    this.ensureLoaded();
    const cell = this.state.cells[idx];
    if (!cell || cell.type !== "code") return;
    this.state.code = this.assembleCellCode(cell.content);
    this.state.mode = "editor";
    this.state.breakpoints = [];
    this.scheduleSave();
    this.renderWorkspace(true);
    if (typeof showToast === "function") {
      showToast("Célula carregada no Editor & Debugger. Marque um breakpoint e clique em Debugar.", "info");
    }
  },

  // -------------------- RENDERIZAÇÃO --------------------

  renderDebugPanelsOnly() {
    const varsEl = document.getElementById("cpp-vars-panel");
    const stackEl = document.getElementById("cpp-stack-panel");
    const watchEl = document.getElementById("cpp-watch-panel");
    if (varsEl) varsEl.innerHTML = this.buildVariablesHTML();
    if (stackEl) stackEl.innerHTML = this.buildStackHTML();
    if (watchEl) watchEl.innerHTML = this.buildWatchHTML();
  },

  buildVariablesHTML() {
    if (!this.debug.active) {
      return `<div class="text-xs text-slate-500 dark:text-slate-400 italic">Inicie o Debug para inspecionar variáveis locais.</div>`;
    }
    if (!this.debug.variables.length) {
      return `<div class="text-xs text-slate-500 dark:text-slate-400 italic">${this.debug.paused ? "Nenhuma variável local neste escopo." : "Aguardando pausa em breakpoint..."}</div>`;
    }
    return `
      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase tracking-wider text-slate-600 dark:text-slate-400">
              <th class="py-1.5 pr-2">Nome</th>
              <th class="py-1.5 px-2">Tipo</th>
              <th class="py-1.5 pl-2">Valor</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
            ${this.debug.variables.map(v => `
              <tr>
                <td class="py-1.5 pr-2 font-semibold text-brand-700 dark:text-brand-300 whitespace-nowrap">${this.esc(v.name)}</td>
                <td class="py-1.5 px-2 text-slate-500 dark:text-slate-400 whitespace-nowrap">${this.esc(v.type || "-")}</td>
                <td class="py-1.5 pl-2 text-slate-800 dark:text-slate-200 break-all">${this.esc(v.value)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
  },

  buildStackHTML() {
    if (!this.debug.active || !this.debug.stack.length) {
      return `<div class="text-xs text-slate-500 dark:text-slate-400 italic">${this.debug.active ? "Sem frames disponíveis." : "Call Stack ativo durante o debug."}</div>`;
    }
    return `
      <div class="space-y-1">
        ${this.debug.stack.map((f, idx) => `
          <div class="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs font-mono flex items-center justify-between gap-2">
            <span class="font-semibold text-slate-800 dark:text-slate-200 truncate">#${idx} ${this.esc(f.func)}()</span>
            <span class="text-[11px] text-slate-500 shrink-0">${f.line ? `linha ${f.line}` : ""}</span>
          </div>
        `).join("")}
      </div>
    `;
  },

  buildWatchHTML() {
    const watches = this.state.watches || [];
    return `
      <div class="space-y-2">
        <div class="flex items-center gap-1.5">
          <input id="cpp-watch-input" type="text" placeholder="Expressão (ex.: v.size(), total)..."
            onkeydown="if(event.key==='Enter'){ event.preventDefault(); CppStudio.addWatchExpression(); }"
            class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
          <button type="button" onclick="CppStudio.addWatchExpression()"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">+</button>
        </div>
        ${watches.length ? `
          <div class="space-y-1">
            ${watches.map((expr, idx) => `
              <div class="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 text-xs font-mono flex items-center justify-between gap-2">
                <span class="truncate"><strong class="text-brand-700 dark:text-brand-300">${this.esc(expr)}</strong> = <span class="text-slate-800 dark:text-slate-200">${this.esc(this.debug.watchValues[expr] ?? (this.debug.active ? "..." : "-"))}</span></span>
                <button type="button" onclick="CppStudio.removeWatchExpression(${idx})" title="Remover" class="text-slate-500 dark:text-slate-400 hover:text-rose-500 shrink-0">✕</button>
              </div>
            `).join("")}
          </div>
        ` : `<div class="text-xs text-slate-500 dark:text-slate-400 italic">Nenhuma expressão em Watch.</div>`}
      </div>
    `;
  },

  toggleDebugDrawer(force) {
    this._debugDrawerOpen = typeof force === "boolean" ? force : !this._debugDrawerOpen;
    const drawer = document.getElementById("cpp-debug-drawer");
    if (drawer) {
      drawer.setAttribute("data-open", this._debugDrawerOpen ? "true" : "false");
      const btn = document.getElementById("cpp-debug-drawer-toggle-btn");
      if (btn) {
        const lbl = btn.querySelector("span");
        if (lbl) lbl.textContent = this._debugDrawerOpen ? "Ocultar Debug" : "Painel Debug";
      }
      return;
    }
    this.renderWorkspace(true);
  },

  getDebugDrawerWidth() {
    try {
      const n = parseInt(localStorage.getItem("paperdash-cpp-debug-width") || "360", 10);
      if (Number.isFinite(n) && n >= 260) return n;
    } catch (_) { }
    return 360;
  },

  startDebugDrawerResize(e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const drawer = document.getElementById("cpp-debug-drawer");
    if (!drawer || drawer.getAttribute("data-open") !== "true") return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = drawer.getBoundingClientRect().width || this.getDebugDrawerWidth();
    const maxW = Math.max(300, Math.floor(window.innerWidth * 0.5));
    drawer.classList.add("is-resizing");

    const onMove = (ev) => {
      const nextW = Math.round(Math.min(maxW, Math.max(260, startW + (startX - ev.clientX))));
      drawer.style.setProperty("--cpp-debug-width", `${nextW}px`);
    };
    const onEnd = () => {
      drawer.classList.remove("is-resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      const finalW = Math.round(drawer.getBoundingClientRect().width || startW);
      try { localStorage.setItem("paperdash-cpp-debug-width", String(finalW)); } catch (_) { }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  },

  buildDebugDrawerHTML() {
    const dbg = this.debug;
    const open = !!this._debugDrawerOpen;
    const wPx = this.getDebugDrawerWidth();
    return `
      <aside id="cpp-debug-drawer" data-open="${open ? "true" : "false"}" style="--cpp-debug-width:${wPx}px;" class="cpp-debug-drawer shrink-0 flex flex-col gap-3 min-w-0 pl-2">
        <div class="cpp-debug-resizer" title="Arraste para redimensionar" onpointerdown="CppStudio.startDebugDrawerResize(event)"></div>
        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2 h-2 rounded-full shrink-0 ${dbg.active ? (dbg.paused ? "bg-amber-500" : "bg-emerald-500 animate-pulse") : "bg-slate-400"}"></span>
              <span class="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 truncate">Debugger GDB</span>
            </div>
            <button type="button" onclick="CppStudio.toggleDebugDrawer(false)" title="Recolher painel de debug" aria-label="Recolher painel de debug"
              class="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 5l7 7-7 7M6 5l7 7-7 7"/></svg>
            </button>
          </div>

          <div class="text-[11px] text-slate-500 dark:text-slate-400">
            ${dbg.active
              ? (dbg.paused ? `Pausado na linha <strong>${dbg.pausedLine || "?"}</strong> (${this.esc(dbg.reason)})` : this.esc(dbg.reason || "Executando sob GDB..."))
              : "Marque breakpoints na margem e clique em Debugar."}
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            ${!dbg.active ? `
              <button type="button" onclick="CppStudio.startDebug()"
                style="background:#4f46e5; color:#ffffff;"
                class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold hover:opacity-90 shadow-sm transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M9 4h6m-7 4h8a4 4 0 014 4v3a6 6 0 01-12 0v-3a4 4 0 014-4z"/></svg>
                <span>Iniciar Debug</span>
              </button>
            ` : `
              <button type="button" onclick="CppStudio.sendDebugAction('continue')" ${!dbg.paused ? "disabled" : ""}
                title="Continuar (F5)" style="background:#059669; color:#ffffff;"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition">Continuar (F5)</button>
              <button type="button" onclick="CppStudio.sendDebugAction('step_over')" ${!dbg.paused ? "disabled" : ""}
                title="Próxima Linha (F10)" style="background:#d97706; color:#ffffff;"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition">Step Over (F10)</button>
              <button type="button" onclick="CppStudio.sendDebugAction('step_into')" ${!dbg.paused ? "disabled" : ""}
                title="Entrar na Função (F11)" style="background:#0284c7; color:#ffffff;"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition">Step Into (F11)</button>
              <button type="button" onclick="CppStudio.sendDebugAction('step_out')" ${!dbg.paused ? "disabled" : ""}
                title="Sair da Função (Shift+F11)" style="background:#4f46e5; color:#ffffff;"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:opacity-90 disabled:opacity-45 transition">Step Out</button>
              <button type="button" onclick="CppStudio.stopDebug()"
                style="background:#e11d48; color:#ffffff;"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold hover:opacity-90 transition">Parar</button>
            `}
          </div>
        </div>

        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Variáveis Locais</div>
          <div id="cpp-vars-panel">${this.buildVariablesHTML()}</div>
        </div>

        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Watch (Expressões)</div>
          <div id="cpp-watch-panel">${this.buildWatchHTML()}</div>
        </div>

        <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Call Stack</div>
          <div id="cpp-stack-panel">${this.buildStackHTML()}</div>
        </div>
      </aside>
    `;
  },

  buildEditorModeHTML() {
    const s = this.state;
    const cfg = this.getPlatformConfig();
    const dbg = this.debug;
    const out = this.output;
    const drawerOpen = !!this._debugDrawerOpen;
    const timingText = [
      out.compileMs !== null ? `compilação ${out.compileMs}ms` : "",
      out.runMs !== null ? `execução ${out.runMs}ms` : "",
      out.exitCode !== null ? `exit ${out.exitCode}` : ""
    ].filter(Boolean).join(" • ");

    return `
      <div class="flex flex-col lg:flex-row items-stretch gap-4">
        <!-- Área Principal: Controles + Editor + Console -->
        <div class="flex-1 min-w-0 flex flex-col gap-3">
          <div class="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <select onchange="CppStudio.state.lang=this.value; CppStudio.state.stdFlag=this.value==='c'?'-std=c11':'-std=c++20'; CppStudio.scheduleSave(); CppStudio.renderWorkspace(true);"
                class="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 outline-none">
                <option value="cpp" ${s.lang === "cpp" ? "selected" : ""}>C++ (${this.esc(cfg.cppCompiler)})</option>
                <option value="c" ${s.lang === "c" ? "selected" : ""}>C (${this.esc(cfg.cCompiler)})</option>
              </select>

              <select onchange="CppStudio.state.stdFlag=this.value; CppStudio.scheduleSave();"
                class="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 outline-none">
                ${s.lang === "cpp" ? `
                  <option value="-std=c++20" ${s.stdFlag === "-std=c++20" ? "selected" : ""}>C++20</option>
                  <option value="-std=c++17" ${s.stdFlag === "-std=c++17" ? "selected" : ""}>C++17</option>
                  <option value="-std=c++14" ${s.stdFlag === "-std=c++14" ? "selected" : ""}>C++14</option>
                ` : `
                  <option value="-std=c17" ${s.stdFlag === "-std=c17" ? "selected" : ""}>C17</option>
                  <option value="-std=c11" ${s.stdFlag === "-std=c11" ? "selected" : ""}>C11</option>
                  <option value="-std=c99" ${s.stdFlag === "-std=c99" ? "selected" : ""}>C99</option>
                `}
              </select>

              <select onchange="CppStudio.state.optFlag=this.value; CppStudio.scheduleSave();"
                class="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 outline-none">
                <option value="-O0" ${s.optFlag === "-O0" ? "selected" : ""}>-O0</option>
                <option value="-O2" ${s.optFlag === "-O2" ? "selected" : ""}>-O2</option>
                <option value="-O3" ${s.optFlag === "-O3" ? "selected" : ""}>-O3</option>
              </select>

              <label class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input type="checkbox" ${s.warnings ? "checked" : ""} onchange="CppStudio.state.warnings=this.checked; CppStudio.scheduleSave();" class="rounded border-slate-300 text-brand-600" />
                <span>-Wall</span>
              </label>
              <label class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none" title="Linkar biblioteca matemática padrão (-lm, necessário no Linux para math.h em C)">
                <input type="checkbox" ${s.linkMath ? "checked" : ""} onchange="CppStudio.state.linkMath=this.checked; CppStudio.scheduleSave();" class="rounded border-slate-300 text-brand-600" />
                <span>-lm</span>
              </label>
              <label class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none" title="Habilitar POSIX threads (-pthread, recomendado no Linux)">
                <input type="checkbox" ${s.linkPthread ? "checked" : ""} onchange="CppStudio.state.linkPthread=this.checked; CppStudio.scheduleSave();" class="rounded border-slate-300 text-brand-600" />
                <span>-pthread</span>
              </label>
              <label class="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none" title="Executar o programa em uma janela de terminal externa">
                <input type="checkbox" ${s.detached ? "checked" : ""} onchange="CppStudio.state.detached=this.checked; CppStudio.scheduleSave();" class="rounded border-slate-300 text-brand-600" />
                <span>Janela externa</span>
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              ${!dbg.active ? `
                <button type="button" onclick="CppStudio.runCode()" ${this._runningRun ? "disabled" : ""}
                  title="Compilar e Executar (Ctrl+Enter)"
                  class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm transition">
                  <svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                  <span>${this._runningRun ? "Executando..." : "Executar"}</span>
                </button>
              ` : `
                <button type="button" onclick="CppStudio.stopDebug()"
                  style="background:#e11d48; color:#ffffff;"
                  class="px-3 py-1.5 rounded-xl text-xs font-semibold hover:opacity-90 transition">Parar Debug</button>
              `}
              <button id="cpp-debug-drawer-toggle-btn" type="button" onclick="CppStudio.toggleDebugDrawer()"
                title="${drawerOpen ? "Recolher painel lateral de debug" : "Abrir painel lateral de debug"}"
                class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition ${drawerOpen ? "bg-brand-50 dark:bg-brand-950/60 border-brand-300 dark:border-brand-700 text-brand-700 dark:text-brand-300" : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"}">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h10"/></svg>
                <span>${drawerOpen ? "Ocultar Debug" : "Painel Debug"}</span>
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 ${drawerOpen ? "xl:grid-cols-12" : "lg:grid-cols-12"} gap-3">
            <!-- Editor com Gutter de Breakpoints -->
            <div class="${drawerOpen ? "xl:col-span-7" : "lg:col-span-7"} rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col">
              <div class="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>${s.lang === "c" ? "main.c" : "main.cpp"}</span>
                <span>${dbg.active ? (dbg.paused ? `Pausado na linha ${dbg.pausedLine || "?"}` : "Depurando...") : `${(s.breakpoints || []).length} breakpoint(s)`}</span>
              </div>
              <div class="cpp-editor-wrap" style="height: 460px;">
                <div id="cpp-editor-gutter" class="cpp-gutter"></div>
                <div class="cpp-code-stage">
                  <div id="cpp-editor-highlights" class="cpp-highlights"></div>
                  <textarea id="cpp-code-textarea" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"
                    oninput="CppStudio.onCodeInput(this)"
                    onkeydown="CppStudio.onCodeKeyDown(event, this)"
                    onscroll="CppStudio.syncEditorScroll(this)"
                    class="cpp-textarea">${this.esc(s.code)}</textarea>
                </div>
              </div>
            </div>

            <!-- Console (stdout / stderr / stdin) -->
            <div class="${drawerOpen ? "xl:col-span-5" : "lg:col-span-5"} p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col gap-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Console & Saída</div>
                <div class="flex items-center gap-2">
                  ${timingText ? `<span class="text-[11px] font-mono text-slate-500 dark:text-slate-400">${this.esc(timingText)}</span>` : ""}
                  <button type="button" onclick="CppStudio.output={stdout:'',stderr:'',compileMs:null,runMs:null,exitCode:null,errorLines:[]}; CppStudio.renderWorkspace(true);"
                    class="px-2 py-0.5 rounded-md text-[11px] bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition">Limpar</button>
                </div>
              </div>

              <pre id="cpp-stdout-box" class="flex-1 p-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-xs overflow-auto min-h-[200px] max-h-[340px] whitespace-pre-wrap">${this.esc(out.stdout || "(sem saída)")}</pre>

              ${out.stderr ? `
                <pre class="p-3 rounded-xl bg-rose-950/90 text-rose-200 border border-rose-800/60 font-mono text-xs overflow-auto max-h-40 whitespace-pre-wrap">${this.esc(out.stderr)}</pre>
              ` : ""}

              ${dbg.active ? `
                <div class="flex items-center gap-1.5">
                  <input id="cpp-debug-stdin-input" type="text" placeholder="Enviar linha para stdin durante o debug..."
                    onkeydown="if(event.key==='Enter'){ event.preventDefault(); CppStudio.sendDebugStdin(); }"
                    class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
                  <button type="button" onclick="CppStudio.sendDebugStdin()" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">Enviar</button>
                </div>
              ` : `
                <div class="space-y-1">
                  <label class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Entrada (stdin)</label>
                  <textarea rows="2" placeholder="Dados passados para std::cin / scanf..."
                    oninput="CppStudio.state.stdin=this.value; CppStudio.scheduleSave();"
                    class="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500">${this.esc(s.stdin)}</textarea>
                </div>
              `}
            </div>
          </div>
        </div>

        ${this.buildDebugDrawerHTML()}
      </div>
    `;
  },

  buildNotebookModeHTML() {
    const s = this.state;
    return `
      <div class="space-y-4">
        <div class="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" onclick="CppStudio.addNotebookCell('markdown')"
              class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">+ Markdown</button>
            <button type="button" onclick="CppStudio.addNotebookCell('code')"
              class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">+ Código C/C++</button>
            <button type="button" onclick="CppStudio.state.preambleOpen=!CppStudio.state.preambleOpen; CppStudio.scheduleSave(); CppStudio.renderWorkspace(true);"
              class="px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
              ${s.preambleOpen ? "Ocultar Preâmbulo" : "Editar Preâmbulo (#include)"}
            </button>
          </div>
          <button type="button" onclick="CppStudio.runAllNotebookCells()" ${this._runningAllCells ? "disabled" : ""}
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white shadow-sm transition">
            <svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
            <span>${this._runningAllCells ? "Executando tudo..." : "Executar Tudo"}</span>
          </button>
        </div>

        ${s.preambleOpen ? `
          <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-brand-300/70 dark:border-brand-800/70 shadow-sm space-y-2">
            <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Preâmbulo Compartilhado (injetado em todas as células de código)</div>
            <textarea rows="5" data-typing-rise="1" data-typing-cpp="1" spellcheck="false"
              oninput="CppStudio.state.preamble=this.value; CppStudio.scheduleSave();"
              class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500">${this.esc(s.preamble)}</textarea>
          </div>
        ` : ""}

        <div class="space-y-3">
          ${s.cells.map((cell, idx) => {
            if (cell.type === "markdown") {
              const rendered = typeof renderDeepDiveContent === "function"
                ? renderDeepDiveContent(cell.content || "")
                : `<p class="whitespace-pre-wrap">${this.esc(cell.content || "")}</p>`;
              return `
                <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Markdown • Célula ${idx + 1}</span>
                    <div class="flex items-center gap-1">
                      <button type="button" onclick="CppStudio.moveNotebookCell(${idx}, -1)" ${idx === 0 ? "disabled" : ""} class="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30">↑</button>
                      <button type="button" onclick="CppStudio.moveNotebookCell(${idx}, 1)" ${idx === s.cells.length - 1 ? "disabled" : ""} class="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30">↓</button>
                      <button type="button" onclick="CppStudio.toggleMarkdownCellEdit(${idx})" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">${cell.editing ? "Visualizar" : "Editar"}</button>
                      <button type="button" onclick="CppStudio.deleteNotebookCell(${idx})" class="px-2 py-1 rounded-lg text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50">✕</button>
                    </div>
                  </div>
                  ${cell.editing ? `
                    <textarea rows="4" data-typing-rise="1" oninput="CppStudio.state.cells[${idx}].content=this.value; CppStudio.scheduleSave();"
                      class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500">${this.esc(cell.content)}</textarea>
                  ` : `
                    <div class="board-md text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${rendered}</div>
                  `}
                </div>
              `;
            }

            const lo = cell.lastOutput;
            const loTime = lo ? [
              lo.compileMs !== null ? `compilação ${lo.compileMs}ms` : "",
              lo.runMs !== null ? `execução ${lo.runMs}ms` : ""
            ].filter(Boolean).join(" • ") : "";

            return `
              <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">C/C++ • Célula ${idx + 1}</span>
                  <div class="flex flex-wrap items-center gap-1">
                    <button type="button" onclick="CppStudio.runNotebookCell(${idx})" ${cell._running ? "disabled" : ""}
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white transition">
                      <span>${cell._running ? "Rodando..." : "▶ Executar"}</span>
                    </button>
                    <button type="button" onclick="CppStudio.debugNotebookCell(${idx})"
                      class="px-2.5 py-1 rounded-lg text-xs font-semibold bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 transition">Debugar célula</button>
                    <button type="button" onclick="CppStudio.moveNotebookCell(${idx}, -1)" ${idx === 0 ? "disabled" : ""} class="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30">↑</button>
                    <button type="button" onclick="CppStudio.moveNotebookCell(${idx}, 1)" ${idx === s.cells.length - 1 ? "disabled" : ""} class="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30">↓</button>
                    <button type="button" onclick="CppStudio.duplicateNotebookCell(${idx})" title="Duplicar célula" class="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">Duplicar</button>
                    <button type="button" onclick="CppStudio.deleteNotebookCell(${idx})" title="Excluir célula" class="px-2 py-1 rounded-lg text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50">✕</button>
                  </div>
                </div>
                <textarea rows="5" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" oninput="CppStudio.state.cells[${idx}].content=this.value; CppStudio.scheduleSave();"
                  class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${this.esc(cell.content)}</textarea>
                ${lo ? `
                  <div class="space-y-1.5">
                    ${loTime ? `<div class="text-[11px] font-mono text-slate-500 dark:text-slate-400">${this.esc(loTime)}</div>` : ""}
                    ${lo.stdout ? `<pre class="p-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-xs overflow-auto max-h-40 whitespace-pre-wrap">${this.esc(lo.stdout)}</pre>` : ""}
                    ${lo.stderr ? `<pre class="p-3 rounded-xl bg-rose-950/90 text-rose-200 border border-rose-800/60 font-mono text-xs overflow-auto max-h-40 whitespace-pre-wrap">${this.esc(lo.stderr)}</pre>` : ""}
                    ${!lo.stdout && !lo.stderr ? `<div class="text-xs text-slate-500 dark:text-slate-400 italic">(finalizado sem saída)</div>` : ""}
                  </div>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  },

  renderWorkspace(skipHealthCheck = false) {
    this.ensureLoaded();
    this.bindShortcuts();
    const main = document.getElementById("main-content");
    if (!main) return;

    const s = this.state;
    const cfg = this.getPlatformConfig();
    const osMode = cfg.mode || "auto";
    main.innerHTML = `
      <div class="space-y-4">
        <!-- Barra Superior do C/C++ Studio -->
        <div class="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button type="button" onclick="CppStudio.state.mode='editor'; CppStudio.scheduleSave(); CppStudio.renderWorkspace(true);"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${s.mode === "editor" ? "bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm" : "text-slate-600 dark:text-slate-300"}">
                Editor & Debugger
              </button>
              <button type="button" onclick="CppStudio.state.mode='notebook'; CppStudio.scheduleSave(); CppStudio.renderWorkspace(true);"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold transition ${s.mode === "notebook" ? "bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 shadow-sm" : "text-slate-600 dark:text-slate-300"}">
                Notebook C/C++
              </button>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <span id="cpp-health-pill"></span>
            <select title="Perfil de Sistema Operacional para compilação"
              onchange="if(window.PaperDashPlatform){ PaperDashPlatform.setMode(this.value); CppStudio.renderWorkspace(true); }"
              class="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 outline-none">
              <option value="auto" ${osMode === "auto" ? "selected" : ""}>SO: Auto (${this.esc(cfg.label)})</option>
              <option value="linux" ${osMode === "linux" ? "selected" : ""}>SO: Linux</option>
              <option value="windows" ${osMode === "windows" ? "selected" : ""}>SO: Windows</option>
              <option value="macos" ${osMode === "macos" ? "selected" : ""}>SO: macOS</option>
              <option value="android" ${osMode === "android" ? "selected" : ""}>SO: Android</option>
            </select>
            <button type="button" onclick="CppStudio._urlEditorOpen=!CppStudio._urlEditorOpen; CppStudio.renderWorkspace(true);"
              class="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
              Configurações
            </button>
            <button type="button" onclick="CppStudio.checkHealth(false)" title="Testar conexão com o servidor Python local"
              class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
              Reconectar
            </button>
          </div>
        </div>

        ${this._urlEditorOpen ? `
          <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 flex flex-col gap-2.5 text-xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-1 min-w-[220px]">
                <span class="font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">URL do Servidor Python:</span>
                <input type="text" value="${this.esc(s.serverUrl)}"
                  onchange="CppStudio.state.serverUrl=this.value.trim().replace(/\\/+$/,'')||'http://127.0.0.1:8765'; CppStudio.scheduleSave(); CppStudio.checkHealth(false);"
                  class="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Execute (${this.esc(cfg.label)}):</span>
                <code class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200">${this.esc(cfg.startCommand)}</code>
                <button type="button" onclick="CppStudio.copyBridgeCommand('${this.esc(cfg.startCommand)}')"
                  class="px-2 py-0.5 rounded bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 font-semibold hover:opacity-90">Copiar</button>
                <span>ou</span>
                <code class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-200">${this.esc(cfg.scriptCommand)}</code>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>Configuração selecionada: <strong class="text-slate-700 dark:text-slate-200">${this.esc(cfg.label)}</strong> • compiladores <code class="font-mono">${this.esc(cfg.cppCompiler)}</code>/<code class="font-mono">${this.esc(cfg.cCompiler)}</code> • flags extras: ${cfg.linkMath ? "<code class='font-mono'>-lm</code> " : ""}${cfg.linkPthread ? "<code class='font-mono'>-pthread</code>" : "(padrão Windows)"}</span>
              <span>Pacotes (${this.esc(cfg.label)}): <code class="font-mono">${this.esc(cfg.installHint)}</code></span>
            </div>
            <div id="cpp-config-fonte"></div>
          </div>
        ` : ""}

        ${s.mode === "notebook" ? this.buildNotebookModeHTML() : this.buildEditorModeHTML()}
      </div>
    `;

    this.updateHealthPill();
    const fontBox = document.getElementById("cpp-config-fonte");
    if (fontBox) window.PDFonts?.row?.("cpp", fontBox);
    if (typeof initTypingRiseMirrors === "function") {
      initTypingRiseMirrors(main);
    }
    if (s.mode === "editor") {
      this.refreshEditorGutterAndHighlights();
    }
    if (!skipHealthCheck && this.health.status === "unknown") {
      this.checkHealth(true);
    }
  }
};
