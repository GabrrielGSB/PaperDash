// Fase 3 da Modelagem 3D: esboço 2D num plano ou face, extrusão, revolução e
// edição de passos antigos do histórico. Completa o window.Model3DStudio.
(() => {
  const { TOOLS, VARIANTS } = window.SketchTools;
  const { clone, num, baseTool, POLYGONS, LINES, SPLINES, TOOL_HINTS, offset } = window.SketchBase;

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
      this.closeTool?.();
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
      const offset = f.type === "extrude" ? -this.extrudeMiddle(f.params) : 0;
      const plane = { position: this.view.offsetPoint(world, [0, 0, offset]), rotation: world.rotation, mirror: world.mirror };
      this.openSketch({
        plane, loops: clone([...f.params.loops, ...(f.params.guides || [])]), h: f.type === "extrude" ? f.params.dir * f.params.h : 10,
        extrude: f.type === "extrude" ? clone({ mode: f.params.mode, h2: f.params.h2, taper: f.params.taper, to: f.params.to }) : null,
        onFace: f.params.onFace || null, edit: path, kind: f.type, constraints: clone(f.params.constraints || []), axis: f.params.axis || "y", angle: f.params.angle || 360, flip: !!f.params.flip,
      });
    },

    openSketch(data) {
      this.closeSketch();
      this.sketch = { axis: "y", angle: 360, ...data, model: this.model, tool: "select", refs: [], ghost: null, draft: null, cursor: null, picked: null, extra: null, history: [], ...data, constraints: data.constraints || [] };
            import("./constraints.js").then(async (m) => {
        const gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        this.analyzer = m.analyze;
        // Parâmetros podem ter mudado desde que o esboço foi salvo
        if (this.sketch) { this.applyExpressions(); this.drawSketch(); }
      }).catch((e) => { console.error(e); showToast("As restrições não carregaram.", "error"); });
      this.setTool(null);
      this.selection = [];
      this.childPath = null;
      this.view.lookAtPlane(this.sketch.plane, this.sketchBounds?.(this.sketch.loops));
      this.mountSketch();
      this.refresh();
    },

    closeSketch() {
      this.cancelPlanePick();
      this.cancelExtrude?.();
      this.cancelRevolve?.();
      this.cancelOperation?.();
      const s = this.sketch;
      this.closeSketchText?.();
      if (!s) return;
      this.sketch = null;
      s.layer?.remove();
      this.view.el.querySelector(".m3d-len-input")?.remove();
      this.view.el.querySelector(".m3d-divide-pop")?.remove();
      this.view.el.querySelector("canvas").style.cursor = "";
      s.bar?.remove();
      s.coords?.remove();
      s.listeners?.abort();
      this.view.setFrameHook(null);
      this.view.setActiveSketchBounds?.(null);
      this.showHint();
    },

    cancelSketch() {
      this.closeSketch();
      this.refresh();
    },

    // Esc no esboço pede confirmação antes de descartar; Esc ou Enter de novo confirmam
    askLeaveSketch() {
      const s = this.sketch;
      if (s.leaving) return;
      const box = document.createElement("div");
      box.className = "m3d-leave";
      box.innerHTML = `<div role="alertdialog" aria-modal="true" aria-label="Sair do esboço">
        <b>Sair do esboço?</b>
        <p>${s.edit ? "As alterações serão descartadas." : "O que foi desenhado será descartado."}</p>
        <div><button type="button" class="m3d-btn" data-stay>Continuar desenhando</button>
        <button type="button" class="m3d-btn danger" data-leave>Sair (Esc ou Enter)</button></div></div>`;
      const stay = () => { box.remove(); s.leaving = false; };
      box.addEventListener("pointerdown", (e) => e.stopPropagation());
      box.addEventListener("click", (e) => {
        e.stopPropagation();
        if (e.target.closest("[data-leave]")) this.cancelSketch();
        else if (e.target === box || e.target.closest("[data-stay]")) stay();
      });
      s.leaving = true;
      s.listeners.signal.addEventListener("abort", () => box.remove());
      this.view.el.appendChild(box);
      document.activeElement?.blur?.();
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
        e.stopPropagation();
      });
      bar.addEventListener("change", (e) => {
        e.stopPropagation();
        const t = e.target;
        if (t.dataset.sides !== undefined) this.setPolygonSides(num(t.value));
        else if (t.dataset.rho !== undefined) this.setConicRho(num(t.value));
        else if (t.dataset.dim) this.setSketchDim(t.dataset.dim, num(t.value));
      });

      // Botões do mouse na cena: o esquerdo desenha e o direito abre as ferramentas.
      // O meio e a roda continuam com a câmera.
      s.listeners = new AbortController();
      const options = { capture: true, signal: s.listeners.signal };
      this.mountCutButton();
      this.mountImportButton();
      import("./sketch-edit.js").then((m) => { this.geo = m; }).catch(() => showToast("As ferramentas de edição não carregaram.", "error"));

      // Desenhando um polígono, a roda muda o número de lados (Shift ou Ctrl+roda dão zoom)
      this.view.el.addEventListener("wheel", (e) => {
        if (!e.ctrlKey && !e.shiftKey && s.draft && s.tool === "conic") {
          e.preventDefault();
          e.stopPropagation();
          return this.setConicRho(this.conicRho + ((e.deltaY || e.deltaX) < 0 ? 0.05 : -0.05));
        }
        if (e.ctrlKey || e.shiftKey || !s.draft || !POLYGONS.includes(s.tool)) return;
        e.preventDefault();
        e.stopPropagation();
        this.setPolygonSides(this.polygonSides + ((e.deltaY || e.deltaX) < 0 ? 1 : -1));
      }, { capture: true, passive: false, signal: s.listeners.signal });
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
        if (e.target === canvas || s.drag || s.stroke) this.sketchMove(e, down);
      }, options);
      window.addEventListener("pointerup", (e) => {
        if (!down || e.button !== down.button) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5;
        if (e.target === canvas) e.stopPropagation();
        const start = down;
        down = null;
        if (e.button === 0) this.sketchUp(e, moved, start);
        else if (!moved) {
          if (SPLINES.includes(s.draft?.type)) return this.finishSpline();
          let found = s.tool === "select" && e.target === canvas && this.pickSketch(e, true);
          // Três escolhidos: o menu de um deles oferece a simetria
          if (found && this.openSymmetryMenu?.(found, e.clientX, e.clientY)) return;
          if (found && found.point !== undefined) {
            if (this.openPointMenu?.(found, e.clientX, e.clientY)) return;
            // Sem nada para um ponto: canto de retângulo e centro de círculo caem no menu do contorno
            if (s.loops[found.loop].type !== "path") found = this.pickSketch(e);
          }
          if (found && found.point === undefined) this.openSketchElementMenu(found, e.clientX, e.clientY);
          else this.openSketchMenu(e.clientX, e.clientY);
        }
      }, options);
      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== (this.hostTab || "model3d") || e.target.closest?.("input, textarea, select") || document.getElementById("board-radial-editor-backdrop")) return;
        const key = e.key.toLowerCase();
        // Com o tutorial de um botão aberto, o Esc só o fecha
        if (key === "escape" && document.querySelector(".m3d-tutorial")) return;
        if (s.leaving) {
          if (key === "tab" || (key === "enter" && e.target.closest?.("[data-stay]"))) return;
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat && (key === "escape" || key === "enter")) this.cancelSketch();
          return;
        }
        if (key === "enter" && s.draft?.type === "pattern") {
          e.preventDefault();
          e.stopPropagation();
          return this.applyPattern();
        }
        // Começar a digitar um número no meio do desenho abre a caixa de medida
        if (/^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !s.typed && this.openTyped(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (key === "enter" && SPLINES.includes(s.draft?.type)) this.finishSpline();
        // Enter salva o esboço e sai dele (num botão com foco, vale o botão)
        else if (key === "enter" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.("button")) {
          this.closeRadial(true);
          this.saveSketch();
        } else if (POLYGONS.includes(s.tool) && ["+", "=", "-"].includes(key) && !e.ctrlKey && !e.metaKey) {
          this.setPolygonSides(this.polygonSides + (key === "-" ? -1 : 1));
        } else if (key === "p" && !e.ctrlKey && !e.metaKey && !e.altKey) this.projectSketch();
        else if (key === "i" && !e.ctrlKey && !e.metaKey && !e.altKey) this.intersectSketch();
        else if (key === "escape") {
          if (this.closeRadial()) {} else if (s.stroke) { s.stroke = null; this.drawSketch(); } else if (s.anglePick) s.anglePick = null; else if (s.refs.length) { s.refs = []; this.renderSketchBar(); this.drawSketch(); } else if (s.draft) { s.draft = null; this.drawSketch(); } else if (s.measure) { s.measure = null; this.drawSketch(); } else if (!e.repeat) this.askLeaveSketch();
        } else if (key === "delete" || key === "backspace") this.eraseSketchPick();
        else if ((e.ctrlKey || e.metaKey) && this.redoSketch && (key === "y" || (key === "z" && e.shiftKey))) this.redoSketch();
        else if ((e.ctrlKey || e.metaKey) && key === "z") this.undoSketch();
        else if (!((e.ctrlKey || e.metaKey) && (key === "y" || key === "d"))) return;
        e.preventDefault();
        e.stopPropagation();
      }, options);

      // Mesmo retângulo de seleção da cena 3D, aqui com o botão esquerdo: só na ferramenta de selecionar
      // e começando no vazio (arrastar um desenho o move)
      import("./marquee.js").then((m) => {
        if (this.sketch !== s) return;
        m.createMarquee({
          el: this.view.el, canvas, signal: s.listeners.signal, button: 0,
          enabled: (e) => s.tool === "select" && !s.anglePick && !this.pickSketch(e, e.shiftKey),
          onDrag: (box, full, additive, drag) => this.boxSketch(m, box, full, additive, drag),
        });
      });

      this.view.setFrameHook(() => this.drawSketch());
      this.renderSketchBar();
      this.drawSketch();
    },

    conicRho: 0.5,
    // Vale para a cônica escolhida; sem escolha, para as próximas
    setConicRho(n) {
      const s = this.sketch;
      if (Number.isFinite(n)) {
        const rho = Math.min(0.95, Math.max(0.05, Math.round(n * 1000) / 1000));
        const g = s.picked && s.loops[s.picked.loop]?.segments?.[s.picked.segment];
        if (g?.rho && s.tool === "select") {
          this.keep();
          const loops = JSON.parse(JSON.stringify(s.loops));
          loops[s.picked.loop].segments[s.picked.segment].rho = rho;
          s.loops = loops;
        } else this.conicRho = rho;
      }
      this.renderSketchBar();
      this.drawSketch();
    },
    polygonSides: 6,
    setPolygonSides(n) {
      if (Number.isFinite(n)) this.polygonSides = Math.min(64, Math.max(3, Math.round(n)));
      this.renderSketchBar();
      this.drawSketch();
    },

    setSketchTool(tool) {
      const s = this.sketch;
      // Arco e linha fazem parte do mesmo contorno
      if (!(s.draft?.type === "path" && (LINES.includes(tool) || tool === "arc"))) s.draft = null;
      if (s.draft) delete s.draft.end;
      // O que estava escolhido é o que o espelho vai copiar
      s.toMirror = tool === "mirror" ? this.selectedSketch() : null;
      const repeat = tool === "pattern" || tool === "patterncircle" ? this.selectedSketch() : [];
      // Régua com dois pontos já escolhidos: a cota sai na hora
      const measured = tool === "ruler" ? this.selectedSketch() : [];
      if (measured.length === 2 && measured.every((r) => r.point !== undefined) && this.addRuler) {
        this.setSketchTool("select");
        return this.addRuler(...measured);
      }
      s.tool = tool;
      s.anglePick = null;
      s.measure = null;
      this.closeSketchText?.();
      if (TOOL_HINTS[tool]) showToast(TOOL_HINTS[tool], "info");
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
      if (repeat.length) this.startPattern(repeat);
    },

    openSketchMenu(x, y) {
      const s = this.sketch;
      const items = TOOLS.map((t) => [...t]);
      items.push(["cancel", "Cancelar o esboço", "M6 6l12 12M18 6L6 18"]);
      this.openRadial(x, y, items, (id) => {
        if (id === "cancel") this.cancelSketch();
        else this.setSketchTool(id);
      }, baseTool(s.tool), false, "sketch");
    },

    // Linhas do histórico: os filhos de um grupo aparecem recuados e podem ser editados
    historyRows(children, path) {
      const open = this.childPath?.join("/");
      return children.map((c) => {
        const here = [...path, c.id];
        // Corpo de um componente: tem o próprio olho
        const body = this.resolve(path)?.params.op === "component";
        return `<div class="m3d-row child${open === here.join("/") ? " on" : ""}" style="margin-left:${(here.length - 1) * 12}px">
          <button type="button" class="m3d-row-name" data-child="${here.join("/")}">${this.thumbHTML(c)}${escapeHtml(c.name)}${c.hole ? " (furo)" : ""}</button>
          ${body ? `<button type="button" class="m3d-eye" data-body-eye="${here.join("/")}" title="${c.visible === false ? "Mostrar" : "Ocultar"} este corpo">${c.visible === false ? "◌" : "●"}</button>` : ""}
        </div>${c.children ? this.historyRows(c.children, here) : ""}`;
      }).join("");
    },
  });
})();
