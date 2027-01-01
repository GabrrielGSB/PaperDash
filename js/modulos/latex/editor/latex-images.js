/* Imagens soltas ou coladas no editor: guardar no projeto e escrever o \includegraphics no lugar certo. */
(function (root) {
  "use strict";
  const { normalizePath, baseOf, detectKind } = root.LatexFiles;

  Object.assign(root.LatexStudio, {
    toPngDataUrl(dataUrl) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || 800;
          canvas.height = img.naturalHeight || 600;
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/png"));
        };
        img.onerror = reject;
        img.src = dataUrl;
      });
    },

    /* -------------------- IMAGENS NO TEXTO -------------------- */
    // Posição do texto sob o ponteiro: mede no <pre>, que tem o mesmo layout do textarea.
    textOffsetAt(x, y) {
      const ta = document.getElementById("latex-studio-textarea");
      const hl = document.getElementById("latex-studio-highlight");
      if (!ta || !hl) return 0;
      const prev = [ta.style.pointerEvents, hl.style.pointerEvents];
      ta.style.pointerEvents = "none";
      hl.style.pointerEvents = "auto";
      const caret = document.caretPositionFromPoint?.(x, y);
      const range = caret ? null : document.caretRangeFromPoint?.(x, y);
      const node = caret ? caret.offsetNode : range?.startContainer;
      const offset = caret ? caret.offset : range?.startOffset;
      [ta.style.pointerEvents, hl.style.pointerEvents] = prev;
      if (!node || !hl.contains(node)) return ta.value.length;
      const measure = document.createRange();
      measure.setStart(hl, 0);
      measure.setEnd(node, offset);
      return Math.min(measure.toString().length, ta.value.length);
    },

    // Insere na linha indicada (ou no cursor), sem partir uma linha ao meio.
    insertImage(fileObj, offset) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || fileObj?.kind !== "image" || !this.getActiveFile()) return;
      if (this.getActiveFile().kind !== "tex") {
        if (typeof showToast === "function") showToast("Abra um arquivo .tex para inserir a imagem.", "info");
        return;
      }
      const text = ta.value;
      let pos = offset ?? ta.selectionStart;
      const begin = text.indexOf("\\begin{document}");
      if (begin >= 0) pos = Math.max(pos, begin + "\\begin{document}".length);
      const end = text.lastIndexOf("\\end{document}"); // depois disso o LaTeX ignora tudo
      if (end >= 0) pos = Math.min(pos, end);
      const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
      if (pos !== lineStart) {
        const nl = text.indexOf("\n", pos);
        pos = nl < 0 ? text.length : nl + 1;
      }
      const path = normalizePath(fileObj.path);
      const label = baseOf(path).replace(/\.[^.]+$/, "");
      const before = text.slice(0, pos);
      const inFigure = before.lastIndexOf("\\begin{figure") > before.lastIndexOf("\\end{figure");
      const inc = `\\includegraphics[width=0.7\\textwidth]{${path}}\n`;
      const snippet = (before && !before.endsWith("\n") ? "\n" : "") + (inFigure ? inc
        : `\\begin{figure}[h]\n\\centering\n${inc}\\caption{Legenda}\n\\label{fig:${label}}\n\\end{figure}\n`);
      ta.setSelectionRange(pos, pos);
      this.insertSnippet(snippet);
      this.ensureGraphicx();
    },

    // Sem o pacote graphicx o \includegraphics não compila.
    ensureGraphicx() {
      const proj = this.getActiveProject();
      const main = proj?.files.find(f => normalizePath(f.path) === normalizePath(proj.entrypoint));
      if (!main || /^[^%\n]*\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bgraphicx\b/m.test(main.content)) return;
      // As opções do \documentclass podem ocupar várias linhas
      const cls = /^[^%\n]*\\documentclass\s*(?:\[[^\]]*\])?\s*\{[^}]*\}[^\n]*\n/m.exec(main.content);
      if (!cls) return;
      const at = cls.index + cls[0].length;
      const line = "\\usepackage{graphicx}\n";
      main.content = main.content.slice(0, at) + line + main.content.slice(at);
      const ta = document.getElementById("latex-studio-textarea");
      if (ta && this.getActiveFile()?.id === main.id) {
        const caret = ta.selectionStart;
        ta.value = main.content;
        ta.setSelectionRange(caret + line.length, caret + line.length);
        this.onEditorInput(ta);
      } else {
        this.scheduleSave();
      }
      if (typeof showToast === "function") showToast("Adicionei \\usepackage{graphicx} ao arquivo principal.", "info");
    },

    // Aceita imagens arrastadas do gerenciador ou do computador para o editor.
    bindImageDrop() {
      const wrap = document.getElementById("latex-studio-editor-wrap");
      const ta = document.getElementById("latex-studio-textarea");
      if (!wrap || !ta) return;
      const draggedImage = () => {
        const d = this.explorer.dragging;
        const f = d?.kind === "file" ? this.getActiveProject()?.files.find(x => x.id === d.id) : null;
        return f?.kind === "image" ? f : null;
      };
      const isOsDrag = (ev) => Array.from(ev.dataTransfer?.types || []).includes("Files");
      wrap.addEventListener("dragover", (ev) => {
        if (!draggedImage() && !isOsDrag(ev)) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "copy";
        if (ta.disabled) return;
        const at = this.textOffsetAt(ev.clientX, ev.clientY);
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(at, at); // o cursor mostra onde a imagem vai cair
      });
      wrap.addEventListener("drop", async (ev) => {
        const own = draggedImage();
        const osFiles = Array.from(ev.dataTransfer?.files || []);
        if (!own && !osFiles.length) return;
        ev.preventDefault();
        const at = ta.disabled ? null : this.textOffsetAt(ev.clientX, ev.clientY);
        this.explorer.dragging = null;
        if (own) { if (at != null) this.insertImage(own, at); return; }
        const added = await this.handleImportFiles(osFiles.filter(f => detectKind(f.name) === "image"), "figuras");
        if (at != null) added.reverse().forEach(f => this.insertImage(f, at));
      });
      const grid = document.getElementById("latex-studio-ex-grid");
      grid?.addEventListener("dragover", (ev) => { if (isOsDrag(ev)) ev.preventDefault(); });
      grid?.addEventListener("drop", (ev) => {
        if (!ev.dataTransfer?.files?.length) return;
        ev.preventDefault();
        this.handleImportFiles(ev.dataTransfer.files);
      });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
