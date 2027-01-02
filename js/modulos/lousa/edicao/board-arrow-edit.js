/* Editar uma seta: o texto da etiqueta e as opções do menu do botão direito. */
Object.assign(BoardEditor, {
  // Escreve sobre a própria etiqueta: ela continua desenhada na seta e só o texto passa a ser um campo sem fundo nem borda
  beginArrowTailEdit(arrowId) {
    const arr = this.arrowById(arrowId);
    const world = document.getElementById("board-world");
    if (!arr || !world || this.refuseLocked(arr)) return;
    if (this._tailEdit?.id === arrowId && document.getElementById("board-arrow-tail-editor")) return;
    document.getElementById("board-arrow-tail-editor")?.blur(); // conclui a edição de outra seta

    const before = arr.tailText;
    if (typeof before !== "string") arr.tailText = "";
    this._tailEdit = { id: arrowId, draft: arr.tailText };

    const inp = document.createElement("input");
    inp.id = "board-arrow-tail-editor";
    inp.type = "text";
    inp.value = arr.tailText;
    inp.placeholder = "Texto";
    inp.setAttribute("aria-label", "Texto da seta");
    inp.autocomplete = "off";
    inp.dataset.typingRise = "1"; // letras animadas, como nos outros campos de escrita (js/componentes/typing-rise.js)
    const host = document.createElement("div");
    host.className = "board-arrow-tail-host";
    host.appendChild(inp);

    // Fica nas coordenadas da Lousa, então segue o zoom e o deslocamento
    const fit = () => {
      const g = this.getArrowTailLabelGeometry(arr);
      host.style.cssText = `left:${g.minX}px; top:${g.minY}px; width:${g.boxW}px; height:${g.boxH}px; --tail-ink:${this.resolveStrokeHex(arr.colorId || "ink", arr.colorTheme)};`;
      this.renderSvgLayer();
      this.positionContextBar();
    };

    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      const text = save ? inp.value.trim() : (before || "");
      this._tailEdit = null;
      host.remove();
      if (typeof before !== "string") delete arr.tailText;
      if (text !== (before || "")) {
        this.pushHistory();
        // Apagar todo o texto tira a etiqueta, menos na "Seta com texto", que sempre tem uma
        if (text || arr.style === "labeled") arr.tailText = text;
        else delete arr.tailText;
        this.scheduleSave();
      }
      this.renderNodesAndSvg();
    };

    ["pointerdown", "click", "dblclick"].forEach(type => inp.addEventListener(type, ev => ev.stopPropagation()));
    inp.addEventListener("input", () => {
      this._tailEdit.draft = inp.value;
      fit();
    });
    inp.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key !== "Enter" && ev.key !== "Escape") return;
      ev.preventDefault();
      finish(ev.key === "Enter");
    });
    inp.addEventListener("blur", () => finish(true));

    world.appendChild(host);
    fit();
    if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(host); // depois do "input" acima: mede a etiqueta já ajustada
    inp.focus({ preventScroll: true });
    inp.select();
  },


  insertDelayOnContextArrow() {
    if (!this.board || !this.contextArrowId) return null;
    const arrIdx = this.board.arrows.findIndex(a => a.id === this.contextArrowId);
    if (arrIdx < 0) return null;
    const arr = this.board.arrows[arrIdx];
    const def = this.SHAPE_DEFS?.["cpp-delay"] || { defaultW: 118, defaultH: 96, defaultColor: "neutral" };
    const w = def.defaultW || 118;
    const h = def.defaultH || 96;
    const mx = this.contextWorldPos ? this.contextWorldPos.x : (arr.x1 + arr.x2) / 2;
    const my = this.contextWorldPos ? this.contextWorldPos.y : (arr.y1 + arr.y2) / 2;

    this.pushHistory();
    const delayNode = {
      id: this.genId("node"),
      type: "cpp-delay",
      x: Math.round(mx - w / 2),
      y: Math.round(my - h / 2),
      w,
      h,
      color: def.defaultColor || "neutral",
      text: "",
      delayValue: 100,
      delayUnit: "ms"
    };
    this.board.nodes.push(delayNode);

    const delayIn = { nodeId: delayNode.id, portId: "in_0", rx: 0, ry: 0.58 };
    const delayOut = { nodeId: delayNode.id, portId: "out_0", rx: 1, ry: 0.58 };
    const a1 = {
      id: this.genId("arr"),
      x1: arr.x1,
      y1: arr.y1,
      x2: delayNode.x,
      y2: Math.round(delayNode.y + h * 0.58),
      colorId: arr.colorId || this.drawColorId || "ink",
      ...(arr.colorTheme && { colorTheme: arr.colorTheme }),
      style: "elbow",
      elbowAxis: "h",
      elbowPos: 0.5,
      noHead: true,
      width: arr.width || 2.5,
      ...(arr.startBind ? { startBind: { ...arr.startBind } } : {}),
      endBind: delayIn
    };
    const a2 = {
      id: this.genId("arr"),
      x1: delayNode.x + w,
      y1: Math.round(delayNode.y + h * 0.58),
      x2: arr.x2,
      y2: arr.y2,
      colorId: arr.colorId || this.drawColorId || "ink",
      ...(arr.colorTheme && { colorTheme: arr.colorTheme }),
      style: "elbow",
      elbowAxis: "h",
      elbowPos: 0.5,
      noHead: true,
      width: arr.width || 2.5,
      startBind: delayOut,
      ...(arr.endBind ? { endBind: { ...arr.endBind } } : {})
    };
    this.board.arrows.splice(arrIdx, 1, a1, a2);
    this.syncBoundArrows();
    this.setSingleSelected("node", delayNode.id);
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs?.(true);
    return delayNode;
  },


  addWaypointToContextArrow() {
    const arr = this.arrowById(this.contextArrowId);
    const wp = this.contextWorldPos;
    if (!arr || !wp) return;
    this.pushHistory();
    if (arr.style === "dashed") arr.dashed = true;
    if (arr.style !== "elbow") {
      arr.style = "elbow";
      arr.elbowAxis = Math.abs(arr.y2 - arr.y1) > Math.abs(arr.x2 - arr.x1) ? "v" : "h";
    }
    const nx = this.snap(wp.x);
    const ny = this.snap(wp.y);
    if (!Array.isArray(arr.waypoints) || !arr.waypoints.length) {
      arr.waypoints = [{ x: nx, y: ny }];
    } else {
      const nodes = [[arr.x1, arr.y1], ...arr.waypoints.map(w => [w.x, w.y]), [arr.x2, arr.y2]];
      let bestIdx = arr.waypoints.length;
      let bestDist = Infinity;
      for (let i = 0; i < nodes.length - 1; i++) {
        const d = this.pointToSegmentDist(nx, ny, nodes[i][0], nodes[i][1], nodes[i + 1][0], nodes[i + 1][1]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      arr.waypoints.splice(bestIdx, 0, { x: nx, y: ny });
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  toggleHeadOnContextArrow() {
    const arrows = this.getContextArrows();
    if (!arrows.length) return;
    const nextNoHead = !arrows.every(a => a.noHead || a.style === "line");
    this.pushHistory();
    for (const arr of arrows) {
      if (arr.style === "line") arr.style = "solid";
      arr.noHead = nextNoHead;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  toggleDashedOnContextArrow() {
    const arrows = this.getContextArrows();
    if (!arrows.length) return;
    const nextDashed = !arrows.every(a => a.dashed || a.style === "dashed");
    this.pushHistory();
    for (const arr of arrows) {
      arr.dashed = nextDashed;
      if (!nextDashed && arr.style === "dashed") arr.style = "solid";
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  toggleRoundedOnContextArrow() {
    const arrows = this.getContextArrows();
    if (!arrows.length) return;
    const nextRounded = !arrows.every(a => !!a.rounded);
    this.pushHistory();
    for (const arr of arrows) {
      if (nextRounded) arr.rounded = true;
      else delete arr.rounded;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  toggleCurvedOnContextArrow() {
    const arrows = this.getContextArrows();
    if (!arrows.length) return;
    const nextCurved = !arrows.every(a => a.style === "curved");
    this.pushHistory();
    for (const arr of arrows) {
      if (arr.style === "dashed") arr.dashed = true;
      if (!nextCurved) {
        if (arr.style === "curved") arr.style = "solid";
        delete arr.curvePoints;
      } else {
        arr.style = "curved";
        delete arr.waypoints;
        if (typeof arr.curveDx !== "number" || typeof arr.curveDy !== "number") {
          const def = this.getDefaultCurveDelta(arr.x1, arr.y1, arr.x2, arr.y2);
          arr.curveDx = def.dx;
          arr.curveDy = def.dy;
        }
      }
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
  },


  addCurvePointToContextArrow() {
    const arr = this.arrowById(this.contextArrowId);
    const wp = this.contextWorldPos;
    if (!arr || !wp) return;
    this.pushHistory();
    const wasCurved = arr.style === "curved";
    if (arr.style === "dashed") arr.dashed = true;
    arr.style = "curved";
    delete arr.waypoints;
    const nx = this.snap(wp.x);
    const ny = this.snap(wp.y);
    if (!Array.isArray(arr.curvePoints) || !arr.curvePoints.length) {
      if (wasCurved) {
        const g = this.getCurveGeometry(arr);
        arr.curvePoints = [{ x: g.hx, y: g.hy }];
      } else {
        arr.curvePoints = [{ x: nx, y: ny }];
        this.scheduleSave();
        this.renderNodesAndSvg();
        return;
      }
    }
    const nodes = [[arr.x1, arr.y1], ...arr.curvePoints.map(p => [p.x, p.y]), [arr.x2, arr.y2]];
    let bestIdx = arr.curvePoints.length;
    let bestDist = Infinity;
    for (let i = 0; i < nodes.length - 1; i++) {
      const d = this.pointToSegmentDist(nx, ny, nodes[i][0], nodes[i][1], nodes[i + 1][0], nodes[i + 1][1]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    arr.curvePoints.splice(bestIdx, 0, { x: nx, y: ny });
    this.scheduleSave();
    this.renderNodesAndSvg();
  }
});
