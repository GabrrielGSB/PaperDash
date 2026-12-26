// Folha do desenho técnico: onde cada vista fica, cotas, anotações, legenda e lista, sempre em mm de papel.
// Tudo vira uma lista de traços e textos ("tinta"), que sai igual em SVG e em DXF. Não usa a tela.
(() => {
  const SHEETS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
  const MARGIN = 10, BLOCK = { w: 150, h: 30 }, ROW = 6;
  const SCALES = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];
  // Traço: [largura, tracejado]
  const STYLES = {
    outline: [0.35], hidden: [0.18, "1.6 0.8"], center: [0.13, "5 1 1 1"], thin: [0.18], frame: [0.5], hatch: [0.13], cut: [0.5, "7 1.2 1.2 1.2"], symbol: [0.25],
  };
  const scaleName = (s) => (s >= 1 ? `${num(s)}:1` : `1:${num(1 / s)}`);
  const num = (v, digits = 3) => String(Number((Number(v) || 0).toFixed(digits)) || 0).replace(".", ",");
  const n = (v) => Math.round(v * 1000) / 1000 || 0;
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
  const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

  /* ---------------- tinta ---------------- */
  const createInk = () => {
    const list = [];
    const ink = {
      list,
      line: (points, style = "thin", extra = {}) => { if (points.length > 1) list.push({ k: "line", points, style, ...extra }); return ink; },
      fill: (points, color = "#000") => { list.push({ k: "fill", points, color }); return ink; },
      circle(c, r, style = "thin", extra = {}) { list.push({ k: "circle", c, r, style, ...extra }); return ink; },
      text(p, value, { angle = 0, anchor = "middle", size = 3.2, bold = false } = {}) { if (value !== "" && value !== undefined && value !== null) list.push({ k: "text", p, value: String(value), angle, anchor, size, bold }); return ink; },
      open: (attrs) => { list.push({ k: "open", attrs }); return ink; },
      close: () => { list.push({ k: "close" }); return ink; },
    };
    return ink;
  };
  const wide = (value, size) => [...String(value)].reduce((s, c) => s + (/[ilj.,:;'|! ]/.test(c) ? 0.28 : /[mwMW⌀]/.test(c) ? 0.83 : /[A-Z]/.test(c) ? 0.68 : 0.56), 0) * size;
  const arrow = (ink, tip, from) => {
    const u = unit(minus(tip, from)), side = (k) => [tip[0] - u[0] * 2.4 - u[1] * 0.45 * k, tip[1] - u[1] * 2.4 + u[0] * 0.45 * k];
    ink.fill([tip, side(1), side(-1)]);
  };

  /* ---------------- vistas ---------------- */
  // Direção para quem olha e eixo "direita" de cada vista fixa
  const CAMERAS = {
    front: { dir: [0, -1, 0], x: [1, 0, 0], name: "Vista frontal" }, top: { dir: [0, 0, 1], x: [1, 0, 0], name: "Vista superior" },
    left: { dir: [-1, 0, 0], x: [0, -1, 0], name: "Vista lateral esquerda" }, iso: { dir: [1, -1, 1], x: [1, 1, 0], name: "Perspectiva" },
  };
  const axesOf = (camera) => {
    const scale = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
    const z = scale(camera.dir), x0 = camera.x, along = dot3(x0, z), x = scale(x0.map((v, k) => v - z[k] * along));
    return { x, y: cross3(z, x), z };
  };
  // Vista tirada de outra por uma linha (corte ou auxiliar): a → b na vista de origem, vista posta do lado `flip`.
  // 1º diedro: a vista fica do lado para onde se olha, e uma aresta paralela à linha sai com a mesma inclinação
  function cameraFrom(parent, a, b, flip) {
    const { x, y, z } = axesOf(parent), e = unit(minus(b, a)), k = flip ? -1 : 1, side = [-e[1] * k, e[0] * k];
    const at = (u) => x.map((v, i) => v * u[0] + y[i] * u[1]), e3 = at(e);
    return { dir: at(side).map((v) => -v), x: e3.map((v, i) => v * e[0] + z[i] * side[0]), side, point: x.map((v, i) => v * a[0] + y[i] * a[1]) };
  }
  const project = (camera, p) => { const { x, y } = axesOf(camera); return [dot3(p, x), dot3(p, y)]; };

  const boundsOf = (view) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const list of [view.visible, view.hidden]) for (const line of list) for (const [x, y] of line) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return x0 > x1 ? { x: 0, y: 0, w: 0, h: 0 } : { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
  };

  // Trechos de uma linha que ficam dentro do círculo
  function clipCircle(points, c, r) {
    const out = [];
    let now = null;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], d = minus(points[i + 1], a), f = minus(a, c), A = d[0] ** 2 + d[1] ** 2, B = f[0] * d[0] + f[1] * d[1], C = f[0] ** 2 + f[1] ** 2 - r * r, D = B * B - A * C;
      if (!A) continue;
      if (D <= 0) { now = null; continue; }
      const t0 = Math.max(0, (-B - Math.sqrt(D)) / A), t1 = Math.min(1, (-B + Math.sqrt(D)) / A);
      if (t1 - t0 < 1e-9) { now = null; continue; }
      if (!now || t0 > 1e-9) out.push((now = [plus(a, d, t0)]));
      now.push(plus(a, d, t1));
      if (t1 < 1 - 1e-9) now = null;
    }
    return out;
  }
  // Hachura: retas inclinadas que cobrem a área cercada pelos trechos (par-ímpar)
  function hatchLines(segments, spacing, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), turn = ([x, y]) => [x * c + y * s, -x * s + y * c], back = ([u, v]) => [u * c - v * s, u * s + v * c];
    const segs = segments.map(([a, b]) => [turn(a), turn(b)]), low = Math.min(...segs.flat().map((p) => p[1])), high = Math.max(...segs.flat().map((p) => p[1])), out = [];
    if (!Number.isFinite(low) || (high - low) / spacing > 5000) return out;
    for (let v = (Math.floor(low / spacing) + 0.5) * spacing; v < high; v += spacing) {
      const hits = segs.filter(([a, b]) => a[1] > v !== b[1] > v).map(([a, b]) => a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0])).sort((p, q) => p - q);
      for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 1e-6) out.push([back([hits[i], v]), back([hits[i + 1], v])]);
    }
    return out;
  }

  const LETTERS = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const viewName = (def, scale) => (def.type === "section" ? `Corte ${def.letter}-${def.letter}` : def.type === "detail" ? `Detalhe ${def.letter} (${scaleName(scale * def.factor)})` : `Vista ${def.letter}`);

  // Onde cada vista fica na folha e em que escala. `data`: vista → { visible, hidden, … }; `doc`: model.drawing
  function layout(data, doc = {}, rows = 0) {
    let first = null;
    // Sem escala escolhida: diminui até os cortes e detalhes caberem sem ficar por cima das outras vistas
    for (let less = 0; less < 4; less++) {
      const sheet = arrange(data, doc, rows, less);
      first ||= sheet;
      if (!sheet.crowded || doc.scale) return sheet;
    }
    return first;
  }
  function arrange(data, doc, rows, less) {
    const [a, b] = SHEETS[doc.sheet] || SHEETS.A4, W = doc.portrait ? b : a, H = doc.portrait ? a : b;
    const box = Object.fromEntries(Object.keys(CAMERAS).map((k) => [k, boundsOf(data[k] || { visible: [], hidden: [] })]));
    const w = box.front.w, h = box.front.h, d = box.top.h, hide = doc.off || {};
    const fit = Math.min((W - 90) / (w + (hide.left ? 0 : d) || 1), (H - (doc.portrait ? 105 : 75)) / (h + (hide.top ? 0 : d) || 1));
    const step = SCALES.findIndex((s) => s <= fit * 1.0001), scale = doc.scale || SCALES[Math.min(SCALES.length - 1, (step < 0 ? SCALES.length - 1 : step) + less)];
    let crowded = false;
    const left = 32, top = 28, gap = 28, cells = {};
    const block = { x: W - MARGIN - BLOCK.w, y: H - MARGIN - BLOCK.h, w: BLOCK.w, h: BLOCK.h };
    const table = { x: block.x, y: block.y - rows * ROW, w: block.w, h: rows * ROW };
    const taken = [{ x: block.x, y: table.y, w: block.w, h: table.h + block.h }];
    const add = (key, cell) => {
      const move = doc.pos?.[key] || [0, 0], s = cell.scale, b2 = cell.box;
      cell.cx += move[0];
      cell.cy += move[1];
      cell.toSheet = ([u, v]) => [cell.cx + (u - b2.x) * s, cell.cy - (v - b2.y) * s];
      cell.toModel = ([x, y]) => [b2.x + (x - cell.cx) / s, b2.y - (y - cell.cy) / s];
      cells[key] = { key, ...cell };
      taken.push({ x: cell.cx - (b2.w * s) / 2 - 12, y: cell.cy - (b2.h * s) / 2 - 12, w: b2.w * s + 24, h: b2.h * s + 22 });
    };
    if (data.front && !hide.front) add("front", { cx: left + (w * scale) / 2, cy: top + (h * scale) / 2, scale, box: box.front });
    if (data.top && !hide.top) add("top", { cx: left + (w * scale) / 2, cy: top + h * scale + gap + (d * scale) / 2, scale, box: box.top });
    if (data.left && !hide.left) add("left", { cx: left + w * scale + gap + (d * scale) / 2, cy: top + (h * scale) / 2, scale, box: box.left });
    if (data.iso && !hide.iso) {
      const x0 = Math.min(W - 90, left + w * scale + gap), x1 = W - MARGIN - 4, y0 = Math.min(H - 95, top + h * scale + 14), y1 = Math.max(y0 + 25, table.y - 8);
      add("iso", { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale: Math.min(scale, (x1 - x0) / (box.iso.w || 1), (y1 - y0) / (box.iso.h || 1)), box: box.iso });
    }
    // Cortes, auxiliares e detalhes: ao lado da vista de origem ou, sem espaço, no primeiro lugar vago
    for (const def of doc.views || []) {
      const from = cells[def.from] || Object.values(cells)[0], b2 = def.type === "detail" ? { x: def.c[0], y: def.c[1], w: def.r * 2, h: def.r * 2 } : data[def.id] && boundsOf(data[def.id]);
      if (!b2 || !from) continue;
      const s = def.type === "detail" ? from.scale * def.factor : from.scale, half = [(b2.w * s) / 2, (b2.h * s) / 2];
      const side = def.type === "detail" ? [1, 0] : [def.side[0], -def.side[1]], reach = Math.abs(side[0]) * ((from.box.w * from.scale) / 2 + half[0]) + Math.abs(side[1]) * ((from.box.h * from.scale) / 2 + half[1]) + 24;
      const free = ([x, y]) => x - half[0] > MARGIN + 3 && x + half[0] < W - MARGIN - 3 && y - half[1] > MARGIN + 3 && y + half[1] < H - MARGIN - 9 && !taken.some((t) => x + half[0] > t.x && x - half[0] < t.x + t.w && y + half[1] + 8 > t.y && y - half[1] < t.y + t.h);
      const wanted = [from.cx + side[0] * reach, from.cy + side[1] * reach], spots = [wanted];
      for (let y = MARGIN + half[1] + 6; y < H - MARGIN; y += 8) for (let x = MARGIN + half[0] + 6; x < W - MARGIN; x += 8) spots.push([x, y]);
      const inside = [Math.max(MARGIN + half[0] + 3, Math.min(W - MARGIN - half[0] - 3, wanted[0])), Math.max(MARGIN + half[1] + 3, Math.min(H - MARGIN - half[1] - 9, wanted[1]))];
      const near = free(wanted) ? wanted : spots.filter(free).sort((p, q) => dist(p, wanted) - dist(q, wanted))[0], at = near || inside;
      if (!near && !doc.pos?.[def.id]) crowded = true;
      add(def.id, { cx: at[0], cy: at[1], scale: s, box: b2, def, extra: true });
    }
    return { W, H, scale, cells, block, table, crowded };
  }

  /* ---------------- pontos que acompanham o modelo ---------------- */
  // anchors: [{ id, points: [[x,y,z]…] }] vindos do motor. Um ponto escolhido guarda de que peça e de que canto é
  const cameraOf = (key, doc) => { if (CAMERAS[key]) return CAMERAS[key]; const def = (doc.views || []).find((v) => v.id === key); return def && (def.type === "detail" ? cameraOf(def.from, doc) : def.camera); };
  const relative = (view, p) => { const b = boundsOf(view); return [(p[0] - b.x) / (b.w || 1), (p[1] - b.y) / (b.h || 1)]; };
  function refOf(p, key, data, anchors, doc) {
    const camera = cameraOf(key, doc), { z } = axesOf(camera), source = data[(doc.views || []).find((v) => v.id === key && v.type === "detail")?.from || key];
    let best = null;
    for (const a of anchors) a.points.forEach((q, i) => {
      const at = project(camera, moved(q, a.id, key, data)), d = dist(at, p), deep = dot3(q, z);
      if (d < 0.01 && (!best || deep > best.deep + 1e-6)) best = { deep, ref: { f: a.id, i, n: a.points.length, at: inBox(a, q), ...(a.centers?.includes(i) && { center: true }) } };
    });
    return { p: p.map(n), rel: relative(source, p).map(n), ...(best && { ref: best.ref }) };
  }
  // Na vista explodida cada peça está afastada do lugar dela
  const moved = (q, id, key, data) => { const s = data[key]?.shift?.[id]; return s ? q.map((v, k) => v + s[k]) : q; };
  const inBox = (a, q) => {
    const low = [0, 1, 2].map((k) => Math.min(...a.points.map((p) => p[k]))), high = [0, 1, 2].map((k) => Math.max(...a.points.map((p) => p[k])));
    return q.map((v, k) => n((v - low[k]) / (high[k] - low[k] || 1)));
  };
  // Devolve o ponto na vista, onde ele estiver agora; `lost`: a peça dele não existe mais
  function resolve(pt, key, data, anchors, doc) {
    const camera = cameraOf(key, doc);
    if (pt.ref) {
      const a = anchors.find((i) => i.id === pt.ref.f);
      if (!a?.points.length) return { p: pt.p, lost: true };
      const off = (q) => Math.hypot(...inBox(a, q).map((v, k) => v - pt.ref.at[k])), centers = new Set(a.centers), same = a.points[pt.ref.i], center = !!pt.ref.center;
      // Mesma forma: é o mesmo canto. Um furo pode ter andado bastante; um canto que andou demais é outro canto
      if (a.points.length === pt.ref.n && centers.has(pt.ref.i) === center && (center || off(same) < 0.3)) return { p: project(camera, moved(same, a.id, key, data)) };
      const near = a.points.map((q, i) => ({ q, i, d: off(q) })).filter(({ i }) => centers.has(i) === center).sort((x, y) => x.d - y.d)[0];
      if (!near) return { p: pt.p, lost: true };
      return { p: project(camera, moved(near.q, a.id, key, data)), lost: near.d > 0.35 };
    }
    const view = data[(doc.views || []).find((v) => v.id === key && v.type === "detail")?.from || key];
    if (!pt.rel || !view) return { p: pt.p };
    // Ponto de contorno (sem canto): anda com a caixa da vista e gruda na ponta de linha mais próxima
    const b = boundsOf(view), guess = [b.x + pt.rel[0] * b.w, b.y + pt.rel[1] * b.h];
    let best = null;
    for (const line of [...view.visible, ...view.hidden]) for (const q of [line[0], line.at(-1)]) { const d = dist(q, guess); if (!best || d < best.d) best = { q, d }; }
    for (const c of view.circles || []) { const d = dist(c.c, guess); if (!best || d < best.d) best = { q: c.c, d }; }
    return { p: best && best.d < Math.max(b.w, b.h) * 0.06 ? best.q : guess };
  }

  /* ---------------- cotas ---------------- */
  // Valor com o que vem antes, a tolerância e o ajuste, centrado em p
  function label(ink, p, angle, value, item = {}) {
    const main = `${item.prefix || ""}${item.text || value}${item.tol === "pm" && item.up ? ` ±${num(Math.abs(readNum(item.up)))}` : item.tol === "fit" && item.fit ? ` ${item.fit}` : ""}`;
    const sign = (v) => (readNum(v) > 0 ? `+${num(readNum(v))}` : num(readNum(v)).replace("-", "−"));
    if (item.tol !== "updown") return ink.text(p, main, { angle });
    const a = wide(main, 3.2), pair = [sign(item.up), sign(item.low)], b = Math.max(...pair.map((t) => wide(t, 2.1))), rad = (angle * Math.PI) / 180;
    const at = (x, y) => [p[0] + x * Math.cos(rad) - y * Math.sin(rad), p[1] + x * Math.sin(rad) + y * Math.cos(rad)];
    ink.text(at(-(b + 0.8) / 2, 0), main, { angle });
    return ink.text(at((a + b + 0.8) / 2, -1.9), pair[0], { angle, size: 2.1 }).text(at((a + b + 0.8) / 2, 0.4), pair[1], { angle, size: 2.1 });
  }
  const readNum = (v) => parseFloat(String(v ?? "").replace(",", ".").replace("−", "-")) || 0;

  // Cota linear: a e b são os pontos medidos; p e q, as pontas da linha de cota
  function dimension(ink, a, b, p, q, value, item) {
    for (const [from, to] of [[a, p], [b, q]]) if (dist(from, to) >= 0.5) { const u = unit(minus(to, from)); ink.line([plus(from, u), plus(to, u, 1.5)]); }
    let angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
    if (angle > 90 || angle <= -90) angle += angle > 0 ? -180 : 180;
    if (Math.abs(angle - 90) < 1e-6) angle = -90;
    const rad = (angle * Math.PI) / 180, middle = [(p[0] + q[0]) / 2 + Math.sin(rad) * 1.2, (p[1] + q[1]) / 2 - Math.cos(rad) * 1.2];
    ink.line([p, q]);
    if (dist(p, q) < 6) for (const [from, to] of [[p, q], [q, p]]) { const out = plus(from, unit(minus(from, to)), 4); ink.line([from, out]); arrow(ink, from, out); } // sem espaço: setas por fora
    else { arrow(ink, p, q); arrow(ink, q, p); }
    label(ink, middle, angle, value, item);
  }
  // O sentido da cota sai de onde a linha dela foi posta
  function axisFor(points, at) {
    const between = (i) => at[i] >= Math.min(...points.map((p) => p[i])) && at[i] <= Math.max(...points.map((p) => p[i]));
    return between(0) && !between(1) ? "x" : between(1) && !between(0) ? "y" : "free";
  }
  const directionFor = (axis, a, b) => (axis === "x" ? [1, 0] : axis === "y" ? [0, 1] : unit(minus(b, a)));
  // Cantos do ângulo entre duas retas, do lado em que a cota está
  function angleBetween([a1, a2, b1, b2], at) {
    const d1 = unit(minus(a2, a1)), d2 = unit(minus(b2, b1)), det = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(det) < 1e-4) return null;
    const w = minus(b1, a1), t = (w[0] * d2[1] - w[1] * d2[0]) / det, c = plus(a1, d1, t), v = minus(at || plus(plus(c, d1), d2), c);
    const s = (v[0] * d2[1] - v[1] * d2[0]) / det, k = (d1[0] * v[1] - d1[1] * v[0]) / det;
    const u1 = d1.map((x) => x * (s < 0 ? -1 : 1)), u2 = d2.map((x) => x * (k < 0 ? -1 : 1));
    return { c, u1, u2, degrees: (Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]))) * 180) / Math.PI };
  }

  // Símbolos das tolerâncias geométricas numa caixinha de 10 × 10 (y para baixo): traços e círculos [x, y, r]
  const GDT = {
    straight: ["Retitude", [[[1, 5], [9, 5]]]], flat: ["Planeza", [[[1, 8], [3.5, 2], [9, 2], [6.500, 8], [1, 8]]]], round: ["Circularidade", [], [[5, 5, 3.5]]],
    cyl: ["Cilindricidade", [[[0.6, 8.6], [3.2, 1.4]], [[6.8, 8.6], [9.4, 1.4]]], [[5, 5, 2.6]]], line: ["Perfil de linha", [arcPoints(5, 7, 4, 180, 360)]], surf: ["Perfil de superfície", [[...arcPoints(5, 7, 4, 180, 360), [1, 7]]]],
    angle: ["Inclinação", [[[9, 8], [1, 8], [8, 2]]]], perp: ["Perpendicularidade", [[[1, 8.5], [9, 8.5]], [[5, 8.5], [5, 1.5]]]], para: ["Paralelismo", [[[1.8, 9], [4.8, 1]], [[5.2, 9], [8.2, 1]]]],
    pos: ["Posição", [[[0.8, 5], [9.2, 5]], [[5, 0.8], [5, 9.2]]], [[5, 5, 2.7]]], conc: ["Concentricidade", [], [[5, 5, 3.8], [5, 5, 1.9]]], sym: ["Simetria", [[[2.500, 2.5], [7.5, 2.5]], [[1, 5], [9, 5]], [[2.5, 7.5], [7.5, 7.5]]]],
    run: ["Batimento circular", [[[2, 8.5], [8, 1.5]], [[5.4, 2.3], [8, 1.5], [7.8, 4.2]]]], total: ["Batimento total", [[[1, 8.5], [5.5, 2]], [[5, 8.5], [9.5, 2]], [[1, 8.5], [5, 8.500]], [[3.300, 2.700], [5.5, 2], [5.300, 4.300]], [[7.300, 2.700], [9.5, 2], [9.300, 4.300]]]],
  };
  function arcPoints(cx, cy, r, from, to, steps = 24) { return Array.from({ length: steps + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }); }

  // Uma cota ou anotação. `at(pt)`: ponto dela na vista; devolve false quando não há onde desenhar
  function drawItem(ink, item, cell, ctx) {
    const { data, anchors, doc } = ctx, found = (item.pts || []).map((pt) => resolve(pt, item.view, data, anchors, doc)), pts = found.map((f) => f.p);
    const S = cell?.toSheet, lost = found.some((f) => f.lost);
    if (item.view && !cell) return null;
    ink.open({ "data-item": item.id, ...(lost && { class: "lost" }), title: lost ? "A peça ou o canto desta anotação não existe mais" : undefined });
    if (["linear", "chain", "base"].includes(item.type)) {
      const u = directionFor(item.axis, pts[0], pts.at(-1)), side = [-u[1], u[0]], origin = pts[0];
      const off = item.off[0] * side[0] + item.off[1] * side[1], along = (p) => (p[0] - origin[0]) * u[0] + (p[1] - origin[1]) * u[1];
      const foot = (p, level) => plus(plus(origin, u, along(p)), side, level);
      const pairs = item.type === "linear" ? [[pts[0], pts[1]]] : item.type === "base" ? [...pts.slice(1)].sort((a, b) => Math.abs(along(a)) - Math.abs(along(b))).map((p) => [origin, p]) : [...pts].sort((a, b) => along(a) - along(b)).slice(1).map((p, i, rest) => [i ? rest[i - 1] : [...pts].sort((a, b) => along(a) - along(b))[0], p]);
      pairs.forEach(([a, b], i) => {
        const level = off + (item.type === "base" ? (Math.sign(off) || 1) * (i * 7) / cell.scale : 0), value = Math.abs(along(b) - along(a));
        if (value > 1e-6) dimension(ink, S(a), S(b), S(foot(a, level)), S(foot(b, level)), num(value), item);
      });
    } else if (item.type === "angle") {
      const first = angleBetween(pts), found2 = first && angleBetween(pts, plus(first.c, item.off));
      if (found2) {
        const { c, u1, u2, degrees } = found2, C = S(c), r = Math.max(4, Math.hypot(...item.off) * cell.scale), a1 = (Math.atan2(-u1[1], u1[0]) * 180) / Math.PI;
        let sweep = (Math.atan2(-u2[1], u2[0]) * 180) / Math.PI - a1;
        sweep = ((sweep + 540) % 360) - 180;
        const arc = arcPoints(C[0], C[1], r, a1, a1 + sweep, 32);
        ink.line(arc);
        arrow(ink, arc[0], arc[Math.min(3, arc.length - 1)]);
        arrow(ink, arc.at(-1), arc.at(-4));
        // Da peça até o arco, quando ele passa da aresta
        [[pts[0], pts[1], u1, arc[0]], [pts[2], pts[3], u2, arc.at(-1)]].forEach(([p, q, u, tip]) => {
          const far = [p, q].map((v) => ((v[0] - c[0]) * u[0] + (v[1] - c[1]) * u[1]) * cell.scale), top = Math.max(...far), near = Math.max(0, Math.min(...far)), dir = [u[0], -u[1]];
          if (r > top) ink.line([plus(C, dir, Math.max(0, top) + 1), plus(tip, dir, 1.5)]);
          else if (r < near) ink.line([plus(C, dir, near - 1), plus(tip, dir, -1.5)]);
        });
        const mid = ((a1 + sweep / 2) * Math.PI) / 180;
        label(ink, [C[0] + (r + 3) * Math.cos(mid), C[1] + (r + 3) * Math.sin(mid) + 1.1], 0, `${num(degrees, 2)}°`, item);
      }
    } else {
      const tip = item.pts?.length ? S(pts[0]) : null, at = tip ? plus(tip, item.off) : item.at;
      drawNote(ink, item, tip, at, ctx);
    }
    ink.close();
    return { lost };
  }
  function drawNote(ink, item, tip, at, ctx) {
    const side = !tip || at[0] >= tip[0] ? 1 : -1;
    const leader = (end) => { if (tip) { ink.line([tip, end]); arrow(ink, tip, end); } };
    if (item.type === "note") {
      const lines = String(item.text || "Texto").split("\n"), size = item.size || 3.2, w = Math.max(...lines.map((l) => wide(l, size)));
      if (tip) { leader(at); ink.line([at, [at[0] + side * (w + 2), at[1]]]); }
      lines.forEach((l, i) => ink.text([at[0] + side, at[1] - 1 - (tip ? (lines.length - 1 - i) * size * 1.35 : -i * size * 1.35)], l, { anchor: side > 0 ? "start" : "end", size }));
    } else if (item.type === "balloon") {
      const row = ctx.rows?.find((r) => r.tops.includes(item.part) || r.ids.includes(item.part)), u = tip ? unit(minus(at, tip)) : [0, 0];
      if (tip) ink.line([tip, plus(at, u, -4)]).fill(arcPoints(tip[0], tip[1], 0.6, 0, 360, 12));
      ink.circle(at, 4, "symbol", { fill: "#fff" }).text([at[0], at[1] + 1.2], row ? row.n : "?");
    } else if (item.type === "gdt") {
      const cells = [null, `${item.dia ? "⌀" : ""}${item.value || "0,1"}${{ m: " (M)", l: " (L)" }[item.mod] || ""}`, ...String(item.datums || "").split(/[\s,;|]+/).filter(Boolean)], h = 7, widths = cells.map((c) => (c === null ? h : Math.max(h, wide(c, 3.2) + 3))), total = widths.reduce((a, b) => a + b, 0);
      let x = side > 0 ? at[0] : at[0] - total;
      const y = at[1] - h / 2;
      leader(at);
      cells.forEach((c, i) => {
        ink.line([[x, y], [x + widths[i], y], [x + widths[i], y + h], [x, y + h], [x, y]], "symbol");
        if (c === null) {
          const [, strokes, rings = []] = GDT[item.symbol] || GDT.flat, k = 0.5, spot = ([a, b]) => [x + 1 + a * k, y + 1 + b * k];
          strokes.forEach((s) => ink.line(s.map(spot), "symbol"));
          rings.forEach(([a, b, r]) => ink.circle(spot([a, b]), r * k, "symbol"));
        } else ink.text([x + widths[i] / 2, y + 4.7], c);
        x += widths[i];
      });
    } else if (item.type === "datum") {
      // Triângulo na face e a letra na moldura
      const u = tip ? unit(minus(at, tip)) : [0, -1], v = [-u[1], u[0]];
      if (tip) { ink.fill([plus(tip, v, 1.6), plus(tip, v, -1.6), plus(tip, u, 2.8)]); ink.line([plus(tip, u, 2.8), at]); }
      ink.line([[at[0] - 3, at[1] - 3], [at[0] + 3, at[1] - 3], [at[0] + 3, at[1] + 3], [at[0] - 3, at[1] + 3], [at[0] - 3, at[1] - 3]], "symbol", { fill: "#fff" }).text([at[0], at[1] + 1.2], item.letter || "A");
    } else if (item.type === "finish") {
      // Ângulo de 60°: sem traço, livre; com traço em cima, usinado; com círculo, sem retirada de material
      const foot = tip && dist(tip, at) < 12 ? tip : at;
      if (foot === at) leader(at);
      const p = (x, y) => [foot[0] + x, foot[1] - y];
      ink.line([p(-2.3, 4), p(0, 0), p(4.6, 8)], "symbol");
      if (item.kind !== "any" && item.kind !== "none") ink.line([p(-2.3, 4), p(2.3, 4)], "symbol");
      if (item.kind === "none") ink.circle(p(0, 2.7), 1.25, "symbol");
      const value = item.value || "Ra 3,2";
      ink.line([p(4.6, 8), p(6 + wide(value, 2.8), 8)], "symbol").text(p(5.3, 5), value, { anchor: "start", size: 2.8 });
    }
  }

  // Diâmetros (círculos inteiros) e raios (arcos) de uma vista
  function groupCircles(view) {
    const found = new Map(), groups = new Map();
    for (const c of view.circles || []) {
      const key = [c.c[0], c.c[1], c.r].map((v) => v.toFixed(2)).join(), item = found.get(key) || found.set(key, { ...c, angle: 0 }).get(key);
      item.angle += c.angle;
    }
    for (const c of found.values()) {
      const full = c.angle > 350;
      if (!full && c.angle < 30) continue;
      const key = `${full ? "d" : "r"}${c.r.toFixed(2)}`;
      (groups.get(key) || groups.set(key, { full, r: c.r, list: [] }).get(key)).list.push(c);
    }
    return [...groups.values()];
  }
  function circleMarks(ink, view, cell, values) {
    let turn = 0;
    groupCircles(view).forEach(({ full, r, list }, index) => {
      if (full) for (const c of list) { const [x, y] = cell.toSheet(c.c), k = c.r * cell.scale + 2; ink.line([[x - k, y], [x + k, y]], "center").line([[x, y - k], [x, y + k]], "center"); }
      if (!values || index >= 8) return;
      // Chamada inclinada para fora; num arco ela parte do meio dele
      const c = list[0], [x, y] = cell.toSheet(c.c), angle = full ? -((45 + 30 * turn++) * Math.PI) / 180 : Math.atan2(-(c.mid[1] - c.c[1]), c.mid[0] - c.c[0]);
      const u = [Math.cos(angle), Math.sin(angle)], tip = plus([x, y], u, r * cell.scale), elbow = plus(tip, u, 7), side = u[0] >= 0 ? 1 : -1, end = [elbow[0] + side * 3, elbow[1]];
      ink.line([tip, elbow, end]);
      arrow(ink, tip, elbow);
      ink.text([end[0] + side, end[1] + 1.1], `${list.length > 1 ? `${list.length}× ` : ""}${full ? `⌀${num(2 * r)}` : `R${num(r)}`}`, { anchor: side > 0 ? "start" : "end" });
    });
  }

  /* ---------------- legenda e lista ---------------- */
  const FIELDS = [
    [["title", "Título", 90], ["code", "Nº do desenho", 40], ["rev", "Revisão", 20]],
    [["author", "Desenhado por", 45], ["checked", "Verificado por", 45], ["company", "Empresa", 35], ["date", "Data", 25]],
    [["scale", "Escala", 20], ["material", "Material", 40], ["mass", "Massa", 22], ["tolerance", "Tolerância geral", 33], ["sheet", "Folha", 17], ["angle", "1º diedro", 18]],
  ];
  function titleBlock(ink, { block }, fields) {
    ink.open({ "data-block": "title", title: "Clique para editar a legenda" });
    ink.line([[block.x, block.y], [block.x + block.w, block.y], [block.x + block.w, block.y + block.h], [block.x, block.y + block.h], [block.x, block.y]], "frame", { fill: "#fff" });
    FIELDS.forEach((row, r) => {
      const y = block.y + r * 10;
      let x = block.x;
      if (r) ink.line([[x, y], [x + block.w, y]]);
      row.forEach(([key, name, w], i) => {
        if (i) ink.line([[x, y], [x, y + 10]]);
        ink.text([x + 1.2, y + 2.6], name, { anchor: "start", size: 1.9 });
        if (key === "angle") {
          // Símbolo do 1º diedro: o tronco de cone e as duas circunferências
          ink.line([[x + 5, y + 4.400], [x + 5, y + 8.4], [x + 9.500, y + 9.2], [x + 9.5, y + 3.600], [x + 5, y + 4.4]]).circle([x + 13.5, y + 6.4], 2.6).circle([x + 13.5, y + 6.4], 1.8);
        } else {
          const value = String(fields[key] ?? ""), size = Math.min(key === "title" ? 4.2 : 3, ((w - 2.4) / (wide(value, 1) || 1)));
          ink.text([x + 1.2, y + 7.6], value, { anchor: "start", size, bold: key === "title" });
        }
        x += w;
      });
    });
    ink.close();
  }
  const COLUMNS = [["n", "Nº", 10], ["qty", "Qtd.", 11], ["name", "Peça", 71], ["material", "Material", 33], ["code", "Código", 25]];
  // Cabeçalho embaixo, crescendo para cima a partir da legenda
  function partsTable(ink, { table }, rows) {
    if (!table.h) return;
    ink.line([[table.x, table.y], [table.x + table.w, table.y], [table.x + table.w, table.y + table.h], [table.x, table.y + table.h], [table.x, table.y]], "frame", { fill: "#fff" });
    const bottom = table.y + table.h;
    [Object.fromEntries(COLUMNS.map(([k, name]) => [k, name])), ...rows].forEach((row, i) => {
      const y = bottom - (i + 1) * ROW;
      if (i) ink.line([[table.x, y + ROW], [table.x + table.w, y + ROW]]);
      let x = table.x;
      for (const [key, , w] of COLUMNS) {
        const value = String(row[key] ?? "");
        ink.text([key === "n" || key === "qty" ? x + w / 2 : x + 1.2, y + 4.2], value, { anchor: key === "n" || key === "qty" ? "middle" : "start", size: Math.min(2.8, (w - 2) / (wide(value, 1) || 1)), bold: !i });
        x += w;
      }
    });
    let x = table.x;
    for (const [, , w] of COLUMNS.slice(0, -1)) { x += w; ink.line([[x, table.y], [x, bottom]]); }
  }

  /* ---------------- folha inteira ---------------- */
  // ctx: { data, anchors, doc, rows, fields }
  function compose(ctx) {
    const { data, doc } = ctx, sheet = layout(data, doc, doc.table && ctx.rows?.length ? ctx.rows.length + 1 : 0), { W, H, cells } = sheet, ink = createInk(), lost = [];
    ink.line([[MARGIN, MARGIN], [W - MARGIN, MARGIN], [W - MARGIN, H - MARGIN], [MARGIN, H - MARGIN], [MARGIN, MARGIN]], "frame");
    const angles = new Map();
    for (const cell of Object.values(cells)) {
      const { key, def, box, scale } = cell, view = data[def?.type === "detail" ? def.from : key], detail = def?.type === "detail";
      const S = (points) => points.map(cell.toSheet), cut = (lines) => (detail ? lines.flatMap((l) => clipCircle(l, def.c, def.r)) : lines);
      ink.open({ "data-view": key });
      const w = box.w * scale, h = box.h * scale;
      ink.list.push({ k: "area", x: cell.cx - w / 2 - 4, y: cell.cy - h / 2 - 4, w: w + 8, h: h + 13 });
      for (const { id, segs } of view.hatch || []) {
        // Cada peça com a sua inclinação e o seu passo
        if (!angles.has(id)) angles.set(id, angles.size);
        const k = angles.get(id), lines = hatchLines(segs, (2 + (k % 3) * 0.7) / scale, (k % 2 ? -1 : 1) * Math.PI / 4 + (k > 3 ? 0.26 : 0));
        cut(lines).forEach((l) => ink.line(S(l), "hatch"));
      }
      if (!doc.nohidden && key !== "iso" && def?.type !== "section") cut(view.hidden).forEach((l) => ink.line(S(l), "hidden"));
      cut(view.visible).forEach((l) => ink.line(S(l), "outline"));
      if (detail) ink.circle([cell.cx, cell.cy], def.r * scale, "thin");
      ink.text([cell.cx, cell.cy + h / 2 + 6], def ? viewName(def, sheet.cells[def.from]?.scale || scale) : key === "iso" && doc.exploded ? "Vista explodida" : CAMERAS[key].name);
      ink.close();
      if (key !== "iso" && !detail) circleMarks(ink, view, cell, !doc.noauto && !def);
    }
    // De onde saem os cortes, os detalhes e as vistas auxiliares
    for (const def of doc.views || []) {
      const cell = cells[def.from];
      if (!cell || !cells[def.id]) continue;
      if (def.type === "detail") {
        const c = cell.toSheet(def.c), r = def.r * cell.scale;
        ink.circle(c, r, "thin").text([c[0] + r * 0.75 + 1.5, c[1] - r * 0.75 - 1], def.letter, { size: 4, bold: true, anchor: "start" });
        continue;
      }
      const e = unit(minus(def.b, def.a)), b = cell.box, reach = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ([b.x + (x * b.w) / 2 - def.a[0], b.y + (y * b.h) / 2 - def.a[1]])).map((p) => p[0] * e[0] + p[1] * e[1]);
      const look = [def.side[0], -def.side[1]];
      const ends = def.type === "section" ? [Math.min(...reach) - 6 / cell.scale, Math.max(...reach) + 6 / cell.scale] : [0, dist(def.a, def.b)];
      const [p, q] = ends.map((t) => cell.toSheet(plus(def.a, e, t)));
      if (def.type === "section") ink.line([p, q], "cut");
      for (const end of def.type === "section" ? [p, q] : [[(p[0] + q[0]) / 2 - look[0] * 14, (p[1] + q[1]) / 2 - look[1] * 14]]) {
        // A seta aponta para onde se olha
        const tail = plus(end, look, -0.001), tip = plus(end, look, 7);
        ink.line([tail, tip], "symbol");
        arrow(ink, tip, tail);
        ink.text([end[0] - look[0] * 3, end[1] - look[1] * 3 + 1.4], def.letter, { size: 4, bold: true });
      }
    }
    // Dimensões gerais: largura e altura na frontal, profundidade na superior
    if (!doc.noauto) {
      const overall = (key, axis, value) => {
        const cell = cells[key];
        if (!cell || !(value > 1e-6)) return;
        const b = cell.box, [x0, y0] = cell.toSheet([b.x - b.w / 2, b.y + b.h / 2]), [x1, y1] = cell.toSheet([b.x + b.w / 2, b.y - b.h / 2]);
        if (axis === "x") dimension(ink, [x0, y0], [x1, y0], [x0, y0 - 9], [x1, y0 - 9], num(value)); else dimension(ink, [x0, y1], [x0, y0], [x0 - 9, y1], [x0 - 9, y0], num(value));
      };
      if (cells.front) { overall("front", "x", cells.front.box.w); overall("front", "y", cells.front.box.h); }
      if (cells.top) overall("top", "y", cells.top.box.h);
    }
    for (const item of doc.items || []) if (drawItem(ink, item, cells[item.view], ctx)?.lost) lost.push(item.id);
    partsTable(ink, sheet, ctx.rows || []);
    titleBlock(ink, sheet, { ...ctx.fields, scale: scaleName(sheet.scale) });
    return { ...sheet, ink: ink.list, lost };
  }

  const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
  // `clean`: arquivo para fora, sem as marcas de clique
  function toSVG({ W, H, ink }, clean) {
    const path = (points) => `M${points.map((p) => `${n(p[0])} ${n(p[1])}`).join("L")}`, width = (style) => { const [w, dash] = STYLES[style]; return `stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}`; };
    let body = "", inside = false, run = null; // traços seguidos do mesmo tipo saem num caminho só
    // Dentro de uma cota ou anotação, um traço largo e invisível deixa o clique fácil
    const flush = () => { if (run && inside && !clean) body += `<path d="${run.d}" stroke="transparent" stroke-width="3"/>`; if (run) body += `<path d="${run.d}" ${width(run.style)}${run.style === "outline" ? ' stroke-linecap="round" stroke-linejoin="round"' : ""}/>`; run = null; };
    for (const i of ink) {
      if (i.k === "line" && !i.fill) {
        if (run?.style !== i.style) { flush(); run = { style: i.style, d: "" }; }
        run.d += path(i.points);
        continue;
      }
      flush();
      if (i.k === "line") body += `<path d="${path(i.points)}Z" fill="${i.fill}" ${width(i.style)}/>`;
      else if (i.k === "circle") body += `<circle cx="${n(i.c[0])}" cy="${n(i.c[1])}" r="${n(i.r)}" ${width(i.style)}${i.fill ? ` fill="${i.fill}"` : ""}/>`;
      else if (i.k === "fill") body += `<polygon points="${i.points.map((p) => `${n(p[0])},${n(p[1])}`).join(" ")}" fill="${i.color}" stroke="none"/>`;
      else if (i.k === "text") body += `<text x="${n(i.p[0])}" y="${n(i.p[1])}" text-anchor="${i.anchor}"${i.angle ? ` transform="rotate(${n(i.angle)} ${n(i.p[0])} ${n(i.p[1])})"` : ""} font-size="${n(i.size)}"${i.bold ? ' font-weight="700"' : ""} fill="#000" stroke="none">${esc(i.value)}</text>`;
      else if (clean) continue;
      if (i.k === "open") inside = !!i.attrs["data-item"];
      if (i.k === "close") inside = false;
      if (i.k === "area") body += `<rect x="${n(i.x)}" y="${n(i.y)}" width="${n(i.w)}" height="${n(i.h)}" fill="transparent" stroke="none"/>`;
      else if (i.k === "open") body += `<g${Object.entries(i.attrs).filter(([k, v]) => v !== undefined && k !== "title").map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}>${i.attrs.title ? `<title>${esc(i.attrs.title)}</title>` : ""}`;
      else if (i.k === "close") body += "</g>";
    }
    flush();
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" fill="none" stroke="#000" stroke-width="0.18" font-family="Arial, sans-serif"><rect width="${W}" height="${H}" fill="#fff" stroke="none"/>${body}</svg>`;
  }

  /* ---------------- DXF (R12, que todo programa CAD abre) ---------------- */
  // Um arco amostrado volta a ser arco: { c, r, from, to } em graus, ou null
  function arcOf(points) {
    if (points.length < 9) return null;
    const closed = dist(points[0], points.at(-1)) < 1e-6 * (1 + dist(points[0], points[points.length >> 1])), [a, b, c] = [points[0], points[Math.floor(points.length / 3)], points[Math.floor((2 * points.length) / 3)]];
    const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    if (Math.abs(d) < 1e-9) return null;
    const [p, q, r] = [a, b, c].map(([x, y]) => x * x + y * y), o = [(p * (b[1] - c[1]) + q * (c[1] - a[1]) + r * (a[1] - b[1])) / d, (p * (c[0] - b[0]) + q * (a[0] - c[0]) + r * (b[0] - a[0])) / d], R = dist(o, a);
    if (points.some((s) => Math.abs(dist(o, s) - R) > Math.max(1e-4, R * 1e-4))) return null;
    if (closed) return { c: o, r: R, full: true };
    const angle = (s) => (Math.atan2(s[1] - o[1], s[0] - o[0]) * 180) / Math.PI, turn = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0, ends = [angle(points[0]), angle(points.at(-1))];
    if (!turn) ends.reverse();
    return { c: o, r: R, from: (ends[0] + 360) % 360, to: (ends[1] + 360) % 360 };
  }
  const LAYERS = { outline: ["CONTORNO", 7, "CONTINUOUS"], hidden: ["OCULTAS", 8, "HIDDEN"], center: ["EIXOS", 1, "CENTER"], thin: ["COTAS", 3, "CONTINUOUS"], frame: ["FOLHA", 7, "CONTINUOUS"], hatch: ["HACHURA", 9, "CONTINUOUS"], cut: ["CORTE", 1, "CENTER"], symbol: ["ANOTACOES", 3, "CONTINUOUS"], text: ["TEXTO", 3, "CONTINUOUS"] };
  function dxfFile(entities, box) {
    const out = [], put = (...pairs) => { for (let i = 0; i < pairs.length; i += 2) out.push(String(pairs[i]), String(pairs[i + 1])); }, f = (v) => String(Math.round(v * 1e6) / 1e6 || 0);
    put(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$DWGCODEPAGE", 3, "ANSI_1252", 9, "$INSUNITS", 70, 4, 9, "$MEASUREMENT", 70, 1, 9, "$EXTMIN", 10, f(box[0]), 20, f(box[1]), 9, "$EXTMAX", 10, f(box[2]), 20, f(box[3]), 0, "ENDSEC");
    put(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LTYPE", 70, 3);
    for (const [name, about, dashes] of [["CONTINUOUS", "Solid line", []], ["HIDDEN", "_ _ _ _", [1.6, -0.8]], ["CENTER", "____ _ ____", [5, -1, 1, -1]]]) { put(0, "LTYPE", 2, name, 70, 0, 3, about, 72, 65, 73, dashes.length, 40, f(dashes.reduce((s, d) => s + Math.abs(d), 0))); dashes.forEach((d) => put(49, f(d))); }
    put(0, "ENDTAB", 0, "TABLE", 2, "LAYER", 70, Object.keys(LAYERS).length + 1, 0, "LAYER", 2, "0", 70, 0, 62, 7, 6, "CONTINUOUS");
    for (const [name, color, type] of Object.values(LAYERS)) put(0, "LAYER", 2, name, 70, 0, 62, color, 6, type);
    put(0, "ENDTAB", 0, "TABLE", 2, "STYLE", 70, 1, 0, "STYLE", 2, "STANDARD", 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, 2.5, 3, "arial.ttf", 4, "", 0, "ENDTAB", 0, "ENDSEC", 0, "SECTION", 2, "BLOCKS", 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
    for (const e of entities) {
      const layer = LAYERS[e.style][0];
      if (e.k === "arc") {
        if (e.arc.full) put(0, "CIRCLE", 8, layer, 10, f(e.arc.c[0]), 20, f(e.arc.c[1]), 30, 0, 40, f(e.arc.r));
        else put(0, "ARC", 8, layer, 10, f(e.arc.c[0]), 20, f(e.arc.c[1]), 30, 0, 40, f(e.arc.r), 50, f(e.arc.from), 51, f(e.arc.to));
      } else if (e.k === "line" && e.points.length === 2) put(0, "LINE", 8, layer, 10, f(e.points[0][0]), 20, f(e.points[0][1]), 30, 0, 11, f(e.points[1][0]), 21, f(e.points[1][1]), 31, 0);
      else if (e.k === "line") { put(0, "POLYLINE", 8, layer, 66, 1, 70, 0, 10, 0, 20, 0, 30, 0); e.points.forEach((p) => put(0, "VERTEX", 8, layer, 10, f(p[0]), 20, f(p[1]), 30, 0)); put(0, "SEQEND", 8, layer); }
      else if (e.k === "fill") { const p = [e.points[0], e.points[1], e.points[2], e.points[2]]; put(0, "SOLID", 8, layer, ...p.flatMap((q, i) => [10 + i, f(q[0]), 20 + i, f(q[1]), 30 + i, 0])); }
      else if (e.k === "text") {
        const value = e.value.replace(/⌀/g, "%%c").replace(/°/g, "%%d").replace(/±/g, "%%p").replace(/−/g, "-").replace(/×/g, "x");
        const align = { start: 0, middle: 1, end: 2 }[e.anchor];
        put(0, "TEXT", 8, layer, 10, f(e.p[0]), 20, f(e.p[1]), 30, 0, 40, f(e.size * 0.72), 1, value, 50, f(e.angle), 7, "STANDARD", 72, align);
        if (align) put(11, f(e.p[0]), 21, f(e.p[1]), 31, 0);
      }
    }
    put(0, "ENDSEC", 0, "EOF");
    const text = `${out.join("\r\n")}\r\n`;
    // Windows-1252: os acentos do português saem certos em qualquer programa
    return Uint8Array.from(text, (c) => { const code = c.charCodeAt(0); return code < 256 ? code : 63; });
  }
  function toDXF({ W, H, ink }) {
    const up = ([x, y]) => [x, H - y], out = [];
    for (const i of ink) {
      if (i.k === "line") { const points = i.points.map(up), arc = arcOf(points); out.push(arc ? { k: "arc", arc, style: i.style } : { k: "line", points, style: i.style }); }
      else if (i.k === "circle") out.push({ k: "arc", arc: { c: up(i.c), r: i.r, full: true }, style: i.style });
      else if (i.k === "fill") for (let k = 1; k + 1 < i.points.length; k++) out.push({ k: "fill", points: [i.points[0], i.points[k], i.points[k + 1]].map(up), style: "symbol" });
      else if (i.k === "text") out.push({ k: "text", p: up(i.p), value: i.value, angle: -i.angle, anchor: i.anchor, size: i.size, style: "text" });
    }
    return dxfFile(out, [0, 0, W, H]);
  }
  // Só o contorno de uma vista, em tamanho real (corte a laser, por exemplo)
  function viewDXF(view, hidden) {
    const b = boundsOf(view), origin = [b.x - b.w / 2, b.y - b.h / 2], out = [];
    for (const [style, list] of [["outline", view.visible], ["hidden", hidden ? view.hidden : []]]) for (const l of list) { const points = l.map((p) => minus(p, origin)), arc = arcOf(points); out.push(arc ? { k: "arc", arc, style } : { k: "line", points, style }); }
    return dxfFile(out, [0, 0, b.w, b.h]);
  }

  globalThis.DrawingSheet = { SHEETS, SCALES, CAMERAS, FIELDS, GDT, LETTERS, scaleName, num, axesOf, cameraFrom, cameraOf, project, boundsOf, clipCircle, hatchLines, layout, refOf, resolve, axisFor, angleBetween, groupCircles, compose, toSVG, toDXF, viewDXF, arcOf, dist, unit };
})();
