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

  // Os botões da barra de cima, em tamanho de janela
  const BTN = "nav-icon-3d header-action-3d spice-top-btn is-wide";
  const svgIcon = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  // Acima de todas as janelas soltas do SPICE, cada uma com a sua contagem
  function bringToFront(win) {
    const others = [...document.querySelectorAll(".spice-float-win")].filter((w) => w !== win).map((w) => Number(w.style.zIndex) || 0);
    winZ = Math.max(winZ, ...others) + 1;
    win.style.zIndex = String(winZ);
  }

  // Os dois cantos de baixo redimensionam, como nas Formas de onda; pelo da esquerda, a borda direita fica parada
  function makeResizable(win, minW, minH) {
    for (const side of ["left", "right"]) {
      const grip = Object.assign(document.createElement("div"), { className: "spice-wf-grip" });
      grip.dataset.side = side;
      win.appendChild(grip);
      grip.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        const r = win.getBoundingClientRect(), left = side === "left";
        const move = (ev) => {
          const dx = ev.clientX - e.clientX, w = Math.max(minW, left ? Math.min(r.right, r.width - dx) : Math.min(root.innerWidth - r.left, r.width + dx));
          const h = Math.max(minH, Math.min(root.innerHeight - r.top, r.height + ev.clientY - e.clientY));
          Object.assign(win.style, { width: `${w}px`, height: `${h}px`, left: `${left ? r.right - w : r.left}px` });
        };
        const stop = () => {
          grip.removeEventListener("pointermove", move);
          grip.removeEventListener("pointerup", stop);
          grip.removeEventListener("pointercancel", stop);
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", stop);
        grip.addEventListener("pointercancel", stop);
      });
    }
  }

  // Quem abriu a janela: o botão clicado ou o arquivo
  function openerRect() {
    const r = document.activeElement !== document.body && document.activeElement?.getBoundingClientRect();
    return r?.width && r.width < 400 ? r : null;
  }

  // No meio da tela, inteira mesmo nas pequenas, na frente das outras e com os cantos de redimensionar
  function settle(win, wide, tall, minW, minH) {
    const w = Math.min(wide, root.innerWidth - 16), h = Math.min(tall, root.innerHeight - 16);
    Object.assign(win.style, { width: `${w}px`, height: `${h}px`, left: `${Math.max(8, (root.innerWidth - w) / 2)}px`, top: `${Math.max(8, (root.innerHeight - h) / 2)}px` });
    makeDraggable(win, win.querySelector(".spice-float-head"));
    makeResizable(win, Math.min(minW, w), Math.min(minH, h));
    bringToFront(win);
    win.addEventListener("pointerdown", () => bringToFront(win), true);
  }

  // A janela cresce a partir de quem a abriu (o botão ou o arquivo) e volta para lá ao fechar
  function fly(win, origin, closing) {
    if (!origin?.width || root.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
    const box = win.getBoundingClientRect();
    const small = { transform: `translate(${origin.x + origin.width / 2 - box.x - box.width / 2}px, ${origin.y + origin.height / 2 - box.y - box.height / 2}px) scale(${origin.width / box.width}, ${origin.height / box.height})`, opacity: 0 };
    const full = { transform: "none", opacity: 1 };
    return win.animate(closing ? [full, small] : [small, full], { duration: closing ? 260 : 420, easing: closing ? "cubic-bezier(0.5, 0, 0.75, 0)" : "cubic-bezier(0.22, 1, 0.36, 1)", fill: closing ? "forwards" : "none" });
  }

  // Aviso ao fechar com mudanças, também usado pelo editor de designs
  function confirmClose({ title, onSave, onDiscard, onCancel }) {
    const overlay = document.createElement("div");
    overlay.className = "radial-ed-backdrop spice-confirm-overlay";
    overlay.innerHTML = `
      <div class="radial-ed-win spice-sim-win spice-confirm-card" role="alertdialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="files-win-title">${svgIcon('<path d="M12 4L2.500 20h19zM12 10v4.500M12 17.500h.01"/>')}<span>${esc(title)}</span></header>
        <p>Existem mudanças não salvas. O que você quer fazer?</p>
        <footer>
          <button type="button" class="${BTN}" data-act="cancel">Cancelar</button>
          <button type="button" class="${BTN} is-danger" data-act="discard">Descartar</button>
          <button type="button" class="${BTN}" data-active="true" data-act="save">Salvar</button>
        </footer>
      </div>`;
    const finish = (then) => {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
      then?.();
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      finish(onCancel);
    };
    document.addEventListener("keydown", onKey, true);
    overlay.querySelector('[data-act="cancel"]').onclick = () => finish(onCancel);
    overlay.querySelector('[data-act="discard"]').onclick = () => finish(onDiscard);
    overlay.querySelector('[data-act="save"]').onclick = () => finish(onSave);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish(onCancel); });
    document.body.appendChild(overlay);
    overlay.querySelector('[data-act="save"]').focus({ preventScroll: true });
  }

  function closeExisting(origin) {
    const win = activeWin;
    if (!win) return;
    activeWin = null;
    win.removeAttribute("id");
    win.style.pointerEvents = "none";
    const motion = fly(win, origin, true);
    if (motion) motion.onfinish = () => win.remove(); else win.remove();
  }

  function open(item, opts = {}) {
    if (!item || !root.SpiceModelsExplorer) return null;
    const EXP = root.SpiceModelsExplorer;
    const freshItem = EXP.findItem(item.id) || item;
    const origin = openerRect();
    closeExisting();

    let savedName = freshItem.name || "NOVO_MODELO";
    let savedCode = String(freshItem.code || "");
    let dirty = false;

    const win = document.createElement("div");
    win.id = "spice-model-code-editor-win";
    win.className = "spice-float-win spice-examples-win spice-code-ed-win";
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", `Código do Modelo — ${savedName}`);

    win.innerHTML = `
      <div class="spice-float-head spice-code-ed-head">
        <div class="files-win-title spice-code-ed-title">
          ${svgIcon('<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 4l-3 16"/>')}<span>Modelo</span>
          <input type="text" class="spice-code-ed-name-inp" data-role="name-inp" value="${esc(savedName)}" aria-label="Nome do modelo" spellcheck="false" autocomplete="off" />
          <span class="files-win-module">SPICE</span>
          <span class="spice-code-ed-dirty hidden" data-role="dirty">● alterado</span>
        </div>
        <button type="button" class="files-win-close" data-role="head-close" title="Fechar janela" aria-label="Fechar janela"></button>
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
        <span class="spice-code-ed-hint">Ctrl+S salva · Tab recua</span>
        <div class="spice-code-ed-btns">
          <button type="button" class="${BTN} is-small" data-role="exit">Sair</button>
          <button type="button" class="${BTN} is-small" data-active="true" data-role="save">Salvar</button>
        </div>
      </div>
    `;

    document.body.appendChild(win);
    activeWin = win;

    const nameInp = win.querySelector('[data-role="name-inp"]');
    const dirtyBadge = win.querySelector('[data-role="dirty"]');
    const gutter = win.querySelector('[data-role="gutter"]');
    const hl = win.querySelector('[data-role="highlight"]');
    const ta = win.querySelector('[data-role="textarea"]');
    const analysisEl = win.querySelector('[data-role="analysis"]');

    settle(win, 720, 480, 440, 300);
    fly(win, origin, false);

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
      const kindOf = root.SpiceModelFormats?.describe(ta.value).subtype;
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
            <button type="button" class="${BTN} is-small" data-role="open-design">Abrir Design</button>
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
            <button type="button" class="${BTN} is-small" data-role="create-design">+ Criar Design</button>
          </div>
        `;
      }

      const mismatchBtn = info.nameMismatch
        ? `<button type="button" class="${BTN} is-small" data-role="sync-name">Usar o nome ${esc(info.declaredName)}</button>`
        : "";

      const warningsHtml = info.warnings.length
        ? `<div class="spice-code-ed-warnings">${info.warnings.map(w => `<div>⚠ ${esc(w)}</div>`).join("")}${mismatchBtn}</div>`
        : "";

      analysisEl.innerHTML = `
        <div class="spice-code-ed-sec-title">Análise do código</div>
        ${kindOf ? `<div class="spice-code-ed-kv"><span>Subtipo:</span><strong>${esc(kindOf)}</strong></div>` : ""}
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
        closeExisting(origin);
        opts.onClose?.();
        return;
      }
      confirmClose({
        title: `Fechar "${nameInp.value.trim() || savedName}"`,
        onSave: () => {
          doSave();
          closeExisting(origin);
          opts.onClose?.();
        },
        onDiscard: () => {
          closeExisting(origin);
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

  root.SpiceModelCodeEditor = { open, confirmClose, close: () => closeExisting(), frame: { BTN, svgIcon, openerRect, settle, fly } }; // frame: a moldura, também do editor de designs
})(typeof window !== "undefined" ? window : globalThis);
