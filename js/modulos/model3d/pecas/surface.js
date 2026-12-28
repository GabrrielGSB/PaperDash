// Superfícies: extrusão, revolução, varredura e loft sem tampa, remendo, regrada, deslocar, aparar,
// estender, costurar e análise de continuidade. Completa o window.Model3DStudio e a caixa de solids.js.
(() => {
  const studio = window.Model3DStudio;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;

  const ICONS = {
    surfaces: "M3 17c4-8 8 4 12-4s5-5 6-6M3 21c4-8 8 4 12-4s5-5 6-6",
    surfextrude: "M4 18c4-4 8 4 16 0M4 8c4-4 8 4 16 0M4 8v10M20 8v10",
    surfrevolve: "M12 3v18M12 6c10 1 10 11 0 12",
    surfsweep: "M4 19c0-9 5-13 15-13M9 20c0-6 3-9 11-9",
    surfloft: "M4 19c5-3 11-3 16 0M8 6c3-2 5-2 8 0M4 19L8 6M20 19L16 6",
    patchsketch: "M4 7l8-3 8 3v10l-8 3-8-3zM8 10l8 4M16 10l-8 4",
    patch: "M4 7l8-3 8 3v10l-8 3-8-3zM8 10l8 4M16 10l-8 4",
    ruled: "M4 18h16M8 6h12M4 18L8 6M10 18l4-12M16 18l4-12",
    offsetsurf: "M4 15c4-6 12-6 16 0M4 9c4-6 12-6 16 0",
    extend: "M4 6v12h8M12 6v12M12 12h8M17 9l3 3-3 3",
    trim: "M4 18c4-8 12-8 16 0M7 4l10 16",
    stitch: "M12 3v18M9 6l6 3M9 11l6 3M9 16l6 3",
    continuity: "M3 17c5 0 5-10 9-10s4 10 9 10M12 3v3M12 18v3",
  };

  Object.assign(studio.SOLID_ICONS, ICONS);
  Object.assign(studio, {
    // Superfície aberta: não tem volume (a costura que fecha um volume vira sólido)
    isSurface(f) { return f?.type === "surface" && !f.closed; },

    openSurfaceSketchMenu(id, x, y) {
      const items = ["surfextrude", "surfrevolve", "surfsweep", "surfloft", "patchsketch"].map((kind) => [kind, this.SOLID_OPS[kind].label, ICONS[kind]]);
      this.openRadial(x, y, items, (kind) => this.startOperation(kind, { id }), undefined, false, undefined, { back: () => this.openSolidMenu(id, x, y) });
    },

    // Submenu da face ou da borda clicada
    openSurfaceElementMenu(id, found, x, y, back) {
      const f = this.model.features.find((i) => i.id === id);
      const kinds = [...(found.kind === "face" ? ["offsetsurf"] : []), ...(found.kind === "edge" ? ["patch", "ruled", ...(this.isSurface(f) ? ["extend"] : [])] : []), "continuity"];
      this.openRadial(x, y, kinds.map((kind) => [kind, this.SOLID_OPS[kind].label, ICONS[kind]]),
        (kind) => this.startOperation(kind, { id, [found.kind]: found }), undefined, false, undefined, back && { back });
    },

    // Passo de superfície que sai de uma peça: a original vai guardada dentro dele
    surfaceOnto(target, params) {
      return {
        type: "surface", params, position: target.position, rotation: target.rotation, folder: target.folder,
        children: [{ ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0], visible: true, hole: false, folder: undefined }],
      };
    },

    // Superfície nova a partir de desenhos: os planos deles em relação à origem do passo
    surfaceFrom(o, method, more) {
      const find = (id) => this.model.features.find((f) => f.id === id);
      const source = find(o.id);
      const part = (sketch) => ({ loops: clone(sketch.params.loops), position: sketch.position.map((v, i) => round(v - source.position[i])), rotation: sketch.rotation });
      return { type: "surface", params: { method, ...more(part, source, find) }, position: source.position, rotation: [0, 0, 0] };
    },

    async applySurface(o) {
      const built = this.operationFeature(o);
      if (built.wait) return showToast(`${built.wait}.`, "info");
      if (o.applying) return;
      const op = this.SOLID_OPS[o.kind];
      let n = 1;
      while (this.model.features.some((f) => f.name === `${op.label} ${n}`)) n++;
      const feature = { id: this.uid("f"), name: `${op.label} ${n}`, visible: true, ...built };
      o.applying = true;
      let data;
      try {
        data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
      } catch (e) {
        o.applying = false;
        if (this.operating === o) this.operationMessage(this.operationError(e));
        return showToast(`Não foi possível criar: ${this.operationError(e)}.`, "error");
      }
      if (this.operating !== o || o.model !== this.model) return;
      if (data.solid) feature.closed = true;
      const replaced = op.target?.call(this, o) || null;
      const removed = o.kind === "stitch" ? o.ids : replaced ? [replaced] : [];
      const used = [o.id, o.path, ...o.sections].filter(Boolean);
      const sketches = ["surfextrude", "surfrevolve", "surfsweep", "surfloft", "patchsketch"].includes(o.kind);
      this.cancelOperation();
      this.selection = [feature.id];
      this.commitSmooth(replaced || removed[0] || null, feature.id, true, data, () => this.change((list) => {
        if (sketches) list.forEach((f) => { if (used.includes(f.id) && f.type === "sketch") f.visible = false; });
        const at = replaced ? list.findIndex((f) => f.id === replaced) : -1;
        const next = list.filter((f) => !removed.includes(f.id));
        next.splice(at < 0 ? next.length : at, 0, feature);
        list.splice(0, list.length, ...next);
      }));
    },

    // Bordas escolhidas na própria peça, marcadas na cena
    pickSurfaceEdge(o, hit) {
      const found = hit?.element?.();
      if (!found || found.id !== o.id || found.kind !== "edge") return true;
      if (o.edges.has(found.ref.key)) o.edges.delete(found.ref.key);
      else o.edges.set(found.ref.key, found.ref);
      this.view.setMarks([...o.edges.values()]);
      return true;
    },

    async previewSurface(o) {
      const feature = this.operationFeature(o);
      const clear = (message) => {
        this.view.setGhost(null);
        this.operationMessage(message);
      };
      if (feature.wait) return clear("");
      try {
        const data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
        if (this.operating !== o) return;
        this.view.setGhost(data, feature.position, feature.rotation);
        this.operationMessage("");
      } catch (e) {
        if (this.operating !== o || e.cancelled) return;
        clear(this.operationError(e));
      }
    },
  });

  const common = {
    preview(o) { return this.previewSurface(o); },
    apply(o) { return this.applySurface(o); },
  };
  // Operação sobre bordas de uma peça
  const edgeOp = (label, method, more, extra = {}) => ({
    ...common, label,
    start(o, { edge }) {
      o.edges = new Map(edge ? [[edge.ref.key, edge.ref]] : []);
      this.view.setPickMode({ only: o.id });
      this.view.setMarks([...o.edges.values()]);
    },
    stop() {
      this.view.setPickMode(null);
      this.view.setMarks([]);
    },
    onPick(o, id, hit) { return this.pickSurfaceEdge(o, hit); },
    chosen: (o) => `${o.edges.size} ${o.edges.size === 1 ? "borda" : "bordas"}`,
    build(o) {
      if (!o.edges.size) return { wait: "Escolha uma borda" };
      const edges = [...o.edges.values()].map(({ at, dir }) => ({ at, dir }));
      return this.surfaceOnto(this.model.features.find((f) => f.id === o.id), { method, edges, ...more(o.values) });
    },
    ...extra,
  });

  Object.assign(studio.SOLID_OPS, {
    surfextrude: {
      ...common, label: "Extrusão de superfície", defaults: { h: 10, sym: false },
      fields: [["h", "Altura", "mm"]], toggles: [["sym", "Simétrica", "Metade para cada lado do desenho"]],
      check: (key, value) => key !== "h" || value !== 0,
      build(o) { return this.surfaceFrom(o, "extrude", (part, source) => ({ profile: part(source), h: o.values.h, ...(o.values.sym && { sym: true }) })); },
      hint: "Desenho aberto ou fechado · roda do mouse ou digite a altura · Enter cria",
    },
    surfrevolve: {
      ...common, label: "Revolução de superfície", defaults: { angle: 360, axis: "y" }, fields: [["angle", "Ângulo", "°"]],
      choices: [["axis", "x", "X", "Em volta do eixo X do desenho"], ["axis", "y", "Y", "Em volta do eixo Y do desenho"]],
      check: (key, value) => key !== "angle" || (value > 0 && value <= 360),
      onPick(o, id) {
        const axis = id && this.model.features.find((f) => f.id === id && f.type === "axis");
        if (axis) { o.guide = axis; o.values.axis = ""; }
        return true;
      },
      build(o) {
        return this.surfaceFrom(o, "revolve", (part, source) => {
          const turned = { position: [0, 0, 0], rotation: source.rotation };
          const axis = o.values.axis ? { point: [0, 0, 0], dir: this.view.offsetPoint(turned, o.values.axis === "x" ? [1, 0, 0] : [0, 1, 0]) }
            : { point: o.guide.position.map((v, i) => round(v - source.position[i])), dir: this.view.offsetPoint(o.guide, [0, 0, 1]).map((v, i) => round(v - o.guide.position[i])) };
          return { profile: part(source), axis, angle: o.values.angle };
        });
      },
      hint: "Escolha o eixo X ou Y do desenho, ou clique num eixo de construção · Enter cria",
    },
    surfsweep: {
      ...common, label: "Varredura de superfície",
      chosen: (o) => (o.path ? `Caminho: ${studio.model.features.find((f) => f.id === o.path)?.name}` : "Sem caminho"),
      onPick(o, id) {
        if (id !== o.id && this.model.features.find((f) => f.id === id)?.type === "sketch") o.path = id;
        return true;
      },
      build(o) {
        if (!o.path) return { wait: "Escolha o desenho do caminho" };
        return this.surfaceFrom(o, "sweep", (part, source, find) => ({ profile: part(source), path: part(find(o.path)) }));
      },
      hint: "Clique no desenho do caminho · Enter cria",
    },
    surfloft: {
      ...common, label: "Loft de superfície", defaults: { ruled: false }, toggles: [["ruled", "Regrado", "Liga os desenhos com faces retas"]],
      chosen: (o) => [o.id, ...o.sections].map((id) => studio.model.features.find((f) => f.id === id)?.name).join(" → "),
      onPick(o, id) {
        if (id !== o.id && this.model.features.find((f) => f.id === id)?.type === "sketch") o.sections = o.sections.includes(id) ? o.sections.filter((i) => i !== id) : [...o.sections, id];
        return true;
      },
      build(o) {
        if (!o.sections.length) return { wait: "Escolha mais um desenho" };
        return this.surfaceFrom(o, "loft", (part, source, find) => ({ sections: [source, ...o.sections.map(find)].map(part), ...(o.values.ruled && { ruled: true }) }));
      },
      hint: "Clique nos outros desenhos, na ordem · Enter cria",
    },
    patchsketch: {
      ...common, label: "Remendo do desenho",
      build(o) { return this.surfaceFrom(o, "fill", (part, source) => ({ profile: part(source) })); },
      hint: "Superfície plana dentro dos contornos fechados · Enter cria",
    },
    patch: edgeOp("Remendo", "patch", () => ({}), { hint: "Clique nas bordas que fecham o buraco · Enter cria" }),
    ruled: edgeOp("Superfície regrada", "ruled", (v) => ({ distance: v.distance, angle: v.angle }), {
      defaults: { distance: 5, angle: 90 }, fields: [["distance", "Distância", "mm"], ["angle", "Ângulo", "°"]],
      check: (key, value) => (key === "distance" ? value !== 0 : key !== "angle" || Math.abs(value) <= 180),
      hint: "Ângulo 0 continua a face; 90 sai pela normal · Enter cria",
    }),
    extend: edgeOp("Estender superfície", "extend", (v) => ({ distance: v.distance }), {
      defaults: { distance: 5 }, fields: [["distance", "Distância", "mm"]],
      check: (key, value) => key !== "distance" || value > 0,
      target: (o) => o.id,
      hint: "Clique nas bordas retas ou circulares a prolongar · Enter aplica",
    }),
    offsetsurf: {
      ...common, label: "Deslocar superfície", pick: "faces", defaults: { d: 3 }, fields: [["d", "Distância", "mm"]],
      check: (key, value) => key !== "d" || value !== 0,
      chosen: (o) => `${o.faces.size} ${o.faces.size === 1 ? "face" : "faces"}`,
      build(o) {
        if (!o.faces.size) return { wait: "Escolha uma face" };
        const faces = [...o.faces.values()].map(({ at, dir, on }) => ({ at, dir, on }));
        return this.surfaceOnto(this.model.features.find((f) => f.id === o.id), { method: "offset", faces, d: o.values.d });
      },
      hint: "Clique nas faces a copiar · a distância é para fora (negativa, para dentro) · Enter cria",
    },

    trim: {
      label: "Aparar superfície", defaults: { plane: "", offset: 0 }, check: () => true,
      choices: [["plane", "xy", "XY", "Cortar pelo plano XY"], ["plane", "xz", "XZ", "Cortar pelo plano XZ"], ["plane", "yz", "YZ", "Cortar pelo plano YZ"]],
      fields: [["offset", "Deslocar", "mm"]],
      target: (o) => o.id,
      chosen: (o) => (o.pieces ? `${o.pieces.filter((p) => p.gone).length} de ${o.pieces.length} pedaços fora` : "escolha o corte"),
      onPick(o, id, hit) {
        const f = id && this.model.features.find((i) => i.id === id);
        const index = o.pieces && o.pointer ? this.view.cellAt(o.pointer.x, o.pointer.y) : null;
        if (f && ["sketch", "plane"].includes(f.type)) {
          o.cut = f.type === "sketch" ? { sketch: id } : { plane: this.localPlane(this.model.features.find((i) => i.id === o.id), this.planeWorld(f)) };
          o.values.plane = "";
          o.pieces = null;
        } else if (index !== null) o.pieces[index].gone = !o.pieces[index].gone;
        return true;
      },
      async preview(o) {
        const target = this.model.features.find((f) => f.id === o.id);
        const tool = this.cutTool(o, target);
        if (!tool) return this.operationMessage("");
        const key = JSON.stringify(tool);
        if (o.key !== key || !o.pieces) {
          const feature = { ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0] };
          try {
            const pieces = await this.call("trimPieces", { feature, meshes: this.meshesFor([feature]), tool });
            if (this.operating !== o) return;
            if (pieces.length < 2) {
              this.view.setCells(null);
              this.view.veil(o.id, false);
              return this.operationMessage("O corte não atravessa a superfície");
            }
            o.pieces = pieces.map((p) => ({ ...p, gone: false }));
            o.key = key;
            o.tool = tool;
            this.operationMessage("Clique nos pedaços que saem");
          } catch (e) {
            if (this.operating !== o || e.cancelled) return;
            return this.operationMessage(this.operationError(e));
          }
        }
        this.view.veil(o.id, true);
        this.view.setCells(o.pieces.map((p) => ({ data: p.data, on: !p.gone, color: p.gone ? 0xf87171 : 0x2dd4bf, at: { position: target.position, rotation: target.rotation } })), [0, 0, 0]);
        this.markOperation(o);
      },
      apply(o) { return this.applySurface(o); },
      build(o) {
        const remove = (o.pieces || []).filter((p) => p.gone).map(({ center, volume }) => ({ center, area: volume }));
        if (!remove.length) return { wait: "Clique nos pedaços que devem sair" };
        return this.surfaceOnto(this.model.features.find((f) => f.id === o.id), { method: "trim", tool: o.tool, remove });
      },
      stop(o) { this.view.veil(o.id, false); },
      hint: "Escolha o corte (XY, XZ, YZ, um desenho ou um plano) e clique nos pedaços que saem · Enter aplica",
    },

    stitch: {
      ...common, label: "Costura", defaults: { tolerance: 0.01 }, fields: [["tolerance", "Folga", "mm"]],
      check: (key, value) => key !== "tolerance" || (value > 0 && value <= 5),
      chosen: (o) => `${o.ids.length} superfícies`,
      build(o) {
        const parts = o.ids.map((id) => this.model.features.find((f) => f.id === id)).filter(Boolean);
        const origin = [0, 1, 2].map((i) => round(parts.reduce((s, f) => s + f.position[i], 0) / parts.length));
        const children = parts.map((f) => ({ ...clone(f), position: f.position.map((v, i) => round(v - origin[i])), visible: true, folder: undefined }));
        return { type: "surface", params: { method: "stitch", tolerance: o.values.tolerance }, position: origin, rotation: [0, 0, 0], children };
      },
      hint: "Une as superfícies pelas bordas; se fecharem um volume, vira sólido · Enter aplica",
    },

    continuity: {
      label: "Continuidade", defaults: { zebra: false }, toggles: [["zebra", "Zebra", "Listras refletidas: quebram onde a superfície não é suave"]],
      check: () => true,
      chosen: () => "vermelho G0 · amarelo G1 · verde G2 · azul borda",
      async preview(o) {
        const f = this.model.features.find((i) => i.id === o.id);
        this.view.setZebra(o.id, o.values.zebra);
        if (!o.edges) {
          const feature = { ...clone(f), position: [0, 0, 0], rotation: [0, 0, 0] };
          try {
            o.edges = await this.call("continuity", { feature, meshes: this.meshesFor([feature]) });
          } catch (e) {
            if (this.operating === o && !e.cancelled) this.operationMessage(this.operationError(e));
            return;
          }
          if (this.operating !== o) return;
        }
        this.view.setAnalysis(o.edges, f.position, f.rotation);
        const count = (grade) => o.edges.filter((e) => e.grade === grade).length;
        this.operationMessage(`G0: ${count(0)} · G1: ${count(1)} · G2: ${count(2)} · bordas: ${count("free")}`);
      },
      apply() { this.cancelOperation(); },
      build: () => ({ wait: "Análise" }),
      stop(o) {
        this.view.setAnalysis(null);
        this.view.setZebra(o.id, false);
      },
      hint: "Arestas coloridas pela continuidade entre as faces · Zebra mostra o reflexo · Esc fecha",
    },
  });
})();
