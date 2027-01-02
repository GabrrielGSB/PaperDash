// Do esboço ao sólido: extrudar, revolucionar, guardar o desenho e refazer as peças quando um parâmetro muda.
// Completa o window.Model3DStudio.
(() => {
  const { clone, round, num, boxOf, shifted, rebuild, closedOnly, extractRegions, combineRegions } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    /* ---------------- extrudar e revolucionar (pelo menu circular) ---------------- */
    solidItems(onFace) {
      const items = [
        ["extrude", "Extrudar", "M12 15V3M8 7l4-4 4 4M5 15l7 4 7-4M5 15v3l7 4 7-4v-3"],
        ...(onFace ? [["cut", "Cortar na face", "M12 3v12M8 11l4 4 4-4M5 17v3h14v-3"]] : []),
        ["revolve", "Revolucionar", "M12 3v18M7 8c-3 1-4 2.500-4 4s4 4 9 4 9-2 9-4-1-3-4-4M17 5l1 3-3 1"],
        ["more", "Outros sólidos", "M4 8l4-3 4 3-4 3zM4 8v5l4 3 4-3V8M17 14v7M13.5 17.5h7"],
      ];
      // O tipo de extrusão sai do próprio botão: Shift, simétrica; Ctrl, dois lados
      const SYM = "M4 12h16M12 9V3M8.5 6L12 2.5 15.5 6M12 15v6M8.5 18l3.5 3.5 3.5-3.5";
      const TWO = "M3 13h18M8 13V3M5 6l3-3 3 3M16 13v8M13 18l3 3 3-3";
      items.variants = {
        extrude: { Shift: ["extrudesym", "Extrudar simétrico", SYM], Control: ["extrudetwo", "Extrudar em dois lados", TWO] },
        cut: { Shift: ["cutsym", "Cortar simétrico", SYM], Control: ["cuttwo", "Cortar em dois lados", TWO] },
      };
      return items;
    },

    // Trata a escolha; devolve false quando não é uma das ações de sólido
    solidChoice(id, x, y, run) {
      const [, base, mode] = /^(extrude|cut|revolve)(sym|two)?$/.exec(id) || [];
      if (!base) return false;
      const s = this.sketch;
      if (id === "revolve") {
        run("revolve", { ask: true }); // o eixo e o ângulo são escolhidos na cena
        return true;
      }
      run("extrude", { h: base === "cut" ? -10 : 10, ask: true, ...(mode && { extrude: { mode } }) }); // o valor é escolhido na cena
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

    /* ---------------- parâmetros → peças ---------------- */
    // Depois de um parâmetro mudar, refaz os esboços com fórmula e os sólidos que saíram deles.
    // Com um esboço aberto (ou uma prévia), fica para quando ele fechar
    async rebuildFromParameters() {
      const busy = () => this.sketch || this.extruding || this.revolving || this.operating;
      if (!this.paramsDirty || busy()) return;
      this.paramsDirty = false;
      // Um só Ctrl+Z: vindo de uma peça mudada, o que se refaz aqui entra no desfazer dessa mudança;
      // vindo de um parâmetro, tudo vira uma entrada só
      const follow = !!this.paramsFromModel;
      this.paramsFromModel = false;
      let own = !follow;
      const later = () => { this.paramsDirty = true; this.paramsFromModel = follow; };
      const folded = (mutate) => {
        const top = this.undoStack.at(-1);
        this.change(mutate);
        if (this.undoStack.at(-1) === top) return;
        if (own) own = false;
        else this.undoStack.pop();
      };
      // Peças com conta nas medidas: basta gravar, a conta é refeita junto
      if (this.hasFeatureExpressions?.()) folded(() => {});
      const model = this.model;
      const found = [];
      const walk = (list, path) => list.forEach((f) => {
        if (f.params?.constraints?.some((c) => c.expr)) found.push({ f, path: [...path, f.id] });
        if (f.children) walk(f.children, [...path, f.id]);
      });
      walk(model.features, []);
      if (!found.length) return;
      try {
        const m = await import("./constraints.js");
        const gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        this.analyzer = m.analyze;
      } catch (e) {
        console.error(e);
        return showToast("As restrições não carregaram: as peças não foram atualizadas.", "error");
      }
      const changes = [];
      let failed = 0;
      for (const { f, path } of found) {
        if (this.model !== model) return;
        if (busy()) return later();
        const next = this.solveSaved(f);
        if (!next) continue;
        const { params, delta } = next;
        if (!params) { failed++; continue; }
        if (f.type !== "sketch") {
          try { await this.call("mesh", { feature: { type: f.type, params }, meshes: {} }); } catch (_) { failed++; continue; }
        }
        changes.push({ path, params, delta });
      }
      if (this.model !== model) return;
      if (busy()) return later();
      if (changes.length) {
        // O contorno mudou de centro sozinho: não é a peça sendo movida à mão
        this.keepFormulas = true;
        folded(() => changes.forEach(({ path, params, delta }) => {
          const f = this.resolve(path);
          if (!f) return;
          f.params = params;
          if (delta) f.position = this.view.offsetPoint(f, delta).map(round);
        }));
        this.keepFormulas = false;
        this.refresh();
      }
      if (failed) showToast(failed === 1 ? "Uma peça não pôde ser refeita com o novo valor." : `${failed} peças não puderam ser refeitas com o novo valor.`, "warning");
    },

    // Parâmetros novos aplicados ao esboço guardado numa peça. Null: nada muda; sem `params`: não dá
    solveSaved(f) {
      const solid = f.params.loops.length;
      const before = JSON.stringify([...f.params.loops, ...(f.params.guides || [])]);
      const temp = {
        loops: JSON.parse(before), constraints: clone(f.params.constraints), history: [], tool: "select",
        picked: null, extra: null, multi: [], plane: { position: f.position, rotation: f.rotation },
      };
      // As funções de cota leem this.sketch: ele recebe o esboço salvo só enquanto é recalculado
      try {
        this.sketch = temp;
        this.applyExpressions();
        this.applySmooth();
      } finally {
        this.sketch = null;
      }
      if (JSON.stringify(temp.loops) === before) return null;
      let loops = temp.loops.slice(0, solid), guides = temp.loops.slice(solid);
      let params = { ...f.params, constraints: temp.constraints };
      if (f.type === "sketch") return { params: { ...params, loops } };
      const [[u0, u1], [v0, v1]] = boxOf(loops);
      let center = [(u0 + u1) / 2, (v0 + v1) / 2];
      if (f.type === "revolve" && typeof f.params.axis === "object") {
        const axis = this.followAxis(f.params.axis, guides);
        if (!this.axisSide(loops, axis)) return {};
        center = this.axisCenter([[u0, u1], [v0, v1]], axis);
        params = { ...params, axis: { ...axis, at: [round(axis.at[0] - center[0]), round(axis.at[1] - center[1])] } };
      } else if (f.type === "revolve") {
        const side = f.params.axis === "y" ? [u0, u1] : [v0, v1];
        if (side[0] < -0.0005 && side[1] > 0.0005) return {};
        center = f.params.axis === "y" ? [0, center[1]] : [center[0], 0];
      }
      loops = loops.map((l) => shifted(l, -center[0], -center[1]));
      guides = guides.map((l) => shifted(l, -center[0], -center[1]));
      let rise = 0;
      // "Até a face": o contorno mudou, o comprimento até a face também
      if (f.type === "extrude" && params.to) {
        const to = { ...params.to, point: [round(params.to.point[0] - center[0]), round(params.to.point[1] - center[1]), params.to.point[2]] };
        const reach = this.extrudeReach(loops, to);
        if (!reach) return {};
        params = { ...params, to, ...reach };
        rise = this.extrudeMiddle(params) - this.extrudeMiddle(f.params);
      }
      return { params: { ...params, loops, ...(guides.length && { guides }) }, delta: [center[0], center[1], rise] };
    },

    /* ---------------- virar sólido ---------------- */
    // Leva o desenho (e a origem do plano junto) para a linha de centro cair sobre o eixo do plano
    centerOnAxis(s) {
      for (const loop of s.loops) {
        if (!loop.centerline || loop.type !== "path" || loop.segments.length !== 1 || loop.segments[0].via || loop.segments[0].pts) continue;
        const a = loop.start, b = loop.segments[0].to;
        const axis = Math.abs(a[0] - b[0]) < 0.01 ? "y" : Math.abs(a[1] - b[1]) < 0.01 ? "x" : null;
        if (!axis) { // linha inclinada: ela mesma é o eixo, sem mexer no desenho
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const guide = s.loops.filter((l) => l.construction).indexOf(loop);
          s.axis = s.preferred = { at: [...a], dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], ...(guide >= 0 && { guide: [guide, 0] }) };
          return;
        }
        const shift = axis === "y" ? [a[0], 0] : [0, a[1]];
        s.loops = s.loops.map((l) => shifted(l, -shift[0], -shift[1]));
        s.plane = { ...s.plane, position: this.view.offsetPoint(s.plane, [...shift, 0]).map(round) };
        s.axis = s.preferred = axis;
        return;
      }
    },

    /* ---------------- linha como eixo de revolução ---------------- */
    // Eixo numa linha de construção acompanha a linha quando o desenho muda (`guide`: [desenho, trecho])
    followAxis(axis, guides) {
      const loop = axis.guide && guides[axis.guide[0]];
      const segment = loop?.type === "path" && loop.segments[axis.guide[1]];
      if (!segment || segment.via || segment.pts) return axis;
      const a = axis.guide[1] ? loop.segments[axis.guide[1] - 1].to : loop.start, b = segment.to;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.001) return axis;
      let dir = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      if (dir[0] * axis.dir[0] + dir[1] * axis.dir[1] < 0) dir = dir.map((v) => -v);
      return { ...axis, at: [...a], dir: dir.map((v) => Math.round(v * 1e6) / 1e6) };
    },

    // De que lado da linha o desenho está: 1, -1 ou 0 (cruza)
    axisSide(loops, { at, dir }) {
      const sides = loops.flatMap((l) => this.outline(l)).map(([u, v]) => dir[0] * (v - at[1]) - dir[1] * (u - at[0]));
      return sides.every((s) => s > -0.005) ? 1 : sides.every((s) => s < 0.005) ? -1 : 0;
    },

    // Onde centrar o sólido: o meio do desenho, levado até o eixo
    axisCenter([[u0, u1], [v0, v1]], { at, dir }) {
      const along = ((u0 + u1) / 2 - at[0]) * dir[0] + ((v0 + v1) / 2 - at[1]) * dir[1];
      return [round(at[0] + dir[0] * along), round(at[1] + dir[1] * along)];
    },

    async finishSketch(type) {
      const s = this.sketch;
      if (!s.loops.length) return showToast("Desenhe um contorno fechado primeiro.", "info");
      // Linha de centro reta, deitada ou em pé: num sólido novo por revolução, ela vira o eixo
      if (type === "revolve" && s.ask && !(s.edit && s.kind !== "sketch")) this.centerOnAxis(s);
      const guides = s.loops.filter((l) => l.construction);
      const nonGuides = s.loops.filter((l) => !l.construction);
      const regions = s.selectedLoops ? [] : extractRegions(nonGuides);
      let loops, constraints;
      if (s.selectedLoops?.length) {
        loops = clone(s.selectedLoops);
        constraints = [];
      } else {
        [loops, constraints] = closedOnly(...rebuild(clone(s.loops), s.constraints, new Set(s.loops.flatMap((l, i) => (l.construction ? [i] : []))), []));
        if (regions.length && (!loops.length || s.loops.some((l) => l.open && !l.construction))) {
          loops = combineRegions(regions, regions.map((_, i) => i));
          constraints = [];
        }
      }
      if (!loops.length && !regions.length) return showToast("Nenhuma área fechada encontrada no esboço.", "warning");
      const [[u0, u1], [v0, v1]] = boxOf(loops.length ? loops : combineRegions(regions, [0]));
      if (type === "extrude" && s.ask) return this.startExtrude(loops, [[u0, u1], [v0, v1]], regions);
      if (type === "revolve" && s.ask) return this.startRevolve(loops, [[u0, u1], [v0, v1]]);
      // Extrudar um esboço salvo cria um sólido novo; o esboço fica guardado (e oculto)
      const source = s.kind === "sketch" ? s.edit[0] : null;
      const editing = source ? null : s.edit;
      const old = editing ? this.resolve(editing) : null;
      let params, delta, rotation = null;

      if (type === "extrude") {
        const height = num(s.h);
        if (!height && !s.extrude?.to) return showToast("A altura não pode ser zero.", "info");
        const center = [(u0 + u1) / 2, (v0 + v1) / 2];
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = this.extrudeParams(loops, height, s.extrude, center);
        if (!params) return showToast("O desenho não chega mais à face escolhida.", "warning");
        if (guides.length) params.guides = guides.map((l) => shifted(l, -center[0], -center[1]));
        delta = [center[0], center[1], this.extrudeMiddle(params) - (old ? this.extrudeMiddle(old.params) : 0)];
      } else if (typeof s.axis === "object") {
        const axis = this.followAxis(s.axis, guides);
        if (!this.axisSide(loops, axis)) return showToast("Para revolucionar, o desenho precisa ficar de um lado só do eixo.", "warning");
        const center = this.axisCenter([[u0, u1], [v0, v1]], axis);
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = { loops, axis: { ...axis, at: [round(axis.at[0] - center[0]), round(axis.at[1] - center[1])] }, angle: s.angle, ...(s.flip && { flip: true }), ...(guides.length && { guides: guides.map((l) => shifted(l, -center[0], -center[1])) }) };
        delta = [center[0], center[1], 0];
      } else {
        const side = s.axis === "y" ? [u0, u1] : [v0, v1];
        if (side[0] < -0.0005 && side[1] > 0.0005) return showToast("Para revolucionar, o desenho precisa ficar de um lado só do eixo.", "warning");
        const along = s.axis === "y" ? (v0 + v1) / 2 : (u0 + u1) / 2;
        const center = s.axis === "y" ? [0, along] : [along, 0];
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = { loops, axis: s.axis, angle: s.angle, ...(s.flip && { flip: true }), ...(guides.length && { guides: guides.map((l) => shifted(l, -center[0], -center[1])) }) };
        delta = [center[0], center[1], 0];
      }

      if (constraints.length) params.constraints = constraints;

      // Confere se o motor consegue fazer o sólido antes de sair do esboço
      try {
        await this.call("mesh", { feature: { type, params }, meshes: {} });
      } catch (e) {
        return showToast(String(e?.message || e).includes("taper") ? "Não dá para inclinar tanto este contorno." : "Não foi possível criar o sólido: confira se o contorno não se cruza.", "error");
      }
      if (this.sketch !== s || s.model !== this.model) return;

      if (editing) {
        const path = editing;
        this.closeSketch();
        this.selection = [path[0]];
        this.childPath = path.length > 1 ? path : null;
        this.keepFormulas = true;
        this.change(() => {
          const f = this.resolve(path);
          f.params = params;
          delete f.from; // o desenho editado é o do sólido: ele deixa de seguir o esboço de origem
          if (s.frame) f.rotation = s.frame.rotation;
          f.position = this.view.offsetPoint(f, delta).map(round);
        });
        this.keepFormulas = false;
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
      if (source && !s.extrude?.to && !s.keepSourceVisible) feature.from = this.sourceOf([source]);
      this.closeSketch();
      // Esconder o esboço usado faz parte do mesmo passo, para o desfazer devolvê-lo (mantém visível se sobraram áreas não extrudadas)
      const hideSource = (list) => { if (s.keepSourceVisible) return; const used = list.find((f) => f.id === source); if (used) used.visible = false; };
      const host = onFace && this.model.features.find((f) => f.id === onFace);
      if (host && type === "extrude" && params.dir < 0) {
        // Corte: a extrusão vira um furo agrupado com a peça onde foi desenhada
        feature.hole = true;
        const group = this.groupOf([host, feature], "group");
        this.selection = [group.id];
        this.change((list) => { hideSource(list); list.splice(0, list.length, ...list.filter((f) => f.id !== host.id), group); });
      } else {
        this.selection = [feature.id];
        // A extrusão sobe do esboço: do plano do desenho até o meio do sólido
        if (type === "extrude") {
          const base = this.view.offsetPoint(s.plane, [delta[0], delta[1], 0]);
          this.view.growFrom?.(feature.id, position.map((v, i) => v - base[i]));
        }
        this.change((list) => { hideSource(list); list.push(feature); });
      }
    },
  });
})();
