// PaperDash BoardEditor - board-cpp-runner.js
Object.assign(BoardEditor, {
  hasActiveStdinSession() {
    return !!(this._activeStdinSession && this._activeStdinSession.sessionId && !this._activeStdinSession.eofSent);
  },

  updateCppStdinBadgesDOM() {
    const waiting = this.hasActiveStdinSession();
    document.querySelectorAll("[data-cpp-stdin-status]").forEach(el => {
      el.classList.toggle("hidden", !waiting);
    });
  },

  setActiveStdinSession(session) {
    this._activeStdinSession = session || null;
    this.updateCppStdinBadgesDOM();
  },

  getCppStdinPreferredNodes(preferredNodes = null) {
    const selStdin = Array.isArray(preferredNodes)
      ? preferredNodes.filter(n => n && n.type === "cpp-stdin")
      : [];
    return selStdin.length
      ? selStdin
      : (this.board?.nodes || []).filter(n => n.type === "cpp-stdin");
  },

  buildStdinSentOffsets(preferredNodes = null) {
    const offsets = {};
    this.getCppStdinPreferredNodes(preferredNodes).forEach(n => {
      const txt = String(n.text ?? "");
      offsets[n.id] = txt.trim().length > 0 ? txt.length : 0;
    });
    return offsets;
  },

  getPlatformStartCmd() {
    if (typeof window.PaperDashPlatform !== "undefined" && typeof window.PaperDashPlatform.getStartCommand === "function") {
      return window.PaperDashPlatform.getStartCommand();
    }
    return "python3 server/cpp_bridge.py";
  },

  getPlatformCppFlags(lang = "cpp") {
    if (typeof window.PaperDashPlatform !== "undefined" && typeof window.PaperDashPlatform.getBoardRunnerFlags === "function") {
      return window.PaperDashPlatform.getBoardRunnerFlags(lang);
    }
    const flags = [lang === "c" ? "-std=c11" : "-std=c++20", "-O3", "-march=native"];
    if (lang === "c") flags.push("-lm");
    flags.push("-pthread");
    return flags;
  },

  async checkInteractiveStdinSupport(url) {
    try {
      const res = await fetch(`${url}/health`);
      if (!res.ok) return { ok: false, reason: "offline" };
      const data = await res.json();
      if (typeof window.PaperDashPlatform !== "undefined" && typeof window.PaperDashPlatform.setServerHealth === "function") {
        window.PaperDashPlatform.setServerHealth(data);
      }
      if (data && data.interactive_stdin === true) return { ok: true };
      return { ok: false, reason: "outdated" };
    } catch (_) {
      return { ok: false, reason: "offline" };
    }
  },

  clampCppStdinOffset(nodeId, newLength) {
    const sess = this._activeStdinSession;
    if (!sess || !sess.sentOffsets) return;
    if (typeof sess.sentOffsets[nodeId] === "number" && sess.sentOffsets[nodeId] > newLength) {
      sess.sentOffsets[nodeId] = newLength;
    }
  },

  codeNeedsInteractiveStdin(code, extraFiles = null) {
    const extraText = extraFiles && typeof extraFiles === "object"
      ? Object.values(extraFiles).join("\n")
      : "";
    const combined = `${code || ""}\n${extraText}`;
    return /(?:\bstd::)?\b(?:cin|wcin|scanf|vscanf|scanf_s|getline|getchar|getwchar|gets|fgets|getc|fgetc)\b/.test(combined);
  },

  createCppStdinSessionId() {
    return "stdin_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  },

  async sendCppInteractiveStdinChunk(data, sendEof = false) {
    const sess = this._activeStdinSession;
    if (!sess || !sess.sessionId) return;
    if (sendEof) {
      sess.eofSent = true;
      this.updateCppStdinBadgesDOM();
    }
    try {
      const url = sess.url || this.getCppServerUrl();
      await fetch(`${url}/run_stdin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sess.sessionId,
          data: sendEof ? "" : String(data ?? ""),
          eof: !!sendEof
        })
      });
    } catch (_) { }
  },

  onCppStdinKeyDown(e, nodeId, textarea) {
    e.stopPropagation();
    if (!this.hasActiveStdinSession()) return;

    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      this.sendCppInteractiveStdinChunk("", true);
      return;
    }

    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const val = textarea.value;
      const start = textarea.selectionStart ?? val.length;
      const end = textarea.selectionEnd ?? val.length;
      const offsets = this._activeStdinSession.sentOffsets || (this._activeStdinSession.sentOffsets = {});
      const prevOffset = typeof offsets[nodeId] === "number" ? offsets[nodeId] : 0;
      const sentOffset = Math.min(prevOffset, val.length);

      let chunkToSend = "";
      const nextVal = val.slice(0, start) + "\n" + val.slice(end);
      if (start >= sentOffset) {
        chunkToSend = val.slice(sentOffset, start);
        offsets[nodeId] = start + 1;
      } else {
        const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
        const nextNl = val.indexOf("\n", start);
        const lineEnd = nextNl === -1 ? val.length : nextNl;
        chunkToSend = val.slice(lineStart, lineEnd);
      }

      textarea.value = nextVal;
      textarea.selectionStart = textarea.selectionEnd = start + 1;
      this.onCppNodeInput(nodeId, nextVal);
      this.sendCppInteractiveStdinChunk(`${chunkToSend}\n`, false);
    }
  },

  parseCppNodeTimeOutput(rawStdout) {
    let calcMs = null;
    const outLines = [];
    String(rawStdout || "").split(/\r?\n/).forEach(line => {
      if (line.startsWith("__PD_TIME__:")) {
        const t = parseFloat(line.slice("__PD_TIME__:".length).trim());
        if (!Number.isNaN(t)) calcMs = t;
      } else {
        outLines.push(line);
      }
    });
    return {
      cleanStdout: outLines.join("\n").replace(/\n+$/, ""),
      calcMs
    };
  },

  injectUnbufferedStdout(code, lang) {
    const setup = lang === "cpp"
      ? "std::setvbuf(stdout, nullptr, _IONBF, 0); std::cout.setf(std::ios::unitbuf); "
      : "setvbuf(stdout, NULL, _IONBF, 0); ";
    const hasStdio = /#include\s*<(?:cstdio|stdio\.h)>/.test(code);
    let out = code;
    if (!hasStdio) {
      out = (lang === "cpp" ? "#include <cstdio>\n" : "#include <stdio.h>\n") + out;
    }
    return out.replace(/(\bint\s+main\s*\([^)]*\)\s*\{)/, `$1\n  ${setup}`);
  },

  applyCppFlowStreamState(built, parsedMap, extraStdout, runWarnings, meta) {
    const itemTsMap = meta.itemTsMap || null;
    const stdoutTimestamps = Array.isArray(meta.stdoutTimestamps) ? meta.stdoutTimestamps : [];
    built.outputPlans.forEach(plan => {
      if (meta.failed) {
        plan.node.cppFlowRun = {
          ok: false,
          streaming: false,
          activeStdinSessionId: null,
          code: built.exportCode,
          items: [],
          warnings: runWarnings,
          stdout: extraStdout,
          stdoutTimestamps,
          errorTs: meta.errorTs || this.formatCppOutputTimestamp(),
          stderr: meta.stderr || "Erro de compilação/execução C/C++.",
          compileMs: meta.compileMs ?? null,
          runMs: meta.runMs ?? null
        };
      } else {
        const items = plan.bindings
          .filter(b => (!b.maybeVoid && !b.isCallbackIf) || parsedMap.has(`${plan.node.id}:${b.idx}`))
          .map(b => {
            const key = `${plan.node.id}:${b.idx}`;
            return {
              label: b.label,
              type: b.type,
              value: parsedMap.get(key) ?? (meta.streaming ? "..." : "?"),
              ts: itemTsMap?.get(key) || ""
            };
          });
        plan.node.cppFlowRun = {
          ok: true,
          streaming: !!meta.streaming,
          waitingForStdin: !!(meta.streaming && meta.waitingForStdin),
          code: built.exportCode,
          items,
          warnings: runWarnings,
          stdout: extraStdout,
          stdoutTimestamps,
          stderr: meta.stderr || "",
          compileMs: meta.compileMs ?? null,
          runMs: meta.runMs ?? null,
          calcMs: meta.calcMs ?? null
        };
      }
      if (plan.node.type === "cpp-plot") {
        const evalRes = this.evaluateCppPlotNode(plan.node.id);
        const pb = document.querySelector(`[data-cpp-plot-body="${plan.node.id}"]`);
        if (pb) pb.innerHTML = this.buildCppPlotSVGHTML(plan.node, evalRes);
        if (this._cppPlotFsState?.nodeId === plan.node.id) {
          this.renderCppPlotFullscreenSVG?.(plan.node.id);
        }
      } else if (plan.node.type === "cpp-csv") {
        const rawCsv = parsedMap.get(`${plan.node.id}:csv`);
        if (typeof rawCsv === "string") {
          plan.node.cppCsvGeneratedText = rawCsv.replace(/\\\\|\\n/g, m => (m === "\\n" ? "\n" : "\\"));
        }
        const pb = document.querySelector(`[data-cpp-csv-preview="${plan.node.id}"]`);
        if (pb) pb.innerHTML = this.buildCppCsvPreviewHTML(plan.node);
      } else {
        const evalRes = this.evaluateCppOutputNode(plan.node.id);
        const pv = document.querySelector(`[data-cpp-out-preview="${plan.node.id}"]`);
        if (pv) {
          const prevTop = pv.scrollTop;
          pv.innerHTML = this.buildCppOutputPreviewHTML(evalRes, plan.node.cppOutLineNumbers !== false, plan.node.cppOutTimestamps === true);
          pv.scrollTop = plan.node.cppOutAutoScroll !== false ? pv.scrollHeight : prevTop;
        }
        if (this._cppFloatingOutputs?.[plan.node.id]) {
          this.renderCppFloatingOutputWindows();
        }
        const timingEl = document.querySelector(`[data-cpp-out-timing="${plan.node.id}"]`);
        if (timingEl) {
          const tText = evalRes.executed
            ? this.formatCppTimings(evalRes.compileMs, evalRes.runMs, evalRes.calcMs)
            : "";
          timingEl.textContent = tText;
          timingEl.classList.toggle("hidden", !tText);
        }
      }
    });
    this.renderCppFloatingOutputWindows();
  },

  parseCppFlowRawStdout(rawStdout, finalPass = true) {
    const parsedMap = new Map();
    const extraStdoutLines = [];
    const runWarnings = [];
    let calcMs = null;
    const lines = String(rawStdout || "").split(/\r?\n/);
    const lastIdx = lines.length - 1;
    lines.forEach((line, idx) => {
      const isPartial = !finalPass && idx === lastIdx && !String(rawStdout || "").endsWith("\n");
      if (isPartial) {
        if (line !== "" && !line.startsWith("__PD_")) extraStdoutLines.push(line);
        return;
      }
      const m = line.match(/^__PD_OUT__:([^:]+):([^=]+)=(.*)$/);
      if (m) {
        parsedMap.set(`${m[1]}:${m[2]}`, m[3]);
      } else if (line.startsWith("__PD_WARN__:")) {
        const w = line.slice("__PD_WARN__:".length).trim();
        if (w && !runWarnings.includes(w)) runWarnings.push(w);
      } else if (line.startsWith("__PD_TIME__:")) {
        const t = parseFloat(line.slice("__PD_TIME__:".length).trim());
        if (!Number.isNaN(t)) calcMs = t;
      } else if (line !== "") {
        extraStdoutLines.push(line);
      }
    });
    return { parsedMap, extraStdout: extraStdoutLines.join("\n"), runWarnings, calcMs };
  },

  isCppCsvSinkNode(node) {
    if (!node || node.type !== "cpp-csv") return false;
    const cfg = this.getCppCsvConfig(node);
    if (!cfg.enableExportInputs) return false;
    return !!(this.board?.arrows?.some(a => a.endBind?.nodeId === node.id && a.startBind?.nodeId));
  },

  async runSelectedCppFlow() {
    if (!this.board || this._runningCppFlow) return;
    const selectedNodes = this.selectedItems
      .filter(s => s.kind === "node")
      .map(s => this.board.nodes.find(n => n.id === s.id))
      .filter(Boolean);
    const outputNodes = selectedNodes.filter(n => n.type === "cpp-output" || n.type === "cpp-plot" || this.isCppCsvSinkNode(n));
    if (!outputNodes.length) return;

    this._runningCppFlow = true;
    this.renderContextBar();

    let built;
    try {
      built = this.buildCppFlowProgram(outputNodes);
    } catch (err) {
      const msg = err?.message || "Erro ao montar fluxo C/C++.";
      outputNodes.forEach(n => {
        n.cppFlowRun = { ok: false, items: [], stdout: "", stderr: msg, compileMs: null, runMs: null };
      });
      this._runningCppFlow = false;
      this.scheduleSave();
      this.renderNodesAndSvg();
      return;
    }

    try {
      const url = this.getCppServerUrl();
      const classFiles = this.getBoardCppClassFiles();
      const hasDelay = selectedNodes.some(n => n.type === "cpp-delay") || built.code.includes("pd_sleep_us");
      const initialStdin = this.getBoardCppStdin(selectedNodes);
      const interactiveStdin = this.codeNeedsInteractiveStdin(built.code, classFiles.files);
      if (interactiveStdin) {
        const cap = await this.checkInteractiveStdinSupport(url);
        if (!cap.ok && cap.reason === "outdated") {
          const msg = `Servidor cpp_bridge.py em execução está desatualizado (sem stdin interativo). Feche o processo atual do cpp_bridge.py e reinicie: ${this.getPlatformStartCmd()}`;
          outputNodes.forEach(n => {
            n.cppFlowRun = { ok: false, code: built.exportCode, items: [], stdout: "", stderr: msg, compileMs: null, runMs: null };
          });
          return;
        }
      }
      const stdinSessionId = interactiveStdin ? this.createCppStdinSessionId() : null;
      const runCode = interactiveStdin ? this.injectUnbufferedStdout(built.code, "cpp") : built.code;
      const reqPayload = JSON.stringify({
        code: runCode,
        lang: "cpp",
        flags: this.getPlatformCppFlags("cpp"),
        stdin: initialStdin,
        timeout: interactiveStdin ? 1800.0 : (hasDelay ? 600.0 : 8.0),
        detached: false,
        extra_files: classFiles.files,
        interactive_stdin: interactiveStdin,
        session_id: stdinSessionId
      });

      if (interactiveStdin) {
        this.setActiveStdinSession({
          sessionId: stdinSessionId,
          url,
          sentOffsets: this.buildStdinSentOffsets(selectedNodes)
        });
      }

      this.applyCppFlowStreamState(built, new Map(), "", [], {
        streaming: true,
        waitingForStdin: interactiveStdin
      });

      let usedStream = false;
      const streamRes = await fetch(`${url}/run_stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: reqPayload
      });

      if (streamRes.ok && streamRes.body) {
        usedStream = true;
        const reader = streamRes.body.getReader();
        const decoder = new TextDecoder();
        let ndjsonBuf = "";
        let rawStdout = "";
        let rawStderr = "";
        let compileMs = null;
        let runMs = null;
        let doneData = null;
        const itemTsMap = new Map();
        const stdoutTimestamps = [];

        const stampParsed = (parsed) => {
          const nowTs = this.formatCppOutputTimestamp();
          parsed.parsedMap.forEach((_, k) => {
            if (!itemTsMap.has(k)) itemTsMap.set(k, nowTs);
          });
          const outCount = parsed.extraStdout ? parsed.extraStdout.split(/\r?\n/).length : 0;
          while (stdoutTimestamps.length < outCount) stdoutTimestamps.push(nowTs);
        };

        const handleEvent = (ev) => {
          if (ev.type === "compiled") {
            compileMs = ev.compileMs ?? compileMs;
            const parsed = this.parseCppFlowRawStdout(rawStdout, false);
            stampParsed(parsed);
            this.applyCppFlowStreamState(built, parsed.parsedMap, parsed.extraStdout, parsed.runWarnings, {
              streaming: true,
              waitingForStdin: interactiveStdin,
              compileMs,
              itemTsMap,
              stdoutTimestamps
            });
          } else if (ev.type === "stdout") {
            rawStdout += ev.chunk || "";
            const parsed = this.parseCppFlowRawStdout(rawStdout, false);
            stampParsed(parsed);
            this.applyCppFlowStreamState(built, parsed.parsedMap, parsed.extraStdout, parsed.runWarnings, {
              streaming: true,
              waitingForStdin: interactiveStdin,
              compileMs,
              calcMs: parsed.calcMs,
              itemTsMap,
              stdoutTimestamps
            });
          } else if (ev.type === "stderr") {
            rawStderr += ev.chunk || "";
          } else if (ev.type === "done") {
            doneData = ev;
            compileMs = ev.compileMs ?? compileMs;
            runMs = ev.runMs ?? runMs;
            if (ev.stderr) rawStderr = ev.stderr;
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          ndjsonBuf += decoder.decode(value, { stream: true });
          const parts = ndjsonBuf.split("\n");
          ndjsonBuf = parts.pop() || "";
          for (const line of parts) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try { handleEvent(JSON.parse(trimmed)); } catch (_) { }
          }
        }
        if (ndjsonBuf.trim()) {
          try { handleEvent(JSON.parse(ndjsonBuf.trim())); } catch (_) { }
        }

        const parsedFinal = this.parseCppFlowRawStdout(rawStdout, true);
        stampParsed(parsedFinal);
        this.applyCppFlowStreamState(built, parsedFinal.parsedMap, parsedFinal.extraStdout, parsedFinal.runWarnings, {
          streaming: false,
          failed: doneData ? !doneData.ok : false,
          stderr: rawStderr,
          compileMs,
          runMs,
          calcMs: parsedFinal.calcMs,
          itemTsMap,
          stdoutTimestamps
        });
      }

      if (!usedStream) {
        const res = await fetch(`${url}/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: reqPayload
        });
        const data = await res.json();
        const parsed = this.parseCppFlowRawStdout(String(data.stdout || ""), true);
        const nowTs = this.formatCppOutputTimestamp();
        const itemTsMap = new Map();
        parsed.parsedMap.forEach((_, k) => itemTsMap.set(k, nowTs));
        const stdoutTimestamps = parsed.extraStdout
          ? parsed.extraStdout.split(/\r?\n/).map(() => nowTs)
          : [];
        this.applyCppFlowStreamState(built, parsed.parsedMap, parsed.extraStdout, parsed.runWarnings, {
          streaming: false,
          failed: !data.ok,
          stderr: data.stderr || "",
          compileMs: data.compileMs ?? null,
          runMs: data.runMs ?? null,
          calcMs: parsed.calcMs,
          itemTsMap,
          stdoutTimestamps
        });
      }
    } catch (_) {
      const errMsg = `Servidor local indisponível (${this.getCppServerUrl()}). Rode: ${this.getPlatformStartCmd()}`;
      outputNodes.forEach(n => {
        n.cppFlowRun = { ok: false, code: built.exportCode, items: [], stdout: "", stderr: errMsg, compileMs: null, runMs: null };
      });
    } finally {
      this.setActiveStdinSession(null);
      this._lastCppFlowCode = built.exportCode;
      this._runningCppFlow = false;
      this.scheduleSave();
      this.renderNodesAndSvg();
    }
  },

  openCppFlowCodeModal() {
    const selectedNodes = this.selectedItems
      .filter(s => s.kind === "node")
      .map(s => this.board?.nodes.find(n => n.id === s.id))
      .filter(Boolean);
    const outNode = selectedNodes.find(n => (n.type === "cpp-output" || n.type === "cpp-plot" || n.type === "cpp-csv") && n.cppFlowRun?.code);
    const code = outNode?.cppFlowRun?.code || this._lastCppFlowCode || "";
    if (!code) return;

    this._modalCppFlowCode = code;
    this.closeCppFlowCodeModal();
    const modal = document.createElement("div");
    modal.id = "board-cpp-flow-code-modal";
    modal.style.cssText = "position:fixed; inset:0; z-index:120; background:rgba(2,6,23,0.68); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    modal.onclick = (ev) => { if (ev.target === modal) this.closeCppFlowCodeModal(); };
    modal.innerHTML = `
      <div style="background:#0f172a; border:1px solid #334155; color:#f8fafc; width:100%; max-width:720px; max-height:84vh; border-radius:16px; box-shadow:0 24px 60px rgba(2,6,23,0.55); overflow:hidden; display:flex; flex-direction:column;">
        <div style="background:#020617; border-bottom:1px solid #1e293b; padding:12px 16px; display:flex; align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <span style="background:#1e1b4b; color:#a5b4fc; border:1px solid #3730a3; padding:2px 8px; border-radius:6px; font-size:10px; font-weight:700; letter-spacing:0.06em; text-transform:uppercase;">C/C++</span>
            <h3 style="color:#f8fafc; font-size:14px; font-weight:700; margin:0;">Código completo executado</h3>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <button type="button" id="board-cpp-flow-copy-btn" onclick="BoardEditor.copyCppFlowCode()"
              style="background:#059669; color:#ffffff; border:none; padding:6px 12px; border-radius:8px; font-size:12px; font-weight:600; cursor:pointer;">
              Copiar código
            </button>
            <button type="button" onclick="BoardEditor.closeCppFlowCodeModal()" title="Fechar"
              style="background:transparent; color:#94a3b8; border:none; padding:4px 8px; border-radius:8px; font-size:15px; cursor:pointer;">✕</button>
          </div>
        </div>
        <div style="padding:16px; overflow:auto; flex:1; background:#0f172a;">
          <pre id="board-cpp-flow-code-text"
            style="margin:0; padding:14px 16px; border-radius:12px; background:#020617; border:1px solid #1e293b; color:#e2e8f0; font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace; font-size:12.5px; line-height:1.6; white-space:pre; overflow:auto; min-height:240px; max-height:58vh; user-select:text;">${escapeHtml(code)}</pre>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  closeCppFlowCodeModal() {
    document.getElementById("board-cpp-flow-code-modal")?.remove();
  },

  async copyCppFlowCode() {
    const code = this._modalCppFlowCode || document.getElementById("board-cpp-flow-code-text")?.textContent || "";
    const btn = document.getElementById("board-cpp-flow-copy-btn");
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch (_) {
      const tmp = document.createElement("textarea");
      tmp.value = code;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
    }
    if (btn) {
      btn.textContent = "Copiado!";
      setTimeout(() => { if (btn) btn.textContent = "Copiar código"; }, 1600);
    }
    if (typeof showToast === "function") showToast("Código C/C++ copiado!", "success");
  },

  getSavedCppOutputSize(storageKey, defaultW = 300, defaultH = 200) {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (raw && typeof raw === "object") {
        const w = Number(raw.w);
        const h = Number(raw.h);
        return {
          w: Number.isFinite(w) && w >= 180 ? Math.round(w) : defaultW,
          h: Number.isFinite(h) && h >= 100 ? Math.round(h) : defaultH
        };
      }
    } catch (_) { }
    return { w: defaultW, h: defaultH };
  },

  saveCppOutputSize(storageKey, w, h) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ w: Math.round(w), h: Math.round(h) }));
    } catch (_) { }
  },

  startResizeCppOutputDrawer(e, nodeId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const drawer = document.querySelector(`[data-cpp-drawer="${nodeId}"]`);
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp");
    if (!drawer || !node) return;
    e.preventDefault();
    e.stopPropagation();
    const zoom = this.board?.viewport?.zoom || 1;
    const startX = e.clientX, startY = e.clientY;
    const origW = drawer.offsetWidth || node.cppOutputWidth || 300;
    const origH = drawer.offsetHeight || node.cppOutputHeight || Math.max(180, node.h);
    const onMove = (ev) => {
      const nw = Math.max(200, Math.min(900, Math.round(origW + (ev.clientX - startX) / zoom)));
      const nh = Math.max(110, Math.min(800, Math.round(origH + (ev.clientY - startY) / zoom)));
      drawer.style.width = `${nw}px`;
      drawer.style.height = `${nh}px`;
      node.cppOutputWidth = nw;
      node.cppOutputHeight = nh;
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      if (node.cppOutputWidth && node.cppOutputHeight) {
        this.saveCppOutputSize("paperdash-lousa-cpp-drawer-size", node.cppOutputWidth, node.cppOutputHeight);
        this.scheduleSave();
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  },

  toggleCppOutputFloatingWindow(nodeId) {
    if (!this._cppFloatingOutputs) this._cppFloatingOutputs = {};
    if (this._cppFloatingOutputs[nodeId]) {
      delete this._cppFloatingOutputs[nodeId];
    } else {
      const node = this.board?.nodes.find(n => n.id === nodeId);
      const sc = node ? this.worldToScreen(node.x + node.w + 16, node.y) : { x: 120, y: 120 };
      this._cppFloatingOutputs[nodeId] = {
        left: Math.max(16, Math.min(window.innerWidth - 320, Math.round(sc.x))),
        top: Math.max(70, Math.min(window.innerHeight - 220, Math.round(sc.y)))
      };
    }
    this.renderNodesAndSvg();
  },

  startDragCppFloatingWindow(e, nodeId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const win = document.getElementById(`board-cpp-floating-${nodeId}`);
    if (!win) return;
    e.preventDefault();
    e.stopPropagation();
    const r = win.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    const onMove = (ev) => {
      const nl = Math.max(8, Math.min(window.innerWidth - r.width - 8, r.left + (ev.clientX - startX)));
      const nt = Math.max(8, Math.min(window.innerHeight - r.height - 8, r.top + (ev.clientY - startY)));
      win.style.left = `${Math.round(nl)}px`;
      win.style.top = `${Math.round(nt)}px`;
      if (this._cppFloatingOutputs?.[nodeId]) {
        this._cppFloatingOutputs[nodeId].left = Math.round(nl);
        this._cppFloatingOutputs[nodeId].top = Math.round(nt);
      }
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  },

  applyCppAutoScrollDOM(nodeId = null) {
    const scrollBottom = () => {
      const nodes = this.board?.nodes || [];
      nodes.forEach(n => {
        if (nodeId && n.id !== nodeId) return;
        if (n.cppOutAutoScroll === false) return;
        if (n.type === "cpp-output") {
          const pv = document.querySelector(`[data-cpp-out-preview="${n.id}"]`);
          if (pv) pv.scrollTop = pv.scrollHeight;
          const fl = document.querySelector(`#board-cpp-floating-${n.id} [data-cpp-floating-body]`);
          if (fl) fl.scrollTop = fl.scrollHeight;
        } else if (n.type === "cpp") {
          const dr = document.querySelector(`[data-cpp-drawer-body="${n.id}"]`);
          if (dr) dr.scrollTop = dr.scrollHeight;
        }
      });
    };
    scrollBottom();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(scrollBottom);
    }
  },

  renderCppFloatingOutputWindows() {
    document.querySelectorAll("[data-cpp-floating-win]").forEach(el => {
      const id = el.getAttribute("data-cpp-floating-win");
      const exists = this._cppFloatingOutputs?.[id] && this.board?.nodes.some(n => n.id === id && n.type === "cpp-output");
      if (!exists) el.remove();
    });
    if (!this._cppFloatingOutputs || !this.board) return;
    Object.entries(this._cppFloatingOutputs).forEach(([nodeId, pos]) => {
      const node = this.board.nodes.find(n => n.id === nodeId && n.type === "cpp-output");
      if (!node) return;
      const evalRes = this.evaluateCppOutputNode(nodeId);
      const floatDef = this.getSavedCppOutputSize("paperdash-lousa-cpp-floating-size", 320, 240);
      let win = document.getElementById(`board-cpp-floating-${nodeId}`);
      let prevScrollTop = 0;
      if (!win) {
        win = document.createElement("div");
        win.id = `board-cpp-floating-${nodeId}`;
        win.setAttribute("data-cpp-floating-win", nodeId);
        win.className = "cpp-floating-win";
        win.style.left = `${pos.left}px`;
        win.style.top = `${pos.top}px`;
        win.style.display = "flex";
        win.style.flexDirection = "column";
        win.oncontextmenu = (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          this.openCppOutputPopup(nodeId, ev.clientX, ev.clientY);
        };
        document.body.appendChild(win);
      } else {
        const prevBody = win.querySelector("[data-cpp-floating-body]");
        if (prevBody) prevScrollTop = prevBody.scrollTop;
      }
      win.style.width = `${pos.w || floatDef.w}px`;
      win.style.height = `${pos.h || floatDef.h}px`;
      win.innerHTML = `
        <div onpointerdown="BoardEditor.startDragCppFloatingWindow(event, '${nodeId}')"
          style="background:#020617; cursor:grab;"
          class="px-3.5 py-2 border-b border-slate-800 flex items-center justify-between gap-2 select-none shrink-0">
          <span style="color:#fbbf24;" class="text-[11px] font-bold uppercase tracking-wider">Janela de Saída C/C++</span>
          <button type="button" onpointerdown="event.stopPropagation()" onclick="BoardEditor.toggleCppOutputFloatingWindow('${nodeId}')"
            class="text-slate-400 hover:text-white text-xs px-1">✕</button>
        </div>
        <div data-cpp-floating-body class="p-3.5 font-mono text-xs space-y-2 flex-1 min-h-0 overflow-auto">
          ${evalRes.executed && !evalRes.ok ? `
            <div class="p-2.5 rounded-xl bg-rose-950/70 border border-rose-800/80 space-y-1">
              <div class="text-[10px] font-bold uppercase tracking-wider text-rose-300">Erro na execução</div>
              <pre class="text-[11px] leading-snug text-rose-200 whitespace-pre-wrap break-words">${escapeHtml((evalRes.stderr || "Erro ao executar fluxo C/C++.").trim())}</pre>
            </div>
          ` : evalRes.items.length ? evalRes.items.map(it => `
            <div class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-[11px] text-slate-400 truncate">${escapeHtml(it.label)}</div>
                ${it.type ? `<div class="text-[10px] text-slate-500">${escapeHtml(it.type)}</div>` : ""}
              </div>
              <div style="color:#34d399;" class="text-sm font-bold break-all text-right">${escapeHtml(it.value)}</div>
            </div>
          `).join("") : evalRes.executed && evalRes.stdout ? `
            <pre class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-emerald-300 whitespace-pre-wrap break-words">${escapeHtml(evalRes.stdout.trim())}</pre>
          ` : `<div class="text-slate-400 italic text-xs text-center py-2">Nenhum valor conectado ainda.</div>`}
          ${evalRes.warnings && evalRes.warnings.length ? `
            <div class="p-2.5 rounded-xl bg-amber-950/60 border border-amber-700/70 space-y-1">
              ${evalRes.warnings.map(w => `<div class="text-[11px] text-amber-200">⚠ ${escapeHtml(w)}</div>`).join("")}
            </div>
          ` : ""}
          ${evalRes.executed && evalRes.stdout && evalRes.stdout.trim() ? `
            <pre class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[10px] text-slate-300 whitespace-pre-wrap break-words">${escapeHtml(evalRes.stdout.trim())}</pre>
          ` : ""}
        </div>
        <div onpointerdown="BoardEditor.startResizeCppFloatingWindow(event, '${nodeId}')" title="Arrastar para redimensionar"
          style="position:absolute; right:2px; bottom:2px; width:14px; height:14px; cursor:nwse-resize; display:flex; align-items:flex-end; justify-content:flex-end; opacity:0.65;">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="#94a3b8" stroke-width="1.5"><path d="M9 1L1 9M9 5L5 9"/></svg>
        </div>
      `;
      const newBody = win.querySelector("[data-cpp-floating-body]");
      if (newBody) {
        newBody.scrollTop = node.cppOutAutoScroll !== false ? newBody.scrollHeight : prevScrollTop;
      }
    });
  },

  startResizeCppFloatingWindow(e, nodeId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const win = document.getElementById(`board-cpp-floating-${nodeId}`);
    if (!win) return;
    e.preventDefault();
    e.stopPropagation();
    const r = win.getBoundingClientRect();
    const startX = e.clientX, startY = e.clientY;
    const onMove = (ev) => {
      const nw = Math.max(220, Math.min(window.innerWidth - r.left - 8, Math.round(r.width + (ev.clientX - startX))));
      const nh = Math.max(130, Math.min(window.innerHeight - r.top - 8, Math.round(r.height + (ev.clientY - startY))));
      win.style.width = `${nw}px`;
      win.style.height = `${nh}px`;
      if (this._cppFloatingOutputs?.[nodeId]) {
        this._cppFloatingOutputs[nodeId].w = nw;
        this._cppFloatingOutputs[nodeId].h = nh;
      }
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      const st = this._cppFloatingOutputs?.[nodeId];
      if (st?.w && st?.h) {
        this.saveCppOutputSize("paperdash-lousa-cpp-floating-size", st.w, st.h);
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  },

  async runCppNode(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type !== "cpp") return;
    if (!this._runningCppNodes) this._runningCppNodes = {};
    if (this._runningCppNodes[nodeId]) return;
    this._runningCppNodes[nodeId] = true;
    this.renderNodesAndSvg();

    const lang = node.cppLang === "c" ? "c" : "cpp";
    const rawCode = this.getExpandedCppCode(node);
    const includesCode = this.getEffectiveCppIncludes(node, lang).trim();
    const classFiles = this.getBoardCppClassFiles(lang);
    let fullCode = rawCode;
    if (!/\bint\s+main\s*\(/.test(rawCode)) {
      if (lang === "cpp") {
        fullCode = `#include <chrono>\n${includesCode ? includesCode + "\n\n" : ""}int main() {\n  auto __pd_t0 = std::chrono::steady_clock::now();\n${rawCode}\n  auto __pd_t1 = std::chrono::steady_clock::now();\n  double __pd_calc_ms = std::chrono::duration<double, std::milli>(__pd_t1 - __pd_t0).count();\n  std::cout << "\\n__PD_TIME__:" << __pd_calc_ms << "\\n";\n  return 0;\n}\n`;
      } else {
        fullCode = `${includesCode ? includesCode + "\n\n" : ""}int main() {\n${rawCode}\n  return 0;\n}\n`;
      }
    } else if (includesCode) {
      const missingInc = includesCode
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !rawCode.includes(l));
      if (missingInc.length) {
        fullCode = `${missingInc.join("\n")}\n\n${rawCode}`;
      }
    }

    try {
      const url = this.getCppServerUrl();
      const initialStdin = this.getBoardCppStdin();
      const interactiveStdin = this.codeNeedsInteractiveStdin(fullCode, classFiles.files);
      if (interactiveStdin) {
        const cap = await this.checkInteractiveStdinSupport(url);
        if (!cap.ok && cap.reason === "outdated") {
          node.cppOutputOpen = true;
          node.cppOutput = {
            ok: false,
            stdout: "",
            stderr: `Servidor cpp_bridge.py em execução está desatualizado (sem stdin interativo). Feche o processo atual do cpp_bridge.py e reinicie: ${this.getPlatformStartCmd()}`,
            compileMs: null,
            runMs: null
          };
          return;
        }
      }
      const stdinSessionId = interactiveStdin ? this.createCppStdinSessionId() : null;
      const runCode = interactiveStdin ? this.injectUnbufferedStdout(fullCode, lang) : fullCode;
      const stipulatedTimeout = Number(node.cppTimeout) > 0
        ? Math.max(1, Math.min(3600, Number(node.cppTimeout)))
        : (interactiveStdin ? 1800.0 : 8.0);
      const reqBody = JSON.stringify({
        code: runCode,
        lang,
        flags: this.getPlatformCppFlags(lang),
        stdin: initialStdin,
        timeout: stipulatedTimeout,
        detached: false,
        extra_files: classFiles.files,
        interactive_stdin: interactiveStdin,
        session_id: stdinSessionId
      });

      let usedStream = false;
      if (interactiveStdin) {
        this.setActiveStdinSession({
          sessionId: stdinSessionId,
          url,
          sentOffsets: this.buildStdinSentOffsets()
        });
        node.cppOutputOpen = true;
        node.cppOutput = {
          ok: true,
          streaming: true,
          waitingForStdin: true,
          stdout: "",
          stderr: "",
          compileMs: null,
          runMs: null,
          calcMs: null
        };
        this.renderNodesAndSvg();

        const streamRes = await fetch(`${url}/run_stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: reqBody
        });
        if (streamRes.ok && streamRes.body) {
          usedStream = true;
          const reader = streamRes.body.getReader();
          const decoder = new TextDecoder();
          let ndjsonBuf = "";
          let rawStdout = "";
          let rawStderr = "";
          let compileMs = null;
          let runMs = null;
          let doneData = null;

          const updateDrawerDOM = (streaming) => {
            const parsed = this.parseCppNodeTimeOutput(rawStdout);
            node.cppOutput = {
              ok: streaming ? true : (doneData ? !!doneData.ok : true),
              streaming,
              waitingForStdin: streaming && this.hasActiveStdinSession(),
              stdout: parsed.cleanStdout,
              stderr: rawStderr,
              compileMs,
              runMs,
              calcMs: parsed.calcMs
            };
            const bodyEl = document.querySelector(`[data-cpp-drawer-body="${nodeId}"]`);
            if (bodyEl) {
              const prevTop = bodyEl.scrollTop;
              bodyEl.innerHTML = this.buildCppDrawerBodyHTML(node, node.cppOutput);
              bodyEl.scrollTop = node.cppOutAutoScroll !== false ? bodyEl.scrollHeight : prevTop;
            }
          };

          const handleEvent = (ev) => {
            if (ev.type === "compiled") {
              compileMs = ev.compileMs ?? compileMs;
              updateDrawerDOM(true);
            } else if (ev.type === "stdout") {
              rawStdout += ev.chunk || "";
              updateDrawerDOM(true);
            } else if (ev.type === "stderr") {
              rawStderr += ev.chunk || "";
              updateDrawerDOM(true);
            } else if (ev.type === "done") {
              doneData = ev;
              compileMs = ev.compileMs ?? compileMs;
              runMs = ev.runMs ?? runMs;
              if (ev.stderr) rawStderr = ev.stderr;
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            ndjsonBuf += decoder.decode(value, { stream: true });
            const parts = ndjsonBuf.split("\n");
            ndjsonBuf = parts.pop() || "";
            for (const line of parts) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              try { handleEvent(JSON.parse(trimmed)); } catch (_) { }
            }
          }
          if (ndjsonBuf.trim()) {
            try { handleEvent(JSON.parse(ndjsonBuf.trim())); } catch (_) { }
          }
          updateDrawerDOM(false);
        }
      }

      if (!usedStream) {
        const res = await fetch(`${url}/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: reqBody
        });
        const data = await res.json();
        const parsed = this.parseCppNodeTimeOutput(data.stdout || "");
        node.cppOutput = {
          ok: !!data.ok,
          stdout: parsed.cleanStdout,
          stderr: data.stderr || "",
          compileMs: data.compileMs ?? null,
          runMs: data.runMs ?? null,
          calcMs: parsed.calcMs
        };
      }
    } catch (err) {
      node.cppOutput = {
        ok: false,
        stdout: "",
        stderr: `Servidor local indisponível (${this.getCppServerUrl()}). Rode: ${this.getPlatformStartCmd()}`,
        compileMs: null,
        runMs: null
      };
    } finally {
      this.setActiveStdinSession(null);
      delete this._runningCppNodes[nodeId];
      this.scheduleSave();
      this.renderNodesAndSvg();
    }
  }
});
