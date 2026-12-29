/* As portas dos blocos de código, operação, entrada e saída, e as bolinhas de quem está ligado. */
Object.assign(BoardEditor, {
  syncCppPortConnectionDots() {
    if (!this.board) return;
    const pins = document.querySelectorAll("#board-nodes [data-node-id] [data-cpp-port]");
    if (!pins.length) return;
    const anchorsCache = new Map();
    const getAnchors = (node) => {
      if (!anchorsCache.has(node.id)) anchorsCache.set(node.id, this.getNodeAnchors(node));
      return anchorsCache.get(node.id);
    };
    const touching = new Map(); // as setas de cada bloco que está na página

    pins.forEach(pin => {
      const nodeEl = pin.closest("[data-node-id]");
      const nodeId = nodeEl?.dataset.nodeId;
      const portId = pin.getAttribute("data-cpp-port");
      const dot = pin.querySelector(".cpp-port-dot");
      if (!nodeId || !portId || !dot) return;
      const node = this.nodeById(nodeId);
      if (!node) return;
      if (!touching.has(nodeId)) touching.set(nodeId, this.arrowsOf(nodeId));

      const anchors = getAnchors(node);
      const anchor = anchors.find(a => a.portId === portId);
      const matchBind = (bind) => {
        if (!bind || bind.nodeId !== nodeId) return false;
        if (bind.portId) return bind.portId === portId;
        return anchor ? Math.hypot((bind.rx ?? 0) - anchor.rx, (bind.ry ?? 0) - anchor.ry) < 0.08 : false;
      };

      let connectedArrow = null;
      let isStart = false;
      for (const arr of touching.get(nodeId)) {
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
  }
});
