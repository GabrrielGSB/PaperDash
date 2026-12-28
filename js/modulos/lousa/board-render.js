/* Desenha os elementos na tela, com o estilo de cada um. */
Object.assign(BoardEditor, {
  isGeometricShapeNode(node) {
    return !!(node && (["rect", "ellipse", "diamond", "pill", "parallelogram", "document", "database", "hexagon"].includes(node.type) || this.isSolidNode(node)));
  },

  applyAlphaToCssColor(colorStr, alpha = 1) {
    const a = Math.max(0, Math.min(1, Number(alpha)));
    if (!colorStr || a >= 0.999) return colorStr;
    const trimmed = String(colorStr).trim();
    const hexMatch = trimmed.match(/^#([0-9a-f]{6})$/i);
    if (hexMatch) {
      const int = parseInt(hexMatch[1], 16);
      const r = (int >> 16) & 255;
      const g = (int >> 8) & 255;
      const b = int & 255;
      return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
    }
    const rgbMatch = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (rgbMatch) {
      const baseA = rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1;
      return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${Number((baseA * a).toFixed(3))})`;
    }
    return colorStr;
  },

  getNodeShapeStyleProps(node) {
    const fillOpacity = typeof node?.fillOpacity === "number"
      ? Math.max(0, Math.min(1, node.fillOpacity))
      : 1;
    return {
      noFill: !!node?.noFill,
      noBorder: !!node?.noBorder,
      dashedBorder: !!node?.dashedBorder,
      fillOpacity
    };
  },

  getNodeTextProps(node) {
    const centeredTypes = ["ellipse", "pill", "diamond", "parallelogram", "document", "database", "hexagon"];
    const isCentered = node && (centeredTypes.includes(node.type) || this.isSolidNode(node));
    return {
      align: node?.textAlign || (isCentered ? "center" : "left"),
      valign: node?.textValign || (isCentered ? "middle" : "top"),
      fontSize: typeof node?.fontSize === "number" ? node.fontSize : 13
    };
  },

  renderNodesAndSvg() {
    if (!this.board) return;
    const nodesHost = document.getElementById("board-nodes");
    const emptyHint = document.getElementById("board-empty-hint");
    if (!nodesHost) return;

    const isEmpty = !this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length;
    if (emptyHint) emptyHint.classList.toggle("hidden", !isEmpty);

    this.ensureDepth();
    this.renderSvgLayer();

    const single = this.getSingleSelected();
    const handles = this.RESIZE_HANDLES;

    nodesHost.querySelectorAll("[data-node-id]").forEach(el => {
      const c = el.querySelector(".board-node-content");
      if (c && (c.scrollTop || c.scrollLeft)) {
        this._nodeScrollMap.set(el.dataset.nodeId, { top: c.scrollTop, left: c.scrollLeft });
      }
    });

    nodesHost.innerHTML = this.board.nodes.filter(n => !this.isHidden(n)).map(n => {
      const isSel = this.isItemSelected("node", n.id);
      const showHandles = single?.kind === "node" && single.id === n.id && !this.isLocked(n);
      const isEditing = this.editingNodeId === n.id;
      const pal = this.resolveNodePalette(n.color);
      const def = this.SHAPE_DEFS[n.type] || this.SHAPE_DEFS.rect;

      if (n.type === "cpp" || n.type.startsWith("cpp-")) {
        return this.renderCppNodeHTML(n, def, isSel, handles, showHandles);
      }

      if (n.type === "frame") {
        return this.renderFrameNodeHTML(n, isSel, handles, showHandles);
      }

      if (n.type === "custom-shape") {
        return this.renderCustomShapeNodeHTML(n, isSel, handles, showHandles);
      }

      if (n.type === "spice-symbol") {
        const strokeCol = n.inkColor ? this.resolveStrokeHex(n.inkColor) : this.isDarkMode() ? "#e2e8f0" : "#0f172a";
        return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border:none; color:${strokeCol};"
            class="board-node ${isSel ? "is-selected" : ""}">
            <svg class="w-full h-full overflow-visible pointer-events-none select-none" viewBox="${escapeHtml(n.viewBox || "-50 -50 100 100")}" preserveAspectRatio="xMidYMid meet">
              <g transform="rotate(${Number(n.rot) || 0}) scale(${n.flipX ? -1 : 1},${n.flipY ? -1 : 1})">
                ${n.svgBody || ""}
              </g>
            </svg>
            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
      }


      if (n.type === "model3d") {
        return this.renderModel3dNodeHTML(n, isSel, handles, showHandles);
      }

      if (n.type === "image") {
        const imgSrc = this.assetCache.get(n.assetId);
        const imgHtml = imgSrc
          ? `<img src="${imgSrc}" alt="${escapeHtml(n.alt || 'Imagem')}" draggable="false" class="w-full h-full object-contain pointer-events-none select-none rounded-lg" />`
          : `<div class="w-full h-full flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-500">Carregando imagem...</div>`;
        return `
          <div data-node-id="${n.id}"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border-radius:10px;"
            class="board-node ${isSel ? "is-selected" : ""}">
            <div class="w-full h-full overflow-hidden rounded-lg">${imgHtml}</div>
            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
      }

      const hasText = !!(n.text && n.text.trim());
      const isMdNode = n.type === "text";
      const renderedContent = hasText
        ? this.renderStyledText(n.text, isMdNode, n.textStyles)
        : (def.placeholder ? `<span class="opacity-45 italic text-xs">${escapeHtml(def.placeholder)}</span>` : "");

      const { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(n);
      const effectiveBg = noFill ? "transparent" : this.applyAlphaToCssColor(pal.bg, fillOpacity);
      const faceBg = this.faceBackground(n, effectiveBg);
      const depthCss = n.effect3d ? ` box-shadow:${this.boxShadow3d(n)};` : "";
      const borderCss = noBorder ? "none" : `2px ${dashedBorder ? "dashed" : "solid"} ${pal.border}`;
      const svgFill = noFill ? "none" : pal.bg;
      const svgFillOpAttr = (!noFill && fillOpacity < 1) ? ` fill-opacity="${fillOpacity.toFixed(2)}"` : "";
      const svgStroke = noBorder ? "none" : pal.border;
      const svgDashAttr = (!noBorder && dashedBorder) ? ' stroke-dasharray="6 4"' : "";

      let shapeStyles = `background:${faceBg}; border:${borderCss}; color:${pal.text}; border-radius:14px;${depthCss}`;
      let shapeBgSvg = "";
      let contentPadding = "p-3";

      if (n.type === "postit") {
        shapeStyles = `background:${pal.bg}; border:${noBorder ? "none" : `1.5px solid ${pal.border}`}; color:${pal.text}; border-radius:6px; box-shadow:0 8px 20px rgba(15,23,42,0.14);`;
      } else if (n.type === "text") {
        const isNeutral = n.color === "neutral";
        shapeStyles = `background:${isNeutral ? "transparent" : pal.bg}; border:${isNeutral || noBorder ? "none" : `1.5px solid ${pal.border}`}; color:${pal.text}; border-radius:10px;`;
      } else if (n.type === "ellipse") {
        shapeStyles = `background:${faceBg}; border:${borderCss}; color:${pal.text}; border-radius:9999px;${depthCss}`;
        contentPadding = "p-5 flex items-center justify-center text-center";
      } else if (n.type === "pill") {
        shapeStyles = `background:${faceBg}; border:${borderCss}; color:${pal.text}; border-radius:9999px;${depthCss}`;
        contentPadding = "px-6 py-3 flex items-center justify-center text-center";
      } else if (n.type === "diamond") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "p-7 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon data-shape-svg-el="1" points="50,2 98,50 50,98 2,50" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "parallelogram") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-7 py-3 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon data-shape-svg-el="1" points="16,2 98,2 84,98 2,98" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "document") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-4 pt-3 pb-6 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path data-shape-svg-el="1" d="M2,2 H98 V82 Q74,97 50,85 T2,88 Z" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "database") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-4 pt-9 pb-5 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path data-shape-svg-el="1" d="M2,16 A48,14 0 0,1 98,16 V84 A48,14 0 0,1 2,84 Z" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
            <ellipse data-shape-svg-el="1" cx="50" cy="16" rx="48" ry="14" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} vector-effect="non-scaling-stroke" />
          </svg>`;
      } else if (n.type === "hexagon") {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "px-7 py-3 flex items-center justify-center text-center";
        shapeBgSvg = `
          <svg class="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon data-shape-svg-el="1" points="14,2 86,2 98,50 86,98 14,98 2,50" fill="${svgFill}"${svgFillOpAttr} stroke="${svgStroke}" stroke-width="2"${svgDashAttr} stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          </svg>`;
      }

      if (this.isSolidNode(n)) {
        shapeStyles = `background:transparent; border:none; color:${pal.text};`;
        contentPadding = "p-7 flex items-center justify-center text-center";
        shapeBgSvg = this.solidSvg(n, this.solidStyle(n));
      } else if (n.effect3d && shapeBgSvg) shapeBgSvg = this.addSvgEffect3d(n, shapeBgSvg);

      if (n.type === "spice-circuit") {
        const metrics = n.summaryMetrics && typeof n.summaryMetrics === "object"
          ? Object.entries(n.summaryMetrics).slice(0, 4).map(([k, v]) => `<span class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-mono text-slate-700 dark:text-slate-200">${escapeHtml(k)}: ${escapeHtml(String(v))}</span>`).join("")
          : "";
        const thumb = n.thumbnailSvg
          ? n.thumbnailSvg
          : `<div class="text-[11px] text-slate-400 dark:text-slate-500">Circuito SPICE</div>`;
        return `
          <div data-node-id="${n.id}"
            ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
            title="Duplo clique para abrir no SPICE Studio"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; ${shapeStyles}"
            class="board-node flex flex-col overflow-hidden cursor-pointer ${isSel ? "is-selected" : ""}">
            <div class="flex items-center gap-1.5 px-2.5 py-1.5 border-b border-slate-200/80 dark:border-slate-700/80 shrink-0">
              <span class="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9px] font-bold tracking-wider uppercase">SPICE</span>
              <span class="text-xs font-semibold truncate flex-1">${escapeHtml(n.title || "Circuito SPICE")}</span>
            </div>
            <div class="flex-1 min-h-0 flex items-center justify-center p-2 overflow-hidden bg-white/60 dark:bg-slate-900/40">${thumb}</div>
            ${metrics ? `<div class="flex flex-wrap gap-1 px-2 py-1.5 border-t border-slate-200/80 dark:border-slate-700/80 shrink-0">${metrics}</div>` : ""}
          </div>`;
      }

      const { align, valign, fontSize } = this.getNodeTextProps(n);
      const justifyMap = { top: "flex-start", middle: "center", bottom: "flex-end" };
      const mt = valign === "middle" || valign === "bottom" ? "auto" : "0";
      const mb = valign === "middle" || valign === "top" ? "auto" : "0";

      if (n.type === "text" && n.spiceLabel && !isEditing) {
        const isVal = n.spiceLabel === "value";
        const dark = this.isDarkMode();
        const txtCol = isVal ? (dark ? "#cbd5e1" : "#475569") : (dark ? "#f8fafc" : "#0f172a");
        const fw = isVal ? "500" : "700";
        const ff = isVal ? "ui-monospace,SFMono-Regular,Menlo,monospace" : "inherit";
        return `
          <div data-node-id="${n.id}"
            ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
            style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; background:transparent; border:none; overflow:visible;"
            class="board-node ${isSel ? "is-selected" : ""}">
            <div style="width:100%; height:100%; display:flex; align-items:center; justify-content:${align === "center" ? "center" : (align === "right" ? "flex-end" : "flex-start")}; padding:0 2px; font-size:${fontSize}px; font-weight:${fw}; font-family:${ff}; line-height:1.15; color:${txtCol}; white-space:nowrap; overflow:visible; pointer-events:none; user-select:none;">${escapeHtml(n.text || "")}</div>
            ${showHandles ? handles.map(h => `
              <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
            `).join("") : ""}
          </div>
        `;
      }
      const useInlineSplit = isEditing && isMdNode && this.editingSplitView;
      const draftVal = (isEditing && this._editingDraftId === n.id && typeof this._editingDraftText === "string")
        ? this._editingDraftText
        : (n.text || "");

      return `
        <div data-node-id="${n.id}"
          ondblclick="BoardEditor.beginNodeEdit('${n.id}')"
          style="left:${n.x}px; top:${n.y}px; width:${n.w}px; height:${n.h}px; ${isEditing ? 'z-index:20;' : ''} ${shapeStyles}"
          class="board-node ${isSel ? "is-selected" : ""}">
          ${shapeBgSvg}
          ${isEditing ? `
            <div class="relative z-10 board-inline-edit ${contentPadding} leading-relaxed${this.isHexColor(n.color) || (n.color === "yellow" && this.isDarkMode()) ? " is-paper" : ""}" data-node-editor-controls="1"
              onclick="if (event.target === this) this.querySelector('textarea').focus()"
              style="--node-ink:${pal.text}; align-items:stretch; justify-content:${justifyMap[valign] || "flex-start"}; text-align:${align === "justify" ? "left" : align}; font-size:${fontSize}px;">
              <textarea id="board-node-textarea-${n.id}" rows="1" data-typing-rise="1" data-typing-syntax="1" data-typing-md="${isMdNode ? "1" : "0"}"
                onkeydown="BoardEditor.onEditorKeyDown(event, '${n.id}')"
                oninput="BoardEditor.onInlineMdInput('${n.id}', this.value)"
                oncontextmenu="BoardEditor.onTextContextMenu(event, '${n.id}')" onscroll="BoardEditor.scheduleTextHighlights()"
                aria-label="Texto do elemento" placeholder="Escreva...">${escapeHtml(draftVal)}</textarea>
            </div>
            ${useInlineSplit ? `
            <div class="board-split-preview" data-node-editor-controls="1" style="${this.splitPreviewSpot(n)} width:${n.w}px; height:${n.h}px; ${shapeStyles}">
              <div data-md-preview-scroll="1" class="board-node-content ${contentPadding} leading-relaxed"
                ondblclick="event.stopPropagation(); BoardEditor.jumpToPreviewWordInEditor(event, '${n.id}')"
                style="display:flex; flex-direction:column; justify-content:${justifyMap[valign] || "flex-start"}; text-align:${align}; font-size:${fontSize}px;">
                <div id="board-node-md-preview-${n.id}" class="w-full board-md" style="margin-top:${mt}; margin-bottom:${mb};"></div>
              </div>
            </div>
            ` : ""}
            ${isMdNode ? `
            <div class="board-edit-tools${this.worldToScreen(n.x, n.y).y < 52 ? " is-below" : ""}" data-node-editor-controls="1">
                    <button type="button" onclick="BoardEditor.toggleInlineSplit('${n.id}')" title="Split View (Markdown ao vivo)" aria-label="Split View"
                      class="p-1 rounded-md border transition ${this.editingSplitView ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path stroke-linecap="round" d="M12 4v16"/></svg>
                    </button>
                    ${this.editingSplitView ? `
                      <button type="button" onclick="BoardEditor.toggleSplitScrollSync()" title="${this.splitScrollSync ? 'Rolagem sincronizada: Ligada' : 'Sincronizar rolagem no Split View'}" aria-label="Sincronizar rolagem no Split View" aria-pressed="${this.splitScrollSync ? 'true' : 'false'}"
                        class="p-1 rounded-md border transition ${this.splitScrollSync ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'}">
                        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
                      </button>
                    ` : ""}
                    <button type="button" onclick="BoardEditor.openNodeFullscreen('${n.id}')" title="Editar em tela cheia" aria-label="Editar em tela cheia"
                      class="p-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/></svg>
                    </button>
            </div>
            ` : ""}
          ` : `
            <div class="relative z-10 board-node-content ${contentPadding} leading-relaxed"
              style="display:flex; flex-direction:column; justify-content:${justifyMap[valign] || "flex-start"}; text-align:${align}; font-size:${fontSize}px;${(n.type === "ellipse" || n.type === "diamond" || n.type === "rect") ? " overflow:hidden;" : ""}">
              <div class="w-full${hasText && isMdNode ? " board-md" : ""}" style="margin-top:${mt}; margin-bottom:${mb};">${renderedContent}</div>
            </div>
          `}
          ${showHandles && !isEditing ? handles.map(h => `
            <div data-resize-handle="${h.dir}" data-node-id="${n.id}" style="${h.style}" class="board-resize-handle"></div>
          `).join("") : ""}
        </div>
      `;
    }).join("");
    this.applyNodeDepth(nodesHost);
    this.applyNodeAngles();
    this.mountModel3dViewers?.(nodesHost);

    if (this.editingNodeId && !this.editingFullscreen) {
      const ta = document.getElementById(`board-node-textarea-${this.editingNodeId}`);
      if (ta) {
        this.fitInlineEditor(this.editingNodeId);
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(ta.value.length, ta.value.length);
        if (typeof initTypingRiseMirrors === "function") {
          initTypingRiseMirrors(ta.parentElement);
        }
      }
      const pv = document.getElementById(`board-node-md-preview-${this.editingNodeId}`);
      if (pv && ta) pv.innerHTML = this.renderStyledText(ta.value, true, this._editingStyles);
      this.scheduleTextHighlights();
    }

    this._nodeScrollMap.forEach((pos, id) => {
      const c = nodesHost.querySelector(`[data-node-id="${id}"] .board-node-content`);
      if (c) {
        c.scrollTop = pos.top;
        c.scrollLeft = pos.left;
      }
    });

    if (typeof initTypingRiseMirrors === "function") {
      nodesHost.querySelectorAll("[data-cpp-node-editor]").forEach(el => {
        initTypingRiseMirrors(el.parentElement);
      });
    }

    this.syncCppPortConnectionDots();
    this.renderCppFloatingOutputWindows();
    this.applyCppAutoScrollDOM?.();
    this.renderContextBar();
    this.renderCppGroupBreadcrumb?.();
    if (this._customShapeDraft) {
      this.renderCustomShapeDraftUI?.();
      this.checkCustomShapeBounds?.();
    }
    this.renderAnimStepBadges?.();
  }
});
