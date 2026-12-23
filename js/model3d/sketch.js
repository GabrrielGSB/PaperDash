// Fase 3 da Modelagem 3D: esboço 2D num plano ou face, extrusão, revolução e
// edição de passos antigos do histórico. Completa o window.Model3DStudio.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0; // precisão de 0,001 mm
  const num = (v) => parseFloat(String(v).replace(",", "."));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const LABELS = { horizontal: "Horizontal", vertical: "Vertical", parallel: "Paralela", perpendicular: "Perpendicular", equal: "Igual", tangent: "Tangente", length: "Comprimento", radius: "Raio", depth: "Profundidade" };

  // Que tipo de elemento foi escolhido: lado, arco, círculo (ou nada que aceite restrição)
  const kindOf = (loops, ref) => {
    const loop = ref && loops[ref.loop];
    if (!loop) return null;
    if (loop.type === "circle") return "circle";
    if (ref.segment === undefined) return null;
    return loop.type === "path" && loop.segments[ref.segment].via ? "arc" : "line";
  };
  const sameRef = (a, b) => a.loop === b.loop && a.segment === b.segment;
  // Um retângulo vira contorno de quatro lados (mesma ordem) quando recebe uma restrição
  const asPath = ({ x, y, w, h }) => ({ type: "path", start: [x, y], segments: [[x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((to) => ({ to: to.map(round) })) });

  const TOOLS = [
    ["select", "Selecionar", "M5 3l14 8-6 2-3 6z"],
    ["line", "Linha", "M5 19L19 5M5 19a1 1 0 1 0 0 .01M19 5a1 1 0 1 0 0 .01"],
    ["arc", "Arco", "M4 18C6 8 14 5 20 8"],
    ["rect", "Retângulo", "M4 6h16v12H4z"],
    ["circle", "Círculo", "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z"],
  ];

  // Com Shift ou Ctrl, o botão do menu circular vira uma variante
  const VARIANTS = { rect: {
    Shift: ["rectcenter", "Retângulo pelo centro", "M4 6h16v12H4zM12 9v6M9 12h6"],
    Control: ["rect3", "Retângulo por 3 pontos", "M3 14L14 4l7 7-11 10zM3 14h.01M14 4h.01M21 11h.01"],
  } };

  // Contorno de cada desenho como pontos (os arcos entram pelo ponto do meio)
  const pointsOf = (loop) =>
    loop.type === "rect" ? [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]]
    : loop.type === "circle" ? [[loop.cx - loop.r, loop.cy], [loop.cx + loop.r, loop.cy], [loop.cx, loop.cy - loop.r], [loop.cx, loop.cy + loop.r]]
    : [loop.start, ...loop.segments.flatMap((s) => (s.via ? [s.via, s.to] : [s.to]))];

  const boxOf = (loops) => {
    const all = loops.flatMap(pointsOf);
    return [0, 1].map((i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))]);
  };

  const shifted = (loop, du, dv) => {
    const move = (p) => [round(p[0] + du), round(p[1] + dv)];
    if (loop.type === "rect") return { ...loop, x: round(loop.x + du), y: round(loop.y + dv) };
    if (loop.type === "circle") return { ...loop, cx: round(loop.cx + du), cy: round(loop.cy + dv) };
    return { type: "path", ...(loop.open && { open: true }), start: move(loop.start), segments: loop.segments.map((s) => (s.via ? { to: move(s.to), via: move(s.via) } : { to: move(s.to) })) };
  };

  // Contorno como corrente de trechos que lembram de onde vieram (para levar as restrições junto)
  const chainOf = (loop, index) => ({ start: loop.start, segments: loop.segments.map((g, segment) => ({ ...g, src: `${index}:${segment}` })) });
  const endOf = (chain) => chain.segments.at(-1)?.to || chain.start;
  const reversed = (chain) => {
    const nodes = [chain.start, ...chain.segments.map((g) => g.to)];
    return { start: endOf(chain), segments: chain.segments.map((g, i) => ({ ...g, to: nodes[i] })).reverse() };
  };
  const meets = (a, b) => dist(a, b) < 0.0005;
  // Desenhos 16×16 dos símbolos de restrição
  const LOCK = "M5 7.5V6a3 3 0 0 1 6 0v1.5 M4.5 7.5h7v5h-7z";
  const GLYPHS = {
    length: LOCK,
    radius: LOCK,
    horizontal: "M3 8h10",
    vertical: "M8 3v10",
    parallel: "M4 12l4-8 M8 12l4-8",
    perpendicular: "M8 3v9 M3 12h10",
    equal: "M4 6h8 M4 10h8",
    tangent: "M3 13h10 M8 13a4 4 0 1 1 0-8a4 4 0 1 1 0 8",
  };

  // Refaz a lista de desenhos e reaponta as restrições; as que perderam o lado saem
  const rebuild = (loops, constraints, removed, chains) => {
    const where = new Map();
    const next = [];
    loops.forEach((loop, i) => {
      if (removed.has(i)) return;
      for (let g = 0; g < (loop.segments?.length || 0); g++) where.set(`${i}:${g}`, { loop: next.length, segment: g });
      where.set(`${i}:`, { loop: next.length });
      next.push(loop);
    });
    for (const chain of chains) {
      if (!chain.segments.length) continue;
      chain.segments.forEach((g, segment) => g.src && where.set(g.src, { loop: next.length, segment }));
      const open = !meets(chain.start, endOf(chain));
      next.push({ type: "path", ...(open && { open: true }), start: chain.start, segments: chain.segments.map((g) => (g.via ? { to: g.to, via: g.via } : { to: g.to })) });
    }
    const kept = constraints.map((c) => ({ ...c, refs: c.refs.map((r) => where.get(`${r.loop}:${r.segment ?? ""}`)) })).filter((c) => c.refs.every(Boolean));
    return [next, kept];
  };
  // O que sobra de uma linha achatada no plano: ponto, reta, arco, círculo ou várias retas
  const projected = (points) => {
    const first = points[0], last = points.at(-1);
    const farthest = (from) => points.reduce((best, p) => (dist(p, from) > dist(best, from) ? p : best), from);
    const a = farthest(first), b = farthest(a);
    if (dist(a, b) < 0.01) return { type: "point", p: first };
    const length = dist(a, b);
    // Toda sobre uma reta (aresta reta, ou círculo visto de perfil)
    if (points.every((p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length < 0.01)) {
      return { type: "path", start: a, segments: [{ to: b }] };
    }
    const closed = dist(first, last) < 0.01;
    const n = points.length - 1;
    const [p, q, r] = closed ? [first, points[Math.floor(n / 3)], points[Math.floor((2 * n) / 3)]] : [first, points[Math.floor(n / 2)], last];
    const d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
    if (Math.abs(d) > 1e-9 && points.length > 3) {
      const [sp, sq, sr] = [p, q, r].map(([x, y]) => x * x + y * y);
      const center = [(sp * (q[1] - r[1]) + sq * (r[1] - p[1]) + sr * (p[1] - q[1])) / d, (sp * (r[0] - q[0]) + sq * (p[0] - r[0]) + sr * (q[0] - p[0])) / d];
      const radius = dist(center, p);
      if (points.every((m) => Math.abs(dist(center, m) - radius) < Math.max(0.02, radius * 0.002))) {
        return closed ? { type: "circle", cx: round(center[0]), cy: round(center[1]), r: round(radius) } : { type: "path", start: first, segments: [{ to: last, via: q }] };
      }
    }
    // Outra curva (elipse, spline): uma poligonal
    const step = Math.max(1, Math.ceil(n / 32));
    const nodes = points.filter((_, i) => i % step === 0 && i < n);
    return { type: "path", start: nodes[0], segments: [...nodes.slice(1), last].map((to) => ({ to })) };
  };

  // Emenda as correntes que se tocam nas pontas
  const joined = (chains) => {
    const list = chains.map((c) => ({ start: c.start, segments: [...c.segments] }));
    const touch = (a, b) => dist(a, b) < 0.01;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        let head = list[i], tail = list[j];
        if (touch(head.start, endOf(head))) break; // já fechou
        if (touch(head.start, tail.start) || touch(head.start, endOf(tail))) head = reversed(head);
        if (!touch(endOf(head), tail.start)) tail = reversed(tail);
        if (!touch(endOf(head), tail.start)) continue;
        list[i] = { start: head.start, segments: [...head.segments, ...tail.segments] };
        list.splice(j, 1);
        j = i; // a ponta mudou: procura de novo
      }
      // A última emenda fecha exatamente no começo
      const chain = list[i], end = chain.segments.at(-1);
      if (chain.segments.length > 1 && touch(chain.start, end.to)) chain.segments[chain.segments.length - 1] = { ...end, to: chain.start };
    }
    return list;
  };

  // Só os contornos fechados viram sólido
  const closedOnly = (loops, constraints) => rebuild(loops, constraints, new Set(loops.flatMap((l, i) => (l.open ? [i] : []))), []);

  Object.assign(window.Model3DStudio, {
    SKETCH_TOOLS: TOOLS, TOOL_VARIANTS: VARIANTS,
    sketch: null,
    childPath: null,

    /* ---------------- passos antigos (filhos de grupos) ---------------- */
    // Peça apontada por [grupo, ..., filho]
    resolve(path, list = this.model.features) {
      let node = null;
      for (const id of path) {
        node = list.find((f) => f.id === id);
        if (!node) return null;
        list = node.children || [];
      }
      return node;
    },

    target() {
      return this.childPath ? this.resolve(this.childPath) : this.selected();
    },

    selectChild(path) {
      this.selection = [path[0]];
      this.childPath = path.length > 1 ? path : null;
      this.refresh();
    },

    removeChild() {
      const path = this.childPath;
      if (!path) return;
      const parent = this.resolve(path.slice(0, -1));
      if (parent.children.length <= 1) return showToast("O grupo precisa de pelo menos uma peça.", "info");
      this.childPath = null;
      this.change(() => {
        const group = this.resolve(path.slice(0, -1));
        group.children = group.children.filter((c) => c.id !== path.at(-1));
      });
    },

    // Posição de um passo no mundo, passando pelos grupos acima dele
    worldOf(path) {
      let f = this.resolve(path);
      let world = { position: f.position, rotation: f.rotation, mirror: f.mirror };
      for (let i = path.length - 1; i > 0; i--) world = this.view.compose(this.resolve(path.slice(0, i)), world);
      return world;
    },

    /* ---------------- entrar e sair do esboço ---------------- */
    // face: { id, point, normal } para desenhar numa face; sem ela, o plano é escolhido antes
    // then: o que fazer com o esboço já aberto (por exemplo, escolher a ferramenta)
    startSketch(face, then) {
      if (!face) return this.pickSketchPlane(then);
      this.openSketch({ plane: this.view.planeFromFace(face), loops: [], h: 10, onFace: face.id || null, edit: null });
      then?.();
    },

    /* ---------------- escolha do plano ---------------- */
    // Mostra os três planos da origem na cena; também vale clicar numa face de uma peça
    pickSketchPlane(then) {
      this.closeSketch();
      this.setTool(null);
      this.select(null);
      const planes = [
        { id: "xy", label: "XY", rotation: [0, 0, 0] },
        { id: "xz", label: "XZ", rotation: [90, 0, 0] },
        { id: "yz", label: "YZ", rotation: [90, 90, 0] },
      ].map((p) => ({ ...p, position: [0, 0, 0] }));
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "m3d-planes");
      svg.innerHTML = planes.map((p) => `<g class="m3d-plane is-${p.id}" data-plane="${p.id}" role="button" tabindex="0" aria-label="Desenhar no plano ${p.label}"><polygon></polygon><text>${p.label}</text></g>`).join("");
      this.view.el.appendChild(svg);
      this.planePick = { svg, planes, then };

      const choose = (e) => {
        // Uma face de peça sob o ponteiro vale mais que o plano desenhado por cima dela
        const face = e.type === "click" && this.view.faceAt(e.clientX, e.clientY);
        if (face) return this.pickSketchFace(face);
        const id = e.target.closest?.("[data-plane]")?.dataset.plane;
        const plane = planes.find((p) => p.id === id);
        if (plane) this.openPickedPlane({ plane: { position: plane.position, rotation: plane.rotation }, onFace: null });
      };
      svg.addEventListener("click", choose);
      svg.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(e); } });

      // Tamanho fixo na tela, qualquer que seja o zoom
      const unit = () => {
        const o = this.view.planeScreen(planes[0], [0, 0]);
        const axes = [[planes[0], [10, 0]], [planes[0], [0, 10]], [planes[1], [0, 10]]].map(([p, uv]) => {
          const q = this.view.planeScreen(p, uv);
          return [(q[0] - o[0]) / 10, (q[1] - o[1]) / 10];
        });
        return { o, axes, px: Math.max(...axes.map((v) => Math.hypot(...v)), 1e-6) };
      };
      const draw = () => {
        const box = svg.getBoundingClientRect();
        const size = 68 / unit().px;
        // Os planos ficam virados para quem olha, como um canto de sala, sem um cobrir o outro
        const [sx, sy, sz] = this.view.viewSide().map((v) => (v < 0 ? -1 : 1));
        const signs = { xy: [sx, sy], xz: [sx, sz], yz: [sy, sz] };
        for (const p of planes) {
          const [a, b] = signs[p.id];
          const at = (uv) => { const q = this.view.planeScreen(p, uv); return [q[0] - box.left, q[1] - box.top]; };
          const g = svg.querySelector(`[data-plane="${p.id}"]`);
          g.firstChild.setAttribute("points", [[0, 0], [size, 0], [size, size], [0, size]].map(([u, v]) => at([u * a, v * b]).join(",")).join(" "));
          const [x, y] = at([size * 0.55 * a, size * 0.55 * b]);
          g.lastChild.setAttribute("x", x);
          g.lastChild.setAttribute("y", y);
        }
      };
      // Se algum plano está quase de perfil (ou a origem saiu da tela), vira para a vista isométrica
      const { o, axes, px } = unit();
      const area = (a, b) => Math.abs(a[0] * b[1] - a[1] * b[0]) / (px * px);
      const [x, y, z] = axes;
      const r = svg.getBoundingClientRect();
      const offscreen = o[0] < r.left || o[0] > r.right || o[1] < r.top || o[1] > r.bottom;
      if (offscreen || Math.min(area(x, y), area(x, z), area(y, z)) < 0.2) this.view.lookAtPlane({ position: [0, 0, 0], rotation: [45, 35.264, 0] });
      this.view.setFrameHook(draw);
      draw();
      this.showHint("Escolha onde desenhar: clique num plano ou numa face · Esc cancela");
    },

    // Clique na cena durante a escolha: só faces de peças contam
    pickSketchFace(hit) {
      // O id vem da peça atingida: um esboço salvo na frente dela não conta
      if (hit?.id) this.openPickedPlane({ plane: this.view.planeFromFace(hit), onFace: hit.id });
    },

    openPickedPlane({ plane, onFace }) {
      const { then } = this.planePick;
      this.cancelPlanePick();
      this.openSketch({ plane, loops: [], h: 10, onFace, edit: null });
      then?.();
    },

    cancelPlanePick() {
      const pick = this.planePick;
      if (!pick) return;
      this.planePick = null;
      pick.svg.remove();
      this.view.setFrameHook(null);
      this.showHint();
    },

    editSketch() {
      const path = this.childPath || (this.selectedId ? [this.selectedId] : null);
      const f = path && this.resolve(path);
      if (!f?.params.loops) return;
      const world = this.worldOf(path);
      // Um esboço salvo já está no próprio plano
      const offset = f.type === "extrude" ? -f.params.dir * f.params.h / 2 : 0;
      const plane = { position: this.view.offsetPoint(world, [0, 0, offset]), rotation: world.rotation, mirror: world.mirror };
      this.openSketch({
        plane, loops: clone(f.params.loops), h: f.type === "extrude" ? f.params.dir * f.params.h : 10,
        onFace: f.params.onFace || null, edit: path, kind: f.type, constraints: clone(f.params.constraints || []), axis: f.params.axis || "y", angle: f.params.angle || 360, flip: !!f.params.flip,
      });
    },

    openSketch(data) {
      this.closeSketch();
      this.sketch = { axis: "y", angle: 360, ...data, model: this.model, tool: "select", refs: [], ghost: null, draft: null, cursor: null, picked: null, extra: null, history: [], ...data, constraints: data.constraints || [] };
            import("./constraints.js").then(async (m) => {
        const gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
      }).catch((e) => { console.error(e); showToast("As restrições não carregaram.", "error"); });
      this.setTool(null);
      this.selection = [];
      this.childPath = null;
      this.view.lookAtPlane(this.sketch.plane);
      this.mountSketch();
      this.refresh();
    },

    closeSketch() {
      this.cancelPlanePick();
      this.cancelExtrude?.();
      this.cancelRevolve?.();
      const s = this.sketch;
      if (!s) return;
      this.sketch = null;
      s.layer?.remove();
      this.view.el.querySelector(".m3d-len-input")?.remove();
      this.view.el.querySelector("canvas").style.cursor = "";
      s.bar?.remove();
      s.coords?.remove();
      s.listeners?.abort();
      this.view.setFrameHook(null);
      this.showHint();
    },

    cancelSketch() {
      this.closeSketch();
      this.refresh();
    },

    mountSketch() {
      const s = this.sketch;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "m3d-sketch");
      this.view.el.appendChild(svg);
      s.layer = svg;
      this.bindCotas(svg);
      svg.addEventListener("click", (e) => {
        const label = e.target.closest(".len");
        if (label) this.editLength({ loop: Number(label.dataset.loop), segment: Number(label.dataset.segment) }, e.clientX, e.clientY);
      });

      const bar = document.createElement("div");
      bar.className = "m3d-sketch-bar";
      this.root.querySelector(".m3d-stage").appendChild(bar);
      s.bar = bar;
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const d = b.dataset;
        if (d.do === "cancel") this.cancelSketch();
        else if (d.do === "save") this.saveSketch();
        else if (d.do === "erase") this.eraseSketchPick();
        else if (d.do === "project") this.projectSketch();
        else if (d.con) this.addConstraint(d.con);
        else if (d.uncon) this.removeConstraint(Number(d.uncon));
        e.stopPropagation();
      });
      bar.addEventListener("change", (e) => {
        e.stopPropagation();
        const t = e.target;
        if (t.dataset.dim) this.setSketchDim(t.dataset.dim, num(t.value));
      });

      // Botões do mouse na cena: o esquerdo desenha e o direito abre as ferramentas.
      // O meio e a roda continuam com a câmera.
      s.listeners = new AbortController();
      const options = { capture: true, signal: s.listeners.signal };
      const canvas = this.view.el.querySelector("canvas");
      let down = null;
      const mine = (e) => e.target === canvas && e.button !== 1;
      this.view.el.addEventListener("pointerdown", (e) => {
        if (!mine(e)) return;
        e.stopPropagation();
        down = { x: e.clientX, y: e.clientY, button: e.button };
        if (e.button === 0) this.sketchDown(e);
      }, options);
      window.addEventListener("pointermove", (e) => {
        if (e.target === canvas || s.drag) this.sketchMove(e, down);
      }, options);
      window.addEventListener("pointerup", (e) => {
        if (!down || e.button !== down.button) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5;
        if (e.target === canvas) e.stopPropagation();
        const start = down;
        down = null;
        if (e.button === 0) this.sketchUp(e, moved, start);
        else if (!moved) {
          const found = s.tool === "select" && e.target === canvas && this.pickSketch(e);
          if (found && found.point === undefined) this.openSketchElementMenu(found, e.clientX, e.clientY);
          else this.openSketchMenu(e.clientX, e.clientY);
        }
      }, options);
      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== "model3d" || e.target.closest?.("input, textarea, select") || document.getElementById("board-radial-editor-backdrop")) return;
        const key = e.key.toLowerCase();
        if (key === "p" && !e.ctrlKey && !e.metaKey && !e.altKey) this.projectSketch();
        else if (key === "escape") {
          if (this.closeRadial()) {} else if (s.refs.length) { s.refs = []; this.renderSketchBar(); this.drawSketch(); } else if (s.draft) { s.draft = null; this.drawSketch(); } else this.cancelSketch();
        } else if (key === "delete" || key === "backspace") this.eraseSketchPick();
        else if ((e.ctrlKey || e.metaKey) && key === "z") this.undoSketch();
        else if (!((e.ctrlKey || e.metaKey) && (key === "y" || key === "d"))) return;
        e.preventDefault();
        e.stopPropagation();
      }, options);

      // Mesmo retângulo de seleção da cena 3D, com o botão direito
      import("./marquee.js").then((m) => {
        if (this.sketch !== s) return;
        m.createMarquee({
          el: this.view.el, canvas, signal: s.listeners.signal, enabled: () => true,
          onDrag: (box, full, additive, drag) => this.boxSketch(m, box, full, additive, drag),
        });
      });

      this.view.setFrameHook(() => this.drawSketch());
      this.renderSketchBar();
      this.drawSketch();
    },

    setSketchTool(tool) {
      const s = this.sketch;
      // Arco e linha fazem parte do mesmo contorno
      if (!(s.draft?.type === "path" && (tool === "line" || tool === "arc"))) s.draft = null;
      if (s.draft) delete s.draft.end;
      s.tool = tool;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    openSketchMenu(x, y) {
      const s = this.sketch;
      const items = TOOLS.map((t) => [...t]);
      if (!s.edit || s.kind === "sketch") items.push(...this.solidItems(!!s.onFace));
      items.push(["cancel", "Cancelar o esboço", "M6 6l12 12M18 6L6 18"]);
      this.openRadial(x, y, items, (id) => {
        if (id === "cancel") this.cancelSketch();
        else if (!this.solidChoice(id, x, y, (type, options) => { Object.assign(s, options); this.finishSketch(type); })) this.setSketchTool(id);
      }, ["rectcenter", "rect3"].includes(s.tool) ? "rect" : s.tool, false, "sketch");
    },

    /* ---------------- extrudar e revolucionar (pelo menu circular) ---------------- */
    solidItems(onFace) {
      return [
        ["extrude", "Extrudar", "M12 15V3M8 7l4-4 4 4M5 15l7 4 7-4M5 15v3l7 4 7-4v-3"],
        ...(onFace ? [["cut", "Cortar na face", "M12 3v12M8 11l4 4 4-4M5 17v3h14v-3"]] : []),
        ["revolve", "Revolucionar", "M12 3v18M7 8c-3 1-4 2.500-4 4s4 4 9 4 9-2 9-4-1-3-4-4M17 5l1 3-3 1"],
      ];
    },

    // Trata a escolha; devolve false quando não é uma das ações de sólido
    solidChoice(id, x, y, run) {
      if (id !== "extrude" && id !== "cut" && id !== "revolve") return false;
      const s = this.sketch;
      if (id === "revolve") {
        run("revolve", { ask: true }); // o eixo e o ângulo são escolhidos na cena
        return true;
      }
      run("extrude", { h: id === "cut" ? -10 : 10, ask: true }); // o valor é escolhido na cena
      return true;
    },

    // A partir de um esboço salvo, sem abrir o desenho
    solidFromSaved(id, type, options) {
      const f = this.model.features.find((i) => i.id === id);
      if (!f) return;
      this.closeSketch();
      this.sketch = {
        model: this.model, loops: clone(f.params.loops), constraints: clone(f.params.constraints || []), draft: null,
        plane: { position: f.position, rotation: f.rotation }, onFace: f.params.onFace || null,
        edit: [id], kind: "sketch", h: 10, axis: "y", angle: 360, ...options,
      };
      return this.finishSketch(type);
    },

    /* ---------------- desenho com o mouse ---------------- */
    // Ponto do plano sob o ponteiro, encaixado em pontos existentes, na grade e no alinhamento
    sketchPoint(e) {
      const s = this.sketch;
      const raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw) return null;
      const near = (p) => { const q = this.view.planeScreen(s.plane, p); return Math.hypot(q[0] - e.clientX, q[1] - e.clientY) < 10; };
      const existing = [...s.loops.flatMap(pointsOf), ...(s.draft?.type === "path" ? pointsOf(s.draft) : []), [0, 0]]
        .filter((p) => !(s.drag && s.drag.skip?.(p)));
      const hit = existing.find(near);
      if (hit) return [...hit];
      const step = this.snap;
      const point = raw.map((v) => round(step ? Math.round(v / step) * step : v));
      const last = s.draft?.type === "path" ? (s.draft.segments.at(-1)?.to || s.draft.start) : null;
      if (last) {
        for (const i of [0, 1]) {
          const aligned = [...point];
          aligned[i] = last[i];
          if (near(aligned)) return aligned;
        }
      }
      return point;
    },

    keep() {
      const s = this.sketch;
      s.history.push(JSON.stringify([s.loops, s.constraints]));
    },

    // Aplica um desenho novo respeitando as restrições; false quando elas não cabem juntas
    commit(loops, constraints, { pinned, remember = true, loose = false } = {}) {
      const s = this.sketch;
      let next = loops;
      if (constraints.length) {
        if (!this.solver) { showToast("O solucionador ainda está carregando.", "info"); return false; }
        next = this.solver(loops, constraints, pinned) || (loose && pinned && this.solver(loops, constraints)) || null;
        if (!next) { if (remember) showToast("Essa restrição entra em conflito com as outras.", "warning"); return false; }
      }
      if (remember) this.keep();
      s.loops = next;
      s.constraints = constraints;
      return true;
    },

    // Acrescenta restrições aos elementos escolhidos
    addConstraint(type, value) {
      const s = this.sketch;
      let loops = clone(s.loops);
      let constraints = clone(s.constraints);
      const refs = [s.picked, s.extra].filter(Boolean).map(({ loop, segment }) => (loops[loop].type === "circle" ? { loop } : { loop, segment }));
      for (const { loop } of refs) {
        if (loops[loop].type !== "rect") continue;
        loops[loop] = asPath(loops[loop]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((t, segment) => ({ type: t, refs: [{ loop, segment }] })));
      }
      const single = ["horizontal", "vertical", "length", "radius", "depth"].includes(type);
      const used = single ? refs.slice(0, 1) : refs.slice(0, 2);
      // A mesma restrição no mesmo lugar é substituída; horizontal e vertical se excluem
      const replaces = (c) => c.refs.length === used.length && c.refs.every((r) => used.some((u) => sameRef(u, r)))
        && (c.type === type || (["horizontal", "vertical"].includes(type) && ["horizontal", "vertical"].includes(c.type)));
      const dim = constraints.find((c) => c.type === type && replaces(c))?.dim; // a cota continua onde está
      constraints = constraints.filter((c) => !replaces(c));
      const added = { type, refs: used, ...(dim && { dim }) };
      if (type === "length" || type === "radius" || type === "depth") {
        added.value = value ?? this.measure(loops, used[0], type);
        if (!(added.value > 0)) return;
      }
      constraints.push(added);
      // Na cota de comprimento o começo do lado fica onde está (se der); senão o desenho se ajusta livre
      const pinned = type === "length" ? `p${used[0].loop}_${used[0].segment}`
        : type === "depth" ? [used[0].segment, (used[0].segment + 1) % (loops[used[0].loop].segments.length + (loops[used[0].loop].open ? 1 : 0))].map((n) => `p${used[0].loop}_${n}`) : undefined;
      this.commit(loops, constraints, { pinned, loose: true });
      this.renderSketchBar();
      this.drawSketch();
    },

    measure(loops, ref, type) {
      const loop = loops[ref.loop];
      if (loop.type === "circle") return loop.r;
      const n = ref.segment;
      const from = n ? loop.segments[n - 1].to : loop.start, segment = loop.segments[n];
      if (type === "length") return round(dist(from, segment.to));
      const line = this.outline({ from, ...segment });
      if (type === "depth") return round(dist(line[16], [(from[0] + segment.to[0]) / 2, (from[1] + segment.to[1]) / 2]));
      // raio do arco: distância do centro (equidistante de três pontos) a um deles
      const [a, b, c] = [line[0], line[16], line[32]];
      const [ab, bc, ca] = [dist(a, b), dist(b, c), dist(c, a)];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      return area ? round((ab * bc * ca) / (4 * area)) : 0;
    },

    removeConstraint(index) {
      const s = this.sketch;
      this.keep();
      s.constraints.splice(index, 1);
      this.renderSketchBar();
      this.drawSketch();
    },

    undoSketch() {
      const s = this.sketch;
      if (s.draft) {
        s.draft = null;
      } else if (s.history.length) [s.loops, s.constraints] = JSON.parse(s.history.pop());
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    addLoop(loop) {
      this.keep();
      this.sketch.loops.push(loop);
      this.sketch.draft = null;
      this.renderSketchBar();
    },

    sketchDown(e) {
      const s = this.sketch;
      if (s.tool !== "select") return;
      const found = this.pickSketch(e);
      // Com vários escolhidos, arrastar um deles (ou uma ponta deles) leva o grupo inteiro
      const group = this.selectedSketch();
      if (!e.shiftKey && found && group.length > 1 && group.some((r) => this.holds(r, found))) {
        s.drag = { group, found, from: this.view.planeLocal(s.plane, e.clientX, e.clientY), original: clone(s.loops), saved: false };
        return;
      }
      // Shift + clique escolhe o segundo elemento, para as restrições entre dois
      if (e.shiftKey && s.multi?.length && found) {
        this.setSketchSelection([...s.multi.filter((r) => !sameRef(r, found)), ...(s.multi.some((r) => sameRef(r, found)) ? [] : [found])]);
        this.renderSketchBar();
        return this.drawSketch();
      }
      if (e.shiftKey && s.picked && found) {
        s.extra = sameRef(s.picked, found) ? null : found;
        this.renderSketchBar();
        return this.drawSketch();
      }
      s.picked = found;
      s.extra = null;
      s.multi = [];
      // Sem desenho sob o ponteiro, o clique escolhe (ou solta) um elemento das peças, para projetar
      if (found) s.refs = [];
      else {
        const ref = this.partRef(e);
        if (!ref) s.refs = [];
        else if (s.refs.some((r) => r.key === ref.key)) s.refs = s.refs.filter((r) => r.key !== ref.key);
        else s.refs.push(ref);
      }
      this.renderSketchBar();
      this.drawSketch();
      if (!found) return;
      // Arrastar um ponto muda o desenho; arrastar a linha move o contorno inteiro
      const start = this.sketchPoint(e);
      const original = clone(s.loops[found.loop]);
      s.drag = { found, start, original, saved: false };
    },

    // O que foi apontado faz parte deste elemento? (o lado, o círculo ou uma das pontas)
    holds(ref, found) {
      if (ref.loop !== found.loop) return false;
      const loop = this.sketch.loops[ref.loop];
      if (found.point === undefined) return ref.segment === found.segment;
      const count = loop.segments.length + (loop.open ? 1 : 0);
      return found.point === ref.segment || found.point === (ref.segment + 1) % count;
    },

    // Move as pontas dos lados escolhidos (os vizinhos esticam) e os círculos escolhidos
    moveGroup(point) {
      const s = this.sketch;
      const { group, from, original } = s.drag;
      const step = this.snap;
      const [du, dv] = [0, 1].map((i) => round(step ? Math.round((point[i] - from[i]) / step) * step : point[i] - from[i]));
      if (!du && !dv && !s.drag.saved) return;
      if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
      const move = (p) => [round(p[0] + du), round(p[1] + dv)];
      let pinned;
      const next = original.map((source, i) => {
        const sides = new Set(group.filter((r) => r.loop === i).map((r) => r.segment));
        if (!group.some((r) => r.loop === i)) return source;
        if (source.type === "circle") { pinned ||= `o${i}`; return shifted(source, du, dv); }
        if (source.type === "rect" && sides.size === 4) return shifted(source, du, dv);
        const loop = source.type === "rect" ? asPath(source) : clone(source);
        const count = loop.segments.length + (loop.open ? 1 : 0);
        const moving = new Set([...sides].flatMap((k) => [k, (k + 1) % count]));
        const nodes = [loop.start, ...loop.segments.map((g) => g.to)].slice(0, count).map((p, n) => (moving.has(n) ? move(p) : p));
        loop.start = nodes[0];
        loop.segments.forEach((g, k) => {
          g.to = nodes[(k + 1) % count];
          if (g.via && sides.has(k)) g.via = move(g.via);
        });
        pinned ||= `p${i}_${[...moving][0]}`;
        return loop;
      });
      // As restrições continuam valendo; sem solução, o grupo não anda
      this.commit(next, s.constraints, { pinned, loose: true, remember: false });
    },

    /* ---------------- projetar elementos das peças ---------------- */
    // Vértice, aresta ou face de uma peça sob o ponteiro, com as linhas dele no mundo
    partRef(e) {
      const found = this.view.elementAt(e.clientX, e.clientY);
      if (!found) return null;
      const line = (points) => points.filter((_, i) => !i || i % 2).map((p) => p.toArray());
      const key = `${found.id}:${found.ref?.key || found.kind}`;
      if (found.kind === "vertex") return { key, point: found.ref.point.toArray(), lines: [] };
      const edges = found.kind === "edge" ? [found.ref] : found.edges;
      return edges.length ? { key, lines: edges.map((edge) => line(edge.points)) } : null;
    },

    // Desenha no esboço a sombra dos elementos escolhidos (ou do que está sob o ponteiro)
    projectSketch() {
      const s = this.sketch;
      const under = !s.refs.length && s.mouse ? this.partRef(s.mouse) : null;
      const refs = under ? [under] : s.refs;
      if (!refs.length) return showToast("Aponte ou escolha um vértice, aresta ou face de uma peça e aperte P.", "info");
      const flat = (point) => this.view.planeCoords(s.plane, point).map(round);
      const same = (a, b) => dist(a, b) < 0.01;
      const circles = s.loops.filter((l) => l.type === "circle");
      // Contornos abertos que já existem entram na emenda; os fechados só servem para não repetir
      const used = new Set(s.loops.flatMap((l, i) => (l.type === "path" && l.open && l.segments.length ? [i] : [])));
      const chains = [...used].map((i) => chainOf(s.loops[i], i));
      const sides = s.loops.flatMap((l) => {
        if (l.type === "circle") return [];
        const path = l.type === "rect" ? asPath(l) : l;
        const nodes = [path.start, ...path.segments.map((g) => g.to)];
        return path.segments.map((g, k) => [nodes[k], g.to, g.via]);
      });
      const isNew = (from, { to, via }) => {
        if (same(from, to) || sides.some(([a, b, v]) => !v === !via && (!via || same(v, via)) && ((same(a, from) && same(b, to)) || (same(a, to) && same(b, from))))) return false;
        sides.push([from, to, via]);
        return true;
      };
      const loose = []; // pontos soltos
      let added = 0;
      const addPoint = (p) => {
        if (s.loops.some((l) => pointsOf(l).some((q) => same(p, q))) || loose.some((q) => same(p, q))) return;
        loose.push(p);
        added++;
      };
      const addPiece = (start, segments) => {
        let from = start;
        for (const g of segments) {
          if (isNew(from, g)) { chains.push({ start: from, segments: [g] }); added++; }
          from = g.to;
        }
      };
      for (const ref of refs) {
        if (ref.point) addPoint(flat(ref.point));
        for (const line of ref.lines) {
          const shape = projected(line.map(flat));
          if (shape.type === "point") addPoint(shape.p);
          else if (shape.type === "circle") {
            if (circles.some((c) => same([c.cx, c.cy], [shape.cx, shape.cy]) && Math.abs(c.r - shape.r) < 0.01)) continue;
            circles.push(shape);
            added++;
          } else addPiece(shape.start, shape.segments);
        }
      }
      if (!added) return showToast("Isso já está no esboço.", "info");
      this.keep();
      const [loops, constraints] = rebuild(s.loops, s.constraints, used, joined(chains));
      const drawn = [...loops, ...circles.filter((c) => !s.loops.includes(c))];
      // Uma aresta vista de ponta vira um ponto; se ele já é ponta de uma linha, não precisa dele
      const taken = drawn.flatMap(pointsOf);
      const dots = loose.filter((p) => !taken.some((q) => same(p, q)));
      s.loops = [...drawn, ...dots.map((start) => ({ type: "path", open: true, start, segments: [] }))];
      s.constraints = constraints;
      s.refs = [];
      s.ghost = s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    pickSketch(e) {
      const s = this.sketch;
      const screen = (p) => this.view.planeScreen(s.plane, p);
      const at = [e.clientX, e.clientY];
      const toSegment = (a, b) => {
        const d = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
        return dist(at, [a[0] + d[0] * t, a[1] + d[1] * t]);
      };
      for (let i = s.loops.length - 1; i >= 0; i--) {
        const loop = s.loops[i];
        if (loop.type === "path") {
          const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
          const point = nodes.findIndex((p) => dist(screen(p), at) < 9);
          if (point >= 0) return { loop: i, point: loop.open ? point : point % loop.segments.length };
          const segment = loop.segments.findIndex((g, n) => {
            const line = this.outline(g.via ? { from: nodes[n], ...g } : null) || [nodes[n], g.to];
            return line.some((p, k) => k && toSegment(screen(line[k - 1]), screen(p)) < 7);
          });
          if (segment >= 0) return { loop: i, segment };
        } else {
          const line = this.outline(loop);
          const side = line.findIndex((p, k) => k && toSegment(screen(line[k - 1]), screen(p)) < 7);
          if (side > 0) return loop.type === "rect" ? { loop: i, segment: side - 1 } : { loop: i };
        }
      }
      return null;
    },

    sketchMove(e, down) {
      const s = this.sketch;
      if (s.drag?.group) {
        const point = this.view.planeLocal(s.plane, e.clientX, e.clientY);
        if (point && down) this.moveGroup(point);
      } else if (s.drag) {
        const point = this.sketchPoint(e);
        if (!point || !down) return;
        const { found, start, original } = s.drag;
        // Pontas soltas são magnéticas: perto de outra ponta, grudam nela
        if (found.point !== undefined && original.open && (found.point === 0 || found.point === original.segments.length)) {
          const near = this.magnetEnd([e.clientX, e.clientY], (i, end) => i === found.loop && end === (found.point ? 1 : 0));
          if (near) point.splice(0, 2, ...near.point);
        }
        let du = point[0] - start[0], dv = point[1] - start[1];
        if (found.point === undefined && original.open) {
          // Arrastando o traço inteiro, qualquer das duas pontas dele pode grudar
          for (const end of [original.start, endOf(original)]) {
            const moved = [end[0] + du, end[1] + dv];
            const near = this.magnetEnd(this.view.planeScreen(s.plane, moved), (i) => i === found.loop);
            if (near) { du += near.point[0] - moved[0]; dv += near.point[1] - moved[1]; break; }
          }
        }
        if (!du && !dv && !s.drag.saved) return;
        if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
        const before = s.loops;
        s.loops = [...s.loops];
        if (found.point !== undefined) {
          const loop = clone(original);
          const n = found.point;
          if (n === 0) { loop.start = point; if (!loop.open) loop.segments.at(-1).to = point; }
          else loop.segments[n - 1].to = point;
          s.loops[found.loop] = loop;
        } else s.loops[found.loop] = shifted(original, du, dv);
        // O ponto arrastado fica preso ao mouse e o resto se ajusta; sem solução, não anda
        const pinned = found.point !== undefined ? `p${found.loop}_${found.point}` : original.type === "circle" ? `o${found.loop}` : undefined;
        const moved = s.loops;
        s.loops = before;
        this.commit(moved, s.constraints, { pinned, remember: false });
      } else {
        s.cursor = this.sketchPoint(e);
        s.hover = s.tool === "select" ? this.pickSketch(e) : null;
        s.mouse = { clientX: e.clientX, clientY: e.clientY };
        s.ghost = s.tool === "select" && !s.hover && !down ? this.partRef(e) : null;
        e.target.style.cursor = s.hover || s.ghost ? "pointer" : "";
      }
      this.drawSketch();
    },

    // Ponta solta a menos de 14 px do lugar apontado na tela (`skip` tira a que está sendo arrastada)
    magnetEnd(at, skip) {
      const s = this.sketch;
      let best = null, range = 14;
      s.loops.forEach((loop, i) => {
        if (loop.type !== "path" || !loop.open) return;
        [loop.start, endOf(loop)].forEach((point, end) => {
          const d = skip(i, end) ? Infinity : dist(this.view.planeScreen(s.plane, point), at);
          if (d < range) { best = { point: [...point] }; range = d; }
        });
      });
      return best;
    },

    // Pontas que passaram a se encontrar viram um contorno só; se derem a volta, ele fica fechado
    joinEnds() {
      const s = this.sketch;
      const touch = (a, b) => dist(a, b) < 0.01;
      const open = (l) => l.type === "path" && l.open;
      const closeUp = (chain) => {
        // Com um trecho só não há área para fechar
        if (chain.segments.length > 1 && touch(chain.start, endOf(chain))) chain.segments.at(-1).to = [...chain.start];
        return chain;
      };
      const find = () => {
        for (const [i, a] of s.loops.entries()) {
          if (!open(a)) continue;
          if (a.segments.length > 1 && touch(a.start, endOf(a))) return { removed: [i], chain: chainOf(a, i) };
          for (let j = i + 1; j < s.loops.length; j++) {
            const b = s.loops[j];
            if (!open(b)) continue;
            for (const head of [chainOf(a, i), reversed(chainOf(a, i))]) {
              for (const tail of [chainOf(b, j), reversed(chainOf(b, j))]) {
                if (touch(endOf(head), tail.start)) return { removed: [i, j], chain: { start: head.start, segments: [...head.segments, ...tail.segments] } };
              }
            }
          }
        }
        return null;
      };
      let joined = false, found;
      while ((found = find())) {
        [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set(found.removed), [closeUp(found.chain)]);
        joined = true;
      }
      if (!joined) return;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
    },

    sketchUp(e, moved, press) {
      const s = this.sketch;
      if (s.drag) {
        // Clique sem arrastar num elemento do grupo escolhe só ele
        if (s.drag.group && !moved) this.setSketchSelection([s.drag.found]);
        const { group, found, saved } = s.drag;
        s.drag = null;
        if (saved) this.joinEnds();
        this.renderSketchBar();
        this.drawSketch();
        return;
      }
      const p = this.sketchPoint(e);
      if (!p || s.tool === "select") return;
      const d = s.draft;
      if (s.tool === "rect3") {
        // Dois cliques fazem o primeiro lado (em qualquer ângulo) e o terceiro dá a altura
        if (!d) {
          const first = moved ? this.sketchPoint({ clientX: press.x, clientY: press.y }) : p;
          s.draft = { type: s.tool, a: first, ...(moved && dist(first, p) > 0.0005 && { b: p }) };
        } else if (!d.b) {
          if (dist(p, d.a) > 0.0005) d.b = p;
        } else {
          const shape = this.shapeFrom(d, p);
          if (shape) {
            this.addLoop(shape);
            // Os ângulos retos ficam amarrados: arrastar um canto ou cotar um lado mantém o retângulo
            const loop = s.loops.length - 1;
            s.constraints.push(...[0, 1, 2].map((n) => ({ type: "perpendicular", refs: [{ loop, segment: n }, { loop, segment: n + 1 }] })));
            this.renderSketchBar();
          }
        }
      } else if (s.tool === "rect" || s.tool === "rectcenter" || s.tool === "circle") {
        if (!d) {
          // Arrastar também funciona: o primeiro ponto é onde o botão foi apertado
          const first = moved ? this.sketchPoint({ clientX: press.x, clientY: press.y }) : p;
          s.draft = { type: s.tool, a: first };
          if (!moved) return this.drawSketch();
        }
        const shape = this.shapeFrom(s.draft, p);
        if (shape) this.addLoop(shape);
      } else if (!d) {
        if (s.tool === "arc") showToast("Clique no início, no fim e num ponto do meio do arco.", "info");
        s.draft = { type: "path", start: p, segments: [] };
      } else {
        // Linha: ponto A e ponto B. Arco: início, fim e um ponto do meio
        if (s.tool === "line") {
          if (dist(p, d.start) > 0.0005) this.addSegment({ to: p });
        } else if (!d.end) {
          if (dist(p, d.start) > 0.0005) d.end = p;
        } else this.addSegment({ to: d.end, via: p });
      }
      this.drawSketch();
    },

    shapeFrom(draft, p) {
      const a = draft.a;
      if (draft.type === "rectcenter") {
        // O primeiro ponto é o meio; o segundo, um canto
        const du = Math.abs(p[0] - a[0]), dv = Math.abs(p[1] - a[1]);
        return du > 0.0005 && dv > 0.0005 ? { type: "rect", x: round(a[0] - du), y: round(a[1] - dv), w: round(2 * du), h: round(2 * dv) } : null;
      }
      if (draft.type === "rect3") {
        const b = draft.b;
        if (!b) return null;
        // Altura: distância do terceiro ponto à reta do primeiro lado, para o lado em que ele está
        const length = dist(a, b), n = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
        const h = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
        if (Math.abs(h) <= 0.0005) return null;
        const up = (q) => [round(q[0] + n[0] * h), round(q[1] + n[1] * h)];
        return { type: "path", start: [...a], segments: [b, up(b), up(a), a].map((to) => ({ to: [...to] })) };
      }
      if (draft.type === "rect") {
        const w = Math.abs(p[0] - a[0]), h = Math.abs(p[1] - a[1]);
        return w > 0.0005 && h > 0.0005 ? { type: "rect", x: Math.min(a[0], p[0]), y: Math.min(a[1], p[1]), w: round(w), h: round(h) } : null;
      }
      const r = round(dist(a, p));
      return r > 0.0005 ? { type: "circle", cx: a[0], cy: a[1], r } : null;
    },

    /* ---------------- cotas e apagar ---------------- */
    setSketchDim(dim, value) {
      const s = this.sketch;
      const found = s.picked;
      if (!found || !Number.isFinite(value)) return;
      // Comprimento e raio digitados ficam amarrados (cota)
      if (dim === "len" || (dim === "r" && value > 0)) {
        if (value > 0) this.addConstraint(dim === "len" ? "length" : "radius", value);
        return;
      }
      const loops = clone(s.loops);
      const loop = loops[found.loop];
      let pinned;
      if (dim === "px" || dim === "py") {
        const n = found.point;
        const node = n ? loop.segments[n - 1].to : loop.start;
        const next = [...node];
        next[dim === "px" ? 0 : 1] = value;
        if (n) loop.segments[n - 1].to = next;
        else { loop.start = next; if (!loop.open) loop.segments.at(-1).to = next; }
        pinned = `p${found.loop}_${n}`;
      } else {
        if ((dim === "w" || dim === "h") && value <= 0) return;
        loop[dim] = value;
        if (loop.type === "circle") pinned = `o${found.loop}`;
      }
      if (this.commit(loops, s.constraints, { pinned })) this.joinEnds();
      this.renderSketchBar();
      this.drawSketch();
    },

    // Tudo o que está escolhido: os da seleção por retângulo ou o(s) clicado(s)
    selectedSketch() {
      const s = this.sketch;
      return s.multi?.length ? s.multi : [s.picked, s.extra].filter(Boolean);
    },

    // Um ou dois elementos ficam como no clique (com os botões de restrição); mais, só destacados
    setSketchSelection(refs) {
      const s = this.sketch;
      const few = refs.length <= 2;
      s.picked = (few && refs[0]) || null;
      s.extra = (few && refs[1]) || null;
      s.multi = few ? [] : refs;
    },

    boxSketch({ segmentHits, contains }, box, full, additive, drag) {
      const s = this.sketch;
      if (!drag.base) {
        drag.base = additive ? this.selectedSketch() : [];
        if (s.tool !== "select") this.setSketchTool("select");
      }
      const canvas = this.view.el.querySelector("canvas").getBoundingClientRect();
      const screen = (p) => { const q = this.view.planeScreen(s.plane, p); return [q[0] - canvas.left, q[1] - canvas.top]; };
      const all = s.loops.flatMap((loop, i) => (loop.type === "circle" ? [{ loop: i }]
        : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: i, segment }))));
      const hits = all.filter((ref) => {
        const line = this.sideOf(ref).map(screen);
        return full ? line.every((p) => contains(box, p)) : line.some((p, k) => k && segmentHits(line[k - 1], p, box));
      });
      this.setSketchSelection([...drag.base, ...hits.filter((h) => !drag.base.some((b) => sameRef(b, h)))]);
      this.renderSketchBar();
      this.drawSketch();
    },

    // Apaga só os lados escolhidos; círculo (ou um ponto escolhido) leva o contorno inteiro
    eraseSketchPick() {
      const s = this.sketch;
      const refs = this.selectedSketch();
      if (!refs.length) return;
      this.keep();
      const gone = new Map(); // contorno → lados apagados, ou null para o contorno todo
      for (const { loop, segment } of refs) {
        if (segment === undefined || s.loops[loop].type === "circle") gone.set(loop, null);
        else if (gone.get(loop) !== null) gone.set(loop, (gone.get(loop) || new Set()).add(segment));
      }
      const pieces = [];
      for (const [index, sides] of gone) {
        if (!sides) continue;
        let loop = s.loops[index];
        if (loop.type === "rect") loop = asPath(loop);
        const chain = chainOf(loop, index);
        let list = chain.segments.map((g, k) => ({ g, k, from: k ? chain.segments[k - 1].to : chain.start }));
        // Num contorno fechado, começa logo depois de um lado apagado para os restantes ficarem emendados
        if (!loop.open) {
          const cut = list.findIndex((item) => sides.has(item.k));
          list = [...list.slice(cut + 1), ...list.slice(0, cut + 1)];
        }
        let piece = null;
        for (const { g, k, from } of list) {
          if (sides.has(k)) { piece = null; continue; }
          if (!piece) pieces.push((piece = { start: from, segments: [] }));
          piece.segments.push(g);
        }
      }
      [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set(gone.keys()), pieces);
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    // Traços escolhidos, com as restrições que valem só entre eles
    copySketch() {
      const s = this.sketch;
      const refs = this.selectedSketch();
      if (!refs.length) return null;
      const taken = new Map(); // contorno → lados, ou null para o contorno todo
      for (const { loop, segment } of refs) {
        if (segment === undefined || s.loops[loop].type === "circle") taken.set(loop, null);
        else if (taken.get(loop) !== null) taken.set(loop, (taken.get(loop) || new Set()).add(segment));
      }
      const pieces = [], dropped = new Set();
      s.loops.forEach((loop, index) => {
        if (!taken.has(index)) return dropped.add(index);
        const sides = taken.get(index);
        const total = loop.type === "rect" ? 4 : loop.segments?.length;
        if (!sides || sides.size === total) return;
        // Só alguns lados: viram desenhos abertos
        dropped.add(index);
        const chain = chainOf(loop.type === "rect" ? asPath(loop) : loop, index);
        let list = chain.segments.map((g, k) => ({ g, k, from: k ? chain.segments[k - 1].to : chain.start }));
        if (!loop.open) {
          const cut = list.findIndex((item) => !sides.has(item.k));
          list = [...list.slice(cut + 1), ...list.slice(0, cut + 1)];
        }
        let piece = null;
        for (const { g, k, from } of list) {
          if (!sides.has(k)) { piece = null; continue; }
          if (!piece) pieces.push((piece = { start: from, segments: [] }));
          piece.segments.push(g);
        }
      });
      const [loops, constraints] = rebuild(s.loops, s.constraints, dropped, pieces);
      return { sketch: clone({ loops, constraints }) };
    },

    pasteSketch({ loops, constraints }, shift) {
      const s = this.sketch;
      this.keep();
      const base = s.loops.length;
      s.loops.push(...loops.map((l) => shifted(l, shift, -shift)));
      s.constraints.push(...constraints.map((c) => ({ ...c, refs: c.refs.map((r) => ({ ...r, loop: r.loop + base })) })));
      this.setSketchTool("select");
      this.setSketchSelection(loops.flatMap((l, i) => (l.type === "circle" ? [{ loop: base + i }]
        : Array.from({ length: l.type === "rect" ? 4 : l.segments.length }, (_, segment) => ({ loop: base + i, segment })))));
      this.renderSketchBar();
      this.drawSketch();
    },

    // Trecho novo: fica solto, ou emenda nas pontas soltas que tocar (e fecha o contorno se der a volta)
    addSegment(segment) {
      const s = this.sketch;
      const draft = { start: s.draft.start, segments: [segment] };
      const touching = (p, skip) => s.loops.findIndex((l, i) => i !== skip && l.type === "path" && l.open && (meets(l.start, p) || meets(endOf(l), p)));
      const a = touching(draft.start);
      let start = draft.start, segments = draft.segments;
      if (a >= 0) {
        let head = chainOf(s.loops[a], a);
        if (!meets(endOf(head), draft.start)) head = reversed(head);
        start = head.start;
        segments = [...head.segments, ...segments];
      }
      // As duas pontas no mesmo desenho: o trecho novo já o fecha
      const b = meets(start, segment.to) ? -1 : touching(segment.to, a);
      if (b >= 0) {
        let tail = chainOf(s.loops[b], b);
        if (!meets(tail.start, segment.to)) tail = reversed(tail);
        segments = [...segments, ...tail.segments];
      }
      this.keep();
      [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set([a, b]), [{ start, segments }]);
      s.draft = null;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
    },

    // Clique no comprimento escrito sobre o lado: digita o novo valor ali mesmo
    editLength(ref, x, y) {
      const s = this.sketch;
      this.view.el.querySelector(".m3d-len-input")?.remove();
      const loop = s.loops[ref.loop];
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.className = "m3d-field m3d-len-input";
      input.setAttribute("aria-label", "Comprimento em mm");
      input.value = String(round(this.lengthOf(loop, ref.segment))).replace(".", ",");
      const r = this.view.el.getBoundingClientRect();
      input.style.left = `${x - r.left}px`;
      input.style.top = `${y - r.top}px`;
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        const value = num(input.value);
        input.remove();
        if (!apply || this.sketch !== s || !(value > 0)) return;
        s.picked = ref;
        if (loop.type === "rect") this.setSketchDim(ref.segment % 2 ? "h" : "w", value);
        else this.setSketchDim("len", value);
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      });
      input.addEventListener("blur", () => finish(true));
      this.view.el.appendChild(input);
      input.focus();
      input.select();
    },

    lengthOf(loop, segment) {
      if (loop.type === "rect") return segment % 2 ? loop.h : loop.w;
      return dist(segment ? loop.segments[segment - 1].to : loop.start, loop.segments[segment].to);
    },

    // Pontos do lado apontado (ou do círculo inteiro)
    sideOf(ref) {
      const loop = this.sketch.loops[ref?.loop];
      if (!loop) return null;
      if (loop.type === "circle") return this.outline(loop);
      if (ref.segment === undefined) return null;
      if (loop.type === "rect") return this.outline(loop).slice(ref.segment, ref.segment + 2);
      const g = loop.segments[ref.segment];
      if (!g) return null;
      const from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
      return g.via ? this.outline({ from, ...g }) : [from, g.to];
    },

    renderSketchBar() {
      const s = this.sketch;
      const field = (label, attr, value) => `<label>${label}<input class="m3d-field" type="text" inputmode="decimal" ${attr} value="${value}"></label>`;
      const btn = (attr, label, extra = "") => `<button type="button" class="m3d-btn ${extra}" ${attr}>${label}</button>`;
      let dims = "", rules = "";
      if (s.picked && s.loops[s.picked.loop]) {
        const first = kindOf(s.loops, s.picked), second = kindOf(s.loops, s.extra);
        const round_ = (k) => k === "circle" || k === "arc";
        const offer = [];
        if (first && second) {
          if (first === "line" && second === "line") offer.push("parallel", "perpendicular", "equal");
          else if (first === "circle" && second === "circle") offer.push("tangent", "equal");
          else if ((first === "line" && round_(second)) || (second === "line" && round_(first))) offer.push("tangent");
        } else if (first === "line") offer.push("horizontal", "vertical", "length");
        else if (round_(first)) offer.push("radius");
        rules = offer.map((t) => btn(`data-con="${t}"`, t === "length" ? "Fixar comprimento" : t === "radius" ? "Fixar raio" : LABELS[t])).join("")
          + s.constraints.map((c, i) => (c.refs.some((r) => r.loop === s.picked.loop && (r.segment === undefined || s.picked.segment === undefined || r.segment === s.picked.segment))
            ? btn(`data-uncon="${i}" title="Tirar esta restrição"`, `${LABELS[c.type]}${c.value ? ` ${String(round(c.value)).replace(".", ",")}` : ""} ✕`, "chip") : "")).join("");
        const loop = s.loops[s.picked.loop];
        // Lado escolhido: o comprimento aparece sobre ele e o Delete apaga só ele
        const side = s.picked.segment !== undefined;
        if (!side) {
          if (loop.type === "circle") dims = field("Raio", 'data-dim="r"', round(loop.r));
          // Num ponto não se oferece apagar o contorno inteiro (o Delete continua valendo)
          if (s.picked.point === undefined) dims += btn('data-do="erase"', "Apagar contorno", "danger");
        }
      }
      const fresh = !s.edit || s.kind === "sketch";
      s.bar.innerHTML = `
        <div>
          ${btn('data-do="save"', s.edit ? "Salvar alterações" : "Salvar esboço", "primary")}
          ${btn('data-do="cancel"', "Cancelar")}</div>
        ${s.refs?.length ? `<div>${btn('data-do="project"', `Projetar ${s.refs.length} (P)`)}</div>` : ""}
        ${rules ? `<div>${rules}</div>` : ""}
        ${dims ? `<div>${dims}</div>` : ""}
      `;
      this.showHint(); // sem dica no topo durante o esboço
    },

    // Pontos para desenhar um contorno (arcos viram várias retas)
    outline(loop) {
      if (!loop) return null;
      if (loop.type === "rect") return [...pointsOf(loop), [loop.x, loop.y]];
      if (loop.type === "circle") {
        return Array.from({ length: 65 }, (_, i) => [loop.cx + loop.r * Math.cos((i / 32) * Math.PI), loop.cy + loop.r * Math.sin((i / 32) * Math.PI)]);
      }
      if (loop.from) {
        // Arco por três pontos
        const [ax, ay] = loop.from, [bx, by] = loop.via, [cx, cy] = loop.to;
        const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
        if (Math.abs(d) < 1e-6) return [loop.from, loop.to];
        const sq = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
        const ux = (sq[0] * (by - cy) + sq[1] * (cy - ay) + sq[2] * (ay - by)) / d;
        const uy = (sq[0] * (cx - bx) + sq[1] * (ax - cx) + sq[2] * (bx - ax)) / d;
        const turn = (p) => Math.atan2(p[1] - uy, p[0] - ux);
        const full = Math.PI * 2, mod = (v) => ((v % full) + full) % full;
        const start = turn(loop.from);
        let sweep = mod(turn(loop.to) - start);
        if (mod(turn(loop.via) - start) > sweep) sweep -= full;
        const r = Math.hypot(ax - ux, ay - uy);
        return Array.from({ length: 33 }, (_, i) => [ux + r * Math.cos(start + (sweep * i) / 32), uy + r * Math.sin(start + (sweep * i) / 32)]);
      }
      const points = [loop.start];
      for (const segment of loop.segments) {
        const from = points.at(-1);
        points.push(...(segment.via ? this.outline({ from, ...segment }).slice(1) : [segment.to]));
      }
      return points;
    },

    drawSketch() {
      const s = this.sketch;
      if (!s?.layer) return;
      const r = this.view.el.getBoundingClientRect();
      const at = (p) => { const q = this.view.planeScreen(s.plane, p); return `${(q[0] - r.left).toFixed(1)},${(q[1] - r.top).toFixed(1)}`; };
      const poly = (points, cls) => `<polyline class="${cls}" points="${points.map(at).join(" ")}"/>`;
      const dot = (p, cls = "node") => { const [x, y] = at(p).split(","); return `<circle class="${cls}" cx="${x}" cy="${y}" r="4"/>`; };
      let out = poly([[-200, 0], [200, 0]], s.axis === "x" ? "axis main" : "axis") + poly([[0, -200], [0, 200]], s.axis === "y" ? "axis main" : "axis");
      s.loops.forEach((loop, i) => {
        const picked = s.picked?.loop === i;
        out += poly(this.outline(loop), picked && s.picked.segment === undefined && s.picked.point === undefined ? "loop picked" : "loop");
        for (const ref of [s.extra?.loop === i ? s.extra : null, loop.type !== "path" && picked ? s.picked : null]) {
          if (!ref) continue;
          const line = this.outline(loop);
          if (loop.type === "circle") out += poly(line, "loop picked");
          else if (ref.segment === undefined) continue;
          else if (loop.type === "rect") out += poly([line[ref.segment], line[ref.segment + 1]], "loop picked");
          else {
            const g = loop.segments[ref.segment], from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
            out += poly(g.via ? this.outline({ from, ...g }) : [from, g.to], "loop picked");
          }
        }
        if (loop.type === "path") {
          const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
          if (picked && s.picked.segment !== undefined) {
            const g = loop.segments[s.picked.segment], from = nodes[s.picked.segment];
            out += poly(g.via ? this.outline({ from, ...g }) : [from, g.to], "loop picked");
          }
          out += nodes.map((p, n) => dot(p, picked && s.picked.point === n ? "node picked" : "node")).join("");
        } else if (s.tool === "select") out += pointsOf(loop).map((p) => dot(p)).join("");
      });
      const d = s.draft, c = s.cursor;
      if (d?.type === "path") {
        const last = d.segments.at(-1)?.to || d.start;
        out += poly(this.outline(d), "draft");
        if (c) out += d.end ? poly(this.outline({ from: last, via: c, to: d.end }), "draft") : poly([last, c], "draft");
        out += [d.start, ...d.segments.map((g) => g.to)].map((p) => dot(p)).join("");
      } else if (d && c) {
        const shape = this.shapeFrom(d, c);
        let label = null;
        if (d.type === "rect3" && !shape) {
          // Ainda no primeiro lado
          out += poly([d.a, d.b || c], "draft") + dot(d.a);
          label = `${round(dist(d.a, d.b || c))}`;
        } else if (shape) {
          out += poly(this.outline(shape), "draft");
          label = shape.type === "rect" ? `${shape.w} × ${shape.h}` : shape.type === "circle" ? `R ${shape.r}`
            : `${round(dist(d.a, d.b))} × ${round(dist(d.b, shape.segments[1].to))}`;
        }
        if (d.type === "rectcenter") out += dot(d.a);
        if (label !== null) {
          const [x, y] = at(c).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">${label.replace(/\./g, ",")} mm</text>`;
        }
      }
      if (c && s.tool !== "select") out += dot(c, "cursor");
      // Elementos das peças escolhidos para projetar
      const onScreen = (p) => { const q = this.view.worldScreen(p); return [q[0] - r.left, q[1] - r.top]; };
      const marked = [...s.refs.map((ref) => [ref, "ref"]), ...(s.ghost && !s.refs.some((x) => x.key === s.ghost.key) ? [[s.ghost, "ref ghost"]] : [])];
      for (const [ref, cls] of marked) {
        for (const line of ref.lines) out += `<polyline class="${cls}" points="${line.map((p) => onScreen(p).join(",")).join(" ")}"/>`;
        if (ref.point) { const [x, y] = onScreen(ref.point); out += `<circle class="${cls}" cx="${x}" cy="${y}" r="5"/>`; }
      }
      // Seleção por retângulo
      for (const ref of s.multi || []) {
        const line = this.sideOf(ref);
        if (line) out += poly(line, "loop picked");
      }
      // Lado sob o mouse em destaque
      const hover = s.tool === "select" && !s.drag && s.hover;
      if (hover && !(s.picked && sameRef(s.picked, hover))) {
        const line = this.sideOf(hover);
        if (line) out += poly(line, "hover");
      }
      // Símbolo de cada restrição ao lado do elemento, como no Fusion (do lado oposto ao do comprimento)
      const badges = new Map(); // elemento → restrições que valem nele
      for (const c of s.constraints) {
        for (const ref of c.refs) {
          const key = `${ref.loop}:${ref.segment ?? ""}`;
          if (!badges.has(key)) badges.set(key, { ref, types: [] });
          badges.get(key).types.push(c.type);
        }
      }
      for (const { ref, types } of badges.values()) {
        const line = this.sideOf(ref);
        if (!line) continue;
        const points = line.map((p) => at(p).split(",").map(Number));
        let x, y;
        if (points.length === 2) {
          const [a, b] = points;
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const length = Math.hypot(dx, dy) || 1;
          const flip = dx >= 0 ? 1 : -1;
          x = (a[0] + b[0]) / 2 - (dy / length) * 15 * flip;
          y = (a[1] + b[1]) / 2 + (dx / length) * 15 * flip;
        } else {
          // Círculo: no alto; arco: no meio dele
          const middle = s.loops[ref.loop].type === "circle" ? points.reduce((top, p) => (p[1] < top[1] ? p : top)) : points[points.length >> 1];
          [x, y] = [middle[0], middle[1] - 15];
        }
        types.forEach((type, k) => {
          const left = x + (k - (types.length - 1) / 2) * 18 - 8;
          out += `<g class="rule" data-rule="${type}" transform="translate(${left.toFixed(1)},${(y - 8).toFixed(1)})"><rect width="16" height="16" rx="4"/><path d="${GLYPHS[type] || GLYPHS.length}"/></g>`;
        });
      }
      // Comprimento escrito sobre cada lado escolhido
      for (const ref of this.selectedSketch()) {
        if (kindOf(s.loops, ref) !== "line" || s.constraints.some((c) => c.dim && c.type === "length" && sameRef(c.refs[0], ref))) continue;
        const [a, b] = this.sideOf(ref).map((p) => at(p).split(",").map(Number));
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const length = Math.hypot(dx, dy) || 1;
        // Um pouco para o lado de cima da linha
        const flip = dx >= 0 ? 1 : -1;
        const x = (a[0] + b[0]) / 2 + (dy / length) * 14 * flip, y = (a[1] + b[1]) / 2 - (dx / length) * 14 * flip;
        const text = String(round(this.lengthOf(s.loops[ref.loop], ref.segment))).replace(".", ",");
        out += `<text class="len" text-anchor="middle" dominant-baseline="central" x="${x.toFixed(1)}" y="${y.toFixed(1)}" data-loop="${ref.loop}" data-segment="${ref.segment}">${text} mm</text>`;
      }
      s.layer.innerHTML = out + this.drawCotas(at);
      this.drawCoords();
    },

    // X e Y do que está escolhido, no canto inferior direito: o ponto, o meio da reta, o centro do
    // arco ou do círculo e, num contorno fechado, também o centro da forma
    coordRows() {
      const s = this.sketch;
      const refs = this.selectedSketch();
      const ref = refs[0], loop = ref && s.loops[ref.loop];
      if (!loop || refs.some((r) => r.loop !== ref.loop)) return [];
      if (loop.type === "circle") return [["Centro do círculo", [loop.cx, loop.cy], ["cx", "cy"]]];
      const rows = [];
      if (refs.length === 1 && ref.point !== undefined) {
        rows.push(["Ponto", ref.point ? loop.segments[ref.point - 1].to : loop.start, ["px", "py"]]);
      } else if (refs.length === 1 && ref.segment !== undefined) {
        let from, to, via;
        if (loop.type === "rect") [from, to] = this.outline(loop).slice(ref.segment, ref.segment + 2);
        else {
          from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
          ({ to, via } = loop.segments[ref.segment]);
        }
        const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
        if (!via) rows.push(["Centro da reta", middle]);
        else {
          const [ax, ay] = from, [bx, by] = via, [cx, cy] = to;
          const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
          const sq = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
          rows.push(["Centro do arco", Math.abs(d) < 1e-6 ? middle
            : [(sq[0] * (by - cy) + sq[1] * (cy - ay) + sq[2] * (ay - by)) / d, (sq[0] * (cx - bx) + sq[1] * (ax - cx) + sq[2] * (bx - ax)) / d]]);
        }
      }
      if (!loop.open) rows.push(["Centro da forma", this.shapeCenter(loop)]);
      return rows;
    },

    // Centro de área do contorno (nos polígonos com arcos, o das retas que os aproximam)
    shapeCenter(loop) {
      if (loop.type === "rect") return [loop.x + loop.w / 2, loop.y + loop.h / 2];
      const points = [loop.start];
      for (const segment of loop.segments) {
        points.push(...(segment.via ? this.outline({ from: points.at(-1), ...segment }).slice(1) : [segment.to]));
      }
      let area = 0, x = 0, y = 0;
      points.forEach(([u, v], i) => {
        const [nu, nv] = points[(i + 1) % points.length];
        const cross = u * nv - nu * v;
        area += cross;
        x += (u + nu) * cross;
        y += (v + nv) * cross;
      });
      return Math.abs(area) < 1e-9 ? points[0] : [x / (3 * area), y / (3 * area)];
    },

    drawCoords() {
      const s = this.sketch;
      const rows = this.coordRows();
      if (!rows.length) { s.coords?.remove(); s.coords = null; return; }
      if (!s.coords) {
        s.coords = document.createElement("div");
        s.coords.className = "m3d-coords";
        s.coords.addEventListener("change", (e) => {
          e.stopPropagation();
          if (e.target.dataset.dim) this.setSketchDim(e.target.dataset.dim, num(e.target.value));
        });
        this.root.querySelector(".m3d-stage").appendChild(s.coords);
      }
      const text = (v) => String(round(v)).replace(".", ",");
      // Só remonta quando muda o que está sendo mostrado; ao arrastar, apenas os números andam
      const key = rows.map(([label, , dims]) => label + (dims || "")).join("|");
      if (s.coords.dataset.key !== key) {
        s.coords.dataset.key = key;
        s.coords.innerHTML = rows.map(([label, , dims]) => `<div><b>${label}</b>${["X", "Y"].map((axis, i) => `<label>${axis}<input class="m3d-field" type="text" inputmode="decimal" ${dims ? `data-dim="${dims[i]}"` : "readonly tabindex=\"-1\""}></label>`).join("")}</div>`).join("");
      }
      s.coords.querySelectorAll("input").forEach((input, i) => {
        if (input !== document.activeElement) input.value = text(rows[i >> 1][1][i % 2]);
      });
    },

    /* ---------------- guardar o esboço ---------------- */
    saveSketch() {
      const s = this.sketch;
      // Editando o desenho de um sólido, salvar recalcula o sólido
      if (s.kind === "extrude" || s.kind === "revolve") return this.finishSketch(s.kind);
      if (!s.loops.length) return showToast("Desenhe algo primeiro.", "info");
      const params = { loops: clone(s.loops), constraints: clone(s.constraints) };
      if (s.onFace) params.onFace = s.onFace;
      const existing = s.kind === "sketch" ? s.edit[0] : null;
      this.closeSketch();
      if (existing) {
        this.selection = [existing];
        this.change((list) => { const f = list.find((i) => i.id === existing); if (f) f.params = params; });
        return this.refresh();
      }
      let n = 1;
      while (this.model.features.some((f) => f.name === `Esboço ${n}`)) n++;
      const feature = {
        id: this.uid("f"), type: "sketch", name: `Esboço ${n}`, params,
        position: s.plane.position, rotation: s.plane.rotation, visible: true,
      };
      this.selection = [feature.id];
      this.change((list) => list.push(feature));
    },

    /* ---------------- virar sólido ---------------- */
    async finishSketch(type) {
      const s = this.sketch;
      if (!s.loops.length) return showToast("Desenhe um contorno fechado primeiro.", "info");
      if (s.edit && s.kind !== "sketch" && s.loops.some((l) => l.open)) return showToast("Feche o contorno antes de salvar o sólido.", "warning");
      let [loops, constraints] = closedOnly(clone(s.loops), s.constraints);
      if (!loops.length) return showToast("O contorno está aberto: feche-o para virar sólido.", "warning");
      const [[u0, u1], [v0, v1]] = boxOf(loops);
      if (type === "extrude" && s.ask) return this.startExtrude(loops, [[u0, u1], [v0, v1]]);
      if (type === "revolve" && s.ask) return this.startRevolve(loops, [[u0, u1], [v0, v1]]);
      // Extrudar um esboço salvo cria um sólido novo; o esboço fica guardado (e oculto)
      const source = s.kind === "sketch" ? s.edit[0] : null;
      const editing = source ? null : s.edit;
      const old = editing ? this.resolve(editing) : null;
      let params, delta, rotation = null;

      if (type === "extrude") {
        const height = num(s.h);
        if (!height) return showToast("A altura não pode ser zero.", "info");
        const center = [(u0 + u1) / 2, (v0 + v1) / 2];
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = { loops, h: round(Math.abs(height)), dir: height < 0 ? -1 : 1 };
        delta = [center[0], center[1], old ? (params.dir * params.h) / 2 - (old.params.dir * old.params.h) / 2 : height / 2];
      } else {
        const side = s.axis === "y" ? [u0, u1] : [v0, v1];
        if (side[0] < -0.0005 && side[1] > 0.0005) return showToast("Para revolucionar, o desenho precisa ficar de um lado só do eixo.", "warning");
        const along = s.axis === "y" ? (v0 + v1) / 2 : (u0 + u1) / 2;
        const center = s.axis === "y" ? [0, along] : [along, 0];
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = { loops, axis: s.axis, angle: s.angle, ...(s.flip && { flip: true }) };
        delta = [center[0], center[1], 0];
      }

      if (constraints.length) params.constraints = constraints;

      // Confere se o motor consegue fazer o sólido antes de sair do esboço
      try {
        await this.call("mesh", { feature: { type, params }, meshes: {} });
      } catch (e) {
        return showToast("Não foi possível criar o sólido: confira se o contorno não se cruza.", "error");
      }
      if (this.sketch !== s || s.model !== this.model) return;

      if (editing) {
        const path = editing;
        this.closeSketch();
        this.selection = [path[0]];
        this.childPath = path.length > 1 ? path : null;
        this.change(() => {
          const f = this.resolve(path);
          f.params = params;
          if (s.frame) f.rotation = s.frame.rotation;
          f.position = this.view.offsetPoint(f, delta).map(round);
        });
        return this.refresh();
      }

      let position = this.view.offsetPoint(s.plane, delta);
      // Eixo escolhido na prévia: o sólido fica exatamente como foi mostrado
      if (type === "revolve" && s.frame) {
        ({ position } = this.revolvePlacement(s.frame, [[u0, u1], [v0, v1]], s.plane, s.onFace));
        rotation = s.frame.rotation;
      }
      const label = type === "extrude" ? "Extrusão" : "Revolução";
      const feature = {
        id: this.uid("f"), type, name: `${label} ${this.model.features.filter((f) => f.type === type).length + 1}`,
        params, position: position.map(round), rotation: rotation || s.plane.rotation, visible: true,
      };
      const onFace = s.onFace;
      this.closeSketch();
      // Esconder o esboço usado faz parte do mesmo passo, para o desfazer devolvê-lo
      const hideSource = (list) => { const used = list.find((f) => f.id === source); if (used) used.visible = false; };
      const host = onFace && this.model.features.find((f) => f.id === onFace);
      if (host && type === "extrude" && params.dir < 0) {
        // Corte: a extrusão vira um furo agrupado com a peça onde foi desenhada
        feature.hole = true;
        const group = this.groupOf([host, feature], "group");
        this.selection = [group.id];
        this.change((list) => { hideSource(list); list.splice(0, list.length, ...list.filter((f) => f.id !== host.id), group); });
      } else {
        this.selection = [feature.id];
        this.change((list) => { hideSource(list); list.push(feature); });
      }
    },

    // Linhas do histórico: os filhos de um grupo aparecem recuados e podem ser editados
    historyRows(children, path) {
      const open = this.childPath?.join("/");
      return children.map((c) => {
        const here = [...path, c.id];
        return `<div class="m3d-row child${open === here.join("/") ? " on" : ""}" style="margin-left:${(here.length - 1) * 12}px">
          <button type="button" class="m3d-row-name" data-child="${here.join("/")}">${this.thumbHTML(c)}${escapeHtml(c.name)}${c.hole ? " (furo)" : ""}</button>
        </div>${c.children ? this.historyRows(c.children, here) : ""}`;
      }).join("");
    },
  });
})();
