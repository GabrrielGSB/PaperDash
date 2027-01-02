// Encaixe e seleção do esboço: ponto sob o ponteiro, pontos especiais, escolher, mover, copiar e apagar elementos.
// Completa o window.Model3DStudio.
(() => {
  const {
    clone, round, dist, sameRef, withoutExtraPoints, onElement, asPath, LINES, SPLINES, lone, onCircle, whole, ellipsePoints, pointsOf, shifted, chainOf,
    pointAtRef, rebuild,
  } = window.SketchBase;

  // Pé da perpendicular de `from` sobre o segmento reto [a, b], se cair dentro do segmento
  const perpFoot = (from, a, b) => {
    const vx = b[0] - a[0], vy = b[1] - a[1], len2 = vx * vx + vy * vy;
    if (len2 < 1e-12) return null;
    const t = ((from[0] - a[0]) * vx + (from[1] - a[1]) * vy) / len2;
    if (t < -1e-4 || t > 1 + 1e-4) return null;
    const tc = Math.max(0, Math.min(1, t));
    const foot = [round(a[0] + vx * tc), round(a[1] + vy * tc)];
    return dist(from, foot) > 0.001 ? foot : null;
  };

  // Monta os dados de guia de ângulo entre a reta desenhada (from -> to) e a reta alvo (target)
  const buildLineGuide = (from, to, target, perp, vertex = to) => {
    const other = vertex === to ? from : to;
    const dx1 = other[0] - vertex[0], dy1 = other[1] - vertex[1];
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = target.b[0] - target.a[0], dy2 = target.b[1] - target.a[1];
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 1e-6 || len2 < 1e-6) return null;
    const r1 = [dx1 / len1, dy1 / len1];
    const u = [dx2 / len2, dy2 / len2];
    const dot = r1[0] * u[0] + r1[1] * u[1];
    let r2 = u;
    if (Math.abs(dot) < 1e-4) {
      r2 = dist(vertex, target.b) >= dist(vertex, target.a) ? u : [-u[0], -u[1]];
    } else if (dot < 0) {
      r2 = [-u[0], -u[1]];
    }
    const cosA = Math.min(1, Math.max(0, r1[0] * r2[0] + r1[1] * r2[1]));
    const angle = perp ? 90 : Math.round((Math.acos(cosA) * 180 / Math.PI) * 10) / 10;
    return { vertex: [...vertex], r1, r2, angle, perp: !!perp, ref: target.ref };
  };

  Object.assign(window.Model3DStudio, {
    /* ---------------- desenho com o mouse ---------------- */
    // Ponto do plano sob o ponteiro, encaixado em pontos existentes, na grade e no alinhamento
    sketchPoint(e) {
      const s = this.sketch;
      const raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw) return null;
      const off = (p) => { const q = this.view.planeScreen(s.plane, p); return Math.hypot(q[0] - e.clientX, q[1] - e.clientY); };
      const near = (p) => off(p) < 10;
      s.snapMark = null;
      s.lineGuide = null;
      const special = this.snapTargets().filter((t) => !(s.drag && s.drag.skip?.(t.p)));
      const existing = [...s.loops.flatMap(pointsOf), ...(s.draft?.type === "path" ? pointsOf(s.draft) : []), ...(SPLINES.includes(s.draft?.type) || s.draft?.type === "conic" ? s.draft.pts : []), ...(this.flat ? [] : [[0, 0]])]
        .filter((p) => !(s.drag && s.drag.skip?.(p)));
      // Desenhando, Shift desliga toda atração magnética (pontos, curvas, perpendicular, alinhamento e grade)
      const drawing = !["select", "trim", "extend", "break", "offset", "mirror", "fillet", "chamfer"].includes(s.tool);
      if (drawing && e.shiftKey) return raw.map(round);
      const lineFrom = LINES.includes(s.tool) && s.draft?.type === "path" ? (s.draft.segments.at(-1)?.to || s.draft.start) : null;
      const startLine = lineFrom ? s.draft.startLine || null : null;
      const overLine = lineFrom ? this.nearestStraight(raw, [e.clientX, e.clientY]) : null;
      const overFoot = overLine && !(startLine && sameRef(overLine.ref, startLine.ref)) ? perpFoot(lineFrom, overLine.a, overLine.b) : null;
      // O ponto mais perto do ponteiro, a menos de 10 px (no empate vale o especial, que tem símbolo)
      let hit = null, best = 10;
      for (const p of [...special.map((t) => t.p), ...existing]) {
        const d = off(p);
        if (d < best) { best = d; hit = p; }
      }
      // Atração magnética perpendicular quando a ponta desliza sobre outra reta (vence se estiver perto do pé perpendicular)
      if (overFoot && off(overFoot) < 12 && (!hit || off(overFoot) <= best + 2 || dist(hit, overFoot) < 0.001)) {
        s.snapMark = { kind: "perp", p: overFoot };
        s.lineGuide = buildLineGuide(lineFrom, overFoot, overLine, true, overFoot);
        return [...overFoot];
      }
      if (hit) {
        s.snapMark = special.find((t) => dist(t.p, hit) < 0.001) || null;
        if (lineFrom && dist(lineFrom, hit) > 0.001) {
          if (overLine && !(startLine && sameRef(overLine.ref, startLine.ref)) && dist(hit, overLine.p) < 0.05) {
            const g = buildLineGuide(lineFrom, hit, overLine, false, hit);
            if (g) {
              const isPerp = Math.abs(g.angle - 90) < 0.05;
              s.lineGuide = isPerp ? { ...g, angle: 90, perp: true } : g;
              if (isPerp) s.snapMark = { kind: "perp", p: [...hit] };
            }
          } else if (startLine) {
            const g = buildLineGuide(lineFrom, hit, startLine, false, lineFrom);
            if (g && g.angle > 0.05) {
              const isPerp = Math.abs(g.angle - 90) < 0.05;
              s.lineGuide = isPerp ? { ...g, angle: 90, perp: true } : g;
              if (isPerp) s.snapMark = { kind: "perp", p: [...hit] };
            }
          }
        }
        return [...hit];
      }
      // Deslizando sobre uma reta existente ao desenhar outra reta: mostra o ângulo ao vivo
      if (overLine && !(startLine && sameRef(overLine.ref, startLine.ref))) {
        if (dist(lineFrom, overLine.p) > 0.001) {
          s.lineGuide = buildLineGuide(lineFrom, overLine.p, overLine, false, overLine.p);
        }
        return [...overLine.p];
      }
      // Ao desenhar (e ao arrastar um ponto solto) o ponteiro gruda sobre as linhas e curvas já desenhadas
      if (drawing || (s.drag && lone(s.drag.original))) {
        const onCurve = this.nearestOnSketch(raw, [e.clientX, e.clientY]);
        if (onCurve) {
          if (startLine && dist(lineFrom, onCurve) > 0.001) {
            const g = buildLineGuide(lineFrom, onCurve, startLine, false, lineFrom);
            if (g && g.angle > 0.05) s.lineGuide = g;
          }
          return onCurve;
        }
      }
      // Partindo de uma reta existente: atração magnética em 90° ao sair perpendicularmente dela
      if (startLine && dist(lineFrom, raw) > 0.001) {
        const dx = startLine.b[0] - startLine.a[0], dy = startLine.b[1] - startLine.a[1];
        const len = Math.hypot(dx, dy);
        if (len > 1e-6) {
          const ux = dx / len, uy = dy / len;
          const nx = -uy, ny = ux;
          const wx = raw[0] - lineFrom[0], wy = raw[1] - lineFrom[1];
          const wLen = Math.hypot(wx, wy);
          const projN = wx * nx + wy * ny;
          const perpPt = [round(lineFrom[0] + nx * projN), round(lineFrom[1] + ny * projN)];
          const cosA = Math.min(1, Math.abs(wx * ux + wy * uy) / wLen);
          const rawAngle = Math.acos(cosA) * 180 / Math.PI;
          if (Math.abs(projN) > 0.001 && (off(perpPt) < 12 || Math.abs(90 - rawAngle) <= 3.5)) {
            s.snapMark = { kind: "perp", p: perpPt };
            s.lineGuide = buildLineGuide(lineFrom, perpPt, startLine, true, lineFrom);
            return perpPt;
          }
        }
      }
      const step = this.snap;
      const point = raw.map((v) => round(step ? Math.round(v / step) * step : v));
      const last = s.draft?.type === "path" ? (s.draft.segments.at(-1)?.to || s.draft.start) : null;
      let chosen = point;
      if (last) {
        for (const i of [0, 1]) {
          const aligned = [...point];
          aligned[i] = last[i];
          if (near(aligned)) { chosen = aligned; break; }
        }
      }
      if (startLine && dist(lineFrom, chosen) > 0.001) {
        const g = buildLineGuide(lineFrom, chosen, startLine, false, lineFrom);
        if (g && g.angle > 0.05) {
          const isPerp = Math.abs(g.angle - 90) < 0.05;
          s.lineGuide = isPerp ? { ...g, angle: 90, perp: true } : g;
          if (isPerp) s.snapMark = { kind: "perp", p: [...chosen] };
        }
      }
      return chosen;
    },

    // Pontos especiais do desenho, que atraem o ponteiro e têm símbolo próprio: centros, quadrantes
    // (pontas dos eixos de círculos e elipses), meios de lados e arcos, e focos de elipses
    snapTargets() {
      const s = this.sketch, out = [];
      const add = (kind, p) => out.push({ kind, p: p.map(round) });
      const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const loop of s.loops) {
        if (loop.word) continue;
        if (loop.type === "circle" || loop.type === "ellipse") {
          add("center", [loop.cx, loop.cy]);
          pointsOf(loop).forEach((p) => add("quadrant", p));
          if (loop.type === "ellipse" && Math.abs(loop.rx - loop.ry) > 0.01) {
            // Os focos ficam no eixo maior, a c = √(a² − b²) do centro
            const far = Math.sqrt(Math.abs(loop.rx ** 2 - loop.ry ** 2));
            const angle = (loop.angle * Math.PI) / 180 + (loop.rx > loop.ry ? 0 : Math.PI / 2);
            for (const side of [-1, 1]) add("focus", [loop.cx + side * far * Math.cos(angle), loop.cy + side * far * Math.sin(angle)]);
          }
        } else if (loop.type === "rect") {
          add("center", [loop.x + loop.w / 2, loop.y + loop.h / 2]);
          const corners = pointsOf(loop);
          corners.forEach((p, k) => add("mid", middle(p, corners[(k + 1) % 4])));
        } else if (loop.type === "path") {
          let from = loop.start;
          for (const g of loop.segments) {
            if (g.via) {
              const k = this.geo?.curveOf(from, g);
              if (k?.c) { add("center", k.c); add("mid", this.geo.pointAt(k, 0.5)); }
            } else if (!g.pts) add("mid", middle(from, g.to));
            from = g.to;
          }
          // Polígono regular (lados retos iguais, vértices à mesma distância do meio): tem centro
          const nodes = loop.segments.map((g) => g.to), n = nodes.length;
          if (!loop.open && n > 2 && loop.segments.every((g) => !g.via && !g.pts)) {
            const center = [0, 1].map((i) => nodes.reduce((sum, p) => sum + p[i], 0) / n);
            const same = (values) => Math.max(...values) - Math.min(...values) < 0.01;
            if (same(nodes.map((p) => dist(p, center))) && same(nodes.map((p, k) => dist(p, nodes[(k + 1) % n])))) add("center", center);
          }
        }
      }
      return out;
    },

    // Símbolo do ponto especial em que o ponteiro travou
    snapGlyph({ kind, p }, at) {
      const [x, y] = at(p).split(",").map(Number);
      const shape = kind === "center" ? `<circle cx="${x}" cy="${y}" r="8"/><path d="M${x - 12} ${y}h24M${x} ${y - 12}v24"/>`
        : kind === "quadrant" ? `<path d="M${x} ${y - 9}l9 9-9 9-9-9z"/>`
        : kind === "mid" ? `<path d="M${x} ${y - 9}l9 15h-18z"/>`
        : kind === "perp" ? `<path d="M${x - 8} ${y + 6}h16M${x} ${y + 6}v-14"/>`
        : `<path d="M${x - 7} ${y - 7}l14 14M${x + 7} ${y - 7}l-14 14M${x - 10} ${y}h20M${x} ${y - 10}v20"/>`;
      return `<g class="snap-mark">${shape}</g>`;
    },

    // Segmento reto mais próximo sob o ponteiro (para deslizar sobre retas, mostrar ângulo e travar perpendicular)
    nearestStraight(raw, at) {
      const s = this.sketch;
      let best = null, range = 10;
      const offer = (ref, a, b) => {
        const vx = b[0] - a[0], vy = b[1] - a[1], len2 = vx * vx + vy * vy;
        if (len2 < 1e-12) return;
        const t = Math.max(0, Math.min(1, ((raw[0] - a[0]) * vx + (raw[1] - a[1]) * vy) / len2));
        const p = [a[0] + vx * t, a[1] + vy * t];
        const d = dist(this.view.planeScreen(s.plane, p), at);
        if (d < range) {
          range = d;
          best = { ref, a: [...a], b: [...b], p: [round(p[0]), round(p[1])], dist: d };
        }
      };
      s.loops.forEach((loop, loopIdx) => {
        if (loop.word) return;
        if (loop.type === "rect") {
          const pts = this.outline(loop);
          for (let k = 0; k < 4; k++) offer({ loop: loopIdx, segment: k }, pts[k], pts[k + 1]);
        } else if (loop.type === "path") {
          let from = loop.start;
          loop.segments.forEach((g, segIdx) => {
            if (!g.via && !g.pts) offer({ loop: loopIdx, segment: segIdx }, from, g.to);
            from = g.to;
          });
        }
      });
      return best;
    },

    // Lugar mais próximo sobre alguma linha ou curva, se estiver sob o ponteiro (retas, círculos e
    // arcos são exatos; elipses, splines e cônicas, por amostragem fina)
    nearestOnSketch(raw, at) {
      const s = this.sketch;
      let best = null, range = 10;
      const offer = (p) => {
        const d = dist(this.view.planeScreen(s.plane, p), at);
        if (d < range) { range = d; best = [round(p[0]), round(p[1])]; }
      };
      const onLine = (a, b) => {
        const v = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((raw[0] - a[0]) * v[0] + (raw[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
        offer([a[0] + v[0] * t, a[1] + v[1] * t]);
      };
      const polyline = (points) => points.forEach((p, k) => k && onLine(points[k - 1], p));
      const onCircle = (c, r) => {
        const d = dist(raw, c);
        if (d > 1e-9) offer([c[0] + ((raw[0] - c[0]) * r) / d, c[1] + ((raw[1] - c[1]) * r) / d]);
      };
      const onArc = (from, via, to) => {
        const d = 2 * (from[0] * (via[1] - to[1]) + via[0] * (to[1] - from[1]) + to[0] * (from[1] - via[1]));
        if (Math.abs(d) < 1e-9) return onLine(from, to);
        const [sa, sb, sc] = [from, via, to].map(([x, y]) => x * x + y * y);
        const c = [(sa * (via[1] - to[1]) + sb * (to[1] - from[1]) + sc * (from[1] - via[1])) / d, (sa * (to[0] - via[0]) + sb * (from[0] - to[0]) + sc * (via[0] - from[0])) / d];
        const turn = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
        const full = Math.PI * 2, mod = (v) => ((v % full) + full) % full;
        const sweep = mod(turn(to) - turn(from)), angle = mod(turn(raw) - turn(from));
        // Fora da abertura do arco não vale: as pontas já são pontos de encaixe
        if (mod(turn(via) - turn(from)) <= sweep ? angle <= sweep : angle >= sweep) onCircle(c, dist(c, from));
      };
      for (const loop of s.loops) {
        if (loop.type === "circle") onCircle([loop.cx, loop.cy], loop.r);
        else if (loop.type === "ellipse") polyline(ellipsePoints(loop, 720));
        else if (loop.type === "rect") polyline(this.outline(loop));
        else {
          let from = loop.start;
          for (const g of loop.segments) {
            if (g.pts) polyline(splinePoints(from, g, 64));
            else if (g.via) onArc(from, g.via, g.to);
            else onLine(from, g.to);
            from = g.to;
          }
        }
      }
      return best;
    },

    // Onde está um ponto escolhido ({loop, point})
    pointOfRef(ref) {
      const loop = this.sketch.loops[ref.loop];
      return (loop && pointAtRef(loop, ref.point)) || null;
    },

    touches(point, ref) {
      return onElement(this.sketch.loops, point, ref);
    },

    // O que foi apontado faz parte deste elemento? (o lado, o círculo ou uma das pontas)
    holds(ref, found) {
      if (ref.loop !== found.loop) return false;
      const loop = this.sketch.loops[ref.loop];
      if (ref.point !== undefined) return ref.point === found.point;
      if (found.point === undefined) return ref.segment === found.segment;
      if (whole(loop)) return true;
      if (loop.type === "rect") return false;
      const count = loop.segments.length + (loop.open ? 1 : 0);
      return found.point === ref.segment || found.point === (ref.segment + 1) % count;
    },

    // Move as pontas dos lados escolhidos (os vizinhos esticam) e os círculos escolhidos
    moveGroup(point) {
      const s = this.sketch;
      const { group, from, original } = s.drag;
      const step = this.snap;
      const [du, dv] = [0, 1].map((i) => round(step ? Math.round((point[i] - from[i]) / step) * step : point[i] - from[i]));
      if (!du && !dv && !s.drag.saved) return;
      if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
      const move = (p) => [round(p[0] + du), round(p[1] + dv)];
      let pinned;
      const next = original.map((source, i) => {
        const sides = new Set(group.filter((r) => r.loop === i).map((r) => r.segment));
        if (!group.some((r) => r.loop === i)) return source;
        if (whole(source)) { pinned ||= `o${i}`; return shifted(source, du, dv); }
        if (lone(source)) return shifted(source, du, dv);
        const points = group.filter((r) => r.loop === i && r.point !== undefined).map((r) => r.point);
        sides.delete(undefined);
        if (source.type === "rect" && (sides.size === 4 || !sides.size)) return shifted(source, du, dv);
        const loop = source.type === "rect" ? asPath(source) : clone(source);
        if (loop.word) loop.word.at = move(loop.word.at);
        const count = loop.segments.length + (loop.open ? 1 : 0);
        const moving = new Set([...points, ...[...sides].flatMap((k) => [k, (k + 1) % count])]);
        const nodes = [loop.start, ...loop.segments.map((g) => g.to)].slice(0, count).map((p, n) => (moving.has(n) ? move(p) : p));
        loop.start = nodes[0];
        loop.segments.forEach((g, k) => {
          g.to = nodes[(k + 1) % count];
          if (g.via && sides.has(k)) g.via = move(g.via);
          if (g.pts && sides.has(k)) g.pts = g.pts.map(move);
        });
        pinned ||= `p${i}_${[...moving][0]}`;
        return loop;
      });
      // As restrições continuam valendo; sem solução, o grupo não anda
      this.commit(next, s.constraints, { pinned, loose: true, remember: false });
    },

    // `corners`: também os cantos dos retângulos (Shift + clique e botão direito)
    pickSketch(e, corners) {
      const s = this.sketch;
      const screen = (p) => this.view.planeScreen(s.plane, p);
      const at = [e.clientX, e.clientY];
      const toSegment = (a, b) => {
        const d = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
        return dist(at, [a[0] + d[0] * t, a[1] + d[1] * t]);
      };
      for (let i = s.loops.length - 1; i >= 0; i--) {
        const loop = s.loops[i];
        if (loop.type === "path") {
          const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
          const point = nodes.findIndex((p) => dist(screen(p), at) < 9);
          if (point >= 0) return { loop: i, point: loop.open ? point : point % loop.segments.length };
          for (const [n, g] of loop.segments.entries()) {
            const handle = g.pts ? g.pts.findIndex((p) => dist(screen(p), at) < 9) : -1;
            if (handle >= 0) return { loop: i, segment: n, handle };
          }
          const segment = loop.segments.findIndex((g, n) => {
            const line = this.outline(g.via || g.pts ? { from: nodes[n], ...g } : null) || [nodes[n], g.to];
            return line.some((p, k) => k && toSegment(screen(line[k - 1]), screen(p)) < 7);
          });
          if (segment >= 0) return { loop: i, segment };
        } else {
          if (loop.type === "circle" && dist(screen([loop.cx, loop.cy]), at) < 9) return { loop: i, point: "center" };
          if (loop.type === "rect" && corners) {
            const point = pointsOf(loop).findIndex((p) => dist(screen(p), at) < 9);
            if (point >= 0) return { loop: i, point };
          }
          const line = this.outline(loop);
          const side = line.findIndex((p, k) => k && toSegment(screen(line[k - 1]), screen(p)) < 7);
          if (side > 0) return loop.type === "rect" ? { loop: i, segment: side - 1 } : { loop: i };
        }
      }
      return null;
    },

    // Tudo o que está escolhido: os da seleção por retângulo ou o(s) clicado(s)
    selectedSketch() {
      const s = this.sketch;
      return s.multi?.length ? s.multi : [s.picked, s.extra].filter(Boolean);
    },

    // Um ou dois elementos ficam como no clique (com os botões de restrição); mais, só destacados
    setSketchSelection(refs) {
      const s = this.sketch;
      const few = refs.length <= 2;
      s.picked = (few && refs[0]) || null;
      s.extra = (few && refs[1]) || null;
      s.multi = few ? [] : refs;
    },

    boxSketch({ segmentHits, contains }, box, full, additive, drag) {
      const s = this.sketch;
      if (!drag.base) {
        drag.base = additive ? s.before?.selection || [] : [];
        // O clique que começou o retângulo não conta como clique numa face das peças
        if (s.before) s.refs = s.before.refs;
      }
      const canvas = this.view.el.querySelector("canvas").getBoundingClientRect();
      const screen = (p) => { const q = this.view.planeScreen(s.plane, p); return [q[0] - canvas.left, q[1] - canvas.top]; };
      const all = s.loops.flatMap((loop, i) => (whole(loop) ? [{ loop: i }]
        : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: i, segment }))));
      const hits = all.filter((ref) => {
        const line = this.sideOf(ref).map(screen);
        return full ? line.every((p) => contains(box, p)) : line.some((p, k) => k && segmentHits(line[k - 1], p, box));
      });
      // Pontos: pontas, pontos soltos, cantos de retângulo e centros de círculo (as letras ficam de fora)
      const inside = s.loops.flatMap((loop, i) => {
        if (loop.type === "ellipse" || loop.word) return [];
        const count = loop.type === "circle" ? 1 : loop.type === "rect" ? 4 : loop.segments.length + (loop.open ? 1 : 0);
        return Array.from({ length: count }, (_, n) => ({ loop: i, point: loop.type === "circle" ? "center" : n }));
      }).filter((ref) => contains(box, screen(pointAtRef(s.loops[ref.loop], ref.point))));
      // Sem nenhum lado inteiro dentro, pegar uma ponta vale o ponto, e não os lados que saem dele
      const entire = hits.some((ref) => this.sideOf(ref).map(screen).every((p) => contains(box, p)));
      const sides = entire ? hits : hits.filter((ref) => !inside.some((p) => this.touches(p, ref)));
      const found = [...sides, ...inside.filter((p) => !sides.some((ref) => this.touches(p, ref)))];
      this.setSketchSelection([...drag.base, ...found.filter((h) => !drag.base.some((b) => sameRef(b, h)))]);
      this.renderSketchBar();
      this.drawSketch();
    },

    // Apaga só os lados escolhidos; círculo (ou um ponto escolhido) leva o contorno inteiro
    eraseSketchPick() {
      const s = this.sketch;
      const refs = withoutExtraPoints(this.selectedSketch());
      if (!refs.length) return;
      this.keep();
      const gone = new Map(); // contorno → lados apagados, ou null para o contorno todo
      for (const { loop, segment } of refs) {
        if (segment === undefined || whole(s.loops[loop])) gone.set(loop, null);
        else if (gone.get(loop) !== null) gone.set(loop, (gone.get(loop) || new Set()).add(segment));
      }
      const pieces = [];
      for (const [index, sides] of gone) {
        if (!sides) continue;
        let loop = s.loops[index];
        if (loop.type === "rect") loop = asPath(loop);
        const chain = chainOf(loop, index);
        let list = chain.segments.map((g, k) => ({ g, k, from: k ? chain.segments[k - 1].to : chain.start }));
        // Num contorno fechado, começa logo depois de um lado apagado para os restantes ficarem emendados
        if (!loop.open) {
          const cut = list.findIndex((item) => sides.has(item.k));
          list = [...list.slice(cut + 1), ...list.slice(0, cut + 1)];
        }
        let piece = null;
        for (const { g, k, from } of list) {
          if (sides.has(k)) { piece = null; continue; }
          if (!piece) pieces.push((piece = { start: from, segments: [] }));
          piece.segments.push(g);
        }
      }
      [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set(gone.keys()), pieces);
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    // Traços escolhidos, com as restrições que valem só entre eles
    copySketch() {
      const s = this.sketch;
      const refs = withoutExtraPoints(this.selectedSketch());
      if (!refs.length) return null;
      const taken = new Map(); // contorno → lados, ou null para o contorno todo
      for (const { loop, segment } of refs) {
        if (segment === undefined || whole(s.loops[loop])) taken.set(loop, null);
        else if (taken.get(loop) !== null) taken.set(loop, (taken.get(loop) || new Set()).add(segment));
      }
      const pieces = [], dropped = new Set();
      s.loops.forEach((loop, index) => {
        if (!taken.has(index)) return dropped.add(index);
        const sides = taken.get(index);
        const total = loop.type === "rect" ? 4 : loop.segments?.length;
        if (!sides || sides.size === total) return;
        // Só alguns lados: viram desenhos abertos
        dropped.add(index);
        const chain = chainOf(loop.type === "rect" ? asPath(loop) : loop, index);
        let list = chain.segments.map((g, k) => ({ g, k, from: k ? chain.segments[k - 1].to : chain.start }));
        if (!loop.open) {
          const cut = list.findIndex((item) => !sides.has(item.k));
          list = [...list.slice(cut + 1), ...list.slice(0, cut + 1)];
        }
        let piece = null;
        for (const { g, k, from } of list) {
          if (!sides.has(k)) { piece = null; continue; }
          if (!piece) pieces.push((piece = { start: from, segments: [] }));
          piece.segments.push(g);
        }
      });
      const [loops, constraints] = rebuild(s.loops, s.constraints, dropped, pieces);
      return { sketch: clone({ loops, constraints }) };
    },

    pasteSketch({ loops, constraints }, shift) {
      const s = this.sketch;
      this.keep();
      const base = s.loops.length;
      s.loops.push(...loops.map((l) => shifted(l, shift, -shift)));
      s.constraints.push(...constraints.map((c) => ({ ...c, refs: c.refs.map((r) => ({ ...r, loop: r.loop + base })) })));
      this.setSketchTool("select");
      this.setSketchSelection(loops.flatMap((l, i) => (whole(l) ? [{ loop: base + i }]
        : Array.from({ length: l.type === "rect" ? 4 : l.segments.length }, (_, segment) => ({ loop: base + i, segment })))));
      this.renderSketchBar();
      this.drawSketch();
    },
  });
})();
