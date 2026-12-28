// PaperDash BoardEditor - board-clipboard.js
Object.assign(BoardEditor, {
  isItemSelected(kind, id) {
    return this.selectedItems.some(it => it.kind === kind && it.id === id);
  },

  getSingleSelected() {
    return this.selectedItems.length === 1 ? this.selectedItems[0] : null;
  },

  setSingleSelected(kind, id) {
    this.selectedItems = kind && id ? [{ kind, id }] : [];
  },

  clearSelection() {
    this.selectedItems = [];
  },

  // Ao começar a pôr outro elemento: o que estava selecionado sai da seleção na hora, com o contorno, as alças e a barra
  dropSelection() {
    if (!this.selectedItems.length) return;
    this.clearSelection();
    this.syncSelectionDOMClasses();
  },

  evaluateMarqueeSelection(startWx, startWy, endWx, endWy) {
    if (!this.board) return [];
    // Direita -> esquerda = azul (cobrir todo elemento); Esquerda -> direita = amarela (tocar qualquer parte)
    const requireFull = endWx < startWx;
    const box = {
      minX: Math.min(startWx, endWx),
      minY: Math.min(startWy, endWy),
      maxX: Math.max(startWx, endWx),
      maxY: Math.max(startWy, endWy)
    };
    const hits = [], shown = item => !this.isHidden(item);
    const containsBox = (b) => b && box.minX <= b.minX && box.minY <= b.minY && box.maxX >= b.maxX && box.maxY >= b.maxY;
    const overlapsBox = (b) => b && !(b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY);

    for (const n of this.board.nodes.filter(shown)) {
      const b = this.getElementBox("node", n);
      // Um retângulo aberto dentro de uma região não a escolhe
      if (n.type === "frame" && box.minX > n.x && box.minY > n.y && box.maxX < n.x + n.w && box.maxY < n.y + n.h) continue;
      if (requireFull ? containsBox(b) : overlapsBox(b)) {
        hits.push({ kind: "node", id: n.id });
      }
    }
    for (const a of this.board.arrows.filter(shown)) {
      const b = this.getElementBox("arrow", a);
      let ok = false;
      if (requireFull) {
        ok = containsBox(b);
      } else if (a.style === "elbow" || a.style === "curved") {
        const pts = a.style === "elbow" ? this.getElbowPoints(a) : this.getCurveGeometry(a).samples;
        for (let i = 1; i < pts.length; i++) {
          if (this.segmentIntersectsBox(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], box)) {
            ok = true;
            break;
          }
        }
      } else {
        ok = this.segmentIntersectsBox(a.x1, a.y1, a.x2, a.y2, box);
      }
      if (ok) hits.push({ kind: "arrow", id: a.id });
    }
    for (const s of this.board.strokes.filter(shown)) {
      const b = this.getElementBox("stroke", s);
      if (!b) continue;
      let ok = false;
      if (requireFull) {
        ok = containsBox(b);
      } else if (overlapsBox(b) && s.points?.length) {
        if (s.points.length === 1) {
          const [px, py] = s.points[0];
          ok = px >= box.minX && px <= box.maxX && py >= box.minY && py <= box.maxY;
        } else {
          for (let i = 1; i < s.points.length; i++) {
            if (this.segmentIntersectsBox(s.points[i - 1][0], s.points[i - 1][1], s.points[i][0], s.points[i][1], box)) {
              ok = true;
              break;
            }
          }
        }
      }
      if (ok) hits.push({ kind: "stroke", id: s.id });
    }
    for (const c of (this.board.cadShapes || []).filter(shown)) {
      const b = this.getElementBox("cad", c);
      if (!b) continue;
      let ok = false;
      if (requireFull) {
        ok = containsBox(b);
      } else if (overlapsBox(b)) {
        if (c.cadKind === "circle") {
          const cx = Math.max(box.minX, Math.min(box.maxX, c.cx || 0));
          const cy = Math.max(box.minY, Math.min(box.maxY, c.cy || 0));
          const dCenter = Math.hypot(cx - (c.cx || 0), cy - (c.cy || 0));
          ok = dCenter <= (c.r || 0) + 4;
        } else if (c.cadKind === "arc") {
          const pts = this.sampleCadArcPoints?.(c, 24) || [];
          for (let i = 1; i < pts.length; i++) {
            if (this.segmentIntersectsBox(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], box)) {
              ok = true;
              break;
            }
          }
        } else {
          const segs = this.getCadShapeSegments?.(c) || [];
          for (const [x1, y1, x2, y2] of segs) {
            if (this.segmentIntersectsBox(x1, y1, x2, y2, box)) {
              ok = true;
              break;
            }
          }
        }
      }
      if (ok) hits.push({ kind: "cad", id: c.id });
    }
    if (requireFull) {
      // Em seleção por cobertura (azul), um grupo só é selecionado se todos os seus membros estiverem cobertos
      const hitSet = new Set(hits.map(h => `${h.kind}:${h.id}`));
      const invalidGroups = new Set();
      for (const h of hits) {
        const item = this.findItem(h.kind, h.id);
        if (item?.groupId && !invalidGroups.has(item.groupId)) {
          const members = this.getGroupMembers(item.groupId);
          if (members.some(m => !hitSet.has(`${m.kind}:${m.id}`))) {
            invalidGroups.add(item.groupId);
          }
        }
      }
      return hits.filter(h => {
        const item = this.findItem(h.kind, h.id);
        return !item?.groupId || !invalidGroups.has(item.groupId);
      });
    }
    return this.expandGroupSelection(hits);
  },

  findItem(kind, id) {
    if (!this.board) return null;
    if (kind === "node") return this.board.nodes.find(n => n.id === id) || null;
    if (kind === "arrow") return this.board.arrows.find(a => a.id === id) || null;
    if (kind === "stroke") return this.board.strokes.find(s => s.id === id) || null;
    if (kind === "cad") return (this.board.cadShapes || []).find(c => c.id === id) || null;
    return null;
  },

  getGroupMembers(groupId) {
    if (!this.board || !groupId) return [];
    const out = [];
    for (const n of this.board.nodes) if (n.groupId === groupId) out.push({ kind: "node", id: n.id });
    for (const a of this.board.arrows) if (a.groupId === groupId) out.push({ kind: "arrow", id: a.id });
    for (const s of this.board.strokes) if (s.groupId === groupId) out.push({ kind: "stroke", id: s.id });
    for (const c of (this.board.cadShapes || [])) if (c.groupId === groupId) out.push({ kind: "cad", id: c.id });
    return out;
  },

  expandGroupSelection(items) {
    const seen = new Set();
    const out = [];
    const add = (sel) => {
      const key = `${sel.kind}:${sel.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(sel);
      }
    };
    for (const sel of items) {
      add(sel);
      const item = this.findItem(sel.kind, sel.id);
      if (item?.groupId) {
        for (const m of this.getGroupMembers(item.groupId)) add(m);
      }
    }
    return out;
  },

  getSelectionGroupInfo() {
    const groupIds = new Set();
    let allGrouped = this.selectedItems.length > 1;
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (item?.groupId) groupIds.add(item.groupId);
      else allGrouped = false;
    }
    return {
      groupIds,
      isSingleGroup: allGrouped && groupIds.size === 1
    };
  },

  groupSelected() {
    if (this.selectedItems.length < 2 || !this.board) return;
    this.pushHistory();
    const gid = this.genId("grp");
    for (const sel of this.selectedItems) {
      const item = this.findItem(sel.kind, sel.id);
      if (item) item.groupId = gid;
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Elementos agrupados.", "info");
  },

  ungroupSelected() {
    if (!this.selectedItems.length || !this.board) return;
    const { groupIds } = this.getSelectionGroupInfo();
    if (!groupIds.size) return;
    this.pushHistory();
    for (const gid of groupIds) {
      for (const m of this.getGroupMembers(gid)) {
        const item = this.findItem(m.kind, m.id);
        if (item) delete item.groupId;
      }
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Grupo desfeito.", "info");
  },

  getHistorySnapshot() {
    return JSON.stringify({
      nodes: this.board.nodes,
      arrows: this.board.arrows,
      strokes: this.board.strokes,
      cadShapes: this.board.cadShapes || [],
      layers: this.board.layers || [],
      animations: this.board.animations || []
    });
  },

  applyHistorySnapshot(snapshot) {
    const state = JSON.parse(snapshot);
    this.board.nodes = state.nodes || [];
    this.board.arrows = state.arrows || [];
    this.board.strokes = state.strokes || [];
    this.board.cadShapes = state.cadShapes || [];
    if (state.layers) this.board.layers = state.layers;
    const rawAnims = Array.isArray(state.animations) ? state.animations : [];
    this.board.animations = window.BoardAnimCore?.normalizeAnimations
      ? window.BoardAnimCore.normalizeAnimations(rawAnims)
      : rawAnims;
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    this.updateToolbarUI();
    if (this._animPoseActive && this._animId && this.getAnimation?.(this._animId)) {
      this.seekAnimation?.(this._animId, this._animTime);
    } else {
      this.clearAnimationPose?.();
    }
    if (this._animTimelineOpen) this.renderAnimTimeline?.();
    if (this._animInspectorEl && !this._animInspectorEl.hidden) this.renderAnimInspector?.();
  },

  pushHistory() {
    if (!this.board) return;
    const snapshot = this.getHistorySnapshot();
    if (this.history.length && this.history[this.history.length - 1] === snapshot) return;
    this.history.push(snapshot);
    if (this.history.length > 40) this.history.shift();
    this.updateToolbarUI();
  },

  undo() {
    if (!this.board || !this.history.length) return;
    const current = this.getHistorySnapshot();
    this.applyHistorySnapshot(this.history.pop());
    this.redoStack.push({ state: current, expected: this.getHistorySnapshot() });
  },

  redo() {
    if (!this.board || !this.redoStack.length) return;
    const current = this.getHistorySnapshot();
    const next = this.redoStack[this.redoStack.length - 1];
    // Se algo mudou desde o desfazer, o refazer não vale mais (um simples clique não conta como mudança)
    if (next.expected !== current) {
      this.redoStack = [];
      return;
    }
    this.redoStack.pop();
    this.history.push(current);
    this.applyHistorySnapshot(next.state);
  },

  hideMarqueeEl() {
    const box = document.getElementById("board-marquee");
    if (box) box.classList.add("hidden");
  },

  updateMarqueeVisual(it) {
    const box = document.getElementById("board-marquee");
    const vp = document.getElementById("board-viewport");
    if (!box || !vp) return;
    const p1 = this.worldToScreen(it.startWx, it.startWy);
    const p2 = this.worldToScreen(it.endWx, it.endWy);
    const left = Math.min(p1.x, p2.x);
    const top = Math.min(p1.y, p2.y);
    const width = Math.abs(p2.x - p1.x);
    const height = Math.abs(p2.y - p1.y);
    const isBlueWindow = it.endWx < it.startWx;

    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
    box.style.width = `${width}px`;
    box.style.height = `${height}px`;
    box.style.border = isBlueWindow ? "1.5px solid #2563eb" : "1.5px dashed #eab308";
    box.style.background = isBlueWindow ? "rgba(37, 99, 235, 0.14)" : "rgba(234, 179, 8, 0.16)";
    box.classList.remove("hidden");
  },

  syncSelectionDOMClasses() {
    const single = this.getSingleSelected();
    const locked = single?.kind === "node" && this.board.nodes.some(n => n.id === single.id && (n.type === "frame" && n.sizeLocked !== false || this.isLocked(n)));
    const handleNodeId = single?.kind === "node" && !locked && this.editingNodeId !== single.id ? single.id : null;

    document.querySelectorAll("#board-nodes > .board-node[data-node-id]").forEach(el => {
      const id = el.dataset.nodeId;
      const isSel = this.isItemSelected("node", id);
      el.classList.toggle("is-selected", isSel);

      const shouldHaveHandles = id === handleNodeId;
      const existingHandles = el.querySelectorAll(".board-resize-handle");
      if (shouldHaveHandles && existingHandles.length === 0) {
        const frag = document.createDocumentFragment();
        for (const h of this.RESIZE_HANDLES) {
          const hd = document.createElement("div");
          hd.setAttribute("data-resize-handle", h.dir);
          hd.setAttribute("data-node-id", id);
          hd.setAttribute("style", h.style);
          hd.className = "board-resize-handle";
          frag.appendChild(hd);
        }
        el.appendChild(frag);
      } else if (!shouldHaveHandles && existingHandles.length > 0) {
        existingHandles.forEach(h => h.remove());
      }
    });

    const emptyHint = document.getElementById("board-empty-hint");
    if (emptyHint && this.board) {
      const isEmpty = !this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length;
      emptyHint.classList.toggle("hidden", !isEmpty);
    }
    this.renderSvgLayer();
    this.renderContextBar();
  },

  // Cópias soltas do que está selecionado (grupos inteiros), para copiar e para duplicar
  cloneSelection() {
    if (!this.board || !this.selectedItems.length) return null;
    const expanded = this.expandGroupSelection(this.selectedItems);
    const nodes = [];
    const arrows = [];
    const strokes = [];
    const cadShapes = [];

    for (const sel of expanded) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item) continue;
      const clone = JSON.parse(JSON.stringify(item));
      if (sel.kind === "node") nodes.push(clone);
      else if (sel.kind === "arrow") arrows.push(clone);
      else if (sel.kind === "stroke") strokes.push(clone);
      else if (sel.kind === "cad") cadShapes.push(clone);
    }

    const totalCount = nodes.length + arrows.length + strokes.length + cadShapes.length;
    return totalCount ? { nodes, arrows, strokes, cadShapes, totalCount } : null;
  },

  copySelected() {
    const copied = this.cloneSelection();
    if (!copied) return;
    const { totalCount } = copied;
    this.clipboard = { ...copied, pasteCount: 0 };
    this.clipboardPreferBoard = true;
    showToast(
      totalCount === 1 ? "1 elemento copiado." : `${totalCount} elementos copiados.`,
      "info"
    );
  },

  pasteFromClipboard() {
    if (!this.board || !this.clipboard || !this.clipboard.totalCount) return;
    this.clipboard.pasteCount += 1;
    const count = this.insertCopies(this.clipboard, 28 * this.clipboard.pasteCount);
    showToast(count === 1 ? "1 elemento colado." : `${count} elementos colados.`, "success");
  },

  // Põe na Lousa as cópias de `source`, deslocadas, e as deixa selecionadas. Devolve quantas são
  insertCopies(source, offset) {
    this.pushHistory();
    const nodeIdMap = new Map();
    const groupIdMap = new Map();
    const mapGroupId = (oldGid) => {
      if (!oldGid) return undefined;
      if (!groupIdMap.has(oldGid)) groupIdMap.set(oldGid, this.genId("grp"));
      return groupIdMap.get(oldGid);
    };

    const newSelection = [], copies = [];

    for (const src of source.nodes) {
      const copy = JSON.parse(JSON.stringify(src));
      const newId = this.genId("node");
      nodeIdMap.set(src.id, newId);
      copy.id = newId;
      copy.x = Math.round((copy.x || 0) + offset);
      copy.y = Math.round((copy.y || 0) + offset);
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.board.nodes.push(copy);
      copies.push(copy);
      newSelection.push({ kind: "node", id: newId });
    }

    const arrowIdMap = new Map(source.arrows.map(src => [src.id, this.genId("arr")]));
    for (const src of source.arrows) {
      const copy = JSON.parse(JSON.stringify(src));
      const newId = arrowIdMap.get(src.id);
      copy.id = newId;
      copy.x1 = Math.round((copy.x1 || 0) + offset);
      copy.y1 = Math.round((copy.y1 || 0) + offset);
      copy.x2 = Math.round((copy.x2 || 0) + offset);
      copy.y2 = Math.round((copy.y2 || 0) + offset);
      if (Array.isArray(copy.waypoints)) {
        copy.waypoints = copy.waypoints.map(w => ({ x: Math.round(w.x + offset), y: Math.round(w.y + offset) }));
      }
      if (Array.isArray(copy.curvePoints)) {
        copy.curvePoints = copy.curvePoints.map(p => ({ x: Math.round(p.x + offset), y: Math.round(p.y + offset) }));
      }
      if (copy.startBind?.nodeId) {
        if (nodeIdMap.has(copy.startBind.nodeId)) {
          copy.startBind.nodeId = nodeIdMap.get(copy.startBind.nodeId);
        } else {
          delete copy.startBind;
        }
      }
      // Presa em outra seta: só continua se a outra foi copiada junto
      for (const bind of ["startBind", "endBind"]) {
        if (!copy[bind]?.arrowId) continue;
        if (arrowIdMap.has(copy[bind].arrowId)) copy[bind].arrowId = arrowIdMap.get(copy[bind].arrowId);
        else delete copy[bind];
      }
      if (copy.endBind?.nodeId) {
        if (nodeIdMap.has(copy.endBind.nodeId)) {
          copy.endBind.nodeId = nodeIdMap.get(copy.endBind.nodeId);
        } else {
          delete copy.endBind;
        }
      }
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.board.arrows.push(copy);
      copies.push(copy);
      newSelection.push({ kind: "arrow", id: newId });
    }

    for (const src of source.strokes) {
      const copy = JSON.parse(JSON.stringify(src));
      const newId = this.genId("stk");
      copy.id = newId;
      if (Array.isArray(copy.points)) {
        copy.points = copy.points.map(([px, py]) => [Number((px + offset).toFixed(1)), Number((py + offset).toFixed(1))]);
      }
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.board.strokes.push(copy);
      copies.push(copy);
      newSelection.push({ kind: "stroke", id: newId });
    }

    for (const src of (source.cadShapes || [])) {
      const newId = this.genId("cad");
      const copy = this.cloneCadShape ? this.cloneCadShape(src, offset, offset, newId) : JSON.parse(JSON.stringify(src));
      copy.id = newId;
      if (copy.groupId) copy.groupId = mapGroupId(copy.groupId);
      this.ensureBoardCadShapes?.().push(copy);
      copies.push(copy);
      newSelection.push({ kind: "cad", id: newId });
    }

    this.raiseCopies(copies);
    this.selectedItems = this.expandGroupSelection(newSelection);
    this.syncBoundArrows();
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    return newSelection.length;
  },

  // Não passa pela área de cópia: o que a pessoa copiou antes continua lá
  duplicateSelected() {
    const copies = this.cloneSelection();
    if (copies) this.insertCopies(copies, 28);
  },

  deleteSelected() {
    if (!this.selectedItems.length || !this.board) return;
    const free = this.selectedItems.filter(s => !this.isLocked(this.findItem(s.kind, s.id)));
    if (free.length < this.selectedItems.length) showToast(free.length ? "Os elementos travados ficaram." : "Está travado: destrave para apagar.", "info");
    if (!free.length) return;
    this.selectedItems = free;
    this.pushHistory();
    this.fadeOutElements(this.selectedItems);
    const nodeIds = new Set(this.selectedItems.filter(s => s.kind === "node").map(s => s.id));
    const arrowIds = new Set(this.selectedItems.filter(s => s.kind === "arrow").map(s => s.id));
    const strokeIds = new Set(this.selectedItems.filter(s => s.kind === "stroke").map(s => s.id));
    const cadIds = new Set(this.selectedItems.filter(s => s.kind === "cad").map(s => s.id));
    if (nodeIds.size) this.board.nodes = this.board.nodes.filter(n => !nodeIds.has(n.id));
    if (arrowIds.size) this.board.arrows = this.board.arrows.filter(a => !arrowIds.has(a.id));
    if (strokeIds.size) this.board.strokes = this.board.strokes.filter(s => !strokeIds.has(s.id));
    if (cadIds.size) this.board.cadShapes = (this.board.cadShapes || []).filter(c => !cadIds.has(c.id));
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.refreshCppFlowOutputs(true);
    this.updateToolbarUI();
    this.checkCustomShapeBounds?.();
  },

  confirmClear() {
    if (!this.board) return;
    if (!this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length && !(this.board.cadShapes?.length)) {
      showToast("A lousa já está vazia.", "info");
      return;
    }
    const kept = item => this.isLocked(item); // o que está travado fica
    this.pushHistory();
    this.fadeOutElements([
      ...this.board.nodes.filter(i => !kept(i)).map(n => ({ kind: "node", id: n.id })),
      ...this.board.arrows.filter(i => !kept(i)).map(a => ({ kind: "arrow", id: a.id })),
      ...this.board.strokes.filter(i => !kept(i)).map(s => ({ kind: "stroke", id: s.id })),
      ...(this.board.cadShapes || []).filter(i => !kept(i)).map(c => ({ kind: "cad", id: c.id }))
    ]);
    this.board.nodes = this.board.nodes.filter(kept);
    this.board.arrows = this.board.arrows.filter(kept);
    this.board.strokes = this.board.strokes.filter(kept);
    this.board.cadShapes = (this.board.cadShapes || []).filter(kept);
    this.clearSelection();
    this.editingNodeId = null;
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Lousa limpa (use Desfazer para restaurar).", "info");
  }
});
