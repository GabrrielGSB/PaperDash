// Desenha o esboço na tela: barra de opções, linhas, cotas, símbolos e coordenadas.
// Completa o window.Model3DStudio.
(() => {
  const {
    round, num, dist, kindOf, sameRef, LINES, POLYGONS, SLOTS, SPLINES, lone, cornerCut, arcByCenter, arcTangent, whole, ellipsePoints, pointsOf, GLYPHS,
    pointAtRef,
  } = window.SketchBase;

  Object.assign(window.Model3DStudio, {
    renderSketchBar() {
      const s = this.sketch;
      if (!s.bar) return;
      const field = (label, attr, value) => `<label>${label}<input class="m3d-field" type="text" inputmode="decimal" ${attr} value="${value}"></label>`;
      const btn = (attr, label, extra = "") => `<button type="button" class="m3d-btn ${extra}" ${attr}>${label}</button>`;
      let dims = ""; // as restrições ficam só no menu circular (botão direito)
      const rho = s.tool === "conic" ? this.conicRho : s.tool === "select" && s.picked ? s.loops[s.picked.loop]?.segments?.[s.picked.segment]?.rho : null;
      if (s.picked && s.loops[s.picked.loop]) {
        const loop = s.loops[s.picked.loop];
        // Lado escolhido: o comprimento aparece sobre ele e o Delete apaga só ele
        const side = s.picked.segment !== undefined;
        if (!side) {
          if (loop.type === "ellipse") dims = field("Raio 1", 'data-dim="rx"', round(loop.rx)) + field("Raio 2", 'data-dim="ry"', round(loop.ry)) + field("Ângulo (°)", 'data-dim="angle"', round(loop.angle));
          // Num ponto não se oferece apagar o contorno inteiro (o Delete continua valendo)
          if (s.picked.point === undefined && loop.type !== "circle") dims += btn('data-do="erase"', "Apagar contorno", "danger");
        }
      }
      const fresh = !s.edit || s.kind === "sketch";
      s.bar.innerHTML = `
        <div>
          ${btn('data-do="save"', s.edit ? "Salvar alterações" : "Salvar esboço", "primary")}
          ${btn('data-do="cancel"', "Cancelar")}</div>
        ${s.refs?.length ? `<div>${btn('data-do="project"', `Projetar ${s.refs.length} (P)`)}</div>` : ""}
        ${dims ? `<div>${dims}</div>` : ""}
        ${POLYGONS.includes(s.tool) ? `<div>${field("Lados", "data-sides", this.polygonSides)}</div>` : ""}
        ${rho ? `<div>${field("Rho", "data-rho", String(rho).replace(".", ","))}</div>` : ""}
      `;
      this.showHint(); // sem dica no topo durante o esboço
    },

    // Pontos para desenhar um contorno (arcos viram várias retas)
    outline(loop) {
      if (!loop) return null;
      if (loop.type === "rect") return [...pointsOf(loop), [loop.x, loop.y]];
      if (loop.type === "ellipse") return ellipsePoints(loop);
      if (loop.type === "circle") {
        return Array.from({ length: 65 }, (_, i) => [loop.cx + loop.r * Math.cos((i / 32) * Math.PI), loop.cy + loop.r * Math.sin((i / 32) * Math.PI)]);
      }
      if (loop.pts) return splinePoints(loop.from, loop);
      if (loop.from) {
        // Arco por três pontos
        const [ax, ay] = loop.from, [bx, by] = loop.via, [cx, cy] = loop.to;
        const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
        if (Math.abs(d) < 1e-6) return [loop.from, loop.to];
        const sq = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
        const ux = (sq[0] * (by - cy) + sq[1] * (cy - ay) + sq[2] * (ay - by)) / d;
        const uy = (sq[0] * (cx - bx) + sq[1] * (ax - cx) + sq[2] * (bx - ax)) / d;
        const turn = (p) => Math.atan2(p[1] - uy, p[0] - ux);
        const full = Math.PI * 2, mod = (v) => ((v % full) + full) % full;
        const start = turn(loop.from);
        let sweep = mod(turn(loop.to) - start);
        if (mod(turn(loop.via) - start) > sweep) sweep -= full;
        const r = Math.hypot(ax - ux, ay - uy);
        return Array.from({ length: 33 }, (_, i) => [ux + r * Math.cos(start + (sweep * i) / 32), uy + r * Math.sin(start + (sweep * i) / 32)]);
      }
      const points = [loop.start];
      for (const segment of loop.segments) {
        const from = points.at(-1);
        points.push(...(segment.via || segment.pts ? this.outline({ from, ...segment }).slice(1) : [segment.to]));
      }
      return points;
    },

    drawSketch() {
      const s = this.sketch;
      this.applySmooth();
      if (!s.layer) return; // reconstrução por parâmetros: não há desenho na tela
      if (s?.typed && s.typed.draft !== s.draft) this.closeTyped();
      if (s?.patternBox && s.patternDraft !== s.draft) { s.patternBox.remove(); s.patternBox = null; }
      if (!s?.layer) return;
      // O botão some se foi desligado nas configurações ou se não há peça para cortar
      if (s.importButton) s.importButton.hidden = !this.tableButtonOn("import");
      if (s.cutButton) s.cutButton.hidden = !this.tableButtonOn("intersect") || !this.model.features.some((f) => !this.isFlat(f) && !f.hole);
      const r = this.view.el.getBoundingClientRect();
      const at = (p) => { const q = this.view.planeScreen(s.plane, p); return `${(q[0] - r.left).toFixed(1)},${(q[1] - r.top).toFixed(1)}`; };
      const poly = (points, cls) => `<polyline class="${cls}" points="${points.map(at).join(" ")}"/>`;
      const dot = (p, cls = "node") => { const [x, y] = at(p).split(","); return `<circle class="${cls}" cx="${x}" cy="${y}" r="4"/>`; };
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      const track = (points) => {
        if (!points) return;
        for (const p of points) {
          if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
          if (p[0] < minU) minU = p[0];
          if (p[0] > maxU) maxU = p[0];
          if (p[1] < minV) minV = p[1];
          if (p[1] > maxV) maxV = p[1];
        }
      };
      const loopLines = s.loops.map((loop) => {
        const pts = this.outline(loop);
        track(pts);
        return pts;
      });
      if (s.draft && s.cursor) track([s.cursor]);
      this.view.setActiveSketchBounds?.(s.plane, Number.isFinite(minU) ? { minU, maxU, minV, maxV } : null);
      const axisReach = Math.max(200, this.view.workplaneInfo?.().halfSize || 200);
      let out = poly([[-axisReach, 0], [axisReach, 0]], s.axis === "x" ? "axis main" : "axis") + poly([[0, -axisReach], [0, axisReach]], s.axis === "y" ? "axis main" : "axis");
      s.loops.forEach((loop, i) => {
        const picked = s.picked?.loop === i;
        const style = `loop${loop.construction ? " construction" : ""}${loop.centerline ? " centerline" : ""}`;
        out += poly(loopLines[i], picked && s.picked.segment === undefined && s.picked.point === undefined ? `${style} picked` : style);
        for (const ref of [s.extra?.loop === i ? s.extra : null, loop.type !== "path" && picked ? s.picked : null]) {
          if (!ref) continue;
          const line = this.outline(loop);
          if (ref.point !== undefined) continue;
          if (whole(loop)) out += poly(line, "loop picked");
          else if (ref.segment === undefined) continue;
          else if (loop.type === "rect") out += poly([line[ref.segment], line[ref.segment + 1]], "loop picked");
          else {
            const g = loop.segments[ref.segment], from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
            out += poly(g.via || g.pts ? this.outline({ from, ...g }) : [from, g.to], "loop picked");
          }
        }
        if (loop.type === "path") {
          const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
          if (picked && s.picked.segment !== undefined) {
            const g = loop.segments[s.picked.segment], from = nodes[s.picked.segment];
            out += poly(g.via || g.pts ? this.outline({ from, ...g }) : [from, g.to], "loop picked");
          }
          loop.segments.forEach((g, k) => {
            if (!g.pts || (s.tool !== "select" && !picked)) return;
            // Nos pontos de controle, a linha tracejada mostra o que puxa a curva
            if (g.ctrl || g.rho) out += poly([nodes[k], ...g.pts, g.to], "draft");
            out += g.pts.map((p) => dot(p)).join("");
          });
          const kind = lone(loop) ? "node lone" : "node";
          // As letras de um texto ficam sem os pontos: seriam centenas
          if (!loop.word) out += nodes.map((p, n) => dot(p, picked && s.picked.point === n ? `${kind} picked` : kind)).join("");
        } else if (s.tool === "select" && !loop.word) out += pointsOf(loop).map((p) => dot(p)).join("");
      });
      // O que já não pode se mexer ganha outra cor
      const definition = this.definition();
      if (definition) {
        const chosen = [...this.selectedSketch(), ...(s.hover ? [s.hover] : [])];
        for (const ref of definition.done) {
          if (chosen.some((r) => r.loop === ref.loop && (r.segment === undefined || r.segment === ref.segment))) continue;
          if (ref.point !== undefined) {
            const p = s.loops[ref.loop] && pointAtRef(s.loops[ref.loop], ref.point);
            if (p) out += dot(p, "node defined");
          } else {
            const line = this.sideOf(ref);
            if (line) out += poly(line, s.loops[ref.loop].construction ? "loop construction defined" : "loop defined");
          }
        }
      }
      // Pontos escolhidos (inclusive cantos e centros, que não têm bolinha própria)
      for (const ref of this.selectedSketch()) {
        const p = ref?.point !== undefined && s.loops[ref.loop] && pointAtRef(s.loops[ref.loop], ref.point);
        if (p) out += dot(p, "node picked");
      }
      const d = s.draft, c = s.cursor;
      // Régua: a medida em andamento ou a última medida livre (que não vira cota)
      const ruled = d?.type === "ruler" ? c && [d.a, c] : s.measure;
      if (ruled) {
        const [from, to] = ruled.map((p) => at(p).split(",").map(Number));
        out += poly(ruled, "draft") + ruled.map((p) => dot(p)).join("")
          + `<text x="${(from[0] + to[0]) / 2 + 8}" y="${(from[1] + to[1]) / 2 - 8}">${String(round(dist(...ruled))).replace(".", ",")} mm</text>`;
      }
      if (d?.type === "ruler") {} // já desenhado acima
      else if (d?.type === "path") {
        const last = d.segments.at(-1)?.to || d.start;
        out += poly(this.outline(d), "draft");
        if (c) out += d.end ? poly(this.outline({ from: last, via: c, to: d.end }), "draft") : poly([last, c], "draft");
        out += [d.start, ...d.segments.map((g) => g.to)].map((p) => dot(p)).join("");
      } else if (d?.type === "conic") {
        const [start, end] = d.pts;
        if (!end) out += c ? poly([start, c], "draft") : "";
        else if (c && dist(c, start) > 0.0005 && dist(c, end) > 0.0005) {
          out += poly([start, c, end], "draft") + poly(splinePoints(start, { to: end, pts: [c], rho: this.conicRho }), "draft");
          const [x, y] = at(c).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">rho ${String(this.conicRho).replace(".", ",")}</text>`;
        }
        out += d.pts.map((p) => dot(p)).join("");
      } else if (SPLINES.includes(d?.type)) {
        const points = c && dist(c, d.pts.at(-1)) > 0.0005 ? [...d.pts, c] : d.pts;
        const ctrl = d.type === "splinectl";
        if (ctrl) out += poly(points, "draft");
        if (points.length > 1) out += poly(splinePoints(points[0], { to: points.at(-1), pts: points.slice(1, -1), ctrl }), "draft");
        out += d.pts.map((p) => dot(p)).join("");
      } else if (d?.type === "offset") {
        const typed = s.typed ? num(s.typed.inputs[0].value) : 0;
        const size = c && s.loops[d.loop] ? this.offsetSize(d, c, typed > 0 ? typed : 0) : 0;
        const copy = size && this.geo.offsetLoop(s.loops[d.loop], size);
        out += poly(this.outline(s.loops[d.loop]), "loop picked");
        if (copy) {
          out += poly(this.outline(copy), "draft");
          const [x, y] = at(c).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">${String(round(Math.abs(size))).replace(".", ",")} mm</text>`;
        }
      } else if (d?.type === "pattern") {
        out += this.patternCopies().map((l) => poly(this.outline(l), "draft")).join("");
        if (d.circular) out += dot(d.center);
      } else if (d?.type === "mirror") {
        out += poly([d.a, d.b], "loop picked");
      } else if (d?.type === "divide") {
        out += (d.points || []).map((p) => dot(p, "node picked")).join("");
      } else if (d?.type === "fillet" || d?.type === "chamfer") {
        const size = c ? this.cornerSize(d, c) : 0;
        // Com o valor digitado, o ponteiro já está no lugar exato: sem arredondar pelo passo
        const exact = s.typed && c ? dist(d.p, c) * (d.type === "fillet" ? Math.tan(d.half) : 1) : size;
        const cut = cornerCut(d, round(exact));
        out += dot(d.p);
        if (cut) {
          out += poly(cut.via ? this.outline(cut) : [cut.from, cut.to], "draft") + dot(cut.from) + dot(cut.to);
          const [x, y] = at(c).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">${d.type === "fillet" ? "R " : ""}${String(round(exact)).replace(".", ",")} mm</text>`;
        }
      } else if (d?.type === "arccenter" || d?.type === "arctan") {
        const arc = c && (d.type === "arctan" ? arcTangent(d, c) : d.a && arcByCenter(d, c));
        if (d.type === "arccenter") out += dot(d.c) + (d.a ? dot(d.a) : c ? poly([d.c, c], "draft") : "");
        else out += dot(d.start);
        if (arc) out += poly(this.outline(arc), "draft");
        const radius = arc?.r || (d.type === "arccenter" && !d.a && c ? round(dist(d.c, c)) : null);
        if (radius && c) {
          const [x, y] = at(c).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">R ${String(radius).replace(".", ",")} mm</text>`;
        }
      } else if (d?.type === "circletan") {
        for (const ref of d.refs) out += poly(ref.ends, "loop picked");
        const line = s.mouse && this.pickLine(s.mouse);
        if (line) out += poly(line.ends, "loop picked");
        const raw = s.mouse && this.view.planeLocal(s.plane, s.mouse.clientX, s.mouse.clientY);
        const found = s.typed?.circle ? { circle: s.typed.circle } : raw && this.tangentShape(d, raw, line);
        if (found) {
          out += poly(this.outline(found.circle), "draft");
          const [x, y] = at(raw).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">R ${String(found.circle.r).replace(".", ",")} mm</text>`;
        }
      } else if (d && c) {
        const shape = this.shapeFrom(d, c);
        let label = null;
        if ((d.type === "rect3" || d.type === "circle3" || d.type === "ellipse" || SLOTS.includes(d.type)) && !shape) {
          // Ainda no primeiro lado
          out += poly([d.a, d.b || c], "draft") + dot(d.a);
          label = `${round(dist(d.a, d.b || c))}`;
        } else if (shape) {
          out += poly(this.outline(shape), "draft");
          label = shape.slot ? shape.slot.join(" × ") : shape.sides ? `${shape.sides} lados · R ${shape.r}` : shape.type === "rect" ? `${shape.w} × ${shape.h}` : shape.type === "circle" ? `R ${shape.r}` : shape.type === "ellipse" ? `${shape.rx} × ${shape.ry}`
            : `${round(dist(d.a, d.b))} × ${round(dist(d.b, shape.segments[1].to))}`;
        }
        if (d.type === "rectcenter") out += dot(d.a);
        if (label !== null) {
          const [x, y] = at(c).split(",");
          out += `<text x="${Number(x) + 10}" y="${Number(y) - 10}">${label.replace(/\./g, ",")} mm</text>`;
        }
      }
      if (c && s.tool !== "select") out += dot(c, "cursor");
      // Elementos das peças escolhidos para projetar
      const onScreen = (p) => { const q = this.view.worldScreen(p); return [q[0] - r.left, q[1] - r.top]; };
      const marked = [...s.refs.map((ref) => [ref, "ref"]), ...(s.ghost && !s.refs.some((x) => x.key === s.ghost.key) ? [[s.ghost, "ref ghost"]] : [])];
      for (const [ref, cls] of marked) {
        for (const line of ref.lines) out += `<polyline class="${cls}" points="${line.map((p) => onScreen(p).join(",")).join(" ")}"/>`;
        if (ref.point) { const [x, y] = onScreen(ref.point); out += `<circle class="${cls}" cx="${x}" cy="${y}" r="5"/>`; }
      }
      // Seleção por retângulo
      for (const ref of s.multi || []) {
        const line = ref.point === undefined && this.sideOf(ref);
        if (line) out += poly(line, "loop picked");
      }
      // Lado sob o mouse em destaque
      const hover = s.tool === "select" && !s.drag && s.hover;
      if (hover && !(s.picked && sameRef(s.picked, hover))) {
        const line = this.sideOf(hover);
        if (line) out += poly(line, "hover");
      }
      // Símbolo de cada restrição ao lado do elemento, como no Fusion (do lado oposto ao do comprimento)
      const badges = new Map(); // elemento → restrições que valem nele
      for (const c of s.constraints) {
        if (["angle", "rx", "ry", "gap"].includes(c.type)) continue; // só mede, não ganha símbolo
        // A coincidente ganha um símbolo só, junto do ponto
        for (const ref of c.type === "coincident" ? c.refs.slice(0, 1) : c.type === "smooth" ? c.refs.slice(1) : c.refs) {
          const key = `${ref.loop}:${ref.segment ?? ""}:${ref.point ?? ""}`;
          if (!badges.has(key)) badges.set(key, { ref, types: [] });
          badges.get(key).types.push(c.type);
        }
      }
      for (const { ref, types } of badges.values()) {
        const vertex = ref.point !== undefined && pointAtRef(s.loops[ref.loop], ref.point);
        const line = vertex ? [vertex] : this.sideOf(ref);
        if (!line) continue;
        const points = line.map((p) => at(p).split(",").map(Number));
        let x, y;
        if (vertex) [x, y] = [points[0][0] + 13, points[0][1] - 13];
        else if (points.length === 2) {
          const [a, b] = points;
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const length = Math.hypot(dx, dy) || 1;
          const flip = dx >= 0 ? 1 : -1;
          x = (a[0] + b[0]) / 2 - (dy / length) * 15 * flip;
          y = (a[1] + b[1]) / 2 + (dx / length) * 15 * flip;
        } else {
          // Círculo: no alto; arco: no meio dele
          const middle = s.loops[ref.loop].type === "circle" ? points.reduce((top, p) => (p[1] < top[1] ? p : top)) : points[points.length >> 1];
          [x, y] = [middle[0], middle[1] - 15];
        }
        types.forEach((type, k) => {
          const left = x + (k - (types.length - 1) / 2) * 18 - 8;
          out += `<g class="rule" data-rule="${type}" transform="translate(${left.toFixed(1)},${(y - 8).toFixed(1)})"><rect width="16" height="16" rx="4"/><path d="${GLYPHS[type] || GLYPHS.length}"/></g>`;
        });
      }
      // Comprimento escrito sobre cada lado escolhido
      for (const ref of this.cotasOn() ? this.selectedSketch() : []) {
        if (kindOf(s.loops, ref) !== "line" || s.constraints.some((c) => c.dim && c.type === "length" && sameRef(c.refs[0], ref))) continue;
        const [a, b] = this.sideOf(ref).map((p) => at(p).split(",").map(Number));
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const length = Math.hypot(dx, dy) || 1;
        // Um pouco para o lado de cima da linha
        const flip = dx >= 0 ? 1 : -1;
        const x = (a[0] + b[0]) / 2 + (dy / length) * 14 * flip, y = (a[1] + b[1]) / 2 - (dx / length) * 14 * flip;
        const text = String(round(this.lengthOf(s.loops[ref.loop], ref.segment))).replace(".", ",");
        out += `<text class="len" text-anchor="middle" dominant-baseline="central" x="${x.toFixed(1)}" y="${y.toFixed(1)}" data-loop="${ref.loop}" data-segment="${ref.segment}">${text} mm</text>`;
      }
      // Aparar, estender e quebrar mostram em que traço o clique vai agir
      if (s.stroke?.dragged) {
        for (const piece of s.stroke.pieces.values()) {
          out += poly(Array.from({ length: 33 }, (_, i) => this.geo.pointAt(piece.curve, piece.lo + ((piece.hi - piece.lo) * i) / 32)), "trim-gone");
        }
        out += `<polyline class="trim-path" points="${s.stroke.points.map(([x, y]) => `${(x - r.left).toFixed(1)},${(y - r.top).toFixed(1)}`).join(" ")}"/>`;
      } else if (["trim", "extend", "break"].includes(s.tool) && s.mouse && this.geo) {
        const hit = this.pickCurve(s.mouse);
        if (hit) {
          const [from, to] = s.tool === "trim" ? this.trimRange(hit) : [0, 1];
          out += poly(Array.from({ length: 33 }, (_, i) => this.geo.pointAt(hit.curve, from + ((to - from) * i) / 32)), "loop picked");
        }
      }
      if (s.lineGuide && d && c && LINES.includes(s.tool)) out += this.lineAngleGuide(s.lineGuide, at);
      if (s.snapMark && c && s.tool !== "select" && dist(c, s.snapMark.p) < 0.001) out += this.snapGlyph(s.snapMark, at);
      if (definition && s.loops.some((l) => !l.word)) {
        const box = s.layer.getBoundingClientRect();
        const status = definition.dof ? `Faltam ${definition.dof} ${definition.dof === 1 ? "grau" : "graus"} de liberdade` : "✓ Esboço totalmente definido";
        out += `<text class="definition${definition.dof ? "" : " defined"}" text-anchor="middle" x="${(box.width / 2).toFixed(1)}" y="20">${status}</text>`;
      }
      s.layer.innerHTML = out + this.drawCotas(at);
      this.drawCoords();
    },

    // Caixa envolvente [minU, maxU, minV, maxV] de todos os contornos do esboço
    sketchBounds(loops = this.sketch?.loops) {
      if (!loops?.length) return null;
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (const loop of loops) {
        for (const [u, v] of this.outline(loop)) {
          if (u < minU) minU = u;
          if (u > maxU) maxU = u;
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      return Number.isFinite(minU) ? { minU, maxU, minV, maxV } : null;
    },

    // Ajusta a câmera automaticamente se o esboço ultrapassar a área visível da tela (ignora durante arraste)
    fitSketchToView(opts) {
      const s = this.sketch;
      if (!s || s.drag || !this.view?.fitPlaneBox) return false;
      const bounds = this.sketchBounds(s.loops);
      if (!bounds) return false;
      return !!this.view.fitPlaneBox(s.plane, bounds, opts);
    },

    // Arco de ângulo ao vivo (ou quadradinho de 90°) entre a reta desenhada e a reta de referência
    lineAngleGuide(g, at) {
      const toPt = (p) => at(p).split(",").map(Number);
      const v = toPt(g.vertex);
      const p1 = toPt([g.vertex[0] + g.r1[0], g.vertex[1] + g.r1[1]]);
      const p2 = toPt([g.vertex[0] + g.r2[0], g.vertex[1] + g.r2[1]]);
      const n1 = Math.hypot(p1[0] - v[0], p1[1] - v[1]);
      const n2 = Math.hypot(p2[0] - v[0], p2[1] - v[1]);
      if (n1 < 1e-4 || n2 < 1e-4) return "";
      const u1 = [(p1[0] - v[0]) / n1, (p1[1] - v[1]) / n1];
      const u2 = [(p2[0] - v[0]) / n2, (p2[1] - v[1]) / n2];
      const label = `${String(g.angle).replace(".", ",")}°`;
      if (g.perp) {
        const sz = 12;
        const a = [v[0] + u1[0] * sz, v[1] + u1[1] * sz];
        const b = [v[0] + (u1[0] + u2[0]) * sz, v[1] + (u1[1] + u2[1]) * sz];
        const e = [v[0] + u2[0] * sz, v[1] + u2[1] * sz];
        const bx = u1[0] + u2[0], by = u1[1] + u2[1], bl = Math.hypot(bx, by) || 1;
        const lx = v[0] + (bx / bl) * 28, ly = v[1] + (by / bl) * 28;
        return `<polyline class="angle-guide perp" points="${a[0].toFixed(1)},${a[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)} ${e[0].toFixed(1)},${e[1].toFixed(1)}"/>`
          + `<text class="angle-guide-label perp" text-anchor="middle" dominant-baseline="central" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}">${label}</text>`;
      }
      const R = 24;
      const a1 = Math.atan2(u1[1], u1[0]), a2 = Math.atan2(u2[1], u2[0]);
      let da = a2 - a1;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const aMid = a1 + da / 2;
      const lx = v[0] + Math.cos(aMid) * (R + 14), ly = v[1] + Math.sin(aMid) * (R + 14);
      let arc = "";
      if (Math.abs(da) > 0.03) {
        const sx = v[0] + Math.cos(a1) * R, sy = v[1] + Math.sin(a1) * R;
        const ex = v[0] + Math.cos(a1 + da) * R, ey = v[1] + Math.sin(a1 + da) * R;
        arc = `<path class="angle-guide" d="M${sx.toFixed(1)} ${sy.toFixed(1)} A${R} ${R} 0 0 ${da >= 0 ? 1 : 0} ${ex.toFixed(1)} ${ey.toFixed(1)}"/>`;
      }
      return `${arc}<text class="angle-guide-label" text-anchor="middle" dominant-baseline="central" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}">${label}</text>`;
    },

    // X e Y do que está escolhido, no canto inferior direito: o ponto, o meio da reta, o centro do
    // arco ou do círculo e, num contorno fechado, também o centro da forma
    coordRows() {
      const s = this.sketch;
      const refs = this.selectedSketch();
      const ref = refs[0], loop = ref && s.loops[ref.loop];
      if (!loop || refs.some((r) => r.loop !== ref.loop)) return [];
      if (whole(loop)) return [[loop.type === "circle" ? "Centro do círculo" : "Centro da elipse", [loop.cx, loop.cy], ["cx", "cy"]]];
      const rows = [];
      if (refs.length === 1 && ref.point !== undefined) {
        rows.push(["Ponto", pointAtRef(loop, ref.point), ["px", "py"]]);
      } else if (refs.length === 1 && ref.segment !== undefined) {
        let from, to, via;
        if (loop.type === "rect") [from, to] = this.outline(loop).slice(ref.segment, ref.segment + 2);
        else {
          from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
          ({ to, via } = loop.segments[ref.segment]);
        }
        const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
        if (loop.segments?.[ref.segment].pts) {}
        else if (!via) rows.push(["Centro da reta", middle]);
        else {
          const [ax, ay] = from, [bx, by] = via, [cx, cy] = to;
          const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
          const sq = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
          rows.push(["Centro do arco", Math.abs(d) < 1e-6 ? middle
            : [(sq[0] * (by - cy) + sq[1] * (cy - ay) + sq[2] * (ay - by)) / d, (sq[0] * (cx - bx) + sq[1] * (ax - cx) + sq[2] * (bx - ax)) / d]]);
        }
      }
      if (!loop.open) rows.push(["Centro da forma", this.shapeCenter(loop)]);
      return rows;
    },

    // Centro de área do contorno (nos polígonos com arcos, o das retas que os aproximam)
    shapeCenter(loop) {
      if (loop.type === "rect") return [loop.x + loop.w / 2, loop.y + loop.h / 2];
      const points = [loop.start];
      for (const segment of loop.segments) {
        points.push(...(segment.via || segment.pts ? this.outline({ from: points.at(-1), ...segment }).slice(1) : [segment.to]));
      }
      let area = 0, x = 0, y = 0;
      points.forEach(([u, v], i) => {
        const [nu, nv] = points[(i + 1) % points.length];
        const cross = u * nv - nu * v;
        area += cross;
        x += (u + nu) * cross;
        y += (v + nv) * cross;
      });
      return Math.abs(area) < 1e-9 ? points[0] : [x / (3 * area), y / (3 * area)];
    },

    drawCoords() {
      const s = this.sketch;
      const rows = this.coordRows();
      if (!rows.length) { s.coords?.remove(); s.coords = null; return; }
      if (!s.coords) {
        s.coords = document.createElement("div");
        s.coords.className = "m3d-coords";
        s.coords.addEventListener("change", (e) => {
          e.stopPropagation();
          if (e.target.dataset.dim) this.setSketchDim(e.target.dataset.dim, num(e.target.value));
        });
        this.root.querySelector(".m3d-stage").appendChild(s.coords);
      }
      const text = (v) => String(round(v)).replace(".", ",");
      // Só remonta quando muda o que está sendo mostrado; ao arrastar, apenas os números andam
      const key = rows.map(([label, , dims]) => label + (dims || "")).join("|");
      if (s.coords.dataset.key !== key) {
        s.coords.dataset.key = key;
        s.coords.innerHTML = rows.map(([label, , dims]) => `<div><b>${label}</b>${["X", "Y"].map((axis, i) => `<label>${axis}<input class="m3d-field" type="text" inputmode="decimal" ${dims ? `data-dim="${dims[i]}"` : "readonly tabindex=\"-1\""}></label>`).join("")}</div>`).join("");
      }
      s.coords.querySelectorAll("input").forEach((input, i) => {
        if (input !== document.activeElement) input.value = text(rows[i >> 1][1][i % 2]);
      });
    },
  });
})();
