// Restrições do esboço, resolvidas pelo PlaneGCS (o solucionador do FreeCAD, em vendor/planegcs).
import { make_gcs_wrapper } from "../../../../vendor/planegcs/index.js";

let wrapper = null;
export async function loadSolver() {
  wrapper ||= make_gcs_wrapper(new URL("../../../../vendor/planegcs/planegcs_dist/planegcs.wasm", import.meta.url).href);
  return wrapper;
}

const round = (v) => Math.round(v * 10000) / 10000 || 0;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Centro, raio e sentido de um arco dado por três pontos
function arcOf(from, via, to) {
  const [ax, ay] = from, [bx, by] = via, [cx, cy] = to;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const sq = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  const center = [
    (sq[0] * (by - cy) + sq[1] * (cy - ay) + sq[2] * (ay - by)) / d,
    (sq[0] * (cx - bx) + sq[1] * (ax - cx) + sq[2] * (bx - ax)) / d,
  ];
  const ccw = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0;
  return { center, radius: distance(center, from), ccw };
}

// Desenho → primitivas do solucionador. Em contornos, o ponto n é o início do lado n.
function primitives(loops, pinned) {
  const list = [], arcs = [], held = [].concat(pinned || []);
  const point = (id, [x, y], fixed) => list.push({ type: "point", id, x, y, fixed: !!fixed });
  loops.forEach((loop, i) => {
    if (loop.type === "circle") {
      point(`o${i}`, [loop.cx, loop.cy], held.includes(`o${i}`));
      list.push({ type: "circle", id: `c${i}`, c_id: `o${i}`, radius: loop.r });
    }
    if (loop.type !== "path") return;
    // Num contorno aberto (um lado foi apagado) o último ponto não é o primeiro
    const count = loop.segments.length + (loop.open ? 1 : 0);
    const nodes = [loop.start, ...loop.segments.map((s) => s.to)];
    for (let n = 0; n < count; n++) point(`p${i}_${n}`, nodes[n], held.includes(`p${i}_${n}`));
    loop.segments.forEach((segment, n) => {
      const ends = [`p${i}_${n}`, `p${i}_${(n + 1) % count}`];
      if (segment.pts) return; // spline: o solucionador só cuida das pontas
      const arc = segment.via && arcOf(nodes[n], segment.via, segment.to);
      if (!arc) return list.push({ type: "line", id: `l${i}_${n}`, p1_id: ends[0], p2_id: ends[1] });
      // No solucionador o arco é sempre anti-horário
      const [start, end] = arc.ccw ? [nodes[n], segment.to] : [segment.to, nodes[n]];
      const [startId, endId] = arc.ccw ? ends : [ends[1], ends[0]];
      const from = Math.atan2(start[1] - arc.center[1], start[0] - arc.center[0]);
      let to = Math.atan2(end[1] - arc.center[1], end[0] - arc.center[0]);
      if (to <= from) to += Math.PI * 2;
      point(`m${i}_${n}`, arc.center);
      list.push({ type: "arc", id: `a${i}_${n}`, c_id: `m${i}_${n}`, start_id: startId, end_id: endId, start_angle: from, end_angle: to, radius: arc.radius });
      list.push({ type: "arc_rules", id: `r${i}_${n}`, a_id: `a${i}_${n}` });
      arcs.push({ loop: i, segment: n, ccw: arc.ccw });
    });
  });
  return { list, arcs };
}

// Lado apontado por uma referência {loop, segment}; círculo é só {loop}
function describe(loops, ref) {
  const loop = loops[ref.loop];
  if (ref.point !== undefined) return { kind: "point", id: ref.point === "center" ? `o${ref.loop}` : `p${ref.loop}_${ref.point}` };
  if (loop.type === "circle") return { kind: "circle", id: `c${ref.loop}` };
  const n = ref.segment, count = loop.segments.length + (loop.open ? 1 : 0);
  const ends = [`p${ref.loop}_${n}`, `p${ref.loop}_${(n + 1) % count}`];
  return loop.segments[n].via
    ? { kind: "arc", id: `a${ref.loop}_${n}`, center: `m${ref.loop}_${n}`, ends }
    : { kind: "line", id: `l${ref.loop}_${n}`, ends };
}

// Pontos (e raios) que uma restrição "Fixar no lugar" prende onde estão
function anchored(loops, constraints) {
  const points = [], radii = [];
  constraints.forEach((c, i) => {
    if (c.type !== "fixed") return;
    const ref = c.refs[0], loop = loops[ref.loop];
    if (!loop) return;
    if (ref.point !== undefined) return points.push(describe(loops, ref).id);
    if (loop.type === "circle") {
      points.push(`o${ref.loop}`);
      return radii.push({ id: `k${i}`, type: "circle_radius", c_id: `c${ref.loop}`, radius: loop.r });
    }
    if (loop.type !== "path" || ref.segment === undefined) return;
    const side = describe(loops, ref);
    points.push(...side.ends, ...(side.kind === "arc" ? [side.center] : []));
  });
  return { points, radii };
}

function constraint(loops, c, index) {
  const [a, b, axis] = c.refs.map((ref) => describe(loops, ref));
  const id = `k${index}`;
  switch (c.type) {
    case "coincident":
      // Ponto com ponto, ou ponto sobre a reta, o arco ou o círculo
      return b.kind === "point" ? { id, type: "p2p_coincident", p1_id: a.id, p2_id: b.id }
        : b.kind === "line" ? { id, type: "point_on_line_pl", p_id: a.id, l_id: b.id }
        : b.kind === "arc" ? { id, type: "point_on_arc", p_id: a.id, a_id: b.id }
        : { id, type: "point_on_circle", p_id: a.id, c_id: b.id };
    case "concentric": {
      const center = (side) => (side.kind === "circle" ? `o${c.refs[side === a ? 0 : 1].loop}` : side.center);
      return { id, type: "p2p_coincident", p1_id: center(a), p2_id: center(b) };
    }
    case "midpoint": // sobre a reta e à mesma distância das duas pontas
      return [{ id, type: "point_on_line_pl", p_id: a.id, l_id: b.id }, { id: `${id}b`, type: "point_on_perp_bisector_ppp", p_id: a.id, lp1_id: b.ends[0], lp2_id: b.ends[1] }];
    case "collinear": // as duas pontas do segundo lado sobre a reta do primeiro
      return b.ends.map((p, k) => ({ id: `${id}_${k}`, type: "point_on_line_pl", p_id: p, l_id: a.id }));
    case "symmetric": {
      // Um ponto que é o próprio espelho (ponta comum em cima do eixo) só precisa ficar sobre ele
      const mirror = (p1, p2, k) => (p1 === p2 ? { id: `${id}_${k}`, type: "point_on_line_pl", p_id: p1, l_id: axis.id }
        : { id: `${id}_${k}`, type: "p2p_symmetric_ppl", p1_id: p1, p2_id: p2, l_id: axis.id });
      if (a.kind === "point") return mirror(a.id, b.id, 0);
      if (a.kind === "circle") {
        return [mirror(`o${c.refs[0].loop}`, `o${c.refs[1].loop}`, 0), { id: `${id}r`, type: "equal_radius_cc", c1_id: a.id, c2_id: b.id }];
      }
      // Duas retas: cada ponta com a que está mais perto do seu espelho
      const node = (ref, end) => {
        const loop = loops[ref.loop], n = (ref.segment + end) % (loop.segments.length + (loop.open ? 1 : 0));
        return n ? loop.segments[n - 1].to : loop.start;
      };
      const [u, v] = [node(c.refs[2], 0), node(c.refs[2], 1)], d = [v[0] - u[0], v[1] - u[1]];
      const reflect = (p) => {
        const t = ((p[0] - u[0]) * d[0] + (p[1] - u[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1);
        return [2 * (u[0] + d[0] * t) - p[0], 2 * (u[1] + d[1] * t) - p[1]];
      };
      const image = reflect(node(c.refs[0], 0));
      const straight = distance(image, node(c.refs[1], 0)) <= distance(image, node(c.refs[1], 1));
      return [mirror(a.ends[0], b.ends[straight ? 0 : 1], 0), mirror(a.ends[1], b.ends[straight ? 1 : 0], 1)];
    }
    case "horizontal": return { id, type: "horizontal_l", l_id: a.id };
    case "vertical": return { id, type: "vertical_l", l_id: a.id };
    case "parallel": return { id, type: "parallel", l1_id: a.id, l2_id: b.id };
    case "perpendicular": return { id, type: "perpendicular_ll", l1_id: a.id, l2_id: b.id };
    case "equal":
      return a.kind === "circle"
        ? { id, type: "equal_radius_cc", c1_id: a.id, c2_id: b.id }
        : { id, type: "equal_length", l1_id: a.id, l2_id: b.id };
    case "length": return { id, type: "p2p_distance", p1_id: a.ends[0], p2_id: a.ends[1], distance: c.value };
    case "radius": return a.kind === "arc" ? { id, type: "arc_radius", a_id: a.id, radius: c.value } : { id, type: "circle_radius", c_id: a.id, radius: c.value };
    case "tangent": {
      if (a.kind === "circle" && b.kind === "circle") return { id, type: "tangent_cc", c1_id: a.id, c2_id: b.id };
      const [line, curve] = a.kind === "line" ? [a, b] : [b, a];
      if (curve.kind === "circle") return { id, type: "tangent_lc", l_id: line.id, c_id: curve.id };
      // Lado e arco que se encontram: o raio no ponto comum fica perpendicular ao lado
      const shared = line.ends.find((p) => curve.ends.includes(p));
      return shared
        ? { id, type: "perpendicular_pppp", l1p1_id: curve.center, l1p2_id: shared, l2p1_id: line.ends[0], l2p2_id: line.ends[1] }
        : { id, type: "tangent_la", l_id: line.id, a_id: curve.id };
    }
    default: throw new Error(`Restrição desconhecida: ${c.type}`);
  }
}

// Profundidade de um arco: um ponto no meio dele, a essa distância da corda
function depth(loops, c, index) {
  const arc = describe(loops, c.refs[0]);
  const loop = loops[c.refs[0].loop], n = c.refs[0].segment;
  const from = n ? loop.segments[n - 1].to : loop.start, { via, to } = loop.segments[n];
  const { center, radius } = arcOf(from, via, to);
  const chord = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  // meio do arco: do centro, na direção do meio da corda, para o lado onde o arco passa
  let dir = [chord[0] - center[0], chord[1] - center[1]];
  if (Math.hypot(...dir) < 1e-6) dir = [via[0] - center[0], via[1] - center[1]];
  const k = radius / Math.hypot(...dir);
  let top = [center[0] + dir[0] * k, center[1] + dir[1] * k];
  if ((top[0] - chord[0]) * (via[0] - chord[0]) + (top[1] - chord[1]) * (via[1] - chord[1]) < 0) top = [center[0] - dir[0] * k, center[1] - dir[1] * k];
  const q = `q${index}`, line = `h${index}`;
  return [
    { type: "point", id: q, x: top[0], y: top[1], fixed: false },
    { type: "line", id: line, p1_id: arc.ends[0], p2_id: arc.ends[1] },
    { type: "point_on_arc", id: `${q}a`, p_id: q, a_id: arc.id },
    { type: "point_on_perp_bisector_ppp", id: `${q}b`, p_id: q, lp1_id: arc.ends[0], lp2_id: arc.ends[1] },
    { type: "p2l_distance", id: `k${index}`, p_id: q, l_id: line, distance: c.value },
  ];
}

// Devolve o desenho ajustado, ou null quando as restrições não podem valer juntas
export function solve(gcs, loops, constraints, pinned) {
  const fixed = anchored(loops, constraints);
  const { list, arcs } = primitives(loops, [...[].concat(pinned || []), ...fixed.points]);
  gcs.clear_data();
  // "smooth" (curvatura) age no desenho da spline e "fixed" nos pontos acima: nenhuma entra como equação
  gcs.push_primitives_and_params([...list, ...fixed.radii, ...constraints.flatMap((c, i) => (["angle", "rx", "ry", "gap", "fixed", "smooth"].includes(c.type) ? [] : c.type === "depth" ? depth(loops, c, i) : [constraint(loops, c, i)].flat()))]);
  const status = gcs.solve();
  if (status > 1 || gcs.has_gcs_conflicting_constraints()) return null;
  gcs.apply_solution();
  const at = (id) => { const p = gcs.sketch_index.get_primitive(id); return [round(p.x), round(p.y)]; };

  const next = JSON.parse(JSON.stringify(loops));
  next.forEach((loop, i) => {
    if (loop.type === "circle") {
      [loop.cx, loop.cy] = at(`o${i}`);
      loop.r = round(gcs.sketch_index.get_primitive(`c${i}`).radius);
    }
    if (loop.type !== "path") return;
    const count = loop.segments.length + (loop.open ? 1 : 0);
    loop.start = at(`p${i}_0`);
    loop.segments.forEach((segment, n) => {
      segment.to = at(`p${i}_${(n + 1) % count}`);
    });
  });
  for (const { loop, segment } of arcs) {
    const arc = gcs.sketch_index.get_primitive(`a${loop}_${segment}`);
    const center = at(`m${loop}_${segment}`);
    const middle = (arc.start_angle + arc.end_angle) / 2;
    next[loop].segments[segment].via = [round(center[0] + arc.radius * Math.cos(middle)), round(center[1] + arc.radius * Math.sin(middle))];
  }
  // Uma solução que esmaga um lado ou um raio não serve
  const crushed = next.some((loop) => (loop.type === "circle" ? loop.r < 0.0005
    : loop.type === "path" && loop.segments.some((s, n) => !s.pts && distance(n ? loop.segments[n - 1].to : loop.start, s.to) < 0.0005)));
  return crushed ? null : next;
}

/* ---------------- quanto do desenho ainda pode se mexer ---------------- */
// O PlaneGCS não diz quais elementos estão presos, então a conta é feita aqui: cada ponto e raio é
// uma variável, cada restrição que manda na forma é uma equação, e a matriz das derivadas mostra
// quais variáveis ainda podem mudar. Cotas de ângulo e de distância só medem e não entram.
export function analyze(loops, constraints) {
  const v = [], pinned = [], equations = [], shapes = [];
  const add = (...values) => values.map((value) => v.push(value) - 1);
  const point = (p) => add(p[0], p[1]);
  const equation = (uses, f) => equations.push({ uses, f });
  const X = (p) => v[p[0]], Y = (p) => v[p[1]];
  const length = (p, q) => Math.hypot(X(q) - X(p), Y(q) - Y(p));
  // Distância com sinal do ponto m à reta que passa por p e q
  const offLine = (m, p, q) => ((X(q) - X(p)) * (Y(m) - Y(p)) - (Y(q) - Y(p)) * (X(m) - X(p))) / (length(p, q) || 1);
  const horizontal = (p, q) => equation([...p, ...q], () => Y(q) - Y(p));
  const vertical = (p, q) => equation([...p, ...q], () => X(q) - X(p));

  loops.forEach((loop, i) => {
    if (loop.word) return (shapes[i] = null);
    if (loop.type === "circle") return (shapes[i] = { center: point([loop.cx, loop.cy]), r: add(loop.r)[0] });
    if (loop.type === "ellipse") return (shapes[i] = { center: point([loop.cx, loop.cy]), size: add(loop.rx, loop.ry, loop.angle) });
    if (loop.type === "rect") {
      const { x, y, w, h } = loop;
      const nodes = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(point);
      const sides = nodes.map((p, n) => ({ ends: [p, nodes[(n + 1) % 4]], pts: [] }));
      sides.forEach(({ ends }, n) => (n % 2 ? vertical : horizontal)(...ends));
      return (shapes[i] = { nodes, sides });
    }
    const count = loop.segments.length + (loop.open ? 1 : 0);
    const at = [loop.start, ...loop.segments.map((g) => g.to)];
    const nodes = at.slice(0, count).map(point);
    const sides = loop.segments.map((g, n) => {
      const side = { ends: [nodes[n], nodes[(n + 1) % count]], pts: (g.pts || []).map(point) };
      const arc = !g.pts && g.via && arcOf(at[n], g.via, g.to);
      if (arc) {
        side.center = point(arc.center);
        const [p, q] = side.ends, m = side.center;
        equation([...p, ...q, ...m], () => length(m, p) - length(m, q));
      }
      return side;
    });
    shapes[i] = { nodes, sides };
  });
  if (v.length > 600) return null; // grande demais para conferir a cada mudança

  const describeRef = (ref) => {
    const shape = shapes[ref.loop];
    if (!shape) return null;
    if (ref.point !== undefined) {
      const p = ref.point === "center" ? shape.center : shape.nodes?.[ref.point];
      return p && { kind: "point", p };
    }
    if (loops[ref.loop].type === "circle") return { kind: "circle", m: shape.center, r: shape.r };
    const side = shape.sides?.[ref.segment];
    if (!side) return null;
    return side.center ? { kind: "arc", m: side.center, ends: side.ends } : { kind: "line", ends: side.ends, pts: side.pts };
  };
  const radiusOf = (s) => (s.kind === "circle" ? v[s.r] : length(s.m, s.ends[0]));
  const radiusUses = (s) => (s.kind === "circle" ? [s.r] : [...s.m, ...s.ends[0]]);
  const same = (p, q) => equation([...p, ...q], () => X(q) - X(p)) && equation([...p, ...q], () => Y(q) - Y(p));
  const onLine = (p, line) => equation([...p, ...line.ends.flat()], () => offLine(p, ...line.ends));
  const onCurve = (p, curve) => equation([...p, ...curve.m, ...radiusUses(curve)], () => length(curve.m, p) - radiusOf(curve));
  const direction = ([p, q]) => { const n = length(p, q) || 1; return [(X(q) - X(p)) / n, (Y(q) - Y(p)) / n]; };

  constraints.forEach((c) => {
    const [a, b, axis] = c.refs.map(describeRef);
    if (c.type === "fixed") {
      const shape = shapes[c.refs[0].loop];
      if (!a && !(shape?.size)) return;
      const held = shape?.size ? [...shape.center, ...shape.size]
        : a.kind === "point" ? a.p : a.kind === "circle" ? [...a.m, a.r] : [...a.ends.flat(), ...(a.m || []), ...(a.pts || []).flat()];
      held.forEach((k) => { pinned[k] = true; });
      return;
    }
    if (c.type === "rx" || c.type === "ry") {
      const size = shapes[c.refs[0].loop]?.size;
      if (size) pinned[size[c.type === "rx" ? 0 : 1]] = true;
      return;
    }
    if (!a) return;
    const both = () => [...a.ends.flat(), ...b.ends.flat()];
    switch (c.type) {
      case "horizontal": return horizontal(...a.ends);
      case "vertical": return vertical(...a.ends);
      case "length": return equation(a.ends.flat(), () => length(...a.ends));
      case "radius": return equation(radiusUses(a), () => radiusOf(a));
      case "depth": {
        const [p, q] = a.ends, side = offLine(a.m, p, q);
        const sign = Math.sign(side) || 1;
        return equation([...p, ...q, ...a.m], () => length(a.m, p) + sign * offLine(a.m, p, q));
      }
      case "coincident": return b && (b.kind === "point" ? same(a.p, b.p) : b.kind === "line" ? onLine(a.p, b) : onCurve(a.p, b));
      case "midpoint": {
        const [p, q] = b.ends;
        equation([...a.p, ...p, ...q], () => 2 * X(a.p) - X(p) - X(q));
        return equation([...a.p, ...p, ...q], () => 2 * Y(a.p) - Y(p) - Y(q));
      }
      case "concentric": return same(a.m, b.m);
      case "collinear": return b.ends.forEach((p) => onLine(p, a));
      case "parallel": return equation(both(), () => { const u = direction(a.ends), w = direction(b.ends); return u[0] * w[1] - u[1] * w[0]; });
      case "perpendicular": return equation(both(), () => { const u = direction(a.ends), w = direction(b.ends); return u[0] * w[0] + u[1] * w[1]; });
      case "equal": return a.kind === "circle"
        ? equation([a.r, b.r], () => v[a.r] - v[b.r])
        : equation(both(), () => length(...a.ends) - length(...b.ends));
      case "tangent": {
        const [line, curve] = a.kind === "line" ? [a, b] : [b, a];
        if (line.kind !== "line") {
          const outside = length(a.m, b.m) >= Math.max(radiusOf(a), radiusOf(b)) - 1e-6;
          const sign = outside ? 1 : Math.sign(radiusOf(a) - radiusOf(b)) || 1;
          return equation([...a.m, ...b.m, ...radiusUses(a), ...radiusUses(b)], () => length(a.m, b.m) - (outside ? radiusOf(a) + radiusOf(b) : sign * (radiusOf(a) - radiusOf(b))));
        }
        const [p, q] = line.ends;
        const shared = curve.ends && line.ends.find((end) => curve.ends.includes(end));
        if (shared) return equation([...curve.m, ...p, ...q], () => { const u = direction(line.ends); return (X(shared) - X(curve.m)) * u[0] + (Y(shared) - Y(curve.m)) * u[1]; });
        const sign = Math.sign(offLine(curve.m, p, q)) || 1;
        return equation([...curve.m, ...p, ...q, ...radiusUses(curve)], () => sign * offLine(curve.m, p, q) - radiusOf(curve));
      }
      case "symmetric": {
        if (!b || !axis) return;
        const mirror = (p, q) => {
          if (p === q) return onLine(p, axis);
          const uses = [...p, ...q, ...axis.ends.flat()];
          const middle = () => {
            const [s, t] = axis.ends, u = direction(axis.ends);
            return ((X(p) + X(q)) / 2 - X(s)) * u[1] - ((Y(p) + Y(q)) / 2 - Y(s)) * u[0];
          };
          equation(uses, middle);
          equation(uses, () => { const u = direction(axis.ends); return (X(q) - X(p)) * u[0] + (Y(q) - Y(p)) * u[1]; });
        };
        if (a.kind === "point") return mirror(a.p, b.p);
        if (a.kind === "circle") {
          mirror(a.m, b.m);
          return equation([a.r, b.r], () => v[a.r] - v[b.r]);
        }
        // Duas retas: cada ponta com a que está mais perto do seu espelho
        const [s] = axis.ends, u = direction(axis.ends);
        const along = (X(a.ends[0]) - X(s)) * u[0] + (Y(a.ends[0]) - Y(s)) * u[1];
        const image = [2 * (X(s) + u[0] * along) - X(a.ends[0]), 2 * (Y(s) + u[1] * along) - Y(a.ends[0])];
        const gap = (p) => Math.hypot(X(p) - image[0], Y(p) - image[1]);
        const straight = gap(b.ends[0]) <= gap(b.ends[1]);
        mirror(a.ends[0], b.ends[straight ? 0 : 1]);
        return mirror(a.ends[1], b.ends[straight ? 1 : 0]);
      }
      default:
    }
  });

  // Derivadas numéricas e eliminação de Gauss até a forma escalonada reduzida
  const free = v.map((_, k) => k).filter((k) => !pinned[k]);
  const column = new Map(free.map((k, n) => [k, n]));
  const rows = [];
  for (const { uses, f } of equations) {
    const row = new Float64Array(free.length);
    for (const k of new Set(uses)) {
      if (!column.has(k)) continue;
      const value = v[k], h = 1e-6;
      v[k] = value + h;
      const up = f();
      v[k] = value - h;
      const down = f();
      v[k] = value;
      row[column.get(k)] = (up - down) / (2 * h);
    }
    const size = Math.hypot(...row);
    if (size > 1e-6) rows.push(row.map((x) => x / size));
  }
  const pivots = [];
  let rank = 0;
  for (let col = 0; col < free.length && rank < rows.length; col++) {
    let best = rank;
    for (let r = rank + 1; r < rows.length; r++) if (Math.abs(rows[r][col]) > Math.abs(rows[best][col])) best = r;
    if (Math.abs(rows[best][col]) < 1e-6) continue;
    [rows[rank], rows[best]] = [rows[best], rows[rank]];
    const lead = rows[rank], scale = lead[col];
    for (let n = col; n < free.length; n++) lead[n] /= scale;
    for (let r = 0; r < rows.length; r++) {
      const factor = r === rank ? 0 : rows[r][col];
      if (factor) for (let n = col; n < free.length; n++) rows[r][n] -= factor * lead[n];
    }
    pivots[rank++] = col;
  }
  // Presa: variável pivô cuja linha não depende de nenhuma variável solta
  const pivot = new Set(pivots);
  const still = new Set(pivots.filter((col, r) => rows[r].every((x, n) => pivot.has(n) || Math.abs(x) < 1e-6)).map((col) => free[col]));
  const held = (ks) => ks.every((k) => pinned[k] || still.has(k));

  const done = [];
  shapes.forEach((shape, i) => {
    if (!shape) return;
    if (shape.size) { if (held([...shape.center, ...shape.size])) done.push({ loop: i }); return; }
    if (shape.center) { if (held([...shape.center, shape.r])) done.push({ loop: i }); return; }
    shape.sides.forEach((side, segment) => {
      if (held([...side.ends.flat(), ...(side.center || []), ...side.pts.flat()])) done.push({ loop: i, segment });
    });
    shape.nodes.forEach((p, n) => { if (held(p)) done.push({ loop: i, point: n }); });
  });
  return { dof: free.length - rank, done };
}
