/* A digitação dentro dos blocos de C/C++: teclas, comentários, linguagem e includes. */
Object.assign(BoardEditor, {
  onCppNodeInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node) return;
    node.text = val;
    const gutter = document.querySelector(`[data-cpp-fold-gutter="${nodeId}"]`);
    if (gutter) gutter.innerHTML = this.buildCppFoldGutterHTML(node);
    if (node.type === "cpp-func") {
      this.updateCppFuncNodePortsDOM(nodeId);
      this.refreshCppFlowOutputs(true);
    } else if (node.type === "cpp-input") {
      if (node.cppInputAutoFit) {
        this._applyCppInputAutoFit?.(node, true);
      }
      this.updateCppInputNodePortsDOM(nodeId);
    } else if (node.type === "cpp-class") {
      const clsInfo = this.parseCppClassInfo(val);
      const nameEl = document.querySelector(`[data-cpp-class-name="${nodeId}"]`);
      if (nameEl) {
        nameEl.textContent = clsInfo.valid ? clsInfo.name : "";
        nameEl.classList.toggle("hidden", !clsInfo.valid);
      }
      this.refreshOpenCppIncludesDOM();
    } else if (node.type === "cpp-global") {
      this.refreshOpenCppIncludesDOM();
      this.refreshBoardCppGlobalDependents();
      this.refreshCppFlowOutputs(true);
    } else if (node.type === "cpp-struct") {
      const structM = String(val || "").match(/\bstruct\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
      const nameEl = document.querySelector(`[data-cpp-struct-name="${nodeId}"]`);
      if (nameEl) {
        nameEl.textContent = structM ? structM[1] : "";
        nameEl.classList.toggle("hidden", !structM);
      }
      this.refreshOpenCppIncludesDOM();
      this.refreshCppFlowOutputs(true);
    } else if (node.type === "cpp-stdin") {
      this.clampCppStdinOffset?.(nodeId, String(val || "").length);
      const cnt = val ? String(val).split(/\r?\n/).length : 0;
      const cntEl = document.querySelector(`[data-cpp-stdin-count="${nodeId}"]`);
      if (cntEl) cntEl.textContent = `${cnt} ${cnt === 1 ? "linha" : "linhas"}`;
    }
    this.scheduleSave();
  },


  handleCppTextareaTab(e, ta) {
    if (e.key !== "Tab") return false;
    e.preventDefault();
    const val = ta.value;
    const s = ta.selectionStart;
    const end = ta.selectionEnd;

    if (e.shiftKey) {
      const lineStart = val.lastIndexOf("\n", s - 1) + 1;
      const lineEndIdx = val.indexOf("\n", end);
      const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const block = val.slice(lineStart, blockEnd);
      const lines = block.split("\n");
      let removedFirst = 0;
      let totalRemoved = 0;
      const unindented = lines.map((ln, idx) => {
        let rm = 0;
        if (ln.startsWith("  ")) rm = 2;
        else if (ln.startsWith("\t") || ln.startsWith(" ")) rm = 1;
        if (idx === 0) removedFirst = rm;
        totalRemoved += rm;
        return ln.slice(rm);
      }).join("\n");
      ta.value = val.slice(0, lineStart) + unindented + val.slice(blockEnd);
      ta.selectionStart = Math.max(lineStart, s - removedFirst);
      ta.selectionEnd = Math.max(ta.selectionStart, end - totalRemoved);
    } else if (val.slice(s, end).includes("\n")) {
      const lineStart = val.lastIndexOf("\n", s - 1) + 1;
      const lineEndIdx = val.indexOf("\n", end);
      const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const lines = val.slice(lineStart, blockEnd).split("\n");
      const indented = lines.map(ln => "  " + ln).join("\n");
      ta.value = val.slice(0, lineStart) + indented + val.slice(blockEnd);
      ta.selectionStart = s + 2;
      ta.selectionEnd = end + lines.length * 2;
    } else {
      ta.value = val.slice(0, s) + "  " + val.slice(end);
      ta.selectionStart = ta.selectionEnd = s + 2;
    }

    if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(ta, false);
    return true;
  },


  handleCppTextareaComment(e, ta) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key !== ";" && e.code !== "Semicolon")) return false;
    e.preventDefault();
    const val = ta.value;
    const s = ta.selectionStart;
    const end = ta.selectionEnd;

    const lineStart = val.lastIndexOf("\n", s - 1) + 1;
    const effectiveEnd = (end > s && val[end - 1] === "\n") ? end - 1 : end;
    const lineEndIdx = val.indexOf("\n", effectiveEnd);
    const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
    const lines = val.slice(lineStart, blockEnd).split("\n");

    const nonEmpty = lines.filter(l => l.trim().length > 0);
    const allCommented = nonEmpty.length > 0
      ? nonEmpty.every(l => /^\s*\/\//.test(l))
      : /^\s*\/\//.test(lines[0] || "");

    let firstDelta = 0;
    let totalDelta = 0;
    const nextLines = lines.map((ln, idx) => {
      let nextLn;
      if (allCommented) {
        nextLn = ln.replace(/^(\s*)\/\/\s?/, "$1");
      } else if (nonEmpty.length === 0 || ln.trim().length > 0) {
        nextLn = ln.replace(/^(\s*)/, "$1// ");
      } else {
        nextLn = ln;
      }
      const delta = nextLn.length - ln.length;
      if (idx === 0) firstDelta = delta;
      totalDelta += delta;
      return nextLn;
    });

    ta.value = val.slice(0, lineStart) + nextLines.join("\n") + val.slice(blockEnd);
    ta.selectionStart = Math.max(lineStart, s + firstDelta);
    ta.selectionEnd = Math.max(ta.selectionStart, end + totalDelta);

    if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(ta, false);
    return true;
  },


  onCppSnippetKeyDown(e, ta) {
    e.stopPropagation();
    if (this.handleCppTextareaTab(e, ta) || this.handleCppTextareaComment(e, ta)) {
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    }
  },


  onCppNodeKeyDown(e, nodeId, ta) {
    e.stopPropagation();
    if (this.handleCppTextareaTab(e, ta) || this.handleCppTextareaComment(e, ta)) {
      this.onCppNodeInput(nodeId, ta.value);
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.runCppNode(nodeId);
    }
  },


  toggleCppNodeLang(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || (node.type !== "cpp" && node.type !== "cpp-func")) return;
    this.pushHistory();
    node.cppLang = node.cppLang === "c" ? "cpp" : "c";
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  toggleCppNodeIncludes(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type !== "cpp") return;
    node.cppIncludesOpen = !node.cppIncludesOpen;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  onCppIncludesInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type !== "cpp") return;
    node.cppIncludes = val;
    this.scheduleSave();
  },


  resetCppNodeIncludes(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type !== "cpp") return;
    delete node.cppIncludes;
    this.scheduleSave();
    this.renderNodesAndSvg();
  }
});
