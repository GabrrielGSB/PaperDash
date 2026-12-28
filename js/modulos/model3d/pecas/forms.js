// Formas livres: primitivas, edição da gaiola (puxar pontos, arestas e faces; vincar, suavizar,
// subdividir, inserir laço e extrudar) e conversão em sólido. Completa o window.Model3DStudio.
// A geometria da gaiola e da superfície está em subd.js.
(() => {
  const studio = window.Model3DStudio;
  const SubD = window.SubD;
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const MAX_FACES = 600;

  const ICONS = {
    form: "M4 15c0-6 3-10 8-10s8 4 8 10c-4 4-12 4-16 0zM4 15c4-3 12-3 16 0M12 5c-3 4-3 9 0 13",
    formbox: "M5 8c3-3 11-3 14 0 1 3 1 7 0 9-3 3-11 3-14 0-1-2-1-6 0-9zM5 8c3 2 11 2 14 0M12 9.5v9.700",
    formplane: "M3 17l6-10h12l-6 10zM7 10.5h12M9 17l6-10",
    formcylinder: "M5 7c0-4 14-4 14 0v10c0 4-14 4-14 0zM5 7c0 4 14 4 14 0",
    formsphere: "M12 3a9 9 0 1 0 .01 0M3 12c4 3 14 3 18 0M12 3c-4 4-4 14 0 18",
    formtorus: "M12 6c6 0 9 3 9 6s-3 6-9 6-9-3-9-6 3-6 9-6zM8 11c1 3 7 3 8 0M9.500 12.700c1-2 4-2 5 0",
    formedit: "M4 4h4v4H4zM16 16h4v4h-4zM8 6h8a2 2 0 0 1 2 2v8M6 8v8a2 2 0 0 0 2 2h8",
    formsolid: "M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8",
    formfree: "M12 3l9 5v8l-9 5-9-5V8M5 6c4 5 10 5 14 0",
  };
  const KINDS = [["formbox", "Caixa livre"], ["formplane", "Plano livre"], ["formcylinder", "Cilindro livre"], ["formsphere", "Esfera livre"], ["formtorus", "Toro livre"]];
  const HINT = "Clique em pontos, arestas e faces (Shift soma; duplo clique na aresta pega o laço) e puxe as setas · Ctrl+A escolhe tudo · Enter ou Esc conclui";

  Object.assign(studio.SOLID_ICONS, ICONS);

  // Gaiola aberta não tem volume: vale como superfície (cor, costura, engrossar)
  const wasSurface = studio.isSurface;
  studio.isSurface = function (f) { return f?.type === "form" ? !SubD.closed(f.params.cage) : wasSurface.call(this, f); };

  Object.assign(studio, {
    // Ainda não convertida: não entra em uniões nem recebe acabamentos
    isFreeForm(f) { return f?.type === "form" && !f.params.solid; },

    openFormMenu(x, y, back) {
      this.openRadial(x, y, KINDS.map(([id, label]) => [id, label, ICONS[id]]), (kind) => this.startOperation(kind, {}), undefined, false, undefined, back && { back });
    },

    // Menu da peça enquanto ela é uma forma livre
    openFormPartMenu(x, y) {
      const f = this.selected();
      const icon = this.RADIAL_ICONS;
      const items = [
        ["formedit", "Editar forma livre", ICONS.formedit],
        ["formsolid", SubD.closed(f.params.cage) ? "Converter em sólido" : "Converter em superfície", ICONS.formsolid],
        ["translate", "Mover", icon.translate], ["rotate", "Girar", icon.rotate], ["scale", "Escalar", icon.scale],
        ["mirror", "Espelhar", icon.mirror], ["color", "Cor", "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"],
        ["repeat", "Repetir", icon.repeat], ["stick", "Encostar numa face", icon.stick], ["remove", "Excluir", icon.remove],
      ];
      this.openRadial(x, y, items, (action) => {
        if (action === "formedit") this.editForm(f.id);
        else if (action === "formsolid") this.convertForm(f.id);
        else if (action === "mirror") this.openMirrorMenu(x, y);
        else if (action === "color") this.openColorWindow(x, y);
        else if (action === "repeat") this.togglePanel("props", true);
        else if (action === "stick") this.setTool({ type: "stick", id: f.id });
        else if (action === "remove") this.removeSelected();
        else { this.mode = action; this.view.setGizmoMode(action); this.refresh(); }
      }, this.mode, false, "part");
    },

    /* ---------------- edição da gaiola ---------------- */
    editForm(id) {
      const f = this.model.features.find((i) => i.id === id);
      if (f?.type !== "form") return;
      this.closeSketch();
      this.setTool(null);
      this.selection = [];
      this.childPath = null;
      const tool = { type: "form", id, hint: HINT, picked: new Set(), mode: "translate", pull: 5, listeners: new AbortController() };
      this.setTool(tool);

      const box = document.createElement("div");
      box.className = "m3d-value m3d-extrude m3d-extruder m3d-op m3d-form";
      const button = (attr, label, title) => `<button type="button" class="m3d-btn" ${attr} title="${title}">${label}</button>`;
      box.innerHTML = `<b>Forma livre</b><span data-chosen></span>
        ${button('data-mode="translate"', "Mover", "As setas arrastam o que está escolhido (W)")}
        ${button('data-mode="rotate"', "Girar", "As setas giram o que está escolhido (E)")}
        ${button('data-mode="scale"', "Escalar", "As setas esticam o que está escolhido (R)")}
        ${button('data-form="crease"', "Vincar", "Faz quina nas arestas escolhidas; de novo, desfaz o vinco (C)")}
        ${button('data-form="smooth"', "Suavizar", "Tira os vincos e alisa os pontos escolhidos")}
        ${button('data-form="subdivide"', "Subdividir", "Divide as faces escolhidas; sem nada escolhido, todas")}
        ${button('data-form="loop"', "Inserir laço", "Corta a fileira de faces que passa pela aresta escolhida")}
        ${button('data-form="extrude"', "Extrudar", "Puxa as faces escolhidas criando paredes novas")}
        <label><input class="m3d-field" data-pull type="text" inputmode="decimal" value="5" title="Quanto o Extrudar puxa"> mm</label>
        ${button('data-form="solid"', "Converter em sólido", "Vira uma peça exata, que se une, corta e recebe acabamentos")}
        <button type="button" class="m3d-btn on" data-form="done" title="Concluir (Enter)">✓</button>`;
      box.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.mode) { tool.mode = b.dataset.mode; this.syncForm(); }
        else this.formAction(b.dataset.form);
      });
      box.querySelector("[data-pull]").addEventListener("input", (e) => {
        const v = read(e.target.value);
        if (Number.isFinite(v) && v) tool.pull = v;
      });
      this.root.querySelector(".m3d-stage").appendChild(box);
      tool.box = box;

      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== "model3d" || e.target.closest?.("input, textarea, select") || document.getElementById("m3d-context-menu")) return;
        const key = e.key.toLowerCase();
        const mode = { w: "translate", e: "rotate", r: "scale" }[key];
        if (e.key === "Enter") this.formAction("done");
        else if ((e.ctrlKey || e.metaKey) && key === "a") {
          tool.picked = new Set(this.formCageOf(tool).v.map((_, i) => `v${i}`));
          this.syncForm();
        } else if (mode && !e.ctrlKey && !e.metaKey) { tool.mode = mode; this.syncForm(); }
        else if (key === "c" && !e.ctrlKey && !e.metaKey) this.formAction("crease");
        else return;
        e.preventDefault();
        e.stopPropagation();
      }, { capture: true, signal: tool.listeners.signal });
      this.refresh();
    },

    formCageOf(tool) { return this.model.features.find((f) => f.id === tool.id)?.params.cage; },

    // Sai da edição (chamado por setTool e ao remontar a tela)
    clearForm() {
      const tool = this.tool;
      if (tool?.type !== "form") return;
      tool.listeners.abort();
      tool.box?.remove();
      this.view?.setFormCage(null);
      this.meshKeys.delete(tool.id); // convertida: o motor refaz o sólido
      this.tool = null;
      queueMicrotask(() => this.refresh()); // Esc não redesenha sozinho
    },

    // Depois de cada atualização: a gaiola na cena e a caixa acompanham o documento (inclusive o desfazer)
    syncForm() {
      const tool = this.tool;
      if (tool?.type !== "form" || !tool.box) return;
      const f = this.model.features.find((i) => i.id === tool.id);
      if (f?.type !== "form" || !this.isShown(f)) {
        this.setTool(null);
        return this.refresh();
      }
      const cage = f.params.cage;
      const edges = SubD.topology(cage).edges;
      tool.picked = new Set([...tool.picked].filter((key) => (key[0] === "v" ? cage.v[key.slice(1)] : key[0] === "f" ? cage.f[key.slice(1)] : edges.has(key.slice(1)))));
      this.view.setFormCage({
        cage, position: f.position, rotation: f.rotation, scale: SubD.scaleOf(f), picked: [...tool.picked], mode: tool.mode, snap: this.snap,
        onPick: (key, additive, twice) => this.formPick(key, additive, twice),
        onMove: (v) => this.view.setGeometry(f.id, SubD.display({ ...cage, v }, SubD.scaleOf(f))),
        onEnd: (v) => {
          if (v) return this.setCage(tool, { ...cage, v });
          this.meshKeys.delete(f.id);
          this.refresh();
        },
      });
      const count = (kind, one, many) => {
        const n = [...tool.picked].filter((key) => key[0] === kind).length;
        return n ? `${n} ${n === 1 ? one : many}` : "";
      };
      tool.box.querySelector("[data-chosen]").textContent = [count("v", "ponto", "pontos"), count("e", "aresta", "arestas"), count("f", "face", "faces")].filter(Boolean).join(", ") || "nada escolhido";
      tool.box.querySelectorAll("[data-mode]").forEach((b) => {
        b.classList.toggle("on", b.dataset.mode === tool.mode);
        b.setAttribute("aria-pressed", String(b.dataset.mode === tool.mode));
      });
      tool.box.querySelector('[data-form="solid"]').textContent = SubD.closed(cage) ? "Converter em sólido" : "Converter em superfície";
    },

    formPick(key, additive, twice) {
      const tool = this.tool;
      if (tool?.type !== "form") return;
      if (twice && key?.[0] === "e") {
        const loop = SubD.edgeLoop(this.formCageOf(tool), key.slice(1)).map((k) => `e${k}`);
        tool.picked = new Set(additive ? [...tool.picked, ...loop] : loop);
      } else if (!key) {
        if (!additive) tool.picked.clear();
      } else if (!additive) tool.picked = new Set([key]);
      else if (!tool.picked.delete(key)) tool.picked.add(key);
      this.syncForm();
    },

    setCage(tool, cage) {
      this.change((list) => {
        const f = list.find((i) => i.id === tool.id);
        if (f) f.params = { ...f.params, cage: { ...cage, v: cage.v.map((p) => p.map(round)) } };
      });
      this.refresh();
    },

    // Faces, arestas e pontos que as ações usam, a partir do que foi escolhido
    formChoice(tool) {
      const cage = this.formCageOf(tool);
      const { edges, around } = SubD.topology(cage);
      const of = (kind) => [...tool.picked].filter((key) => key[0] === kind).map((key) => key.slice(1));
      const faces = of("f").map(Number);
      const points = new Set(of("v").map(Number));
      const lines = new Set(of("e"));
      for (const f of faces) cage.f[f].forEach((a, i) => lines.add(SubD.key(a, cage.f[f][(i + 1) % cage.f[f].length])));
      // Só pontos: as arestas entre eles; se não houver, todas as que saem deles
      if (points.size) {
        const between = [...edges].filter(([, e]) => points.has(e.a) && points.has(e.b)).map(([key]) => key);
        (between.length ? between : [...points].flatMap((i) => around[i].edges)).forEach((key) => lines.add(key));
      }
      const all = new Set(points);
      lines.forEach((key) => SubD.ends(key).forEach((i) => all.add(i)));
      return { cage, faces, edges: [...lines], points: [...all], picked: of("e") };
    },

    formAction(action) {
      const tool = this.tool;
      if (tool?.type !== "form") return;
      if (action === "done") {
        this.setTool(null);
        this.selection = [tool.id];
        return this.refresh();
      }
      if (action === "solid") return this.convertForm(tool.id);
      const choice = this.formChoice(tool);
      const { cage } = choice;
      const tooBig = (next) => next.f.length > MAX_FACES && (showToast(`A gaiola ficaria com ${next.f.length} faces; o limite é ${MAX_FACES}.`, "info"), true);
      if (action === "crease") {
        if (!choice.edges.length) return showToast("Escolha arestas, faces ou pontos para vincar.", "info");
        const creased = new Set((cage.c || []).map(([a, b]) => SubD.key(a, b)));
        return this.setCage(tool, SubD.crease(cage, choice.edges, !choice.edges.every((key) => creased.has(key))));
      }
      if (action === "smooth") {
        if (!choice.points.length) return showToast("Escolha o que suavizar.", "info");
        return this.setCage(tool, SubD.relax(SubD.crease(cage, choice.edges, false), choice.points));
      }
      if (action === "subdivide") {
        if (tool.picked.size && !choice.faces.length) return showToast("Para subdividir, escolha faces (ou nada, para todas).", "info");
        const next = SubD.split(cage, choice.faces);
        if (tooBig(next)) return;
        tool.picked.clear();
        return this.setCage(tool, next);
      }
      if (action === "loop") {
        if (choice.picked.length !== 1) return showToast("Escolha uma aresta: o laço novo atravessa a fileira de faces dela.", "info");
        const next = SubD.insertLoop(cage, choice.picked[0]);
        if (!next) return showToast("Essa aresta não passa por faces de quatro lados.", "info");
        if (tooBig(next)) return;
        tool.picked.clear();
        return this.setCage(tool, next);
      }
      if (action === "extrude") {
        if (!choice.faces.length) return showToast("Escolha as faces a puxar.", "info");
        const scale = SubD.scaleOf(this.model.features.find((f) => f.id === tool.id)).map(Math.abs);
        const next = SubD.extrude(cage, choice.faces, tool.pull / ((scale[0] + scale[1] + scale[2]) / 3));
        if (tooBig(next)) return;
        tool.picked = new Set(choice.faces.map((f) => `f${f}`));
        return this.setCage(tool, next);
      }
    },

    /* ---------------- conversão ---------------- */
    async convertForm(id) {
      const f = this.model.features.find((i) => i.id === id);
      if (f?.type !== "form") return;
      const model = this.model;
      const feature = { ...f, params: { ...f.params, solid: true } };
      let data;
      try {
        data = await this.call("mesh", { feature, meshes: {} });
      } catch (e) {
        return showToast(`Não foi possível converter: ${this.operationError(e)}.`, "error");
      }
      if (model !== this.model || !this.model.features.includes(f)) return;
      this.setTool(null);
      this.selection = [id];
      this.commitSmooth(id, id, true, data, () => this.change(() => { f.params = feature.params; }));
      showToast(SubD.closed(f.params.cage) ? "Forma convertida em sólido." : "Forma aberta convertida em superfície.", "success");
    },

    unconvertForm(id) {
      this.change((list) => {
        const f = list.find((i) => i.id === id);
        if (f?.type !== "form") return;
        f.params = { ...f.params };
        delete f.params.solid;
      });
      this.refresh();
    },
  });

  /* ---------------- primitivas ---------------- */
  const primitive = (kind, label, defaults, fields, toggles) => ({
    label, defaults, fields, toggles,
    // A seção do toro precisa de pelo menos 3 faces para fechar
    check: (key, value) => (key === "n" ? Number.isInteger(value) && value >= (kind === "torus" ? 3 : 1) && value <= 8
      : key === "sides" ? Number.isInteger(value) && value >= 4 && value <= 24 : value > 0),
    build(o) {
      const v = o.values;
      const height = { box: v.z / 2, cylinder: v.h / 2, sphere: v.r, torus: v.tube, plane: 0 }[kind];
      return { type: "form", params: { cage: SubD.primitive(kind, v) }, position: [0, 0, round(height)], rotation: [0, 0, 0] };
    },
    async preview(o) {
      const feature = this.operationFeature(o);
      this.view.setGhost(SubD.display(feature.params.cage), feature.position, feature.rotation);
    },
    apply(o) {
      let n = 1;
      while (this.model.features.some((f) => f.name === `${label} ${n}`)) n++;
      const feature = { id: this.uid("f"), name: `${label} ${n}`, visible: true, ...this.operationFeature(o) };
      this.cancelOperation();
      this.change((list) => list.push(feature));
      this.editForm(feature.id);
    },
    hint: "Ajuste as medidas e o número de faces · Enter cria e abre a edição · Esc cancela",
  });

  Object.assign(studio.SOLID_OPS, {
    formbox: primitive("box", "Caixa livre", { x: 20, y: 20, z: 20, n: 2 }, [["x", "Largura", "mm"], ["y", "Profund.", "mm"], ["z", "Altura", "mm"], ["n", "Faces", "por lado"]]),
    formplane: primitive("plane", "Plano livre", { x: 30, y: 30, n: 3 }, [["x", "Largura", "mm"], ["y", "Profund.", "mm"], ["n", "Faces", "por lado"]]),
    formcylinder: primitive("cylinder", "Cilindro livre", { r: 10, h: 20, sides: 8, n: 2, caps: true },
      [["r", "Raio", "mm"], ["h", "Altura", "mm"], ["sides", "Gomos", ""], ["n", "Faces", "na altura"]], [["caps", "Tampas", "Fecha as pontas, com as bordas vincadas"]]),
    formsphere: primitive("sphere", "Esfera livre", { r: 10, n: 2 }, [["r", "Raio", "mm"], ["n", "Faces", "por lado"]]),
    formtorus: primitive("torus", "Toro livre", { r: 12, tube: 4, sides: 8, n: 4 }, [["r", "Raio", "mm"], ["tube", "Tubo", "mm"], ["sides", "Gomos", ""], ["n", "Faces", "na seção"]]),
  });
})();
