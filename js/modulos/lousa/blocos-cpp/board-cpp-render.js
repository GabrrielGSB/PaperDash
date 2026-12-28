// PaperDash BoardEditor - board-cpp-render.js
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
  },

  syncCppPortConnectionDots() {
    if (!this.board) return;
    const pins = document.querySelectorAll("#board-nodes [data-node-id] [data-cpp-port]");
    if (!pins.length) return;
    const nodeMap = new Map(this.board.nodes.map(n => [n.id, n]));
    const anchorsCache = new Map();
    const getAnchors = (node) => {
      if (!anchorsCache.has(node.id)) anchorsCache.set(node.id, this.getNodeAnchors(node));
      return anchorsCache.get(node.id);
    };

    pins.forEach(pin => {
      const nodeEl = pin.closest("[data-node-id]");
      const nodeId = nodeEl?.dataset.nodeId;
      const portId = pin.getAttribute("data-cpp-port");
      const dot = pin.querySelector(".cpp-port-dot");
      if (!nodeId || !portId || !dot) return;
      const node = nodeMap.get(nodeId);
      if (!node) return;

      const anchors = getAnchors(node);
      const anchor = anchors.find(a => a.portId === portId);
      const matchBind = (bind) => {
        if (!bind || bind.nodeId !== nodeId) return false;
        if (bind.portId) return bind.portId === portId;
        return anchor ? Math.hypot((bind.rx ?? 0) - anchor.rx, (bind.ry ?? 0) - anchor.ry) < 0.08 : false;
      };

      let connectedArrow = null;
      let isStart = false;
      for (const arr of this.board.arrows) {
        if (matchBind(arr.startBind)) { connectedArrow = arr; isStart = true; break; }
        if (matchBind(arr.endBind)) { connectedArrow = arr; isStart = false; break; }
      }

      if (!connectedArrow) {
        pin.classList.remove("is-connected");
        dot.style.removeProperty("--cpp-port-angle");
        return;
      }

      let x0 = isStart ? connectedArrow.x1 : connectedArrow.x2;
      let y0 = isStart ? connectedArrow.y1 : connectedArrow.y2;
      let tx = isStart ? connectedArrow.x2 : connectedArrow.x1;
      let ty = isStart ? connectedArrow.y2 : connectedArrow.y1;
      if (connectedArrow.style === "elbow") {
        const pts = this.getElbowPoints(connectedArrow);
        if (pts.length >= 2) {
          if (isStart) {
            x0 = pts[0][0]; y0 = pts[0][1];
            const nxt = pts.slice(1).find(p => Math.hypot(p[0] - x0, p[1] - y0) > 0.5) || pts[1];
            tx = nxt[0]; ty = nxt[1];
          } else {
            x0 = pts[pts.length - 1][0]; y0 = pts[pts.length - 1][1];
            const prev = pts.slice(0, -1).reverse().find(p => Math.hypot(p[0] - x0, p[1] - y0) > 0.5) || pts[pts.length - 2];
            tx = prev[0]; ty = prev[1];
          }
        }
      } else if (connectedArrow.style === "curved") {
        const cg = this.getCurveGeometry(connectedArrow);
        if (cg?.samples?.length >= 2) {
          const pts = cg.samples;
          if (isStart) {
            x0 = pts[0][0]; y0 = pts[0][1];
            const nxt = pts.slice(1).find(p => Math.hypot(p[0] - x0, p[1] - y0) > 0.5) || pts[1];
            tx = nxt[0]; ty = nxt[1];
          } else {
            x0 = pts[pts.length - 1][0]; y0 = pts[pts.length - 1][1];
            const prev = pts.slice(0, -1).reverse().find(p => Math.hypot(p[0] - x0, p[1] - y0) > 0.5) || pts[pts.length - 2];
            tx = prev[0]; ty = prev[1];
          }
        } else if (cg && Number.isFinite(cg.cx) && Number.isFinite(cg.cy)) {
          tx = cg.cx;
          ty = cg.cy;
        }
      } else if (Array.isArray(connectedArrow.waypoints) && connectedArrow.waypoints.length) {
        const wp = isStart ? connectedArrow.waypoints[0] : connectedArrow.waypoints[connectedArrow.waypoints.length - 1];
        if (wp && Number.isFinite(wp.x) && Number.isFinite(wp.y)) { tx = wp.x; ty = wp.y; }
      } else if (connectedArrow.curvePoint && Number.isFinite(connectedArrow.curvePoint.x)) {
        tx = connectedArrow.curvePoint.x;
        ty = connectedArrow.curvePoint.y;
      }
      const dx = tx - x0;
      const dy = ty - y0;
      const deg = (Math.hypot(dx, dy) > 0.5) ? (Math.atan2(dy, dx) * 180 / Math.PI) : (anchor?.kind === "in" ? 180 : 0);
      pin.classList.add("is-connected");
      dot.style.setProperty("--cpp-port-angle", `${(deg + 45).toFixed(1)}deg`);
    });
  },

  buildCppFuncPortsHTML(node, sig) {
    const anchors = this.getCppFuncAnchors(node);
    return anchors.map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada: ${a.type} ${a.label}` : `Saída: ${a.label} (${a.type})`;
      const showLabel = isIn || a.label !== "return";
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${showLabel ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  updateCppFuncNodePortsDOM(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-func");
    if (!node) return;
    const sig = this.parseCppFunctionSignature(node.text || "");
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppFuncPortsHTML(node, sig);
    const badgeEl = document.querySelector(`[data-cpp-sig-badge="${nodeId}"]`);
    if (badgeEl) {
      badgeEl.textContent = sig.valid
        ? `fn ${sig.name} • ${sig.inputs.length} in → ${sig.outputs.length} out`
        : "assinatura incompleta";
    }
    if (this.syncBoundArrows()) {
      this.renderSvgLayer();
    }
  },

  buildCppMatrixPortsHTML(node) {
    return this.getCppMatrixAnchors(node).map(a => `
      <div data-cpp-port="${a.portId}" title="Saída da matriz"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-out">
        <span class="cpp-port-dot"></span>
      </div>
    `).join("");
  },

  setCppMatrixSize(nodeId, rows, cols) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    const prev = this.getCppMatrixData(node);
    const nr = Math.max(1, Math.min(8, parseInt(rows, 10) || prev.rows));
    const nc = Math.max(1, Math.min(8, parseInt(cols, 10) || prev.cols));
    const nextVals = [];
    for (let r = 0; r < nr; r++) {
      const row = [];
      for (let c = 0; c < nc; c++) {
        const val = prev.values[r]?.[c];
        row.push(val !== undefined ? val : "0");
      }
      nextVals.push(row);
    }
    this.pushHistory();
    node.matRows = nr;
    node.matCols = nc;
    node.matValues = nextVals;
    const minW = Math.max(220, nc * 54 + 32);
    const minH = Math.max(150, nr * 36 + 68);
    if ((node.w || 260) < minW) node.w = minW;
    if ((node.h || 200) < minH) node.h = minH;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  toggleCppMatrixType(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    this.pushHistory();
    node.matType = node.matType === "double" ? "int" : "double";
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppMatrixCellInput(nodeId, rIdx, cIdx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    const mat = this.getCppMatrixData(node);
    mat.values[rIdx][cIdx] = val;
    node.matRows = mat.rows;
    node.matCols = mat.cols;
    node.matType = mat.elemType;
    node.matValues = mat.values;
    if (/\./.test(val) && node.matType !== "double") {
      node.matType = "double";
    }
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppMatrixCellKeyDown(e, nodeId, rIdx, cIdx) {
    e.stopPropagation();
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-matrix");
    if (!node) return;
    const mat = this.getCppMatrixData(node);
    let nr = rIdx, nc = cIdx;
    if (e.key === "ArrowRight") nc++;
    else if (e.key === "ArrowLeft") nc--;
    else if (e.key === "ArrowDown" || e.key === "Enter") nr++;
    else if (e.key === "ArrowUp") nr--;
    else return;
    if (nr >= 0 && nr < mat.rows && nc >= 0 && nc < mat.cols) {
      e.preventDefault();
      document.querySelector(`[data-cpp-mat-cell="${nodeId}:${nr}:${nc}"]`)?.focus();
    }
  },

  buildCppIfPortsHTML(node) {
    return this.getCppIfAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Variável: ${a.label}` : "Saída booleana (true / false)";
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  cycleCppIfMode(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    this.pushHistory();
    const cur = node.ifMode || "if";
    node.ifMode = cur === "if" ? "if-else" : (cur === "if-else" ? "if-else-if" : "if");
    if (node.ifMode === "if-else-if") {
      if (!Array.isArray(node.ifConditions) || !node.ifConditions.length) node.ifConditions = ["a > 0", "a == 0"];
      else if (node.ifConditions.length < 2) node.ifConditions.push("a == 0");
      if ((node.h || 155) < 190) node.h = 190;
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  addCppIfElseIf(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    this.pushHistory();
    if (!Array.isArray(node.ifConditions)) node.ifConditions = ["a > 0"];
    if (!Array.isArray(node.ifBodies)) node.ifBodies = [""];
    node.ifConditions.push("a < 0");
    node.ifBodies.push("");
    const minH = Math.max(210, node.ifConditions.length * 92 + 96);
    if ((node.h || 210) < minH) node.h = minH;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  removeCppIfElseIf(nodeId, idx) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node || !Array.isArray(node.ifConditions) || node.ifConditions.length <= 2) return;
    this.pushHistory();
    node.ifConditions.splice(idx, 1);
    if (Array.isArray(node.ifBodies)) node.ifBodies.splice(idx, 1);
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppIfCondInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    if (!Array.isArray(node.ifConditions)) node.ifConditions = ["a > 0"];
    node.ifConditions[idx] = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppIfPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppIfBodyInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    if (!Array.isArray(node.ifBodies)) node.ifBodies = [];
    node.ifBodies[idx] = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppIfElseBodyInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-if");
    if (!node) return;
    node.ifElseBody = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  buildCppSwitchPortsHTML(node) {
    return this.getCppSwitchAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Variável: ${a.label}` : "Saída do switch";
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  toggleCppSwitchDefault(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    this.pushHistory();
    node.switchHasDefault = node.switchHasDefault === false;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  addCppSwitchCase(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    this.pushHistory();
    const cfg = this.getCppSwitchConfig(node);
    node.switchCases = [...cfg.cases, { value: String(cfg.cases.length + 1), body: "" }];
    const minH = Math.max(240, node.switchCases.length * 88 + (cfg.hasDefault ? 95 : 70));
    if ((node.h || 240) < minH) node.h = minH;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  removeCppSwitchCase(nodeId, idx) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    const cfg = this.getCppSwitchConfig(node);
    if (cfg.cases.length <= 1) return;
    this.pushHistory();
    cfg.cases.splice(idx, 1);
    node.switchCases = cfg.cases;
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppSwitchExprInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    node.switchExpr = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppSwitchPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppSwitchCaseValInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    const cfg = this.getCppSwitchConfig(node);
    cfg.cases[idx].value = val;
    node.switchCases = cfg.cases;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppSwitchCaseBodyInput(nodeId, idx, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    const cfg = this.getCppSwitchConfig(node);
    cfg.cases[idx].body = val;
    node.switchCases = cfg.cases;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppSwitchDefaultBodyInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-switch");
    if (!node) return;
    node.switchDefaultBody = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  buildCppLoopPortsHTML(node) {
    const isFor = node.type === "cpp-for";
    const isDoWhile = node.type === "cpp-do-while";
    const showOutLabels = node.loopBodyMode === "blocks";
    return this.getCppLoopAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Variável / Entrada: ${a.label}` : `Saída ${a.label || (isFor ? "for" : (isDoWhile ? "do/while" : "while"))}`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${(isIn || showOutLabels) ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  renderCppLoopNodeHTML(n, isSel, handles, showHandles) {
    const isFor = n.type === "cpp-for";
    const isDoWhile = n.type === "cpp-do-while";
    const cfg = isFor ? this.getCppForConfig(n) : this.getCppWhileConfig(n);
    const bcfg = this.getCppLoopBlockConfig ? this.getCppLoopBlockConfig(n) : { bodyMode: "code", iterVar: "i", accumType: "vector<double>", hasInnerBody: false };
    const isBlocks = bcfg.bodyMode === "blocks";
    const bodyRows = Math.max(2, Math.min(8, cfg.body.split("\n").length));
    const accent = isFor
      ? {
        border: "border-cyan-300 dark:border-cyan-700/80",
        hdrBg: "bg-cyan-50/90 dark:bg-cyan-950/60 border-b border-cyan-200/80 dark:border-cyan-800/70",
        badge: "bg-cyan-100 dark:bg-cyan-900/80 text-cyan-800 dark:text-cyan-200",
        kw: "text-cyan-600 dark:text-cyan-400",
        focus: "focus:border-cyan-500",
        taFocus: "focus:border-cyan-400"
      }
      : (isDoWhile
        ? {
          border: "border-indigo-300 dark:border-indigo-700/80",
          hdrBg: "bg-indigo-50/90 dark:bg-indigo-950/60 border-b border-indigo-200/80 dark:border-indigo-800/70",
          badge: "bg-indigo-100 dark:bg-indigo-900/80 text-indigo-800 dark:text-indigo-200",
          kw: "text-indigo-600 dark:text-indigo-400",
          focus: "focus:border-indigo-500",
          taFocus: "focus:border-indigo-400"
        }
        : {
          border: "border-violet-300 dark:border-violet-700/80",
          hdrBg: "bg-violet-50/90 dark:bg-violet-950/60 border-b border-violet-200/80 dark:border-violet-800/70",
          badge: "bg-violet-100 dark:bg-violet-900/80 text-violet-800 dark:text-violet-200",
          kw: "text-violet-600 dark:text-violet-400",
          focus: "focus:border-violet-500",
          taFocus: "focus:border-violet-400"
        });
    const headerTop = isFor
      ? `
        <div class="flex flex-wrap items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">for (</span>
          <input type="text" value="${escapeHtml(cfg.init)}"
            oninput="BoardEditor.onCppForFieldInput('${n.id}', 'forInit', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="int i = 0"
            class="flex-1 min-w-[66px] px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">;</span>
          <input type="text" value="${escapeHtml(cfg.cond)}"
            oninput="BoardEditor.onCppForFieldInput('${n.id}', 'forCond', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="i < n"
            class="flex-1 min-w-[52px] px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">;</span>
          <input type="text" value="${escapeHtml(cfg.step)}"
            oninput="BoardEditor.onCppForFieldInput('${n.id}', 'forStep', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="i++"
            class="w-16 min-w-[44px] px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">) {</span>
        </div>`
      : (isDoWhile
        ? `<div class="font-mono text-[10px] font-bold ${accent.kw} leading-none">do {</div>`
        : `
          <div class="flex items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
            <span class="text-[10px] font-bold ${accent.kw} shrink-0">while (</span>
            <input type="text" value="${escapeHtml(cfg.cond)}"
              oninput="BoardEditor.onCppWhileCondInput('${n.id}', this.value)"
              onkeydown="event.stopPropagation()"
              placeholder="a > 0"
              class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
            <span class="text-[10px] font-bold ${accent.kw} shrink-0">) {</span>
          </div>`);
    const footerLine = isDoWhile
      ? `
        <div class="flex items-center gap-1 font-mono text-[11px]" onpointerdown="event.stopPropagation()">
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">} while (</span>
          <input type="text" value="${escapeHtml(cfg.cond)}"
            oninput="BoardEditor.onCppWhileCondInput('${n.id}', this.value)"
            onkeydown="event.stopPropagation()"
            placeholder="a > 0"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded font-mono text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none ${accent.focus}" />
          <span class="text-[10px] font-bold ${accent.kw} shrink-0">);</span>
        </div>`
      : `<div class="font-mono text-[10px] font-bold ${accent.kw} leading-none">}</div>`;
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border ${accent.border} shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 ${accent.hdrBg} flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${accent.badge}">
              ${isFor ? "FOR" : (isDoWhile ? "DO / WHILE" : "WHILE")}
            </span>
            <div class="inline-flex rounded-md overflow-hidden border border-slate-200 dark:border-slate-700" onpointerdown="event.stopPropagation()">
              <button type="button" onclick="event.stopPropagation(); BoardEditor.setCppLoopBodyMode('${n.id}', 'code')"
                style="${!isBlocks ? 'background:#0f172a; color:#ffffff;' : 'background:transparent; color:#64748b;'}"
                class="px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer">Código</button>
              <button type="button" onclick="event.stopPropagation(); BoardEditor.setCppLoopBodyMode('${n.id}', 'blocks')"
                style="${isBlocks ? 'background:#0891b2; color:#ffffff;' : 'background:transparent; color:#64748b;'}"
                class="px-1.5 py-0.5 text-[9.5px] font-bold cursor-pointer">Blocos</button>
            </div>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col overflow-auto">
            <div class="rounded-lg bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 p-1.5 space-y-1 flex-1 min-h-0 flex flex-col" onpointerdown="event.stopPropagation()">
              ${headerTop}
              ${isBlocks ? `
                <div class="flex-1 min-h-0 flex flex-col justify-between gap-1.5 py-1">
                  <div class="flex items-center justify-between gap-1.5 text-[10.5px] font-mono">
                    <span class="text-slate-500 dark:text-slate-400">Acumulador:</span>
                    <select onchange="BoardEditor.setCppLoopAccumType('${n.id}', this.value)" onkeydown="event.stopPropagation()"
                      class="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 text-[10.5px] font-mono">
                      ${(this.CPP_LOOP_ACCUM_TYPES || []).map(t => `<option value="${t.value}" ${bcfg.accumType === t.value ? "selected" : ""}>${escapeHtml(t.label)}</option>`).join("")}
                    </select>
                  </div>
                  <div class="flex items-center justify-between gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    <span>iter: <strong class="${accent.kw}">${escapeHtml(bcfg.iterVar)}</strong>${bcfg.hasInnerBody ? ` • ${(n.innerNodes || []).length} nós` : ""}</span>
                    <button type="button" onclick="event.stopPropagation(); BoardEditor.enterCppLoopBody('${n.id}')"
                      style="background:#4f46e5; color:#ffffff;"
                      class="px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer hover:opacity-90">
                      Editar Corpo
                    </button>
                  </div>
                </div>
              ` : `
                <div class="relative flex-1 min-h-0 flex flex-col">
                  <textarea rows="${bodyRows}" data-cpp-node-editor="${n.id}-${isFor ? "for" : (isDoWhile ? "do-while" : "while")}" data-typing-rise="1" data-typing-cpp="1" spellcheck="false" autocomplete="off"
                    onwheel="event.stopPropagation()"
                    oninput="BoardEditor.onCppLoopBodyInput('${n.id}', '${isFor ? "forBody" : "whileBody"}', this.value)"
                    onkeydown="BoardEditor.onCppSnippetKeyDown(event, this)"
                    placeholder="  // código aqui..."
                    class="w-full flex-1 min-h-[54px] resize-none px-2 py-1 rounded bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 font-mono text-[11px] leading-snug text-slate-900 dark:text-slate-100 focus:outline-none ${accent.taFocus}">${escapeHtml(cfg.body)}</textarea>
                </div>
              `}
              ${footerLine}
            </div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppLoopPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppForFieldInput(nodeId, field, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-for");
    if (!node) return;
    node[field] = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppLoopPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppWhileCondInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    node.whileCond = val;
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppLoopPortsHTML(node);
    if (this.syncBoundArrows()) this.renderSvgLayer();
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  onCppLoopBodyInput(nodeId, field, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && (n.type === "cpp-for" || n.type === "cpp-while" || n.type === "cpp-do-while"));
    if (!node) return;
    node[field] = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  buildCppRandomPortsHTML(node) {
    return this.getCppRandomAnchors(node).map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      return `
        <div data-cpp-port="${a.portId}" title="Saída (${escapeHtml(a.type)})"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out">
          <span class="cpp-port-dot"></span>
        </div>
      `;
    }).join("");
  },

  renderCppRandomNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppRandomConfig(n);
    const modeBtns = [
      { id: "scalar", label: "Valor" },
      { id: "vector", label: "Vector" },
      { id: "matrix", label: "Matriz" }
    ].map(m => `
      <button type="button" onclick="BoardEditor.onCppRandomFieldChange('${n.id}', 'randShape', '${m.id}', true)"
        class="flex-1 py-0.5 rounded text-[10px] font-semibold transition ${cfg.shapeMode === m.id ? "bg-fuchsia-600 text-white" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"}">${m.label}</button>
    `).join("");
    const dimInputs = cfg.shapeMode === "vector"
      ? `
        <div class="flex items-center gap-1.5 text-[11px] font-mono">
          <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">tam</span>
          <input type="number" min="1" max="100000" value="${cfg.size}"
            oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randSize', this.value)"
            onkeydown="event.stopPropagation()"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
        </div>`
      : (cfg.shapeMode === "matrix"
        ? `
          <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
            <label class="flex items-center gap-1 min-w-0">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">L</span>
              <input type="number" min="1" max="1000" value="${cfg.rows}"
                oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randRows', this.value)"
                onkeydown="event.stopPropagation()"
                class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
            </label>
            <label class="flex items-center gap-1 min-w-0">
              <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">C</span>
              <input type="number" min="1" max="1000" value="${cfg.cols}"
                oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randCols', this.value)"
                onkeydown="event.stopPropagation()"
                class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
            </label>
          </div>`
        : "");
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-fuchsia-300 dark:border-fuchsia-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-fuchsia-50/90 dark:bg-fuchsia-950/60 border-b border-fuchsia-200/80 dark:border-fuchsia-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-fuchsia-100 dark:bg-fuchsia-900/80 text-fuchsia-700 dark:text-fuchsia-200">Aleatório</span>
            <div class="flex items-center gap-1" onpointerdown="event.stopPropagation()">
              <button type="button" onclick="BoardEditor.onCppRandomFieldChange('${n.id}', 'randType', '${cfg.valType === "int" ? "double" : "int"}', true)"
                title="Alternar entre int e double"
                class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-white dark:bg-slate-800 border border-fuchsia-200 dark:border-fuchsia-700 text-fuchsia-700 dark:text-fuchsia-200 hover:opacity-85">${cfg.valType}</button>
              <button type="button" onclick="BoardEditor.rerollCppRandomPreview('${n.id}')"
                title="Sortear nova prévia"
                class="px-1 py-0.5 rounded text-[11px] hover:bg-fuchsia-100 dark:hover:bg-fuchsia-900/60">🎲</button>
            </div>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-center gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <div class="flex items-center gap-1">${modeBtns}</div>
            <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
              <label class="flex items-center gap-1 min-w-0">
                <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">min</span>
                <input type="text" value="${escapeHtml(cfg.min)}"
                  oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randMin', this.value)"
                  onkeydown="event.stopPropagation()"
                  placeholder="1"
                  class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
              </label>
              <label class="flex items-center gap-1 min-w-0">
                <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">max</span>
                <input type="text" value="${escapeHtml(cfg.max)}"
                  oninput="BoardEditor.onCppRandomFieldChange('${n.id}', 'randMax', this.value)"
                  onkeydown="event.stopPropagation()"
                  placeholder="100"
                  class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-fuchsia-500" />
              </label>
            </div>
            ${dimInputs}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppRandomPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppRandomFieldChange(nodeId, field, val, rerender = false) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-random");
    if (!node) return;
    if (rerender) this.pushHistory();
    node[field] = val;
    this.scheduleSave();
    if (rerender) this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  rerollCppRandomPreview(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-random");
    if (!node) return;
    this.evaluateCppRandomPreview(node, true);
    this.refreshCppFlowOutputs(true);
  },

  buildCppCastPortsHTML(node) {
    return this.getCppCastAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? "Valor de entrada" : `Saída (${a.type})`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  renderCppCastNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppCastConfig(n);
    const types = ["int", "double", "string", "bool"];
    const btns = types.map(t => `
      <button type="button" onclick="BoardEditor.setCppCastType('${n.id}', '${t}')"
        class="py-1 rounded text-[11px] font-mono font-bold transition ${cfg.targetType === t ? "bg-blue-600 text-white shadow-sm" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"}">${t}</button>
    `).join("");
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-blue-50/90 dark:bg-blue-950/60 border-b border-blue-200/80 dark:border-blue-800/70 flex items-center justify-center gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-blue-100 dark:bg-blue-900/80 text-blue-700 dark:text-blue-200">Cast</span>
            <span class="text-[11px] font-mono font-bold text-blue-700 dark:text-blue-200">→ ${cfg.targetType}</span>
          </div>
          <div class="flex-1 min-h-0 p-2 flex items-center justify-center" onpointerdown="event.stopPropagation()">
            <div class="w-full grid grid-cols-2 gap-1.5">${btns}</div>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppCastPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  setCppCastType(nodeId, nextType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-cast");
    if (!node || node.castType === nextType) return;
    this.pushHistory();
    node.castType = nextType;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  buildCppDelayPortsHTML(node) {
    return this.getCppDelayAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? "Sinal de entrada" : "Sinal atrasado";
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  renderCppDelayNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppDelayConfig(n);
    const unitLabel = cfg.unit === "us" ? "µs" : cfg.unit;
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:18px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:17px;" class="w-full h-full flex flex-col items-center justify-center px-3 py-2 overflow-hidden bg-white dark:bg-slate-900">
          <div class="flex flex-col items-center shrink-0 select-none">
            <span style="position:relative; z-index:3;"
              class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-700 dark:text-emerald-200">
              ATRASO
            </span>
            <div style="position:relative; z-index:1; margin-top:-2px; width:26px; height:24px; border-radius:0 0 10px 10px; display:flex; align-items:center; justify-content:center;"
              class="bg-slate-50 dark:bg-slate-800 border border-t-0 border-emerald-200 dark:border-emerald-700 text-emerald-600 dark:text-emerald-300 shadow-sm">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <circle cx="12" cy="13" r="7.5"/>
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 9.5V13l2.2 1.5M9.5 3h5M12 3v2.5"/>
              </svg>
            </div>
          </div>
          <div class="w-full flex flex-col items-center justify-center min-h-0" style="margin-top:4px;" onpointerdown="event.stopPropagation()">
            <input type="text" inputmode="decimal" value="${cfg.val}"
              oninput="BoardEditor.onCppDelayValueInput('${n.id}', this.value)"
              onkeydown="event.stopPropagation()"
              style="position:relative; z-index:3; border-radius:12px; text-align:center;"
              class="w-full px-3 py-1 bg-slate-50 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-mono text-xs font-bold text-center focus:outline-none focus:border-emerald-500 shadow-sm" />
            <button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.cycleCppDelayUnit('${n.id}')"
              title="Alternar unidade: ms → s → µs"
              style="position:relative; z-index:1; margin-top:-5px; min-width:54px; padding:7px 14px 4px; border-radius:0 0 9999px 9999px;"
              class="text-[11px] font-mono font-bold bg-violet-50 dark:bg-violet-950/70 border border-t-0 border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-200 hover:opacity-85 cursor-pointer shadow-sm">
              ${unitLabel}
            </button>
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppDelayPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppDelayValueInput(nodeId, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-delay");
    if (!node) return;
    node.delayValue = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  cycleCppDelayUnit(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-delay");
    if (!node) return;
    this.pushHistory();
    const cur = node.delayUnit || "ms";
    node.delayUnit = cur === "ms" ? "s" : (cur === "s" ? "us" : "ms");
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  buildCppStringPortsHTML(node) {
    return this.getCppStringAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada: ${a.label}` : `Saída (${a.type})`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  renderCppStringNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppStringConfig(n);
    const opMeta = [
      ["concat", "Concatenar (A + B)"],
      ["length", "Tamanho (size)"],
      ["substr", "Substring (pos, len)"],
      ["find", "Buscar (find)"],
      ["replace", "Substituir (replace)"],
      ["upper", "Maiúsculas (UPPER)"],
      ["lower", "Minúsculas (lower)"],
      ["trim", "Remover espaços (trim)"],
      ["reverse", "Inverter (reverse)"],
      ["contains", "Contém (contains)"],
      ["split", "Dividir (split)"],
      ["at", "Caractere [idx]"]
    ];
    const optionsHtml = opMeta.map(([v, lbl]) =>
      `<option value="${v}" ${cfg.op === v ? "selected" : ""}>${escapeHtml(lbl)}</option>`
    ).join("");
    let paramsHtml = "";
    if (cfg.op === "substr") {
      paramsHtml = `
        <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
          <label class="flex items-center gap-1 min-w-0">
            <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">pos</span>
            <input type="text" value="${escapeHtml(cfg.arg1)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg1', this.value)" onkeydown="event.stopPropagation()" placeholder="0"
              class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
          </label>
          <label class="flex items-center gap-1 min-w-0">
            <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">len</span>
            <input type="text" value="${escapeHtml(cfg.arg2)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg2', this.value)" onkeydown="event.stopPropagation()" placeholder="fim"
              class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
          </label>
        </div>`;
    } else if (cfg.op === "replace") {
      paramsHtml = `
        <div class="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
          <input type="text" value="${escapeHtml(cfg.arg1)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg1', this.value)" onkeydown="event.stopPropagation()" placeholder="de"
            class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
          <input type="text" value="${escapeHtml(cfg.arg2)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg2', this.value)" onkeydown="event.stopPropagation()" placeholder="para"
            class="w-full min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
        </div>`;
    } else if (cfg.op === "find" || cfg.op === "contains" || cfg.op === "split" || cfg.op === "at") {
      const ph = cfg.op === "at" ? "índice (ex: 0)" : (cfg.op === "split" ? "separador (ex: ,)" : "texto para buscar");
      const lbl = cfg.op === "at" ? "idx" : (cfg.op === "split" ? "sep" : "busca");
      paramsHtml = `
        <label class="flex items-center gap-1.5 text-[11px] font-mono min-w-0">
          <span class="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">${lbl}</span>
          <input type="text" value="${escapeHtml(cfg.arg1)}" oninput="BoardEditor.onCppStringFieldInput('${n.id}', 'strArg1', this.value)" onkeydown="event.stopPropagation()" placeholder="${ph}"
            class="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500" />
        </label>`;
    }
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-pink-300 dark:border-pink-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-pink-50/90 dark:bg-pink-950/60 border-b border-pink-200/80 dark:border-pink-800/70 flex items-center justify-center shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-pink-100 dark:bg-pink-900/80 text-pink-700 dark:text-pink-200">String / Texto</span>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col justify-center gap-1.5 overflow-auto" onpointerdown="event.stopPropagation()">
            <select onchange="BoardEditor.onCppStringOpChange('${n.id}', this.value)" onkeydown="event.stopPropagation()"
              class="w-full px-2 py-1 rounded-md font-mono text-[11px] font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-pink-500">
              ${optionsHtml}
            </select>
            ${paramsHtml}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppStringPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  onCppStringOpChange(nodeId, nextOp) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-string");
    if (!node) return;
    this.pushHistory();
    node.strOp = nextOp;
    if (nextOp === "substr") {
      if (node.strArg1 === undefined) node.strArg1 = "0";
      if (node.strArg2 === undefined) node.strArg2 = "5";
    } else if (nextOp === "split" && !node.strArg1) {
      node.strArg1 = ",";
    } else if (nextOp === "at" && !node.strArg1) {
      node.strArg1 = "0";
    }
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
  },

  onCppStringFieldInput(nodeId, field, val) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-string");
    if (!node) return;
    node[field] = val;
    this.scheduleSave();
    this.refreshCppFlowOutputs(true);
  },

  buildCppOpPortsHTML(node) {
    return this.getCppOpAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = isIn ? `Entrada ${a.label}` : `Saída (${a.label})`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"}">
          <span class="cpp-port-dot"></span>
          ${isIn ? `<span class="cpp-port-label">${escapeHtml(a.label)}</span>` : ""}
        </div>
      `;
    }).join("");
  },

  buildCppInputPortsHTML(node) {
    return this.getCppInputAnchors(node).map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      return `
        <div data-cpp-port="${a.portId}" title="Saída: ${escapeHtml(a.type)} ${escapeHtml(a.label)} = ${escapeHtml(a.value)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out cpp-port-pin-hover-label">
          <span class="cpp-port-dot"></span>
          <span class="cpp-port-label">${escapeHtml(a.value)}</span>
        </div>
      `;
    }).join("");
  },

  buildCppOutputPortsHTML(node) {
    return this.getCppOutputAnchors(node).map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      return `
        <div data-cpp-port="${a.portId}" title="Entrada de valor"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-in">
          <span class="cpp-port-dot"></span>
          <span class="cpp-port-label">in</span>
        </div>
      `;
    }).join("");
  },

  formatCppOutputTimestamp(d = new Date()) {
    const pad2 = (n) => String(n).padStart(2, "0");
    const pad3 = (n) => String(n).padStart(3, "0");
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad3(d.getMilliseconds())}`;
  },

  buildCppNumberedLinesHTML(entries, startIndex = 1, showLineNumbers = true, showTimestamps = false) {
    const rows = entries.map((entry, idx) => {
      const num = startIndex + idx;
      const contentHtml = entry.html !== undefined
        ? entry.html
        : `<span class="min-w-0 text-[11px] leading-snug ${entry.cls || "text-slate-700 dark:text-slate-200"} whitespace-pre-wrap break-words">${entry.text ? escapeHtml(entry.text) : "&nbsp;"}</span>`;
      const numCol = showLineNumbers
        ? `<span class="select-none text-right text-[10px] leading-snug text-slate-400/90 dark:text-slate-500 tabular-nums pr-2 border-r border-slate-200/80 dark:border-slate-700/70">${num}</span>`
        : "";
      const tsCol = showTimestamps
        ? `<span class="select-none text-[10px] leading-snug text-amber-600/80 dark:text-amber-400/80 tabular-nums pr-2 border-r border-slate-200/80 dark:border-slate-700/70 whitespace-nowrap">${escapeHtml(entry.ts || "--:--:--.---")}</span>`
        : "";
      return `${numCol}${tsCol}${contentHtml}`;
    }).join("");
    const colsStyle = `grid-template-columns:${[
      showLineNumbers ? "max-content" : "",
      showTimestamps ? "max-content" : "",
      "minmax(0, 1fr)"
    ].filter(Boolean).join(" ")}; column-gap:6px; row-gap:2px;`;
    return `<div class="w-full grid items-baseline font-mono" style="${colsStyle}">${rows}</div>`;
  },

  triggerCppCsvFilePick(nodeId) {
    const inp = document.getElementById(`cpp-csv-file-${nodeId}`);
    if (inp) {
      inp.value = "";
      inp.click();
    }
  },

  handleCppCsvFile(nodeId, file) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.pushHistory();
      node.text = String(reader.result || "");
      node.cppCsvFileName = file.name || "dados.csv";
      delete node.cppCsvGeneratedText;
      this.refreshCppFlowOutputs(true);
      this.scheduleSave();
      this.renderNodesAndSvg();
    };
    reader.readAsText(file, "utf-8");
  },

  handleCppCsvDrop(e, nodeId) {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer?.files?.[0];
    if (file) this.handleCppCsvFile(nodeId, file);
  },

  downloadCppCsv(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node) return;
    const cfg = this.getCppCsvConfig(node);
    const content = (cfg.enableExportInputs && node.cppCsvGeneratedText)
      ? node.cppCsvGeneratedText
      : String(node.text || "");
    if (!content) return;
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = cfg.fileName.endsWith(".csv") ? cfg.fileName : `${cfg.fileName}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  buildCppCsvPreviewHTML(node) {
    const cfg = this.getCppCsvConfig(node);
    if (node.cppFlowRun && !node.cppFlowRun.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((node.cppFlowRun.stderr || "Erro ao gerar CSV").trim())}</div>`;
    }
    const rawText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    if (!parsed.headers.length) {
      return `<div class="m-auto text-[11px] text-slate-400 italic text-center px-2">Clique em 📂 ou solte um .csv aqui</div>`;
    }
    const maxColsShow = Math.min(parsed.headers.length, 5);
    const maxRowsShow = Math.min(parsed.rawRows.length, 6);
    const ths = parsed.headers.slice(0, maxColsShow).map(h =>
      `<th class="px-1.5 py-0.5 text-left font-bold text-emerald-700 dark:text-emerald-300 border-b border-slate-200 dark:border-slate-700 truncate" style="max-width:72px;">${escapeHtml(h)}</th>`
    ).join("") + (parsed.headers.length > maxColsShow ? `<th class="px-1 py-0.5 text-slate-400 border-b border-slate-200 dark:border-slate-700">…</th>` : "");
    const trs = parsed.rawRows.slice(0, maxRowsShow).map(r => {
      const tds = Array.from({ length: maxColsShow }, (_, ci) =>
        `<td class="px-1.5 py-0.5 text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800/80 truncate" style="max-width:72px;">${escapeHtml(r[ci] ?? "")}</td>`
      ).join("") + (parsed.headers.length > maxColsShow ? `<td class="px-1 py-0.5 text-slate-400 border-b border-slate-100 dark:border-slate-800/80">…</td>` : "");
      return `<tr>${tds}</tr>`;
    }).join("");
    const moreRows = parsed.rawRows.length > maxRowsShow
      ? `<div class="text-[9.5px] text-slate-400 text-center pt-1">+${parsed.rawRows.length - maxRowsShow} linhas</div>`
      : "";
    return `
      <div class="w-full overflow-auto">
        <table class="w-full border-collapse font-mono text-[10px]">
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
        </table>
        ${moreRows}
      </div>
    `;
  },

  renderCppCsvNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppCsvConfig(n);
    const rawText = (cfg.enableExportInputs && n.cppCsvGeneratedText) ? n.cppCsvGeneratedText : String(n.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    const dimLabel = `${parsed.rawRows.length}×${parsed.headers.length}`;
    const anchors = this.getCppCsvAnchors(n);
    const portsHtml = anchors.map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      if (a.kind === "in") {
        return `
          <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
            onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
            style="top:${topPct}%;"
            class="cpp-port-pin cpp-port-pin-in">
            <span class="cpp-port-dot"></span>
            <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          </div>
        `;
      }
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out">
          <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          <span class="cpp-port-dot"></span>
        </div>
      `;
    }).join("");

    return `
      <div data-node-id="${n.id}"
        ondragover="event.preventDefault(); event.stopPropagation();"
        ondrop="BoardEditor.handleCppCsvDrop(event, '${n.id}')"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 shrink-0">CSV</span>
              <span class="text-[10.5px] font-mono font-semibold text-slate-700 dark:text-slate-200 truncate" title="${escapeHtml(cfg.fileName)}">${escapeHtml(cfg.fileName)}</span>
              ${cfg.enableExportInputs && n.cppCsvGeneratedText ? `<span class="px-1 py-0.2 rounded text-[9px] font-bold bg-sky-100 dark:bg-sky-900/70 text-sky-700 dark:text-sky-200 shrink-0">Gerado</span>` : ""}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80">${dimLabel}</span>
              <button type="button" title="Carregar arquivo .csv"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.triggerCppCsvFilePick('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">📂</button>
              <button type="button" title="Baixar CSV"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.downloadCppCsv('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">⬇</button>
            </div>
            <input id="cpp-csv-file-${n.id}" type="file" accept=".csv,.txt,text/csv" class="hidden"
              onchange="BoardEditor.handleCppCsvFile('${n.id}', this.files && this.files[0])" />
          </div>
          <div data-cpp-csv-preview="${n.id}" onwheel="event.stopPropagation()"
            class="flex-1 min-h-0 p-2 flex flex-col overflow-auto bg-slate-50/75 dark:bg-slate-950/40">
            ${this.buildCppCsvPreviewHTML(n)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  setCppPlotType(nodeId, plotType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    if (!["line", "bar", "scatter"].includes(plotType)) return;
    if (node.cppPlotType === plotType) return;
    this.pushHistory();
    node.cppPlotType = plotType;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  latexToUnicode(tex) {
    const map = {
      "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε", "\\varepsilon": "ε",
      "\\zeta": "ζ", "\\eta": "η", "\\theta": "θ", "\\vartheta": "θ", "\\iota": "ι", "\\kappa": "κ",
      "\\lambda": "λ", "\\mu": "μ", "\\nu": "ν", "\\xi": "ξ", "\\pi": "π", "\\rho": "ρ",
      "\\sigma": "σ", "\\tau": "τ", "\\upsilon": "υ", "\\phi": "φ", "\\varphi": "φ", "\\chi": "χ",
      "\\psi": "ψ", "\\omega": "ω",
      "\\Gamma": "Γ", "\\Delta": "Δ", "\\Theta": "Θ", "\\Lambda": "Λ", "\\Xi": "Ξ", "\\Pi": "Π",
      "\\Sigma": "Σ", "\\Phi": "Φ", "\\Psi": "Ψ", "\\Omega": "Ω",
      "\\infty": "∞", "\\pm": "±", "\\mp": "∓", "\\times": "×", "\\cdot": "·", "\\div": "÷",
      "\\leq": "≤", "\\le": "≤", "\\geq": "≥", "\\ge": "≥", "\\neq": "≠", "\\ne": "≠",
      "\\approx": "≈", "\\equiv": "≡", "\\degree": "°", "\\circ": "°", "\\sum": "∑", "\\prod": "∏",
      "\\int": "∫", "\\partial": "∂", "\\nabla": "∇", "\\rightarrow": "→", "\\to": "→", "\\leftarrow": "←"
    };
    const sup = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ" };
    const sub = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "i": "ᵢ", "j": "ⱼ", "k": "ₖ", "n": "ₙ", "m": "ₘ", "r": "ᵣ", "s": "ₛ", "t": "ₜ" };
    let s = String(tex || "");
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2");
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");
    s = s.replace(/\\[a-zA-Z]+/g, m => map[m] ?? m.slice(1));
    s = s.replace(/\^\{([^{}]+)\}/g, (_, g) => [...g].map(c => sup[c] || c).join(""));
    s = s.replace(/\^([A-Za-z0-9+\-])/g, (_, c) => sup[c] || ("^" + c));
    s = s.replace(/_\{([^{}]+)\}/g, (_, g) => [...g].map(c => sub[c] || c).join(""));
    s = s.replace(/_([A-Za-z0-9+\-])/g, (_, c) => sub[c] || ("_" + c));
    return s.replace(/[{}]/g, "");
  },

  formatCppPlotLabelPlain(label) {
    return String(label || "").replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => this.latexToUnicode(m));
  },

  renderCppPlotAxisTitleSVG(label, axis, x, y, fontSize, spanPx) {
    if (!label) return "";
    const hasLatex = /\$\$[\s\S]*?\$\$/.test(label);
    const plain = this.formatCppPlotLabelPlain(label);
    if (!hasLatex || typeof window.katex?.renderToString !== "function") {
      if (axis === "y") {
        return `<text transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
      }
      return `<text x="${x.toFixed(1)}" y="${y}" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
    }
    const htmlParts = String(label).split(/(\$\$[\s\S]*?\$\$)/g).map(part => {
      if (part.startsWith("$$") && part.endsWith("$$") && part.length >= 4) {
        const expr = part.slice(2, -2);
        try {
          return window.katex.renderToString(expr, { throwOnError: false, displayMode: false });
        } catch (_) {
          return escapeHtml(this.latexToUnicode(expr));
        }
      }
      return escapeHtml(part);
    }).join("");
    const foW = Math.max(80, Math.round(spanPx));
    const foH = Math.max(18, Math.round(fontSize * 2));
    if (axis === "y") {
      return `
        <g transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)">
          <foreignObject data-plot-latex-fo="1" data-axis="y" data-x="0" data-y="0" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
            x="${(-foW / 2).toFixed(1)}" y="${(-foH / 2).toFixed(1)}" width="${foW}" height="${foH}">
            <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
          </foreignObject>
        </g>
      `;
    }
    return `
      <foreignObject data-plot-latex-fo="1" data-axis="x" data-x="${x.toFixed(1)}" data-y="${y}" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
        x="${(x - foW / 2).toFixed(1)}" y="${(y - foH * 0.78).toFixed(1)}" width="${foW}" height="${foH}">
        <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
      </foreignObject>
    `;
  },

  buildCppPlotSVGHTML(node, evalRes, opts = null) {
    if (evalRes?.executed && !evalRes.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((evalRes.stderr || "Erro na execução").trim())}</div>`;
    }
    const itemVal = evalRes?.items?.[0]?.value;
    const rawVal = (itemVal && itemVal !== "..." && itemVal !== "?") ? itemVal : (evalRes?.stdout || "");
    const parsed = this.parseCppPlotData(rawVal);
    if (!parsed.series.length) {
      if (evalRes?.streaming) {
        return `<span class="m-auto text-emerald-500 italic text-[11px] text-center animate-pulse">Executando...</span>`;
      }
      return `<span class="m-auto text-slate-400 italic text-[11px] text-center px-2">Conecte vector&lt;double&gt; ou matriz 2D</span>`;
    }

    const { plotType, showArea, lineWidth, pointSize, useCustomX, xTicks, yTicks, xLabel, yLabel } = this.getCppPlotConfig(node);
    const xRaw = useCustomX ? (evalRes?.xVal?.value ?? evalRes?.items?.[1]?.value ?? "") : "";
    const xParsed = useCustomX && xRaw ? this.parseCppPlotData(xRaw) : { series: [] };
    const xVals = xParsed.series[0] || [];
    const palette = ["#0284c7", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444"];
    const W = opts?.W || 300;
    const H = opts?.H || 172;
    const padL = (opts?.padL ?? 34) + (yLabel ? 12 : 0);
    const padR = opts?.padR ?? 10;
    const padT = opts?.padT ?? 12;
    const padB = (opts?.padB ?? 20) + (xLabel ? 12 : 0);
    const fontSize = opts?.fontSize ?? 8.2;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const clipId = opts?.clipId || `pd_plot_clip_${String(node?.id || "0").replace(/[^A-Za-z0-9_]/g, "")}`;
    const fmtTick = (v) => {
      if (!Number.isFinite(v)) return "";
      const av = Math.abs(v);
      if (av === 0) return "0";
      if (av >= 1000 || av < 0.01) return v.toExponential(1);
      return Number(v.toFixed(2)).toString();
    };
    const buildGridAndLabels = (minX, maxX, minY, maxY, yAxisLineY) => {
      const yList = Array.from({ length: yTicks }, (_, k) => {
        const f = yTicks === 1 ? 0 : k / (yTicks - 1);
        const val = minY + f * (maxY - minY);
        const gy = padT + (1 - f) * plotH;
        const gridLine = `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="2,2" stroke-width="1"/>`;
        const lbl = `<text x="${padL - 5}" y="${(gy + 3.2).toFixed(1)}" text-anchor="end" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return gridLine + lbl;
      }).join("");
      const xTickY = H - (xLabel ? 16 : 6);
      const xList = Array.from({ length: xTicks }, (_, k) => {
        const f = xTicks === 1 ? 0 : k / (xTicks - 1);
        const val = minX + f * (maxX - minX);
        const gx = padL + f * plotW;
        const anchor = k === 0 ? "start" : (k === xTicks - 1 ? "end" : "middle");
        const vGrid = (k > 0 && k < xTicks - 1)
          ? `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="2,2" stroke-width="1"/>`
          : "";
        const tickMark = `<line x1="${gx.toFixed(1)}" y1="${H - padB}" x2="${gx.toFixed(1)}" y2="${H - padB + 3}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>`;
        const lbl = `<text x="${gx.toFixed(1)}" y="${xTickY}" text-anchor="${anchor}" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return vGrid + tickMark + lbl;
      }).join("");
      const axisTitleSize = Math.max(8.5, fontSize + 0.8);
      const xAxisTitle = this.renderCppPlotAxisTitleSVG(xLabel, "x", padL + plotW / 2, H - 3, axisTitleSize, plotW);
      const yAxisTitle = this.renderCppPlotAxisTitleSVG(yLabel, "y", 11, padT + plotH / 2, axisTitleSize, plotH);
      const axes = `
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>
        <line x1="${padL}" y1="${yAxisLineY.toFixed(1)}" x2="${W - padR}" y2="${yAxisLineY.toFixed(1)}" stroke="rgba(148,163,184,0.5)" stroke-width="1"/>
      `;
      return yList + xList + xAxisTitle + yAxisTitle + axes;
    };

    const zr = opts?.zoomRange;
    const applyZoomBounds = (dMinX, dMaxX, dMinY, dMaxY) => {
      const hasZr = zr && Number.isFinite(zr.minX) && Number.isFinite(zr.maxX) && Number.isFinite(zr.minY) && Number.isFinite(zr.maxY) && zr.maxX > zr.minX && zr.maxY > zr.minY;
      return {
        minX: hasZr ? zr.minX : dMinX,
        maxX: hasZr ? zr.maxX : dMaxX,
        minY: hasZr ? zr.minY : dMinY,
        maxY: hasZr ? zr.maxY : dMaxY,
        dataMinX: dMinX,
        dataMaxX: dMaxX,
        dataMinY: dMinY,
        dataMaxY: dMaxY
      };
    };

    if (plotType === "scatter") {
      let scatterSeries = [];
      if (useCustomX && xVals.length) {
        scatterSeries = parsed.series.map(s => {
          const nPts = Math.min(s.length, xVals.length);
          return Array.from({ length: nPts }, (_, i) => ({ x: xVals[i], y: s[i] }));
        });
      } else if (parsed.kind === "2d") {
        const rows = parsed.series;
        if (rows.every(r => r.length === 2)) {
          scatterSeries = [rows.map(r => ({ x: r[0], y: r[1] }))];
        } else if (rows.length === 2 && rows[0].length === rows[1].length && rows[0].length > 2) {
          scatterSeries = [rows[0].map((xv, i) => ({ x: xv, y: rows[1][i] }))];
        } else {
          scatterSeries = rows.map(r => r.map((yv, idx) => ({ x: idx, y: yv })));
        }
      } else {
        scatterSeries = [parsed.series[0].map((yv, idx) => ({ x: idx, y: yv }))];
      }
      const allPts = scatterSeries.flat();
      let dMinX = Math.min(...allPts.map(p => p.x));
      let dMaxX = Math.max(...allPts.map(p => p.x));
      let dMinY = Math.min(...allPts.map(p => p.y));
      let dMaxY = Math.max(...allPts.map(p => p.y));
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
      if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
      const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
      if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

      const toX = (x) => padL + ((x - b.minX) / (b.maxX - b.minX)) * plotW;
      const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;

      const rScatter = pointSize !== null ? pointSize : 3.2;
      const dots = rScatter > 0 ? scatterSeries.map((pts, sIdx) => {
        const col = palette[sIdx % palette.length];
        return pts.map(p => `<circle cx="${toX(p.x).toFixed(1)}" cy="${toY(p.y).toFixed(1)}" r="${rScatter}" fill="${col}" fill-opacity="0.88" stroke="#ffffff" stroke-width="0.7"><title>(${fmtTick(p.x)}, ${fmtTick(p.y)})</title></circle>`).join("");
      }).join("") : "";
      return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
          <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
          ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, H - padB)}
          <g clip-path="url(#${clipId})">${dots}</g>
        </svg>
      `;
    }

    const seriesList = parsed.series;
    const allVals = seriesList.flat();
    let dMinY = Math.min(...allVals);
    let dMaxY = Math.max(...allVals);
    if (plotType === "bar") {
      dMinY = Math.min(0, dMinY);
      dMaxY = Math.max(0, dMaxY);
    }
    if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
    const hasXLine = plotType === "line" && useCustomX && xVals.length > 0;
    const maxLen = Math.max(...seriesList.map(s => hasXLine ? Math.min(s.length, xVals.length) : s.length));
    let dMinX = 0;
    let dMaxX = maxLen > 1 ? maxLen - 1 : 1;
    if (hasXLine) {
      const usedX = xVals.slice(0, maxLen);
      dMinX = Math.min(...usedX);
      dMaxX = Math.max(...usedX);
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
    }
    const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
    if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

    const toX = (xv) => padL + ((xv - b.minX) / (b.maxX - b.minX)) * plotW;
    const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;
    const yZeroClamped = toY(Math.max(b.minY, Math.min(b.maxY, 0)));

    let bodySvg = "";
    if (plotType === "bar") {
      const sCount = seriesList.length;
      const spanX = Math.max(1e-6, b.maxX - b.minX);
      const slotW = (plotW / spanX) * 0.85;
      const groupW = Math.max(3, slotW * 0.78);
      const barW = Math.max(2, groupW / Math.max(1, sCount));
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        return s.map((v, i) => {
          const cx = maxLen === 1 ? padL + plotW / 2 : toX(i);
          const x = cx - groupW / 2 + sIdx * barW;
          const yVal = toY(v);
          const rectY = Math.min(yVal, yZeroClamped);
          const rectH = Math.max(1.5, Math.abs(yZeroClamped - yVal));
          return `<rect x="${x.toFixed(1)}" y="${rectY.toFixed(1)}" width="${Math.max(1.5, barW - 1).toFixed(1)}" height="${rectH.toFixed(1)}" rx="1.5" fill="${col}" fill-opacity="0.86"><title>${escapeHtml(fmtTick(v))}</title></rect>`;
        }).join("");
      }).join("");
    } else {
      const rLine = pointSize !== null ? pointSize : 2.4;
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        const len = hasXLine ? Math.min(s.length, xVals.length) : s.length;
        const pts = Array.from({ length: len }, (_, i) => {
          const v = s[i];
          const xv = hasXLine ? xVals[i] : i;
          const x = (!hasXLine && len === 1) ? padL + plotW / 2 : toX(xv);
          const y = toY(v);
          return { x, y, v, xv };
        });
        const ptStr = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        const area = (showArea && seriesList.length === 1 && pts.length > 1)
          ? `<polygon points="${pts[0].x.toFixed(1)},${yZeroClamped.toFixed(1)} ${ptStr} ${pts[pts.length - 1].x.toFixed(1)},${yZeroClamped.toFixed(1)}" fill="${col}" fill-opacity="0.12"/>`
          : "";
        const showDots = rLine > 0 && (pts.length <= 45 || pointSize !== null);
        const dots = showDots
          ? pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rLine}" fill="${col}" stroke="#ffffff" stroke-width="0.7"><title>(${escapeHtml(fmtTick(p.xv))}, ${escapeHtml(fmtTick(p.v))})</title></circle>`).join("")
          : "";
        return `${area}<polyline fill="none" stroke="${col}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" points="${ptStr}"/>${dots}`;
      }).join("");
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
        <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
        ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, yZeroClamped)}
        <g clip-path="url(#${clipId})">${bodySvg}</g>
      </svg>
    `;
  },

  renderCppPlotNodeHTML(n, isSel, handles, showHandles) {
    const evalRes = this.evaluateCppPlotNode(n.id);
    const cfg = this.getCppPlotConfig(n);
    const { plotType } = cfg;
    const portsHtml = this.getCppPlotAnchors(n).map(a => `
      <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-in">
        <span class="cpp-port-dot"></span>
        <span class="cpp-port-label">${escapeHtml(cfg.useCustomX ? a.label : "in")}</span>
      </div>
    `).join("");
    const modes = [
      { id: "line", label: "Linha" },
      { id: "bar", label: "Barra" },
      { id: "scatter", label: "Disp." }
    ];
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-sky-50/90 dark:bg-sky-950/60 border-b border-sky-200/80 dark:border-sky-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-900/80 text-sky-800 dark:text-sky-200 shrink-0">Gráfico</span>
            <div class="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 p-0.5 gap-0.5 shrink-0">
              ${modes.map(m => {
      const active = plotType === m.id;
      return `<button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.setCppPlotType('${n.id}', '${m.id}')"
                  style="${active ? "background:#0284c7; color:#ffffff;" : ""}"
                  class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold transition ${active ? "" : "text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/70"}">${m.label}</button>`;
    }).join("")}
            </div>
          </div>
          <div data-cpp-plot-body="${n.id}" class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden bg-slate-50/60 dark:bg-slate-950/40">
            ${this.buildCppPlotSVGHTML(n, evalRes)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  triggerCppCsvFilePick(nodeId) {
    const inp = document.getElementById(`cpp-csv-file-${nodeId}`);
    if (inp) {
      inp.value = "";
      inp.click();
    }
  },

  handleCppCsvFile(nodeId, file) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      this.pushHistory();
      node.text = String(reader.result || "");
      node.cppCsvFileName = file.name || "dados.csv";
      delete node.cppCsvGeneratedText;
      this.refreshCppFlowOutputs(true);
      this.scheduleSave();
      this.renderNodesAndSvg();
    };
    reader.readAsText(file, "utf-8");
  },

  handleCppCsvDrop(e, nodeId) {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer?.files?.[0];
    if (file) this.handleCppCsvFile(nodeId, file);
  },

  downloadCppCsv(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-csv");
    if (!node) return;
    const cfg = this.getCppCsvConfig(node);
    const content = (cfg.enableExportInputs && node.cppCsvGeneratedText)
      ? node.cppCsvGeneratedText
      : String(node.text || "");
    if (!content) return;
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = cfg.fileName.endsWith(".csv") ? cfg.fileName : `${cfg.fileName}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  buildCppCsvPreviewHTML(node) {
    const cfg = this.getCppCsvConfig(node);
    if (node.cppFlowRun && !node.cppFlowRun.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((node.cppFlowRun.stderr || "Erro ao gerar CSV").trim())}</div>`;
    }
    const rawText = (cfg.enableExportInputs && node.cppCsvGeneratedText) ? node.cppCsvGeneratedText : String(node.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    if (!parsed.headers.length) {
      return `<div class="m-auto text-[11px] text-slate-400 italic text-center px-2">Clique em 📂 ou solte um .csv aqui</div>`;
    }
    const maxColsShow = Math.min(parsed.headers.length, 5);
    const maxRowsShow = Math.min(parsed.rawRows.length, 6);
    const ths = parsed.headers.slice(0, maxColsShow).map(h =>
      `<th class="px-1.5 py-0.5 text-left font-bold text-emerald-700 dark:text-emerald-300 border-b border-slate-200 dark:border-slate-700 truncate" style="max-width:72px;">${escapeHtml(h)}</th>`
    ).join("") + (parsed.headers.length > maxColsShow ? `<th class="px-1 py-0.5 text-slate-400 border-b border-slate-200 dark:border-slate-700">…</th>` : "");
    const trs = parsed.rawRows.slice(0, maxRowsShow).map(r => {
      const tds = Array.from({ length: maxColsShow }, (_, ci) =>
        `<td class="px-1.5 py-0.5 text-slate-700 dark:text-slate-300 border-b border-slate-100 dark:border-slate-800/80 truncate" style="max-width:72px;">${escapeHtml(r[ci] ?? "")}</td>`
      ).join("") + (parsed.headers.length > maxColsShow ? `<td class="px-1 py-0.5 text-slate-400 border-b border-slate-100 dark:border-slate-800/80">…</td>` : "");
      return `<tr>${tds}</tr>`;
    }).join("");
    const moreRows = parsed.rawRows.length > maxRowsShow
      ? `<div class="text-[9.5px] text-slate-400 text-center pt-1">+${parsed.rawRows.length - maxRowsShow} linhas</div>`
      : "";
    return `
      <div class="w-full overflow-auto">
        <table class="w-full border-collapse font-mono text-[10px]">
          <thead><tr>${ths}</tr></thead>
          <tbody>${trs}</tbody>
        </table>
        ${moreRows}
      </div>
    `;
  },

  renderCppCsvNodeHTML(n, isSel, handles, showHandles) {
    const cfg = this.getCppCsvConfig(n);
    const rawText = (cfg.enableExportInputs && n.cppCsvGeneratedText) ? n.cppCsvGeneratedText : String(n.text || "");
    const parsed = this.parseCppCsvData(rawText, cfg);
    const dimLabel = `${parsed.rawRows.length}×${parsed.headers.length}`;
    const anchors = this.getCppCsvAnchors(n);
    const portsHtml = anchors.map(a => {
      const topPct = (a.ry * 100).toFixed(2);
      if (a.kind === "in") {
        return `
          <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
            onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
            style="top:${topPct}%;"
            class="cpp-port-pin cpp-port-pin-in">
            <span class="cpp-port-dot"></span>
            <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          </div>
        `;
      }
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin cpp-port-pin-out">
          <span class="cpp-port-label">${escapeHtml(a.label)}</span>
          <span class="cpp-port-dot"></span>
        </div>
      `;
    }).join("");

    return `
      <div data-node-id="${n.id}"
        ondragover="event.preventDefault(); event.stopPropagation();"
        ondrop="BoardEditor.handleCppCsvDrop(event, '${n.id}')"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-emerald-50/90 dark:bg-emerald-950/60 border-b border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900/80 text-emerald-800 dark:text-emerald-200 shrink-0">CSV</span>
              <span class="text-[10.5px] font-mono font-semibold text-slate-700 dark:text-slate-200 truncate" title="${escapeHtml(cfg.fileName)}">${escapeHtml(cfg.fileName)}</span>
              ${cfg.enableExportInputs && n.cppCsvGeneratedText ? `<span class="px-1 py-0.2 rounded text-[9px] font-bold bg-sky-100 dark:bg-sky-900/70 text-sky-700 dark:text-sky-200 shrink-0">Gerado</span>` : ""}
            </div>
            <div class="flex items-center gap-1 shrink-0">
              <span class="text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80">${dimLabel}</span>
              <button type="button" title="Carregar arquivo .csv"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.triggerCppCsvFilePick('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">📂</button>
              <button type="button" title="Baixar CSV"
                onpointerdown="event.stopPropagation()"
                onclick="event.stopPropagation(); BoardEditor.downloadCppCsv('${n.id}')"
                class="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700/60 text-[10px] hover:bg-emerald-100 dark:hover:bg-slate-700 transition">⬇</button>
            </div>
            <input id="cpp-csv-file-${n.id}" type="file" accept=".csv,.txt,text/csv" class="hidden"
              onchange="BoardEditor.handleCppCsvFile('${n.id}', this.files && this.files[0])" />
          </div>
          <div data-cpp-csv-preview="${n.id}" onwheel="event.stopPropagation()"
            class="flex-1 min-h-0 p-2 flex flex-col overflow-auto bg-slate-50/75 dark:bg-slate-950/40">
            ${this.buildCppCsvPreviewHTML(n)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  setCppPlotType(nodeId, plotType) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-plot");
    if (!node) return;
    if (!["line", "bar", "scatter"].includes(plotType)) return;
    if (node.cppPlotType === plotType) return;
    this.pushHistory();
    node.cppPlotType = plotType;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  latexToUnicode(tex) {
    const map = {
      "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε", "\\varepsilon": "ε",
      "\\zeta": "ζ", "\\eta": "η", "\\theta": "θ", "\\vartheta": "θ", "\\iota": "ι", "\\kappa": "κ",
      "\\lambda": "λ", "\\mu": "μ", "\\nu": "ν", "\\xi": "ξ", "\\pi": "π", "\\rho": "ρ",
      "\\sigma": "σ", "\\tau": "τ", "\\upsilon": "υ", "\\phi": "φ", "\\varphi": "φ", "\\chi": "χ",
      "\\psi": "ψ", "\\omega": "ω",
      "\\Gamma": "Γ", "\\Delta": "Δ", "\\Theta": "Θ", "\\Lambda": "Λ", "\\Xi": "Ξ", "\\Pi": "Π",
      "\\Sigma": "Σ", "\\Phi": "Φ", "\\Psi": "Ψ", "\\Omega": "Ω",
      "\\infty": "∞", "\\pm": "±", "\\mp": "∓", "\\times": "×", "\\cdot": "·", "\\div": "÷",
      "\\leq": "≤", "\\le": "≤", "\\geq": "≥", "\\ge": "≥", "\\neq": "≠", "\\ne": "≠",
      "\\approx": "≈", "\\equiv": "≡", "\\degree": "°", "\\circ": "°", "\\sum": "∑", "\\prod": "∏",
      "\\int": "∫", "\\partial": "∂", "\\nabla": "∇", "\\rightarrow": "→", "\\to": "→", "\\leftarrow": "←"
    };
    const sup = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", "n": "ⁿ", "i": "ⁱ" };
    const sub = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", "a": "ₐ", "e": "ₑ", "o": "ₒ", "x": "ₓ", "i": "ᵢ", "j": "ⱼ", "k": "ₖ", "n": "ₙ", "m": "ₘ", "r": "ᵣ", "s": "ₛ", "t": "ₜ" };
    let s = String(tex || "");
    s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2");
    s = s.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");
    s = s.replace(/\\[a-zA-Z]+/g, m => map[m] ?? m.slice(1));
    s = s.replace(/\^\{([^{}]+)\}/g, (_, g) => [...g].map(c => sup[c] || c).join(""));
    s = s.replace(/\^([A-Za-z0-9+\-])/g, (_, c) => sup[c] || ("^" + c));
    s = s.replace(/_\{([^{}]+)\}/g, (_, g) => [...g].map(c => sub[c] || c).join(""));
    s = s.replace(/_([A-Za-z0-9+\-])/g, (_, c) => sub[c] || ("_" + c));
    return s.replace(/[{}]/g, "");
  },

  formatCppPlotLabelPlain(label) {
    return String(label || "").replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => this.latexToUnicode(m));
  },

  renderCppPlotAxisTitleSVG(label, axis, x, y, fontSize, spanPx) {
    if (!label) return "";
    const hasLatex = /\$\$[\s\S]*?\$\$/.test(label);
    const plain = this.formatCppPlotLabelPlain(label);
    if (!hasLatex || typeof window.katex?.renderToString !== "function") {
      if (axis === "y") {
        return `<text transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
      }
      return `<text x="${x.toFixed(1)}" y="${y}" text-anchor="middle" font-size="${fontSize}" font-weight="600" fill="#cbd5e1">${escapeHtml(plain)}</text>`;
    }
    const htmlParts = String(label).split(/(\$\$[\s\S]*?\$\$)/g).map(part => {
      if (part.startsWith("$$") && part.endsWith("$$") && part.length >= 4) {
        const expr = part.slice(2, -2);
        try {
          return window.katex.renderToString(expr, { throwOnError: false, displayMode: false });
        } catch (_) {
          return escapeHtml(this.latexToUnicode(expr));
        }
      }
      return escapeHtml(part);
    }).join("");
    const foW = Math.max(80, Math.round(spanPx));
    const foH = Math.max(18, Math.round(fontSize * 2));
    if (axis === "y") {
      return `
        <g transform="translate(${x}, ${y.toFixed(1)}) rotate(-90)">
          <foreignObject data-plot-latex-fo="1" data-axis="y" data-x="0" data-y="0" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
            x="${(-foW / 2).toFixed(1)}" y="${(-foH / 2).toFixed(1)}" width="${foW}" height="${foH}">
            <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
          </foreignObject>
        </g>
      `;
    }
    return `
      <foreignObject data-plot-latex-fo="1" data-axis="x" data-x="${x.toFixed(1)}" data-y="${y}" data-fs="${fontSize}" data-fallback="${escapeHtml(plain)}"
        x="${(x - foW / 2).toFixed(1)}" y="${(y - foH * 0.78).toFixed(1)}" width="${foW}" height="${foH}">
        <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${fontSize}px; font-weight:600; color:#cbd5e1; white-space:pre; overflow:visible;">${htmlParts}</div>
      </foreignObject>
    `;
  },

  buildCppPlotSVGHTML(node, evalRes, opts = null) {
    if (evalRes?.executed && !evalRes.ok) {
      return `<div class="m-auto text-[10px] font-mono text-rose-500 dark:text-rose-300 text-center px-2 break-words">${escapeHtml((evalRes.stderr || "Erro na execução").trim())}</div>`;
    }
    const itemVal = evalRes?.items?.[0]?.value;
    const rawVal = (itemVal && itemVal !== "..." && itemVal !== "?") ? itemVal : (evalRes?.stdout || "");
    const parsed = this.parseCppPlotData(rawVal);
    if (!parsed.series.length) {
      if (evalRes?.streaming) {
        return `<span class="m-auto text-emerald-500 italic text-[11px] text-center animate-pulse">Executando...</span>`;
      }
      return `<span class="m-auto text-slate-400 italic text-[11px] text-center px-2">Conecte vector&lt;double&gt; ou matriz 2D</span>`;
    }

    const { plotType, showArea, lineWidth, pointSize, useCustomX, xTicks, yTicks, xLabel, yLabel } = this.getCppPlotConfig(node);
    const xRaw = useCustomX ? (evalRes?.xVal?.value ?? evalRes?.items?.[1]?.value ?? "") : "";
    const xParsed = useCustomX && xRaw ? this.parseCppPlotData(xRaw) : { series: [] };
    const xVals = xParsed.series[0] || [];
    const palette = ["#0284c7", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444"];
    const W = opts?.W || 300;
    const H = opts?.H || 172;
    const padL = (opts?.padL ?? 34) + (yLabel ? 12 : 0);
    const padR = opts?.padR ?? 10;
    const padT = opts?.padT ?? 12;
    const padB = (opts?.padB ?? 20) + (xLabel ? 12 : 0);
    const fontSize = opts?.fontSize ?? 8.2;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const clipId = opts?.clipId || `pd_plot_clip_${String(node?.id || "0").replace(/[^A-Za-z0-9_]/g, "")}`;
    const fmtTick = (v) => {
      if (!Number.isFinite(v)) return "";
      const av = Math.abs(v);
      if (av === 0) return "0";
      if (av >= 1000 || av < 0.01) return v.toExponential(1);
      return Number(v.toFixed(2)).toString();
    };
    const buildGridAndLabels = (minX, maxX, minY, maxY, yAxisLineY) => {
      const yList = Array.from({ length: yTicks }, (_, k) => {
        const f = yTicks === 1 ? 0 : k / (yTicks - 1);
        const val = minY + f * (maxY - minY);
        const gy = padT + (1 - f) * plotH;
        const gridLine = `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="rgba(148,163,184,0.22)" stroke-dasharray="2,2" stroke-width="1"/>`;
        const lbl = `<text x="${padL - 5}" y="${(gy + 3.2).toFixed(1)}" text-anchor="end" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return gridLine + lbl;
      }).join("");
      const xTickY = H - (xLabel ? 16 : 6);
      const xList = Array.from({ length: xTicks }, (_, k) => {
        const f = xTicks === 1 ? 0 : k / (xTicks - 1);
        const val = minX + f * (maxX - minX);
        const gx = padL + f * plotW;
        const anchor = k === 0 ? "start" : (k === xTicks - 1 ? "end" : "middle");
        const vGrid = (k > 0 && k < xTicks - 1)
          ? `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="2,2" stroke-width="1"/>`
          : "";
        const tickMark = `<line x1="${gx.toFixed(1)}" y1="${H - padB}" x2="${gx.toFixed(1)}" y2="${H - padB + 3}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>`;
        const lbl = `<text x="${gx.toFixed(1)}" y="${xTickY}" text-anchor="${anchor}" font-size="${fontSize}" fill="#94a3b8">${escapeHtml(fmtTick(val))}</text>`;
        return vGrid + tickMark + lbl;
      }).join("");
      const axisTitleSize = Math.max(8.5, fontSize + 0.8);
      const xAxisTitle = this.renderCppPlotAxisTitleSVG(xLabel, "x", padL + plotW / 2, H - 3, axisTitleSize, plotW);
      const yAxisTitle = this.renderCppPlotAxisTitleSVG(yLabel, "y", 11, padT + plotH / 2, axisTitleSize, plotH);
      const axes = `
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="rgba(148,163,184,0.45)" stroke-width="1"/>
        <line x1="${padL}" y1="${yAxisLineY.toFixed(1)}" x2="${W - padR}" y2="${yAxisLineY.toFixed(1)}" stroke="rgba(148,163,184,0.5)" stroke-width="1"/>
      `;
      return yList + xList + xAxisTitle + yAxisTitle + axes;
    };

    const zr = opts?.zoomRange;
    const applyZoomBounds = (dMinX, dMaxX, dMinY, dMaxY) => {
      const hasZr = zr && Number.isFinite(zr.minX) && Number.isFinite(zr.maxX) && Number.isFinite(zr.minY) && Number.isFinite(zr.maxY) && zr.maxX > zr.minX && zr.maxY > zr.minY;
      return {
        minX: hasZr ? zr.minX : dMinX,
        maxX: hasZr ? zr.maxX : dMaxX,
        minY: hasZr ? zr.minY : dMinY,
        maxY: hasZr ? zr.maxY : dMaxY,
        dataMinX: dMinX,
        dataMaxX: dMaxX,
        dataMinY: dMinY,
        dataMaxY: dMaxY
      };
    };

    if (plotType === "scatter") {
      let scatterSeries = [];
      if (useCustomX && xVals.length) {
        scatterSeries = parsed.series.map(s => {
          const nPts = Math.min(s.length, xVals.length);
          return Array.from({ length: nPts }, (_, i) => ({ x: xVals[i], y: s[i] }));
        });
      } else if (parsed.kind === "2d") {
        const rows = parsed.series;
        if (rows.every(r => r.length === 2)) {
          scatterSeries = [rows.map(r => ({ x: r[0], y: r[1] }))];
        } else if (rows.length === 2 && rows[0].length === rows[1].length && rows[0].length > 2) {
          scatterSeries = [rows[0].map((xv, i) => ({ x: xv, y: rows[1][i] }))];
        } else {
          scatterSeries = rows.map(r => r.map((yv, idx) => ({ x: idx, y: yv })));
        }
      } else {
        scatterSeries = [parsed.series[0].map((yv, idx) => ({ x: idx, y: yv }))];
      }
      const allPts = scatterSeries.flat();
      let dMinX = Math.min(...allPts.map(p => p.x));
      let dMaxX = Math.max(...allPts.map(p => p.x));
      let dMinY = Math.min(...allPts.map(p => p.y));
      let dMaxY = Math.max(...allPts.map(p => p.y));
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
      if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
      const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
      if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

      const toX = (x) => padL + ((x - b.minX) / (b.maxX - b.minX)) * plotW;
      const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;

      const rScatter = pointSize !== null ? pointSize : 3.2;
      const dots = rScatter > 0 ? scatterSeries.map((pts, sIdx) => {
        const col = palette[sIdx % palette.length];
        return pts.map(p => `<circle cx="${toX(p.x).toFixed(1)}" cy="${toY(p.y).toFixed(1)}" r="${rScatter}" fill="${col}" fill-opacity="0.88" stroke="#ffffff" stroke-width="0.7"><title>(${fmtTick(p.x)}, ${fmtTick(p.y)})</title></circle>`).join("");
      }).join("") : "";
      return `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
          <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
          ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, H - padB)}
          <g clip-path="url(#${clipId})">${dots}</g>
        </svg>
      `;
    }

    const seriesList = parsed.series;
    const allVals = seriesList.flat();
    let dMinY = Math.min(...allVals);
    let dMaxY = Math.max(...allVals);
    if (plotType === "bar") {
      dMinY = Math.min(0, dMinY);
      dMaxY = Math.max(0, dMaxY);
    }
    if (dMinY === dMaxY) { dMinY -= 1; dMaxY += 1; }
    const hasXLine = plotType === "line" && useCustomX && xVals.length > 0;
    const maxLen = Math.max(...seriesList.map(s => hasXLine ? Math.min(s.length, xVals.length) : s.length));
    let dMinX = 0;
    let dMaxX = maxLen > 1 ? maxLen - 1 : 1;
    if (hasXLine) {
      const usedX = xVals.slice(0, maxLen);
      dMinX = Math.min(...usedX);
      dMaxX = Math.max(...usedX);
      if (dMinX === dMaxX) { dMinX -= 1; dMaxX += 1; }
    }
    const b = applyZoomBounds(dMinX, dMaxX, dMinY, dMaxY);
    if (typeof opts?.onMeta === "function") opts.onMeta({ ...b, W, H, padL, padR, padT, padB, plotW, plotH });

    const toX = (xv) => padL + ((xv - b.minX) / (b.maxX - b.minX)) * plotW;
    const toY = (y) => padT + plotH - ((y - b.minY) / (b.maxY - b.minY)) * plotH;
    const yZeroClamped = toY(Math.max(b.minY, Math.min(b.maxY, 0)));

    let bodySvg = "";
    if (plotType === "bar") {
      const sCount = seriesList.length;
      const spanX = Math.max(1e-6, b.maxX - b.minX);
      const slotW = (plotW / spanX) * 0.85;
      const groupW = Math.max(3, slotW * 0.78);
      const barW = Math.max(2, groupW / Math.max(1, sCount));
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        return s.map((v, i) => {
          const cx = maxLen === 1 ? padL + plotW / 2 : toX(i);
          const x = cx - groupW / 2 + sIdx * barW;
          const yVal = toY(v);
          const rectY = Math.min(yVal, yZeroClamped);
          const rectH = Math.max(1.5, Math.abs(yZeroClamped - yVal));
          return `<rect x="${x.toFixed(1)}" y="${rectY.toFixed(1)}" width="${Math.max(1.5, barW - 1).toFixed(1)}" height="${rectH.toFixed(1)}" rx="1.5" fill="${col}" fill-opacity="0.86"><title>${escapeHtml(fmtTick(v))}</title></rect>`;
        }).join("");
      }).join("");
    } else {
      const rLine = pointSize !== null ? pointSize : 2.4;
      bodySvg = seriesList.map((s, sIdx) => {
        const col = palette[sIdx % palette.length];
        const len = hasXLine ? Math.min(s.length, xVals.length) : s.length;
        const pts = Array.from({ length: len }, (_, i) => {
          const v = s[i];
          const xv = hasXLine ? xVals[i] : i;
          const x = (!hasXLine && len === 1) ? padL + plotW / 2 : toX(xv);
          const y = toY(v);
          return { x, y, v, xv };
        });
        const ptStr = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
        const area = (showArea && seriesList.length === 1 && pts.length > 1)
          ? `<polygon points="${pts[0].x.toFixed(1)},${yZeroClamped.toFixed(1)} ${ptStr} ${pts[pts.length - 1].x.toFixed(1)},${yZeroClamped.toFixed(1)}" fill="${col}" fill-opacity="0.12"/>`
          : "";
        const showDots = rLine > 0 && (pts.length <= 45 || pointSize !== null);
        const dots = showDots
          ? pts.map(p => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rLine}" fill="${col}" stroke="#ffffff" stroke-width="0.7"><title>(${escapeHtml(fmtTick(p.xv))}, ${escapeHtml(fmtTick(p.v))})</title></circle>`).join("")
          : "";
        return `${area}<polyline fill="none" stroke="${col}" stroke-width="${lineWidth}" stroke-linecap="round" stroke-linejoin="round" points="${ptStr}"/>${dots}`;
      }).join("");
    }

    return `
      <svg viewBox="0 0 ${W} ${H}" class="w-full h-full select-none" style="display:block;">
        <defs><clipPath id="${clipId}"><rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}"/></clipPath></defs>
        ${buildGridAndLabels(b.minX, b.maxX, b.minY, b.maxY, yZeroClamped)}
        <g clip-path="url(#${clipId})">${bodySvg}</g>
      </svg>
    `;
  },

  renderCppPlotNodeHTML(n, isSel, handles, showHandles) {
    const evalRes = this.evaluateCppPlotNode(n.id);
    const cfg = this.getCppPlotConfig(n);
    const { plotType } = cfg;
    const portsHtml = this.getCppPlotAnchors(n).map(a => `
      <div data-cpp-port="${a.portId}" title="${escapeHtml(a.label)} (${escapeHtml(a.type)})"
        onpointerdown="BoardEditor.startArrowFromPort(event, '${n.id}', '${a.portId}')"
        style="top:${(a.ry * 100).toFixed(2)}%;"
        class="cpp-port-pin cpp-port-pin-in">
        <span class="cpp-port-dot"></span>
        <span class="cpp-port-label">${escapeHtml(cfg.useCustomX ? a.label : "in")}</span>
      </div>
    `).join("");
    const modes = [
      { id: "line", label: "Linha" },
      { id: "bar", label: "Barra" },
      { id: "scatter", label: "Disp." }
    ];
    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:14px; ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700/80 shadow-md flex flex-col">
        <div style="position:relative; z-index:2; border-radius:13px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div class="px-2.5 py-1.5 bg-sky-50/90 dark:bg-sky-950/60 border-b border-sky-200/80 dark:border-sky-800/70 flex items-center justify-between gap-1.5 shrink-0 select-none">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-sky-100 dark:bg-sky-900/80 text-sky-800 dark:text-sky-200 shrink-0">Gráfico</span>
            <div class="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 p-0.5 gap-0.5 shrink-0">
              ${modes.map(m => {
      const active = plotType === m.id;
      return `<button type="button" onpointerdown="event.stopPropagation()" onclick="event.stopPropagation(); BoardEditor.setCppPlotType('${n.id}', '${m.id}')"
                  style="${active ? "background:#0284c7; color:#ffffff;" : ""}"
                  class="px-1.5 py-0.5 rounded text-[9.5px] font-semibold transition ${active ? "" : "text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-slate-700/70"}">${m.label}</button>`;
    }).join("")}
            </div>
          </div>
          <div data-cpp-plot-body="${n.id}" class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden bg-slate-50/60 dark:bg-slate-950/40">
            ${this.buildCppPlotSVGHTML(n, evalRes)}
          </div>
        </div>
        <div data-cpp-ports="${n.id}">${portsHtml}</div>
        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  },

  buildCppDrawerBodyHTML(node, out) {
    if (!out) return "";
    const showLineNumbers = node?.cppOutLineNumbers !== false;
    const parts = [];
    if (out.stdout) {
      const outLines = String(out.stdout).replace(/\r?\n$/, "").split(/\r?\n/).map(line => ({
        text: line,
        cls: "text-emerald-300"
      }));
      parts.push(this.buildCppNumberedLinesHTML(outLines, 1, showLineNumbers, false));
    }
    if (out.stderr) {
      const errLines = String(out.stderr).replace(/\r?\n$/, "").split(/\r?\n/).map(line => ({
        text: line,
        cls: "text-rose-300"
      }));
      parts.push(this.buildCppNumberedLinesHTML(errLines, 1, showLineNumbers, false));
    }
    if (!parts.length) {
      const msg = out.streaming
        ? (out.waitingForStdin ? "Aguardando entrada no bloco stdin (Enter envia · Ctrl+Z cancela)..." : "Executando...")
        : "(finalizado sem saída)";
      return `<span class="text-slate-400 italic">${msg}</span>`;
    }
    return parts.join("");
  },

  buildCppOutputPreviewHTML(evalRes, showLineNumbers = true, showTimestamps = false) {
    if (evalRes?.executed && !evalRes.ok) {
      const errMsg = (evalRes.stderr || "Erro ao executar fluxo C/C++.").trim();
      const errLines = errMsg.split(/\r?\n/).map(line => ({
        text: line,
        ts: evalRes.errorTs || "",
        cls: "text-rose-600 dark:text-rose-300"
      }));
      return `
        <div class="w-full text-left space-y-1">
          <div class="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Erro na execução</div>
          ${this.buildCppNumberedLinesHTML(errLines, 1, showLineNumbers, showTimestamps)}
        </div>
      `;
    }
    if (!evalRes?.items?.length) {
      if (evalRes?.executed && evalRes.stdout) {
        const tsList = Array.isArray(evalRes.stdoutTimestamps) ? evalRes.stdoutTimestamps : [];
        const outLines = evalRes.stdout.replace(/\r?\n$/, "").split(/\r?\n/).map((line, i) => ({
          text: line,
          ts: tsList[i] || "",
          cls: "text-emerald-700 dark:text-emerald-300"
        }));
        return `<div class="w-full my-auto">${this.buildCppNumberedLinesHTML(outLines, 1, showLineNumbers, showTimestamps)}</div>`;
      }
      if (evalRes?.streaming) {
        const msg = evalRes?.waitingForStdin
          ? "Aguardando entrada no bloco stdin (Enter envia · Ctrl+Z cancela)..."
          : "Executando...";
        return `<span class="m-auto text-emerald-500 italic text-[11px] text-center animate-pulse">${msg}</span>`;
      }
      if (evalRes?.executed) {
        return `<span class="m-auto text-slate-400 italic text-[11px] text-center">(finalizado sem saída)</span>`;
      }
      return `<span class="m-auto text-slate-400 italic text-[11px] text-center">Conecte uma Entrada ou Função</span>`;
    }
    const stopwatchSvg = `<svg class="w-3 h-3 inline-block align-text-bottom text-emerald-600 dark:text-emerald-400 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 9.5V13l2.2 1.5M9.5 3h5M12 3v2.5"/></svg>`;
    const entries = evalRes.items.map(it => ({
      ts: it.ts || "",
      html: `
        <div class="min-w-0 flex items-center justify-between gap-2">
          <span class="text-slate-500 dark:text-slate-400 truncate">${escapeHtml(it.label).replace(/⏱/g, stopwatchSvg)}${it.type ? ` <em class="opacity-60 not-italic">(${escapeHtml(it.type)})</em>` : ""}</span>
          <strong class="${evalRes.executed ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-300"} font-bold break-all text-right">${escapeHtml(it.value)}</strong>
        </div>
      `
    }));
    if (evalRes.executed && evalRes.stdout && evalRes.stdout.trim()) {
      const tsList = Array.isArray(evalRes.stdoutTimestamps) ? evalRes.stdoutTimestamps : [];
      evalRes.stdout.replace(/\r?\n$/, "").split(/\r?\n/).forEach((line, i) => {
        entries.push({
          text: line,
          ts: tsList[i] || "",
          cls: "text-slate-600 dark:text-slate-300 text-[10px]"
        });
      });
    }
    const warnHtml = (evalRes.warnings && evalRes.warnings.length)
      ? `<div class="mt-1.5 px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-700/70 text-[10px] leading-snug text-amber-800 dark:text-amber-200">${evalRes.warnings.map(w => `<div>⚠ ${escapeHtml(w)}</div>`).join("")}</div>`
      : "";
    return `<div class="w-full my-auto">${this.buildCppNumberedLinesHTML(entries, 1, showLineNumbers, showTimestamps)}${warnHtml}</div>`;
  },

  updateCppInputNodePortsDOM(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId && n.type === "cpp-input");
    if (!node) return;
    const vars = this.parseCppInputVariables(node.text || "");
    const portsEl = document.querySelector(`[data-cpp-ports="${nodeId}"]`);
    if (portsEl) portsEl.innerHTML = this.buildCppInputPortsHTML(node);
    const badgeEl = document.querySelector(`[data-cpp-in-badge="${nodeId}"]`);
    if (badgeEl) badgeEl.textContent = `${vars.length} ${vars.length === 1 ? "saída" : "saídas"}`;
    if (this.syncBoundArrows()) {
      this.renderSvgLayer();
    }
    this.refreshCppFlowOutputs(true);
  },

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
  },

  toggleCppNodeOutput(nodeId) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    if (!node || node.type !== "cpp" || !node.cppOutput) return;
    node.cppOutputOpen = !node.cppOutputOpen;
    this.scheduleSave();
    this.renderNodesAndSvg();
  },

  async copyTextToClipboard(text) {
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
  },

  getCppOutputPlainText(nodeId) {
    const evalRes = this.evaluateCppOutputNode?.(nodeId);
    if (evalRes?.executed && !evalRes.ok) {
      return (evalRes.stderr || "").trim();
    }
    const parts = [];
    if (evalRes?.items?.length) {
      for (const it of evalRes.items) {
        parts.push(it.label ? `${it.label}: ${it.value}` : String(it.value ?? ""));
      }
    }
    if (evalRes?.executed && evalRes.stdout && evalRes.stdout.trim()) {
      parts.push(evalRes.stdout.replace(/\r?\n$/, ""));
    }
    if (parts.length) return parts.join("\n");
    const pv = document.querySelector(`[data-cpp-out-preview="${nodeId}"]`);
    return (pv?.innerText || pv?.textContent || "").trim();
  },

  async copyCppOutputText(nodeId, btnEl) {
    const text = this.getCppOutputPlainText(nodeId);
    if (!text) {
      if (typeof showToast === "function") showToast("Nenhuma saída para copiar.", "info");
      return;
    }
    await this.copyTextToClipboard(text);
    if (btnEl) {
      btnEl.textContent = "Copiado!";
      setTimeout(() => { if (btnEl) btnEl.textContent = "Copiar"; }, 1500);
    }
    if (typeof showToast === "function") showToast("Saída copiada!", "success");
  },

  async copyCppNodeError(nodeId, btnEl) {
    const node = this.board?.nodes.find(n => n.id === nodeId);
    const errText = node?.cppOutput?.stderr || "";
    if (!errText) return;
    await this.copyTextToClipboard(errText);
    if (btnEl) {
      btnEl.textContent = "Copiado!";
      setTimeout(() => { if (btnEl) btnEl.textContent = "Copiar erro"; }, 1500);
    }
    if (typeof showToast === "function") showToast("Erro copiado!", "success");
  },

  formatCppTimings(compileMs, runMs, calcMs) {
    const parts = [];
    if (compileMs != null) parts.push(`${Number(compileMs).toFixed(1)}ms`);
    if (runMs != null) parts.push(`${Number(runMs).toFixed(1)}ms`);
    if (calcMs != null) {
      parts.push(calcMs < 1 ? `${(calcMs * 1000).toFixed(1)}µs` : `${Number(calcMs).toFixed(2)}ms`);
    }
    return parts.join(" / ");
  },

  buildCppGroupPortsHTML(node) {
    return this.getCppGroupAnchors(node).map(a => {
      const isIn = a.kind === "in";
      const topPct = (a.ry * 100).toFixed(2);
      const title = `${isIn ? "Entrada" : "Saída"}: ${a.label}${a.type ? ` (${a.type})` : ""}`;
      return `
        <div data-cpp-port="${a.portId}" title="${escapeHtml(title)}"
          onpointerdown="BoardEditor.startArrowFromPort(event, '${node.id}', '${a.portId}')"
          style="top:${topPct}%;"
          class="cpp-port-pin ${isIn ? "cpp-port-pin-in" : "cpp-port-pin-out"} cpp-port-pin-hover-label">
          <span class="cpp-port-dot"></span>
          <span class="cpp-port-label">${escapeHtml(a.label || a.portId)}</span>
        </div>
      `;
    }).join("");
  },

  computeCppGroupMiniMetrics(node) {
    const innerNodes = Array.isArray(node?.innerNodes) ? node.innerNodes : [];
    const stageW = Math.max(40, Math.round((Number(node?.w) || 340) - 20));
    const stageH = Math.max(28, Math.round((Number(node?.h) || 220) - 48));
    if (!innerNodes.length) {
      return { stageW, stageH, scale: 1, offX: 0, offY: 0, minX: 0, minY: 0, contentW: stageW, contentH: stageH };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const m of innerNodes) {
      const mx = Number(m.x) || 0;
      const my = Number(m.y) || 0;
      const mw = Number(m.w) || 140;
      const mh = Number(m.h) || 90;
      if (mx < minX) minX = mx;
      if (my < minY) minY = my;
      if (mx + mw > maxX) maxX = mx + mw;
      if (my + mh > maxY) maxY = my + mh;
    }
    const contentW = Math.max(40, maxX - minX);
    const contentH = Math.max(30, maxY - minY);
    const pad = Math.min(24, Math.max(4, Math.min(stageW, stageH) * 0.08));
    const availW = Math.max(16, stageW - pad * 2);
    const availH = Math.max(16, stageH - pad * 2);
    const scale = Math.min(availW / contentW, availH / contentH, 0.85);
    const offX = (stageW - contentW * scale) / 2 - minX * scale;
    const offY = (stageH - contentH * scale) / 2 - minY * scale;
    return { stageW, stageH, scale, offX, offY, minX, minY, contentW, contentH };
  },

  buildCppGroupMiniWirePath(p1, p2, scale, offX, offY) {
    const sx = p1.x * scale + offX;
    const sy = p1.y * scale + offY;
    const ex = p2.x * scale + offX;
    const ey = p2.y * scale + offY;
    const dx = Math.max(12 * scale, Math.abs(ex - sx) * 0.48);
    const c1x = sx + (ex >= sx ? dx : dx * 0.5);
    const c2x = ex - (ex >= sx ? dx : dx * 0.5);
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${sy.toFixed(1)}, ${c2x.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  },

  updateCppGroupMiniatureLayout(node, el = null) {
    if (!node || node.type !== "cpp-group") return;
    const hostEl = el || document.querySelector(`[data-node-id="${node.id}"]`);
    if (!hostEl) return;
    const nodesWrap = hostEl.querySelector(`[data-cpp-group-nodes="${node.id}"]`);
    const svgEl = hostEl.querySelector(`[data-cpp-group-svg="${node.id}"]`);
    if (!nodesWrap) return;
    const { stageW, stageH, scale, offX, offY } = this.computeCppGroupMiniMetrics(node);
    nodesWrap.style.transform = `translate(${offX.toFixed(2)}px, ${offY.toFixed(2)}px) scale(${scale.toFixed(4)})`;
    if (svgEl) {
      svgEl.setAttribute("viewBox", `0 0 ${stageW} ${stageH}`);
      svgEl.querySelectorAll("path[data-p1][data-p2]").forEach(p => {
        const [x1, y1] = p.getAttribute("data-p1").split(",").map(Number);
        const [x2, y2] = p.getAttribute("data-p2").split(",").map(Number);
        p.setAttribute("d", this.buildCppGroupMiniWirePath({ x: x1, y: y1 }, { x: x2, y: y2 }, scale, offX, offY));
      });
    }
  },

  renderCppGroupMiniatureHTML(node) {
    const innerNodes = Array.isArray(node.innerNodes) ? node.innerNodes : [];
    const innerArrows = Array.isArray(node.innerArrows) ? node.innerArrows : [];
    if (!innerNodes.length) {
      return `<div class="w-full h-full flex items-center justify-center text-[11px] italic text-slate-400 dark:text-slate-500">Subfluxo vazio</div>`;
    }
    const depth = this._renderingGroupDepth || 0;
    if (depth >= 2) {
      return `
        <div class="w-full h-full flex flex-col items-center justify-center gap-1 text-center px-2">
          <span class="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/70 text-[10px] font-bold text-indigo-700 dark:text-indigo-200">${innerNodes.length} blocos</span>
          <span class="text-[10px] text-slate-400">Clique 2x ou Zoom para abrir</span>
        </div>
      `;
    }

    const { stageW, stageH, scale, offX, offY } = this.computeCppGroupMiniMetrics(node);

    const prevDepth = depth;
    const prevBoardNodes = this.board?.nodes;
    const prevBoardArrows = this.board?.arrows;
    let nodesHtml = "";
    let wiresSvg = "";
    this._renderingGroupDepth = prevDepth + 1;
    try {
      if (this.board) {
        this.board.nodes = innerNodes;
        this.board.arrows = innerArrows;
      }
      const resolveEndPt = (bind, fx, fy) => {
        if (bind?.nodeId) {
          const target = innerNodes.find(m => m.id === bind.nodeId);
          if (target) {
            if (bind.portId) {
              const anch = this.getNodeAnchors(target).find(a => a.portId === bind.portId);
              if (anch) return { x: anch.x, y: anch.y };
            }
            if (typeof bind.rx === "number" && typeof bind.ry === "number") {
              const [x, y] = this.fromNodeSpace(target.x + target.w * bind.rx, target.y + target.h * bind.ry, target);
              return { x, y };
            }
          }
        }
        return { x: Number(fx) || 0, y: Number(fy) || 0 };
      };

      wiresSvg = innerArrows.map(arr => {
        const p1 = resolveEndPt(arr.startBind, arr.x1, arr.y1);
        const p2 = resolveEndPt(arr.endBind, arr.x2, arr.y2);
        const d = this.buildCppGroupMiniWirePath(p1, p2, scale, offX, offY);
        return `<path data-p1="${p1.x.toFixed(1)},${p1.y.toFixed(1)}" data-p2="${p2.x.toFixed(1)},${p2.y.toFixed(1)}" d="${d}" fill="none" stroke="#64748b" stroke-width="1.6" stroke-linecap="round" opacity="0.72" />`;
      }).join("");

      nodesHtml = innerNodes.map(m => {
        const html = this.renderCppNodeHTML(m, false, [], false);
        const raw = m.angle ? html.replace('style="', `style="rotate:${Number(m.angle) || 0}deg; `) : html;
        return raw.replace(/\bdata-(node-id|cpp-ports|cpp-node-editor|cpp-out-preview|cpp-plot-body|cpp-out-timing|resize-handle)=/g, "data-mini-$1=");
      }).join("");
    } finally {
      this._renderingGroupDepth = prevDepth;
      if (this.board) {
        this.board.nodes = prevBoardNodes;
        this.board.arrows = prevBoardArrows;
      }
    }

    return `
      <div data-cpp-group-stage="${node.id}" class="relative w-full h-full overflow-hidden rounded-lg bg-slate-100/75 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-700/70 pointer-events-none select-none"
        style="background-image: radial-gradient(circle, rgba(148,163,184,0.22) 1px, transparent 1px); background-size: 12px 12px;">
        <div data-cpp-group-nodes="${node.id}" style="position:absolute; left:0; top:0; transform: translate(${offX.toFixed(2)}px, ${offY.toFixed(2)}px) scale(${scale.toFixed(4)}); transform-origin: 0 0; pointer-events:none;">
          ${nodesHtml}
        </div>
        <svg data-cpp-group-svg="${node.id}" viewBox="0 0 ${stageW} ${stageH}" style="position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none; z-index:4;">
          ${wiresSvg}
        </svg>
      </div>
    `;
  },

  renderCppGroupNodeHTML(n, isSel, handles, showHandles) {
    this.computeCppGroupPorts(n);
    const groupTitle = String(n.groupName || "Subfluxo").trim() || "Subfluxo";
    const innerCount = Array.isArray(n.innerNodes) ? n.innerNodes.length : 0;
    const miniHtml = this.renderCppGroupMiniatureHTML(n);

    return `
      <div data-node-id="${n.id}"
        style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; border-radius:16px; border:2px solid rgba(99,102,241,0.8); ${this.getCppNodeBorderStyle(n)}"
        class="board-node ${isSel ? "is-selected" : ""} bg-white dark:bg-slate-900 shadow-lg flex flex-col">
        <div style="position:relative; z-index:2; border-radius:14px;" class="w-full h-full flex flex-col overflow-hidden bg-white dark:bg-slate-900">
          <div style="border-bottom:1px solid rgba(165,180,252,0.55);" class="px-2.5 py-1.5 bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-between gap-2 shrink-0 select-none">
            <div class="flex items-center gap-1.5 min-w-0">
              <span style="background:#4f46e5; color:#ffffff;" class="px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider shrink-0">Subfluxo</span>
              <span class="text-[11px] font-bold text-slate-800 dark:text-slate-100 truncate" title="${escapeHtml(groupTitle)}">${escapeHtml(groupTitle)}</span>
              <span class="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 shrink-0">${innerCount}</span>
            </div>
          </div>
          <div class="flex-1 min-h-0 p-2 flex flex-col overflow-hidden">
            ${miniHtml}
          </div>
        </div>

        <div data-cpp-ports="${n.id}">
          ${this.buildCppGroupPortsHTML(n)}
        </div>

        ${showHandles ? handles.map(h => `
          <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
        `).join("") : ""}
      </div>
    `;
  }
});
