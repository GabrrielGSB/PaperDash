// Medidas digitadas durante o desenho do esboço.
// Completa o window.Model3DStudio.
(() => {
  const { round, num, dist, LINES, SLOTS, SPLINES, TURN, angleFrom, onCircle, lineOf } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    /* ---------------- medidas digitadas durante o desenho ---------------- */
    // Para o passo atual: o que dá para digitar e que ponto esses valores marcam. `mouse` dá o lado
    // e a direção; campo vazio fica com o que o mouse está mostrando
    typedSpec() {
      const s = this.sketch, d = s?.draft, tool = s?.tool;
      if (!d || d.type === "pattern") return null;
      const unit = (from, to) => { const size = dist(from, to); return size > 1e-6 ? [(to[0] - from[0]) / size, (to[1] - from[1]) / size] : [1, 0]; };
      const along = (from, mouse, length) => { const u = unit(from, mouse); return [from[0] + u[0] * length, from[1] + u[1] * length]; };
      // De lado: a partir de `from`, perpendicular à reta a–b, para o lado em que o mouse está
      const aside = (a, b, from, mouse, size) => {
        const u = unit(a, b), n = [-u[1], u[0]];
        const side = Math.sign((mouse[0] - from[0]) * n[0] + (mouse[1] - from[1]) * n[1]) || 1;
        return [from[0] + n[0] * side * size, from[1] + n[1] * side * size];
      };
      // Centro do círculo de raio r que passa por a e b
      const through = (a, b, r, mouse) => {
        const half = dist(a, b) / 2;
        if (r < half - 1e-6) return null;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return { mid, center: aside(a, b, mid, mouse, Math.sqrt(Math.max(0, r * r - half * half))) };
      };
      const one = (label, point) => ({ labels: [label], point: ([v], mouse) => point(v, mouse) });
      const from = (a, label, scale = 1) => one(label, (v, mouse) => along(a, mouse, v * scale));

      if (d.type === "offset") return { labels: ["Distância"], offset: true, point: (values, mouse) => mouse };
      if (d.type === "fillet" || d.type === "chamfer") {
        return { labels: [d.type === "fillet" ? "Raio" : "Distância"], corner: true, point: ([size]) => {
          const t = d.type === "fillet" ? size / Math.tan(d.half) : size;
          return [d.p[0] + d.u[0] * t, d.p[1] + d.u[1] * t];
        } };
      }
      if (tool === "rect" || tool === "rectcenter") {
        const half = tool === "rect" ? 1 : 0.5;
        return { labels: ["Largura", "Altura"], point: (values, mouse) => values.reduce((p, v, i) => {
          if (v) p[i] = d.a[i] + (Math.sign(mouse[i] - d.a[i]) || 1) * v * half;
          return p;
        }, [...mouse]) };
      }
      if (tool === "circle") return { ...from(d.a, "Raio"), radius: true };
      if (tool === "circle2") return from(d.a, "Diâmetro");
      if (tool === "polygon") return from(d.a, "Raio");
      if (tool === "polycircum") return from(d.a, "Raio interno");
      if (tool === "polyedge") return from(d.a, "Lado");
      if (tool === "ellipse") {
        return d.b ? one("2º semieixo", (v, mouse) => aside(d.a, d.b, d.a, mouse, v)) : from(d.a, "1º semieixo");
      }
      if (tool === "rect3") return d.b ? one("Altura", (v, mouse) => aside(d.a, d.b, d.a, mouse, v)) : from(d.a, "Lado");
      if (SLOTS.includes(tool)) {
        if (d.b) return one("Largura", (v, mouse) => aside(d.a, d.b, d.a, mouse, v / 2));
        if (tool === "slotcenter") return from(d.a, "Entre centros", 0.5);
        return from(d.a, tool === "slotends" ? "Comprimento total" : "Entre centros");
      }
      if (tool === "circle3") {
        if (!d.b) return from(d.a, "Distância");
        return one("Raio", (v, mouse) => {
          const found = through(d.a, d.b, v, mouse);
          return found && along(found.center, aside(d.a, d.b, found.center, mouse, 1), v);
        });
      }
      if (SPLINES.includes(d.type) || d.type === "conic") return from(d.pts.at(-1), "Distância");
      if (d.type === "arccenter") {
        if (!d.a) return from(d.c, "Raio");
        return one("Ângulo (°)", (v) => {
          const sweep = (Math.sign(d.sweep) || 1) * Math.min(v, 359.9) * (Math.PI / 180);
          d.sweep = sweep;
          return onCircle(d.c, dist(d.c, d.a), angleFrom(d.c, d.a) + sweep);
        });
      }
      if (d.type === "arctan") {
        return one("Raio", (v, mouse) => {
          const n = [-d.dir[1], d.dir[0]];
          const side = Math.sign((mouse[0] - d.start[0]) * n[0] + (mouse[1] - d.start[1]) * n[1]) || 1;
          const center = [d.start[0] + n[0] * side * v, d.start[1] + n[1] * side * v];
          const begin = angleFrom(center, d.start);
          const sweep = (((side * (angleFrom(center, mouse) - begin)) % TURN) + TURN) % TURN || TURN / 4;
          return onCircle(center, v, begin + side * sweep);
        });
      }
      if (d.type === "circletan") {
        if (d.refs.length < 2) return null;
        return { labels: ["Raio"], circle: ([v], mouse) => {
          const [l, m] = d.refs.map((ref) => lineOf(ref.ends));
          const cross = l.n[0] * m.n[1] - l.n[1] * m.n[0];
          if (Math.abs(cross) < 1e-6) return null; // paralelas: o raio já está dado
          const side = (line) => Math.sign(line.n[0] * mouse[0] + line.n[1] * mouse[1] - line.c) || 1;
          const a = l.c + side(l) * v, b = m.c + side(m) * v;
          return { type: "circle", cx: round((a * m.n[1] - b * l.n[1]) / cross), cy: round((l.n[0] * b - m.n[0] * a) / cross), r: round(v) };
        } };
      }
      if (d.type !== "path") return null;
      const last = d.segments.at(-1)?.to || d.start;
      if (tool === "arc" && d.end) {
        return one("Raio", (v, mouse) => {
          const found = through(last, d.end, v, mouse);
          if (!found) return null;
          // O arco menor fica do lado do mouse, oposto ao centro
          const center = through(last, d.end, v, [2 * found.mid[0] - mouse[0], 2 * found.mid[1] - mouse[1]]).center;
          return along(center, dist(center, found.mid) > 1e-6 ? found.mid : aside(last, d.end, found.mid, mouse, 1), v);
        });
      }
      // Linha: comprimento e ângulo com o eixo X (anti-horário); o que não for digitado segue o mouse
      if (LINES.includes(tool)) {
        return { labels: ["Comprimento", "Ângulo (°)"], angle: 1, length: last, point: ([size, degrees], mouse) => {
          const length = size || dist(last, mouse);
          if (degrees === null) return along(last, mouse, length);
          const a = degrees * (Math.PI / 180);
          return [last[0] + Math.cos(a) * length, last[1] + Math.sin(a) * length];
        } };
      }
      return from(last, "Comprimento");
    },

    openTyped(first) {
      const s = this.sketch, spec = this.typedSpec();
      if (!spec) return false;
      const box = document.createElement("div");
      box.className = "m3d-typed";
      const inputs = spec.labels.map((label) => {
        const row = document.createElement("label"), input = document.createElement("input");
        row.textContent = label;
        input.type = "text";
        input.inputMode = "decimal";
        input.className = "m3d-field";
        row.appendChild(input);
        box.appendChild(row);
        return input;
      });
      const r = this.view.el.getBoundingClientRect();
      const at = s.pointerAt || { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      box.style.left = `${Math.min(at.clientX - r.left + 18, r.width - 190)}px`;
      box.style.top = `${Math.min(at.clientY - r.top + 18, r.height - 40 * inputs.length - 24)}px`;
      s.typed = { box, inputs, draft: s.draft, mouse: s.cursor || [0, 0] };
      box.addEventListener("keydown", (e) => {
        e.stopPropagation();
        const i = inputs.indexOf(e.target);
        if (e.key === "Enter") this.applyTyped();
        else if (e.key === "Escape") { this.closeTyped(); this.drawSketch(); }
        else if (e.key === "Tab") inputs[(i + 1) % inputs.length].focus();
        // ↑ vai para o primeiro campo (largura ou comprimento), ↓ para o segundo (altura ou ângulo)
        else if (inputs.length > 1 && (e.key === "ArrowUp" || e.key === "ArrowDown")) inputs[e.key === "ArrowUp" ? 0 : 1].select();
        else return;
        e.preventDefault();
      });
      box.addEventListener("input", (e) => { e.target.dataset.edited = "1"; this.previewTyped(); this.drawSketch(); });
      box.addEventListener("pointerdown", (e) => e.stopPropagation());
      s.listeners.signal.addEventListener("abort", () => box.remove());
      this.view.el.appendChild(box);
      inputs[0].value = first;
      inputs[0].dataset.edited = "1";
      inputs[0].focus();
      this.previewTyped();
      this.drawSketch();
      return true;
    },

    closeTyped() {
      const s = this.sketch;
      s?.typed?.box.remove();
      if (s?.typed) { s.cursor = s.typed.mouse; s.typed = null; }
    },

    // O que os valores digitados desenham agora
    typedTarget() {
      const s = this.sketch, spec = this.typedSpec();
      // Ângulo aceita zero e negativo; vazio ou inválido fica null (segue o mouse)
      const values = s.typed.inputs.map((input, i) => {
        const v = num(input.value);
        if (i === spec?.angle) return Number.isFinite(v) ? v : null;
        return v > 0 ? v : 0;
      });
      if (!spec || !values.some((v, i) => (i === spec.angle ? v !== null : v))) return null;
      const circle = spec.circle?.(values, s.typed.mouse);
      const point = spec.point?.(values, s.typed.mouse);
      return circle || point ? { spec, values, circle, point } : null;
    },

    previewTyped() {
      const s = this.sketch;
      this.followAngle();
      const target = this.typedTarget();
      s.typed.circle = target?.circle;
      s.cursor = target?.point || s.typed.mouse;
    },

    // Enquanto não é digitado, o campo de ângulo mostra o ângulo que o mouse faz
    followAngle() {
      const s = this.sketch, spec = this.typedSpec();
      const input = s.typed.inputs[spec?.angle];
      if (!input || input.dataset.edited) return;
      const [x, y] = [s.typed.mouse[0] - spec.length[0], s.typed.mouse[1] - spec.length[1]];
      const value = String(Math.round(((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) * 10) / 10 % 360).replace(".", ",");
      if (input.value === value) return;
      input.value = value;
      if (document.activeElement === input) input.select();
    },

    applyTyped() {
      const s = this.sketch, target = this.typedTarget();
      if (!target) return showToast("Esse valor não serve aqui.", "info");
      const { spec, values, circle, point } = target;
      const draft = s.draft;
      this.closeTyped();
      if (spec.offset) {
        this.applyOffset(draft, this.offsetSize(draft, s.cursor, values[0]));
        return this.drawSketch();
      }
      if (spec.corner) {
        this.applyCorner(draft, values[0], true);
        return this.drawSketch();
      }
      if (circle) {
        this.addTangent({ circle, refs: draft.refs });
        return this.drawSketch();
      }
      const count = s.loops.length;
      this.sketchUp(null, false, null, point.map(round));
      // Raio e comprimento digitados ficam cotados, como os digitados depois
      if (spec.radius && s.loops.length > count) {
        s.constraints.push({ type: "radius", refs: [{ loop: s.loops.length - 1 }], value: values[0] });
      } else if (spec.length && values[0]) {
        const end = point.map(round);
        s.loops.forEach((loop, index) => loop.segments?.forEach((g, segment) => {
          const start = segment ? loop.segments[segment - 1].to : loop.start;
          if (!g.via && !g.pts && ((dist(start, spec.length) < 0.002 && dist(g.to, end) < 0.002) || (dist(g.to, spec.length) < 0.002 && dist(start, end) < 0.002))) {
            s.constraints.push({ type: "length", refs: [{ loop: index, segment }], value: values[0] });
          }
        }));
      }
      this.renderSketchBar();
      this.drawSketch();
    },
  });
})();
