// Animação por tempo, completa o window.Model3DStudio: variáveis de tempo (de, até, a cada) e o que
// cada parâmetro faz com elas. Tocar refaz as peças em cada instante só na tela; o modelo não muda.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const show = (v) => String(round(v)).replace(".", ",");
  const escape = (v) => String(v).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
  const NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;
  const LIMIT = 300; // instantes por animação
  const CROSS = '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>';

  const icon = (d) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;
  const PLAY = icon("M7 4l13 8-13 8z"), PAUSE = icon("M6 4h4v16H6zM14 4h4v16h-4z"), STOP = icon("M5 5h14v14H5z");
  const PREVIOUS = icon("M5 4h3v16H5zM20 4v16L9 12z"), NEXT = icon("M16 4h3v16h-3zM4 4l11 8-11 8z");

  // Instantes de `from` até `to`, de `step` em `step` (o último é sempre o `to`)
  const instants = ({ from, to, step }) => {
    const list = Array.from({ length: Math.floor((to - from) / step + 1e-9) + 1 }, (_, i) => round(from + i * step));
    if (to - list.at(-1) > 1e-6) list.push(to);
    return list;
  };

  const WORDS = /[\p{L}_][\p{L}\p{N}_]*/gu;
  // O intervalo em que uma fórmula vale: o do tempo citado nela que começa por último; sem tempo, sempre
  const owner = (expr, times) => {
    const words = String(expr).match(WORDS) || [];
    return times.filter((t) => words.includes(t.name)).sort((a, b) => b.from - a.from || b.to - a.to)[0];
  };
  // Qual das fórmulas de um parâmetro manda no instante `at`: a do intervalo em curso (o que começou
  // por último); entre intervalos, a do último que terminou; antes de todos, nenhuma
  const active = (list, times, at) => {
    const spans = list.map((b) => ({ b, time: owner(b.expr, times) })).map(({ b, time }) => ({ b, from: time?.from ?? -Infinity, to: time?.to ?? Infinity }));
    const started = spans.filter((s) => s.from <= at);
    const running = started.filter((s) => at <= s.to).sort((a, b) => b.from - a.from)[0];
    return (running || started.sort((a, b) => b.to - a.to)[0])?.b;
  };

  Object.assign(window.Model3DStudio, {
    motion() {
      const t = (this.model.motion ||= {});
      t.times ||= [];
      t.bindings ||= [];
      return t;
    },

    mountMotion(root) {
      const win = (this.timeWin = this.floatingWindow(root, "time", "Animação", `
        <div class="m3d-params m3d-motion-list"></div>
        <p class="m3d-time-status" role="status"></p>`, () => this.toggleMotion(false)));
      win.classList.add("m3d-time-win");
      win.addEventListener("change", (e) => {
        e.stopPropagation();
        const t = e.target, d = t.dataset;
        if (d.loop !== undefined) this.motionLoop = t.checked;
        else if (d.time !== undefined) this.editTime(Number(d.time), d.key, t.value);
        else if (d.bind !== undefined) this.setBinding(`${this.motion().bindings[d.bind].param} = ${t.value}`, Number(d.bind));
        else if (d.newbind !== undefined && t.value.trim()) this.setBinding(t.value);
      });
      win.addEventListener("click", (e) => {
        const d = e.target.closest("button")?.dataset;
        if (!d) return;
        if (d.play !== undefined) this.playMotion(this.motion().times[d.play].name);
        else if (d.stop !== undefined) this.stopMotion();
        else if (d.addtime !== undefined) this.addTime();
        else if (d.deltime !== undefined) this.removeMotion("times", Number(d.deltime));
        else if (d.delbind !== undefined) this.removeMotion("bindings", Number(d.delbind));
      });
      // Controle no canto da cena: toca mesmo com a janela fechada
      root.querySelector(".m3d-stage")?.insertAdjacentHTML("beforeend", `<div class="m3d-motion-bar" role="group" aria-label="Controle da animação" hidden>
        <div class="m3d-motion-info">
          <select class="m3d-field" data-pick aria-label="Tempo que toca"></select>
          <output></output></div>
        <div class="m3d-motion-keys">
          <button type="button" class="m3d-btn" data-step="-1" title="Voltar um passo" aria-label="Voltar um passo">${PREVIOUS}</button>
          <button type="button" class="m3d-btn" data-run></button>
          <button type="button" class="m3d-btn" data-step="1" title="Avançar um passo" aria-label="Avançar um passo">${NEXT}</button>
          <button type="button" class="m3d-btn" data-halt title="Parar e voltar ao modelo" aria-label="Parar e voltar ao modelo">${STOP}</button>
          <button type="button" class="m3d-btn" data-repeat-motion title="Repetir" aria-label="Repetir">⟲</button></div></div>`);
      const bar = (this.motionBar = root.querySelector(".m3d-motion-bar"));
      bar?.addEventListener("change", (e) => {
        e.stopPropagation();
        this.motionPick = e.target.value;
        this.stopMotion();
        this.motionStatus("");
      });
      bar?.addEventListener("click", (e) => {
        e.stopPropagation();
        const b = e.target.closest("button");
        if (!b) return;
        const d = b.dataset;
        const picked = this.motionPick;
        if (d.repeatMotion !== undefined) { this.motionLoop = !this.motionLoop; this.renderMotion(); }
        else if (d.halt !== undefined) this.stopMotion();
        else if (d.step) this.stepMotion(picked, Number(d.step));
        else if (!this.motionPlaying) this.playMotion(picked);
        else if (this.motionPaused) this.resumeMotion();
        else this.pauseMotion();
      });
      this.motionHTML = null;
      this.renderMotion();
    },

    // Aparece quando há algum tempo declarado, fora do esboço
    renderMotionBar() {
      const bar = this.motionBar;
      if (!bar?.isConnected || !this.model) return;
      const { times } = this.motion();
      bar.hidden = !times.length || !!this.sketch;
      if (bar.hidden) return;
      const playing = this.motionPlaying;
      const known = this.motionPick === "*" || times.some((t) => t.name === this.motionPick);
      const picked = playing || (times.length > 1 && known ? this.motionPick : times.length > 1 ? "*" : times[0].name);
      this.motionPick = picked;
      const select = bar.querySelector("[data-pick]");
      select.innerHTML = '<option value="*">Tudo</option>' + times.map((t) => `<option value="${escape(t.name)}">${escape(t.name)}</option>`).join("");
      select.value = picked;
      select.hidden = times.length < 2;
      const run = bar.querySelector("[data-run]");
      const running = playing && !this.motionPaused;
      run.innerHTML = running ? PAUSE : PLAY;
      run.title = running ? "Pausar" : playing ? "Continuar" : "Tocar a animação";
      run.setAttribute("aria-label", run.title);
      bar.querySelector("[data-halt]").disabled = !playing;
      bar.querySelector("[data-repeat-motion]").setAttribute("aria-pressed", String(!!this.motionLoop));
    },

    toggleMotion(force) {
      this.toggleWindow("time", force);
      this.renderMotion();
    },

    renderMotion() {
      this.renderMotionBar();
      if (!this.timeWin || !this.model) return;
      const { times, bindings } = this.motion();
      const field = (attrs, value, label) => `<input class="m3d-field" type="text" data-typing-rise="1" ${attrs} value="${escape(value)}" aria-label="${label}">`;
      const cross = (attr, label) => `<button type="button" class="m3d-param-x" ${attr} title="${label}" aria-label="${label}">${CROSS}</button>`;
      const html = `<h5>Tempo (segundos)</h5>${times.map((time, i) => {
        const playing = this.motionPlaying === time.name;
        return `<div class="m3d-param m3d-time">
          ${field(`data-time="${i}" data-key="name"`, time.name, "Nome")}
          <label>de ${field(`data-time="${i}" data-key="from"`, show(time.from), "De")}</label>
          <label>até ${field(`data-time="${i}" data-key="to"`, show(time.to), "Até")}</label>
          <label>a cada ${field(`data-time="${i}" data-key="step"`, show(time.step), "A cada")}</label>
          <button type="button" class="m3d-btn m3d-play" ${playing ? "data-stop" : `data-play="${i}"`} title="${playing ? "Parar" : "Tocar"}" aria-label="${playing ? "Parar" : "Tocar"} ${escape(time.name)}">${playing ? "■" : "▶"}</button>
          ${cross(`data-deltime="${i}"`, "Apagar tempo")}</div>`;
      }).join("")}
        <button type="button" class="m3d-btn" data-addtime>+ Tempo</button>
        <h5>O que se move</h5>${bindings.map((b, i) => {
          const time = owner(b.expr, times);
          return `<div class="m3d-param">
          <label>${escape(b.param)} = ${field(`data-bind="${i}"`, b.expr, `Fórmula de ${escape(b.param)}`)}</label>
          <span class="m3d-time-span">${time ? `${escape(time.name)}: ${show(time.from)}–${show(time.to)} s` : "sempre"}</span>
          ${cross(`data-delbind="${i}"`, "Tirar da animação")}</div>`;
        }).join("")}
        <input class="m3d-field" type="text" data-typing-rise="1" data-newbind placeholder="parâmetro = fórmula (ex.: 20 + 5*t)" aria-label="Nova animação de parâmetro">
        <label class="m3d-time-loop"><input type="checkbox" data-loop${this.motionLoop ? " checked" : ""}> Repetir</label>`;
      if (html === this.motionHTML) return;
      const list = this.timeWin.querySelector(".m3d-motion-list");
      list.innerHTML = this.motionHTML = html;
      initTypingRiseMirrors(list);
    },

    motionStatus(text) {
      const status = this.timeWin?.querySelector(".m3d-time-status");
      if (status) status.textContent = text;
      const output = this.motionBar?.querySelector("output");
      if (output) output.textContent = text.replace("Calculando ", "");
    },

    saveMotion() {
      this.stopMotion();
      this.save();
      this.motionHTML = null; // um valor recusado volta ao anterior
      this.renderMotion();
    },

    addTime() {
      const { times } = this.motion();
      const taken = (name) => times.some((t) => t.name === name) || this.parameters().some((v) => v.name === name);
      let name = "t";
      for (let n = 2; taken(name); n++) name = `t${n}`;
      times.push({ name, from: 0, to: 10, step: 1 });
      this.saveMotion();
    },

    editTime(index, key, source) {
      const { times } = this.motion();
      const time = { ...times[index] };
      if (key === "name") {
        time.name = source.trim();
        const used = times.some((t, i) => i !== index && t.name === time.name) || this.parameters().some((v) => v.name === time.name);
        if (!NAME.test(time.name) || time.name === "pi" || used) {
          showToast("Use um nome sem espaços que ainda não exista.", "warning");
          return this.saveMotion();
        }
        // As fórmulas acompanham o nome novo
        const old = times[index].name;
        for (const b of this.motion().bindings) b.expr = b.expr.replace(WORDS, (word) => (word === old ? time.name : word));
      } else time[key] = read(source);
      const valid = Number.isFinite(time.from) && Number.isFinite(time.to) && time.to > time.from && time.step > 0;
      if (!valid) showToast("O fim precisa vir depois do começo, e o passo ser maior que zero.", "warning");
      else if ((time.to - time.from) / time.step > LIMIT) showToast(`São no máximo ${LIMIT} instantes: aumente o passo.`, "warning");
      else times[index] = time;
      this.saveMotion();
    },

    // "parâmetro = fórmula", usando os tempos e os outros parâmetros. Cada parâmetro aceita uma fórmula
    // por intervalo; `index` é a linha que está sendo editada
    setBinding(source, index) {
      const [, param, expr] = String(source).match(/^\s*([^=]+?)\s*=\s*(.+?)\s*$/) || [];
      const { times, bindings } = this.motion();
      if (!param || !this.parameters().some((v) => v.name === param)) {
        showToast("Escreva parâmetro = fórmula, com um parâmetro que já exista.", "warning");
        return this.saveMotion();
      }
      try {
        this.atInstant(0, () => this.formulaValue(expr, [param]));
      } catch (e) {
        showToast(e.message, "warning");
        return this.saveMotion();
      }
      const span = owner(expr, times)?.name;
      const same = bindings.findIndex((b, i) => i !== index && b.param === param && owner(b.expr, times)?.name === span);
      if (index !== undefined) {
        bindings[index].expr = expr;
        if (same >= 0) bindings.splice(same, 1);
      } else if (same >= 0) bindings[same].expr = expr;
      else bindings.push({ param, expr });
      this.saveMotion();
    },

    removeMotion(key, index) {
      this.motion()[key].splice(index, 1);
      this.saveMotion();
    },

    // Roda `work` com os parâmetros como ficam no instante `at`. Cada tempo fica preso ao próprio
    // intervalo: antes dele vale o começo e depois o fim
    atInstant(at, work) {
      const { times, bindings } = this.motion();
      const saved = this.model.variables;
      this.model.variables = [
        ...times.map((t) => ({ name: t.name, expr: String(Math.min(t.to, Math.max(t.from, at))) })),
        ...this.parameters().map((v) => ({ name: v.name, expr: active(bindings.filter((b) => b.param === v.name), times, at)?.expr ?? v.expr })),
      ];
      try {
        return work();
      } finally {
        this.model.variables = saved;
      }
    },

    // Cópia de uma peça com os esboços refeitos para os parâmetros do momento
    posed(f) {
      const copy = { ...f };
      if (f.params?.constraints?.some((c) => c.expr)) {
        const next = this.solveSaved(f);
        if (next && !next.params) this.motionFailed = true;
        else if (next) {
          copy.params = next.params;
          if (next.delta) copy.position = this.view.offsetPoint(f, next.delta).map(round);
        }
      }
      if (f.children) copy.children = f.children.map((child) => this.posed(child));
      return copy;
    },

    // Calcula os instantes e mostra o de número `start`; `paused` deixa parado nele
    async playMotion(name, { paused = false, start = 0 } = {}) {
      this.stopMotion();
      // Um tempo só, ou "*": todos os intervalos numa mesma linha do tempo
      const chosen = this.motion().times.filter((t) => name === "*" || t.name === name);
      if (!chosen.length || this.sketch || this.tool || this.extruding || this.revolving || this.operating) return showToast("Termine o que está fazendo para tocar a animação.", "info");
      const driven = (f) => f.params?.constraints?.some((c) => c.expr) || !!f.children?.some(driven);
      const parts = this.model.features.filter(driven);
      if (!this.motion().bindings.length || !parts.length) return showToast("Ligue um parâmetro ao tempo e use-o numa cota de um esboço.", "info");
      // Um tempo ou parâmetro apagado depois pode ter deixado uma fórmula sem sentido
      try {
        this.atInstant(0, () => this.motion().bindings.forEach((b) => this.parameters().some((v) => v.name === b.param) && this.formulaValue(b.expr, [b.param])));
      } catch (e) {
        return showToast(e.message, "warning");
      }
      const run = (this.motionRun = (this.motionRun || 0) + 1);
      const model = this.model;
      const alive = () => this.motionRun === run && this.model === model && !this.sketch && APP.activeTab === "model3d" && this.root?.isConnected;
      const values = [...new Set(chosen.flatMap(instants))].sort((a, b) => a - b);
      if (values.length > LIMIT + 1) return showToast(`São no máximo ${LIMIT} instantes: aumente os passos.`, "warning");
      this.motionPlaying = name;
      this.motionPaused = paused;
      this.motionFrames = null;
      this.motionFailed = false;
      this.renderMotion();
      const frames = [], meshes = new Map();
      try {
        const m = await import("./constraints.js");
        const gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        for (const [n, value] of values.entries()) {
          if (!alive()) return;
          this.motionStatus(`Calculando ${n + 1} de ${values.length}…`);
          const posed = this.atInstant(value, () => parts.map((f) => this.posed(f)));
          const frame = [];
          for (const feature of posed) {
            let data = null;
            if (feature.type !== "sketch") {
              const key = JSON.stringify([feature.id, feature.params, feature.children]);
              if (!meshes.has(key)) meshes.set(key, await this.call("mesh", { feature, meshes: this.meshesFor([feature]) }).catch(() => null));
              data = meshes.get(key);
              if (!data) { this.motionFailed = true; continue; }
            }
            frame.push({ feature, data });
          }
          frames.push({ value, frame });
        }
      } catch (e) {
        console.error(e);
        if (alive()) { showToast("Não foi possível montar a animação.", "error"); this.stopMotion(); }
        return;
      }
      if (!alive()) return;
      if (this.motionFailed) showToast("Em alguns instantes a peça não pôde ser refeita.", "warning");
      this.motionFrames = frames;
      this.showFrame(Math.max(0, Math.min(frames.length - 1, start < 0 ? frames.length + start : start)));
      if (!this.motionPaused) this.scheduleMotion();
    },

    showFrame(n) {
      const { value, frame } = this.motionFrames[n];
      this.motionIndex = n;
      for (const { feature, data } of frame) this.showPose(feature, data);
      // O nome mostrado é o do tempo em curso
      const now = this.motion().times.filter((t) => t.from <= value && value <= t.to).sort((a, b) => b.from - a.from)[0];
      this.motionStatus(`${now ? `${now.name} = ` : ""}${show(value)} s`);
    },

    // Cada instante fica na tela pelo tempo que o separa do seguinte; no fim, as peças voltam
    scheduleMotion() {
      clearTimeout(this.motionTimer);
      const frames = this.motionFrames, n = this.motionIndex, run = this.motionRun;
      if (!frames) return;
      const last = n === frames.length - 1;
      // O último fica na tela o mesmo que o anterior
      const wait = (last ? frames[n].value - (frames[n - 1]?.value ?? frames[n].value - 1) : frames[n + 1].value - frames[n].value) * 1000;
      this.motionTimer = setTimeout(() => {
        if (this.motionRun !== run) return;
        if (this.sketch || APP.activeTab !== "model3d" || !this.root?.isConnected) return this.stopMotion();
        if (last && !this.motionLoop) return this.stopMotion();
        this.showFrame(last ? 0 : n + 1);
        this.scheduleMotion();
      }, wait);
    },

    pauseMotion() {
      clearTimeout(this.motionTimer);
      this.motionPaused = true;
      this.renderMotion();
    },

    resumeMotion() {
      this.motionPaused = false;
      if (this.motionFrames) {
        // Parado no último instante, continuar recomeça
        if (this.motionIndex === this.motionFrames.length - 1) this.showFrame(0);
        this.scheduleMotion();
      }
      this.renderMotion();
    },

    // Um passo para a frente ou para trás; a animação fica pausada no instante escolhido
    stepMotion(name, direction) {
      if (!this.motionPlaying) return this.playMotion(name, { paused: true, start: direction > 0 ? 1 : -1 });
      this.pauseMotion();
      if (!this.motionFrames) return; // ainda calculando
      const count = this.motionFrames.length;
      const n = this.motionIndex + direction;
      this.showFrame(this.motionLoop ? (n + count) % count : Math.max(0, Math.min(count - 1, n)));
    },

    showPose(feature, data) {
      const now = this.model.features.find((f) => f.id === feature.id);
      if (!now) return;
      if (feature.type === "sketch") {
        this.view.setSketchLines(feature.id, feature.params.loops.flatMap((loop) => {
          const line = this.outline(loop);
          return line.slice(1).flatMap((p, i) => [line[i], p]);
        }), feature.params.loops.filter((l) => !l.open && !l.construction).map((l) => this.outline(l)),
        feature.params.loops.filter((l) => l.open && !l.segments.length).map((l) => l.start));
      } else this.view.setGeometry(feature.id, data);
      this.view.place({ ...feature, visible: this.isShown(now) }, this.lit(feature.id));
      (this.motionPosed ||= new Set()).add(feature.id);
    },

    // Para e devolve as peças como estão no modelo (`redraw` falso: quem chamou já vai redesenhar)
    stopMotion(redraw = true) {
      clearTimeout(this.motionTimer);
      this.motionRun = (this.motionRun || 0) + 1;
      if (!this.motionPlaying) return;
      this.motionPlaying = null;
      this.motionPaused = false;
      this.motionFrames = null;
      const posed = this.motionPosed || new Set();
      for (const id of posed) this.meshKeys.delete(id);
      posed.clear();
      if (redraw && this.view) this.syncScene();
      this.motionStatus("");
      this.renderMotion();
    },
  });
})();
