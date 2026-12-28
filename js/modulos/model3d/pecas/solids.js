// Sólidos a partir de desenhos e de peças: varredura, loft, tubo, nervura, alma, relevo, engrossar e
// preenchimento de contorno. Completa o window.Model3DStudio: uma caixa com as opções, a prévia na cena
// e os cliques que escolhem o que falta (o caminho, os outros desenhos, a peça ou as faces).
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const text = (v) => String(v).replace(".", ",");

  const ICONS = {
    sweep: "M5 19c0-9 4-13 14-13M5 16a3 3 0 1 0 .01 0M19 3v6",
    loft: "M5 19h14M8 5h8M5 19L8 5M19 19L16 5M12 5v14",
    pipe: "M4 8h9a7 7 0 0 1 7 7v5M4 12h9a3 3 0 0 1 3 3v5M4 8v4M16 20h4",
    rib: "M4 20h16M4 20V4M4 7l13 13",
    web: "M4 6h16v14H4zM4 13h16M12 6v14",
    emboss: "M3 17h18M7 17v-4h10v4M10 13V8h4v5",
    thicken: "M4 9c5-4 11-4 16 0M4 15c5-4 11-4 16 0M4 9v6M20 9v6",
    fill: "M4 4h11v11H4zM9 9h11v11H9z",
  };
  // fields: [chave, rótulo, unidade]; toggles: [chave, texto, dica]; pick: o que se escolhe clicando
  const OPS = {
    sweep: { label: "Varredura", pick: "path", toggles: [["fixed", "Paralela", "O perfil não gira junto com o caminho"]] },
    loft: { label: "Loft", pick: "sections", toggles: [["ruled", "Regrado", "Liga os contornos com faces retas"]] },
    pipe: { label: "Tubo", sections: true, fields: [["d", "Diâmetro", "mm"], ["wall", "Parede", "mm"]] },
    rib: { label: "Nervura", pick: "target", flip: true, fields: [["t", "Espessura", "mm"]] },
    web: { label: "Alma", pick: "target", flip: true, fields: [["t", "Espessura", "mm"]] },
    emboss: { label: "Relevo", pick: "target", fields: [["d", "Altura", "mm"]], toggles: [["sunk", "Baixo-relevo", "Afunda na peça em vez de saltar"]] },
    thicken: { label: "Engrossar", pick: "faces", fields: [["t", "Espessura", "mm"]], toggles: [["join", "Aplicar na peça", "Soma na peça; com espessura negativa, tira dela"]] },
    fill: {
      label: "Preenchimento", pick: "cells",
      toggles: [["xy", "Plano XY", "Também corta os volumes pelo plano XY"], ["xz", "Plano XZ", "Também corta pelo plano XZ"], ["yz", "Plano YZ", "Também corta pelo plano YZ"], ["keep", "Manter as peças", "As peças originais continuam no modelo"]],
    },
  };
  const HINTS = {
    path: "Clique no desenho que serve de caminho · Enter aplica · Esc cancela",
    sections: "Clique nos outros desenhos, na ordem (de novo tira) · Enter aplica · Esc cancela",
    target: "Clique na peça · Enter aplica · Esc cancela",
    faces: "Clique em faces da peça para marcar ou desmarcar · Enter aplica · Esc cancela",
    cells: "Clique num volume (na lista ou na cena) para guardar ou tirar · Enter aplica · Esc cancela",
    none: "Roda do mouse ou digite o valor · Enter aplica · Esc cancela",
  };
  const SECTIONS = [["circle", "○", "Seção redonda"], ["square", "□", "Seção quadrada"], ["triangle", "△", "Seção triangular"]];
  const DEFAULTS = { fixed: false, ruled: false, d: 4, wall: 0, section: "circle", t: 2, flip: false, sunk: false, join: false, xy: false, xz: false, yz: false, keep: false };

  Object.assign(window.Model3DStudio, {
    SOLID_OPS: OPS,
    SOLID_ICONS: ICONS,
    operating: null,

    // Submenu do esboço salvo com os outros jeitos de virar sólido
    openSolidMenu(id, x, y) {
      const items = ["sweep", "loft", "pipe", "rib", "web", "emboss"].map((kind) => [kind, OPS[kind].label, ICONS[kind]]);
      items.push(["surfaces", "Superfícies", ICONS.surfaces]);
      this.openRadial(x, y, items, (kind) => (kind === "surfaces" ? this.openSurfaceSketchMenu(id, x, y) : this.startOperation(kind, { id })), undefined, false, undefined, { back: () => this.openItemMenu(id, x, y) });
    },

    // `id`: o esboço (ou a peça das faces); `ids`: as peças do preenchimento
    startOperation(kind, { id, ids, face, edge } = {}) {
      // Cada operação pode trazer os próprios passos: start, build, onPick, preview, apply… (ver modify.js)
      const op = OPS[kind];
      this.closeTool?.();
      this.closeSketch();
      this.setTool(null);
      const source = id && this.model.features.find((f) => f.id === id);
      const o = this.operating = {
        kind, id, ids, model: this.model, path: null, sections: [], target: null,
        faces: new Map(face ? [[face.ref.key, face.ref]] : []), values: { ...DEFAULTS, ...(kind === "emboss" && { d: 1 }), ...op.defaults },
        picking: null,
        cells: null, busy: false, dirty: false, applying: false, listeners: new AbortController(),
      };
      if (op.pick === "target") {
        const solids = this.model.features.filter((f) => !this.isFlat(f) && this.isShown(f));
        o.target = solids.find((f) => f.id === source?.params.onFace)?.id || (solids.length === 1 ? solids[0].id : null);
      }
      this.selection = [];
      this.refresh();
      op.start?.call(this, o, { face, edge });

      const box = document.createElement("div");
      box.className = "m3d-value m3d-extrude m3d-extruder m3d-op";
      const field = ([key, label, unit]) => `<label data-of="${key}"><span>${label}</span><input class="m3d-field" data-key="${key}" type="text" inputmode="decimal" value="${text(o.values[key])}"> ${unit}</label>`;
      const toggle = ([key, label, title]) => `<button type="button" class="m3d-btn" data-toggle="${key}" data-of="${key}" title="${title}" aria-pressed="false">${label}</button>`;
      box.innerHTML = `<p hidden></p><b>${op.label}</b><span data-chosen></span>
        ${(op.fields || []).map(field).join("")}
        ${op.sections ? SECTIONS.map(([key, label, title]) => `<button type="button" class="m3d-btn" data-section="${key}" title="${title}" aria-label="${title}">${label}</button>`).join("") : ""}
        ${(op.choices || []).map(([key, value, label, title]) => `<button type="button" class="m3d-btn" data-choice="${key}" data-value="${value}" data-of="${key}" title="${title}" aria-label="${title}">${label}</button>`).join("")}
        ${(op.pickers || []).map(([key, label, title]) => `<button type="button" class="m3d-btn" data-picker="${key}" title="${title}">${label}</button>`).join("")}
        ${(op.toggles || []).map(toggle).join("")}
        ${op.flip ? `<button type="button" class="m3d-btn" data-flip title="Inverter o lado">⇅</button>` : ""}
        <span data-cells></span>
        <button type="button" class="m3d-btn on" data-ok title="Aplicar (Enter)">✓</button>
        <button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>`;
      box.querySelectorAll("input").forEach((input) => input.addEventListener("input", () => this.setOperation(input.dataset.key, read(input.value))));
      box.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const d = b.dataset;
        if (d.toggle) this.setOperation(d.toggle, !o.values[d.toggle]);
        else if (d.choice) this.setOperation(d.choice, d.value);
        else if (d.picker) { o.picking = o.picking === d.picker ? null : d.picker; this.markOperation(o); }
        else if (d.section) this.setOperation("section", d.section);
        else if (d.cell !== undefined) this.toggleCell(Number(d.cell));
        else if ("flip" in d) this.setOperation("flip", !o.values.flip);
        else if ("ok" in d) this.applyOperation();
        else if ("no" in d) this.cancelOperation();
      });
      const stage = this.root.querySelector(".m3d-stage");
      stage.appendChild(box);
      o.box = box;

      const { signal } = o.listeners;
      // Onde foi o último clique: os volumes do preenchimento não são peças, o clique é conferido à parte
      window.addEventListener("pointerdown", (e) => { o.pointer = { x: e.clientX, y: e.clientY }; }, { capture: true, signal });
      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== "model3d" || (e.key !== "Enter" && e.key !== "Escape") || document.getElementById("m3d-context-menu")) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === "Enter") this.applyOperation();
        else this.cancelOperation();
      }, { capture: true, signal });
      // Roda: 1 mm por passo (Alt: 0,1) no campo em uso. Shift ou Ctrl+roda dão zoom
      stage.addEventListener("wheel", (e) => {
        const first = box.querySelector("label:not([hidden]) input");
        if (e.ctrlKey || e.shiftKey || !first) return;
        e.preventDefault();
        e.stopPropagation();
        const input = box.contains(document.activeElement) && document.activeElement.dataset.key ? document.activeElement : first;
        const step = (e.altKey ? 0.1 : 1) * ((e.deltaY || e.deltaX) < 0 ? 1 : -1);
        const key = input.dataset.key;
        this.setOperation(key, round(o.values[key] + step));
        input.value = text(o.values[key]);
      }, { capture: true, passive: false, signal });

      this.showHint(op.hint || HINTS[op.pick] || HINTS.none);
      this.updateOperation();
    },

    setOperation(key, value) {
      const o = this.operating;
      if (!o) return;
      if (typeof value === "number") {
        if (!Number.isFinite(value)) return;
        const check = OPS[o.kind].check;
        if (check) {
          if (!check(key, value)) return;
        } else {
          if ((key === "d" || (key === "t" && o.kind !== "thicken")) && !(value > 0)) return;
          if (key === "t" && !value) return;
          if (key === "wall" && value < 0) return;
        }
      }
      o.values[key] = value;
      if (["xy", "xz", "yz"].includes(key)) o.cells = null;
      this.updateOperation();
    },

    // Clique na cena durante a operação (chega pelo mesmo caminho da seleção de peças)
    operationPick(id, hit) {
      const o = this.operating;
      const { pick, onPick } = OPS[o.kind];
      // `false`: o clique não é com ela, segue a escolha comum
      if (onPick && onPick.call(this, o, id, hit) !== false) return this.updateOperation();
      const f = id && this.model.features.find((i) => i.id === id);
      if (pick === "cells") {
        const index = o.pointer ? this.view.cellAt(o.pointer.x, o.pointer.y) : null;
        if (index !== null) this.toggleCell(index);
        return;
      }
      if (pick === "faces") {
        const found = hit?.element?.();
        if (!found || found.id !== o.id || found.kind !== "face") return;
        if (o.faces.has(found.ref.key)) o.faces.delete(found.ref.key);
        else o.faces.set(found.ref.key, found.ref);
        this.view.setMarks([...o.faces.values()]);
      } else if (pick === "path") {
        if (f?.type !== "sketch" || id === o.id) return;
        o.path = id;
      } else if (pick === "sections") {
        if (f?.type !== "sketch" || id === o.id) return;
        o.sections = o.sections.includes(id) ? o.sections.filter((i) => i !== id) : [...o.sections, id];
      } else if (pick === "target") {
        if (!f || this.isFlat(f)) return;
        o.target = id;
      } else return;
      this.updateOperation();
    },

    // Passo em cima de uma peça: a original fica guardada dentro dele
    stepOnto(type, target, params) {
      return {
        type, params, position: target.position, rotation: target.rotation, hole: target.hole, folder: target.folder,
        children: [{ ...clone(target), position: [0, 0, 0], rotation: [0, 0, 0], visible: true, hole: false, folder: undefined }],
      };
    },

    // O passo que seria criado agora; `wait` diz o que ainda falta escolher
    operationFeature(o) {
      const find = (id) => this.model.features.find((f) => f.id === id);
      const v = o.values;
      const middle = (list) => [0, 1, 2].map((i) => round(list.reduce((sum, f) => sum + f.position[i], 0) / list.length));
      // Um desenho salvo, com o plano dele em relação a `origin`
      const part = (sketch, origin) => ({ loops: clone(sketch.params.loops), position: sketch.position.map((c, i) => round(c - origin[i])), rotation: sketch.rotation, ...(sketch.mirror && { mirror: true }) });
      const alone = (type, origin, params) => ({ type, params, position: origin, rotation: [0, 0, 0] });
      const onto = (type, target, params) => this.stepOnto(type, target, params);
      if (OPS[o.kind].build) return OPS[o.kind].build.call(this, o);
      const source = o.id && find(o.id);

      if (o.kind === "sweep") {
        const path = find(o.path);
        if (!path) return { wait: "Escolha o desenho do caminho" };
        return alone("sweep", source.position, { profile: part(source, source.position), path: part(path, source.position), ...(v.fixed && { fixed: true }) });
      }
      if (o.kind === "loft") {
        const list = [source, ...o.sections.map(find)].filter(Boolean);
        if (list.length < 2) return { wait: "Escolha mais um desenho" };
        const origin = middle(list);
        return alone("loft", origin, { sections: list.map((s) => part(s, origin)), ...(v.ruled && { ruled: true }) });
      }
      if (o.kind === "pipe") return alone("pipe", source.position, { path: part(source, source.position), d: v.d, wall: v.wall, section: v.section });
      if (o.kind === "thicken") {
        if (!o.faces.size) return { wait: "Escolha uma face" };
        const params = { faces: [...o.faces.values()].map(({ at, dir }) => ({ at, dir })), t: v.t, ...(v.join && { join: true }) };
        return { ...onto("thicken", source, params), ...(!v.join && { hole: false }) };
      }
      if (o.kind === "fill") {
        const list = o.ids.map(find).filter(Boolean);
        const origin = middle(list);
        const children = list.map((f) => ({ ...clone(f), position: f.position.map((c, i) => round(c - origin[i])), visible: true, folder: undefined }));
        const planes = ["xy", "xz", "yz"].filter((key) => v[key]);
        const cells = (o.cells || []).filter((c) => c.on).map(({ volume, center }) => ({ volume, center }));
        return { type: "fill", params: { planes, origin: origin.map((c) => -c), cells }, position: origin, rotation: [0, 0, 0], children };
      }
      const target = find(o.target);
      if (!target) return { wait: "Clique na peça" };
      const { position, rotation, mirror } = this.view.relativeTo(target, source);
      const sketch = { loops: clone(source.params.loops), position, rotation, ...(mirror && { mirror: true }) };
      if (o.kind === "emboss") return onto("emboss", target, { sketch, d: v.d, ...(v.sunk && { sunk: true }) });
      return onto(o.kind, target, { sketch, t: v.t, ...(v.flip && { flip: true }) });
    },

    // O que a operação substitui na lista (a própria peça), se substituir
    operationTarget(o) {
      if (OPS[o.kind].target) return OPS[o.kind].target.call(this, o);
      if (["rib", "web", "emboss"].includes(o.kind)) return o.target;
      return o.kind === "thicken" && o.values.join ? o.id : null;
    },

    // Mostra o que está escolhido, na caixa e na cena
    markOperation(o) {
      const find = (id) => this.model.features.find((f) => f.id === id);
      const op = OPS[o.kind];
      // Escolhendo faces, só a própria peça conta; para o destino ou a face de corte, vale qualquer uma
      const anywhere = o.picking === "to" || o.picking === "cut";
      if (op.pick === "faces" && o.anywhere !== anywhere) {
        o.anywhere = anywhere;
        this.view.setPickMode(anywhere ? {} : { only: o.id });
        this.view.setMarks([...o.faces.values()]);
      }
      const chosen = op.chosen ? op.chosen.call(this, o)
        : o.kind === "sweep" ? (o.path ? `Caminho: ${find(o.path)?.name}` : "Sem caminho")
        : o.kind === "loft" ? [o.id, ...o.sections].map((id) => find(id)?.name).join(" → ")
          : op.pick === "target" ? (o.target ? find(o.target)?.name : "Sem peça")
            : op.pick === "faces" ? `${o.faces.size} ${o.faces.size === 1 ? "face" : "faces"}` : "";
      o.box.querySelector("[data-chosen]").textContent = chosen;
      o.box.querySelectorAll("[data-toggle]").forEach((b) => {
        b.classList.toggle("on", !!o.values[b.dataset.toggle]);
        b.setAttribute("aria-pressed", String(!!o.values[b.dataset.toggle]));
      });
      o.box.querySelectorAll("[data-section]").forEach((b) => b.classList.toggle("on", b.dataset.section === o.values.section));
      o.box.querySelectorAll("[data-choice]").forEach((b) => {
        const on = String(o.values[b.dataset.choice]) === b.dataset.value;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      });
      o.box.querySelectorAll("[data-picker]").forEach((b) => b.classList.toggle("on", b.dataset.picker === o.picking));
      if (op.shows) o.box.querySelectorAll("[data-of]").forEach((el) => { el.hidden = !op.shows.call(this, o, el.dataset.of); });
      // Os desenhos em uso acendem
      for (const f of this.model.features) {
        if (f.type === "sketch" && this.isShown(f)) this.view.place(f, [o.id, o.path, ...o.sections].includes(f.id));
      }
    },

    operationMessage(message) {
      const p = this.operating?.box.querySelector("p");
      if (!p) return;
      p.textContent = message || "";
      p.hidden = !message;
    },

    // Uma prévia por vez; o que mudar no meio do caminho entra na seguinte
    async updateOperation() {
      const o = this.operating;
      if (!o) return;
      // A peça ou o desenho de partida sumiu (desfazer, outro modelo): não há o que continuar
      if (o.model !== this.model || (o.id && !this.model.features.some((f) => f.id === o.id))) return this.cancelOperation();
      this.markOperation(o);
      if (o.busy) { o.dirty = true; return; }
      o.busy = true;
      try {
        if (OPS[o.kind].preview) await OPS[o.kind].preview.call(this, o);
        else if (o.kind === "fill") await this.previewCells(o);
        else await this.previewOperation(o);
      } finally {
        o.busy = false;
        if (o.dirty && this.operating === o) { o.dirty = false; this.updateOperation(); }
      }
    },

    async previewOperation(o) {
      const feature = this.operationFeature(o);
      const clear = () => {
        this.view.setGhost(null);
        this.showOperationTarget(o, true);
      };
      if (feature.wait) { clear(); return this.operationMessage(""); }
      try {
        const data = await this.call("mesh", { feature, meshes: this.meshesFor([feature]) });
        if (this.operating !== o) return;
        // A prévia vale a peça inteira: a original sai da frente enquanto isso. Ao engrossar ela fica, para
        // as outras faces continuarem clicáveis (só sai quando a espessura tira material dela)
        this.showOperationTarget(o, o.kind === "thicken" ? !(o.values.join && o.values.t < 0) : !this.operationTarget(o));
        this.view.setGhost(data, feature.position, feature.rotation);
        this.operationMessage("");
      } catch (e) {
        if (this.operating !== o || e.cancelled) return;
        clear();
        this.operationMessage(this.operationError(e));
      }
    },

    operationError(e) {
      const message = String(e?.message || e);
      return /WebAssembly|\[object|^\d+$/.test(message) ? "O motor não conseguiu fazer essa forma: confira os desenhos" : message[0].toUpperCase() + message.slice(1);
    },

    showOperationTarget(o, shown) {
      const id = this.operationTarget(o) || (["rib", "web", "emboss", "thicken"].includes(o.kind) ? o.target || o.id : null);
      const f = id && this.model.features.find((i) => i.id === id);
      if (f && !this.isFlat(f)) this.view.place({ ...f, visible: shown && this.isShown(f) }, false);
    },

    // Preenchimento: calcula os volumes e mostra cada um; as peças saem da frente
    async previewCells(o) {
      if (!o.cells) {
        const feature = this.operationFeature(o);
        this.operationMessage("Calculando os volumes…");
        try {
          const cells = await this.call("cells", { feature, meshes: this.meshesFor([feature]) });
          if (this.operating !== o) return;
          o.cells = cells.map((c) => ({ ...c, on: false }));
          o.position = feature.position;
          this.operationMessage(cells.length ? "" : "Essas peças não delimitam nenhum volume fechado");
        } catch (e) {
          if (this.operating !== o || e.cancelled) return;
          return this.operationMessage(this.operationError(e));
        }
      }
      o.ids.forEach((id) => {
        const f = this.model.features.find((i) => i.id === id);
        if (f) this.view.place({ ...f, visible: false }, false);
      });
      this.drawCells(o);
    },

    drawCells(o) {
      const holder = o.box.querySelector("[data-cells]");
      holder.innerHTML = o.cells.slice(0, 24).map((c, i) =>
        `<button type="button" class="m3d-btn${c.on ? " on" : ""}" data-cell="${i}" aria-pressed="${c.on}">${i + 1}: ${c.volume.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} mm³</button>`).join("");
      holder.querySelectorAll("[data-cell]").forEach((b) => {
        b.addEventListener("mouseenter", () => this.view.setCells(o.cells, o.position, Number(b.dataset.cell)));
        b.addEventListener("mouseleave", () => this.view.setCells(o.cells, o.position));
      });
      this.view.setCells(o.cells, o.position);
    },

    toggleCell(index) {
      const o = this.operating;
      if (!o?.cells?.[index]) return;
      o.cells[index].on = !o.cells[index].on;
      this.drawCells(o);
    },

    async applyOperation() {
      const o = this.operating;
      if (!o || o.applying) return;
      if (OPS[o.kind].apply) return OPS[o.kind].apply.call(this, o);
      const built = this.operationFeature(o);
      if (built.wait) return showToast(`${built.wait}.`, "info");
      if (o.kind === "fill" && !built.params.cells.length) return showToast("Escolha pelo menos um volume.", "info");
      const label = OPS[o.kind].label;
      let n = 1;
      while (this.model.features.some((f) => f.name === `${label} ${n}`)) n++;
      const feature = { id: this.uid("f"), name: `${label} ${n}`, visible: true, ...built };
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
      const replaced = this.operationTarget(o);
      if (["sweep", "loft", "pipe", "rib", "web", "emboss"].includes(o.kind)) feature.from = this.sourceOf([o.id, o.path, ...o.sections].filter(Boolean));
      // Desenhos usados saem da frente, no mesmo passo (desfazer os devolve)
      const used = ["sweep", "loft", "pipe", "rib", "web", "emboss"].includes(o.kind) ? [o.id, o.path, ...o.sections] : [];
      const removed = o.kind === "fill" && !o.values.keep ? o.ids : replaced ? [replaced] : [];
      this.cancelOperation();
      this.selection = [feature.id];
      this.commitSmooth(replaced || o.ids?.[0] || null, feature.id, true, data, () => this.change((list) => {
        list.forEach((f) => { if (used.includes(f.id) && f.type === "sketch") f.visible = false; });
        const at = replaced ? list.findIndex((f) => f.id === replaced) : -1;
        const next = list.filter((f) => !removed.includes(f.id));
        next.splice(at < 0 ? next.length : at, 0, feature);
        list.splice(0, list.length, ...next);
      }));
    },

    cancelOperation() {
      const o = this.operating;
      if (!o) return;
      this.operating = null;
      o.listeners.abort();
      o.box.remove();
      this.view.setGhost(null);
      this.view.setCells(null);
      this.view.setArrow(null);
      OPS[o.kind].stop?.call(this, o);
      if (OPS[o.kind].pick === "faces") {
        this.view.setPickMode(null);
        this.view.setMarks([]);
      }
      this.showHint();
      this.refresh(); // devolve o que a prévia tinha escondido ou acendido
    },
  });
})();
