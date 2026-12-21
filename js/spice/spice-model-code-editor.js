/* =========================================================================
   SPICE Studio — spice-model-code-editor.js
   Janela flutuante arrastável e redimensionável para edição de código SPICE
   (.model / .subckt) com destaque de sintaxe, numeração de linhas, análise
   em tempo real, verificação de vínculo global com Design e botões Salvar/Sair.
   Exposto em window.SpiceModelCodeEditor.
========================================================================= */
(function (root) {
  "use strict";

  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  let activeWin = null;
  let winZ = 980;

  function makeDraggable(win, head) {
    if (!win || !head) return;
    head.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button,input")) return;
      e.preventDefault();
      win.style.zIndex = String(++winZ);
      const rect = win.getBoundingClientRect();
      const ox = e.clientX - rect.left;
      const oy = e.clientY - rect.top;
      head.setPointerCapture(e.pointerId);
      const onMove = (ev) => {
        const maxX = Math.max(0, root.innerWidth - 100);
        const maxY = Math.max(0, root.innerHeight - 40);
        win.style.left = `${Math.min(maxX, Math.max(0, ev.clientX - ox))}px`;
        win.style.top = `${Math.min(maxY, Math.max(0, ev.clientY - oy))}px`;
      };
      const onUp = () => {
        head.removeEventListener("pointermove", onMove);
        head.removeEventListener("pointerup", onUp);
      };
      head.addEventListener("pointermove", onMove);
      head.addEventListener("pointerup", onUp);
    });
  }

  function showConfirmCloseModal({ title, onSave, onDiscard, onCancel }) {
    const overlay = document.createElement("div");
    overlay.className = "spice-confirm-overlay";
    overlay.innerHTML = `
      <div class="spice-confirm-card" role="alertdialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="spice-confirm-title">${esc(title)}</div>
        <div class="spice-confirm-msg">Existem alterações não salvas. O que deseja fazer?</div>
        <div class="spice-confirm-actions">
          <button type="button" class="spice-btn" data-act="cancel">Cancelar</button>
          <button type="button" class="spice-btn spice-btn-danger" data-act="discard">Descartar</button>
          <button type="button" class="spice-btn spice-btn-primary" data-act="save">Salvar</button>
        </div>
      </div>
    `;
    const cleanup = () => overlay.remove();
    overlay.querySelector('[data-act="cancel"]').onclick = () => { cleanup(); onCancel?.(); };
    overlay.querySelector('[data-act="discard"]').onclick = () => { cleanup(); onDiscard?.(); };
    overlay.querySelector('[data-act="save"]').onclick = () => { cleanup(); onSave?.(); };
    overlay.addEventListener("click", (e) => { if (e.target === overlay) { cleanup(); onCancel?.(); } });
    document.body.appendChild(overlay);
  }

  function closeExisting() {
    if (activeWin) {
      activeWin.remove();
      activeWin = null;
    }
  }

  function open(item, opts = {}) {
    if (!item || !root.SpiceModelsExplorer) return null;
    const EXP = root.SpiceModelsExplorer;
    const freshItem = EXP.findItem(item.id) || item;
    closeExisting();

    let savedName = freshItem.name || "NOVO_MODELO";
    let savedCode = String(freshItem.code || "");
    let dirty = false;

    const win = document.createElement("div");
    win.id = "spice-model-code-editor-win";
    win.className = "spice-float-win spice-code-ed-win";
    win.style.zIndex = String(++winZ);
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", `Código do Modelo — ${savedName}`);

    win.innerHTML = `
      <div class="spice-float-head spice-code-ed-head">
        <div class="spice-code-ed-title">
          <span>Código do Modelo —</span>
          <input type="text" class="spice-code-ed-name-inp" data-role="name-inp" value="${esc(savedName)}" aria-label="Nome do modelo" />
          <span class="spice-code-ed-dirty hidden" data-role="dirty">● alterado</span>
        </div>
        <button type="button" class="spice-btn" data-role="head-close" title="Fechar">✕</button>
      </div>
      <div class="spice-code-ed-body">
        <div class="spice-code-ed-main">
          <div class="spice-code-area">
            <div class="spice-gutter" data-role="gutter" aria-hidden="true">1</div>
            <div class="spice-code-stack">
              <pre class="spice-hl-layer" data-role="highlight" aria-hidden="true"></pre>
              <textarea class="spice-textarea" data-role="textarea" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
            </div>
          </div>
        </div>
        <aside class="spice-code-ed-side" data-role="analysis"></aside>
      </div>
      <div class="spice-code-ed-foot">
        <span class="spice-code-ed-hint">Atalhos: Ctrl+S salvar · Tab indenta</span>
        <div class="spice-code-ed-btns">
          <button type="button" class="spice-btn" data-role="exit">Sair</button>
          <button type="button" class="spice-btn spice-btn-primary" data-role="save">Salvar</button>
        </div>
      </div>
    `;

    document.body.appendChild(win);
    activeWin = win;

    const head = win.querySelector(".spice-code-ed-head");
    const nameInp = win.querySelector('[data-role="name-inp"]');
    const dirtyBadge = win.querySelector('[data-role="dirty"]');
    const gutter = win.querySelector('[data-role="gutter"]');
    const hl = win.querySelector('[data-role="highlight"]');
    const ta = win.querySelector('[data-role="textarea"]');
    const analysisEl = win.querySelector('[data-role="analysis"]');

    makeDraggable(win, head);
    win.addEventListener("pointerdown", () => { win.style.zIndex = String(++winZ); });

    ta.value = savedCode;

    function highlightText(code) {
      if (root.SpiceNetlistEditor?.highlightNetlist) {
        return root.SpiceNetlistEditor.highlightNetlist(code) + "\n";
      }
      return esc(code) + "\n";
    }

    function setDirty(next) {
      dirty = !!next;
      dirtyBadge.classList.toggle("hidden", !dirty);
    }

    function updateGutterAndHighlight() {
      const val = ta.value;
      hl.innerHTML = highlightText(val);
      const count = val.split("\n").length;
      const nums = [];
      for (let i = 1; i <= count; i++) nums.push(i);
      gutter.textContent = nums.join("\n");
    }

    function renderAnalysis() {
      const curName = nameInp.value.trim() || savedName;
      const info = EXP.analyzeModelCode(ta.value, curName);
      const tree = EXP.loadTree();
      const key = EXP.normalizeNameKey(curName);
      const designs = tree.items.filter(i => i.type === "model_design" && EXP.normalizeNameKey(i.name) === key);

      let bindHtml = "";
      if (designs.length === 1) {
        const d = designs[0];
        const portCount = Array.isArray(d.ports) ? d.ports.length : 0;
        const mismatch = info.spiceKind === "subckt" && info.extractedPins.length > 0 && portCount !== info.extractedPins.length;
        bindHtml = `
          <div class="spice-code-ed-box ${mismatch ? "is-warn" : "is-ok"}">
            <div class="spice-code-ed-box-title">${mismatch ? "⚠ Pinos divergentes" : "● Design vinculado"}</div>
            <div>Design: <strong>${esc(d.name)}</strong> (${portCount} portas)</div>
            ${mismatch ? `<div class="spice-code-ed-warn-txt">O código .subckt declara ${info.extractedPins.length} pino(s), mas o design possui ${portCount} porta(s).</div>` : ""}
            <button type="button" class="spice-btn spice-mdl-mini-btn" data-role="open-design">Abrir Design CAD</button>
          </div>
        `;
      } else if (designs.length > 1) {
        bindHtml = `
          <div class="spice-code-ed-box is-err">
            <div class="spice-code-ed-box-title">! Conflito de Design</div>
            <div>Existem ${designs.length} designs com o nome "${esc(curName)}". Renomeie ou remova a duplicata.</div>
          </div>
        `;
      } else {
        bindHtml = `
          <div class="spice-code-ed-box is-warn">
            <div class="spice-code-ed-box-title">○ Sem Design vinculado</div>
            <div>Crie um design com o nome "${esc(curName)}" para desenhar o símbolo customizado.</div>
            <button type="button" class="spice-btn spice-mdl-mini-btn" data-role="create-design">+ Criar Design</button>
          </div>
        `;
      }

      const mismatchBtn = info.nameMismatch
        ? `<button type="button" class="spice-btn spice-mdl-mini-btn" data-role="sync-name">Renomear arquivo para "${esc(info.declaredName)}"</button>`
        : "";

      const warningsHtml = info.warnings.length
        ? `<div class="spice-code-ed-warnings">${info.warnings.map(w => `<div>⚠ ${esc(w)}</div>`).join("")}${mismatchBtn}</div>`
        : "";

      analysisEl.innerHTML = `
        <div class="spice-code-ed-sec-title">Análise em Tempo Real</div>
        <div class="spice-code-ed-kv"><span>Tipo:</span><strong>.${esc(info.spiceKind)}${info.modelType ? ` (${esc(info.modelType)})` : ""}</strong></div>
        <div class="spice-code-ed-kv"><span>Nome interno:</span><strong>${esc(info.declaredName || "—")}</strong></div>
        <div class="spice-code-ed-kv"><span>Prefixo SPICE:</span><strong>${esc(info.prefix || "—")}</strong></div>
        <div class="spice-code-ed-kv"><span>Pinos (${info.extractedPins.length}):</span><code>${esc(info.extractedPins.join(", ") || "—")}</code></div>
        <div class="spice-code-ed-kv"><span>Parâmetros (${info.extractedParams.length}):</span><code>${esc(info.extractedParams.slice(0, 12).join(", ") || "—")}</code></div>
        ${warningsHtml}
        ${bindHtml}
      `;

      const syncBtn = analysisEl.querySelector('[data-role="sync-name"]');
      if (syncBtn && info.declaredName) {
        syncBtn.onclick = () => {
          nameInp.value = info.declaredName;
          setDirty(nameInp.value !== savedName || ta.value !== savedCode);
          renderAnalysis();
        };
      }
      const openDesBtn = analysisEl.querySelector('[data-role="open-design"]');
      if (openDesBtn && designs.length === 1) {
        openDesBtn.onclick = () => {
          opts.onOpenDesign?.(designs[0]);
        };
      }
      const createDesBtn = analysisEl.querySelector('[data-role="create-design"]');
      if (createDesBtn) {
        createDesBtn.onclick = () => {
          const des = EXP.createModelDesign("fld_root_designs", { name: curName });
          renderAnalysis();
          opts.onOpenDesign?.(des);
        };
      }
    }

    function doSave() {
      const nextName = nameInp.value.trim() || savedName;
      const nextCode = ta.value;
      const updated = EXP.updateModelCode(freshItem.id, { name: nextName, code: nextCode });
      if (!updated) return false;
      savedName = updated.name;
      savedCode = updated.code;
      nameInp.value = savedName;
      setDirty(false);
      renderAnalysis();
      opts.onSave?.(updated);
      if (typeof root.showToast === "function") {
        root.showToast(`Modelo "${savedName}" salvo!`, "success");
      }
      return true;
    }

    function requestClose() {
      if (!dirty) {
        closeExisting();
        opts.onClose?.();
        return;
      }
      showConfirmCloseModal({
        title: `Fechar "${nameInp.value.trim() || savedName}"`,
        onSave: () => {
          doSave();
          closeExisting();
          opts.onClose?.();
        },
        onDiscard: () => {
          closeExisting();
          opts.onClose?.();
        }
      });
    }

    ta.addEventListener("input", () => {
      updateGutterAndHighlight();
      setDirty(ta.value !== savedCode || nameInp.value.trim() !== savedName);
      renderAnalysis();
    });
    ta.addEventListener("scroll", () => {
      hl.scrollTop = ta.scrollTop;
      hl.scrollLeft = ta.scrollLeft;
      gutter.scrollTop = ta.scrollTop;
    });
    ta.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        doSave();
      } else if (e.key === "Tab") {
        e.preventDefault();
        ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
        updateGutterAndHighlight();
        setDirty(ta.value !== savedCode || nameInp.value.trim() !== savedName);
      }
    });

    nameInp.addEventListener("input", () => {
      setDirty(ta.value !== savedCode || nameInp.value.trim() !== savedName);
      renderAnalysis();
    });
    nameInp.addEventListener("keydown", (e) => e.stopPropagation());

    win.querySelector('[data-role="save"]').onclick = doSave;
    win.querySelector('[data-role="exit"]').onclick = requestClose;
    win.querySelector('[data-role="head-close"]').onclick = requestClose;

    updateGutterAndHighlight();
    renderAnalysis();
    setTimeout(() => ta.focus(), 20);

    return {
      close: requestClose,
      save: doSave,
      win
    };
  }

  root.SpiceModelCodeEditor = { open, close: closeExisting };
})(typeof window !== "undefined" ? window : globalThis);
