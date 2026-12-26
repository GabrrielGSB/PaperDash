// Linha do tempo paramétrica, completa o history.js: refazer os passos a partir das formas atuais (e não das
// cópias guardadas), reabrir um passo antigo para editar, suprimir, reordenar e excluir passos.
(() => {
  const studio = window.Model3DStudio;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const ICONS = {
    edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
    here: "M12 3v12M8 11l4 4 4-4M5 20h14",
    off: "M4 4l16 16M12 5c6 0 10 7 10 7a18 18 0 0 1-3 3.500M6.500 6.500A18 18 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4-.800",
    on: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    earlier: "M19 12H5M11 6l-6 6 6 6",
    later: "M5 12h14M13 6l6 6-6 6",
    remove: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  };
  // O que não conta ao comparar a forma guardada com a atual
  const bare = ({ position, rotation, visible, hole, folder, hideCotas, ...rest }) => rest;
  const flatLoops = (sketch) => sketch.params.loops.filter((l) => !l.construction);
  const stampOf = (sketch) => (sketch ? JSON.stringify([sketch.params.loops, sketch.position, sketch.rotation]) : "");

  Object.assign(studio, {
    editingStep: null,
    stepStatus: new Map(), // id do passo → "off" (suprimido) ou "broken" (perdeu a base)

    // De onde um sólido saiu: os desenhos salvos, com o retrato de como estavam
    sourceOf(ids) {
      const sketches = ids.map((id) => id && this.model.features.find((f) => f.id === id && f.type === "sketch"));
      return { ids, stamps: sketches.map(stampOf) };
    },

    // Aplica um passo sobre `state`. As peças guardadas dentro dele (a original de um acabamento, as de um
    // grupo) são trocadas pelas atuais: é isso que faz a mudança num passo antigo chegar aos seguintes.
    // Devolve false quando a base do passo não existe mais (suprimida ou mudada de ordem)
    applyStep(state, step) {
      const features = state.features;
      const find = (id) => features.find((f) => f.id === id);
      const ops = step.ops;
      const removes = ops.filter((op) => op.remove && op.list === "features");
      // Cada excluído é, agora: ele mesmo; a forma de antes dele (o passo que o fez foi suprimido); ou a peça
      // que já o envolve (um passo que vinha depois foi trazido para antes)
      const wraps = (f, id) => !!f.children && (f.children[0].id === id || wraps(f.children[0], id));
      const now = new Map(removes.map((op) => [op.id, find(op.id) ? op.id : (op.was?.chain || []).find(find) || features.find((f) => wraps(f, op.id))?.id || null]));
      const next = [];
      for (const op of ops) {
        if (op.list === "features" && op.add) {
          const item = clone(op.add);
          if (!this.rebaseFeature(item, state, now, removes)) return false;
          this.relink(item, state);
          next.push({ ...op, add: item });
        } else if (op.list === "features" && op.remove) {
          const id = now.get(op.id);
          // Só excluir uma peça que já não existe não é erro
          if (id) next.push({ ...op, id });
        } else {
          if (op.list === "features" && !op.add && !op.remove && !find(op.id) && !ops.some((o) => o.add && o.id === op.id)) return false;
          next.push(op);
        }
      }
      this.historyTools.apply(state, next);
      return true;
    },

    rebaseFeature(item, state, now, removes) {
      if (!item.children) return true;
      const relative = item.type === "group" || item.type === "fill" || item.params.method === "stitch";
      for (let i = 0; i < item.children.length; i++) {
        const child = item.children[i];
        const id = now.has(child.id) ? now.get(child.id) : child.id;
        if (!id) return false;
        const current = state.features.find((f) => f.id === id);
        if (!current) continue; // cópia guardada de uma peça que nunca esteve solta
        const was = removes.find((op) => op.id === child.id)?.was;
        const moved = was && (!same(was.position, current.position) || !same(was.rotation, current.rotation));
        if (id === child.id && same(bare(current), bare(child)) && !moved) continue;
        if (relative) {
          item.children[i] = { ...clone(current), position: current.position.map((v, a) => round(v - item.position[a])), visible: child.visible, hole: current.hole, folder: undefined };
        } else {
          item.children[i] = { ...clone(current), position: [0, 0, 0], rotation: [0, 0, 0], visible: true, hole: false, folder: undefined };
          // O passo acompanha a peça para onde ela foi
          if (moved && same(item.position, was.position)) item.position = [...current.position];
          if (moved && same(item.rotation, was.rotation)) item.rotation = [...current.rotation];
        }
      }
      return true;
    },

    // Sólido feito de um desenho salvo que mudou depois: é refeito a partir dele
    relink(item, state) {
      item.children?.forEach((child) => this.relink(child, state));
      const from = item.from;
      if (!from) return;
      const sketches = from.ids.map((id) => id && state.features.find((f) => f.id === id && f.type === "sketch"));
      // Desenho excluído: o sólido fica como está
      if (sketches.some((s, i) => from.ids[i] && !s) || sketches.every((s, i) => stampOf(s) === from.stamps[i])) return;
      if (item.type === "extrude" || item.type === "revolve") {
        if (!this.rebuildFromSketch(item, sketches[0])) return;
      } else {
        const origin = item.position;
        const part = (sketch) => ({ loops: clone(sketch.params.loops), position: sketch.position.map((v, i) => round(v - origin[i])), rotation: sketch.rotation, ...(sketch.mirror && { mirror: true }) });
        const [first, ...rest] = sketches;
        if (item.type === "sweep") Object.assign(item.params, { profile: part(first), ...(rest[0] && { path: part(rest[0]) }) });
        else if (item.type === "loft") item.params.sections = sketches.filter(Boolean).map(part);
        else if (item.type === "pipe") item.params.path = part(first);
        else if (item.params.sketch) {
          const { position, rotation } = this.view.relativeTo(item, first);
          item.params.sketch = { loops: clone(first.params.loops), position, rotation };
        }
      }
      item.from = { ids: from.ids, stamps: sketches.map(stampOf) };
    },

    // Extrusão ou revolução: contornos centrados e posição, como na hora de criar
    rebuildFromSketch(item, sketch) {
      const loops = flatLoops(sketch).filter((l) => !l.open && !(l.segments && !l.segments.length));
      if (!loops.length) return false;
      const points = loops.flatMap((l) => this.outline(l));
      const [u0, v0] = [0, 1].map((i) => Math.min(...points.map((p) => p[i])));
      const [u1, v1] = [0, 1].map((i) => Math.max(...points.map((p) => p[i])));
      let center = [(u0 + u1) / 2, (v0 + v1) / 2];
      if (item.type === "revolve") {
        if (typeof item.params.axis === "object") return false; // eixo numa linha: mantém como está
        center = item.params.axis === "y" ? [0, center[1]] : [center[0], 0];
      }
      center = center.map(round);
      const shift = (p) => [round(p[0] - center[0]), round(p[1] - center[1])];
      const shifted = (l) => (l.type === "circle" || l.type === "ellipse" ? { ...l, cx: round(l.cx - center[0]), cy: round(l.cy - center[1]) }
        : l.type === "rect" ? { ...l, x: round(l.x - center[0]), y: round(l.y - center[1]) }
          : { ...l, start: shift(l.start), segments: l.segments.map((g) => ({ ...g, to: shift(g.to), ...(g.via && { via: shift(g.via) }), ...(g.pts && { pts: g.pts.map(shift) }) })) });
      const before = item.type === "extrude" ? this.extrudeMiddle(item.params) : 0;
      item.params.loops = loops.map(shifted);
      delete item.params.constraints;
      const middle = item.type === "extrude" ? this.extrudeMiddle(item.params) : 0;
      // Dentro de um grupo (corte na face) a posição é relativa a ele: anda só o que o desenho andou
      if (item.position && !item.hole) {
        item.position = this.view.offsetPoint(sketch, [center[0], center[1], middle]).map(round);
        item.rotation = sketch.rotation;
      } else if (item.position) item.position = this.view.offsetPoint({ ...item, rotation: sketch.rotation }, [0, 0, middle - before]).map(round);
      return true;
    },

    /* ---------------- reabrir um passo ---------------- */
    async editStep(index) {
      if (this.editingStep) return showToast("Conclua a edição do passo que está aberto.", "info");
      this.closeSketch();
      this.setTool(null);
      this.catchUp();
      const line = this.model.timeline;
      const step = line.steps[index];
      if (!step) return;
      if (step.off) return showToast("Reative o passo para editá-lo.", "info");
      const snapshot = JSON.stringify([this.model.features, this.model.joints || [], this.lineRef()]);
      const marker = line.marker, undoLength = this.undoStack.length;
      const before = this.replay(index);
      this.showStep(index + 1);
      if (this.stepStatus.get(step.id) === "broken") {
        this.showStep(marker);
        return showToast("Este passo perdeu a base dele: não há o que editar.", "warning");
      }
      this.editingStep = { index, marker, before, snapshot, undoLength, id: step.id, model: this.model };
      const touched = step.ops.filter((op) => op.list === "features" && !op.remove).map((op) => op.id).filter((id) => this.model.features.some((f) => f.id === id));
      this.selection = touched;
      this.refresh();
      this.showStepBar(`Editando o passo ${index + 1}: ${step.label}`);
      const f = touched.length === 1 && this.model.features.find((i) => i.id === touched[0]);
      if (!f) return;
      if (f.type === "sketch") return this.editSketch();
      this.togglePanel("props", true);
      // Acabamentos reabrem com a escolha e o valor de quando foram feitos
      if (this.REFINE_KINDS[f.type]) await this.editRefine([f.id]);
    },

    showStepBar(text) {
      this.stepBar?.remove();
      const bar = document.createElement("div");
      bar.className = "m3d-step-edit";
      bar.innerHTML = `<span></span><button type="button" class="m3d-btn on" data-done>Concluir passo</button><button type="button" class="m3d-btn" data-give>Cancelar</button>`;
      bar.querySelector("span").textContent = text;
      bar.addEventListener("click", (e) => {
        if (e.target.closest("[data-done]")) this.finishStep(true);
        else if (e.target.closest("[data-give]")) this.finishStep(false);
      });
      this.root.querySelector(".m3d-stage").appendChild(bar);
      this.stepBar = bar;
    },

    finishStep(keep) {
      const e = this.editingStep;
      if (!e) return;
      this.closeSketch();
      this.setTool(null);
      this.stepBar?.remove();
      this.stepBar = null;
      this.editingStep = null;
      if (this.model !== e.model) return;
      const line = this.model.timeline;
      const old = line.steps[e.index];
      let changed = false;
      if (keep && old?.id === e.id) {
        const ops = this.historyTools.diff(e.before, this.historyTools.stateOf(this.model));
        changed = !same(ops, old.ops);
        // O passo novo não troca o dos outros ramos: eles continuam com o antigo
        if (changed && ops.length) this.replaceStep(e.index, { ...old, ops, at: new Date().toISOString() });
      }
      this.undoStack.length = e.undoLength;
      if (changed) {
        this.undoStack.push(e.snapshot);
        this.redoStack = [];
      }
      this.selection = [];
      this.childPath = null;
      this.showStep(Math.min(e.marker, line.steps.length));
      const broken = [...this.stepStatus.values()].filter((s) => s === "broken").length;
      if (keep && broken) showToast(`${broken} passo(s) ficaram sem base depois da mudança: estão marcados em vermelho na barra.`, "warning");
    },

    replaceStep(index, step) {
      const line = this.model.timeline;
      const next = { ...step, id: this.uid("h") };
      this.stepPool.set(next.id, next);
      line.steps[index] = next;
      this.syncBranch();
      this.tidyStash();
    },

    /* ---------------- suprimir, reordenar e excluir ---------------- */
    // Muda a lista de passos, refaz o modelo e guarda para o desfazer
    reshape(mutate) {
      if (this.editingStep) return showToast("Conclua a edição do passo primeiro.", "info");
      this.closeSketch();
      this.setTool(null);
      this.catchUp();
      const line = this.model.timeline;
      const snapshot = JSON.stringify([this.model.features, this.model.joints || [], this.lineRef()]);
      if (mutate(line) === false) return;
      this.syncBranch();
      this.tidyStash();
      this.undoStack.push(snapshot);
      this.redoStack = [];
      this.showStep(Math.min(line.marker, line.steps.length));
    },

    toggleStep(index) {
      this.reshape((line) => {
        const { off, ...step } = line.steps[index];
        this.replaceStep(index, off ? step : { ...step, off: true });
      });
    },

    // Quantos passos ficariam sem base com os passos nessa ordem
    brokenIn(steps) {
      const state = clone(this.model.timeline.base);
      return steps.filter((step) => !step.off && !this.applyStep(state, step)).length;
    },

    moveStep(from, to) {
      if (from === to || to < 0) return;
      this.reshape((line) => {
        if (to >= line.steps.length) return false;
        const steps = [...line.steps];
        steps.splice(to, 0, ...steps.splice(from, 1));
        if (this.brokenIn(steps) > this.brokenIn(line.steps)) {
          showToast("Não dá para mover: um passo depende do outro.", "warning");
          return false;
        }
        line.steps = steps;
      });
    },

    removeStep(index) {
      this.reshape((line) => {
        line.steps.splice(index, 1);
        if (line.marker > index) line.marker--;
      });
    },

    openStepBarMenu(index, x, y) {
      const step = this.timeline().steps[index];
      if (!step) return;
      this.openRadial(x, y, [
        ["edit", "Editar este passo", ICONS.edit],
        ["here", "Voltar o modelo até aqui", ICONS.here],
        ["off", step.off ? "Reativar o passo" : "Suprimir o passo", step.off ? ICONS.on : ICONS.off],
        ["earlier", "Mover para antes", ICONS.earlier],
        ["later", "Mover para depois", ICONS.later],
        ["remove", "Excluir o passo", ICONS.remove],
      ], (action) => {
        if (action === "edit") this.editStep(index);
        else if (action === "here") this.goToStep(index + 1);
        else if (action === "off") this.toggleStep(index);
        else if (action === "earlier") this.moveStep(index, index - 1);
        else if (action === "later") this.moveStep(index, index + 1);
        else this.removeStep(index);
      });
    },

    // Botão direito e arrastar nos passos da barra
    bindStepBar(bar) {
      const stepOf = (e) => e.target.closest?.(".m3d-step");
      bar.addEventListener("contextmenu", (e) => {
        const step = stepOf(e);
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        this.hideStepCard?.();
        this.openStepBarMenu(Number(step.dataset.go) - 1, e.clientX, e.clientY - 120);
      });
      bar.addEventListener("dragstart", (e) => {
        const step = stepOf(e);
        if (!step) return;
        this.hideStepCard?.();
        e.dataTransfer.setData("application/x-m3d-step", String(Number(step.dataset.go) - 1));
        e.dataTransfer.effectAllowed = "move";
      });
      bar.addEventListener("dragover", (e) => {
        if (!e.dataTransfer.types.includes("application/x-m3d-step")) return;
        e.preventDefault();
        bar.querySelectorAll(".drop").forEach((el) => el.classList.remove("drop"));
        stepOf(e)?.classList.add("drop");
      });
      bar.addEventListener("drop", (e) => {
        const from = e.dataTransfer.getData("application/x-m3d-step");
        const step = stepOf(e);
        bar.querySelectorAll(".drop").forEach((el) => el.classList.remove("drop"));
        if (from === "" || !step) return;
        e.preventDefault();
        this.moveStep(Number(from), Number(step.dataset.go) - 1);
      });
    },
  });
})();
