// PaperDash BoardEditor - board-cpp-render.js
/* O HTML dos blocos de C/C++. As portas, a saída, a digitação e os blocos de cada assunto estão nos arquivos ao lado. */
Object.assign(BoardEditor, {
  renderCppNodeHTML(n, def, isSel, handles, showHandles) {
    if (n.type === "cpp-input") {
      const vars = this.parseCppInputVariables(n.text || "");
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-center shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-700 dark:text-emerald-200">Entrada</span>
              </div>
              <div class="flex-1 min-h-0 px-3 py-2 flex flex-col overflow-hidden">
                <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                  onpointerdown="event.stopPropagation()"
                  onwheel="event.stopPropagation()"
                  oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                  onkeydown="BoardEditor.onCppNodeKeyDown(event, '${n.id}', this)"
                  placeholder="${escapeHtml(def.placeholder || "int a = 10;")}"
                  class="flex-1 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppInputPortsHTML(n)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-output") {
      const evalRes = this.evaluateCppOutputNode(n.id);
      const hasVal = evalRes.items.length > 0;
      const winOpen = !!(this._cppFloatingOutputs && this._cppFloatingOutputs[n.id]);
      const timingText = evalRes.executed
        ? this.formatCppTimings(evalRes.compileMs, evalRes.runMs, evalRes.calcMs)
        : "";
      const timingTitle = evalRes.executed
        ? [
          evalRes.compileMs != null ? `Compilação: ${evalRes.compileMs}ms` : "",
          evalRes.runMs != null ? `Processo (${typeof PaperDashPlatform !== "undefined" ? PaperDashPlatform.getExeLabel() : "binário"}): ${evalRes.runMs}ms` : "",
          evalRes.calcMs != null ? `Código: ${evalRes.calcMs < 1 ? `${(evalRes.calcMs * 1000).toFixed(1)}µs` : `${Number(evalRes.calcMs).toFixed(3)}ms`}` : ""
        ].filter(Boolean).join(" • ")
        : "";
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-amber-50/90 dark:bg-amber-950/50 border-b border-amber-200/80 dark:border-amber-800/70 flex items-center justify-between gap-2 shrink-0 select-none">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-100 dark:bg-amber-900/80 text-amber-800 dark:text-amber-200 shrink-0">Saída</span>
                  <span data-cpp-out-timing="${n.id}" title="${escapeHtml(timingTitle)}" class="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate ${timingText ? "" : "hidden"}">${escapeHtml(timingText)}</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.copyCppOutputText('${n.id}', this)"
                    title="Copiar todo o texto da saída"
                    style="background:#334155; color:#ffffff;"
                    class="px-2 py-0.5 rounded-md text-[10px] font-semibold hover:opacity-90 transition shrink-0">
                    Copiar
                  </button>
                  <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppOutputFloatingWindow('${n.id}')"
                    style="background:${winOpen ? "#d97706" : "#0f172a"}; color:#ffffff;"
                    class="px-2 py-0.5 rounded-md text-[10px] font-semibold hover:opacity-90 transition shrink-0">
                    ${winOpen ? "Fechar janela" : "Abrir janela"}
                  </button>
                </div>
              </div>
              <div class="flex-1 min-h-0 p-2 flex flex-col">
                <div data-cpp-out-preview="${n.id}" onwheel="event.stopPropagation()" class="flex-1 min-h-0 rounded-lg bg-slate-50/85 dark:bg-slate-800/55 border border-slate-200/80 dark:border-slate-700/70 px-2.5 py-2 overflow-y-auto overflow-x-auto font-mono text-xs flex flex-col">
                  ${this.buildCppOutputPreviewHTML(evalRes, n.cppOutLineNumbers !== false, n.cppOutTimestamps === true)}
                </div>
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppOutputPortsHTML(n)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-op") {
      const cfg = this.getCppOpConfig(n);
      const exprRows = cfg.exprs.map((ex) => `
          <div class="w-full flex items-center justify-center px-2.5 py-1 rounded-md bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60">
            <code class="text-xs font-bold text-sky-600 dark:text-sky-300 font-mono text-center">${escapeHtml(ex || "+")}</code>
          </div>
        `).join("");
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-sky-50/90 dark:bg-sky-950/60 border-b border-sky-200/80 dark:border-sky-800/70 flex items-center justify-center shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-900/80 text-sky-700 dark:text-sky-200">Operação</span>
              </div>
              <div class="flex-1 min-h-0 p-2.5 flex flex-col items-center justify-center gap-1.5 overflow-auto font-mono">
                ${exprRows}
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppOpPortsHTML(n)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-matrix") {
      const mat = this.getCppMatrixData(n);
      const gridColsStyle = `grid-template-columns: repeat(${mat.cols}, minmax(0, 1fr));`;
      const cellsHtml = mat.values.map((row, rIdx) =>
        row.map((val, cIdx) => `
            <input type="text" value="${escapeHtml(val)}"
              data-cpp-mat-cell="${n.id}:${rIdx}:${cIdx}"
              onpointerdown="event.stopPropagation()"
              oninput="BoardEditor.onCppMatrixCellInput('${n.id}', ${rIdx}, ${cIdx}, this.value)"
              onkeydown="BoardEditor.onCppMatrixCellKeyDown(event, '${n.id}', ${rIdx}, ${cIdx})"
              onfocus="this.select()"
              class="w-full min-w-0 px-1 py-1 rounded-md text-center font-mono text-xs font-semibold bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-violet-500" />
          `).join("")
      ).join("");
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-violet-300 dark:border-violet-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-2.5 py-1.5 bg-violet-50/90 dark:bg-violet-950/60 border-b border-violet-200/80 dark:border-violet-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-violet-100 dark:bg-violet-900/80 text-violet-700 dark:text-violet-200 shrink-0">Matriz</span>
                <div class="flex items-center gap-1 font-mono text-[10px]" onpointerdown="event.stopPropagation()">
                  <select onchange="BoardEditor.setCppMatrixSize('${n.id}', Number(this.value), ${mat.cols})" title="Linhas"
                    class="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-700 text-slate-700 dark:text-slate-200">
                    ${[1, 2, 3, 4, 5, 6, 7, 8].map(v => `<option value="${v}" ${v === mat.rows ? "selected" : ""}>${v}</option>`).join("")}
                  </select>
                  <span class="text-slate-400">×</span>
                  <select onchange="BoardEditor.setCppMatrixSize('${n.id}', ${mat.rows}, Number(this.value))" title="Colunas"
                    class="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-700 text-slate-700 dark:text-slate-200">
                    ${[1, 2, 3, 4, 5, 6, 7, 8].map(v => `<option value="${v}" ${v === mat.cols ? "selected" : ""}>${v}</option>`).join("")}
                  </select>
                  <button type="button" onclick="BoardEditor.toggleCppMatrixType('${n.id}')" title="Alternar int / double"
                    class="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/70 text-violet-700 dark:text-violet-200 font-bold hover:opacity-85">
                    ${mat.elemType}
                  </button>
                </div>
              </div>
              <div class="flex-1 min-h-0 p-2.5 overflow-auto flex items-center justify-center">
                <div style="${gridColsStyle}" class="grid gap-1.5 w-full">
                  ${cellsHtml}
                </div>
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppMatrixPortsHTML(n)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-func") {
      const lang = n.cppLang === "c" ? "c" : "cpp";
      const sig = this.parseCppFunctionSignature(n.text || "");
      const sigLabel = sig.valid
        ? `fn ${sig.name} • ${sig.inputs.length} in → ${sig.outputs.length} out`
        : "assinatura incompleta";
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-indigo-300 dark:border-indigo-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-indigo-50/90 dark:bg-indigo-950/60 border-b border-indigo-200/80 dark:border-indigo-800/70 flex items-center justify-between gap-2 shrink-0 select-none">
                <div class="flex items-center gap-1.5 min-w-0">
                  <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppNodeLang('${n.id}')"
                    title="Alternar C++ / C"
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-indigo-100 dark:bg-indigo-900/80 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700">
                    ${lang === "c" ? "C" : "C++"}
                  </button>
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300">Função</span>
                </div>
              </div>
              <div class="flex-1 min-h-0 px-4 py-2 flex overflow-hidden">
                <div data-cpp-fold-gutter="${n.id}" class="w-4 shrink-0 overflow-hidden select-none font-mono text-xs leading-relaxed text-slate-400">${this.buildCppFoldGutterHTML(n)}</div>
                <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                  onpointerdown="event.stopPropagation()"
                  onwheel="event.stopPropagation()"
                  onscroll="BoardEditor.syncCppFoldGutterScroll('${n.id}', this.scrollTop)"
                  oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                  onkeydown="BoardEditor.onCppNodeKeyDown(event, '${n.id}', this)"
                  placeholder="${escapeHtml(def.placeholder || "tipo nome(param1, param2) {\n  ...\n}")}"
                  class="flex-1 min-w-0 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppFuncPortsHTML(n, sig)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-class") {
      const isCollapsed = !!n.cppCollapsed;
      const clsInfo = this.parseCppClassInfo(n.text || "");
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-teal-300 dark:border-teal-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-teal-50/90 dark:bg-teal-950/60 ${isCollapsed ? "h-full" : "border-b border-teal-200/80 dark:border-teal-800/70"} flex items-center justify-center gap-1.5 shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-teal-100 dark:bg-teal-900/80 text-teal-700 dark:text-teal-200 shrink-0">Classe</span>
                <span data-cpp-class-name="${n.id}" class="text-[11px] font-mono font-bold text-teal-800 dark:text-teal-100 whitespace-nowrap ${clsInfo.valid ? "" : "hidden"}">${escapeHtml(clsInfo.name || "")}</span>
              </div>
              ${isCollapsed ? "" : `
                <div class="flex-1 min-h-0 px-3 py-2 flex overflow-hidden">
                  <div data-cpp-fold-gutter="${n.id}" class="w-4 shrink-0 overflow-hidden select-none font-mono text-xs leading-relaxed text-slate-400">${this.buildCppFoldGutterHTML(n)}</div>
                  <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                    onpointerdown="event.stopPropagation()"
                    onwheel="event.stopPropagation()"
                    onscroll="BoardEditor.syncCppFoldGutterScroll('${n.id}', this.scrollTop)"
                    oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                    onkeydown="BoardEditor.onCppNodeKeyDown(event, '${n.id}', this)"
                    placeholder="${escapeHtml(def.placeholder || "class MinhaClasse {\npublic:\n  ...\n};")}"
                    class="flex-1 min-w-0 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
                </div>
              `}
            </div>

            ${showHandles && !isCollapsed ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-global") {
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-orange-300 dark:border-orange-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-orange-50/90 dark:bg-orange-950/60 border-b border-orange-200/80 dark:border-orange-800/70 flex items-center justify-center shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-orange-100 dark:bg-orange-900/80 text-orange-700 dark:text-orange-200">Globais</span>
              </div>
              <div class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden">
                <div class="relative flex-1 min-h-0 flex overflow-hidden rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-2.5 py-2">
                  <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                    onpointerdown="event.stopPropagation()"
                    onwheel="event.stopPropagation()"
                    oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                    onkeydown="BoardEditor.onCppNodeKeyDown(event, '${n.id}', this)"
                    placeholder="${escapeHtml(def.placeholder || "int globalVar = 10;")}"
                    class="flex-1 min-w-0 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
                </div>
              </div>
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-struct") {
      const isCollapsed = !!n.cppCollapsed;
      const structM = String(n.text || "").match(/\bstruct\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
      const structName = structM ? structM[1] : "";
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-purple-300 dark:border-purple-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-purple-50/90 dark:bg-purple-950/60 ${isCollapsed ? "h-full" : "border-b border-purple-200/80 dark:border-purple-800/70"} flex items-center justify-center gap-1.5 shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-100 dark:bg-purple-900/80 text-purple-700 dark:text-purple-200 shrink-0">Struct</span>
                <span data-cpp-struct-name="${n.id}" class="text-[11px] font-mono font-bold text-purple-800 dark:text-purple-100 whitespace-nowrap ${structName ? "" : "hidden"}">${escapeHtml(structName)}</span>
              </div>
              ${isCollapsed ? "" : `
                <div class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden">
                  <div class="relative flex-1 min-h-0 flex overflow-hidden rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-2.5 py-2">
                    <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                      onpointerdown="event.stopPropagation()"
                      onwheel="event.stopPropagation()"
                      oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                      onkeydown="BoardEditor.onCppNodeKeyDown(event, '${n.id}', this)"
                      placeholder="${escapeHtml(def.placeholder || "struct MeuStruct {\n  int id = 0;\n};")}"
                      class="flex-1 min-w-0 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
                  </div>
                </div>
              `}
            </div>

            ${showHandles && !isCollapsed ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-if") {
      const cfg = this.getCppIfConfig(n);
      const modeLabel = cfg.mode === "if-else-if" ? "IF / ELSE IF" : (cfg.mode === "if-else" ? "IF / ELSE" : "IF");
      const condRows = cfg.conditions.map((cond, idx) => {
        const bodyVal = cfg.bodies[idx] || "";
        const bodyRows = Math.max(2, Math.min(6, bodyVal.split("\n").length));
        return `
            <div class="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-1.5 space-y-1" onpointerdown="event.stopPropagation()">
              <div class="flex items-center gap-1 font-mono text-[11px]">
                <span class="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">${idx === 0 ? "if" : "else if"} (</span>
                <input type="text" value="${escapeHtml(cond)}"
                  oninput="BoardEditor.onCppIfCondInput('${n.id}', ${idx}, this.value)"
                  onkeydown="event.stopPropagation()"
                  placeholder="a > 0"
                  class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-500" />
                <span class="text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">) {</span>
                ${cfg.mode === "if-else-if" && idx > 0 && cfg.conditions.length > 2 ? `
                  <button type="button" onclick="BoardEditor.removeCppIfElseIf('${n.id}', ${idx})" title="Remover else if"
                    class="text-slate-400 hover:text-rose-500 text-xs px-1">×</button>
                ` : ""}
              </div>
              <div class="relative flex flex-col">
                <textarea rows="${bodyRows}" data-cpp-node-editor="${n.id}-if-${idx}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                  onwheel="event.stopPropagation()"
                  oninput="BoardEditor.onCppIfBodyInput('${n.id}', ${idx}, this.value)"
                  onkeydown="BoardEditor.onCppSnippetKeyDown(event, this)"
                  placeholder="  // código aqui..."
                  class="w-full resize-none px-2 py-1 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 font-mono text-[11px] leading-snug text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-400">${escapeHtml(bodyVal)}</textarea>
              </div>
              <div class="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400 leading-none">}</div>
            </div>
          `;
      }).join("");
      const elseRows = Math.max(2, Math.min(6, (cfg.elseBody || "").split("\n").length));
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="relative px-2.5 py-1.5 bg-rose-50/90 dark:bg-rose-950/60 border-b border-rose-200/80 dark:border-rose-800/70 flex items-center ${cfg.mode === "if-else-if" ? "justify-between gap-1.5" : "justify-center"} shrink-0 select-none">
                <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.cycleCppIfMode('${n.id}')"
                  title="Alternar modo: IF → IF / ELSE → IF / ELSE IF"
                  class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-100 dark:bg-rose-900/80 text-rose-700 dark:text-rose-200 hover:opacity-85 transition shrink-0">
                  ${modeLabel}
                </button>
                ${cfg.mode === "if-else-if" ? `
                  <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.addCppIfElseIf('${n.id}')"
                    title="Adicionar ramo else if"
                    class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-200 hover:opacity-85 shrink-0">
                    + else if
                  </button>
                ` : ""}
              </div>
              <div class="flex-1 min-h-0 p-2 flex flex-col gap-1.5 overflow-auto">
                ${condRows}
                ${cfg.mode !== "if" ? `
                  <div class="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-1.5 space-y-1" onpointerdown="event.stopPropagation()">
                    <div class="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400 leading-none">else {</div>
                    <div class="relative flex flex-col">
                      <textarea rows="${elseRows}" data-cpp-node-editor="${n.id}-else" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                        onwheel="event.stopPropagation()"
                        oninput="BoardEditor.onCppIfElseBodyInput('${n.id}', this.value)"
                        onkeydown="BoardEditor.onCppSnippetKeyDown(event, this)"
                        placeholder="  // código do else..."
                        class="w-full resize-none px-2 py-1 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 font-mono text-[11px] leading-snug text-slate-900 dark:text-slate-100 focus:outline-none focus:border-rose-400">${escapeHtml(cfg.elseBody)}</textarea>
                    </div>
                    <div class="font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400 leading-none">}</div>
                  </div>
                ` : ""}
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppIfPortsHTML(n)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-switch") {
      const cfg = this.getCppSwitchConfig(n);
      const caseRows = cfg.cases.map((cs, idx) => {
        const bodyVal = cs.body || "";
        const bodyRows = Math.max(2, Math.min(6, bodyVal.split("\n").length));
        return `
            <div class="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-1.5 space-y-1" onpointerdown="event.stopPropagation()">
              <div class="flex items-center gap-1 font-mono text-[11px]">
                <span class="text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">case</span>
                <input type="text" value="${escapeHtml(cs.value)}"
                  oninput="BoardEditor.onCppSwitchCaseValInput('${n.id}', ${idx}, this.value)"
                  onkeydown="event.stopPropagation()"
                  placeholder="1"
                  class="w-16 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500" />
                <span class="text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">: {</span>
                ${cfg.cases.length > 1 ? `
                  <button type="button" onclick="BoardEditor.removeCppSwitchCase('${n.id}', ${idx})" title="Remover case"
                    class="ml-auto text-slate-400 hover:text-rose-500 text-xs px-1">×</button>
                ` : ""}
              </div>
              <div class="relative flex flex-col">
                <textarea rows="${bodyRows}" data-cpp-node-editor="${n.id}-sw-${idx}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                  onwheel="event.stopPropagation()"
                  oninput="BoardEditor.onCppSwitchCaseBodyInput('${n.id}', ${idx}, this.value)"
                  onkeydown="BoardEditor.onCppSnippetKeyDown(event, this)"
                  placeholder="  // código aqui..."
                  class="w-full resize-none px-2 py-1 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 font-mono text-[11px] leading-snug text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-400">${escapeHtml(bodyVal)}</textarea>
              </div>
              <div class="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-none">}</div>
            </div>
          `;
      }).join("");
      const defRows = Math.max(2, Math.min(6, (cfg.defaultBody || "").split("\n").length));
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-2.5 py-1.5 bg-amber-50/90 dark:bg-amber-950/60 border-b border-amber-200/80 dark:border-amber-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
                <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppSwitchDefault('${n.id}')"
                  title="Alternar bloco default"
                  class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-100 dark:bg-amber-900/80 text-amber-800 dark:text-amber-200 hover:opacity-85 transition shrink-0">
                  ${cfg.hasDefault ? "SWITCH / DEFAULT" : "SWITCH"}
                </button>
                <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.addCppSwitchCase('${n.id}')"
                  title="Adicionar novo case"
                  class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-200 hover:opacity-85 shrink-0">
                  + case
                </button>
              </div>
              <div class="flex-1 min-h-0 p-2 flex flex-col gap-1.5 overflow-auto">
                <div class="flex items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
                  <span class="text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">switch (</span>
                  <input type="text" value="${escapeHtml(cfg.expr)}"
                    oninput="BoardEditor.onCppSwitchExprInput('${n.id}', this.value)"
                    onkeydown="event.stopPropagation()"
                    placeholder="a"
                    class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500" />
                  <span class="text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">) {</span>
                </div>
                ${caseRows}
                ${cfg.hasDefault ? `
                  <div class="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-1.5 space-y-1" onpointerdown="event.stopPropagation()">
                    <div class="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-none">default: {</div>
                    <div class="relative flex flex-col">
                      <textarea rows="${defRows}" data-cpp-node-editor="${n.id}-sw-def" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                        onwheel="event.stopPropagation()"
                        oninput="BoardEditor.onCppSwitchDefaultBodyInput('${n.id}', this.value)"
                        onkeydown="BoardEditor.onCppSnippetKeyDown(event, this)"
                        placeholder="  // código do default..."
                        class="w-full resize-none px-2 py-1 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 font-mono text-[11px] leading-snug text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-400">${escapeHtml(cfg.defaultBody)}</textarea>
                    </div>
                    <div class="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-none">}</div>
                  </div>
                ` : ""}
                <div class="font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-none">}</div>
              </div>
            </div>

            <div data-cpp-ports="${n.id}">
              ${this.buildCppSwitchPortsHTML(n)}
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while") {
      return this.renderCppLoopNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-loop-iter") {
      return this.renderCppLoopIterNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-loop-ret") {
      return this.renderCppLoopRetNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-random") {
      return this.renderCppRandomNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-cast") {
      return this.renderCppCastNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-delay") {
      return this.renderCppDelayNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-string") {
      return this.renderCppStringNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-vector") {
      return this.renderCppVectorNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-math") {
      return this.renderCppMathNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-ternary") {
      return this.renderCppTernaryNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-map") {
      return this.renderCppMapNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-set") {
      return this.renderCppSetNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-adapter") {
      return this.renderCppAdapterNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-plot") {
      return this.renderCppPlotNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-csv") {
      return this.renderCppCsvNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-group") {
      return this.renderCppGroupNodeHTML(n, isSel, handles, showHandles);
    }

    if (n.type === "cpp-stdin") {
      const rawStdin = String(n.text || "");
      const lineCount = rawStdin ? rawStdin.split(/\r?\n/).length : 0;
      const waitingStdin = this.hasActiveStdinSession?.() || false;
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-lime-300 dark:border-lime-700/80 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-lime-50/90 dark:bg-lime-950/60 border-b border-lime-200/80 dark:border-lime-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-lime-100 dark:bg-lime-900/80 text-lime-800 dark:text-lime-200">stdin</span>
                <span data-cpp-stdin-status="${n.id}" class="${waitingStdin ? "" : "hidden"} inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-sky-100 dark:bg-sky-900/70 text-sky-700 dark:text-sky-200 animate-pulse truncate">
                  Aguardando (Enter · Ctrl+Z)
                </span>
                <span data-cpp-stdin-count="${n.id}" class="text-[10px] font-mono text-lime-700/80 dark:text-lime-300/80 shrink-0">${lineCount} ${lineCount === 1 ? "linha" : "linhas"}</span>
              </div>
              <div class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden">
                <div class="relative flex-1 min-h-0 flex overflow-hidden rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-2.5 py-2">
                  <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                    onpointerdown="event.stopPropagation()"
                    onwheel="event.stopPropagation()"
                    oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                    onkeydown="BoardEditor.onCppStdinKeyDown(event, '${n.id}', this)"
                    placeholder="${escapeHtml(def.placeholder || "Linhas de entrada (cin / getline)...")}"
                    class="flex-1 min-w-0 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
                </div>
              </div>
            </div>

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }

    if (n.type === "cpp") {
      const lang = n.cppLang === "c" ? "c" : "cpp";
      const out = n.cppOutput || null;
      const outOpen = !!(out && n.cppOutputOpen);
      const drawerDef = outOpen ? this.getSavedCppOutputSize("paperdash-lousa-cpp-drawer-size", 300, Math.max(180, n.h)) : null;
      const outW = outOpen ? (n.cppOutputWidth || drawerDef.w) : 300;
      const outH = outOpen ? (n.cppOutputHeight || drawerDef.h) : Math.max(180, n.h);
      const incOpen = !!n.cppIncludesOpen;
      const includesVal = this.getEffectiveCppIncludes(n, lang);
      const isRunning = !!(this._runningCppNodes && this._runningCppNodes[n.id]);
      const timing = out ? this.formatCppTimings(out.compileMs, out.runMs, out.calcMs) : "";
      return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
            class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-md flex flex-col">
            <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
              <div class="px-3 py-1.5 bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 shrink-0 select-none">
                <div class="flex items-center gap-1.5 min-w-0">
                  <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppNodeLang('${n.id}')"
                    title="Alternar C++ / C"
                    class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-brand-100 dark:bg-brand-950/70 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800">
                    ${lang === "c" ? "C" : "C++"}
                  </button>
                  ${timing ? `<span class="text-[10px] font-mono text-slate-400 truncate">${escapeHtml(timing)}</span>` : `<span class="text-[10px] text-slate-400 truncate">Ctrl+Enter</span>`}
                </div>
                <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.runCppNode('${n.id}')" ${isRunning ? "disabled" : ""}
                  title="${isRunning ? "Executando..." : "Executar (Ctrl+Enter)"}" aria-label="${isRunning ? "Executando..." : "Executar código"}"
                  style="background:#059669; color:#ffffff;"
                  class="inline-flex items-center justify-center w-7 h-7 rounded-lg hover:opacity-90 disabled:opacity-75 transition shrink-0">
                  ${isRunning
          ? `<svg class="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"></circle><path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>`
          : `<svg class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>`}
                </button>
              </div>
              <div class="flex-1 min-h-0 p-2 flex overflow-hidden">
                <div data-cpp-fold-gutter="${n.id}"
                  style="${n.cppLineNumbers === true ? "margin-right:3px;" : ""}"
                  class="${n.cppLineNumbers === true ? "w-3 pr-1.5 border-r border-slate-200/80 dark:border-slate-700/70" : "w-4"} shrink-0 overflow-hidden select-none font-mono text-xs leading-relaxed text-slate-400">${this.buildCppFoldGutterHTML(n)}</div>
                <textarea data-cpp-node-editor="${n.id}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                  onpointerdown="event.stopPropagation()"
                  onwheel="event.stopPropagation()"
                  onscroll="BoardEditor.syncCppFoldGutterScroll('${n.id}', this.scrollTop)"
                  oninput="BoardEditor.onCppNodeInput('${n.id}', this.value)"
                  onkeydown="BoardEditor.onCppNodeKeyDown(event, '${n.id}', this)"
                  placeholder="${escapeHtml(def.placeholder || "Código C/C++...")}"
                  class="flex-1 min-w-0 min-h-0 w-full h-full resize-none bg-transparent border-0 outline-none font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-100">${escapeHtml(n.text || "")}</textarea>
              </div>
            </div>

            ${!incOpen ? `
              <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppNodeIncludes('${n.id}')"
                title="Editar includes automáticos"
                style="right:100%; top:7px; margin-right:-4px; z-index:1; border-radius:9999px 0 0 9999px; padding:6px 14px 6px 10px; background:linear-gradient(135deg,#6366f1,#4f46e5); color:#ffffff; border:1px solid rgba(255,255,255,0.22); border-right:0; box-shadow:0 4px 12px rgba(15,23,42,0.16);"
                class="cpp-includes-tab absolute inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide select-none">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
                <span>Includes</span>
              </button>
            ` : `
              <div onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
                style="right:100%; top:0; margin-right:8px; width:290px; height:${Math.max(190, n.h)}px; background:#0f172a; color:#f8fafc;"
                class="cpp-side-pop-left absolute z-30 rounded-2xl border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
                <div style="background:#020617;" class="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 select-none">
                  <span style="color:#a5b4fc;" class="text-[10px] font-bold uppercase tracking-wider truncate">Includes (${lang === "c" ? "C" : "C++"})</span>
                  <div class="flex items-center gap-1 shrink-0">
                    <button type="button" onclick="event.stopPropagation(); BoardEditor.resetCppNodeIncludes('${n.id}')"
                      title="Restaurar includes padrão"
                      class="px-1.5 py-0.5 rounded-md text-[10px] font-medium text-slate-400 hover:text-white hover:bg-slate-800 transition">Padrão</button>
                    <button type="button" onclick="event.stopPropagation(); BoardEditor.toggleCppNodeIncludes('${n.id}')"
                      title="Recolher includes"
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition">
                      <span>Fechar</span>
                      <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                    </button>
                  </div>
                </div>
                <textarea spellcheck="false" autocomplete="off"
                  onpointerdown="event.stopPropagation()"
                  onwheel="event.stopPropagation()"
                  onkeydown="event.stopPropagation()"
                  oninput="BoardEditor.onCppIncludesInput('${n.id}', this.value)"
                  placeholder="#include <iostream>"
                  style="background:#0f172a; color:#e2e8f0;"
                  class="flex-1 min-h-0 w-full p-3 resize-none border-0 outline-none font-mono text-[11px] leading-relaxed">${escapeHtml(includesVal)}</textarea>
              </div>
            `}

            ${out ? `
              ${!outOpen ? `
                <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.toggleCppNodeOutput('${n.id}')"
                  title="Expandir saída do código"
                  style="left:100%; top:7px; margin-left:-4px; z-index:1; border-radius:0 9999px 9999px 0; padding:6px 10px 6px 14px; background:${out.ok ? "linear-gradient(135deg,#10b981,#059669)" : "linear-gradient(135deg,#f43f5e,#e11d48)"}; color:#ffffff; border:1px solid rgba(255,255,255,0.22); border-left:0; box-shadow:0 4px 12px rgba(15,23,42,0.16);"
                  class="cpp-output-tab absolute inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide select-none">
                  <span>Saída</span>
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                </button>
              ` : `
                <div data-cpp-drawer="${n.id}" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
                  oncontextmenu="event.preventDefault(); event.stopPropagation(); BoardEditor.openCppCodePopup('${n.id}', event.clientX, event.clientY)"
                  style="left:100%; top:0; margin-left:8px; width:${outW}px; height:${outH}px; min-width:200px; min-height:110px; background:#0f172a; color:#f8fafc;"
                  class="cpp-side-pop absolute z-30 rounded-2xl border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
                  <div style="background:#020617;" class="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 select-none">
                    <span style="color:${out.ok ? "#34d399" : "#fb7185"};" class="text-[10px] font-bold uppercase tracking-wider truncate">
                      ${out.ok ? "Saída (OK)" : "Erro"}
                    </span>
                    <div class="flex items-center gap-1 shrink-0">
                      ${out.stderr ? `
                        <button type="button" onclick="event.stopPropagation(); BoardEditor.copyCppNodeError('${n.id}', this)"
                          title="Copiar mensagem de erro"
                          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-rose-950/80 text-rose-200 hover:bg-rose-900 border border-rose-800/70 transition shrink-0">
                          Copiar erro
                        </button>
                      ` : ""}
                      <button type="button" onclick="event.stopPropagation(); BoardEditor.toggleCppNodeOutput('${n.id}')"
                        title="Recolher saída"
                        class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition shrink-0">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
                        <span>Fechar</span>
                      </button>
                    </div>
                  </div>
                  <div data-cpp-drawer-body="${n.id}"
                    style="flex:1 1 0%; min-height:0; min-width:0; padding:5px 5px 5px 5px; overflow-y:auto; overflow-x:auto; scrollbar-width:thin; scrollbar-color:rgba(148,163,184,0.55) transparent;"
                    class="font-mono text-[11px] leading-relaxed space-y-1.5">
                    ${this.buildCppDrawerBodyHTML(n, out)}
                  </div>
                  <div onpointerdown="BoardEditor.startResizeCppOutputDrawer(event, '${n.id}')" title="Arraste para redimensionar"
                    style="position:absolute; right:2px; bottom:2px; width:14px; height:14px; cursor:nwse-resize; display:flex; align-items:flex-end; justify-content:flex-end; color:#64748b; font-size:10px; line-height:1; user-select:none;">◢</div>
                </div>
              `}
            ` : ""}

            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
    }
    return "";
  }
});
