// Restrições do esboço, resolvidas pelo PlaneGCS (o solucionador do FreeCAD, em vendor/planegcs).
import { make_gcs_wrapper } from "../../vendor/planegcs/index.js";

let wrapper = null;
export async function loadSolver() {
  wrapper ||= make_gcs_wrapper(new URL("../../vendor/planegcs/planegcs_dist/planegcs.wasm", import.meta.url).href);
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
  if (loop.type === "circle") return { kind: "circle", id: `c${ref.loop}` };
  const n = ref.segment, count = loop.segments.length + (loop.open ? 1 : 0);
  const ends = [`p${ref.loop}_${n}`, `p${ref.loop}_${(n + 1) % count}`];
  return loop.segments[n].via
    ? { kind: "arc", id: `a${ref.loop}_${n}`, center: `m${ref.loop}_${n}`, ends }
    : { kind: "line", id: `l${ref.loop}_${n}`, ends };
}

function constraint(loops, c, index) {
  const [a, b] = c.refs.map((ref) => describe(loops, ref));
  const id = `k${index}`;
  switch (c.type) {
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
  const { list, arcs } = primitives(loops, pinned);
  gcs.clear_data();
  gcs.push_primitives_and_params([...list, ...constraints.flatMap((c, i) => (["angle", "rx", "ry", "gap"].includes(c.type) ? [] : c.type === "depth" ? depth(loops, c, i) : [constraint(loops, c, i)]))]);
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
