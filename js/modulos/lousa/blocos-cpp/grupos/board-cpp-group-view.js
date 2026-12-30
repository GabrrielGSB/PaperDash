/* O desenho do bloco de grupo: as portas e a miniatura do que tem dentro. */
Object.assign(BoardEditor, {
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
      return `<div class="w-full h-full flex items-center justify-center text-[11px] italic text-slate-500 dark:text-slate-400">Subfluxo vazio</div>`;
    }
    const depth = this._renderingGroupDepth || 0;
    if (depth >= 2) {
      return `
        <div class="w-full h-full flex flex-col items-center justify-center gap-1 text-center px-2">
          <span class="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/70 text-[10px] font-bold text-indigo-700 dark:text-indigo-200">${innerNodes.length} blocos</span>
          <span class="text-[10px] text-slate-500 dark:text-slate-400">Clique 2x ou Zoom para abrir</span>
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
