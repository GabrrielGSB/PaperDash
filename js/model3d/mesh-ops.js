// Peças de triângulos (STL, OBJ e 3MF): reparar, reduzir, refazer os triângulos, separar em partes e
// converter em sólido com faces de verdade. As contas ficam no kernel-mesh.js; aqui, os menus e as caixas.
(() => {
  const studio = window.Model3DStudio;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const STEPS = ["meshrepair", "meshreduce", "meshremesh", "meshpart"];
  const whole = (n) => n.toLocaleString("pt-BR");
  const short = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const plural = (n, one, many) => `${whole(n)} ${n === 1 ? one : many}`;
  const find = (self, id) => self.model.features.find((f) => f.id === id);

  const ICONS = {
    meshrepair: "M4 20L12 4l8 16zM12 10v4M10 12h4",
    meshreduce: "M3 19L12 4l9 15zM12 19l-4.500-7.500h9z",
    meshremesh: "M4 19h16L12 5zM8 12h8M12 19l-4-7M12 19l4-7",
    meshseparate: "M3 18l5-11 4 11zM14 18l4-11 3 11zM12.500 4v3",
    meshsolid: "M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9M4 16.500l8-4.500",
  };

  // O que há de errado na malha, em poucas palavras
  const health = (info) => {
    const list = [
      info.open && plural(info.open, "borda aberta", "bordas abertas"),
      info.turned && plural(info.turned, "lado virado", "lados virados"),
      info.crowded && plural(info.crowded, "aresta com faces demais", "arestas com faces demais"),
    ].filter(Boolean);
    return list.length ? list.join(" · ") : "sem defeitos";
  };
  const TALLY = [["plane", "plano", "planos"], ["cylinder", "cilindro", "cilindros"], ["cone", "cone", "cones"], ["sphere", "esfera", "esferas"], ["torus", "toro", "toros"], ["triangle", "triângulo solto", "triângulos soltos"]];

  // Passo em cima da malha, com prévia. `told`: o que dizer do resultado
  const meshOp = (label, params, told, extra = {}) => ({
    label,
    target: (o) => o.id,
    chosen: (o) => o.note || (o.info ? `${plural(o.info.triangles, "triângulo", "triângulos")} · ${health(o.info)}` : "Medindo a malha…"),
    build(o) { return this.stepOnto(o.kind, find(this, o.id), params(o)); },
    async start(o) {
      const f = find(this, o.id), feature = { ...clone(f), position: [0, 0, 0], rotation: [0, 0, 0] };
      try {
        const info = await this.call("meshInfo", { feature, meshes: this.meshesFor([feature]) });
        if (this.operating !== o) return;
        o.info = info;
        const { borders } = info;
        // As bordas abertas aparecem em vermelho
        if (borders.length) this.view.setAnalysis([{ grade: 0, points: [[...borders.slice(0, 3)], [...borders.slice(3, 6)]] }, ...Array.from({ length: Math.min(3000, borders.length / 6) - 1 }, (_, i) => ({ grade: 0, points: [[...borders.slice(i * 6 + 6, i * 6 + 9)], [...borders.slice(i * 6 + 9, i * 6 + 12)]] }))], f.position, f.rotation);
        extra.ready?.call(this, o, info);
        this.syncOperationInputs();
        this.updateOperation();
      } catch (e) {
        if (this.operating === o && !e.cancelled) this.operationMessage(this.operationError(e));
      }
    },
    async preview(o) {
      if (extra.ready && !o.info) return; // o tamanho de partida sai da própria malha
      const feature = this.operationFeature(o);
      if (o.kind === "meshsolid") this.operationMessage("Reconhecendo as faces…");
      try {
        const data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
        if (this.operating !== o) return;
        this.view.veil(o.id, true);
        this.view.setGhost(data, feature.position, feature.rotation);
        o.note = told(data, o);
        this.operationMessage("");
        this.markOperation(o);
      } catch (e) {
        if (this.operating !== o || e.cancelled) return;
        o.note = "";
        this.view.setGhost(null);
        this.view.veil(o.id, false);
        this.operationMessage(this.operationError(e));
        this.markOperation(o);
      }
    },
    stop(o) { this.view.veil(o.id, false); this.view.setAnalysis(null); },
    ...extra,
  });

  Object.assign(studio.SOLID_ICONS, ICONS);
  Object.assign(studio.SOLID_OPS, {
    meshrepair: meshOp("Reparar malha", (o) => ({ gap: o.values.gap, ...(o.values.keepholes && { keepholes: true }), ...(o.values.loose && { loose: true }) }), (data) => {
      const r = data.report, list = [
        r.joined && plural(r.joined, "vão unido", "vãos unidos"), r.holes && plural(r.holes, "buraco fechado", "buracos fechados"), r.turned && plural(r.turned, "face virada", "faces viradas"),
        r.repeated && plural(r.repeated, "repetida ou sem área tirada", "repetidas ou sem área tiradas"), r.loose && plural(r.loose, "pedaço tirado", "pedaços tirados"),
      ].filter(Boolean);
      return `${list.join(" · ") || "nada a corrigir"} · ${data.info.closed ? "malha fechada" : health(data.info)}`;
    }, {
      defaults: { gap: 0.01, keepholes: false, loose: false }, fields: [["gap", "Unir até", "mm"]],
      toggles: [["keepholes", "Manter buracos", "Só acerta as bordas e os lados, sem tapar os buracos"], ["loose", "Tirar soltos", "Tira os pedacinhos soltos em volta da peça"]],
      check: (key, value) => key !== "gap" || value >= 0,
      hint: "Junta pontos quase iguais, fecha buracos e vira as faces do avesso · Enter aplica · Esc cancela",
    }),
    meshreduce: meshOp("Reduzir malha", (o) => ({ keep: o.values.keep, limit: o.values.limit }), (data, o) => `${whole(o.info?.triangles || 0)} → ${plural(data.info.triangles, "triângulo", "triângulos")} · desvio de até ${short(data.report.off)} mm`, {
      defaults: { keep: 50, limit: 0 }, fields: [["keep", "Manter", "%"], ["limit", "Desvio até", "mm (0: livre)"]],
      check: (key, value) => (key === "keep" ? value >= 0.1 && value <= 100 : value >= 0),
      hint: "Tira triângulos onde a forma muda menos · Enter aplica · Esc cancela",
    }),
    meshremesh: meshOp("Refazer triângulos", (o) => ({ edge: o.values.edge, sharp: o.values.sharp }), (data, o) => `${whole(o.info?.triangles || 0)} → ${plural(data.info.triangles, "triângulo", "triângulos")}`, {
      defaults: { edge: 2, sharp: 30 }, fields: [["edge", "Aresta", "mm"], ["sharp", "Cantos acima de", "°"]],
      ready(o, info) { o.values.edge = Math.max(0.01, Number(Math.max(info.edge, info.size / 120).toPrecision(2))); o.least = info.size / 600; },
      check: (key, value) => (key === "edge" ? value > 0 && !(value < studio.operating?.least) : value >= 0 && value <= 180),
      hint: "Troca por triângulos do mesmo tamanho, mantendo os cantos · Enter aplica · Esc cancela",
    }),
    meshsolid: meshOp("Converter em sólido", (o) => ({ angle: o.values.angle, tolerance: o.values.tolerance }), (data) => {
      const faces = TALLY.filter(([key]) => data.faces?.[key]).map(([key, one, many]) => plural(data.faces[key], one, many));
      return faces.join(" · ") || "pronto";
    }, {
      defaults: { angle: 30, tolerance: 0.01 }, fields: [["tolerance", "Folga", "mm"], ["angle", "Dobra até", "°"]],
      check: (key, value) => (key === "tolerance" ? value > 0 && value <= 5 : value > 0 && value <= 90),
      hint: "Planos, cilindros, cones, esferas e toros viram faces de verdade, que aceitam filete, casca e furo · Enter aplica · Esc cancela",
    }),
    meshseparate: {
      label: "Separar partes",
      target: (o) => o.id,
      check: () => true,
      chosen: (o) => (o.pieces ? plural(o.pieces.length, "parte", "partes") : ""),
      onPick: () => true,
      async preview(o) {
        if (o.pieces) return;
        const target = find(this, o.id), feature = { ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0] };
        try {
          const pieces = await this.call("pieces", { feature, meshes: this.meshesFor([feature]), tool: null });
          if (this.operating !== o) return;
          if (pieces.length < 2) return this.operationMessage("A malha é uma parte só: para cortar, use Dividir corpo");
          if (pieces.length > 60) return this.operationMessage(`São ${pieces.length} partes: tire os pedacinhos soltos em Reparar malha antes`);
          o.pieces = pieces;
          this.view.veil(o.id, true);
          const colors = [0x818cf8, 0x34d399, 0xfbbf24, 0xf472b6, 0x38bdf8, 0xfb923c];
          this.view.setCells(pieces.map((p, i) => ({ data: p.data, on: true, color: colors[i % colors.length], at: { position: target.position, rotation: target.rotation } })), [0, 0, 0]);
          this.markOperation(o);
        } catch (e) {
          if (this.operating === o && !e.cancelled) this.operationMessage(this.operationError(e));
        }
      },
      apply(o) {
        if (!o.pieces) return showToast("Não há partes para separar.", "info");
        const target = find(this, o.id), names = new Set(this.model.features.map((f) => f.name));
        let n = 1;
        const steps = o.pieces.map(({ volume, center }) => {
          while (names.has(`${target.name} ${n}`)) n++;
          return { id: this.uid("f"), name: `${target.name} ${n++}`, visible: true, ...this.stepOnto("meshpart", target, { piece: { volume, center } }) };
        });
        this.cancelOperation();
        this.selection = [steps[0].id];
        this.change((list) => list.splice(list.findIndex((f) => f.id === target.id), 1, ...steps));
      },
      stop(o) { this.view.veil(o.id, false); },
      hint: "Cada pedaço solto vira uma peça · Enter separa · Esc cancela",
    },
  });

  Object.assign(studio, {
    // A peça ainda é só triângulos? (acabamentos de sólido não servem para ela)
    isFacets(f) {
      if (!f) return false;
      if (f.type === "mesh") return f.params.format !== "step";
      if (STEPS.includes(f.type)) return true;
      if (f.type === "split" && f.params.tool.plane) return this.isFacets(f.children[0]);
      // Grupo com malha grande: o kernel une pelos triângulos e avisa na forma que devolve
      return f.type === "group" && !!this.view?.isImported(f.id) && f.children.some((c) => this.isFacets(c));
    },

    openMeshMenu(id, x, y) {
      const items = ["meshsolid", "meshrepair", "meshreduce", "meshremesh", "splitbody", "meshseparate"].map((kind) => [kind, this.SOLID_OPS[kind].label, this.SOLID_ICONS[kind]]);
      this.openRadial(x, y, items, (kind) => this.startOperation(kind, { id }), undefined, false, undefined, { back: () => this.openPartMenu(x, y) });
    },

    // STL, OBJ e 3MF entram como triângulos; STEP, como forma exata
    importSTL() {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".stl,.obj,.3mf,.step,.stp,model/stl,model/obj,model/3mf,model/step";
      input.onchange = () => input.files[0] && this.addSTL(input.files[0]);
      input.click();
    },

    async addSTL(file) {
      const kind = file.name.match(/\.(stl|obj|3mf|step|stp)$/i)?.[1].toLowerCase();
      if (!kind) return showToast("Escolha um arquivo STL, OBJ, 3MF ou STEP.", "warning");
      const exact = kind === "step" || kind === "stp", limit = exact ? 8 : 40;
      if (file.size > limit * 1024 * 1024) return showToast(`Arquivo acima de ${limit} MB: simplifique o modelo antes de importar.`, "warning");
      const model = this.model;
      try {
        let buffer = await file.arrayBuffer(), size, info;
        if (exact) size = await this.call("bounds", { buffer });
        else {
          const opened = await this.call("openMesh", { buffer, kind });
          ({ size, info } = opened);
          buffer = opened.buffer || buffer;
        }
        if (this.model !== model) return;
        const mesh = this.uid("s");
        (model.meshes ||= {})[mesh] = buffer;
        const feature = {
          id: this.uid("f"), type: "mesh", name: file.name.replace(/\.[^.]+$/, ""),
          params: { mesh, k: 1, ...(exact && { format: "step" }) },
          position: [0, 0, Math.round((size[2] / 2) * 1000) / 1000], rotation: [0, 0, 0], visible: true,
        };
        this.selection = [feature.id];
        this.change((list) => list.push(feature));
        if (info && !info.closed) showToast(`"${feature.name}" veio com ${health(info)}. Em Modificar há "Reparar malha".`, "info");
      } catch (e) {
        showToast(`Não foi possível importar o arquivo: ${e.message}`, "error");
      }
    },
  });
})();
