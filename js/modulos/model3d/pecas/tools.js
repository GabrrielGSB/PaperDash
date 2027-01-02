// Fase 2 da Modelagem 3D: furo, grupo e operações booleanas, alinhar, espelhar, repetir,
// encaixe em face, régua e exportação. Completa o window.Model3DStudio.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000;

  // Ícones dos menus circulares; "#texto" vira um rótulo curto no lugar do desenho
  const ICON = {
    translate: "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
    rotate: "M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5",
    scale: "M14 4h6v6M20 4l-7 7M4 14v6h6M4 20l7-7",
    hole: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    solid: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8 12h8M12 8v8",
    mirror: "M12 3v18M9 7L4 12l5 5zM15 7l5 5-5 5z",
    repeat: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6",
    stick: "M4 20h16M9 4h6v10H9zM12 14v6",
    remove: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5",
    group: "M4 4h11v5h5v11H9v-5H4z",
    subtract: "M4 4h11v5H9v6H4zM20 10v2M20 15v2M20 20h-2M15 20h-2M10 20v-2M17 9h3M9 17v1",
    intersect: "M9 9h6v6H9zM4 8V4h4M12 4h3v2M20 16v4h-4M12 20H9v-2M4 12v3h2M20 12V9h-2",
    ungroup: "M3 3h8v8H3zM13 13h8v8h-8z",
    align: "M4 3v18M8 7h12v4H8zM8 14h8v4H8z",
    import: "M12 4v11M7.5 11L12 15.5 16.5 11M4 17v3h16v-3",
  };

  Object.assign(window.Model3DStudio, {
    RADIAL_ICONS: ICON,
    tool: null, // { type: "stick", id }
    repeat: { count: 3, x: 30, y: 0, z: 0, cx: 0, cy: 0 },
    snap: parseFloat(localStorage.getItem("paperdash-model3d-snap") ?? "1"),

    selectedList() {
      return this.selection.map((id) => this.model.features.find((f) => f.id === id)).filter(Boolean);
    },

    // Buffers de STL usados pela peça (e pelos filhos dela)
    meshesFor(features) {
      const out = {};
      const walk = (f) => {
        if (f.type === "mesh") out[f.params.mesh] = this.model.meshes?.[f.params.mesh];
        f.children?.forEach(walk);
      };
      features.forEach(walk);
      return out;
    },

    // Junta as peças em volta do meio da mesa, sem encostar, com o centro de massa de todas no centro.
    // Com `onlySelected` (Shift no botão), só as escolhidas se mexem; as outras ficam onde estão.
    // A altura não muda; peças ligadas por junta
    // (e furos por cima de uma peça) andam juntos, para não desmontar o que foi montado
    centerParts(onlySelected) {
      const chosen = new Set(this.selection);
      if (onlySelected && !chosen.size) return showToast("Selecione as peças para centralizar.", "info");
      const GAP = 5;
      const items = this.model.features.filter((f) => !this.isFlat(f) && this.isShown(f))
        .map((f) => ({ f, box: this.view.boundsOf(f.id) })).filter((i) => i.box);
      if (!items.length) return showToast("Não há peças para centralizar.", "info");
      const over = (a, b) => [0, 1, 2].every((k) => a.min[k] < b.max[k] && b.min[k] < a.max[k]);
      const members = (j) => (j.type === "group" ? j.parts.map((p) => p.id) : [j.parent, j.child]);
      const tied = (a, b) => (this.model.joints || []).some((j) => members(j).includes(a.f.id) && members(j).includes(b.f.id))
        || ((a.f.hole || b.f.hole) && over(a.box, b.box));
      const blocks = [];
      for (const item of items) {
        const linked = blocks.filter((block) => block.some((other) => tied(item, other)));
        for (const block of linked) blocks.splice(blocks.indexOf(block), 1);
        blocks.push([item, ...linked.flat()]);
      }
      // Um bloco com alguma peça escolhida vai inteiro, para não desmontar
      if (onlySelected) blocks.splice(0, blocks.length, ...blocks.filter((block) => block.some((i) => chosen.has(i.f.id))));
      if (!blocks.length) return showToast("Não há peças para centralizar.", "info");
      // Cada bloco: o retângulo que ocupa na mesa e a massa (furos não pesam), com o centro dela
      const sized = blocks.map((block) => {
        const low = [0, 1].map((k) => Math.min(...block.map((i) => i.box.min[k])));
        const high = [0, 1].map((k) => Math.max(...block.map((i) => i.box.max[k])));
        const weights = block.map((i) => (i.f.hole ? 0 : i.box.volume * this.densityOf(i.f)));
        const mass = weights.reduce((s, v) => s + v, 0);
        const com = [0, 1].map((k) => (mass ? block.reduce((s, i, n) => s + i.box.center[k] * weights[n], 0) / mass : (low[k] + high[k]) / 2));
        const size = [high[0] - low[0], high[1] - low[1]];
        return { block, low, size, mass, offset: [com[0] - low[0], com[1] - low[1]] };
      }).sort((a, b) => b.mass - a.mass || b.size[0] * b.size[1] - a.size[0] * a.size[1]);
      // Da mais pesada para a mais leve, cada uma encosta (com folga) numa já colocada, no lugar que deixa a
      // massa dela mais perto do centro de massa do conjunto: o grupo cresce redondo, em volta do meio
      const placed = [];
      let total = 0;
      const sum = [0, 0];
      for (const s of sized) {
        const goal = total ? sum.map((v) => v / total) : [0, 0];
        let best = placed.length ? null : [-s.offset[0], -s.offset[1]], score = Infinity;
        // Posições candidatas em cada eixo: depois, antes, ou alinhada (começo, meio, fim) com cada colocada
        const along = (p, k) => [p.at[k] + p.size[k] + GAP, p.at[k] - s.size[k] - GAP, p.at[k], p.at[k] + (p.size[k] - s.size[k]) / 2, p.at[k] + p.size[k] - s.size[k], goal[k] - s.offset[k]];
        const xs = placed.flatMap((p) => along(p, 0)), ys = placed.flatMap((p) => along(p, 1));
        for (const x of new Set(xs)) {
          for (const y of new Set(ys)) {
            const far = Math.hypot(x + s.offset[0] - goal[0], y + s.offset[1] - goal[1]);
            if (far >= score) continue;
            if (placed.some((p) => x < p.at[0] + p.size[0] + GAP - 1e-6 && p.at[0] < x + s.size[0] + GAP - 1e-6
              && y < p.at[1] + p.size[1] + GAP - 1e-6 && p.at[1] < y + s.size[1] + GAP - 1e-6)) continue;
            best = [x, y];
            score = far;
          }
        }
        placed.push({ ...s, at: best });
        total += s.mass;
        sum[0] += (best[0] + s.offset[0]) * s.mass;
        sum[1] += (best[1] + s.offset[1]) * s.mass;
      }
      // Por fim o centro de massa de tudo vai para o meio da mesa
      const middle = [0, 1].map((k) => (total ? sum[k] / total
        : (Math.min(...placed.map((p) => p.at[k])) + Math.max(...placed.map((p) => p.at[k] + p.size[k]))) / 2));
      const moves = new Map();
      for (const p of placed) {
        for (const i of p.block) moves.set(i.f.id, [0, 1].map((k) => p.at[k] - middle[k] - p.low[k]));
      }
      this.stepNote = { kind: "center", label: onlySelected ? "Centralizar selecionadas" : "Centralizar peças" };
      this.change((list) => list.forEach((f) => {
        const move = moves.get(f.id);
        if (move) f.position = [round(f.position[0] + move[0]), round(f.position[1] + move[1]), f.position[2]];
      }));
      this.stepNote = null;
      this.refresh();
    },

    toggleHole() {
      const ids = new Set(this.selection);
      const makeHole = !this.selectedList().every((f) => f.hole);
      this.change((list) => list.forEach((f) => { if (ids.has(f.id)) f.hole = makeHole; }));
    },

    // Cópia da peça sem as contas de posição
    unpinned(f) {
      const copy = clone(f);
      return this.unpin ? this.unpin(copy) : copy;
    },

    groupOf(parts, op) {
      const center = [0, 1, 2].map((i) => round(parts.reduce((s, f) => s + f.position[i], 0) / parts.length));
      const label = { group: "Grupo", subtract: "Subtração", intersect: "Interseção", component: "Componente" }[op];
      return {
        id: this.uid("f"), type: "group", name: `${label} ${this.model.features.filter((f) => f.params.op === op).length + 1}`,
        params: { op, k: 1 }, position: center, rotation: [0, 0, 0], visible: true,
        hole: op === "group" && parts.every((f) => f.hole),
        children: parts.map((f) => ({ ...this.unpinned(f), position: f.position.map((v, i) => round(v - center[i])), visible: true })),
      };
    },

    combine(op) {
      const parts = this.selectedList().filter((f) => !this.isFlat(f));
      if (parts.some((f) => this.isFreeForm?.(f))) return showToast("Converta a forma livre em sólido primeiro (botão direito nela).", "info");
      if (op !== "component" && parts.some((f) => this.isSurface(f))) return showToast("Superfícies não se unem nem se subtraem: costure ou engrosse primeiro.", "info");
      if (parts.length < 2) return showToast("Selecione duas ou mais peças (Shift + clique).", "info");
      // Um componente entre os escolhidos recebe os outros como mais corpos
      const home = op === "component" && parts.find((f) => f.type === "group" && f.params.op === "component");
      if (home) {
        const joining = parts.filter((f) => f !== home);
        const ids = new Set(joining.map((f) => f.id));
        this.selection = [home.id];
        return this.change((list) => {
          list.find((f) => f.id === home.id).children.push(...joining.map((f) => ({ ...this.unpinned(f), position: f.position.map((v, i) => round(v - home.position[i])), visible: true })));
          list.splice(0, list.length, ...list.filter((f) => !ids.has(f.id)));
        });
      }
      const group = this.groupOf(parts, op);
      const ids = new Set(parts.map((f) => f.id));
      this.selection = [group.id];
      this.change((list) => {
        list.splice(0, list.length, ...list.filter((f) => !ids.has(f.id)), group);
      });
    },

    // Mostra ou esconde um corpo dentro do componente
    toggleBody(path) {
      this.change(() => {
        const body = this.resolve(path);
        const siblings = this.resolve(path.slice(0, -1)).children;
        if (body.visible !== false && siblings.filter((c) => c.visible !== false && !c.hole).length < 2) return showToast("Deixe pelo menos um corpo à vista.", "info");
        body.visible = body.visible === false;
      });
      this.refresh();
    },

    // Devolve um corpo à lista, no mesmo lugar em que estava
    takeOutBody(path) {
      const home = this.model.features.find((f) => f.id === path[0]);
      const body = this.resolve(path);
      if (!home || !body) return;
      if (home.children.length < 3) return this.ungroupOne(home.id);
      const out = { ...clone(body), ...this.view.compose(home, body), id: this.uid("f"), visible: true };
      this.childPath = null;
      this.selection = [out.id];
      this.change((list) => {
        const f = list.find((i) => i.id === home.id);
        f.children = f.children.filter((c) => c.id !== body.id);
        list.push(out);
      });
    },

    ungroupOne(id) {
      this.childPath = null;
      this.selection = [id];
      this.ungroup();
    },

    ungroup() {
      const group = this.selected();
      if (!group?.children) return;
      // A escala por eixo não passa para peças giradas lá dentro
      if (["sx", "sy", "sz"].some((key) => (group.params[key] ?? 1) !== 1)) return showToast("Volte a escala de cada eixo para 1 antes de desfazer o grupo.", "info");
      const k = group.params.k || 1;
      const children = group.children.map((child) => {
        const c = clone(child);
        Object.assign(c, this.view.compose(group, child));
        if (k !== 1) {
          if (c.children || c.type === "mesh" || c.type === "form") c.params.k = round((c.params.k || 1) * k);
          else for (const key of Object.keys(c.params)) c.params[key] = round(c.params[key] * k);
        }
        c.id = this.uid("f");
        return c;
      });
      this.selection = children.map((c) => c.id);
      this.change((list) => list.splice(list.findIndex((f) => f.id === group.id), 1, ...children));
    },

    // Caixa que envolve todas as peças selecionadas
    selectionBox() {
      const boxes = this.selection.map((id) => this.view.bounds(id)).filter(Boolean);
      if (!boxes.length) return null;
      return {
        min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))),
        max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i]))),
      };
    },

    // where: -1 pelo menor lado, 0 pelo centro, 1 pelo maior
    align(axis, where) {
      const all = this.selectionBox();
      if (!all || this.selection.length < 2) return showToast("Selecione duas ou mais peças para alinhar.", "info");
      const pick = (b) => (where < 0 ? b.min[axis] : where > 0 ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2);
      const target = pick(all);
      const moves = new Map(this.selection.map((id) => [id, this.view.bounds(id)]));
      this.change((list) => list.forEach((f) => {
        const box = moves.get(f.id);
        if (box) f.position[axis] = round(f.position[axis] + target - pick(box));
      }));
    },

    mirror(axis) {
      const box = this.selectionBox();
      if (!box) return;
      const center = (box.min[axis] + box.max[axis]) / 2;
      const ids = new Set(this.selection);
      this.change((list) => list.forEach((f) => {
        if (ids.has(f.id)) Object.assign(f, this.view.mirrored(f, axis, center));
      }));
    },

    repeatSelected(circular) {
      const parts = this.selectedList();
      const { count, x, y, z, cx, cy } = this.repeat;
      const total = Math.min(50, Math.max(2, Math.round(count)));
      if (!parts.length) return;
      const copies = [];
      for (let n = 1; n < total; n++) {
        for (const src of parts) {
          const copy = this.unpinned(src);
          copy.id = this.uid("f");
          copy.name = `${src.name} ${n + 1}`;
          if (circular) Object.assign(copy, this.view.turned(src, (360 / total) * n, [cx, cy]));
          else copy.position = src.position.map((v, i) => round(v + [x, y, z][i] * n));
          copies.push(copy);
        }
      }
      this.change((list) => list.push(...copies));
    },

    /* ---------------- ferramentas de clique: encostar e régua ---------------- */
    setTool(tool) {
      if (tool) this.closeTool?.();
      this.cancelPlanePick?.();
      this.cancelExtrude?.();
      this.cancelRevolve?.();
      this.cancelOperation?.();
      this.clearRefine?.();
      this.clearForm?.();
      const was = this.tool;
      this.tool = tool;
      this.view.setPickMode(tool?.type === "form" ? { only: "form-cage" } : tool?.type === "stick" ? { skip: tool.id, dot: true } : tool?.type === "joint" ? (tool.from ? { skip: tool.child, dot: true } : { only: tool.child, dot: true }) : tool?.type === "refine" ? { only: tool.id, dot: tool.kind === "thread" } : null);
      this.showHint();
      this.updateMeasures?.();
      this.updateJointMarks?.();
      // Ferramenta aberta por uma face, aresta ou vértice: ao terminar, a peça não fica selecionada
      if (was?.element && !tool) { this.selection = []; this.refresh(); }
    },

    showHint(message) {
      const hint = this.root?.querySelector(".m3d-hint");
      if (!hint) return;
      const text = message || this.tool?.hint || (this.tool?.type === "stick" ? "Clique no vértice, aresta ou face onde a peça vai encostar · Esc cancela" : "");
      hint.textContent = text;
      hint.hidden = !text;
    },

    // Clique na cena: primeiro a ferramenta ativa, depois a seleção
    pick(id, additive, hit) {
      if (this.planePick) {
        // Um plano de construção também serve para desenhar
        const plane = id && this.model.features.find((f) => f.id === id && f.type === "plane");
        return plane ? this.openPickedPlane({ plane: { position: plane.position, rotation: plane.rotation }, onFace: null }) : this.pickSketchFace(hit);
      }
      if (this.operating) return this.operationPick(id, hit);
      // Editando uma forma livre, o clique é da gaiola (formcage.js)
      if (this.tool?.type === "form") return;
      if (this.tool?.type === "refine") return this.refinePick(hit);
      if (this.tool?.type === "joint") return this.jointPick(id, hit);
      if (this.tool?.type === "stick") {
        const target = this.tool.id;
        // O destaque (vértice, aresta ou face) vale mais que o ponto exato do clique
        const spot = hit?.element?.() || (hit?.point && id !== target ? hit : null);
        if (!spot) return;
        const position = this.view.stickTo(target, spot.point, spot.normal);
        this.setTool(null);
        this.selection = [target];
        this.change((list) => { const f = list.find((i) => i.id === target); if (f && position) f.position = position.map(round); });
        return this.refresh();
      }
      this.select(id, additive);
    },

    /* ---------------- régua ---------------- */
    updateRuler() {
      const visible = this.selectedList().filter((f) => this.isShown(f) && !this.isFlat(f)).map((f) => f.id);
      this.view.setMeasure(this.model.ruler || null, visible, this.model.rulerCenter, this.rulerModes());
      this.root?.querySelector('[data-act="ruler"]')?.classList.toggle("on", !!this.model.ruler);
    },

    // Posição da régua é do modelo, mas não entra no desfazer
    placeRuler(origin) {
      this.model.ruler = origin;
      this.save();
      this.updateRuler();
    },

    // Medições liga/desliga; só a de fora a fora vem ligada
    rulerModes() {
      return { outer: this.model.rulerOuter !== false, inner: !!this.model.rulerInner, mid: !!this.model.rulerMid };
    },

    openRulerMenu(x, y) {
      const modes = this.rulerModes();
      const toggle = (id, label, icon) => [id, `${label}: ${modes[id] ? "ligado" : "desligado"}`, icon];
      this.openRadial(x, y, [
        ["edge", "Régua até a borda", "M4 4v16M4 12h8M12 7h8v10h-8z"],
        ["center", "Régua até o centro", "M4 4v16M4 12h12M16 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM16 4v3M16 17v3M21 12h-2"],
        toggle("outer", "Fora a fora", "M3 4v16M21 4v16M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3"),
        toggle("inner", "Dentro a dentro", "M4 4v16M20 4v16M8 12h8M10 9l-3 3 3 3M14 9l3 3-3 3"),
        toggle("mid", "Centro a centro", "M5 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM8 12h8M5 4v3M19 4v3"),
        ["remove", "Guardar a régua", ICON.remove],
      ], (choice) => {
        if (choice === "remove") return this.placeRuler(null);
        if (choice === "edge" || choice === "center") this.model.rulerCenter = choice === "center";
        else this.model[{ outer: "rulerOuter", inner: "rulerInner", mid: "rulerMid" }[choice]] = !modes[choice];
        this.save();
        this.updateRuler();
      }, [this.model.rulerCenter ? "center" : "edge", ...Object.keys(modes).filter((id) => modes[id])]);
    },

    // Segurar o botão e arrastar até a grade; um clique guarda a régua que já está lá
    startRulerDrag(e) {
      const button = e.target.closest('[data-act="ruler"]');
      if (!button || e.button !== 0) return;
      e.preventDefault();
      try { button.setPointerCapture(e.pointerId); } catch (_) {}
      const before = this.model.ruler || null;
      let moved = false, point = null;
      const move = (ev) => {
        if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 6) return;
        moved = true;
        point = this.view.pointOnGround(ev.clientX, ev.clientY);
        this.model.ruler = point || before;
        this.updateRuler();
      };
      const end = () => {
        button.removeEventListener("pointermove", move);
        if (moved) {
          this.model.ruler = before;
          this.placeRuler(point || before);
        } else if (before) this.placeRuler(null);
        else {
          this.showHint("Segure o botão Régua e arraste até a grade");
          setTimeout(() => this.showHint(), 2500);
        }
      };
      button.addEventListener("pointermove", move);
      button.addEventListener("lostpointercapture", end, { once: true });
    },

    // Número editado na régua: "d" move as peças; "w" redimensiona mantendo o lado próximo da régua
    editDimension(kind, axis, value, box) {
      if (!box) return;
      const parts = this.selectedList();
      // Vão entre duas peças: a primeira fica parada e a segunda se afasta ou aproxima
      // "g" é o vão entre elas; "c", a distância entre os centros
      if (kind === "g" || kind === "c") {
        const gap = (kind === "g" ? box.gaps : box.mids)?.[axis];
        const second = parts[1];
        if (!gap || !second || value < 0) return;
        const delta = (value - gap.value) * gap.sign;
        return this.change((list) => {
          const f = list.find((i) => i.id === second.id);
          f.position[axis] = round(f.position[axis] + delta);
        });
      }
      if (kind === "d") {
        const delta = value - box.dist[axis];
        const ids = new Set(parts.map((f) => f.id));
        return this.change((list) => list.forEach((f) => {
          if (ids.has(f.id)) f.position[axis] = round(f.position[axis] + delta);
        }));
      }
      const f = parts[0];
      if (!box.single || !f || value < 0.001 || box.size[axis] < 1e-6) return;
      const local = this.view.localAxis(f.rotation, axis);
      // Nas formas redondas, partir da medida exata: a malha na tela é um pouco menor
      const p = f.params;
      const exact = local < 0 ? null
        : f.type === "cylinder" ? [2 * p.r, 2 * p.r, p.h][local]
        : f.type === "cone" ? [2 * Math.max(p.r1, p.r2), 2 * Math.max(p.r1, p.r2), p.h][local]
        : f.type === "sphere" ? 2 * p.r
        : null;
      const ratio = value / (exact || box.size[axis]);
      const uniform = local < 0 || ["sphere", "torus", "mesh", "revolve", "sweep", "loft", "pipe", "coil", "standard"].includes(f.type) || !!f.children;
      const round_ = !uniform && (f.type === "cylinder" || f.type === "cone") && local < 2;
      const scale = [0, 1, 2].map((i) => (uniform || i === local || (round_ && i < 2) ? ratio : 1));
      // Desloca o centro para o lado oposto ao da régua (na altura, a base fica no lugar)
      const position = f.position.map((v, i) => {
        const axisLocal = this.view.localAxis(f.rotation, i);
        const factor = uniform ? ratio : scale[axisLocal];
        const center = (box.min[i] + box.max[i]) / 2;
        if (box.fromCenter && i < 2) return v; // medindo pelo centro, ele não sai do lugar
        const away = i === 2 || center >= box.origin[i] ? 1 : -1;
        return round(v + (away * box.size[i] * (factor - 1)) / 2);
      });
      this.applyTransform(f.id, { position, rotation: f.rotation, scale });
    },

    setSnap(value) {
      this.snap = value;
      localStorage.setItem("paperdash-model3d-snap", String(value));
      this.view.setSnap(value);
    },

    /* ---------------- importar e exportar ---------------- */
    // Cópia só de leitura das peças visíveis, para o visualizador da Lousa
    // O que o Exportar leva: as peças selecionadas; sem nenhuma selecionada, o modelo inteiro
    exportScope() {
      const parts = this.model.features.filter((f) => !this.isFlat(f));
      const picked = parts.filter((f) => this.selection.includes(f.id));
      return { list: (picked.length ? picked : parts).filter((f) => this.isShown(f)), picked: picked.length };
    },

    async sendToBoard() {
      while (this.pending.size) await new Promise((resolve) => setTimeout(resolve, 100));
      const features = this.exportScope().list.filter((f) => !f.hole);
      const meshes = this.view.snapshot(features.map((f) => f.id));
      if (!meshes.length) return showToast("Não há peças sólidas visíveis para enviar.", "info");
      if (isNavTabHidden("lousa")) return showToast("A Lousa está oculta nas Configurações.", "info");
      if (typeof BoardEditor === "undefined") return showToast("Baixe a Lousa em Armazenamento para enviar o modelo.", "info");
      try {
        await BoardEditor.addModel3dNode({ meshes }, this.model.name);
        switchTab("lousa");
        showToast("Modelo colocado na Lousa.", "success");
      } catch (e) {
        showToast(`Não foi possível enviar para a Lousa: ${e.message}`, "error");
      }
    },

    // O modelo inteiro (peças, esboços, juntas, histórico, versões, malhas e imagens), sem depender da seleção
    async exportModelJSON() {
      const model = this.model, payload = await this.modelFilePayload(model);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
      link.download = `${model.name.replace(/[^\p{L}\p{N}_-]+/gu, "_")}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },

    async modelFilePayload(model) {
      const { paper_ref, folder_id, ...rest } = model;
      const saved = encodeBackupBinary(rest);
      // Vai toda imagem citada no modelo: na cena, em textura ou decalque, e também nos passos, ramos e versões
      const text = JSON.stringify(saved);
      const images = [];
      for (const meta of this.images.filter((i) => text.includes(JSON.stringify(i.id)))) {
        const data_url = await this.imageUrl(meta.id);
        if (data_url) images.push({ ...meta, data_url });
      }
      return { type: "paperdash-model3d", schema_version: "1.0", exported_at: new Date().toISOString(), model: saved, images };
    },

    // Recria, dentro de rootId, as pastas de um backup; uma de mesmo nome no mesmo lugar é reaproveitada.
    // Devolve o id antigo → id da pasta aqui
    restoreFolders(saved, rootId) {
      const manager = window.Model3DFiles;
      const byId = new Map(saved.filter((f) => f?.id).map((f) => [f.id, f]));
      const map = new Map();
      const place = (id, seen = new Set()) => {
        if (!byId.has(id) || seen.has(id)) return rootId; // pasta desconhecida (ou em círculo): fica onde se importou
        if (map.has(id)) return map.get(id);
        seen.add(id);
        const folder = byId.get(id);
        const parentId = folder.parentId ? place(folder.parentId, seen) : rootId;
        let here = manager.folders.find((f) => (f.parentId || null) === (parentId || null) && f.name === folder.name);
        if (!here) {
          here = { id: this.uid("p"), name: folder.name || "Nova pasta", parentId };
          manager.folders.push(here);
        }
        map.set(id, here.id);
        return here.id;
      };
      byId.forEach((_, id) => place(id));
      manager.saveFolders();
      return map;
    },

    // Aceita o JSON de um modelo ou o backup geral do PaperDash (dele só o que é da Modelagem 3D é lido:
    // modelos, pastas e imagens, na mesma organização).
    // Sempre entram como modelos novos, na pasta indicada
    async importModelJSON(file, folderId = null) {
      let data;
      try { data = JSON.parse(await file.text()); } catch (_) { data = null; }
      const backup = data?.type === "backup";
      const found = backup ? data.model3d?.models : data?.type === "paperdash-model3d" ? [data.model] : null;
      const sources = (found || []).filter((m) => Array.isArray(m?.features));
      const saved = (backup && data.model3d?.folders) || [];
      if (!sources.length && !saved.length && !data?.model3d?.images?.length) {
        showToast(backup ? `O backup "${file.name}" não tem modelos 3D.` : `"${file.name}" não é um modelo 3D nem um backup do PaperDash.`, "error");
        return null;
      }
      const images = (backup ? data.model3d.images : data.images) || [];
      const folders = this.restoreFolders(saved, folderId);
      const folderFor = (id) => folders.get(id) || folderId;
      // Do backup vêm todas as imagens do gerenciador; do arquivo de um modelo, as que ele usa
      for (const { data_url, ...meta } of images) {
        if (!meta.id || !String(data_url).startsWith("data:image/")) continue;
        if (DB.available && !(await DB.getBoardAsset(meta.id))) {
          await DB.saveBoardAsset({ asset_id: meta.id, data_url, mime: "image/png", created_at: new Date().toISOString() });
        }
        if (!this.images.some((i) => i.id === meta.id)) this.images.push({ ...meta, folder_id: folderFor(meta.folder_id) });
      }
      let last = null, mainId = null;
      const ids = new Map(), added = [];
      for (const source of sources) {
        const model = decodeBackupBinary(source);
        const was = model.model_id;
        model.model_id = this.uid("m");
        ids.set(was, model.model_id);
        added.push(model);
        if (model.assembly) mainId = model.model_id;
        model.name = this.freeName(model.name || file.name.replace(/\.json$/i, ""));
        model.folder_id = folderFor(model.folder_id);
        delete model.paper_ref;
        this.models.push(model);
        this.persist(model);
        last = model.model_id;
      }
      this.relinkImported?.(added, ids);
      this.saveImages();
      if (last) this.openModel(mainId || last);
      if (sources.length > 1 || folders.size) showToast(`${sources.length} modelo(s) importado(s)${folders.size ? `, em ${folders.size} pasta(s)` : ""}.`, "success");
      return last;
    },

    async exportModel(format) {
      // Passo suprimido sai da peça exportada: avisar antes, não depois
      const suppressed = this.timeline?.().steps.filter((s) => s.off).length;
      if (suppressed) showToast(`Atenção: ${suppressed} passo(s) suprimido(s) ficam fora do arquivo exportado.`, "warning");
      if (format === "json") return this.exportModelJSON();
      if (format === "glb") { if (!this.exportGLB) await import("../animacao/animation-glb.js"); return this.exportGLB(); }
      const { list: visible, picked } = this.exportScope();
      const features = visible.filter((f) => !f.hole);
      if (!features.length) return showToast("Não há peças sólidas visíveis para exportar.", "info");
      if (features.length < visible.length) showToast("Furos soltos ficam fora do arquivo: agrupe o furo com a peça para ele cortar.", "info");
      try {
        const payload = { features, meshes: this.meshesFor(features), format };
        let blob;
        if (format === "obj" || format === "3mf") {
          const cadFeatures = features.filter((f) => f.type !== "electronic");
          const elecFeatures = features.filter((f) => f.type === "electronic");
          const parts = cadFeatures.length ? await this.call("triangles", { features: cadFeatures, meshes: this.meshesFor(cadFeatures), format }) : [];
          if (elecFeatures.length && this.extractElectronicTriangles) {
            for (const ef of elecFeatures) parts.push(this.extractElectronicTriangles(ef));
          }
          const exporters = await import("../motor/exporters.js");
          blob = format === "obj" ? exporters.toOBJ(parts) : exporters.to3MF(parts);
        } else {
          blob = await this.call("export", payload);
        }
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = `${this.model.name.replace(/[^\p{L}\p{N}_-]+/gu, "_")}.${format}`;
        link.click();
        if (picked) showToast(features.length === 1 ? "Exportada só a peça selecionada." : `Exportadas só as ${features.length} peças selecionadas.`, "success");
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      } catch (e) {
        showToast(`Falha ao exportar: ${e.message}`, "error");
      }
    },

    /* ---------------- menus circulares ---------------- */
    openPartMenu(x, y) {
      const parts = this.selectedList();
      if (!parts.length) return;
      if (parts.some((f) => this.isFlat(f))) return this.openItemMenu(this.selectedId, x, y);
      const many = parts.length > 1;
      const hole = parts.every((f) => f.hole);
      if (this.tool?.type === "refine") return this.openRefineMenu(x, y);
      if (!many && this.isFreeForm?.(parts[0])) return this.openFormPartMenu(x, y);
      const face = this.view.faceAt(x, y);
      const items = [
        ["translate", "Mover", ICON.translate],
        ...(many
          ? [...(parts.every((f) => this.isSurface(f)) ? [["stitch", "Costurar superfícies", this.SOLID_ICONS.stitch]] : []), ["group", "Agrupar", ICON.group], ["component3d", "Criar componente (corpos separados)", "M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10M8 5l8 4"], ["subtract", "Subtrair (do 1º selecionado)", ICON.subtract], ["intersect", "Interseção", ICON.intersect], ["align", "Alinhar", ICON.align], ["fill", "Preencher contorno", this.SOLID_ICONS.fill]]
          : [["rotate", "Girar", ICON.rotate], ["scale", "Escalar", ICON.scale]]),
        ["hole", hole ? "Tornar sólido" : "Tornar furo", hole ? ICON.solid : ICON.hole],
        ["mirror", "Espelhar", ICON.mirror],
        ...(hole ? [] : [["color", "Cor", "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"]]),
        ...(many ? [] : [["joint", "Junta", "M8 8a4 4 0 1 0 .01 0M16 16a4 4 0 1 0 .01 0M11 13l2-2"], ["repeat", "Repetir", ICON.repeat], ["stick", "Encostar numa face", ICON.stick], ["refine", "Modificar (filete, casca, dividir…)", "M4 20V12a8 8 0 0 1 8-8h8M15 14v6M12 17h6"],
          ...(face ? [["sketch", "Esboçar nesta face", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"]] : []),
          ...(parts[0].params.loops ? [["editsketch", "Editar esboço", "M4 20h16M6 15l9-9 3 3-9 9H6z"]] : [])]),
        ...(!many && this.refineLabel?.(parts[0]) ? [["tune", `Editar ${this.refineLabel(parts[0])}`, "M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6"]] : []),
        ...(!many && parts[0].type === "form" ? [["formedit", "Editar forma livre", this.SOLID_ICONS.formedit], ["formfree", "Voltar a forma livre", this.SOLID_ICONS.formfree]] : []),
        ...(!many && parts[0].children ? [["ungroup", parts[0].type === "group" ? "Desagrupar" : "Remover o acabamento", ICON.ungroup]] : []),
        ["remove", "Excluir", ICON.remove],
      ];
      this.openRadial(x, y, items, (action) => {
        if (action === "translate" || action === "rotate" || action === "scale") {
          this.mode = action;
          this.view.setGizmoMode(action);
          this.refresh();
        } else if (action === "group" || action === "subtract" || action === "intersect") this.combine(action);
        else if (action === "component3d") this.combine("component");
        else if (action === "stitch") this.startOperation("stitch", { ids: parts.map((f) => f.id) });
        else if (action === "fill") this.startOperation("fill", { ids: parts.map((f) => f.id) });
        else if (action === "hole") this.toggleHole();
        else if (action === "ungroup") this.ungroup();
        else if (action === "formedit") this.editForm(parts[0].id);
        else if (action === "formfree") this.unconvertForm(parts[0].id);
        else if (action === "sketch") this.startSketch(face);
        else if (action === "editsketch") this.editSketch();
        else if (action === "remove") this.removeSelected();
        else if (action === "repeat") this.togglePanel("props", true);
        else if (action === "joint") this.openJointMenu(parts[0].id, x, y);
        else if (action === "stick") this.setTool({ type: "stick", id: parts[0].id });
        else if (action === "tune") this.editRefine([parts[0].id]);
        else if (action === "refine") this.openRefineKinds(parts[0].id, x, y);
        else if (action === "mirror") this.openMirrorMenu(x, y);
        else if (action === "align") this.openAlignMenu(x, y);
        else if (action === "color") this.openColorWindow(x, y);
      }, this.mode, false, many ? "multi" : "part");
    },

    openMirrorMenu(x, y) {
      this.openRadial(x, y, ["X", "Y", "Z"].map((a, i) => [String(i), `Espelhar em ${a}`, `#${a}`]), (i) => this.mirror(Number(i)));
    },

    openAlignMenu(x, y) {
      const names = [["à esquerda", "no centro (X)", "à direita"], ["na frente", "no meio (Y)", "atrás"], ["embaixo", "na altura do meio", "em cima"]];
      const items = names.flatMap((row, axis) => row.map((name, i) => [`${axis},${i - 1}`, `Alinhar ${name}`, `#${"XYZ"[axis]}${["−", "·", "+"][i]}`]));
      this.openRadial(x, y, items, (id) => this.align(...id.split(",").map(Number)));
    },
  });
})();
