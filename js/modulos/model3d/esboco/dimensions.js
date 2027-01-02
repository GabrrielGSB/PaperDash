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

  /* ---------------- fórmulas ---------------- */
  // Contas com + - * / ^, parênteses, parâmetros e funções (ângulos em graus; ";" separa argumentos)
  const FUNCTIONS = {
    sqrt: Math.sqrt, abs: Math.abs, round: Math.round, min: Math.min, max: Math.max,
    sin: (a) => Math.sin((a * Math.PI) / 180), cos: (a) => Math.cos((a * Math.PI) / 180), tan: (a) => Math.tan((a * Math.PI) / 180),
  };
  const NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;
  const NUMBER = /^\s*\d+([.,]\d+)?\s*$/;

  function evaluate(source, lookup) {
    const tokens = String(source).match(/\d+(?:[.,]\d+)?|[\p{L}_][\p{L}\p{N}_]*|\S/gu) || [];
    let at = 0;
    const eat = (t) => tokens[at] === t && ++at > 0;
    const expect = (t) => { if (!eat(t)) throw new Error(`Falta "${t}" na fórmula.`); };
    const sum = () => {
      let value = product();
      for (;;) {
        if (eat("+")) value += product();
        else if (eat("-")) value -= product();
        else return value;
      }
    };
    const product = () => {
      let value = sign();
      for (;;) {
        if (eat("*")) value *= sign();
        else if (eat("/")) value /= sign();
        else return value;
      }
    };
    const sign = () => (eat("-") ? -sign() : eat("+") ? sign() : power());
    const power = () => { const value = atom(); return eat("^") ? value ** sign() : value; };
    const atom = () => {
      const t = tokens[at++];
      if (t === undefined) throw new Error("A fórmula está incompleta.");
      if (t === "(") { const value = sum(); expect(")"); return value; }
      if (/^\d/.test(t)) return Number(t.replace(",", "."));
      if (!NAME.test(t)) throw new Error(`Não entendi "${t}" na fórmula.`);
      if (eat("(")) {
        if (!Object.hasOwn(FUNCTIONS, t)) throw new Error(`Função desconhecida: ${t}.`);
        const args = [sum()];
        while (eat(";")) args.push(sum());
        expect(")");
        return FUNCTIONS[t](...args);
      }
      return t === "pi" ? Math.PI : lookup(t);
    };
    const value = sum();
    if (at < tokens.length) throw new Error(`Não entendi "${tokens[at]}" na fórmula.`);
    if (!Number.isFinite(value)) throw new Error("A fórmula não dá um número.");
    return value;
  }

  const NAMES = { length: "comprimento", radius: "diâmetro", depth: "profundidade" };
  const LOCK = "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z";
  const UNLOCK = "M7 11V7a5 5 0 0 1 9.900-1M5 11h14v10H5z";
  const DIM = "M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3";
  const TRASH = "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13";
  const PIN = "M12 10v10M6 20h12M12 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6";
  const DIVIDE = "M3 17C7 9 17 9 21 17M6.6 12.2a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0zM10.6 11a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0zM14.6 12.2a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0z";
  const LINE_KINDS = {
    normal: ["type-normal", "Trocar para linha normal", "M6.800 17.200L17.200 6.800M2.500 19a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM16.500 5a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0z"],
    construction: ["type-construction", "Trocar para construção", "M4 20l3-3M10 14l4-4M17 7l3-3"],
    centerline: ["type-centerline", "Trocar para linha de centro", "M3 21l7-7M12 12l.01 0M14 10l7-7"],
  };
  // Restrições entre dois elementos: nome e ícone no menu circular
  const PAIRS = {
    smooth: ["Suavidade (G2)", "M3 18c6 0 4-12 9-12s3 12 9 12"],
    parallel: ["Paralela", "M6 19l6-14M12 19l6-14"],
    perpendicular: ["Perpendicular", "M12 4v15M4 19h16"],
    equal: ["Igual", "M5 9h14M5 15h14"],
    tangent: ["Tangente", "M3 20h18M5 13a7 7 0 1 0 14 0a7 7 0 1 0-14 0z"],
    concentric: ["Concêntrica", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0z"],
    midpoint: ["Ponto médio", "M3 17h18M3 14v6M21 14v6M12 17l-4-9h8z"],
    collinear: ["Colinear", "M2 12h8M14 12h8M2 9v6M22 9v6"],
    symmetric: ["Simétrico", "M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4"],
    coincident: ["Coincidente", "M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0zM3 12h5M16 12h5"],
  };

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
      if (ref.anchor) { const p = this.anchorPoint(ref); return p ? { pts: [p] } : null; }
      if (ref.point !== undefined) { const p = this.pointOfRef(ref); return p ? { pts: [p] } : null; }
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
      const kindChoice = this.lineKindChoice(s.loops[ref.loop]);
      const items = [
        ...RADII.map((dim, k) => (has[k]
          ? [`undim-${dim}`, `Apagar cota do ${has[k].diameter ? "diâmetro" : "raio"} ${k + 1}`, "M4 6v12M20 6v12M9 9l6 6M15 9l-6 6"]
          : [`dim-${dim}`, `Cotar raio ${k + 1}`, DIM])),
        ["gap", "Cotar distância até…", GAP],
        this.anchorItem(ref),
        ["divide", "Dividir com pontos", DIVIDE],
        kindChoice.item,
        ["erase", "Apagar", TRASH],
      ];
      const angles = { Control: ["dimaxis", "Cotar ângulo com os eixos X e Y", ANGLE_AXES], Alt: ["dimpick", "Cotar ângulo com uma reta", ANGLE_PICK] };
      items.variants = {
        ...Object.fromEntries(RADII.map((dim, k) => [items[k][0], {
          // Shift troca entre raio e diâmetro: com a cota de diâmetro já posta, oferece a de raio
          Shift: has[k]?.diameter ? [`dim-${dim}`, `Cotar raio ${k + 1}`, DIM] : [`dia-${dim}`, `Cotar diâmetro ${k + 1}`, DIAMETER],
          ...angles,
        }])),
        [kindChoice.item[0]]: { Shift: kindChoice.shift },
      };
      this.openRadial(x, y, items, (id) => {
        if (this.sketch !== s) return;
        s.picked = ref;
        if (id.startsWith("type-")) return this.setLoopKind(ref, id.slice(5));
        if (id === "divide") return this.startDivide(ref, x, y);
        if (id === "erase") return this.eraseSketchPick();
        if (id === "anchor") return this.toggleFixed(ref);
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

    // "Fixar no lugar" (ou soltar), oferecido no menu de qualquer elemento
    anchorItem(ref) {
      return ["anchor", this.fixedIndex(ref) >= 0 ? "Soltar do lugar" : "Fixar no lugar", PIN];
    },

    toggleFixed(ref) {
      const s = this.sketch;
      const index = this.fixedIndex(ref);
      if (index >= 0) return this.removeConstraint(index);
      s.picked = ref;
      s.extra = null;
      s.multi = [];
      this.addConstraint("fixed");
    },

    // Um ponto pode coincidir com outro ponto, uma reta, um arco ou um círculo (que ainda não o contenha)
    canCoincide(a, b) {
      const [p, other] = a.point !== undefined ? [a, b] : [b, a];
      const loop = this.sketch.loops[other.loop];
      if (p.point === undefined || !loop || this.sketch.loops[p.loop]?.type === "ellipse") return false;
      if (other.point !== undefined) return loop.type !== "ellipse" && !(p.loop === other.loop && p.point === other.point);
      if (loop.type === "ellipse" || loop.word || (other.segment === undefined && loop.type !== "circle") || loop.segments?.[other.segment]?.pts) return false;
      return !this.touches(p, other);
    },

    // Régua: como a linha, marca uma ponta e a outra (com dois cliques ou arrastando), em qualquer lugar.
    // Com as duas pontas sobre ou dentro de elementos a medida vira cota; com uma solta, fica só na tela
    rulerClick(e, moved, press) {
      const s = this.sketch;
      // Ponta da régua: o ponto (já com o ímã) e onde ele se prende no desenho, se ali houver algo
      const end = (event) => {
        const p = this.sketchPoint(event);
        if (!p) return null;
        const ref = this.anchorAt(p);
        const exact = ref?.point !== undefined ? this.pointOfRef(ref) : null;
        return { a: [...(exact || p)], ref };
      };
      if (s.draft?.type !== "ruler") {
        const first = end(moved ? { clientX: press.x, clientY: press.y, shiftKey: e.shiftKey } : e);
        if (!first) return;
        s.measure = null;
        s.draft = { type: "ruler", ...first };
        if (!moved) return this.drawSketch();
      }
      const start = s.draft, last = end(e);
      if (!last || dist(last.a, start.a) < 0.0005) return this.drawSketch();
      s.draft = null;
      if (start.ref && last.ref && this.addRuler(start.ref, last.ref)) return;
      s.measure = [start.a, last.a];
      this.drawSketch();
    },

    // Onde um ponto do plano se prende: numa ponta, canto ou centro; sobre um traço; ou dentro de um contorno
    anchorAt(p) {
      const s = this.sketch;
      const near = 4 * this.pixelSize();
      const count = (loop) => (loop.type === "rect" ? 4 : loop.segments.length);
      for (const [i, loop] of s.loops.entries()) {
        const points = loop.type === "circle" ? ["center"] : loop.type === "ellipse" || loop.word ? []
          : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length + (loop.open ? 1 : 0) }, (_, n) => n);
        const point = points.find((n) => dist(this.pointOfRef({ loop: i, point: n }), p) < near);
        if (point !== undefined) return { loop: i, point };
      }
      // Sobre um traço: o mais perto
      let best = null, range = near;
      const offer = (line, ref) => line.forEach((b, k) => {
        if (!k) return;
        const d = dist(nearest(p, line[k - 1], b), p);
        if (d < range) { range = d; best = { ref, line }; }
      });
      s.loops.forEach((loop, i) => {
        if (loop.type === "circle" || loop.type === "ellipse") return offer(this.outline(loop), { loop: i });
        for (let segment = 0; segment < count(loop); segment++) offer(this.sideOf({ loop: i, segment }), { loop: i, segment });
      });
      if (best) {
        const { ref, line } = best, loop = s.loops[ref.loop];
        if (loop.type === "circle") return { ...ref, anchor: { angle: round(Math.atan2(p[1] - loop.cy, p[0] - loop.cx)) } };
        // Num lado reto a âncora é a fração do caminho, e acompanha o lado exatamente
        if (line.length === 2) {
          const [a, b] = line, v = sub(b, a);
          return { ...ref, anchor: { t: round(dot(sub(p, a), v) / (dot(v, v) || 1)) } };
        }
        return { ...ref, anchor: { frac: this.boxFraction(line, p) } };
      }
      // Dentro de um contorno fechado: vale o menor que o contém
      let inner = null, smallest = Infinity;
      s.loops.forEach((loop, i) => {
        if (loop.open || loop.word) return;
        const line = this.outline(loop);
        let inside = false, area = 0;
        line.forEach((b, k) => {
          const a = line[k ? k - 1 : line.length - 1];
          area += a[0] * b[1] - b[0] * a[1];
          if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
        });
        if (inside && Math.abs(area) < smallest) { smallest = Math.abs(area); inner = { loop: i, anchor: { frac: this.boxFraction(line, p) } }; }
      });
      return inner;
    },

    // Posição de um ponto dentro da caixa de um traço, em frações: acompanha quando ele muda de lugar ou de tamanho
    boxFraction(line, p) {
      return [0, 1].map((k) => {
        const values = line.map((q) => q[k]), low = Math.min(...values), size = Math.max(...values) - low;
        return round(size > 1e-6 ? (p[k] - low) / size : p[k] - low);
      });
    },

    anchorPoint({ loop: i, segment, anchor }) {
      const loop = this.sketch.loops[i];
      if (!loop) return null;
      if (anchor.angle !== undefined && loop.type === "circle") return [loop.cx + loop.r * Math.cos(anchor.angle), loop.cy + loop.r * Math.sin(anchor.angle)];
      const line = segment === undefined ? this.outline(loop) : this.sideOf({ loop: i, segment });
      if (!line) return null;
      if (anchor.t !== undefined) return add(line[0], sub(line.at(-1), line[0]), anchor.t);
      if (!anchor.frac) return null;
      return [0, 1].map((k) => {
        const values = line.map((q) => q[k]), low = Math.min(...values), size = Math.max(...values) - low;
        return low + anchor.frac[k] * (size > 1e-6 ? size : 1);
      });
    },

    // Cota entre duas pontas da régua. Devolve false quando elas caem no mesmo lugar
    addRuler(a, b) {
      const s = this.sketch;
      const refs = [a, b].map((r) => ({ ...r }));
      const c = { type: "gap", refs };
      const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
      if (same(...refs) || !this.gapShape(c)) return false;
      s.picked = s.extra = null;
      s.multi = [];
      this.keep();
      // Medir de novo o mesmo par não empilha cotas
      s.constraints = s.constraints.filter((o) => !(o.type === "gap" && refs.every((r) => o.refs.some((x) => same(x, r)))));
      c.dim = { off: round(30 * this.pixelSize()) };
      s.constraints.push(c);
      this.renderSketchBar();
      this.drawSketch();
      return true;
    },

    // Simetria: dois pontos, retas ou círculos e um eixo. Devolve [a, b, eixo] ou null.
    // Entre três retas o eixo é a linha de centro; sem ela, a última escolhida
    symmetryOf(refs) {
      if (refs.length !== 3) return null;
      const loops = this.sketch.loops;
      const straight = (r) => r.point === undefined && this.measureType(r) === "length";
      const points = refs.filter((r) => r.point !== undefined);
      const circles = refs.filter((r) => r.point === undefined && loops[r.loop]?.type === "circle");
      const lines = refs.filter(straight);
      const pair = points.length === 2 ? points : circles.length === 2 ? circles : null;
      if (pair) {
        const axis = lines[0];
        if (!axis || lines.length !== 1 || pair.some((p) => p.point !== undefined && loops[p.loop].type === "ellipse")) return null;
        return [...pair, axis];
      }
      if (lines.length !== 3) return null;
      const axis = lines.find((r) => loops[r.loop].centerline) || lines[2];
      return [...lines.filter((r) => r !== axis), axis];
    },

    openSymmetryMenu(ref, x, y) {
      const s = this.sketch;
      const same = (a, b) => a.loop === b.loop && a.segment === b.segment && a.point === b.point;
      const chosen = this.selectedSketch();
      if (!chosen.some((r) => same(r, ref)) || !this.symmetryOf(chosen)) return false;
      this.openRadial(x, y, [["symmetric", ...PAIRS.symmetric], ["erase", "Apagar", TRASH]], (id) => {
        if (this.sketch !== s) return;
        if (id === "erase") return this.eraseSketchPick();
        this.addConstraint(id);
      }, null);
      return true;
    },

    // Botão direito num ponto: coincidir com o outro escolhido, ou soltar. False quando não há o que oferecer
    openPointMenu(ref, x, y) {
      const s = this.sketch;
      const same = (a, b) => !!a && !!b && a.loop === b.loop && a.segment === b.segment && a.point === b.point;
      const first = s.picked, second = s.extra;
      const pair = same(first, ref) || same(second, ref) ? [first, second] : null;
      const items = [];
      if (pair?.[0] && pair[1] && this.canCoincide(...pair)) {
        items.push(["coincident", ...PAIRS.coincident]);
        if (pair.some((r) => r.point === undefined && this.measureType(r) === "length")) items.push(["midpoint", ...PAIRS.midpoint]);
      }
      s.constraints.forEach((c, i) => {
        if (PAIRS[c.type] && c.refs.some((r) => same(r, ref))) items.push([`un:${i}`, `Tirar ${PAIRS[c.type][0].toLowerCase()}`, `${PAIRS[c.type][1]}M4 4l16 16`]);
      });
      // Canto de retângulo e centro de círculo, sem mais nada, continuam abrindo o menu do contorno
      if (!items.length && s.loops[ref.loop].type !== "path" && this.fixedIndex(ref) < 0) return false;
      if (s.loops[ref.loop].type !== "ellipse" && !s.loops[ref.loop].word) items.push(this.anchorItem(ref));
      if (!items.length) return false;
      this.openRadial(x, y, items, (id) => {
        if (this.sketch !== s) return;
        if (id === "anchor") return this.toggleFixed(ref);
        if (id.startsWith("un:")) return this.removeConstraint(Number(id.slice(3)));
        [s.picked, s.extra] = pair;
        this.addConstraint(id);
        this.joinEnds();
        this.drawSketch();
      }, null);
      return true;
    },

    openSketchElementMenu(ref, x, y) {
      const s = this.sketch;
      if (s.loops[ref.loop]?.word) return this.openTextMenu(ref, x, y);
      if (s.loops[ref.loop]?.type === "ellipse") return this.openEllipseMenu(ref, x, y);
      const first = s.picked, second = s.extra; // o par escolhido antes do clique
      const type = this.measureType(ref);
      // Spline não tem cota de comprimento: restrições ficam no submenu Restrições
      if (s.loops[ref.loop]?.segments?.[ref.segment]?.pts) {
        const both = first && second && [first, second].some((r) => r.loop === ref.loop && r.segment === ref.segment) ? [first, second] : null;
        s.picked = ref;
        s.extra = null;
        s.multi = [];
        if (both) [s.picked, s.extra] = both;
        this.renderSketchBar();
        this.drawSketch();
        const activeSmooth = s.constraints.flatMap((c, i) => (c.type === "smooth" && c.refs.some((r) => r.loop === ref.loop && r.segment === ref.segment) ? [[`un:${i}`, "Tirar suavidade", `${PAIRS.smooth[1]}M4 4l16 16`]] : []));
        const constraintItems = [
          ...(both && this.canSmooth(...both) ? [["smooth", ...PAIRS.smooth]] : []),
          ...activeSmooth,
          this.anchorItem(ref),
        ];
        const hasConstraint = activeSmooth.length > 0 || this.fixedIndex(ref) >= 0;
        const kindChoice = this.lineKindChoice(s.loops[ref.loop]);
        const splineItems = [["gap", "Cotar distância até…", GAP], ["constraints", "Restrições", LOCK], ["divide", "Dividir com pontos", DIVIDE], kindChoice.item, ["erase", "Apagar", TRASH]];
        splineItems.variants = { [kindChoice.item[0]]: { Shift: kindChoice.shift } };
        const onChoose = (id) => {
          if (this.sketch !== s) return;
          if (id === "constraints") return openConstraints();
          if (id.startsWith("un:")) return this.removeConstraint(Number(id.slice(3)));
          if (id === "smooth") { [s.picked, s.extra] = both; return this.addConstraint(id); }
          if (id === "anchor") return this.toggleFixed(ref);
          s.picked = ref;
          s.extra = null;
          if (id.startsWith("type-")) return this.setLoopKind(ref, id.slice(5));
          if (id === "divide") return this.startDivide(ref, x, y);
          if (id === "gap") return this.startGapPick(ref);
          this.eraseSketchPick();
        };
        const openMain = () => {
          if (both) [s.picked, s.extra] = both;
          this.openRadial(x, y, splineItems, onChoose, hasConstraint ? "constraints" : null);
        };
        const openConstraints = () => this.openRadial(x, y, constraintItems, onChoose, null, false, undefined, { back: openMain });
        return openMain();
      }
      if (!type) return this.openSketchMenu(x, y);
      s.anglePick = null;
      s.picked = ref;
      s.extra = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
      // Segundo elemento escolhido (Shift + clique): o menu oferece as restrições entre os dois
      const same = (a, b) => !!a && !!b && a.loop === b.loop && a.segment === b.segment;
      // Só há par com os dois escolhidos: com um só, `second` é nulo
      const pair = first && second && (same(first, ref) || same(second, ref)) ? [first, second] : null;
      if (pair) [s.picked, s.extra] = pair;
      if (pair) this.drawSketch();
      const index = this.constraintOf(ref, type);
      // Restrições que já prendem este elemento, para o menu poder soltar
      const holds = (c) => c.refs.some((r) => r.loop === ref.loop && (r.point !== undefined ? this.touches(r, ref)
        : r.segment === undefined || ref.segment === undefined || r.segment === ref.segment));
      const held = (kind) => s.constraints.findIndex((c) => c.type === kind && holds(c));
      const dimmed = index >= 0 && !!s.constraints[index].dim;
      const kindChoice = this.lineKindChoice(s.loops[ref.loop]);
      const mainItems = [
        dimmed ? ["undim", "Apagar cota", "M4 6v12M20 6v12M9 9l6 6M15 9l-6 6"] : ["dim", `Cotar ${NAMES[type]}`, DIM],
        ["gap", "Cotar distância até…", GAP],
        ["constraints", "Restrições", LOCK],
        ["divide", "Dividir com pontos", DIVIDE],
        kindChoice.item,
        ["erase", "Apagar", TRASH],
      ];
      const constraintItems = [
        ["fix", `${index >= 0 ? "Soltar" : "Fixar"} ${NAMES[type]}`, index >= 0 ? UNLOCK : LOCK],
        ...(type === "length" ? [["horizontal", `${held("horizontal") >= 0 ? "Soltar " : ""}Horizontal`, "M3 12h18M3 8v8M21 8v8"], ["vertical", `${held("vertical") >= 0 ? "Soltar " : ""}Vertical`, "M12 3v18M8 3h8M8 21h8"]] : []),
        this.anchorItem(ref),
      ];
      if (pair && pair.every((r) => r.point === undefined) && this.canSmooth(...pair) && held("smooth") < 0) constraintItems.push(["smooth", ...PAIRS.smooth]);
      if (pair) {
        const kinds = pair.map((r) => (r.point === undefined ? this.measureType(r) : null));
        const circles = pair.filter((r) => s.loops[r.loop].type === "circle").length;
        const round_ = (k) => k === "radius" || k === "depth";
        const offer = pair.some((r) => r.point !== undefined) ? (!this.canCoincide(...pair) ? [] : kinds.includes("length") ? ["coincident", "midpoint"] : ["coincident"])
          : kinds.every((k) => k === "length") ? ["parallel", "perpendicular", "equal", "collinear"]
          : circles === 2 ? ["tangent", "equal", "concentric"]
          : kinds.every(round_) ? ["concentric"]
          : kinds.includes("length") && kinds.some(round_) ? ["tangent"] : [];
        constraintItems.push(...offer.filter((kind) => kind === "coincident" || kind === "midpoint" || held(kind) < 0).map((kind) => [kind, PAIRS[kind][0], PAIRS[kind][1]]));
      }
      const activePairs = s.constraints.flatMap((c, i) => (PAIRS[c.type] && holds(c) ? [[`un:${i}`, `Tirar ${PAIRS[c.type][0].toLowerCase()}`, `${PAIRS[c.type][1]}M4 4l16 16`]] : []));
      constraintItems.push(...activePairs);
      // Arco: além da profundidade, dá para fixar o raio
      const radius = type === "depth" ? s.constraints.findIndex((c) => c.type === "radius" && c.refs[0].loop === ref.loop && c.refs[0].segment === ref.segment) : -1;
      if (type === "depth") constraintItems.push(["fixr", `${radius >= 0 ? "Soltar" : "Fixar"} raio`, radius >= 0 ? UNLOCK : LOCK]);
      const hasConstraint = index >= 0 || radius >= 0 || this.fixedIndex(ref) >= 0 || (type === "length" && (held("horizontal") >= 0 || held("vertical") >= 0)) || activePairs.length > 0;
      // Numa reta, Shift e Ctrl trocam a cota de comprimento pelas de ângulo
      if (type === "length") {
        const angles = { Shift: ["dimaxis", "Cotar ângulo com os eixos X e Y", ANGLE_AXES], Control: ["dimlinks", "Cotar ângulo com as retas ligadas", ANGLE_LINKS], Alt: ["dimpick", "Cotar ângulo com outra reta", ANGLE_PICK] };
        mainItems.variants = { dim: angles, undim: angles };
      }
      // Num círculo, Shift troca a cota de diâmetro pela de raio (e a de raio, de volta)
      if (s.loops[ref.loop].type === "circle") {
        const asRadius = index >= 0 && s.constraints[index].showRadius;
        const other = asRadius ? ["dimd", "Cotar diâmetro", DIAMETER] : ["dimr", "Cotar raio", DIM];
        mainItems.variants = { [mainItems[0][0]]: { Shift: other } };
      }
      mainItems.variants = { ...(mainItems.variants || {}), [kindChoice.item[0]]: { Shift: kindChoice.shift } };
      const onChoose = (id) => {
        if (this.sketch !== s) return;
        if (id === "constraints") return openConstraints();
        if (id.startsWith("un:")) return this.removeConstraint(Number(id.slice(3)));
        if (PAIRS[id]) {
          [s.picked, s.extra] = pair;
          this.addConstraint(id);
          if (id !== "coincident") return;
          this.joinEnds();
          return this.drawSketch();
        }
        s.picked = ref;
        s.extra = null;
        if (id.startsWith("type-")) return this.setLoopKind(ref, id.slice(5));
        if (id === "divide") return this.startDivide(ref, x, y);
        if (id === "dimr" || id === "dimd") return this.addCota(ref, type, x, y, id === "dimr");
        if (id === "gap") return this.startGapPick(ref);
        if (id === "anchor") return this.toggleFixed(ref);
        if (id === "dimpick") return this.startAnglePick(ref);
        if (id === "dimaxis" || id === "dimlinks") return this.addAngles(ref, id === "dimaxis");
        if (id === "erase") return this.eraseSketchPick();
        if (id === "fixr") return radius >= 0 ? this.removeConstraint(radius) : this.addConstraint("radius");
        if (id === "horizontal" || id === "vertical") return held(id) >= 0 ? this.removeConstraint(held(id)) : this.addConstraint(id);
        if (id === "fix" && index >= 0) return this.removeConstraint(index);
        if (id === "undim") return this.removeConstraint(index);
        if (id === "fix") return this.addConstraint(type);
        this.addCota(ref, type, x, y);
      };
      const openMain = () => {
        if (pair) [s.picked, s.extra] = pair;
        this.openRadial(x, y, mainItems, onChoose, hasConstraint ? "constraints" : null);
      };
      const openConstraints = () => this.openRadial(x, y, constraintItems, onChoose, index >= 0 ? "fix" : null, false, undefined, { back: openMain });
      openMain();
    },

    // Devolve o botão principal e a variante Shift com os outros dois tipos de traço (normal, construção ou linha de centro)
    lineKindChoice(loop) {
      const current = loop?.centerline ? "centerline" : loop?.construction ? "construction" : "normal";
      const [primary, alt] = current === "normal" ? ["construction", "centerline"]
        : current === "construction" ? ["normal", "centerline"]
        : ["normal", "construction"];
      return { item: LINE_KINDS[primary], shift: LINE_KINDS[alt] };
    },

    // Troca o tipo do contorno/traço entre normal, construção e linha de centro (em 1 passo do histórico)
    setLoopKind(ref, kind) {
      const s = this.sketch;
      const loop = s?.loops?.[ref?.loop];
      if (!loop) return;
      const current = loop.centerline ? "centerline" : loop.construction ? "construction" : "normal";
      if (current === kind) return;
      this.keep();
      if (kind === "normal") { delete loop.construction; delete loop.centerline; }
      else if (kind === "construction") { loop.construction = true; delete loop.centerline; }
      else if (kind === "centerline") { loop.construction = true; loop.centerline = true; }
      this.renderSketchBar();
      this.drawSketch();
    },

    // Calcula `count` pontos igualmente espaçados por comprimento real ao longo de reta, arco, spline, círculo ou elipse
    dividePoints(ref, count, includeEnds = false) {
      const s = this.sketch;
      const loop = s?.loops?.[ref?.loop];
      const n = Math.max(1, Math.min(200, Math.floor(Number(count) || 0)));
      if (!loop || !(n >= 1)) return { points: [], closed: false };
      const openFractions = () => (includeEnds
        ? (n === 1 ? [0.5] : Array.from({ length: n }, (_, i) => i / (n - 1)))
        : Array.from({ length: n }, (_, i) => (i + 1) / (n + 1)));
      const sampleByLength = (pts, fracs) => {
        if (pts.length < 2) return [];
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
        const total = cum.at(-1);
        if (!(total > 1e-6)) return [];
        return fracs.map((t) => {
          const target = Math.max(0, Math.min(1, t)) * total;
          let lo = 0, hi = cum.length - 1;
          while (lo + 1 < hi) {
            const m = (lo + hi) >> 1;
            if (cum[m] <= target) lo = m;
            else hi = m;
          }
          const span = cum[hi] - cum[lo] || 1;
          const k = (target - cum[lo]) / span;
          return [round(pts[lo][0] + (pts[hi][0] - pts[lo][0]) * k), round(pts[lo][1] + (pts[hi][1] - pts[lo][1]) * k)];
        });
      };
      if (loop.type === "circle") {
        const points = Array.from({ length: n }, (_, i) => {
          const a = (i / n) * Math.PI * 2;
          return [round(loop.cx + loop.r * Math.cos(a)), round(loop.cy + loop.r * Math.sin(a))];
        });
        return { points, closed: true };
      }
      if (loop.type === "ellipse") {
        const ang = (loop.angle * Math.PI) / 180;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const steps = 512;
        const pts = Array.from({ length: steps + 1 }, (_, i) => {
          const t = (i / steps) * Math.PI * 2;
          const x = loop.rx * Math.cos(t), y = loop.ry * Math.sin(t);
          return [loop.cx + x * ca - y * sa, loop.cy + x * sa + y * ca];
        });
        return { points: sampleByLength(pts, Array.from({ length: n }, (_, i) => i / n)), closed: true };
      }
      const fracs = openFractions();
      if (loop.type === "rect") {
        const corners = [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]];
        const a = corners[ref.segment ?? 0], b = corners[((ref.segment ?? 0) + 1) % 4];
        return { points: fracs.map((t) => [round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t)]), closed: false };
      }
      if (loop.type === "path" && loop.segments?.[ref.segment]) {
        const g = loop.segments[ref.segment];
        const a = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
        const b = g.to;
        if (g.pts && globalThis.splinePoints) {
          return { points: sampleByLength(globalThis.splinePoints(a, g, 256), fracs), closed: false };
        }
        if (g.via) {
          const center = arcCenter(a, g.via, b);
          if (center) {
            const full = Math.PI * 2, mod = (v) => ((v % full) + full) % full;
            const turn = (p) => Math.atan2(p[1] - center[1], p[0] - center[0]);
            const start = turn(a);
            let sweep = mod(turn(b) - start);
            if (mod(turn(g.via) - start) > sweep) sweep -= full;
            const r = dist(center, a);
            return { points: fracs.map((t) => [round(center[0] + r * Math.cos(start + sweep * t)), round(center[1] + r * Math.sin(start + sweep * t))]), closed: false };
          }
        }
        return { points: fracs.map((t) => [round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t)]), closed: false };
      }
      return { points: [], closed: false };
    },

    // Cria todos os pontos igualmente espaçados em um passo só do histórico (Ctrl+Z desfaz tudo junto)
    applyDivide(ref, count, includeEnds = false) {
      const s = this.sketch;
      if (!s) return 0;
      const { points } = this.dividePoints(ref, count, includeEnds);
      if (!points.length) return 0;
      this.keep();
      s.loops = [...s.loops, ...points.map((p) => ({ type: "path", open: true, start: [...p], segments: [] }))];
      if (s.draft?.type === "divide") s.draft = null;
      this.renderSketchBar();
      this.drawSketch();
      return points.length;
    },

    // Caixinha flutuante perto do cursor com prévia ao vivo dos pontos antes de confirmar
    startDivide(ref, x, y) {
      const s = this.sketch;
      if (!s) return;
      this.view.el.querySelector(".m3d-len-input")?.remove();
      this.view.el.querySelector(".m3d-divide-pop")?.remove();
      const initial = this.dividePoints(ref, 3, false);
      if (!initial.points.length) return;
      const pop = document.createElement("div");
      pop.className = "m3d-divide-pop";
      pop.innerHTML = `<label><span>Pontos</span><input class="m3d-field" type="number" min="1" max="200" step="1" value="3" aria-label="Número de pontos"></label>`
        + `${initial.closed ? "" : '<label class="m3d-divide-ends"><input type="checkbox"> Pontas</label>'}`
        + `<button type="button" class="m3d-btn on" data-ok title="Criar pontos (Enter)">✓</button>`
        + `<button type="button" class="m3d-btn" data-no title="Cancelar (Esc)">✕</button>`;
      const r = this.view.el.getBoundingClientRect();
      const left = Math.max(96, Math.min(r.width - 96, x - r.left));
      const top = Math.max(36, Math.min(r.height - 36, y - r.top));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
      const input = pop.querySelector('input[type="number"]');
      const endsBox = pop.querySelector('input[type="checkbox"]');
      const readCount = () => Math.max(1, Math.min(200, Math.floor(Number(input.value) || 0)));
      const preview = () => {
        if (this.sketch !== s) return;
        const n = readCount();
        const { points } = this.dividePoints(ref, n, !!endsBox?.checked);
        s.draft = { type: "divide", points };
        this.drawSketch();
      };
      const close = (apply) => {
        pop.remove();
        if (this.sketch !== s) return;
        if (apply) this.applyDivide(ref, readCount(), !!endsBox?.checked);
        else {
          if (s.draft?.type === "divide") s.draft = null;
          this.drawSketch();
        }
      };
      for (const type of ["pointerdown", "pointerup", "click", "contextmenu"]) pop.addEventListener(type, (e) => e.stopPropagation());
      input.addEventListener("input", preview);
      endsBox?.addEventListener("change", preview);
      pop.addEventListener("wheel", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const delta = (e.deltaY || e.deltaX) < 0 ? 1 : -1;
        input.value = String(Math.max(1, Math.min(200, readCount() + delta)));
        preview();
      }, { passive: false });
      pop.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); close(true); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(false); }
      });
      pop.querySelector("[data-ok]").addEventListener("click", () => close(true));
      pop.querySelector("[data-no]").addEventListener("click", () => close(false));
      this.view.el.appendChild(pop);
      preview();
      requestAnimationFrame(() => { input.focus(); input.select(); });
    },

    // Milímetros por pixel no plano do esboço, para a cota nascer a uma distância boa de ver
    pixelSize() {
      const s = this.sketch;
      const a = this.view.planeScreen(s.plane, [0, 0]), b = this.view.planeScreen(s.plane, [10, 0]), c = this.view.planeScreen(s.plane, [0, 10]);
      return 10 / (Math.max(dist(a, b), dist(a, c)) || 1);
    },

    addCota(ref, type, x, y, asRadius = false) {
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
      else {
        c.dim = c.dim || { angle: 45, off: round(g.r + 30 * px) }; // ao trocar raio/diâmetro, fica no lugar
        if (asRadius) c.showRadius = true;
        else delete c.showRadius;
      }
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
      if (c.type === "radius") return g.full && !c.showRadius ? g.r * 2 : g.r;
      return c.type === "depth" ? dist(mid(g.a, g.b), g.top) : dist(g.a, g.b);
    },

    // Esboços salvos com cotas que devem aparecer na mesa de trabalho
    hasCotas(f) {
      return f.type === "sketch" && !!f.params.constraints?.some((c) => c.dim);
    },

    // Liga/desliga das configurações: só o valor que surge ao selecionar; as cotas criadas continuam
    toggleShowCotas() {
      localStorage.setItem("paperdash-model3d-cotas", this.cotasOn() ? "off" : "on");
      this.root?.querySelector('[data-act="showcotas"]')?.setAttribute("aria-checked", String(this.cotasOn()));
      if (this.sketch) this.drawSketch();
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
          return `${ref}${ext}<polyline class="dim" points="${arc}"/>` + label(on(0.5, r + 16 * this.pixelSize()), (c.expr ? "fx " : "") + text(Math.round(this.cotaValue(c) * 10) / 10), i);
        }
        if (c.type === "radius") {
          const u = [Math.cos((c.dim.angle * Math.PI) / 180), Math.sin((c.dim.angle * Math.PI) / 180)];
          const across = g.full && !c.showRadius; // o diâmetro atravessa o círculo; o raio sai do centro
          const end = add(g.center, u, g.r), start = across ? add(g.center, u, -g.r) : g.center, tag = add(g.center, u, c.dim.off);
          return line(start, c.dim.off > g.r ? tag : end) + arrow(end, start) + (across ? arrow(start, end) : "") + label(tag, `${c.expr ? "fx " : ""}${across ? "⌀" : "R"} ${text(this.cotaValue(c))}`, i);
        }
        // Comprimento: paralela ao lado. Profundidade: do meio da corda ao meio do arco, deslocada para o lado
        const [from, to, shift] = c.type === "depth" ? [mid(g.a, g.b), g.top, g.t] : [g.a, g.b, g.n];
        const a = add(from, shift, c.dim.off), b = add(to, shift, c.dim.off);
        return (g.ext ? line(...g.ext, "dim chord") : "") + (c.type === "depth" ? line(g.a, g.b, "dim chord") : "") + line(from, a, "dim ext") + line(to, b, "dim ext")
          + line(a, b) + arrow(a, b) + arrow(b, a) + label(mid(a, b), (c.expr ? "fx " : "") + text(this.cotaValue(c)), i);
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
      c.value = round(c.type === "radius" && g.full && !c.showRadius ? value / 2 : value);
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

    /* ---------------- parâmetros nomeados ---------------- */
    // Ficam no modelo, para todos os esboços dele
    parameters() {
      return (this.model.variables ||= []);
    },

    // Valor de uma fórmula; `seen` impede um parâmetro de depender de si mesmo
    formulaValue(source, seen = []) {
      const { text, refs } = this.prepareFormula?.(source) || { text: source, refs: [] };
      return evaluate(text, (name) => {
        const reference = /^__ref(\d+)$/.exec(name);
        if (reference) return this.referenceValue(...refs[Number(reference[1])], seen);
        const found = this.parameters().find((v) => v.name === name);
        if (!found) throw new Error(`O parâmetro "${name}" não existe.`);
        if (seen.includes(name)) throw new Error(`"${name}" depende dele mesmo.`);
        return this.formulaValue(found.expr, [...seen, name]);
      });
    },

    // Cria ou troca um parâmetro a partir de "nome = fórmula"; devolve o nome, ou null
    defineParameter(source) {
      const [, name, expr] = String(source).match(/^\s*([^=]+?)\s*=\s*(.+?)\s*$/) || [];
      if (!name || !NAME.test(name) || name === "pi" || Object.hasOwn(FUNCTIONS, name)) {
        showToast("Escreva nome = valor. O nome não tem espaços e não começa com número.", "warning");
        return null;
      }
      try { this.formulaValue(expr, [name]); } catch (e) { showToast(e.message, "warning"); return null; }
      const list = this.parameters();
      const found = list.find((v) => v.name === name);
      if (found) found.expr = expr;
      else list.push({ name, expr });
      this.save();
      this.paramsDirty = true; // as peças são refeitas quando não houver esboço aberto
      this.renderParameters();
      return name;
    },

    setParameter(source) {
      const defined = this.defineParameter(source);
      this.renderParameters(true); // um valor recusado volta ao anterior
      if (!this.sketch) return this.rebuildFromParameters();
      if (defined) this.applyExpressions();
      this.renderSketchBar();
      this.drawSketch();
    },

    deleteParameter(name) {
      const uses = (expr) => String(expr || "").match(/[\p{L}_][\p{L}\p{N}_]*/gu)?.includes(name);
      const inSketches = (list) => list.some((f) => f.params?.constraints?.some((c) => uses(c.expr)) || (f.children && inSketches(f.children)));
      const inMeasures = (list) => list.some((f) => Object.values(f.expr || {}).some(uses) || (f.children && inMeasures(f.children)));
      if (this.parameters().some((v) => uses(v.expr)) || this.sketch?.constraints.some((c) => uses(c.expr)) || inSketches(this.model.features) || inMeasures(this.model.features)) {
        return showToast(`"${name}" é usado numa cota ou em outro parâmetro.`, "warning");
      }
      const moving = this.animations?.().find((a) => a.tracks.some((t) => (t.target.kind === "param" && t.target.name === name) || uses(t.expr) || t.pieces?.some((p) => uses(p.expr))));
      if (moving) return showToast(`"${name}" é usado na animação "${moving.name}".`, "warning");
      const index = this.parameters().findIndex((v) => v.name === name);
      if (index < 0) return;
      // Ctrl+Z traz de volta enquanto a exclusão for a última coisa feita
      (this.deletedParams ||= []).push({ param: this.parameters()[index], index, ...this.undoMark() });
      this.parameters().splice(index, 1);
      this.save();
      this.swallowParameter(name);
    },

    // Linha de um parâmetro na janela aberta, se der para animar
    parameterRow(name) {
      if (!this.paramsWin?.offsetWidth || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
      return this.paramsWin.querySelector(`[data-delparam="${CSS.escape(name)}"]`)?.closest(".m3d-param");
    },

    // Onda colorida que sai do × : a borda da frente é ondulada (duas camadas) e balança enquanto avança
    wipeParameter(row, kind, frames, options) {
      const wave = "M40 0H22C4 8 4 17 22 25S40 42 22 50C4 58 4 67 22 75S40 92 22 100C4 108 4 117 22 125S40 142 22 150H40Z";
      const wipe = document.createElement("span");
      wipe.className = `m3d-param-wipe ${kind}`;
      wipe.setAttribute("aria-hidden", "true");
      wipe.innerHTML = `<svg viewBox="-14 0 54 100" preserveAspectRatio="none" fill="currentColor"><path class="back" d="${wave}"/><path d="${wave}"/></svg>`;
      row.appendChild(wipe);
      return { wipe, animation: wipe.animate(frames, options) };
    },

    // Aparece ou some com o conteúdo da linha, num instante (enquanto a onda o cobre)
    showParameter(row, shown, delay) {
      for (const child of row.children) {
        if (child.classList.contains("m3d-param-wipe")) continue;
        child.animate([{ opacity: shown ? 0 : 1 }, { opacity: shown ? 1 : 0 }], { duration: 1, delay, fill: "both" });
      }
    },

    // Apagar: a onda vermelha cobre a linha da direita para a esquerda e leva o parâmetro embora
    swallowParameter(name) {
      const row = this.parameterRow(name);
      if (!row) return this.renderParameters();
      row.inert = true;
      const { animation } = this.wipeParameter(row, "erase", [
        { width: "30px", transform: "translateX(0)", easing: "cubic-bezier(0.55, 0, 0.35, 1)" },
        { width: "calc(100% + 24px)", transform: "translateX(0)", offset: 0.55, easing: "cubic-bezier(0.5, 0, 0.75, 0.4)" },
        { width: "calc(100% + 24px)", transform: "translateX(-125%)" },
      ], { duration: 760, fill: "forwards" });
      this.showParameter(row, false, 420);
      animation.finished.then(() => this.renderParameters(), () => this.renderParameters());
    },

    // Restaurar: o contrário, em verde. A onda volta da esquerda trazendo a linha e recua até o ×
    revealParameter(name) {
      const row = this.parameterRow(name);
      if (!row) return;
      row.scrollIntoView({ block: "nearest" });
      // Chegando ao ×, o verde vira a cor do degradê dele
      const green = "#2f8a58";
      const rest = document.documentElement.classList.contains("dark") ? "rgb(62, 84, 148)" : "rgb(99, 118, 168)";
      const { wipe, animation } = this.wipeParameter(row, "restore", [
        { width: "calc(100% + 24px)", transform: "translateX(-125%)", color: green, opacity: 1, easing: "cubic-bezier(0.25, 0.6, 0.5, 1)" },
        { width: "calc(100% + 24px)", transform: "translateX(0)", color: green, opacity: 1, offset: 0.4, easing: "cubic-bezier(0.45, 0, 0.3, 1)" },
        { width: "45%", transform: "translateX(0)", color: green, opacity: 0.9, offset: 0.6 },
        { width: "10px", transform: "translateX(0)", color: rest, opacity: 0.45, offset: 0.85 },
        { width: "6px", transform: "translateX(0)", color: rest, opacity: 0 },
      ], { duration: 1000, fill: "both" });
      this.showParameter(row, true, 370);
      animation.finished.then(() => wipe.remove(), () => wipe.remove());
    },

    // Em que pé está o que o Ctrl+Z desfaria fora dos parâmetros
    undoMark() {
      return { model: this.model, undo: this.undoStack.at(-1), sketch: this.sketch, history: this.sketch?.history.length };
    },

    // Devolve o último parâmetro apagado; false quando o Ctrl+Z deve seguir para o resto
    restoreParameter() {
      const last = this.deletedParams?.at(-1);
      if (!last) return false;
      if (Object.entries(this.undoMark()).some(([key, value]) => last[key] !== value)) return false;
      this.deletedParams.pop();
      if (this.parameters().some((v) => v.name === last.param.name)) return false; // o nome já voltou a ser usado
      this.parameters().splice(last.index, 0, last.param);
      this.save();
      this.renderParameters(true); // refaz a lista mesmo no meio da animação de apagar
      this.revealParameter(last.param.name);
      showToast(`Parâmetro "${last.param.name}" de volta.`, "info");
      return true;
    },

    // Botão na mesa de trabalho e janela móvel dos parâmetros (chamada a cada renderWorkspace)
    mountParameters(root) {
      if (!this.paramsUndoBound) {
        this.paramsUndoBound = true;
        // Na captura da janela: vem antes do desfazer do modelo e do esboço
        window.addEventListener("keydown", (e) => {
          if (APP.activeTab !== "model3d" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
          const field = e.target.closest?.("input, textarea, select, [contenteditable='true']");
          // Texto recém-digitado continua com o desfazer do próprio campo
          if (field && (!this.paramsWin?.contains(field) || field.value !== field.defaultValue)) return;
          if (!this.restoreParameter()) return;
          e.preventDefault();
          e.stopImmediatePropagation();
        }, true);
      }
      if (!this.view.el.querySelector(".m3d-float-params")) {
        this.mountFloatButton("params", {
          name: "Parâmetros", sizeKey: "paperdash-model3d-params-size", press: () => { this.paramsFrom = null; this.toggleParameters(); }, signal: null,
          text: "Medidas com nome, usadas nas cotas do esboço. Mudou o parâmetro, as cotas que o usam mudam junto.",
          tips: [
            "<kbd>Clique</kbd> abre ou fecha a janela",
            "Escreva <kbd>largura = 40</kbd> e <kbd>Enter</kbd>; o valor se edita na linha e o × apaga",
            "Na caixa de uma cota vale número, fórmula (<kbd>largura/2 + 5</kbd>) ou <kbd>nome = valor</kbd>",
            "Contas: + - * / ^, sqrt, abs, round, min e max (separados por ;), sin, cos, tan e pi",
            "Valem para o modelo todo: as peças são refeitas com o valor novo",
          ],
        });
      }
      const win = (this.paramsWin = this.floatingWindow(root, "params", "Parâmetros", `
          <div class="m3d-params"></div>
          <input class="m3d-field m3d-param-new" type="text" data-typing-rise="1" data-param placeholder="nome = valor ou fórmula" aria-label="Novo parâmetro">`,
        () => this.toggleParameters(false)));
      win.addEventListener("change", (e) => {
        e.stopPropagation();
        const t = e.target;
        if (t.dataset.edit) return this.setParameter(`${t.dataset.edit} = ${t.value}`);
        this.setParameter(t.value);
        t.value = "";
        syncTypingRiseMirror(t, true);
      });
      win.addEventListener("click", (e) => {
        const name = e.target.closest("[data-delparam]")?.dataset.delparam;
        if (name) this.deleteParameter(name);
      });
      this.paramsHTML = null;
      initTypingRiseMirrors(win); // as letras sobem ao digitar, como no resto do app
      this.renderParameters();
    },

    // Janela móvel e redimensionável; posição, tamanho e se está aberta ficam guardados em `key`
    floatingWindow(root, key, title, body, close) {
      root.insertAdjacentHTML("beforeend", `
        <section class="md-studio-files-win m3d-params-win" role="dialog" aria-label="${title}">
          <div class="md-studio-files-head">
            <span class="md-studio-files-title">${title}</span>
            <button type="button" class="m3d-params-close" data-close title="Fechar janela" aria-label="Fechar janela"><svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button>
          </div>${body}
        </section>`);
      const win = root.lastElementChild;
      const saved = (this.windows[key] ||= {});
      for (const side of ["left", "top", "width", "height"]) if (saved[side]) win.style[side] = `${saved[side]}px`;
      win.classList.toggle("open", !!saved.open);
      win.addEventListener("keydown", (e) => e.stopPropagation());
      win.querySelector("[data-close]").addEventListener("click", close);
      // Arrastar pelo título muda de lugar; o canto muda o tamanho
      const head = win.querySelector(".md-studio-files-head");
      let grab = null;
      head.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        grab = { dx: e.clientX - r.left, dy: e.clientY - r.top };
        head.setPointerCapture(e.pointerId);
        e.preventDefault();
      });
      head.addEventListener("pointermove", (e) => {
        if (!grab) return;
        saved.left = Math.round(Math.max(0, Math.min(window.innerWidth - 80, e.clientX - grab.dx)));
        saved.top = Math.round(Math.max(0, Math.min(window.innerHeight - 40, e.clientY - grab.dy)));
        win.style.left = `${saved.left}px`;
        win.style.top = `${saved.top}px`;
      });
      head.addEventListener("lostpointercapture", () => { grab = null; this.saveWindows(); });
      new ResizeObserver(() => {
        if (!win.offsetWidth) return;
        saved.width = win.offsetWidth;
        saved.height = win.offsetHeight;
        this.saveWindows();
      }).observe(win);
      (this.floating ||= {})[key] = win;
      return win;
    },

    toggleWindow(key, force) {
      const saved = (this.windows[key] ||= {});
      saved.open = force ?? !saved.open;
      this.saveWindows();
      this.animateWindow(key, saved.open);
    },

    toggleParameters(force) {
      this.toggleWindow("params", force);
      this.renderParameters();
      if (this.windows.params.open) this.paramsWin?.querySelector("[data-param]").focus({ preventScroll: true });
    },

    // A janela cresce a partir do botão e, ao fechar, volta para ele
    animateWindow(key, open) {
      const win = this.floating?.[key];
      if (!win) return;
      const animations = (this.windowAnimations ||= {});
      // Clicar de novo no meio do caminho parte de onde a janela está
      const running = animations[key];
      let now = null;
      if (running?.playState === "running") {
        const style = getComputedStyle(win);
        now = { transform: style.transform, opacity: style.opacity };
      }
      running?.cancel();
      if (open) win.classList.add("open");
      win.inert = !open;
      // Do botão que a abriu: o da barra de ferramentas, o da mesa ou, no esboço, o flutuante
      const bar = key === "params" && this.paramsFrom?.offsetWidth ? this.paramsFrom.getBoundingClientRect() : null;
      const origin = bar || this.view?.tableRect(key) || this.view?.el.querySelector(`.m3d-float-${key}`)?.getBoundingClientRect();
      if (!origin?.width || !win.offsetWidth || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        win.classList.toggle("open", open);
        return;
      }
      const box = win.getBoundingClientRect();
      const dx = origin.x + origin.width / 2 - (box.x + box.width / 2);
      const dy = origin.y + origin.height / 2 - (box.y + box.height / 2);
      const small = { transform: `translate(${dx}px, ${dy}px) scale(${origin.width / box.width}, ${origin.height / box.height})`, opacity: 0 };
      const full = { transform: "none", opacity: 1 };
      const animation = (animations[key] = win.animate(open ? [now || small, full] : [now || full, small],
        { duration: open ? 500 : 380, easing: open ? "cubic-bezier(0.22, 1, 0.36, 1)" : "cubic-bezier(0.5, 0, 0.75, 0)", fill: open ? "none" : "forwards" }));
      if (!open) animation.finished.then(() => { win.classList.remove("open"); animation.cancel(); }, () => {});
    },

    // Redesenha só quando algo mudou, para não atrapalhar quem está digitando
    renderParameters(force) {
      const button = this.view?.el.querySelector(".m3d-float-params");
      if (button) {
        button.hidden = !this.sketch || !this.tableButtonOn("params"); // fora do esboço, vale o botão da mesa
        button.setAttribute("aria-expanded", String(!!this.windows.params?.open));
      }
      if (!this.paramsWin || !this.model) return;
      const escape = (v) => String(v).replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
      const rows = this.parameters().map(({ name, expr }) => {
        let value;
        try { value = text(this.formulaValue(expr, [name])); } catch (_) { value = "erro"; }
        // O valor (ou a fórmula) se edita na própria linha; o resultado de uma fórmula aparece ao lado
        return `<div class="m3d-param"><label>${escape(name)} =
          <input class="m3d-field" type="text" data-typing-rise="1" data-edit="${escape(name)}" value="${escape(expr)}" aria-label="Valor de ${escape(name)}"></label>
          <span>${NUMBER.test(expr) ? "" : `→ ${value}`}</span>
          <button type="button" class="m3d-param-x" data-delparam="${escape(name)}" title="Apagar parâmetro" aria-label="Apagar ${escape(name)}"><svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg></button></div>`;
      }).join("") || "<p>Nenhum parâmetro ainda.</p>";
      if (!force && rows === this.paramsHTML) return;
      const list = this.paramsWin.querySelector(".m3d-params");
      list.innerHTML = this.paramsHTML = rows;
      initTypingRiseMirrors(list);
    },

    // O que foi escrito na caixa da cota: número, fórmula ou "nome = fórmula"
    enterCota(index, source) {
      let expr = source.trim();
      if (expr.includes("=")) {
        expr = this.defineParameter(expr);
        if (!expr) return;
      }
      let value;
      try { value = this.formulaValue(expr); } catch (e) { return showToast(e.message, "warning"); }
      const s = this.sketch;
      const before = s.history.length;
      this.setCotaValue(index, value);
      const c = s.constraints[index];
      // A fórmula só fica guardada se o desenho chegou ao valor dela
      if (c && Math.abs(this.cotaValue(c) - value) < 0.01) {
        if (NUMBER.test(expr)) delete c.expr;
        else {
          if (s.history.length === before) this.keep();
          c.expr = expr;
        }
      }
      this.applyExpressions(); // um parâmetro novo pode mandar em outras cotas
      this.renderSketchBar();
      this.drawSketch();
    },

    // Refaz as cotas com fórmula; tudo vira um passo só do desfazer
    applyExpressions() {
      const s = this.sketch;
      const before = s.history.length;
      for (let i = 0; i < s.constraints.length; i++) {
        const c = s.constraints[i];
        if (!c.expr || !this.cotaShape(c)) continue;
        let value;
        try { value = this.formulaValue(c.expr); } catch (e) { showToast(e.message, "warning"); continue; }
        if (Math.abs(this.cotaValue(c) - value) > 0.001) this.setCotaValue(i, value);
      }
      s.history.length = Math.min(s.history.length, before + 1);
    },

    // Quanto o desenho ainda pode se mexer (guardado até ele mudar)
    definition() {
      const s = this.sketch;
      if (!this.analyzer || !s.loops.length) return null;
      const key = JSON.stringify([s.loops, s.constraints]);
      if (s.definitionKey !== key) {
        s.definitionKey = key;
        s.definitionValue = this.analyzer(s.loops, s.constraints);
      }
      return s.definitionValue;
    },

    editCota(index, x, y) {
      const s = this.sketch;
      const c = s.constraints[index];
      this.view.el.querySelector(".m3d-len-input")?.remove();
      const input = document.createElement("input");
      input.type = "text";
      input.title = "Número, fórmula (largura/2 + 5) ou nome=valor para criar um parâmetro";
      input.className = "m3d-field m3d-len-input";
      input.setAttribute("aria-label", c.type === "angle" ? "Ângulo em graus" : "Valor da cota em mm");
      input.value = c.expr || text(this.cotaValue(c));
      const r = this.view.el.getBoundingClientRect();
      input.style.left = `${x - r.left}px`;
      input.style.top = `${y - r.top}px`;
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        input.remove();
        if (apply && this.sketch === s && s.constraints[index] === c && input.value !== input.defaultValue) this.enterCota(index, input.value);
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
