// Acabamentos (fase 4): filete, chanfro, casca e furo com rosca. Completa o window.Model3DStudio.
// Cada acabamento é um passo que guarda a peça original dentro dele, então ela continua editável.
(() => {
  const KINDS = {
    fillet: { label: "Filete", params: { r: 2 }, icon: "M4 20V12a8 8 0 0 1 8-8h8" },
    chamfer: { label: "Chanfro", params: { d: 2 }, icon: "M4 20v-9l7-7h9" },
    shell: { label: "Casca", params: { t: 2 }, icon: "M4 4v16h16V4M8 4v12h8V4" },
    thread: { label: "Furo com rosca", params: { m: 6, depth: 10 }, icon: "M8 3v18M16 3v18M8 7l8 3M8 12l8 3M8 17l8 3" },
  };
  const clone = (v) => JSON.parse(JSON.stringify(v));
  // A medida que se ajusta na tela, antes de aplicar
  const VALUE = { fillet: ["r", "Raio"], chamfer: ["d", "Distância"], shell: ["t", "Espessura"], thread: ["depth", "Profundidade"] };
  const SIZES = [3, 4, 5, 6, 8, 10];
  const number = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const RULER_ICON = "M3 8h18v8H3zM7 8v3M11 8v4M15 8v3";
  const read = (text) => parseFloat(String(text).replace(",", "."));

  Object.assign(window.Model3DStudio, {
    REFINE_KINDS: KINDS,
    // Botão direito numa peça que não está selecionada: o alvo é só o vértice, a aresta ou a face.
    // Devolve false quando não há elemento ali
    openElementMenu(x, y) {
      const found = this.view.elementAt(x, y);
      const f = found && this.model.features.find((i) => i.id === found.id);
      if (!f || this.selection.includes(f.id)) return false;
      if (this.selection.length) this.select(null);
      const face = found.kind === "face";
      const exact = f.type !== "mesh" || f.params.format === "step";
      const existing = this.findMeasure(f.id, found);
      const items = [
        ...(exact ? [["measure", existing ? "Remover medida" : "Medir", RULER_ICON]] : []),
        ...(exact ? Object.entries(KINDS).filter(([kind]) => face || kind !== "shell").map(([kind, k]) => [kind, k.label, k.icon]) : []),
        ...(face ? [["sketch", "Esboçar nesta face", "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"]] : []),
      ];
      if (!items.length) return false;
      // O menu abre ao lado do ponteiro, para não cobrir o elemento escolhido
      const side = x + 250 < window.innerWidth ? 125 : -125;
      this.openRadial(x + side, y, items, (action) => {
        if (action === "sketch") return this.startSketch(found);
        if (action === "measure") return this.toggleMeasure(f.id, found);
        this.startRefine(action, f.id);
        this.refinePick({ element: () => found }); // já entra com o elemento escolhido
      }, undefined, false, "element");
      // O elemento fica marcado enquanto o menu está aberto
      this.view.setMarks([found.ref]);
      this.elementMarked = true;
      return true;
    },

    /* ---------------- medidas fixas ---------------- */
    findMeasure(id, { kind, ref }) {
      const same = (a, b) => !a || !b || a.every((v, i) => Math.abs(v - b[i]) < 0.01);
      return (this.model.measures || []).find((m) => m.id === id && m.kind === kind && same(m.at, ref.at) && same(m.dir, ref.dir));
    },

    toggleMeasure(id, found) {
      const existing = this.findMeasure(id, found);
      if (existing) return this.removeMeasure(existing);
      (this.model.measures ||= []).push({ id, kind: found.kind, at: found.ref.at, dir: found.ref.dir || null });
      this.save();
      this.updateMeasures();
    },

    removeMeasure(measure) {
      this.model.measures = (this.model.measures || []).filter((m) => m !== measure);
      this.save();
      this.updateMeasures();
    },

    // Os valores vêm do motor (exatos) e são refeitos quando a peça muda; o lugar vem da malha na tela
    async updateMeasures() {
      if (!this.view) return;
      const model = this.model;
      const round = (this.measureRound = (this.measureRound || 0) + 1);
      const cache = (this.measureCache ||= new Map());
      const items = [];
      const busy = this.sketch || this.tool?.type === "refine";
      for (const m of busy ? [] : model.measures || []) {
        const f = model.features.find((i) => i.id === m.id);
        if (!f || !this.isShown(f)) continue;
        const key = JSON.stringify([f.type, f.params, !!f.mirror, f.children, m.kind, m.at, m.dir]);
        if (!cache.has(key)) {
          const request = this.call("measure", { feature: f, meshes: this.meshesFor([f]), kind: m.kind, ref: { at: m.at, dir: m.dir } });
          cache.set(key, request.catch(() => null));
          if (cache.size > 200) cache.delete(cache.keys().next().value);
        }
        const value = await cache.get(key);
        if (round !== this.measureRound || model !== this.model) return;
        const list = m.kind === "edge" ? { edges: [m] } : m.kind === "face" ? { faces: [m] } : { corners: [m] };
        const [spot] = this.view.restoreRefs(f.id, list);
        if (!value || !spot) continue;
        const item = { remove: () => this.removeMeasure(m), lines: [], texts: [] };
        // Arco do ângulo entre duas arestas que saem de um canto (reflexo: passa por fora)
        const angle = (corner, u, v, degrees, radius, reflex) => {
          const at = (t) => {
            const mix = u.map((x, i) => x * (1 - t) + v[i] * t);
            const length = (Math.hypot(...mix) || 1) * (reflex ? -1 : 1);
            return corner.map((c, i) => c + (mix[i] / length) * radius);
          };
          const arc = [];
          for (let i = 0; i < 12; i++) arc.push(at(i / 12), at((i + 1) / 12));
          if (reflex) arc.push(corner.map((c, i) => c + u[i] * radius), at(0), at(1), corner.map((c, i) => c + v[i] * radius));
          item.lines.push(arc);
          item.texts.push({ at: at(0.5), text: `${number(reflex ? 360 - degrees : degrees)}°` });
        };
        if (m.kind === "edge") {
          const points = spot.points.map((p) => p.toArray());
          item.lines.push(points);
          item.texts.push({ at: points[Math.floor(points.length / 4) * 2], text: `${number(value.length)} mm` });
          // Aresta reta tem um segmento só: o valor fica no meio dele
          if (points.length === 2) item.texts[0].at = points[0].map((v, i) => (v + points[1][i]) / 2);
        } else if (m.kind === "face") {
          item.face = spot.face.map((p) => p.toArray());
          // O valor da área fica no meio do maior triângulo: sempre dentro da face e longe dos cantos
          const at = this.view.roomiest(item.face);
          item.texts.push({ at, text: `${number(value.area)} mm²` });
          for (const side of value.sides) item.texts.push({ at: this.view.worldPoint(f.id, side.middle), text: `${number(side.length)} mm` });
          for (const c of value.corners) {
            const corner = this.view.worldPoint(f.id, c.point);
            const u = this.view.worldDirection(f.id, c.a), v = this.view.worldDirection(f.id, c.b);
            // Se a bissetriz cai fora da face, o canto é reentrante (mais de 180 graus)
            const probe = corner.map((x, i) => x + (u[i] + v[i]) * 0.1);
            const reflex = c.degrees < 179 && !this.view.onTriangles(item.face, probe);
            angle(corner, u, v, c.degrees, 3, reflex);
          }
        } else {
          const corner = spot.point.toArray();
          const radius = Math.max(2, Math.min(8, (this.view.bounds(f.id)?.max[2] - this.view.bounds(f.id)?.min[2]) / 4 || 4));
          for (const { degrees, a, b } of value.angles) {
            const u = this.view.worldDirection(f.id, a), v = this.view.worldDirection(f.id, b);
            angle(corner, u, v, degrees, radius, false);
            item.lines.push([corner, corner.map((c, i) => c + u[i] * radius)], [corner, corner.map((c, i) => c + v[i] * radius)]);
          }
        }
        items.push(item);
      }
      if (round === this.measureRound) this.view.setMeasures(items);
    },

    openRefineKinds(id, x, y) {
      this.openRadial(x, y, Object.entries(KINDS).map(([kind, k]) => [kind, k.label, k.icon]), (kind) => this.startRefine(kind, id));
    },

    startRefine(kind, id) {
      const f = this.model.features.find((i) => i.id === id);
      if (!f) return;
      if (f.type === "mesh" && f.params.format !== "step") return showToast("Peças de STL são só triângulos: os acabamentos precisam de uma forma exata (STEP ou criada aqui).", "info");
      const hint = {
        fillet: "Clique em arestas, vértices ou faces · roda do mouse ou digite o valor · Enter aplica · Esc cancela",
        chamfer: "Clique em arestas, vértices ou faces · roda do mouse ou digite o valor · Enter aplica · Esc cancela",
        shell: "Clique nas faces que ficarão abertas · Enter aplica · Esc cancela",
        thread: "Clique na face, aresta ou vértice onde vai o centro do furo · Esc cancela",
      }[kind];
      this.selection = [id];
      this.refresh();
      this.setTool({ type: "refine", kind, id, hint, picks: new Map(), value: VALUE[kind] && KINDS[kind].params[VALUE[kind][0]] });
      if (kind !== "thread") this.openRefineBox();
    },

    refineLabel(f) {
      return KINDS[f?.type]?.label.toLowerCase() || null;
    },

    // Reabre um acabamento já aplicado (path: ids até o passo), mostrando a forma de antes dele
    async editRefine(path) {
      const node = this.resolve(path);
      if (!KINDS[node?.type]) return;
      const top = this.model.features.find((f) => f.id === path[0]);
      this.childPath = null;
      this.selection = [top.id];
      this.refresh();
      const p = node.params;
      const hint = node.type === "thread" ? "Clique em outro ponto para mover o furo · Enter aplica · Esc cancela"
        : "Clique para marcar ou desmarcar · roda do mouse ou digite o valor · Enter aplica · Esc cancela";
      const tool = { type: "refine", kind: node.type, id: top.id, path, hint, picks: new Map(), value: p[VALUE[node.type][0]] };
      if (node.type === "thread") Object.assign(tool, { m: p.m, spot: { at: p.at, normal: p.normal } });
      this.setTool(tool);
      const base = clone(node.children[0]);
      const data = await this.call("mesh", { feature: base, meshes: this.meshesFor([base]) });
      if (this.tool !== tool) return;
      const world = this.worldOf(path);
      this.view.setGeometry(top.id, data);
      this.view.place({ ...base, id: top.id, position: world.position, rotation: world.rotation, visible: true, hole: false }, false);
      for (const ref of this.view.restoreRefs(top.id, p)) tool.picks.set(ref.key, ref);
      this.view.setMarks([...tool.picks.values()]);
      this.openRefineBox();
      this.previewRefine();
    },

    /* ---------------- valor com prévia ---------------- */
    // Um só lugar para mudar o valor: caixa, roda do mouse e seta passam por aqui
    setRefineValue(value) {
      const tool = this.tool;
      if (tool?.type !== "refine" || !(value > 0)) return;
      tool.value = value;
      const input = this.refineBox?.box.querySelector("input");
      if (input && document.activeElement !== input) input.value = String(value).replace(".", ",");
      this.updateRefineArrow();
      this.previewRefine();
    },

    // A seta fica na última escolha feita
    updateRefineArrow() {
      const tool = this.tool;
      const last = tool?.type === "refine" && this.refineBox ? [...tool.picks.values()].at(-1) : null;
      if (last && last.arrow === undefined) last.arrow = this.view.refArrow(tool.id, last);
      this.view?.setArrow(last?.arrow ? { ...last.arrow, value: tool.value, onChange: (value) => this.setRefineValue(value) } : null);
      this.placeRefineBox();
    },

    // A caixa fica junto do local da operação (última escolha; sem escolha, o alto da peça) e a
    // acompanha quando a vista muda. Ela vai para o lado oposto ao da seta só o bastante para não a cobrir
    placeRefineBox() {
      const tool = this.tool, box = this.refineBox?.box;
      if (tool?.type !== "refine" || !box) return;
      const arrow = [...tool.picks.values()].at(-1)?.arrow;
      const bounds = arrow ? null : this.view.bounds(tool.id);
      if (!arrow && !bounds) return;
      const point = arrow?.point || [0, 1, 2].map((i) => (i === 2 ? bounds.max[2] : (bounds.min[i] + bounds.max[i]) / 2));
      const area = this.view.el.getBoundingClientRect();
      const [x, y] = this.view.worldScreen(point);
      let dx = 0, dy = -1;
      if (arrow) {
        const [tx, ty] = this.view.worldScreen(point.map((v, i) => v + arrow.dir[i]));
        const length = Math.hypot(tx - x, ty - y);
        if (length > 0.5) { dx = (tx - x) / length; dy = (ty - y) / length; }
      }
      const w = box.offsetWidth, h = box.offsetHeight;
      const reach = 70 + Math.abs(dx) * (w / 2) + Math.abs(dy) * (h / 2);
      const clamp = (v, max) => Math.max(8, Math.min(max - 8, v));
      box.classList.add("anchored");
      box.style.left = `${Math.round(clamp(x - area.left + dx * reach - w / 2, area.width - w))}px`;
      box.style.top = `${Math.round(clamp(y - area.top + dy * reach - h / 2, area.height - h))}px`;
    },

    openRefineBox() {
      const tool = this.tool;
      const [, label] = VALUE[tool.kind];
      const box = document.createElement("div");
      box.className = "m3d-value";
      box.innerHTML = `<label>${label}<input class="m3d-field" type="text" inputmode="decimal" value="${tool.value}"> mm</label>
        ${tool.kind === "thread" ? `<select class="m3d-field" aria-label="Rosca">${SIZES.map((m) => `<option value="${m}"${m === tool.m ? " selected" : ""}>M${m}</option>`).join("")}</select>` : ""}
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>
        <p hidden></p>`;
      const input = box.querySelector("input");
      input.addEventListener("input", () => this.setRefineValue(read(input.value)));
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") this.applyRefine();
        else if (e.key === "Escape") this.setTool(null);
      });
      box.querySelector("select")?.addEventListener("change", (e) => {
        tool.m = Number(e.target.value);
        this.previewRefine();
      });
      box.querySelector("[data-ok]").addEventListener("click", () => this.applyRefine());
      box.querySelector("[data-no]").addEventListener("click", () => this.setTool(null));
      // A roda ajusta o valor depois da primeira escolha (ou sobre a caixa); Ctrl+roda continua dando zoom
      const wheel = (e) => {
        if (e.ctrlKey || !(tool.picks.size || tool.path || box.contains(e.target))) return;
        e.preventDefault();
        e.stopPropagation();
        const step = e.shiftKey ? 0.1 : 0.5;
        // Com Shift alguns mouses mandam o giro no eixo horizontal
        const up = (e.deltaY || e.deltaX) < 0;
        input.blur();
        this.setRefineValue(Math.max(0.001, Math.round((tool.value + (up ? step : -step)) * 1000) / 1000));
      };
      const view = this.view.el;
      view.addEventListener("wheel", wheel, { capture: true, passive: false });
      view.appendChild(box);
      this.refineBox = { box, remove: () => { view.removeEventListener("wheel", wheel, { capture: true }); box.remove(); } };
      this.updateRefineArrow();
      this.view.setFrameHook(() => this.placeRefineBox());
    },

    clearRefine() {
      if (this.refineBox) this.view?.setFrameHook(null);
      this.refineBox?.remove();
      this.refineBox = null;
      this.view?.setPreview(null);
      this.view?.setArrow(null);
      // Editando, a cena estava com a forma de antes: volta a calcular a peça como ela é
      if (this.tool?.path) {
        this.meshKeys.delete(this.tool.id);
        const tool = this.tool;
        this.tool = null;
        if (this.view) this.syncScene();
        this.tool = tool;
      }
    },

    refineParams(tool, extra) {
      const chosen = [...tool.picks.values()];
      const picks = chosen.filter((ref) => !ref.corner).map(({ at, dir }) => ({ at, dir }));
      const params = { ...KINDS[tool.kind].params, ...extra };
      if (tool.value) params[VALUE[tool.kind][0]] = tool.value;
      if (tool.kind === "shell") params.faces = picks;
      else if (tool.kind === "thread") {
        if (tool.spot) Object.assign(params, { m: tool.m, at: tool.spot.at, normal: tool.spot.normal });
      } else {
        params.edges = chosen.length ? picks : null; // nada escolhido: todas as arestas
        params.corners = chosen.filter((ref) => ref.corner).map(({ at }) => ({ at }));
      }
      return params;
    },

    // O passo que seria criado com as escolhas e o valor atuais
    refineFeature(tool, extra) {
      const target = this.model.features.find((i) => i.id === tool.id);
      const kind = KINDS[tool.kind];
      let n = 1;
      while (this.model.features.some((f) => f.name === `${kind.label} ${n}`)) n++;
      return {
        id: this.uid("f"), type: tool.kind, name: `${kind.label} ${n}`, params: this.refineParams(tool, extra),
        position: target.position, rotation: target.rotation, visible: true, hole: target.hole, folder: target.folder,
        children: [{ ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0], visible: true, hole: false, folder: undefined }],
      };
    },

    async applyEdit() {
      const tool = this.tool;
      if (tool.kind === "shell" && !tool.picks.size) return showToast("Escolha pelo menos uma face para abrir.", "info");
      const params = this.refineParams(tool);
      const top = clone(this.model.features.find((f) => f.id === tool.id));
      this.resolve(tool.path, [top]).params = params;
      if (tool.applying) return;
      tool.applying = true;
      let data;
      try {
        data = await this.call("mesh", { feature: top, meshes: this.meshesFor([top]) });
      } catch (e) {
        tool.applying = false;
        return showToast(`Não foi possível aplicar: ${e.message}`, "error");
      }
      if (this.tool !== tool) return;
      const seen = tool.picks.size > 0 || tool.kind !== "shell";
      this.setTool(null);
      this.commitSmooth(top.id, top.id, seen, data, () => this.change((list) => { this.resolve(tool.path, list).params = params; }));
    },

    // Calcula uma prévia por vez; mudanças no meio do caminho pedem outra em seguida
    async previewRefine() {
      const tool = this.tool;
      if (tool?.type !== "refine" || !this.refineBox) return;
      if (tool.busy) return (tool.again = true);
      tool.busy = true;
      do {
        tool.again = false;
        let data = null, problem = "";
        if (tool.picks.size || (tool.path && tool.kind !== "shell")) {
          try {
            // Editando, a prévia é o próprio passo sobre a forma de antes
            const feature = tool.path ? { ...clone(this.resolve(tool.path)), params: this.refineParams(tool) } : this.refineFeature(tool);
            data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
          } catch (e) {
            problem = `${e.message[0].toUpperCase()}${e.message.slice(1)}.`;
          }
        }
        if (this.tool !== tool) return;
        this.view.setPreview(tool.id, data);
        const note = this.refineBox.box.querySelector("p");
        note.textContent = problem;
        note.hidden = !problem;
      } while (tool.again);
      tool.busy = false;
    },

    refinePick(hit) {
      const tool = this.tool;
      const found = hit?.element?.();
      if (!found || found.id !== tool.id) return;
      if (tool.kind === "thread") {
        if (!tool.path) return this.openThreadMenu(found);
        tool.spot = { at: found.at, normal: found.localNormal };
        return this.previewRefine();
      }
      let chosen = [];
      if (tool.kind === "shell") chosen = found.kind === "face" ? [found.ref] : [];
      else if (found.kind === "edge") chosen = [found.ref];
      else if (found.kind === "vertex") chosen = [found.ref]; // só aquele canto
      else if (found.kind === "face") chosen = found.edges;
      if (!chosen.length) return;
      // Clicar de novo desmarca (numa face, desmarca se todas as arestas dela já estavam)
      const remove = chosen.every((ref) => tool.picks.has(ref.key));
      for (const ref of chosen) remove ? tool.picks.delete(ref.key) : tool.picks.set(ref.key, ref);
      this.view.setMarks([...tool.picks.values()]);
      this.updateRefineArrow();
      this.previewRefine();
    },

    openRefineMenu(x, y) {
      const tool = this.tool;
      if (tool.kind === "thread" && !tool.path) return this.setTool(null);
      this.openRadial(x, y, [
        ["apply", tool.picks.size ? "Aplicar no que foi escolhido" : tool.kind === "shell" ? "Aplicar" : "Aplicar em todas as arestas", "M5 13l4 4L19 7"],
        ["cancel", "Cancelar", "M6 6l12 12M18 6L6 18"],
      ], (choice) => (choice === "apply" ? this.applyRefine() : this.setTool(null)));
    },

    openThreadMenu(spot) {
      const r = this.view.el.getBoundingClientRect();
      this.openRadial(r.left + r.width / 2, r.top + r.height / 2, [3, 4, 5, 6, 8, 10].map((m) => [String(m), `Rosca M${m}`, `#M${m}`]),
        (m) => this.applyRefine({ m: Number(m), depth: 10, at: spot.at, normal: spot.localNormal }));
    },

    async applyRefine(extra) {
      const tool = this.tool;
      if (tool?.type !== "refine") return;
      if (tool.path) return this.applyEdit();
      if (tool.kind === "shell" && !tool.picks.size) return showToast("Escolha pelo menos uma face para abrir.", "info");
      const kind = KINDS[tool.kind];
      const target = this.model.features.find((i) => i.id === tool.id);
      const feature = this.refineFeature(tool, extra);
      if (tool.applying) return;
      tool.applying = true;
      let data;
      try {
        // Confere antes de mexer no modelo: raio grande demais não vira um passo quebrado.
        // A prévia fica na tela enquanto isso
        data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
      } catch (e) {
        if (this.tool === tool) this.setTool(null);
        return showToast(`Não foi possível aplicar ${kind.label.toLowerCase()}: ${e.message}`, "error");
      }
      if (this.tool !== tool) return;
      const seen = tool.picks.size > 0;
      this.setTool(null);
      this.selection = [feature.id];
      this.commitSmooth(target.id, feature.id, seen, data,
        () => this.change((list) => list.splice(list.findIndex((f) => f.id === target.id), 1, feature)));
    },

    // Troca a forma antiga pela nova: a antiga se desfaz por cima da nova, já pronta.
    // Se a prévia estava na tela (seen), a antiga já parte quase transparente, como era vista
    commitSmooth(from, to, seen, data, commit) {
      this.view?.dissolve?.(from, seen ? 0.12 : 1);
      this.ready = { id: to, data };
      try {
        commit();
        this.refresh();
      } finally {
        this.ready = null;
      }
    },
  });

  document.addEventListener("keydown", (e) => {
    const studio = window.Model3DStudio;
    if (e.key !== "Enter" || studio.tool?.type !== "refine" || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    e.preventDefault();
    studio.applyRefine();
  });
})();
