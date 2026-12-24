// Menu circular de cada elemento do esboço e cotas, completa o window.Model3DStudio.
// Uma cota é uma restrição de medida (comprimento, raio ou profundidade) com `dim`, a posição do texto.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const text = (v) => String(round(v)).replace(".", ",");
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, d, k = 1) => [a[0] + d[0] * k, a[1] + d[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const unit = (d) => { const n = Math.hypot(...d) || 1; return [d[0] / n, d[1] / n]; };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  const NAMES = { length: "comprimento", radius: "diâmetro", depth: "profundidade" };
  const LOCK = "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z";
  const UNLOCK = "M7 11V7a5 5 0 0 1 9.900-1M5 11h14v10H5z";
  const DIM = "M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3";
  const TRASH = "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13";

  /* Cotas de ângulo: só medem (não amarram, para duas delas nunca entrarem em conflito);
     digitar um valor gira o lado uma vez. refs[1] é a outra reta; sem ela, `axis` diz o eixo. */
  const ANGLE_AXES = "M4 4v16h16M4 20L18 8M12 20a8 8 0 0 0-2-5.300";
  const ANGLE_LINKS = "M3 19h18M3 19L17 6M13 19a10 10 0 0 0-2.700-6.800M1.500 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z";
  const ANGLE_PICK = "M3 19h18M3 19L15 5M13 19a10 10 0 0 0-3.500-7.600M18 5v6M15 8h6";
  const DIAMETER = "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM3 21L21 3";
  const degrees = (rad) => (rad * 180) / Math.PI;
  // Os dois raios da elipse se cotam como o comprimento de uma reta, do centro à ponta do eixo
  const RADII = ["rx", "ry"];
  const axisEnd = (loop, dim) => {
    const a = ((loop.angle + (dim === "ry" ? 90 : 0)) * Math.PI) / 180;
    return [loop.cx + loop[dim] * Math.cos(a), loop.cy + loop[dim] * Math.sin(a)];
  };

  // Cota de distância ("gap"): reta, curva ou ponto até outro elemento. Também só mede
  const GAP = "M4 3v18M11 12h7M13.500 9.500L11 12l2.500 2.500M15.500 9.500L18 12l-2.500 2.500M21 7a9 9 0 0 1 0 10";
  const ROUND_LOOPS = ["circle", "ellipse"];
  // Ponto mais próximo de p sobre o trecho ab
  const nearest = (p, a, b) => {
    const v = sub(b, a);
    return add(a, v, Math.max(0, Math.min(1, dot(sub(p, a), v) / (dot(v, v) || 1))));
  };
  const arcCenter = (a, via, b) => {
    const d = 2 * (a[0] * (via[1] - b[1]) + via[0] * (b[1] - a[1]) + b[0] * (a[1] - via[1]));
    if (Math.abs(d) < 1e-9) return null;
    const [sa, sv, sb] = [a, via, b].map((p) => dot(p, p));
    return [(sa * (via[1] - b[1]) + sv * (b[1] - a[1]) + sb * (a[1] - via[1])) / d, (sa * (b[0] - via[0]) + sv * (a[0] - b[0]) + sb * (via[0] - a[0])) / d];
  };

  Object.assign(window.Model3DStudio, {
    // O elemento como reta (`line`) ou nuvem de pontos fina (`pts`); com `center`, curvas redondas valem pelo centro
    gapElement(ref, center) {
      const loop = this.sketch.loops[ref.loop];
      if (!loop) return null;
      if (loop.type === "path" && !loop.segments.length) return { pts: [loop.start] };
      if (loop.type === "circle") {
        const c = [loop.cx, loop.cy];
        return { pts: center ? [c] : Array.from({ length: 1441 }, (_, k) => add(c, [Math.cos((k * Math.PI) / 720), Math.sin((k * Math.PI) / 720)], loop.r)) };
      }
      if (loop.type === "ellipse") return { pts: center ? [[loop.cx, loop.cy]] : ellipsePoints(loop, 720) };
      if (ref.segment === undefined) return null;
      if (loop.type === "rect") return { line: this.sideOf(ref) };
      const g = loop.segments[ref.segment];
      if (!g) return null;
      const from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
      if (g.pts) return { pts: splinePoints(from, g, 64) };
      const c = g.via && arcCenter(from, g.via, g.to);
      if (!c) return { line: [from, g.to] };
      if (center) return { pts: [c] };
      const turn = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
      const full = Math.PI * 2, mod = (v) => ((v % full) + full) % full;
      const start = turn(from), ccw = mod(turn(g.via) - start) <= mod(turn(g.to) - start);
      const sweep = ccw ? mod(turn(g.to) - start) : -mod(start - turn(g.to));
      const r = dist(c, from);
      return { pts: Array.from({ length: 721 }, (_, k) => add(c, [Math.cos(start + (sweep * k) / 720), Math.sin(start + (sweep * k) / 720)], r)) };
    },

    // Menor distância entre os dois; null quando se cruzam ou são retas não paralelas. Ao digitar um
    // valor, move-se o segundo escolhido (refs[1]); `push` é o sentido em que ele se afasta do primeiro.
    gapShape(c) {
      let [m, o] = c.refs;
      let A = this.gapElement(m, c.center), B = this.gapElement(o, c.center);
      if (!A || !B) return null;
      if (A.line && !B.line) [A, B, m, o] = [B, A, o, m]; // a conta parte da curva: `a` nela, `b` na reta
      let a, b, ext;
      if (B.line) {
        const [p, q] = B.line, t = unit(sub(q, p));
        const side = (v) => t[0] * (v[1] - p[1]) - t[1] * (v[0] - p[0]);
        if (A.line) {
          const u = unit(sub(A.line[1], A.line[0]));
          if (Math.abs(u[0] * t[1] - u[1] * t[0]) > 1e-4) return null;
          a = mid(...A.line);
        } else {
          let low = Infinity, high = -Infinity, best = Infinity;
          for (const v of A.pts) {
            const d = side(v);
            low = Math.min(low, d);
            high = Math.max(high, d);
            if (Math.abs(d) < best) { best = Math.abs(d); a = v; }
          }
          if (low < -1e-6 && high > 1e-6) return null;
        }
        b = add(p, t, dot(sub(a, p), t));
        // Prolongamento tracejado quando o pé da perpendicular cai fora da reta
        if (dist(b, nearest(b, p, q)) > 0.01) ext = [dist(b, p) < dist(b, q) ? p : q, b];
      } else {
        let best = Infinity;
        for (const v of A.pts) {
          for (let k = B.pts.length > 1 ? 1 : 0; k < B.pts.length; k++) {
            const w = nearest(v, B.pts[Math.max(0, k - 1)], B.pts[k]);
            const d = dist(v, w);
            if (d < best) { best = d; a = v; b = w; }
          }
        }
      }
      if (dist(a, b) < 0.02) return null;
      const t = unit(sub(b, a));
      return { a, b, t, n: [-t[1], t[0]], ext, moving: c.refs[1], fixed: c.refs[0], push: m === c.refs[1] ? sub(a, b) : sub(b, a) };
    },

    // Cota de distância: o próximo clique diz até o quê (Shift mede do centro das curvas redondas)
    startGapPick(ref) {
      this.setSketchTool("select");
      const s = this.sketch;
      s.picked = ref;
      s.anglePick = { ref: { ...ref }, loops: JSON.stringify(s.loops), gap: true };
      this.renderSketchBar();
      this.drawSketch();
      showToast("Clique na reta, curva ou ponto até onde medir. Shift mede do centro. Esc desiste.", "info");
    },

    pickGap(e) {
      const s = this.sketch;
      const { ref, loops } = s.anglePick;
      const found = this.pickSketch(e);
      if (!found || loops !== JSON.stringify(s.loops)) {
        s.anglePick = null;
        return;
      }
      const clean = ({ loop, segment, point }) => {
        const l = s.loops[loop];
        if (l.type !== "path" || !l.segments.length) return l.type === "rect" ? { loop, segment: segment ?? 0 } : { loop };
        return { loop, segment: segment ?? Math.min(point ?? 0, l.segments.length - 1) };
      };
      const refs = [clean(ref), clean(found)];
      const same = (a, b) => a.loop === b.loop && a.segment === b.segment;
      if (same(...refs)) return showToast("Escolha outro elemento.", "info");
      const c = { type: "gap", refs, ...(e.shiftKey && { center: true }) };
      const g = this.gapShape(c);
      if (!g) {
        const both = refs.every((r) => this.gapElement(r)?.line);
        return showToast(both ? "Essas retas não são paralelas: meça o ângulo entre elas." : "Esses elementos se cruzam ou se tocam: a distância é zero.", "info");
      }
      s.anglePick = null;
      s.picked = null;
      this.keep();
      // Pedir de novo não empilha cotas iguais
      s.constraints = s.constraints.filter((o) => !(o.type === "gap" && refs.every((r) => o.refs.some((x) => same(x, r)))));
      c.dim = { off: round(30 * this.pixelSize()) };
      s.constraints.push(c);
      this.renderSketchBar();
      this.drawSketch();
      this.editCota(s.constraints.length - 1, e.clientX, e.clientY);
    },

    // Valor digitado: o contorno do segundo elemento anda até a distância pedida; o primeiro fica parado
    moveToGap(c, value) {
      const s = this.sketch;
      const g = this.gapShape(c);
      if (!g || !(value > 0)) return;
      const i = g.moving.loop;
      if (i === g.fixed.loop) return showToast("Os dois são do mesmo contorno: mova um lado para mudar a distância.", "info");
      const loops = clone(s.loops);
      const d = g.push, k = value / Math.hypot(...d) - 1;
      const word = loops[i].word;
      if (word && loops[g.fixed.loop].word?.id === word.id) return showToast("Os dois são do mesmo texto.", "info");
      loops.forEach((l, n) => { if (n === i || (word && l.word?.id === word.id)) loops[n] = this.shiftLoop(l, d[0] * k, d[1] * k); });
      const pinned = ROUND_LOOPS.includes(loops[i].type) ? `o${i}` : `p${i}_0`;
      if (this.commit(loops, s.constraints, { pinned, loose: true })) {
        const got = this.gapShape(c);
        if (!got || Math.abs(dist(got.a, got.b) - value) > 0.05) {
          [s.loops, s.constraints] = JSON.parse(s.history.pop());
          showToast("Outras restrições não deixam chegar a essa distância.", "warning");
        }
      }
      this.renderSketchBar();
      this.drawSketch();
    },

    // Que medida este elemento aceita: lado → comprimento, círculo → raio, arco → profundidade
    measureType(ref) {
      const loop = this.sketch.loops[ref?.loop];
      if (!loop) return null;
      if (loop.type === "circle") return "radius";
      if (ref.segment === undefined) return null;
      if (loop.type === "path" && loop.segments[ref.segment].pts) return null;
      return loop.type === "path" && loop.segments[ref.segment].via ? "depth" : "length";
    },

    constraintOf(ref, type) {
      return this.sketch.constraints.findIndex((c) => c.type === type && c.refs[0].loop === ref.loop && c.refs[0].segment === (type === "radius" ? undefined : ref.segment));
    },

    // Elipse: uma cota por eixo, de raio ou (Shift) de diâmetro; Ctrl e Alt medem o ângulo do primeiro eixo
    openEllipseMenu(ref, x, y) {
      const s = this.sketch;
      s.anglePick = null;
      s.picked = ref;
      s.extra = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
      const found = (dim) => s.constraints.findIndex((c) => c.type === dim && c.refs[0].loop === ref.loop);
      const has = RADII.map((dim) => s.constraints[found(dim)]);
      const items = [
        ...RADII.map((dim, k) => (has[k]
          ? [`undim-${dim}`, `Apagar cota do ${has[k].diameter ? "diâmetro" : "raio"} ${k + 1}`, "M4 6v12M20 6v12M9 9l6 6M15 9l-6 6"]
          : [`dim-${dim}`, `Cotar raio ${k + 1}`, DIM])),
        ["gap", "Cotar distância até…", GAP],
        ["erase", "Apagar", TRASH],
      ];
      const angles = { Control: ["dimaxis", "Cotar ângulo com os eixos X e Y", ANGLE_AXES], Alt: ["dimpick", "Cotar ângulo com uma reta", ANGLE_PICK] };
      items.variants = Object.fromEntries(RADII.map((dim, k) => [items[k][0], {
        // Shift troca entre raio e diâmetro: com a cota de diâmetro já posta, oferece a de raio
        Shift: has[k]?.diameter ? [`dim-${dim}`, `Cotar raio ${k + 1}`, DIM] : [`dia-${dim}`, `Cotar diâmetro ${k + 1}`, DIAMETER],
        ...angles,
      }]));
      this.openRadial(x, y, items, (id) => {
        if (this.sketch !== s) return;
        s.picked = ref;
        if (id === "erase") return this.eraseSketchPick();
        if (id === "gap") return this.startGapPick(ref);
        if (id === "dimpick") return this.startAnglePick(ref);
        if (id === "dimaxis") return this.addAngles(ref, true);
        const [action, dim] = id.split("-");
        if (action === "undim") return this.removeConstraint(found(dim));
        this.addRadiusCota(ref, dim, x, y, action === "dia");
      }, null);
    },

    addRadiusCota(ref, dim, x, y, diameter) {
      const s = this.sketch;
      const loop = s.loops[ref.loop];
      this.keep();
      // Começa fora da elipse: o primeiro raio embaixo, o segundo à esquerda
      const off = (dim === "rx" ? -1 : 1) * (loop[dim === "rx" ? "ry" : "rx"] + 30 * this.pixelSize());
      // Trocar de raio para diâmetro (ou o contrário) substitui a cota do eixo, no mesmo lugar
      const old = s.constraints.findIndex((c) => c.type === dim && c.refs[0].loop === ref.loop);
      const place = old >= 0 ? s.constraints.splice(old, 1)[0].dim : { off: round(off) };
      s.constraints.push({ type: dim, refs: [{ loop: ref.loop }], dim: place, ...(diameter && { diameter: true }) });
      this.renderSketchBar();
      this.drawSketch();
      this.editCota(s.constraints.length - 1, x, y);
    },

    openSketchElementMenu(ref, x, y) {
      const s = this.sketch;
      if (s.loops[ref.loop]?.word) return this.openTextMenu(ref, x, y);
      if (s.loops[ref.loop]?.type === "ellipse") return this.openEllipseMenu(ref, x, y);
      const type = this.measureType(ref);
      // Spline não tem cota: o menu dela só apaga
      if (s.loops[ref.loop]?.segments?.[ref.segment]?.pts) {
        s.picked = ref;
        s.extra = null;
        s.multi = [];
        this.renderSketchBar();
        this.drawSketch();
        return this.openRadial(x, y, [["gap", "Cotar distância até…", GAP], ["erase", "Apagar", TRASH]], (id) => {
          if (this.sketch !== s) return;
          s.picked = ref;
          if (id === "gap") return this.startGapPick(ref);
          this.eraseSketchPick();
        }, null);
      }
      if (!type) return this.openSketchMenu(x, y);
      s.anglePick = null;
      s.picked = ref;
      s.extra = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
      const index = this.constraintOf(ref, type);
      const dimmed = index >= 0 && !!s.constraints[index].dim;
      const items = [
        ["fix", `${index >= 0 ? "Soltar" : "Fixar"} ${NAMES[type]}`, index >= 0 ? UNLOCK : LOCK],
        dimmed ? ["undim", "Apagar cota", "M4 6v12M20 6v12M9 9l6 6M15 9l-6 6"] : ["dim", `Cotar ${NAMES[type]}`, DIM],
        ...(type === "length" ? [["horizontal", "Horizontal", "M3 12h18M3 8v8M21 8v8"], ["vertical", "Vertical", "M12 3v18M8 3h8M8 21h8"]] : []),
        ["gap", "Cotar distância até…", GAP],
        ["erase", "Apagar", TRASH],
      ];
      // Numa reta, Shift e Ctrl trocam a cota de comprimento pelas de ângulo
      if (type === "length") {
        const angles = { Shift: ["dimaxis", "Cotar ângulo com os eixos X e Y", ANGLE_AXES], Control: ["dimlinks", "Cotar ângulo com as retas ligadas", ANGLE_LINKS], Alt: ["dimpick", "Cotar ângulo com outra reta", ANGLE_PICK] };
        items.variants = { dim: angles, undim: angles };
      }
      this.openRadial(x, y, items, (id) => {
        if (this.sketch !== s) return;
        s.picked = ref;
        if (id === "gap") return this.startGapPick(ref);
        if (id === "dimpick") return this.startAnglePick(ref);
        if (id === "dimaxis" || id === "dimlinks") return this.addAngles(ref, id === "dimaxis");
        if (id === "erase") return this.eraseSketchPick();
        if (id === "horizontal" || id === "vertical") return this.addConstraint(id);
        if (id === "fix" && index >= 0) return this.removeConstraint(index);
        if (id === "undim") return this.removeConstraint(index);
        if (id === "fix") return this.addConstraint(type);
        this.addCota(ref, type, x, y);
      }, index >= 0 ? "fix" : null);
    },

    // Milímetros por pixel no plano do esboço, para a cota nascer a uma distância boa de ver
    pixelSize() {
      const s = this.sketch;
      const a = this.view.planeScreen(s.plane, [0, 0]), b = this.view.planeScreen(s.plane, [10, 0]), c = this.view.planeScreen(s.plane, [0, 10]);
      return 10 / (Math.max(dist(a, b), dist(a, c)) || 1);
    },

    addCota(ref, type, x, y) {
      const s = this.sketch;
      s.picked = ref;
      s.extra = null;
      if (this.constraintOf(ref, type) < 0) {
        this.addConstraint(type);
      } else this.keep();
      const index = this.constraintOf(ref, type);
      if (index < 0) return;
      const c = s.constraints[index];
      const px = this.pixelSize();
      const g = this.cotaShape(c);
      if (type === "length") {
        // Para fora do contorno
        const points = this.outline(s.loops[ref.loop]);
        const center = points.reduce((sum, p) => add(sum, p, 1 / points.length), [0, 0]);
        c.dim = { off: round(48 * px * (dot(sub(mid(g.a, g.b), center), g.n) < 0 ? -1 : 1)) };
      } else if (type === "depth") c.dim = { off: round(dist(g.a, g.b) / 2 + 30 * px) };
      else c.dim = { angle: 45, off: round(g.r + 30 * px) };
      this.renderSketchBar();
      this.drawSketch();
      this.editCota(index, x, y);
    },

    // Retas do esboço que tocam uma das pontas deste lado
    linkedLines(ref) {
      const [a, b] = this.endsOf(ref);
      return this.sketch.loops.flatMap((loop, i) => (loop.type === "circle" || loop.type === "ellipse" ? []
        : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: i, segment }))))
        .filter((other) => (other.loop !== ref.loop || other.segment !== ref.segment) && this.measureType(other) === "length")
        .filter((other) => this.endsOf(other).some((p) => dist(p, a) < 0.01 || dist(p, b) < 0.01));
    },

    endsOf(ref) {
      // Na elipse, os ângulos são os do primeiro eixo
      const loop = this.sketch.loops[ref.loop];
      if (loop.type === "ellipse") return [[loop.cx, loop.cy], axisEnd(loop, "rx")];
      const line = this.sideOf(ref);
      return [line[0], line.at(-1)];
    },

    // Ângulo com uma reta escolhida a dedo: o próximo clique diz qual (Esc desiste)
    startAnglePick(ref) {
      this.setSketchTool("select");
      const s = this.sketch;
      s.picked = ref;
      s.anglePick = { ref: { ...ref }, loops: JSON.stringify(s.loops) };
      this.renderSketchBar();
      this.drawSketch();
      showToast("Clique na outra reta para medir o ângulo (Esc desiste).", "info");
    },

    pickAngleLine(e) {
      const s = this.sketch;
      if (s.anglePick.gap) return this.pickGap(e);
      const { ref, loops } = s.anglePick;
      const found = this.pickSketch(e);
      // Clique no vazio desiste; o desenho ter mudado também
      if (!found || loops !== JSON.stringify(s.loops)) {
        s.anglePick = null;
        return;
      }
      if (found.point !== undefined || this.measureType(found) !== "length" || (found.loop === ref.loop && found.segment === ref.segment)) {
        return showToast("Escolha outra reta.", "info");
      }
      const other = { loop: found.loop, segment: found.segment };
      if (!this.angleShape({ type: "angle", refs: [ref, other], free: true })) return showToast("Essas retas são paralelas: o ângulo entre elas é 0°.", "info");
      s.anglePick = null;
      s.picked = null;
      this.addAngles(ref, false, other);
    },

    addAngles(ref, axes, other) {
      const s = this.sketch;
      const links = other ? [other] : axes ? [] : this.linkedLines(ref);
      if (!axes && !links.length) return showToast("Nenhuma outra reta está ligada às pontas desta.", "info");
      this.keep();
      // Um retângulo vira contorno de quatro lados, como nas outras restrições
      for (const i of new Set([ref, ...links].map((r) => r.loop))) {
        const loop = s.loops[i];
        if (loop.type !== "rect") continue;
        const { x, y, w, h } = loop;
        s.loops[i] = { type: "path", start: [x, y], segments: [[x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((to) => ({ to: to.map(round) })) };
        s.constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((t, segment) => ({ type: t, refs: [{ loop: i, segment }] })));
      }
      const same = (a, b) => a?.loop === b?.loop && a?.segment === b?.segment;
      const wanted = axes ? ["x", "y"].map((axis) => ({ type: "angle", refs: [{ ...ref }], axis }))
        : links.map((to) => ({ type: "angle", refs: [{ ...ref }, to], ...(other && { free: true }) }));
      // Pedir de novo não empilha cotas iguais
      s.constraints = s.constraints.filter((c) => !(c.type === "angle" && wanted.some((w) => same(w.refs[0], c.refs[0]) && same(w.refs[1], c.refs[1]) && w.axis === c.axis)));
      const px = this.pixelSize();
      // Arcos no mesmo vértice ficam um por fora do outro (os dois dos eixos se completam: mesmo raio)
      for (const c of wanted) {
        const g = this.angleShape(c);
        if (!g) continue;
        const rings = s.constraints.filter((o) => o.type === "angle" && o.axis !== "y" && dist(this.angleShape(o)?.vertex || [Infinity, 0], g.vertex) < 0.01).length;
        c.dim = { off: round((34 + 24 * (c.axis === "y" ? rings - 1 : rings)) * px) };
        s.constraints.push(c);
      }
      this.renderSketchBar();
      this.drawSketch();
    },

    // Vértice, o raio deste lado (u) e o raio de referência (v)
    angleShape(c) {
      const [ref, other] = c.refs;
      if (!this.sideOf(ref) || (other && !this.sideOf(other))) return null;
      const [a, b] = this.endsOf(ref);
      if (!other) {
        const u = sub(b, a);
        return { vertex: a, far: b, moving: 1, u, v: c.axis === "x" ? [u[0] < 0 ? -1 : 1, 0] : [0, u[1] < 0 ? -1 : 1] };
      }
      const [p, q] = this.endsOf(other);
      for (const [vertex, far, moving] of [[a, b, 1], [b, a, 0]]) {
        for (const [near, end] of [[p, q], [q, p]]) {
          if (dist(vertex, near) < 0.01) return { vertex, far, moving, u: sub(far, vertex), v: sub(end, vertex) };
        }
      }
      // Ligadas: separadas, a cota some até voltarem a se tocar. Escolhidas a dedo: mede onde os prolongamentos se cruzam
      if (!c.free) return null;
      const d1 = sub(b, a), d2 = sub(q, p);
      const cross = d1[0] * d2[1] - d1[1] * d2[0];
      if (Math.abs(cross) < 1e-6 * Math.hypot(...d1) * Math.hypot(...d2)) return null;
      const vertex = add(a, d1, ((p[0] - a[0]) * d2[1] - (p[1] - a[1]) * d2[0]) / cross);
      let moving = dist(vertex, b) >= dist(vertex, a) ? 1 : 0;
      let far = moving ? b : a;
      const end = dist(vertex, q) >= dist(vertex, p) ? q : p;
      // Cruzamento no meio de uma das retas: os dois lados servem, então vale o ângulo agudo
      const within = (m, n) => dot(sub(m, vertex), sub(n, vertex)) < -1e-6;
      let v = sub(end, vertex);
      if ((within(a, b) || within(p, q)) && dot(sub(far, vertex), sub(end, vertex)) < 0) {
        if (within(a, b)) { moving = 1 - moving; far = moving ? b : a; }
        else v = sub(vertex, end);
      }
      // Prolongamentos tracejados, só quando o cruzamento cai fora da reta
      const ext = [[a, b], [p, q]].filter(([m, n]) => dist(vertex, m) + dist(vertex, n) > dist(m, n) + 0.01)
        .map(([m, n]) => [vertex, dist(vertex, m) < dist(vertex, n) ? m : n]);
      return { vertex, far, moving, ext, u: sub(far, vertex), v };
    },

    // Ângulo com sinal de v até u
    angleSweep(g) {
      return Math.atan2(g.v[0] * g.u[1] - g.v[1] * g.u[0], dot(g.v, g.u));
    },

    // Geometria de referência da cota, em milímetros no plano
    cotaShape(c) {
      if (c.type === "angle") return this.angleShape(c);
      if (c.type === "gap") return this.gapShape(c);
      const s = this.sketch;
      const ref = c.refs[0];
      const loop = s.loops[ref.loop];
      if (!loop) return null;
      if (RADII.includes(c.type)) {
        if (loop.type !== "ellipse") return null;
        const center = [loop.cx, loop.cy], b = axisEnd(loop, c.type), t = unit(sub(b, center));
        // Diâmetro: de uma ponta do eixo à outra
        const a = c.diameter ? sub(add(center, center), b) : center;
        return { a, b, t, n: [-t[1], t[0]] };
      }
      if (c.type === "radius") {
        if (loop.type === "circle") return { center: [loop.cx, loop.cy], r: loop.r, full: true };
        const line = this.sideOf(ref);
        if (!line) return null;
        const [p, q, t] = [line[0], line[16], line[32]];
        const d = 2 * (p[0] * (q[1] - t[1]) + q[0] * (t[1] - p[1]) + t[0] * (p[1] - q[1]));
        const sq = [p, q, t].map((v) => dot(v, v));
        const center = [(sq[0] * (q[1] - t[1]) + sq[1] * (t[1] - p[1]) + sq[2] * (p[1] - q[1])) / d, (sq[0] * (t[0] - q[0]) + sq[1] * (p[0] - t[0]) + sq[2] * (q[0] - p[0])) / d];
        return { center, r: dist(center, p) };
      }
      const line = this.sideOf(ref);
      if (!line) return null;
      const a = line[0], b = line.at(-1), t = unit(sub(b, a));
      return { a, b, t, n: [-t[1], t[0]], top: c.type === "depth" ? line[16] : null };
    },

    cotaValue(c) {
      const g = this.cotaShape(c);
      if (c.type === "angle") return Math.abs(degrees(this.angleSweep(g)));
      if (c.type === "radius") return g.full ? g.r * 2 : g.r;
      return c.type === "depth" ? dist(mid(g.a, g.b), g.top) : dist(g.a, g.b);
    },

    // Esboços salvos com cotas que devem aparecer na mesa de trabalho
    hasCotas(f) {
      return f.type === "sketch" && !!f.params.constraints?.some((c) => c.dim);
    },

    // Cotas dos esboços salvos, por cima da cena (só leitura; durante um esboço fica vazio)
    drawSceneCotas() {
      let layer = this.view.el.querySelector(".m3d-scene-cotas");
      const shown = this.sketch ? [] : this.model.features.filter((f) => this.hasCotas(f) && !f.hideCotas && this.isShown(f));
      if (!shown.length) return layer?.remove();
      if (!layer) {
        layer = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        layer.setAttribute("class", "m3d-sketch m3d-scene-cotas");
        this.view.el.appendChild(layer);
      }
      const r = layer.getBoundingClientRect();
      let out = "";
      // As funções de cota leem this.sketch: ele recebe cada esboço salvo só enquanto é desenhado
      try {
        for (const f of shown) {
          const plane = { position: f.position, rotation: f.rotation };
          this.sketch = { loops: f.params.loops, constraints: f.params.constraints, plane };
          out += this.drawCotas((p) => { const q = this.view.planeScreen(plane, p); return `${(q[0] - r.left).toFixed(1)},${(q[1] - r.top).toFixed(1)}`; });
        }
      } finally {
        this.sketch = null;
      }
      layer.innerHTML = out;
    },

    drawCotas(at) {
      const s = this.sketch;
      const screen = (p) => at(p).split(",").map(Number);
      const line = (a, b, cls = "dim") => `<polyline class="${cls}" points="${at(a)} ${at(b)}"/>`;
      const arrow = (tip, from) => {
        const p = screen(tip), u = unit(sub(screen(from), p)), side = [-u[1], u[0]];
        return `<polygon class="dim-arrow" points="${[p, add(add(p, u, 8), side, 3), add(add(p, u, 8), side, -3)].join(" ")}"/>`;
      };
      const label = (p, value, index) => {
        const [x, y] = screen(p);
        return `<text class="cota" data-cota="${index}" text-anchor="middle" dominant-baseline="central" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${value}${s.constraints[index].type === "angle" ? "°" : " mm"}</text>`;
      };
      return s.constraints.map((c, i) => {
        if (!c.dim) return "";
        const g = this.cotaShape(c);
        if (!g) return "";
        if (c.type === "angle") {
          const from = Math.atan2(g.v[1], g.v[0]), sweep = this.angleSweep(g), r = c.dim.off;
          const on = (t, radius) => add(g.vertex, [Math.cos(from + sweep * t), Math.sin(from + sweep * t)], radius);
          const arc = Array.from({ length: 25 }, (_, k) => at(on(k / 24, r))).join(" ");
          const ref = c.axis ? line(g.vertex, on(0, r * 1.3), "dim chord") : "";
          const ext = (g.ext || []).map(([m, n]) => line(m, n, "dim chord")).join("");
          return `${ref}${ext}<polyline class="dim" points="${arc}"/>` + label(on(0.5, r + 16 * this.pixelSize()), text(Math.round(this.cotaValue(c) * 10) / 10), i);
        }
        if (c.type === "radius") {
          const u = [Math.cos((c.dim.angle * Math.PI) / 180), Math.sin((c.dim.angle * Math.PI) / 180)];
          const end = add(g.center, u, g.r), start = g.full ? add(g.center, u, -g.r) : g.center, tag = add(g.center, u, c.dim.off);
          return line(start, c.dim.off > g.r ? tag : end) + arrow(end, start) + (g.full ? arrow(start, end) : "") + label(tag, `${g.full ? "⌀" : "R"} ${text(this.cotaValue(c))}`, i);
        }
        // Comprimento: paralela ao lado. Profundidade: do meio da corda ao meio do arco, deslocada para o lado
        const [from, to, shift] = c.type === "depth" ? [mid(g.a, g.b), g.top, g.t] : [g.a, g.b, g.n];
        const a = add(from, shift, c.dim.off), b = add(to, shift, c.dim.off);
        return (g.ext ? line(...g.ext, "dim chord") : "") + (c.type === "depth" ? line(g.a, g.b, "dim chord") : "") + line(from, a, "dim ext") + line(to, b, "dim ext")
          + line(a, b) + arrow(a, b) + arrow(b, a) + label(mid(a, b), text(this.cotaValue(c)), i);
      }).join("");
    },

    // Novo valor digitado: a geometria muda para obedecer
    setCotaValue(index, value) {
      const s = this.sketch;
      const loops = clone(s.loops), constraints = clone(s.constraints);
      const c = constraints[index];
      if (c?.type === "angle") return this.turnToAngle(c, value);
      if (c?.type === "gap") return this.moveToGap(c, value);
      if (!c || !(value > 0)) return;
      // A elipse não passa pelo solucionador: o raio digitado vale direto
      if (RADII.includes(c.type)) {
        loops[c.refs[0].loop][c.type] = round(c.diameter ? value / 2 : value);
        this.commit(loops, constraints);
        this.renderSketchBar();
        return this.drawSketch();
      }
      const ref = c.refs[0], g = this.cotaShape(c);
      c.value = round(c.type === "radius" && g.full ? value / 2 : value);
      let pinned;
      if (c.type === "length") pinned = `p${ref.loop}_${ref.segment}`;
      else if (c.type === "radius" && g.full) { pinned = `o${ref.loop}`; loops[ref.loop].r = c.value; }
      else if (c.type === "depth") {
        // As pontas ficam onde estão; só a barriga do arco muda
        const loop = loops[ref.loop], count = loop.segments.length + (loop.open ? 1 : 0);
        pinned = [`p${ref.loop}_${ref.segment}`, `p${ref.loop}_${(ref.segment + 1) % count}`];
        loop.segments[ref.segment].via = add(mid(g.a, g.b), unit(sub(g.top, mid(g.a, g.b))), c.value).map(round);
      }
      this.commit(loops, constraints, { pinned, loose: true });
      this.renderSketchBar();
      this.drawSketch();
    },

    // Gira o lado em torno do vértice até o ângulo digitado, sem mudar o comprimento
    turnToAngle(c, value) {
      const s = this.sketch;
      const g = this.angleShape(c);
      if (!g || !(value >= 0 && value <= 180)) return;
      const sweep = this.angleSweep(g);
      const turn = ((sweep < 0 ? -1 : 1) * value * Math.PI) / 180 - sweep;
      const ends = this.endsOf(c.refs[0]);
      const pivot = ends[1 - g.moving], arm = sub(ends[g.moving], pivot);
      const next = [round(pivot[0] + arm[0] * Math.cos(turn) - arm[1] * Math.sin(turn)), round(pivot[1] + arm[0] * Math.sin(turn) + arm[1] * Math.cos(turn))];
      const loops = clone(s.loops);
      const { loop: i, segment } = c.refs[0];
      if (loops[i].type === "ellipse") {
        loops[i].angle = round(loops[i].angle + degrees(turn));
        this.commit(loops, s.constraints);
        this.renderSketchBar();
        return this.drawSketch();
      }
      const loop = loops[i], count = loop.segments.length + (loop.open ? 1 : 0);
      const node = (segment + g.moving) % count;
      if (node) loop.segments[node - 1].to = next;
      else { loop.start = next; if (!loop.open) loop.segments.at(-1).to = next; }
      // Só o vértice fica preso: assim as restrições do lado ainda valem na outra ponta
      const pinned = `p${i}_${(segment + 1 - g.moving) % count}`;
      if (this.commit(loops, s.constraints, { pinned, loose: true })) {
        const got = Math.abs(degrees(this.angleSweep(this.angleShape(c) || g)));
        // Sem vértice comum, o cruzamento muda de lugar e o mesmo giro pode ser lido pelo suplemento
        if (Math.abs(got - value) > 0.05 && !(c.free && Math.abs(180 - got - value) <= 0.05)) {
          // Não deu: o desenho volta como estava, em vez de ficar com o lado encurtado
          [s.loops, s.constraints] = JSON.parse(s.history.pop());
          showToast("Outras restrições deste lado não deixam chegar a esse ângulo.", "warning");
        }
      }
      this.renderSketchBar();
      this.drawSketch();
    },

    editCota(index, x, y) {
      const s = this.sketch;
      const c = s.constraints[index];
      this.view.el.querySelector(".m3d-len-input")?.remove();
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.className = "m3d-field m3d-len-input";
      input.setAttribute("aria-label", c.type === "angle" ? "Ângulo em graus" : "Valor da cota em mm");
      input.value = text(this.cotaValue(c));
      const r = this.view.el.getBoundingClientRect();
      input.style.left = `${x - r.left}px`;
      input.style.top = `${y - r.top}px`;
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        const value = parseFloat(input.value.replace(",", "."));
        input.remove();
        if (apply && this.sketch === s && s.constraints[index] === c && input.value !== input.defaultValue) this.setCotaValue(index, value);
      };
      input.defaultValue = input.value;
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      });
      input.addEventListener("blur", () => finish(true));
      this.view.el.appendChild(input);
      requestAnimationFrame(() => { input.focus(); input.select(); });
    },

    // Arrastar o texto reposiciona a cota; clicar sem arrastar edita o valor; botão direito apaga
    bindCotas(layer) {
      layer.addEventListener("contextmenu", (e) => {
        const tag = e.target.closest(".cota");
        if (!tag) return;
        e.preventDefault();
        e.stopPropagation();
        const index = Number(tag.dataset.cota);
        this.openRadial(e.clientX, e.clientY, [["edit", "Editar valor", DIM], ["undim", "Apagar cota", TRASH]],
          (id) => (id === "edit" ? this.editCota(index, e.clientX, e.clientY) : this.removeConstraint(index)));
      });
      layer.addEventListener("pointerdown", (e) => {
        const tag = e.target.closest(".cota");
        if (!tag || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const s = this.sketch, index = Number(tag.dataset.cota), c = s.constraints[index];
        const start = { x: e.clientX, y: e.clientY };
        let moved = false;
        const release = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
        };
        // Segurando a cota com o esquerdo, o botão direito a apaga
        const erase = () => {
          release();
          if (this.sketch !== s || s.constraints[index] !== c) return;
          // O menu de contexto que vem depois desse clique não deve abrir nada
          const swallow = new AbortController();
          window.addEventListener("contextmenu", (ev) => { ev.preventDefault(); ev.stopImmediatePropagation(); swallow.abort(); }, { capture: true, signal: swallow.signal });
          window.addEventListener("pointerup", () => setTimeout(() => swallow.abort(), 100), { once: true, signal: swallow.signal });
          if (!moved) this.keep(); // arrastando, o estado anterior já foi guardado
          s.constraints.splice(index, 1);
          this.renderSketchBar();
          this.drawSketch();
        };
        const move = (ev) => {
          // Um segundo botão apertado chega como movimento, não como outro pointerdown
          if (ev.buttons & 2) return erase();
          if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
          if (!moved) { this.keep(); moved = true; }
          const p = this.view.planeLocal(s.plane, ev.clientX, ev.clientY);
          if (!p || this.sketch !== s) return;
          const g = this.cotaShape(c);
          if (c.type === "angle") c.dim = { off: round(Math.max(dist(p, g.vertex), 8 * this.pixelSize())) };
          else if (c.type === "radius") {
            const d = sub(p, g.center);
            c.dim = { angle: round((Math.atan2(d[1], d[0]) * 180) / Math.PI), off: round(Math.hypot(...d)) };
          } else c.dim = { off: round(dot(sub(p, mid(g.a, g.b)), c.type === "depth" ? g.t : g.n)) };
          this.drawSketch();
        };
        const up = (ev) => {
          release();
          if (!moved && this.sketch === s) this.editCota(index, ev.clientX, ev.clientY);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
    },
  });
})();
