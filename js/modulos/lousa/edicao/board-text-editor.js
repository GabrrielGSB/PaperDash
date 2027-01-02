/* Escrever dentro de um elemento: na própria caixa, com o resultado ao lado, ou em tela cheia. */
Object.assign(BoardEditor, {
  scrollMdPreviewToHash(anchor) {
    if (!anchor) return false;
    const rawHash = anchor.getAttribute("href") || "";
    let targetSlug = rawHash.slice(1);
    try { targetSlug = decodeURIComponent(targetSlug); } catch (_) { }
    targetSlug = targetSlug.trim().toLowerCase();
    if (!targetSlug) return false;

    const contentEl = anchor.closest(".board-node-content");
    if (!contentEl) return false;

    const headings = Array.from(contentEl.querySelectorAll("h1, h2, h3, h4, h5, h6, [data-md-slug]"));
    const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/-+/g, "-").replace(/^-|-$/g, "");
    const targetNorm = norm(targetSlug);
    const targetNoNum = targetNorm.replace(/^\d+-/, "");
    const getSlug = (h) => (h.dataset.mdSlug || (typeof slugifyMarkdownHeading === "function" ? slugifyMarkdownHeading(h.textContent) : "")).toLowerCase();

    const targetHeading =
      headings.find(h => getSlug(h) === targetSlug) ||
      headings.find(h => norm(getSlug(h)) === targetNorm) ||
      (targetNoNum ? headings.find(h => norm(getSlug(h)).replace(/^\d+-/, "") === targetNoNum) : null);
    if (!targetHeading) return false;

    const fsWrap = contentEl.closest("#board-md-fs-preview-wrap");
    const inlinePreviewWrap = contentEl.closest("[data-md-preview-scroll]");
    if (fsWrap || inlinePreviewWrap) {
      targetHeading.scrollIntoView({ behavior: "smooth", block: "start" });
      return true;
    }

    const scrollEl = contentEl;
    const zoom = this.board?.viewport?.zoom || 1;
    const sRect = scrollEl.getBoundingClientRect();
    const hRect = targetHeading.getBoundingClientRect();
    const nextTop = Math.max(0, scrollEl.scrollTop + (hRect.top - sRect.top) / zoom - 8);
    scrollEl.scrollTo({ top: nextTop, behavior: "smooth" });

    const nodeEl = anchor.closest("[data-node-id]");
    if (nodeEl?.dataset?.nodeId) {
      this._nodeScrollMap.set(nodeEl.dataset.nodeId, {
        top: nextTop,
        left: scrollEl.scrollLeft
      });
    }
    return true;
  },

  beginNodeEdit(nodeId, force = false) {
    if (this.findItem("node", nodeId)?.type === "frame") return this.renameFrame(nodeId);
    if (this._jumping || this._linkPick) return;
    if (!force && (Date.now() < (this._suppressNextNodeDblClickUntil || 0) || this.linkOf?.(this.nodeById(nodeId)))) return; // com link, dois cliques levam à outra lousa
    const node = this.nodeById(nodeId);
    if (node?.type === "cpp-group") {
      this.enterCppGroup(node.id);
      return;
    }
    // De longe não dá para escrever nem ler: aproxima até o bloco
    if (node && this.isFar() && this.board.viewport.zoom < 0.5) return this.flyToItem("node", nodeId);
    if (this.refuseLocked(node)) return;
    if (node?.type === "custom-shape") {
      if (Array.isArray(node.innerNodes) && node.innerNodes.length) {
        this.enterCppGroup(node.id);
      }
      return;
    }
    if (node?.type === "spice-circuit") {
      if (typeof switchTab === "function") switchTab("spice");
      if (node.circuitId) {
        if (window.SpiceStudio?.openCircuit) {
          window.SpiceStudio.openCircuit(node.circuitId);
        } else {
          window.__pendingSpiceCircuitId = node.circuitId;
        }
      }
      return;
    }
    if (!node || node.type === "spice-symbol" || node.type === "image" || node.type === "model3d" || node.type === "cpp" || node.type === "cpp-func" || node.type === "cpp-input" || node.type === "cpp-output" || node.type === "cpp-op" || node.type === "cpp-matrix" || node.type === "cpp-class" || node.type === "cpp-if" || node.type === "cpp-switch" || node.type === "cpp-for" || node.type === "cpp-while" || node.type === "cpp-do-while" || node.type === "cpp-global" || node.type === "cpp-random" || node.type === "cpp-cast" || node.type === "cpp-delay" || node.type === "cpp-struct" || node.type === "cpp-string" || node.type === "cpp-math" || node.type === "cpp-ternary" || node.type === "cpp-map" || node.type === "cpp-set" || node.type === "cpp-adapter" || node.type === "cpp-vector" || node.type === "cpp-loop-iter" || node.type === "cpp-loop-ret" || node.type === "cpp-stdin" || node.type === "cpp-plot" || node.type === "cpp-csv") return;
    if (this.editingNodeId === nodeId) return; // dois cliques dentro do texto só selecionam a palavra
    this.setSingleSelected("node", nodeId);
    this.editingNodeId = nodeId;
    this.editingFullscreen = false;
    this._editingDraftId = nodeId;
    this._editingDraftText = node.text || "";
    this._stylesText = node.text || "";
    this._editingStyles = this.cleanTextStyles(node.textStyles, this._stylesText.length);
    this.renderNodesAndSvg();
  },

  // A área de escrita tem a altura do texto (assim ele respeita o alinhamento vertical), até o limite da caixa
  fitInlineEditor(nodeId) {
    const ta = document.getElementById(`board-node-textarea-${nodeId}`), box = ta?.closest(".board-inline-edit");
    if (!box) return;
    const cs = getComputedStyle(box), scrolled = ta.scrollTop;
    const room = box.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    ta.style.height = "auto";
    ta.style.height = `${Math.max(16, Math.min(room, ta.scrollHeight))}px`;
    ta.scrollTop = scrolled;
  },

  onInlineMdInput(nodeId, val) {
    this._editingDraftId = nodeId;
    this._editingDraftText = val;
    this.trackTextEdit(val);
    this.fitInlineEditor(nodeId);
    if (!this.editingSplitView) return;
    clearTimeout(this._mdPreviewTimer);
    if (this._mdPreviewIdleId && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(this._mdPreviewIdleId);
      this._mdPreviewIdleId = 0;
    }
    const len = val ? val.length : 0;
    const delay = len > 20000 ? 520 : len > 5000 ? 340 : 120;
    this._mdPreviewTimer = setTimeout(() => {
      const renderPreview = () => {
        this._mdPreviewIdleId = 0;
        const pv = document.getElementById(`board-node-md-preview-${nodeId}`);
        if (pv) pv.innerHTML = this.renderStyledText(this._stylesText, true, this._editingStyles);
      };
      if (len > 15000 && typeof requestIdleCallback === "function") {
        this._mdPreviewIdleId = requestIdleCallback(renderPreview, { timeout: 600 });
      } else {
        renderPreview();
      }
    }, delay);
  },

  bindBoardSplitResizerOnce() {
    if (this._splitResizerBound) return;
    this._splitResizerBound = true;
    let dragState = null;

    document.addEventListener("pointerdown", (e) => {
      const resizer = e.target.closest?.("[data-board-split-resizer]");
      if (!resizer || e.target.closest("button")) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();
      const container = document.getElementById("board-md-fs-grid");
      const pane = document.getElementById("board-md-fs-editor-pane");
      if (!container || !pane) return;
      dragState = {
        pointerId: e.pointerId,
        container,
        pane,
        resizer,
        rect: container.getBoundingClientRect(),
        vertical: this.splitOrientation === "vertical",
        rafId: 0,
        pendingRatio: null,
        collapsedEditor: false
      };
      try { resizer.setPointerCapture(e.pointerId); } catch (_) { }
      document.body.classList.add("select-none");
    });

    document.addEventListener("pointermove", (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const rect = dragState.rect;
      if (!rect || !rect.width || !rect.height) return;
      const rawPct = dragState.vertical
        ? ((e.clientY - rect.top) / rect.height) * 100
        : ((e.clientX - rect.left) / rect.width) * 100;
      const shouldCollapse = rawPct < 10;
      dragState.collapsedEditor = shouldCollapse;
      const clamped = Math.min(80, Math.max(20, Math.round(rawPct * 10) / 10));
      if (!shouldCollapse) {
        this.splitRatio = clamped;
      }
      dragState.pendingRatio = shouldCollapse ? 0 : clamped;
      if (dragState.rafId) return;
      const st = dragState;
      st.rafId = requestAnimationFrame(() => {
        st.rafId = 0;
        if (st.pendingRatio == null) return;
        const pct = st.pendingRatio;
        if (pct === 0) {
          st.pane.style.width = "0px";
          st.pane.style.height = "0px";
          st.pane.style.overflow = "hidden";
        } else {
          st.pane.style.overflow = "";
          if (st.vertical) {
            st.pane.style.height = `${pct}%`;
            st.pane.style.width = "100%";
          } else {
            st.pane.style.width = `${pct}%`;
            st.pane.style.height = "100%";
          }
        }
      });
    });

    const finishDrag = (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      if (dragState.rafId) {
        cancelAnimationFrame(dragState.rafId);
        dragState.rafId = 0;
        if (dragState.pendingRatio != null) {
          if (dragState.pendingRatio === 0) {
            dragState.pane.style.width = "0px";
            dragState.pane.style.height = "0px";
            dragState.pane.style.overflow = "hidden";
          } else {
            dragState.pane.style.overflow = "";
            if (dragState.vertical) {
              dragState.pane.style.height = `${dragState.pendingRatio}%`;
              dragState.pane.style.width = "100%";
            } else {
              dragState.pane.style.width = `${dragState.pendingRatio}%`;
              dragState.pane.style.height = "100%";
            }
          }
        }
      }
      const { collapsedEditor } = dragState;
      dragState = null;
      document.body.classList.remove("select-none");
      localStorage.setItem("paperdash-lousa-split-ratio", String(Math.round(this.splitRatio)));
      if (collapsedEditor) {
        this.splitPreviewOnly = true;
        this.syncFullscreenEditorUI();
        return;
      }
      const ta = document.getElementById("board-md-fs-textarea");
      if (ta && typeof syncTypingRiseGeometry === "function") {
        syncTypingRiseGeometry(ta);
      }
    };

    document.addEventListener("pointerup", finishDrag);
    document.addEventListener("pointercancel", finishDrag);

    document.addEventListener("click", (e) => {
      const anchor = e.target.closest?.('#board-md-fs-preview a[href^="#"], [data-md-preview-scroll] a[href^="#"]');
      if (!anchor) return;
      e.preventDefault();
      e.stopPropagation();
      this.scrollMdPreviewToHash(anchor);
    });

    document.addEventListener("scroll", (e) => {
      if (!this.splitScrollSync || this._isSyncingScroll) return;
      const t = e.target;
      if (!(t instanceof HTMLElement)) return;

      if (this.editingFullscreen && this.fullscreenSplitView) {
        const fsTa = document.getElementById("board-md-fs-textarea");
        const previewWrap = document.getElementById("board-md-fs-preview-wrap");
        if (t === fsTa && previewWrap) {
          this._syncSplitScroll(fsTa, previewWrap);
        } else if (t === previewWrap && fsTa) {
          this._syncSplitScroll(previewWrap, fsTa);
        }
        return;
      }

      if (this.editingNodeId && this.editingSplitView) {
        const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
        const previewWrap = document.querySelector(`#board-nodes [data-node-id="${this.editingNodeId}"] [data-md-preview-scroll]`);
        if (t === ta && previewWrap) {
          this._syncSplitScroll(ta, previewWrap);
        } else if (t === previewWrap && ta) {
          this._syncSplitScroll(previewWrap, ta);
        }
      }
    }, true);

    document.addEventListener("dblclick", (e) => {
      const resizer = e.target.closest?.("[data-board-split-resizer]");
      if (!resizer || e.target.closest("button")) return;
      e.stopPropagation();
      this.splitRatio = 50;
      localStorage.setItem("paperdash-lousa-split-ratio", "50");
      if (this.editingFullscreen) this.syncFullscreenEditorUI();
    });
  },

  _syncSplitScroll(src, dst) {
    if (!src || !dst || this._isSyncingScroll) return;
    const srcMax = src.scrollHeight - src.clientHeight;
    const dstMax = dst.scrollHeight - dst.clientHeight;
    if (srcMax <= 0 || dstMax <= 0) return;
    this._isSyncingScroll = true;
    const ratio = Math.min(1, Math.max(0, src.scrollTop / srcMax));
    dst.scrollTop = ratio * dstMax;
    if (dst._typingRiseState?.mirror) {
      dst._typingRiseState.mirror.scrollTop = dst.scrollTop;
    }
    requestAnimationFrame(() => {
      this._isSyncingScroll = false;
    });
  },

  toggleSplitScrollSync() {
    if (this.editingNodeId && !this.editingFullscreen) {
      const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
      if (ta) {
        this._editingDraftId = this.editingNodeId;
        this._editingDraftText = ta.value;
      }
    }
    this.splitScrollSync = !this.splitScrollSync;
    localStorage.setItem("paperdash-lousa-split-scroll-sync", this.splitScrollSync ? "1" : "0");
    if (this.editingFullscreen) {
      this.syncFullscreenEditorUI();
      if (this.splitScrollSync && this.fullscreenSplitView) {
        const fsTa = document.getElementById("board-md-fs-textarea");
        const previewWrap = document.getElementById("board-md-fs-preview-wrap");
        if (fsTa && previewWrap) this._syncSplitScroll(fsTa, previewWrap);
      }
    } else if (this.editingNodeId) {
      this.renderNodesAndSvg();
      if (this.splitScrollSync && this.editingSplitView) {
        const nodeId = this.editingNodeId;
        requestAnimationFrame(() => {
          const ta = document.getElementById(`board-node-textarea-${nodeId}`);
          const previewWrap = document.querySelector(`#board-nodes [data-node-id="${nodeId}"] [data-md-preview-scroll]`);
          if (ta && previewWrap) this._syncSplitScroll(ta, previewWrap);
        });
      }
    }
  },

  // Só na tela cheia: na Lousa o resultado fica sempre ao lado da caixa
  toggleSplitOrientation() {
    this.splitOrientation = this.splitOrientation === "vertical" ? "horizontal" : "vertical";
    localStorage.setItem("paperdash-lousa-split-orientation", this.splitOrientation);
    this.syncFullscreenEditorUI();
    requestAnimationFrame(() => {
      const fsTa = document.getElementById("board-md-fs-textarea");
      if (fsTa && typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(fsTa);
    });
  },

  // O resultado fica ao lado da caixa, do mesmo tamanho: à direita, ou à esquerda se ali não couber ou já houver algo
  splitPreviewSpot(n) {
    const gap = 16, border = n.color === "neutral" || n.noBorder ? 0 : 1.5;
    const vp = document.getElementById("board-viewport");
    const sides = ["left", "right"].map(prop => {
      const x = prop === "left" ? n.x + n.w + gap : n.x - n.w - gap;
      const visible = this.worldToScreen(x, 0).x >= 0 && this.worldToScreen(x + n.w, 0).x <= (vp?.clientWidth || Infinity);
      const free = !this.board.nodes.some(o => {
        const b = o.id !== n.id && this.getElementBox("node", o);
        return b && b.minX < x + n.w && b.maxX > x && b.minY < n.y + n.h && b.maxY > n.y;
      });
      return { prop, visible, free };
    });
    const side = sides.find(s => s.visible && s.free) || sides.find(s => s.visible) || sides[0];
    return `${side.prop}:calc(100% + ${gap + border}px); top:${-border}px;`;
  },

  toggleInlineSplit(nodeId) {
    this.bindBoardSplitResizerOnce();
    const ta = document.getElementById(`board-node-textarea-${nodeId}`);
    if (ta) {
      this._editingDraftId = nodeId;
      this._editingDraftText = ta.value;
    }
    this.editingSplitView = !this.editingSplitView;
    this.renderNodesAndSvg();
  },

  openNodeFullscreen(nodeId) {
    this.bindBoardSplitResizerOnce();
    const node = this.nodeById(nodeId);
    if (!node || node.type !== "text") return;
    const inlineTa = document.getElementById(`board-node-textarea-${nodeId}`);
    const draft = inlineTa ? inlineTa.value : (this._editingDraftId === nodeId && typeof this._editingDraftText === "string" ? this._editingDraftText : (node.text || ""));
    this._editingDraftId = nodeId;
    this._editingDraftText = draft;
    this.editingFullscreen = true;

    const overlay = document.getElementById("board-md-fullscreen-overlay");
    const fsTa = document.getElementById("board-md-fs-textarea");
    if (!overlay || !fsTa) return;

    fsTa.value = draft;
    overlay.classList.remove("hidden");
    this.syncFullscreenEditorUI();

    requestAnimationFrame(() => {
      if (typeof initTypingRiseMirrors === "function") {
        initTypingRiseMirrors(overlay);
      }
      if (typeof syncTypingRiseMirror === "function") {
        syncTypingRiseMirror(fsTa, true);
      }
      fsTa.focus();
      fsTa.setSelectionRange(fsTa.value.length, fsTa.value.length);
    });
  },

  jumpToPreviewWordInEditor(e, inlineNodeId = null) {
    const isFs = !inlineNodeId && this.editingFullscreen;
    const previewEl = isFs
      ? document.getElementById("board-md-fs-preview")
      : document.getElementById(`board-node-md-preview-${inlineNodeId || this.editingNodeId}`);
    if (!previewEl) return;

    const sel = window.getSelection();
    let rawWord = (sel ? sel.toString() : "").trim();
    let anchorNode = sel?.anchorNode || null;
    let anchorOffset = sel?.anchorOffset ?? 0;

    if (!rawWord && typeof document.caretRangeFromPoint === "function") {
      const range = document.caretRangeFromPoint(e.clientX, e.clientY);
      if (range && range.startContainer?.nodeType === 3) {
        anchorNode = range.startContainer;
        anchorOffset = range.startOffset;
        const txt = anchorNode.textContent || "";
        let s = anchorOffset;
        let en = anchorOffset;
        while (s > 0 && /[\p{L}\p{N}_-]/u.test(txt[s - 1])) s--;
        while (en < txt.length && /[\p{L}\p{N}_-]/u.test(txt[en])) en++;
        rawWord = txt.slice(s, en).trim();
      }
    }

    const word = rawWord.replace(/^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu, "").trim();
    if (!word) return;

    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    let wordRe;
    try {
      wordRe = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "giu");
    } catch (_) {
      wordRe = new RegExp(escaped, "gi");
    }

    let occIndex = 0;
    if (anchorNode && previewEl.contains(anchorNode)) {
      const walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT);
      let cur;
      let textBefore = "";
      while ((cur = walker.nextNode())) {
        if (cur.parentElement?.closest(".katex-mathml")) continue;
        if (cur === anchorNode) {
          textBefore += (cur.textContent || "").slice(0, anchorOffset);
          break;
        }
        textBefore += (cur.textContent || "") + " ";
      }
      const prevMatches = textBefore.match(wordRe);
      if (prevMatches) occIndex = prevMatches.length;
    }

    if (isFs && this.splitPreviewOnly) this.restoreSplitEditor();

    const ta = isFs
      ? document.getElementById("board-md-fs-textarea")
      : document.getElementById(`board-node-textarea-${inlineNodeId || this.editingNodeId}`);
    if (!ta) return;

    const md = ta.value || "";
    const allMatches = [];
    let m;
    wordRe.lastIndex = 0;
    while ((m = wordRe.exec(md)) !== null) {
      allMatches.push({ start: m.index, end: m.index + m[0].length });
      if (m[0].length === 0) wordRe.lastIndex++;
    }
    if (!allMatches.length) {
      const plainRe = new RegExp(escaped, "gi");
      while ((m = plainRe.exec(md)) !== null) {
        allMatches.push({ start: m.index, end: m.index + m[0].length });
      }
    }
    if (!allMatches.length) {
      showToast(`Palavra "${word}" não encontrada no texto Markdown.`, "info");
      return;
    }

    const target = allMatches[Math.min(occIndex, allMatches.length - 1)];

    // Mede posição vertical exata da palavra no textarea considerando quebra de linha
    const cs = window.getComputedStyle(ta);
    const probe = document.createElement("div");
    probe.style.cssText = `position:fixed; left:-99999px; top:0; visibility:hidden; white-space:pre-wrap; word-wrap:break-word; box-sizing:border-box; width:${ta.clientWidth}px; font:${cs.font}; letter-spacing:${cs.letterSpacing}; line-height:${cs.lineHeight}; padding:${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft};`;
    probe.textContent = md.slice(0, target.start);
    const marker = document.createElement("span");
    marker.textContent = "\u200b";
    probe.appendChild(marker);
    document.body.appendChild(probe);
    const targetTop = marker.offsetTop;
    probe.remove();

    ta.focus();
    ta.setSelectionRange(target.start, target.end);
    ta.scrollTop = Math.max(0, targetTop - ta.clientHeight * 0.42);
    if (typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(ta, false);
    }
  },

  restoreSplitEditor() {
    this.splitPreviewOnly = false;
    if (!Number.isFinite(this.splitRatio) || this.splitRatio < 20) {
      this.splitRatio = 50;
      localStorage.setItem("paperdash-lousa-split-ratio", "50");
    }
    this.syncFullscreenEditorUI();
    const ta = document.getElementById("board-md-fs-textarea");
    if (!ta) return;
    ta.focus();
    if (typeof syncTypingRiseGeometry === "function") syncTypingRiseGeometry(ta, true);
  },

  syncFullscreenEditorUI() {
    const grid = document.getElementById("board-md-fs-grid");
    const editorPane = document.getElementById("board-md-fs-editor-pane");
    const resizer = document.getElementById("board-md-fs-resizer");
    const previewWrap = document.getElementById("board-md-fs-preview-wrap");
    const showEditorBar = document.getElementById("board-md-fs-show-editor-bar");
    const previewEl = document.getElementById("board-md-fs-preview");
    const splitBtn = document.getElementById("board-md-fs-split-btn");
    const orientBtn = document.getElementById("board-md-fs-orient-btn");
    const scrollSyncBtn = document.getElementById("board-md-fs-scroll-sync-btn");
    const fsTa = document.getElementById("board-md-fs-textarea");
    const isSplit = !!this.fullscreenSplitView;
    const isPreviewOnly = isSplit && !!this.splitPreviewOnly;
    const isVertical = this.splitOrientation === "vertical";
    const ratio = Math.min(80, Math.max(20, Number(this.splitRatio) || 50));

    if (grid) {
      grid.className = `flex-1 min-h-0 p-3 sm:p-4 flex ${isSplit && !isVertical ? "flex-row" : "flex-col"} overflow-hidden`;
    }
    if (editorPane) {
      if (isPreviewOnly) {
        editorPane.style.display = "none";
        editorPane.style.width = "";
        editorPane.style.height = "";
        editorPane.style.overflow = "";
      } else if (!isSplit) {
        editorPane.style.display = "flex";
        editorPane.style.width = "";
        editorPane.style.height = "";
        editorPane.style.overflow = "";
        editorPane.style.flex = "1 1 0%";
      } else {
        editorPane.style.display = "flex";
        editorPane.style.overflow = "";
        editorPane.style.flex = "0 0 auto";
        if (isVertical) {
          editorPane.style.width = "100%";
          editorPane.style.height = `${ratio}%`;
        } else {
          editorPane.style.height = "100%";
          editorPane.style.width = `${ratio}%`;
        }
      }
    }
    if (resizer) {
      if (!isSplit || isPreviewOnly) {
        resizer.style.display = "none";
        resizer.className = "hidden board-split-resizer shrink-0 items-center justify-center relative z-20 select-none";
      } else {
        resizer.style.display = "flex";
        resizer.className = `board-split-resizer shrink-0 flex items-center justify-center relative z-20 select-none ${isVertical ? "w-full h-2 cursor-row-resize my-1" : "h-full w-2 cursor-col-resize mx-1"}`;
      }
    }
    if (showEditorBar) {
      showEditorBar.classList.toggle("hidden", !isPreviewOnly);
    }
    if (previewWrap) {
      previewWrap.classList.toggle("hidden", !isSplit);
      previewWrap.style.flex = "1 1 0%";
    }
    if (orientBtn) {
      orientBtn.classList.toggle("hidden", !isSplit);
      orientBtn.title = isVertical ? "Split View: Lado a lado" : "Split View: Cima e baixo";
      orientBtn.innerHTML = isVertical
        ? `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>`
        : `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M3 12h18"/></svg>`;
    }
    if (scrollSyncBtn) {
      scrollSyncBtn.className = `${isSplit ? "inline-flex" : "hidden"} p-1.5 rounded-lg border transition ${this.splitScrollSync
        ? "border-brand-500 bg-brand-600 text-white"
        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300"}`;
      scrollSyncBtn.title = this.splitScrollSync ? "Rolagem sincronizada: Ligada" : "Sincronizar rolagem no Split View";
      scrollSyncBtn.setAttribute("aria-pressed", this.splitScrollSync ? "true" : "false");
    }
    if (splitBtn) {
      splitBtn.className = `px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition ${isSplit
        ? "border-brand-500 bg-brand-600 text-white"
        : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"}`;
    }
    if (isSplit && previewEl && fsTa) {
      previewEl.innerHTML = this.renderStyledText(fsTa.value, true, this._editingStyles);
    }
  },

  toggleFullscreenSplit() {
    this.splitPreviewOnly = false;
    this.fullscreenSplitView = !this.fullscreenSplitView;
    this.syncFullscreenEditorUI();
    requestAnimationFrame(() => {
      const fsTa = document.getElementById("board-md-fs-textarea");
      if (fsTa && typeof syncTypingRiseGeometry === "function") {
        syncTypingRiseGeometry(fsTa);
      }
    });
  },

  onFullscreenMdInput(val) {
    this._editingDraftId = this.editingNodeId;
    this._editingDraftText = val;
    this.trackTextEdit(val);
    if (!this.fullscreenSplitView) return;
    clearTimeout(this._fsMdPreviewTimer);
    if (this._fsMdPreviewIdleId && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(this._fsMdPreviewIdleId);
      this._fsMdPreviewIdleId = 0;
    }
    const len = val ? val.length : 0;
    const delay = len > 20000 ? 520 : len > 5000 ? 340 : 120;
    this._fsMdPreviewTimer = setTimeout(() => {
      const renderPreview = () => {
        this._fsMdPreviewIdleId = 0;
        const pv = document.getElementById("board-md-fs-preview");
        if (pv) pv.innerHTML = this.renderStyledText(this._stylesText, true, this._editingStyles);
      };
      if (len > 15000 && typeof requestIdleCallback === "function") {
        this._fsMdPreviewIdleId = requestIdleCallback(renderPreview, { timeout: 600 });
      } else {
        renderPreview();
      }
    }, delay);
  },

  onFullscreenKeyDown(e) {
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && e.key === "Enter") {
      e.preventDefault();
      this.commitNodeEdit(this.editingNodeId);
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.exitNodeFullscreen();
    }
  },

  exitNodeFullscreen() {
    const fsTa = document.getElementById("board-md-fs-textarea");
    if (fsTa && this.editingNodeId) {
      this._editingDraftId = this.editingNodeId;
      this._editingDraftText = fsTa.value;
    }
    this.editingFullscreen = false;
    document.getElementById("board-md-fullscreen-overlay")?.classList.add("hidden");
    this.renderNodesAndSvg();
  },

  onEditorKeyDown(e, nodeId) {
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && e.key === "Enter") {
      e.preventDefault();
      this.commitNodeEdit(nodeId);
    } else if (e.key === "Escape") {
      e.preventDefault();
      this.commitNodeEdit(nodeId);
    }
  },

  // Guarda no bloco o que está escrito, sem fechar o campo
  storeNodeEdit(nodeId) {
    const ta = this.editingFullscreen
      ? document.getElementById("board-md-fs-textarea")
      : document.getElementById(`board-node-textarea-${nodeId}`);
    const node = this.nodeById(nodeId);
    if (node && ta) {
      const next = ta.value;
      this.trackTextEdit(next);
      const styles = this.cleanTextStyles(this._editingStyles, next.length);
      if (next !== (node.text || "") || JSON.stringify(styles) !== JSON.stringify(node.textStyles || [])) {
        this.pushHistory();
        node.text = next;
        if (styles.length) node.textStyles = styles;
        else delete node.textStyles;
        this.scheduleSave();
      }
    }
  },

  commitNodeEdit(nodeId) {
    this.storeNodeEdit(nodeId);
    this.editingNodeId = null;
    if (this._textSel) {
      this._textSel = null; // concluiu com a roda aberta: não há mais seleção para retomar
      this.closeRadialMenu();
    }
    this.editingFullscreen = false;
    this._editingDraftId = null;
    this._editingDraftText = null;
    document.getElementById("board-md-fullscreen-overlay")?.classList.add("hidden");
    this.renderNodesAndSvg();
  }
});
