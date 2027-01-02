// Desenho do esboço com o mouse: cliques, arraste, formas novas, tangentes e emenda das pontas.
// Completa o window.Model3DStudio.
(() => {
  const {
    clone, round, dist, sameRef, asPath, POLYGONS, LINES, SLOTS, SPLINES, lone, regularPolygon, slotShape, arcByCenter, arcTangent, lineOf, tangentTwo,
    tangentThree, shifted, chainOf, endOf, reversed, meets, rebuild, joined,
  } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    addLoop(loop) {
      this.keep();
      // Desenhado com uma variante de construção da Linha, sai marcado
      const tool = this.sketch.tool;
      if (tool === "lineguide" || tool === "linecenter") Object.assign(loop, { construction: true }, tool === "linecenter" && { centerline: true });
      this.sketch.loops.push(loop);
      this.sketch.draft = null;
      this.renderSketchBar();
      this.fitSketchToView?.();
    },

    sketchDown(e) {
      const s = this.sketch;
      if (s.anglePick) return this.pickAngleLine(e);
      if (s.tool === "trim") s.stroke = { points: [[e.clientX, e.clientY]], pieces: new Map(), dragged: false };
      if (s.tool !== "select") return;
      // Como estava antes do clique: se virar retângulo de seleção, é daqui que ele parte
      s.before = { selection: this.selectedSketch(), refs: [...s.refs] };
      const found = this.pickSketch(e, e.shiftKey);
      // Um texto é escolhido e arrastado inteiro
      const word = found && !e.shiftKey && s.loops[found.loop].word;
      if (word) {
        const group = this.wordRefs(word.id);
        this.setSketchSelection(group);
        s.refs = [];
        s.drag = { group, word: true, found, from: this.view.planeLocal(s.plane, e.clientX, e.clientY), original: clone(s.loops), saved: false };
        this.renderSketchBar();
        return this.drawSketch();
      }
      // Com vários escolhidos, arrastar um deles (ou uma ponta deles) leva o grupo inteiro
      const group = this.selectedSketch();
      if (!e.shiftKey && found && group.length > 1 && group.some((r) => this.holds(r, found))) {
        s.drag = { group, found, from: this.view.planeLocal(s.plane, e.clientX, e.clientY), original: clone(s.loops), saved: false };
        return;
      }
      // Shift + clique escolhe o segundo elemento, para as restrições entre dois
      if (e.shiftKey && s.multi?.length && found) {
        this.setSketchSelection([...s.multi.filter((r) => !sameRef(r, found)), ...(s.multi.some((r) => sameRef(r, found)) ? [] : [found])]);
        this.renderSketchBar();
        return this.drawSketch();
      }
      if (e.shiftKey && s.picked && s.extra && found && !sameRef(s.picked, found) && !sameRef(s.extra, found)) {
        this.setSketchSelection([s.picked, s.extra, found]);
        this.renderSketchBar();
        return this.drawSketch();
      }
      if (e.shiftKey && s.picked && found) {
        s.extra = sameRef(s.picked, found) ? null : found;
        this.renderSketchBar();
        return this.drawSketch();
      }
      s.picked = found;
      s.extra = null;
      s.multi = [];
      // Sem desenho sob o ponteiro, o clique escolhe (ou solta) um elemento das peças, para projetar
      if (found) s.refs = [];
      else {
        const ref = this.partRef(e);
        if (!ref) s.refs = [];
        else if (s.refs.some((r) => r.key === ref.key)) s.refs = s.refs.filter((r) => r.key !== ref.key);
        else s.refs.push(ref);
      }
      this.renderSketchBar();
      this.drawSketch();
      if (!found) return;
      // Arrastar um ponto muda o desenho; arrastar a linha move o contorno inteiro
      const start = this.sketchPoint(e);
      const original = clone(s.loops[found.loop]);
      s.drag = { found, start, original, saved: false };
    },

    sketchMove(e, down) {
      const s = this.sketch;
      if (s.stroke && down) this.strokeTo(e);
      if (s.drag?.group) {
        const point = this.view.planeLocal(s.plane, e.clientX, e.clientY);
        if (point && down) this.moveGroup(point);
      } else if (s.drag?.found.handle !== undefined) {
        const point = this.sketchPoint(e);
        if (!point || !down) return;
        const { found } = s.drag;
        if (this.fixedIndex({ loop: found.loop, segment: found.segment }) >= 0) return;
        if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
        const loops = clone(s.loops);
        loops[found.loop].segments[found.segment].pts[found.handle] = point;
        s.loops = loops;
      } else if (s.drag) {
        const point = this.sketchPoint(e);
        if (!point || !down) return;
        const { found, start, original } = s.drag;
        // Pontas soltas são magnéticas: perto de outra ponta, grudam nela
        if (found.point !== undefined && original.open && (found.point === 0 || found.point === original.segments.length)) {
          const near = this.magnetEnd([e.clientX, e.clientY], (i, end) => i === found.loop && end === (found.point ? 1 : 0));
          if (near) point.splice(0, 2, ...near.point);
        }
        let du = point[0] - start[0], dv = point[1] - start[1];
        if (found.point === undefined && original.open) {
          // Arrastando o traço inteiro, qualquer das duas pontas dele pode grudar
          for (const end of [original.start, endOf(original)]) {
            const moved = [end[0] + du, end[1] + dv];
            const near = this.magnetEnd(this.view.planeScreen(s.plane, moved), (i) => i === found.loop);
            if (near) { du += near.point[0] - moved[0]; dv += near.point[1] - moved[1]; break; }
          }
        }
        if (!du && !dv && !s.drag.saved) return;
        if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
        const before = s.loops;
        s.loops = [...s.loops];
        const vertex = found.point !== undefined && original.type === "path";
        if (vertex) {
          const loop = clone(original);
          const n = found.point;
          if (n === 0) { loop.start = point; if (!loop.open) loop.segments.at(-1).to = point; }
          else loop.segments[n - 1].to = point;
          s.loops[found.loop] = loop;
        } else s.loops[found.loop] = shifted(original, du, dv);
        // O ponto arrastado fica preso ao mouse e o resto se ajusta; sem solução, não anda
        const pinned = vertex ? `p${found.loop}_${found.point}` : original.type === "circle" ? `o${found.loop}` : undefined;
        const moved = s.loops;
        s.loops = before;
        this.commit(moved, s.constraints, { pinned, remember: false });
      } else {
        s.cursor = this.sketchPoint(e);
        s.hover = s.tool === "select" ? this.pickSketch(e) : null;
        s.mouse = { clientX: e.clientX, clientY: e.clientY };
        s.ghost = s.tool === "select" && !s.hover && !down ? this.partRef(e) : null;
        e.target.style.cursor = s.hover || s.ghost ? "pointer" : "";
      }
      s.pointerAt = { clientX: e.clientX, clientY: e.clientY };
      if (s.typed) { s.typed.mouse = s.cursor || s.typed.mouse; this.previewTyped(); }
      this.drawSketch();
    },

    // Ponta solta a menos de 14 px do lugar apontado na tela (`skip` tira a que está sendo arrastada)
    magnetEnd(at, skip) {
      const s = this.sketch;
      let best = null, range = 14;
      s.loops.forEach((loop, i) => {
        if (loop.type !== "path" || !loop.open) return;
        [loop.start, endOf(loop)].forEach((point, end) => {
          const d = skip(i, end) ? Infinity : dist(this.view.planeScreen(s.plane, point), at);
          if (d < range) { best = { point: [...point] }; range = d; }
        });
      });
      return best;
    },

    // Pontas que passaram a se encontrar viram um contorno só; se derem a volta, ele fica fechado
    joinEnds() {
      const s = this.sketch;
      const touch = (a, b) => dist(a, b) < 0.01;
      const open = (l) => l.type === "path" && l.open && !lone(l) && !l.construction;
      const closeUp = (chain) => {
        // Com um trecho só não há área para fechar
        if (chain.segments.length > 1 && touch(chain.start, endOf(chain))) chain.segments.at(-1).to = [...chain.start];
        return chain;
      };
      const find = () => {
        for (const [i, a] of s.loops.entries()) {
          if (!open(a)) continue;
          if (a.segments.length > 1 && touch(a.start, endOf(a))) return { removed: [i], chain: chainOf(a, i) };
          for (let j = i + 1; j < s.loops.length; j++) {
            const b = s.loops[j];
            if (!open(b)) continue;
            for (const head of [chainOf(a, i), reversed(chainOf(a, i))]) {
              for (const tail of [chainOf(b, j), reversed(chainOf(b, j))]) {
                if (touch(endOf(head), tail.start)) return { removed: [i, j], chain: { start: head.start, segments: [...head.segments, ...tail.segments] } };
              }
            }
          }
        }
        return null;
      };
      let joined = false, found;
      while ((found = find())) {
        [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set(found.removed), [closeUp(found.chain)]);
        joined = true;
      }
      if (!joined) return;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
    },

    sketchUp(e, moved, press, typed) {
      const s = this.sketch;
      if (s.typed) return this.applyTyped(); // clicar confirma o que foi digitado
      if (s.tool === "ruler") return e && this.rulerClick?.(e, moved, press);
      if (s.stroke) {
        const { pieces, dragged } = s.stroke;
        s.stroke = null;
        // Sem arrastar, vale o clique simples
        if (dragged) return pieces.size ? this.applyTrim([...pieces.values()]) : this.drawSketch();
      }
      if (s.drag) {
        // Clique sem arrastar num elemento do grupo escolhe só ele
        if (s.drag.group && !s.drag.word && !moved) this.setSketchSelection([s.drag.found]);
        const { group, found, saved } = s.drag;
        s.drag = null;
        if (saved) this.joinEnds();
        this.renderSketchBar();
        this.drawSketch();
        return;
      }
      const p = typed || this.sketchPoint(e);
      if (!p || s.tool === "select") return;
      const d = s.draft;
      if (["trim", "extend", "break", "offset", "mirror", "pattern", "patterncircle"].includes(s.tool)) {
        this.editClick(e, p);
      } else if (s.tool === "fillet" || s.tool === "chamfer") {
        // Arrastar a partir do canto também vale
        if (!d) {
          s.draft = this.pickCorner(moved ? press : e);
          if (!s.draft) showToast("Clique no canto entre duas retas.", "info");
          if (!s.draft || !moved) return this.drawSketch();
        }
        const size = this.cornerSize(s.draft, p);
        if (size) this.applyCorner(s.draft, size);
      } else if (s.tool === "text") {
        this.openSketchText(p, e.clientX, e.clientY);
      } else if (s.tool === "point") {
        if (!s.loops.some((l) => lone(l) && dist(l.start, p) < 0.0005)) {
          this.keep();
          s.loops = [...s.loops, { type: "path", open: true, start: [...p], segments: [] }];
          this.renderSketchBar();
          this.fitSketchToView?.();
        }
      } else if (s.tool === "conic") {
        if (!d) s.draft = { type: s.tool, pts: [p] };
        else if (d.pts.some((q) => dist(p, q) < 0.0005)) return;
        else if (d.pts.length < 2) d.pts.push(p);
        else {
          const [start, end] = d.pts;
          // Vértice na própria reta não dá curva
          if (Math.abs((end[0] - start[0]) * (p[1] - start[1]) - (end[1] - start[1]) * (p[0] - start[0])) < 0.001) return showToast("O vértice precisa ficar fora da reta entre as pontas.", "info");
          s.draft = { start: [...start] };
          this.addSegment({ to: end, pts: [p], rho: this.conicRho });
        }
      } else if (SPLINES.includes(s.tool)) {
        if (!d) s.draft = { type: s.tool, pts: [p] };
        else if (d.pts.length > 1 && dist(p, d.pts[0]) < 0.0005) this.finishSpline(true);
        else if (dist(p, d.pts.at(-1)) < 0.0005) this.finishSpline();
        else d.pts.push(p);
      } else if (s.tool === "arccenter") {
        if (!d) s.draft = { type: s.tool, c: p };
        else if (!d.a) {
          if (dist(p, d.c) > 0.0005) d.a = p;
        } else {
          const arc = arcByCenter(d, p);
          if (arc) {
            s.draft = { start: [...arc.from] };
            this.addSegment({ to: arc.to, via: arc.via });
          }
        }
      } else if (s.tool === "arctan") {
        if (!d) {
          const end = this.pickEnd(e);
          if (end) s.draft = { type: s.tool, ...end };
          else showToast("Clique na ponta solta de uma linha ou arco.", "info");
        } else this.addTangentArc(p);
      } else if (s.tool === "circletan") {
        this.tangentClick(e, p);
      } else if (s.tool === "circle3") {
        if (!d) s.draft = { type: s.tool, a: p };
        else if (!d.b) {
          if (dist(p, d.a) > 0.0005) d.b = p;
        } else {
          const shape = this.shapeFrom(d, p);
          if (shape) this.addLoop(shape);
          else showToast("Os três pontos estão em linha reta.", "info");
        }
      } else if (s.tool === "rect3" || s.tool === "ellipse" || SLOTS.includes(s.tool)) {
        // Dois cliques fazem o primeiro lado (em qualquer ângulo) e o terceiro dá a altura
        if (!d) {
          const first = moved ? this.sketchPoint({ clientX: press.x, clientY: press.y }) : p;
          s.draft = { type: s.tool, a: first, ...(moved && dist(first, p) > 0.0005 && { b: p }) };
        } else if (!d.b) {
          if (dist(p, d.a) > 0.0005) d.b = p;
        } else {
          const shape = this.shapeFrom(d, p);
          if (shape?.slot) {
            delete shape.slot;
            this.addLoop(shape);
            // Tangências e paralelas mantêm a forma de rasgo ao arrastar ou cotar
            const loop = s.loops.length - 1;
            const tie = (type, a, b) => ({ type, refs: [{ loop, segment: a }, { loop, segment: b }] });
            s.constraints.push(tie("tangent", 0, 1), tie("tangent", 2, 1), tie("tangent", 2, 3), tie("tangent", 0, 3), tie("parallel", 0, 2));
            this.renderSketchBar();
          } else if (shape?.type === "ellipse") this.addLoop(shape);
          else if (shape) {
            this.addLoop(shape);
            // Os ângulos retos ficam amarrados: arrastar um canto ou cotar um lado mantém o retângulo
            const loop = s.loops.length - 1;
            s.constraints.push(...[0, 1, 2].map((n) => ({ type: "perpendicular", refs: [{ loop, segment: n }, { loop, segment: n + 1 }] })));
            this.renderSketchBar();
          }
        }
      } else if (["rect", "rectcenter", "circle", "circle2", ...POLYGONS].includes(s.tool)) {
        if (!d) {
          // Arrastar também funciona: o primeiro ponto é onde o botão foi apertado
          const first = moved ? this.sketchPoint({ clientX: press.x, clientY: press.y }) : p;
          s.draft = { type: s.tool, a: first };
          if (!moved) return this.drawSketch();
        }
        const shape = this.shapeFrom(s.draft, p);
        // Os lados e o raio do polígono são só para o rótulo da prévia
        if (shape?.sides) { delete shape.sides; delete shape.r; }
        if (shape) this.addLoop(shape);
      } else if (!d) {
        if (s.tool === "arc") showToast("Clique no início, no fim e num ponto do meio do arco.", "info");
        const startLine = LINES.includes(s.tool) && e && !e.shiftKey
          ? this.nearestStraight(p, [e.clientX, e.clientY])
          : null;
        s.draft = { type: "path", start: p, segments: [], ...(startLine && { startLine }) };
      } else {
        // Linha: ponto A e ponto B. Arco: início, fim e um ponto do meio
        if (LINES.includes(s.tool)) {
          if (dist(p, d.start) > 0.0005) this.addSegment({ to: p });
        } else if (!d.end) {
          if (dist(p, d.start) > 0.0005) d.end = p;
        } else this.addSegment({ to: d.end, via: p });
      }
      this.drawSketch();
    },

    // Ponta solta sob o ponteiro e a direção em que o contorno segue a partir dela
    pickEnd(e) {
      const s = this.sketch, at = [e.clientX, e.clientY];
      let best = null, range = 12;
      s.loops.forEach((loop) => {
        if (loop.type !== "path" || !loop.open || lone(loop)) return;
        const line = this.outline(loop);
        const curved = [loop.segments[0], loop.segments.at(-1)].map((g) => !!g.via);
        const free = [loop.segments[0], loop.segments.at(-1)].map((g) => !!g.pts);
        [[line[0], line[1], 0], [line.at(-1), line.at(-2), 1]].forEach(([point, before, end]) => {
          const d = dist(this.view.planeScreen(s.plane, point), at);
          if (d >= range) return;
          let dir = [point[0] - before[0], point[1] - before[1]];
          if (curved[end]) {
            // Num arco a corda só aproxima: a tangente exata é a perpendicular ao raio na ponta
            const n = line.length - 1;
            const trio = end ? [line[n], line[n - 8], line[n - 16]] : [line[0], line[8], line[16]];
            const [a, b, c] = trio;
            const det = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
            if (Math.abs(det) > 1e-9) {
              const [sa, sb, sc] = trio.map(([x, y]) => x * x + y * y);
              const center = [(sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / det, (sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / det];
              const across = [center[1] - point[1], point[0] - center[0]];
              const sign = Math.sign(across[0] * dir[0] + across[1] * dir[1]) || 1;
              dir = [across[0] * sign, across[1] * sign];
            }
          }
          const size = Math.hypot(...dir);
          if (!size) return;
          range = d;
          best = { start: [...point], dir: [dir[0] / size, dir[1] / size], straight: !curved[end] && !free[end] };
        });
      });
      return best;
    },

    addTangentArc(p) {
      const s = this.sketch;
      const { start, straight } = s.draft;
      const arc = arcTangent(s.draft, p);
      if (!arc) return showToast("Ali sairia uma reta: escolha um ponto para um dos lados.", "info");
      s.draft = { start: [...start] };
      this.addSegment({ to: arc.to, via: arc.via });
      if (!straight) return;
      // Amarra a tangência entre o trecho novo e a linha de onde ele saiu
      s.loops.forEach((loop, index) => {
        if (loop.type !== "path") return;
        const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
        const k = loop.segments.findIndex((g) => g.via && dist(g.via, arc.via) < 0.002);
        if (k < 0) return;
        const count = loop.segments.length;
        const line = [(k - 1 + count) % count, (k + 1) % count].find((n) => n !== k && !loop.segments[n].via
          && [nodes[n], nodes[n + 1]].some((q) => dist(q, start) < 0.002));
        if (line === undefined) return;
        const constraints = [...s.constraints, { type: "tangent", refs: [{ loop: index, segment: line }, { loop: index, segment: k }] }];
        const solved = this.solver?.(s.loops, constraints);
        if (solved) Object.assign(s, { loops: solved, constraints });
      });
      this.renderSketchBar();
    },

    // Lado reto sob o ponteiro (arcos e círculos não entram)
    pickLine(e) {
      const s = this.sketch, at = [e.clientX, e.clientY];
      let best = null, range = 8;
      s.loops.forEach((loop, i) => {
        const count = loop.type === "rect" ? 4 : loop.segments?.length || 0;
        for (let segment = 0; segment < count; segment++) {
          if (loop.segments?.[segment].via || loop.segments?.[segment].pts) continue;
          const ends = this.sideOf({ loop: i, segment });
          const [a, b] = ends.map((q) => this.view.planeScreen(s.plane, q));
          const v = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * v[0] + (at[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
          const d = dist(at, [a[0] + v[0] * t, a[1] + v[1] * t]);
          if (d < range) { range = d; best = { loop: i, segment, ends }; }
        }
      });
      return best;
    },

    // O círculo tangente como está agora: três linhas se o ponteiro está numa terceira, senão duas e o raio
    tangentShape(draft, p, third) {
      if (draft.refs.length < 2) return null;
      const lines = draft.refs.map((ref) => lineOf(ref.ends));
      const extra = third && !draft.refs.some((r) => sameRef(r, third)) ? third : null;
      const found = extra ? tangentThree([...lines, lineOf(extra.ends)], p) : tangentTwo(lines[0], lines[1], p, this.snap);
      return found && {
        refs: extra ? [...draft.refs, extra] : draft.refs,
        circle: { type: "circle", cx: round(found.center[0]), cy: round(found.center[1]), r: round(found.r) },
      };
    },

    tangentClick(e, p) {
      const s = this.sketch;
      const line = this.pickLine(e);
      const draft = s.draft || { type: "circletan", refs: [] };
      if (draft.refs.length < 2) {
        if (!line) return showToast("Clique numa linha reta do esboço.", "info");
        if (!draft.refs.some((r) => sameRef(r, line))) draft.refs.push(line);
        s.draft = draft;
        return;
      }
      // O ponto sem encaixe: o raio segue o ponteiro
      const found = this.tangentShape(draft, this.view.planeLocal(s.plane, e.clientX, e.clientY) || p, line);
      if (!found) return showToast("Não há círculo tangente nessa posição.", "info");
      this.addTangent(found);
    },

    addTangent(found) {
      const s = this.sketch;
      const loops = clone(s.loops), constraints = clone(s.constraints);
      for (const { loop } of found.refs) {
        if (loops[loop].type !== "rect") continue;
        loops[loop] = asPath(loops[loop]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop, segment }] })));
      }
      loops.push(found.circle);
      constraints.push(...found.refs.map(({ loop, segment }) => ({ type: "tangent", refs: [{ loop, segment }, { loop: loops.length - 1 }] })));
      // Sem o solucionador (ou em conflito com o que já há), o círculo entra sem as amarras
      const solved = this.solver?.(loops, constraints);
      if (!solved) return this.addLoop(found.circle);
      this.keep();
      Object.assign(s, { loops: solved, constraints, draft: null });
      this.renderSketchBar();
    },

    shapeFrom(draft, p) {
      const a = draft.a;
      if (POLYGONS.includes(draft.type)) return regularPolygon(draft.type, a, p, this.polygonSides);
      if (draft.type === "circle2") {
        const r = round(dist(a, p) / 2);
        return r > 0.0005 ? { type: "circle", cx: round((a[0] + p[0]) / 2), cy: round((a[1] + p[1]) / 2), r } : null;
      }
      if (draft.type === "circle3") {
        const b = draft.b;
        if (!b) return null;
        const d = 2 * (a[0] * (b[1] - p[1]) + b[0] * (p[1] - a[1]) + p[0] * (a[1] - b[1]));
        if (Math.abs(d) < 1e-6) return null;
        const [sa, sb, sp] = [a, b, p].map(([x, y]) => x * x + y * y);
        const center = [(sa * (b[1] - p[1]) + sb * (p[1] - a[1]) + sp * (a[1] - b[1])) / d, (sa * (p[0] - b[0]) + sb * (a[0] - p[0]) + sp * (b[0] - a[0])) / d];
        return { type: "circle", cx: round(center[0]), cy: round(center[1]), r: round(dist(center, a)) };
      }
      if (SLOTS.includes(draft.type)) return draft.b ? slotShape(draft.type, a, draft.b, p) : null;
      if (draft.type === "ellipse") {
        // Centro, ponta do primeiro eixo e um ponto que dá a largura (distância à reta desse eixo)
        const b = draft.b;
        if (!b) return null;
        const rx = dist(a, b), ry = Math.abs((p[0] - a[0]) * (a[1] - b[1]) + (p[1] - a[1]) * (b[0] - a[0])) / rx;
        return rx > 0.0005 && ry > 0.0005 ? { type: "ellipse", cx: a[0], cy: a[1], rx: round(rx), ry: round(ry), angle: round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) } : null;
      }
      if (draft.type === "rectcenter") {
        // O primeiro ponto é o meio; o segundo, um canto
        const du = Math.abs(p[0] - a[0]), dv = Math.abs(p[1] - a[1]);
        return du > 0.0005 && dv > 0.0005 ? { type: "rect", x: round(a[0] - du), y: round(a[1] - dv), w: round(2 * du), h: round(2 * dv) } : null;
      }
      if (draft.type === "rect3") {
        const b = draft.b;
        if (!b) return null;
        // Altura: distância do terceiro ponto à reta do primeiro lado, para o lado em que ele está
        const length = dist(a, b), n = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
        const h = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
        if (Math.abs(h) <= 0.0005) return null;
        const up = (q) => [round(q[0] + n[0] * h), round(q[1] + n[1] * h)];
        return { type: "path", start: [...a], segments: [b, up(b), up(a), a].map((to) => ({ to: [...to] })) };
      }
      if (draft.type === "rect") {
        const w = Math.abs(p[0] - a[0]), h = Math.abs(p[1] - a[1]);
        return w > 0.0005 && h > 0.0005 ? { type: "rect", x: Math.min(a[0], p[0]), y: Math.min(a[1], p[1]), w: round(w), h: round(h) } : null;
      }
      const r = round(dist(a, p));
      return r > 0.0005 ? { type: "circle", cx: a[0], cy: a[1], r } : null;
    },

    // Trecho novo: fica solto, ou emenda nas pontas soltas que tocar (e fecha o contorno se der a volta)
    // Fecha o rascunho da spline num trecho só; `close` volta ao primeiro ponto
    finishSpline(close = false) {
      const s = this.sketch;
      const d = s.draft;
      if (!d || !SPLINES.includes(d.type)) return;
      const points = close ? [...d.pts, [...d.pts[0]]] : d.pts;
      // Fechada precisa de três pontos diferentes; aberta, de dois
      if (points.length < (close ? 4 : 2)) {
        if (close) return showToast("Para fechar a curva são precisos pelo menos três pontos.", "info");
        s.draft = null;
        return this.drawSketch();
      }
      s.draft = { start: [...points[0]] };
      this.addSegment({ to: points.at(-1), pts: points.slice(1, -1), ...(d.type === "splinectl" && { ctrl: true }) });
      this.drawSketch();
    },

    addSegment(segment) {
      const s = this.sketch;
      const autoPerp = LINES.includes(s.tool) && s.lineGuide?.perp && s.lineGuide.ref ? clone(s.lineGuide.ref) : null;
      const draft = { start: s.draft.start, segments: [segment] };
      // Linha de construção só emenda com construção; cada linha de centro fica sozinha
      const guide = s.tool === "lineguide";
      const touching = (p, skip) => (s.tool === "linecenter" ? -1 : s.loops.findIndex((l, i) => i !== skip && l.type === "path" && l.open && !lone(l)
        && !l.centerline && !!l.construction === guide && (meets(l.start, p) || meets(endOf(l), p))));
      const a = touching(draft.start);
      let start = draft.start, segments = draft.segments;
      let headLen = 0, headRev = false;
      if (a >= 0) {
        let head = chainOf(s.loops[a], a);
        if (!meets(endOf(head), draft.start)) { head = reversed(head); headRev = true; }
        headLen = head.segments.length;
        start = head.start;
        segments = [...head.segments, ...segments];
      }
      // As duas pontas no mesmo desenho: o trecho novo já o fecha
      const b = meets(start, segment.to) ? -1 : touching(segment.to, a);
      let tailLen = 0, tailRev = false;
      if (b >= 0) {
        let tail = chainOf(s.loops[b], b);
        if (!meets(tail.start, segment.to)) { tail = reversed(tail); tailRev = true; }
        tailLen = tail.segments.length;
        segments = [...segments, ...tail.segments];
      }
      this.keep();
      [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set([a, b]), [{ start, segments }]);
      if (guide || s.tool === "linecenter") Object.assign(s.loops.at(-1), { construction: true }, s.tool === "linecenter" && { centerline: true });
      if (autoPerp) {
        const newLoop = s.loops.length - 1;
        const newRef = { loop: newLoop, segment: headLen };
        let targetRef = null;
        if (autoPerp.loop === a) {
          targetRef = { loop: newLoop, segment: headRev ? headLen - 1 - autoPerp.segment : autoPerp.segment };
        } else if (autoPerp.loop === b) {
          targetRef = { loop: newLoop, segment: headLen + 1 + (tailRev ? tailLen - 1 - autoPerp.segment : autoPerp.segment) };
        } else {
          const removed = [a, b].filter((i) => i >= 0 && i < autoPerp.loop).length;
          targetRef = { loop: autoPerp.loop - removed, segment: autoPerp.segment };
        }
        if (targetRef && s.loops[targetRef.loop] && !sameRef(targetRef, newRef)) {
          if (s.loops[targetRef.loop].type === "rect") {
            s.loops[targetRef.loop] = asPath(s.loops[targetRef.loop]);
            s.constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((t, seg) => ({ type: t, refs: [{ loop: targetRef.loop, segment: seg }] })));
          }
          const dup = s.constraints.some((c) => c.type === "perpendicular" && c.refs.length === 2
            && c.refs.some((r) => sameRef(r, targetRef)) && c.refs.some((r) => sameRef(r, newRef)));
          if (!dup) s.constraints.push({ type: "perpendicular", refs: [targetRef, newRef] });
        }
      }
      s.draft = null;
      s.lineGuide = null;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.fitSketchToView?.();
    },
  });
})();
