// PaperDash BoardEditor - board-clipboard.js
Object.assign(BoardEditor, {
  isItemSelected(kind, id) {
    const list = this.selectedItems;
    if (list.length < 12) return list.some(it => it.kind === kind && it.id === id);
    let had = this._selectedKeys;
    if (had?.list !== list || had.size !== list.length) had = this._selectedKeys = { list, size: list.length, keys: new Set(list.map(it => `${it.kind}:${it.id}`)) };
    return had.keys.has(`${kind}:${id}`);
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
    const hits = [], near = { node: [], arrow: [], stroke: [], cad: [] };
    for (const kind in near) this.listIndex(kind);
    for (const e of this.entriesIn(box.minX, box.minY, box.maxX, box.maxY)) if (!this.isHidden(e.item)) near[e.kind].push(e.item);
    const containsBox = (b) => b && box.minX <= b.minX && box.minY <= b.minY && box.maxX >= b.maxX && box.maxY >= b.maxY;
    const overlapsBox = (b) => b && !(b.maxX < box.minX || b.minX > box.maxX || b.maxY < box.minY || b.minY > box.maxY);

    for (const n of near.node) {
      const b = this.getElementBox("node", n);
      // Um retângulo aberto dentro de uma região não a escolhe
      if (n.type === "frame" && box.minX > n.x && box.minY > n.y && box.maxX < n.x + n.w && box.maxY < n.y + n.h) continue;
      if (requireFull ? containsBox(b) : overlapsBox(b)) {
        hits.push({ kind: "node", id: n.id });
      }
    }
    for (const a of near.arrow) {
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
    for (const s of near.stroke) {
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
    for (const c of near.cad) {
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
      const invalidGroups = new Set(), okGroups = new Set();
      for (const h of hits) {
        const item = this.findItem(h.kind, h.id);
        if (item?.groupId && !invalidGroups.has(item.groupId) && !okGroups.has(item.groupId)) {
          const members = this.getGroupMembers(item.groupId);
          okGroups.add(item.groupId);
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
    const seen = new Set(), groups = new Set();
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
      if (item?.groupId && !groups.has(item.groupId)) {
        groups.add(item.groupId);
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
      if (item) { item.groupId = gid; delete item.groupLabel; }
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
        if (item) { delete item.groupId; delete item.groupLabel; }
      }
    }
    this.scheduleSave();
    this.renderNodesAndSvg();
    this.updateToolbarUI();
    showToast("Grupo desfeito.", "info");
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

  // Mostra na tela o que está selecionado agora. Só quem entrou na seleção ou saiu dela é refeito
  syncSelectionDOMClasses() {
    const live = this.liveView();
    if (!live) return;
    this.showEmptyHint();
    if (this.isFar()) this.syncFarSelection(live);
    const changed = [];
    for (const one of live.node.values()) this.markSelected(one);
    for (const kind of ["arrow", "stroke", "cad"]) for (const one of live[kind].values()) if (one.selected !== this.isItemSelected(kind, one.id)) changed.push([kind, one.item]);
    if (changed.length) this.paintItems(changed, { overlay: false });
    this.paintOverlay(live);
    window.BoardLayers?.refresh();
    this.renderContextBar();
  },

  // O que está selecionado (grupos inteiros), sem copiar
  selectionLists() {
    if (!this.board || !this.selectedItems.length) return null;
    const out = { nodes: [], arrows: [], strokes: [], cadShapes: [], totalCount: 0 }, LIST = { node: "nodes", arrow: "arrows", stroke: "strokes", cad: "cadShapes" };
    for (const sel of this.expandGroupSelection(this.selectedItems)) {
      const item = this.findItem(sel.kind, sel.id);
      if (!item) continue;
      out[LIST[sel.kind]].push(item);
      out.totalCount++;
    }
    return out.totalCount ? out : null;
  },

  copySelected() {
    const picked = this.selectionLists();
    if (!picked) return;
    const { totalCount } = picked, copied = { totalCount, pasteCount: 0 };
    for (const key of ["nodes", "arrows", "strokes", "cadShapes"]) copied[key] = this.cloneValue(picked[key]);
    this.clipboard = copied;
    this.clipboardPreferBoard = true;
    showToast(totalCount === 1 ? "1 elemento copiado." : `${this.countText(totalCount)} copiados.`, "info");
  },

  pasteFromClipboard() {
    if (!this.board || !this.clipboard || !this.clipboard.totalCount) return;
    return this.ifFits(this.clipboard.totalCount, () => {
      this.clipboard.pasteCount += 1;
      const told = count => {
        if (count) showToast(count === 1 ? "1 elemento colado." : `${this.countText(count)} colados.`, "success");
        else this.clipboard.pasteCount -= 1;
      };
      const result = this.insertCopies(this.clipboard, 28 * this.clipboard.pasteCount);
      if (typeof result === "number") told(result);
      else return result.then(told);
    });
  },

  // Põe na Lousa as cópias de `source`, deslocadas, e as deixa selecionadas. Devolve quantas são, ou uma promessa disso quando são
  // muitas (motor/board-bulk.js)
  insertCopies(source, offset) {
    return this.runSteps(source.totalCount, `Colando ${this.countText(source.totalCount)}`, this.copySteps(source, offset));
  },

  // Não passa pela área de cópia: o que a pessoa copiou antes continua lá
  duplicateSelected() {
    const picked = this.selectionLists();
    if (picked) return this.ifFits(picked.totalCount, () => this.insertCopies(picked, 28));
  },

  deleteSelected() {
    if (!this.selectedItems.length || !this.board) return;
    const free = this.selectedItems.filter(s => !this.isLocked(this.findItem(s.kind, s.id)));
    if (free.length < this.selectedItems.length) showToast(free.length ? "Os elementos travados ficaram." : "Está travado: destrave para apagar.", "info");
    if (!free.length) return;
    this.selectedItems = free;
    return this.runSteps(free.length, `Apagando ${this.countText(free.length)}`, this.removeSteps(free));
  },

  confirmClear() {
    if (!this.board) return;
    if (!this.board.nodes.length && !this.board.arrows.length && !this.board.strokes.length && !(this.board.cadShapes?.length)) {
      showToast("A lousa já está vazia.", "info");
      return;
    }
    // O que está travado fica
    const refs = this.elementLists().flatMap(([kind, list]) => list.filter(i => !this.isLocked(i)).map(i => ({ kind, id: i.id })));
    const told = () => showToast("Lousa limpa (use Desfazer para restaurar).", "info");
    if (!refs.length) return told();
    const result = this.runSteps(refs.length, `Apagando ${this.countText(refs.length)}`, this.removeSteps(refs));
    if (typeof result === "number") told();
    else return result.then(count => { if (count) told(); });
  }
});
