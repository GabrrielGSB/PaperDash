// Inspeção: distância entre peças, corte na visualização, momentos de inércia, análise de superfície
// (inclinação, zebra, curvatura) e paredes (espessura e alcance da ferramenta). Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const esc = (s) => escapeHtml(String(s ?? ""));
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const text = (v, digits = 2) => Number(Math.abs(v) < 0.5 / 10 ** digits ? 0 : v).toLocaleString("pt-BR", { maximumFractionDigits: digits, useGrouping: false });
  const AXES = { "+x": [1, 0, 0], "-x": [-1, 0, 0], "+y": [0, 1, 0], "-y": [0, -1, 0], "+z": [0, 0, 1], "-z": [0, 0, -1] };
  const AXIS_NAMES = { "+x": "+X", "-x": "−X", "+y": "+Y", "-y": "−Y", "+z": "+Z (cima)", "-z": "−Z (baixo)" };
  const options = (list, now) => list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(now) ? " selected" : ""}>${esc(l)}</option>`).join("");
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const TURBO = "linear-gradient(90deg,#30123b,#4662d7,#36a9f9,#1ae4b6,#72fe5e,#c8ef34,#faba39,#f66b19,#ca2a04,#7a0403)";

  Object.assign(studio, {
    // Barra de cores com os valores dos cantos
    legendHTML(min, max, unit, digits = 2) { return `<div class="m3d-legend"><i style="background:${TURBO}"></i><span>${text(min, digits)}</span><span>${text((min + max) / 2, digits)}</span><span>${text(max, digits)} ${unit}</span></div>`; },
    // Trabalho em segundo plano com barra de avanço na janela aberta; fechar a janela interrompe
    background(file, message, onProgress) {
      const worker = new Worker(`./js/modulos/model3d/analise/${file}`, { type: "module" });
      const job0 = {};
      const job = new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => { if (data.progress !== undefined) return onProgress?.(data.progress, data); worker.terminate(); if (data.error) reject(new Error(data.error)); else resolve(data.result); };
        worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || "falha no cálculo")); };
        job0.cancel = () => { worker.terminate(); reject(Object.assign(new Error("cancelado"), { cancelled: true })); };
      });
      worker.postMessage(message);
      return Object.assign(job, { cancel: job0.cancel });
    },
    toolProgress(value, label) {
      const box = this.toolPanel?.el.querySelector(".m3d-tool-progress");
      if (!box) return;
      box.hidden = value === null;
      if (value !== null) { box.querySelector("em").style.width = `${Math.round(value * 100)}%`; box.querySelector("span").textContent = label || "Calculando…"; }
    },
    sceneMesh(id) { const g = this.view.geometryOf(id); return g?.index && { p: Float64Array.from(g.attributes.position.array), n: Float64Array.from(g.attributes.normal.array), t: Uint32Array.from(g.index.array) }; },
  });
  const PROGRESS = '<div class="m3d-tool-progress" hidden><span></span><i><em></em></i></div>';

  Object.assign(studio, {
    TOOL_PROGRESS: PROGRESS,

    /* ---------------- distância entre duas peças ---------------- */
    openDistance() {
      const list = this.bodies(), chosen = this.selection.filter((id) => list.some((f) => f.id === id)), state = { a: chosen[0], b: chosen[1], run: 0, out: null };
      if (list.length < 2) return showToast("A distância precisa de duas peças à vista.", "info");
      state.a ||= list[0].id;
      state.b ||= list.find((f) => f.id !== state.a).id;
      const measure = async () => {
        const run = ++state.run, parts = [state.a, state.b].map((id) => this.model.features.find((f) => f.id === id));
        state.out = null;
        state.error = "";
        this.view.setToolMarks([]);
        if (parts.some((f) => !f || !this.isShown(f))) state.error = "Escolha duas peças à vista.";
        else if (state.a === state.b) state.error = "Escolha duas peças diferentes.";
        else {
          try {
            const loose = parts.some((f) => this.isFacets?.(f) || this.view.isImported(f.id));
            let out;
            if (loose) out = { ...(await this.looseDistance(parts)), rough: true };
            else out = await this.call("distance", { features: parts, meshes: this.meshesFor(parts) });
            if (run !== state.run || this.toolPanel?.key !== "distance") return;
            state.out = out;
            if (out.distance > 1e-6) {
              const middle = out.a.map((v, i) => (v + out.b[i]) / 2);
              this.view.setToolMarks([{ lines: [[out.a, out.b]], texts: [{ at: middle, text: `${text(out.distance, 3)} mm` }], title: "Menor distância", remove: () => {} }]);
            }
          } catch (e) { if (run !== state.run) return; state.error = e.cancelled ? "" : `Não foi possível medir: ${e.message}`; }
        }
        this.renderTool();
      };
      this.openTool("distance", {
        title: "Distância entre peças",
        html() {
          const pick = (key) => `<select class="m3d-field" data-k="${key}" aria-label="Peça">${options(this.bodies().map((f) => [f.id, f.name]), state[key])}</select>`, o = state.out;
          return `<div class="m3d-relation">${pick("a")} e ${pick("b")}</div>
            ${state.error ? `<p>${esc(state.error)}</p>` : !o ? "<p>Medindo…</p>" : o.distance < 1e-6 ? "<p><b>As peças se encostam ou se atravessam.</b> Para saber qual dos dois, use Interferência.</p>"
              : `<p><b class="m3d-big">${text(o.distance, 3)} mm</b></p><p>Nos eixos: X ${text(Math.abs(o.b[0] - o.a[0]), 3)} · Y ${text(Math.abs(o.b[1] - o.a[1]), 3)} · Z ${text(Math.abs(o.b[2] - o.a[2]), 3)} mm${o.rough ? "<br>Medido nos triângulos da peça importada." : ""}</p>`}
            <p>Clique em duas peças na cena para trocar o par.</p>`;
        },
        change(t) { state[t.dataset.k] = t.value; measure(); },
        // O clique troca a peça mais antiga do par
        pick(id) { if (!id || !this.bodies([id]).length || id === state.b) return; state.a = state.b; state.b = id; this.selection = [state.a, state.b]; this.refresh(); },
        refreshed: measure,
        close() { state.run++; this.view?.setToolMarks([]); },
      });
      this.selection = [state.a, state.b];
      this.refresh();
    },
    async looseDistance(parts) {
      const [{ meshDistance }, core] = await Promise.all([import("./mesh-analysis.js"), import("../motor/mesh-core.js")]);
      const meshes = parts.map((f) => { const m = this.sceneMesh(f.id), raw = core.makeMesh(m.p.slice(), m.t); for (let i = 0; i < raw.p.length; i += 3) raw.p.set(this.view.worldPoint(f.id, [raw.p[i], raw.p[i + 1], raw.p[i + 2]]), i); return core.weld(raw, core.diagonal(raw) * 1e-6); });
      return meshDistance(...meshes);
    },

    /* ---------------- corte na visualização ---------------- */
    sectionPlane() {
      const s = this.section, base = s.axis === "face" ? s.face : null, normal = base ? base.normal : [0, 1, 2].map((k) => (k === "xyz".indexOf(s.axis) ? 1 : 0));
      const boxes = this.bodies().map((f) => this.view.bounds(f.id)).filter(Boolean), corners = boxes.flatMap(({ min, max }) => Array.from({ length: 8 }, (_, i) => dot([0, 1, 2].map((k) => (i & (1 << k) ? max[k] : min[k])), normal)));
      const low = Math.min(...corners), high = Math.max(...corners);
      s.at ??= base ? dot(base.point, normal) : (low + high) / 2;
      return { normal, low, high, point: normal.map((v) => v * s.at) };
    },
    applySection() {
      if (!this.section) return this.view.setCut(null);
      const { normal, point } = this.sectionPlane();
      this.view.setCut({ normal: this.section.flip ? normal.map((v) => -v) : normal, point, fill: this.section.fill });
    },
    openSection() {
      if (!this.bodies().length) return showToast("Não há peças à vista para cortar.", "info");
      const first = !this.section;
      this.section ||= { axis: "y", at: undefined, flip: false, fill: true, keep: false };
      if (first) this.section.at = undefined;
      const middle = () => { const boxes = this.bodies().map((f) => this.view.bounds(f.id)).filter(Boolean); return [0, 1, 2].map((k) => (Math.min(...boxes.map((b) => b.min[k])) + Math.max(...boxes.map((b) => b.max[k]))) / 2); };
      const table = () => {
        const { normal, point } = this.sectionPlane(), list = this.view.cutInfo(this.bodies().map((f) => f.id), normal, point);
        return list.length ? `<table><tr><th>Peça</th><th>Área (mm²)</th><th>Contorno (mm)</th><th title="Momentos de inércia da área, no centro dela">Ix · Iy (mm⁴)</th></tr>${list.map((r) => `<tr><td>${esc(this.nameOf(r.id))}</td><td>${text(r.area)}</td><td>${text(r.length)}</td><td>${text(r.ix)} · ${text(r.iy)}</td></tr>`).join("")}</table>` : "<p>O plano não passa por nenhuma peça.</p>";
      };
      this.openTool("section", {
        title: "Corte na visualização",
        html() {
          const s = this.section, { low, high } = this.sectionPlane();
          return `<div class="m3d-relation">Plano <select class="m3d-field" data-k="axis">${options([["x", "YZ (corta em X)"], ["y", "XZ (corta em Y)"], ["z", "XY (corta em Z)"], ["face", "Paralelo a uma face"]], s.axis)}</select>
              <button type="button" class="m3d-btn" data-p="flip">Outro lado</button></div>
            ${s.axis === "face" ? "<p>Clique numa face plana da cena para escolher o plano.</p>" : ""}
            <div class="m3d-relation">Posição <input type="range" data-k="slide" min="${low}" max="${high}" step="${(high - low) / 400 || 1}" value="${s.at}"><input class="m3d-field m3d-short" data-k="at" value="${text(s.at, 3)}" aria-label="Posição em mm"> mm</div>
            <label class="m3d-relation"><input type="checkbox" data-k="fill"${s.fill ? " checked" : ""}> Preencher a face cortada</label>
            <label class="m3d-relation"><input type="checkbox" data-k="keep"${s.keep ? " checked" : ""}> Manter o corte com a janela fechada</label>
            <div data-table>${table()}</div><p>Só na tela: as peças continuam inteiras no modelo.</p>`;
        },
        click(action) { if (action === "flip") { this.section.flip = !this.section.flip; this.applySection(); } },
        pick(id, more, hit) {
          if (this.section.axis !== "face" || !hit?.normal || !id) return;
          Object.assign(this.section, { face: { normal: hit.normal, point: hit.point }, at: undefined });
          this.applySection();
          this.renderTool();
        },
        input(t) {
          if (t.dataset.k !== "slide") return;
          this.section.at = Number(t.value);
          this.applySection();
          this.toolPanel.el.querySelector('[data-k="at"]').value = text(this.section.at, 3);
          this.toolPanel.el.querySelector("[data-table]").innerHTML = table();
        },
        change(t) {
          const s = this.section, k = t.dataset.k;
          if (k === "slide") return;
          if (k === "axis") { s.axis = t.value; s.at = undefined; if (t.value === "face") s.face ||= { normal: [0, 0, 1], point: middle() }; }
          else if (k === "at") { if (Number.isFinite(read(t.value))) s.at = read(t.value); } else s[k] = t.checked;
          this.applySection();
          this.renderTool();
        },
        refreshed() { this.applySection(); },
        close() { if (!this.section?.keep) { this.section = null; this.view?.setCut(null); } },
      });
      this.applySection();
    },

    /* ---------------- massa e momentos de inércia ---------------- */
    async inertiaOf(f) {
      const key = `i${JSON.stringify([f.type, f.params, !!f.mirror, f.children])}`;
      if (!this.massCache.has(key)) {
        const job = this.call("inertia", { feature: f, meshes: this.meshesFor([f]) });
        job.catch(() => this.massCache.delete(key));
        this.massCache.set(key, job);
      }
      return this.massCache.get(key);
    },
    openInertia() {
      const state = { run: 0, out: null, whole: false };
      const parts = () => { const mine = this.bodies(this.selection); return mine.length && !state.whole ? mine : this.bodies(); };
      if (!this.bodies().length) return showToast("Não há peças à vista.", "info");
      const calc = async () => {
        const run = ++state.run, list = parts();
        state.out = state.error = null;
        try {
          const { combineInertia } = await import("./inertia.js"), data = await Promise.all(list.map((f) => this.inertiaOf(f)));
          if (run !== state.run || this.toolPanel?.key !== "inertia") return;
          state.out = combineInertia(list.map((f, i) => ({ ...data[i], density: this.densityOf(f) / 1000, position: f.position, rotation: f.rotation })));
          const { center, axes } = state.out, boxes = list.map((f) => this.view.bounds(f.id)).filter(Boolean), reach = Math.max(...[0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k])) - Math.min(...boxes.map((b) => b.min[k])))) * 0.6;
          axes.forEach((a, i) => this.view.setLines(`inertia${i}`, [center.map((v, k) => v - a[k] * reach), center.map((v, k) => v + a[k] * reach)], [0xf87171, 0x4ade80, 0x60a5fa][i]));
        } catch (e) { if (run !== state.run) return; state.error = e.cancelled ? "" : e.message; }
        this.renderTool();
      };
      this.openTool("inertia", {
        title: "Massa e momentos de inércia",
        html() {
          const list = parts(), o = state.out, vec = (v, d = 2) => v.map((x) => text(x, d)).join(" · "), row = (a, b) => `<tr><td>${a}</td><td>${b}</td></tr>`;
          return `<p>${list.length === 1 ? esc(list[0].name) : `${list.length} peças juntas`}</p>
            <label class="m3d-relation"><input type="checkbox" data-k="whole"${state.whole ? " checked" : ""}> Todas as peças à vista</label>
            ${state.error ? `<p>Não foi possível calcular: ${esc(state.error)}</p>` : !o ? "<p>Calculando…</p>" : `<table>
              ${row("Massa", o.mass >= 1000 ? `${text(o.mass / 1000, 4)} kg` : `${text(o.mass, 3)} g`)}${row("Volume", `${text(o.volume / 1000, 3)} cm³`)}${row("Centro de massa", `${vec(o.center)} mm`)}
              <tr><th colspan="2">No centro de massa (g·mm²)</th></tr>${row("Ixx · Iyy · Izz", vec(o.matrix.slice(0, 3)))}${row("Ixy · Ixz · Iyz", vec(o.matrix.slice(3)))}
              <tr><th colspan="2">Momentos principais (g·mm²)</th></tr>${o.principal.map((v, i) => row(`<b style="color:${["#f87171", "#4ade80", "#60a5fa"][i]}">━</b> I${i + 1}`, `${text(v)} <small>eixo ${vec(o.axes[i], 3)} · raio de giração ${text(Math.sqrt(v / o.mass))} mm</small>`)).join("")}
              <tr><th colspan="2">Na origem do modelo (g·mm²)</th></tr>${row("Ixx · Iyy · Izz", vec(o.origin.slice(0, 3)))}${row("Ixy · Ixz · Iyz", vec(o.origin.slice(3)))}</table>
              <p>Ixy, Ixz e Iyz são os termos da matriz, já com o sinal. A massa usa o material de cada peça.</p>`}`;
        },
        change(t) { state.whole = t.checked; calc(); },
        refreshed: calc,
        close() { state.run++; [0, 1, 2].forEach((i) => this.view?.setLines(`inertia${i}`, null)); },
      });
      calc();
    },

    /* ---------------- análise de superfície ---------------- */
    openSurfaceCheck() {
      const state = { kind: "draft", dir: "+z", min: 3, curve: "mean", limit: "", job: null, data: new Map() };
      const parts = () => { const mine = this.model.features.filter((f) => this.selection.includes(f.id) && this.isShown(f) && !this.isFlat(f)); return mine.length ? mine : this.model.features.filter((f) => this.isShown(f) && !this.isFlat(f) && !f.hole); };
      if (!parts().length) return showToast("Não há peças à vista.", "info");
      const painted = new Set();
      const clear = () => { state.job?.cancel(); state.job = null; for (const id of painted) { this.view.setPaint(id, null); this.view.setField(`check${id}`, null); } painted.clear(); };
      const values = ({ max, min }) => max.map((a, i) => (state.curve === "mean" ? (a + min[i]) / 2 : state.curve === "gauss" ? a * min[i] : Math.abs(a) > Math.abs(min[i]) ? a : min[i]));
      const draw = async () => {
        clear();
        for (const f of parts()) {
          painted.add(f.id);
          if (state.kind !== "curvature") { this.view.setPaint(f.id, state.kind, { dir: AXES[state.dir], min: state.min }); continue; }
          const g = this.view.geometryOf(f.id), mesh = this.sceneMesh(f.id);
          if (!mesh) continue;
          let data = state.data.get(f.id);
          if (data?.geometry !== g) {
            this.toolProgress(0.5, "Calculando a curvatura…");
            const job = (state.job = this.background("analysis-worker.js", { op: "curvature", mesh }));
            try { data = { geometry: g, ...(await job) }; } catch (e) { if (!e.cancelled) showToast(`Não foi possível calcular: ${e.message}`, "error"); return; }
            if (state.job !== job) return;
            state.data.set(f.id, data);
          }
        }
        if (state.kind === "curvature") {
          // Escala simétrica, sem deixar um cantinho dominar: 98 % dos pontos
          const all = [...painted].filter((id) => state.data.has(id)).flatMap((id) => Array.from(values(state.data.get(id)))).map(Math.abs).sort((a, b) => a - b);
          const own = read(state.limit), top = own > 0 ? own : all[Math.floor(all.length * 0.98)] || 0.01;
          state.top = top;
          for (const id of painted) { const d = state.data.get(id); if (d) this.view.setField(`check${id}`, { on: id, positions: d.p, normals: d.n, index: d.t, values: values(d), min: -top, max: top }); }
        }
        this.renderTool();
      };
      this.openTool("check", {
        title: "Análise de superfície",
        html() {
          const s = state, unit = s.curve === "gauss" ? "1/mm²" : "1/mm";
          return `<div class="m3d-relation">Análise <select class="m3d-field" data-k="kind">${options([["draft", "Inclinação (ângulo de saída)"], ["zebra", "Zebra"], ["curvature", "Curvatura"]], s.kind)}</select></div>
            ${s.kind === "draft" ? `<div class="m3d-relation">Direção de saída <select class="m3d-field" data-k="dir">${options(Object.entries(AXIS_NAMES), s.dir)}</select> ângulo mínimo <input class="m3d-field m3d-short" data-k="min" value="${text(s.min)}">°</div>
              <p><b style="color:#22c55e">■</b> sai nessa direção · <b style="color:#facc15">■</b> reto demais · <b style="color:#ef4444">■</b> só sai para o outro lado. Num molde, o que fica amarelo raspa ou prende ao abrir.</p>`
            : s.kind === "zebra" ? "<p>Gire a cena: listras que continuam retas de uma face à outra indicam passagem suave; quebradas, um vinco; com quina, só tangência.</p>"
            : `<div class="m3d-relation">Medida <select class="m3d-field" data-k="curve">${options([["mean", "Média"], ["gauss", "Gaussiana"], ["max", "Maior das duas"]], s.curve)}</select> escala até <input class="m3d-field m3d-short" data-k="limit" value="${esc(s.limit)}" placeholder="auto"> ${unit}</div>
              ${s.top ? `${this.legendHTML(-s.top, s.top, unit, s.top < 0.01 ? 5 : 3)}<p>Meio da escala: plano. Direita: bojo para fora; esquerda: para dentro.${s.curve === "gauss" ? "" : ` O raio é 1 dividido pelo valor (${text(s.top, 3)} → R${text(1 / s.top)}).`}</p>` : ""}`}
            ${PROGRESS}<p>${this.selection.length ? "Nas peças escolhidas." : "Em todas as peças à vista. Escolha uma peça para ver só ela."}</p>`;
        },
        change(t) { state[t.dataset.k] = t.dataset.k === "min" ? Math.max(0, Math.min(89, read(t.value) || 0)) : t.value; if (t.dataset.k === "curve") state.top = 0; draw(); this.renderTool(); },
        refreshed: draw,
        close() { clear(); },
      });
      draw();
    },

    /* ---------------- espessura e alcance ---------------- */
    openWalls() {
      const state = { kind: "thickness", limit: 2, tool: 6, dirs: ["+z"], out: null, id: null };
      const part = () => this.bodies(this.selection)[0] || this.bodies()[0];
      if (!part()) return showToast("Não há peças à vista.", "info");
      const stop = () => { state.job?.cancel(); state.job = null; this.toolProgress(null); };
      const wipe = () => { stop(); if (state.id) this.view.setField(`walls`, null); this.view.setToolMarks([]); state.out = null; };
      const show = () => {
        const { out, id } = state, thin = state.kind === "thickness";
        if (!out) return;
        // Escala até três vezes o limite: o que está fino demais fica no vermelho
        const top = Math.max(state.limit * 3, 1e-3), shown = thin ? out.values.map((v) => Math.max(0, top - v)) : out.values.map((v) => (v ? 0.36 : 1));
        this.view.setField("walls", { on: id, positions: out.p, normals: out.n, index: out.t, values: shown, min: thin ? -top * 0.12 : 0, max: thin ? top : 1.1 });
        if (thin && out.where) {
          const [a, b] = out.where.map((p) => this.view.worldPoint(id, p));
          this.view.setToolMarks([{ lines: [[a, b]], texts: [{ at: a, text: `mín. ${text(out.least)} mm` }], title: "Ponto mais fino", remove: () => {} }]);
        }
      };
      const calc = async () => {
        wipe();
        const f = part();
        if (!f) return;
        state.id = f.id;
        const mesh = this.sceneMesh(f.id);
        // As direções são as do mundo: passam para os eixos da peça
        const turn = await import("./inertia.js"), dirs = state.dirs.map((d) => turn.toLocalDirection(f.rotation, AXES[d]));
        this.toolProgress(0, state.kind === "thickness" ? "Medindo as paredes…" : "Testando o alcance…");
        const job = (state.job = this.background("analysis-worker.js", { op: state.kind, mesh, wanted: state.kind === "thickness" ? 20000 : 7000, dirs, radius: state.tool / 2 }, (v) => this.toolProgress(v, state.kind === "thickness" ? "Medindo as paredes…" : "Testando o alcance…")));
        try {
          const out = await job;
          if (state.job !== job || this.toolPanel?.key !== "walls") return;
          state.job = null;
          state.out = out;
          state.share = shareOf(out, state);
          show();
        } catch (e) { if (e.cancelled) return; showToast(`Não foi possível analisar: ${e.message}`, "error"); }
        this.renderTool();
      };
      // Parte da área abaixo do limite, ou fora de alcance
      const shareOf = ({ p, t, values }, s) => {
        let all = 0, bad = 0;
        for (let i = 0; i < t.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => t[i + k] * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
          const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), hit = [a, b, c].filter((k) => (s.kind === "thickness" ? values[k / 3] < s.limit : !values[k / 3])).length / 3;
          all += area;
          bad += area * hit;
        }
        return all ? bad / all : 0;
      };
      this.openTool("walls", {
        title: "Espessura e alcance",
        html() {
          const s = state, thin = s.kind === "thickness", f = part();
          return `<div class="m3d-relation">Verificar <select class="m3d-field" data-k="kind">${options([["thickness", "Espessura das paredes"], ["access", "Alcance da ferramenta"]], s.kind)}</select></div>
            <p>Peça: ${esc(f?.name)}</p>
            ${thin ? `<div class="m3d-relation">Espessura mínima aceita <input class="m3d-field m3d-short" data-k="limit" value="${text(s.limit)}"> mm</div>`
              : `<div class="m3d-relation">Diâmetro da ferramenta <input class="m3d-field m3d-short" data-k="tool" value="${text(s.tool)}"> mm</div>
                <div class="m3d-relation">Ela vem de ${Object.entries(AXIS_NAMES).map(([k, l]) => `<label><input type="checkbox" data-k="dir" value="${k}"${s.dirs.includes(k) ? " checked" : ""}> ${l}</label>`).join("")}</div>`}
            ${PROGRESS}
            ${s.out ? thin ? `<div class="m3d-legend"><i style="background:${TURBO};transform:scaleX(-1)"></i><span>0</span><span>${text(s.limit * 1.5)}</span><span>${text(s.limit * 3)} mm ou mais</span></div><p>Ponto mais fino: <b>${text(s.out.least)} mm</b>. ${s.share > 0.0005 ? `<b>${text(s.share * 100, 1)}%</b> da superfície está abaixo de ${text(s.limit)} mm (tons de vermelho).` : `Nenhuma parede abaixo de ${text(s.limit)} mm.`}</p>`
              : `<p><b style="color:#28c5d8">■</b> a ferramenta alcança · <b style="color:#b91c1c">■</b> não alcança: <b>${text(s.share * 100, 1)}%</b> da superfície.</p><p>${s.tool ? "Conta com o corpo reto da ferramenta, no diâmetro dado, chegando em linha reta." : "Sem diâmetro: só linha de visão."}</p>` : ""}`;
        },
        change(t) {
          const k = t.dataset.k;
          if (k === "dir") { state.dirs = t.checked ? [...state.dirs, t.value] : state.dirs.filter((d) => d !== t.value); if (!state.dirs.length) return wipe(), this.renderTool(); return calc(); }
          if (k === "kind") state.kind = t.value; else state[k] = Math.max(0, read(t.value) || 0);
          if (k === "limit" && state.out) { state.share = shareOf(state.out, state); show(); return this.renderTool(); }
          calc();
          this.renderTool();
        },
        refreshed() { const f = part(); if (f?.id !== state.id || this.view.geometryOf(f.id) !== state.geometry) { state.geometry = f && this.view.geometryOf(f.id); calc(); } else show(); },
        close() { wipe(); },
      });
      state.geometry = this.view.geometryOf(part().id);
      calc();
    },
  });
})();
