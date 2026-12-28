// Modificações de sólidos: filete completo, empurrar e puxar, deslocar, substituir e apagar face, inclinação,
// dividir corpo e face, padrão no caminho e de recursos. Registra as operações na caixa de solids.js.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const studio = window.Model3DStudio;

  const ICONS = {
    faceops: "M4 4h11v11H4zM15 9h5v11H9v-5M12 7v5M9.500 9.500h5",
    fullfillet: "M7 20V10a5 5 0 0 1 10 0v10M4 20h16",
    presspull: "M4 17h16v4H4zM12 14V3M8 7l4-4 4 4",
    offsetface: "M4 8h16M4 16h16M12 14V10M9 12l3-3 3 3",
    replaceface: "M4 18h16M4 9l16-5M12 15v-4M9 13l3-3 3 3",
    deleteface: "M4 4h16v16H4zM9 9l6 6M15 9l-6 6",
    draft: "M7 4h10l4 16H3zM12 4v16",
    splitbody: "M3 6h7v12H3zM14 6h7v12h-7zM12 3v18",
    splitface: "M4 4h16v16H4zM4 14l16-4",
    patternpath: "M3 19c4-12 14-2 18-14M3 17h4v4H3zM10 11h4v4h-4zM17 3h4v4h-4z",
    patternfeature: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 17h6M17 14v6",
  };

  const PLANES = [["plane", "xy", "XY", "Cortar pelo plano XY, no meio da peça"], ["plane", "xz", "XZ", "Cortar pelo plano XZ, no meio da peça"], ["plane", "yz", "YZ", "Cortar pelo plano YZ, no meio da peça"]];
  const NORMALS = { xy: [0, 0, 1], xz: [0, 1, 0], yz: [1, 0, 0] };
  const faceCount = (o) => `${o.faces.size} ${o.faces.size === 1 ? "face" : "faces"}`;
  const refs = (o) => [...o.faces.values()].map(({ at, dir, on }) => ({ at, dir, on }));
  const findIn = (self, id) => self.model.features.find((f) => f.id === id);

  // Operação sobre faces escolhidas: vira um passo em cima da peça
  const faceOp = (label, params, extra = {}) => ({
    label, pick: "faces",
    target: (o) => o.id,
    chosen: faceCount,
    build(o) {
      if (!o.faces.size) return { wait: "Escolha uma face" };
      const more = params.call(this, o);
      return more.wait ? more : this.stepOnto(o.kind, findIn(this, o.id), { faces: refs(o), ...more });
    },
    stop(o) { this.view.veil(o.id, false); },
    // A original não sai da cena (só fica quase invisível): as outras faces continuam clicáveis
    async preview(o) { await this.previewModify(o); },
    ...extra,
  });

  // Seta na face, para puxar o valor com o mouse
  const distanceArrow = {
    start(o, { face }) { o.arrow = face && { point: face.point, dir: face.normal }; },
    preview: async function preview(o) {
      const v = o.values;
      this.view.setArrow(o.arrow ? { ...o.arrow, value: v.d, signed: true, onChange: (value) => { this.setOperation("d", round(value)); this.syncOperationInputs(); } } : null);
      await this.previewModify(o);
    },
    check: (key, value) => key !== "d" || value !== 0,
  };

  // O corte de "dividir": um plano (XY/XZ/YZ no meio da peça, ou uma face) ou as linhas de um desenho
  const toolOf = (self, o, target) => {
    if (o.values.plane) o.cut = null; // escolher XY/XZ/YZ descarta o corte pego por clique
    const shift = o.values.offset || 0;
    const move = (plane) => ({ plane: { point: plane.point.map((v, i) => round(v + plane.normal[i] * shift)), normal: plane.normal } });
    if (o.cut?.sketch) {
      const sketch = findIn(self, o.cut.sketch);
      if (!sketch) return null;
      const { position, rotation, mirror } = self.view.relativeTo(target, sketch);
      return { sketch: { loops: clone(sketch.params.loops), position, rotation, ...(mirror && { mirror: true }) } };
    }
    if (o.cut?.plane) return move(o.cut.plane);
    if (!o.values.plane) return null;
    const box = self.view.bounds(target.id);
    if (!box) return null;
    const center = box.min.map((v, i) => (v + box.max[i]) / 2);
    return move({ point: self.localPoint(target, center), normal: NORMALS[o.values.plane] });
  };
  studio.cutTool = function (o, target) { return toolOf(this, o, target); };
  const toolName = (self, o) => (o.cut?.sketch ? findIn(self, o.cut.sketch)?.name : o.cut?.plane ? "face" : o.values.plane ? `plano ${o.values.plane.toUpperCase()}` : "sem corte");
  // Clique que escolhe o corte: um desenho, ou uma face (quando `face` vale)
  function pickCut(o, id, hit, face) {
    const f = id && findIn(this, id);
    if (f?.type === "sketch") {
      o.cut = { sketch: id };
      o.values.plane = "";
      return true;
    }
    // Um plano de construção corta como uma face plana
    if (f?.type === "plane") {
      o.cut = { plane: this.localPlane(findIn(this, o.id), this.planeWorld(f)) };
      o.values.plane = "";
      return true;
    }
    const found = face && hit?.element?.();
    if (!found || found.kind !== "face") return false;
    if (!found.ref.dir) {
      showToast("O corte precisa ser uma face plana.", "info");
      return true;
    }
    o.cut = { plane: this.localPlane(findIn(this, o.id), found) };
    o.values.plane = "";
    o.picking = null;
    return true;
  }
  Object.assign(studio.SOLID_ICONS, ICONS);
  Object.assign(studio.SOLID_OPS, {
    fullfillet: faceOp("Filete completo", () => ({}), { hint: "Clique na face estreita que vira meia cana, entre duas laterais paralelas · Enter aplica · Esc cancela" }),
    presspull: faceOp("Empurrar e puxar", (o) => ({ d: o.values.d }), {
      defaults: { d: 2 }, fields: [["d", "Distância", "mm"]], ...distanceArrow,
      hint: "Arraste a seta, use a roda ou digite (negativo empurra) · Enter aplica · Esc cancela",
    }),
    offsetface: faceOp("Deslocar face", (o) => ({ d: o.values.d }), {
      defaults: { d: 2 }, fields: [["d", "Distância", "mm"]], ...distanceArrow,
      hint: "As faces vizinhas se prolongam · arraste a seta, use a roda ou digite · Enter aplica · Esc cancela",
    }),
    replaceface: faceOp("Substituir face", (o) => (o.to ? { to: o.to } : { wait: "Clique na face de destino" }), {
      pickers: [["from", "Face", "Escolher a face a substituir"], ["to", "Destino", "Escolher a face plana que dá o destino"]],
      start(o) { o.picking = o.faces.size ? "to" : "from"; },
      chosen: (o) => (o.to ? "com destino" : "sem destino"),
      onPick(o, id, hit) {
        const plane = id && findIn(this, id);
        if (o.picking === "to" && plane?.type === "plane") {
          o.to = this.localPlane(findIn(this, o.id), this.planeWorld(plane));
          return true;
        }
        const found = hit?.element?.();
        if (!found || found.kind !== "face") return true;
        if (o.picking === "to") {
          if (!found.ref.dir) showToast("O destino precisa ser uma face plana.", "info");
          else o.to = this.localPlane(findIn(this, o.id), found);
          return true;
        }
        if (found.id !== o.id) return true;
        o.faces = new Map([[found.ref.key, found.ref]]); // uma face por vez
        this.view.setMarks([found.ref]);
        o.picking = "to";
        return true;
      },
      hint: "Clique na face de destino (de qualquer peça) · Enter aplica · Esc cancela",
    }),
    deleteface: faceOp("Apagar face", () => ({}), { hint: "Marque as faces do detalhe (furo, ressalto, filete, chanfro) · Enter apaga · Esc cancela" }),
    draft: faceOp("Inclinação", (o) => ({ angle: o.values.angle, ...(o.neutral && { neutral: o.neutral }) }), {
      defaults: { angle: 3 }, fields: [["angle", "Ângulo", "°"]],
      pickers: [["neutral", "Face fixa", "Escolher a face que não se mexe (de fábrica, a base)"]],
      check: (key, value) => key !== "angle" || (value !== 0 && Math.abs(value) <= 60),
      chosen: (o) => `${faceCount(o)}${o.neutral ? " · face fixa escolhida" : ""}`,
      onPick(o, id, hit) {
        if (o.picking !== "neutral") return false;
        const plane = id && findIn(this, id);
        if (plane?.type === "plane") {
          o.neutral = this.localPlane(findIn(this, o.id), this.planeWorld(plane));
          o.picking = null;
          return true;
        }
        const found = hit?.element?.();
        if (!found || found.kind !== "face" || found.id !== o.id) return true;
        if (!found.ref.dir) showToast("A face fixa precisa ser plana.", "info");
        else {
          o.neutral = this.localPlane(findIn(this, o.id), found);
          o.picking = null;
        }
        return true;
      },
      hint: "Marque as laterais a inclinar · Enter aplica · Esc cancela",
    }),
    splitface: faceOp("Dividir face", (o) => {
      const tool = toolOf(studio, o, findIn(studio, o.id));
      return tool ? { tool } : { wait: "Escolha o corte: um plano, um desenho ou uma face" };
    }, {
      defaults: { plane: "", offset: 0 }, choices: PLANES, fields: [["offset", "Deslocar", "mm"]],
      pickers: [["cut", "Face de corte", "Usar uma face plana como corte"]],
      check: () => true,
      chosen: (o) => `${faceCount(o)} · ${toolName(studio, o)}`,
      onPick(o, id, hit) {
        if (pickCut.call(this, o, id, hit, o.picking === "cut")) return true;
        return o.picking === "cut";
      },
      hint: "Marque as faces e escolha o corte: XY, XZ, YZ, um desenho salvo ou uma face · Enter aplica",
    }),

    splitbody: {
      label: "Dividir corpo", defaults: { plane: "", offset: 0 }, choices: PLANES, fields: [["offset", "Deslocar", "mm"]],
      check: () => true,
      target: (o) => o.id,
      chosen: (o) => `${toolName(studio, o)}${o.pieces ? ` · ${o.pieces.length} corpos` : ""}`,
      onPick(o, id, hit) { pickCut.call(this, o, id, hit, true); return true; },
      async preview(o) {
        const target = findIn(this, o.id);
        const tool = toolOf(this, o, target);
        this.markOperation(o);
        const clear = (message) => {
          o.pieces = null;
          this.view.setCells(null);
          this.view.veil(o.id, false);
          this.operationMessage(message);
        };
        if (!tool) return clear("");
        const feature = { ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0] };
        try {
          const pieces = await this.call("pieces", { feature, meshes: this.meshesFor([feature]), tool });
          if (this.operating !== o) return;
          if (pieces.length < 2) return clear("O corte não atravessa a peça");
          o.pieces = pieces;
          o.tool = tool;
          this.operationMessage("");
          this.view.veil(o.id, true);
          const colors = [0x818cf8, 0x34d399, 0xfbbf24, 0xf472b6];
          this.view.setCells(pieces.map((p, i) => ({ data: p.data, on: true, color: colors[i % colors.length], at: { position: target.position, rotation: target.rotation } })), [0, 0, 0]);
          this.markOperation(o);
        } catch (e) {
          if (this.operating !== o || e.cancelled) return;
          clear(this.operationError(e));
        }
      },
      apply(o) {
        if (!o.pieces) return showToast("Escolha um corte que atravesse a peça.", "info");
        const target = findIn(this, o.id);
        let n = 1;
        const steps = o.pieces.map(({ volume, center }) => {
          while (this.model.features.some((f) => f.name === `Corpo ${n}`)) n++;
          return { id: this.uid("f"), name: `Corpo ${n++}`, visible: true, ...this.stepOnto("split", target, { tool: o.tool, piece: { volume, center } }) };
        });
        this.cancelOperation();
        this.selection = [steps[0].id];
        this.change((list) => list.splice(list.findIndex((f) => f.id === target.id), 1, ...steps));
      },
      stop(o) { this.view.veil(o.id, false); },
      hint: "Escolha o corte: XY, XZ, YZ, um desenho salvo ou uma face plana · Enter divide · Esc cancela",
    },

    patternpath: {
      label: "Padrão no caminho", defaults: { count: 4, align: true },
      fields: [["count", "Quantidade", "un."]],
      toggles: [["align", "Acompanhar", "As cópias giram junto com o caminho"]],
      check: (key, value) => key !== "count" || (Number.isInteger(value) && value >= 2 && value <= 50),
      chosen: (o) => (o.path ? `Caminho: ${findIn(studio, o.path)?.name}` : "Sem caminho"),
      onPick(o, id) {
        if (findIn(this, id)?.type === "sketch") o.path = id;
        return true;
      },
      async preview(o) {
        const copies = this.pathCopies(o);
        if (!copies) return this.view.setCells(null);
        try {
          const shapes = new Map();
          for (const { source } of copies) {
            if (!shapes.has(source.id)) shapes.set(source.id, await this.call("mesh", { feature: source, meshes: this.meshesFor([source]) }));
          }
          if (this.operating !== o) return;
          this.view.setCells(copies.map(({ source, position, rotation }) => ({ data: shapes.get(source.id), on: true, at: { position, rotation } })), [0, 0, 0]);
        } catch (e) {
          if (this.operating === o && !e.cancelled) this.operationMessage(this.operationError(e));
        }
      },
      apply(o) {
        const copies = this.pathCopies(o);
        if (!copies) return showToast("Clique no desenho do caminho.", "info");
        const added = copies.map(({ source, position, rotation, mirror, index }) => ({
          ...this.unpinned(source), id: this.uid("f"), name: `${source.name} ${index + 1}`, position, rotation, ...(mirror !== undefined && { mirror: mirror || undefined }),
        }));
        const path = o.path;
        this.cancelOperation();
        this.change((list) => {
          list.forEach((f) => { if (f.id === path) f.visible = false; });
          list.push(...added);
        });
      },
      hint: "Clique no desenho do caminho · Enter aplica · Esc cancela",
    },

    patternfeature: {
      label: "Repetir recurso",
      defaults: { mode: "linear", nx: 2, dx: 10, ny: 1, dy: 10, nz: 1, dz: 10, count: 4, angle: 360, axis: "2" },
      choices: [["mode", "linear", "Linear", "Cópias em linha, grade ou bloco"], ["mode", "circle", "Circular", "Cópias em volta do meio da peça"],
        ["axis", "0", "X", "Girar em volta de X"], ["axis", "1", "Y", "Girar em volta de Y"], ["axis", "2", "Z", "Girar em volta de Z"]],
      fields: [["nx", "Qtd. X", "un."], ["dx", "Passo X", "mm"], ["ny", "Qtd. Y", "un."], ["dy", "Passo Y", "mm"], ["nz", "Qtd. Z", "un."], ["dz", "Passo Z", "mm"],
        ["count", "Quantidade", "un."], ["angle", "Ângulo", "°"]],
      shows: (o, key) => (key === "mode" ? true : ["axis", "count", "angle"].includes(key) === (o.values.mode === "circle")),
      check: (key, value) => (/^n/.test(key) || key === "count" ? Number.isInteger(value) && value >= 1 && value <= 60 : key !== "angle" || (value !== 0 && Math.abs(value) <= 360)),
      target: (o) => o.id,
      chosen: (o) => findIn(studio, o.id)?.name,
      build(o) {
        const v = o.values;
        const params = v.mode === "circle" ? { mode: "circle", count: v.count, angle: v.angle, axis: Number(v.axis) }
          : { mode: "linear", nx: v.nx, dx: v.dx, ny: v.ny, dy: v.dy, nz: v.nz, dz: v.dz };
        return this.stepOnto("pattern", findIn(this, o.id), params);
      },
      async preview(o) {
        await this.previewModify(o);
      },
      stop(o) { this.view.veil(o.id, false); },
      hint: "Repete o que o último passo fez na peça (furo, rebaixo, ressalto…) · Enter aplica · Esc cancela",
    },
  });

  Object.assign(studio, {
    // Ponto e normal (no mundo) de um plano de construção
    planeWorld(plane) {
      const point = plane.position;
      return { point, normal: this.view.offsetPoint(plane, [0, 0, 1]).map((v, i) => v - point[i]) };
    },

    // Ponto do mundo nas coordenadas de dentro da peça
    localPoint(target, point) {
      return this.view.relativeTo(target, { position: point, rotation: [0, 0, 0] }).position;
    },
    // Plano de uma face clicada, nas coordenadas de dentro da peça
    localPlane(target, { point, normal }) {
      const from = this.localPoint(target, point);
      const to = this.localPoint(target, point.map((v, i) => v + normal[i] * 100));
      return { point: from, normal: to.map((v, i) => Math.round((v - from[i]) * 10) / 1000) };
    },

    syncOperationInputs() {
      const o = this.operating;
      o?.box.querySelectorAll("input").forEach((input) => { if (input !== document.activeElement) input.value = String(o.values[input.dataset.key]).replace(".", ","); });
    },

    // Prévia de um passo em cima da peça: o resultado aparece e a original fica quase invisível (ainda clicável)
    async previewModify(o) {
      const feature = this.operationFeature(o);
      const clear = (message) => {
        this.view.setGhost(null);
        this.view.veil(o.id, false);
        this.operationMessage(message);
      };
      if (feature.wait) return clear("");
      try {
        const data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
        if (this.operating !== o) return;
        this.view.veil(o.id, true);
        this.view.setGhost(data, feature.position, feature.rotation);
        this.operationMessage(data.lost ? "Uma das faces escolhidas não foi encontrada" : "");
      } catch (e) {
        if (this.operating !== o || e.cancelled) return;
        clear(this.operationError(e));
      }
    },

    // Onde cada cópia do padrão no caminho vai. Null: falta o caminho
    pathCopies(o) {
      const sketch = this.model.features.find((f) => f.id === o.path);
      const parts = o.ids.map((id) => this.model.features.find((f) => f.id === id)).filter((f) => f && !this.isFlat(f));
      const loop = sketch?.params.loops.find((l) => !l.construction && !(l.segments && !l.segments.length));
      if (!loop || !parts.length) return null;
      let points = this.outline(loop).map(([u, v]) => this.view.offsetPoint(sketch, [u, v, 0]));
      const closed = !loop.open;
      const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
      if (closed && far(points[0], points.at(-1)) > 1e-3) points.push(points[0]);
      // Começa pela ponta (ou pelo ponto) mais perto da primeira peça
      const near = parts[0].position;
      if (!closed && far(points.at(-1), near) < far(points[0], near)) points.reverse();
      if (closed) {
        const ring = points.slice(0, -1);
        const first = ring.reduce((best, p, i) => (far(p, near) < far(ring[best], near) ? i : best), 0);
        points = [...ring.slice(first), ...ring.slice(0, first), ring[first]];
      }
      const lengths = points.slice(1).map((p, i) => far(p, points[i]));
      const total = lengths.reduce((a, b) => a + b, 0);
      if (total < 1e-3) return null;
      const count = o.values.count;
      const step = total / (closed ? count : count - 1);
      // A curva chega em pedacinhos retos: a direção é suavizada entre eles (cantos de verdade ficam)
      const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
      const ways = lengths.map((l, i) => points[i + 1].map((v, a) => (v - points[i][a]) / (l || 1)));
      const smooth = (a, b) => a && b && a.reduce((s, v, i) => s + v * b[i], 0) > 0.95;
      const joined = (a, b, own) => (smooth(a, b) ? unit(a.map((v, i) => v + b[i])) : own);
      const before = (i) => ways[i - 1] || (closed ? ways.at(-1) : null);
      const after = (i) => ways[i + 1] || (closed ? ways[0] : null);
      const ends = ways.map((way, i) => ({ from: joined(before(i), way, way), to: joined(way, after(i), way) }));
      // Na ponta de um caminho aberto a direção continua o giro que vinha fazendo
      if (!closed) {
        ends[0].from = unit(ways[0].map((v, a) => 2 * v - ends[0].to[a]));
        ends.at(-1).to = unit(ways.at(-1).map((v, a) => 2 * v - ends.at(-1).from[a]));
      }
      const at = (s) => {
        let i = 0;
        while (i < lengths.length - 1 && s > lengths[i]) s -= lengths[i++];
        const k = lengths[i] ? Math.min(1, s / lengths[i]) : 0;
        const tangent = unit(ends[i].from.map((v, a) => v + (ends[i].to[a] - v) * k));
        return { point: points[i].map((v, a) => v + (points[i + 1][a] - v) * k), tangent };
      };
      const base = this.view.offsetPoint(sketch, [0, 0, 0]);
      const normal = this.view.offsetPoint(sketch, [0, 0, 1]).map((v, i) => v - base[i]);
      const start = at(0);
      const copies = [];
      for (let n = 1; n < count; n++) {
        const here = at(Math.min(total, step * n));
        const [a, b] = [start.tangent, here.tangent];
        const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const angle = o.values.align ? Math.atan2(cross.reduce((s, v, i) => s + v * normal[i], 0), a.reduce((s, v, i) => s + v * b[i], 0)) : 0;
        for (const source of parts) {
          const placed = o.values.align ? this.view.along(source, start.point, here.point, normal, angle)
            : { position: source.position.map((v, i) => round(v + here.point[i] - start.point[i])), rotation: source.rotation };
          copies.push({ source, index: n, ...placed });
        }
      }
      return copies;
    },
  });
})();
