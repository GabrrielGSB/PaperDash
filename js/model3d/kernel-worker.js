// Kernel da Modelagem 3D (OpenCascade via replicad), fora da thread da tela.
import * as rc from "../../vendor/replicad/replicad.js";
import "./spline.js";
import initOpenCascade from "../../vendor/replicad/replicad_single.js";

const ready = initOpenCascade({
  locateFile: (f) => new URL(`../../vendor/replicad/${f}`, import.meta.url).href,
}).then((oc) => rc.setOC(oc));

const primitive = ({ type, params: p }) => {
  if (type === "box") return rc.makeBaseBox(p.x, p.y, p.z).translate([0, 0, -p.z / 2]);
  if (type === "cylinder") return rc.makeCylinder(p.r, p.h, [0, 0, -p.h / 2]);
  if (type === "sphere") return rc.makeSphere(p.r);
  if (type === "cone") {
    const pen = rc.draw([0, 0]).lineTo([p.r1, 0]);
    if (p.r2 > 0) pen.lineTo([p.r2, p.h]);
    return pen.lineTo([0, p.h]).close().sketchOnPlane("XZ").revolve().translate([0, 0, -p.h / 2]);
  }
  // Perfil de um círculo só: em dois arcos, o toro sairia com duas faces e riscos na divisão
  if (type === "torus") return rc.drawSingleCircle(p.tube).translate(p.r, 0).sketchOnPlane("XZ").revolve();
  throw new Error(`Forma desconhecida: ${type}`);
};

// Lê o STL e fecha um sólido por casca (o importSTL do replicad só aceita um corpo)
function readSTL(buffer) {
  const oc = rc.getOC();
  step("read");
  oc.FS.writeFile("/in.stl", new Uint8Array(buffer));
  const reader = new oc.StlAPI_Reader();
  const raw = new oc.TopoDS_Shell();
  const ok = reader.Read(raw, "in.stl");
  oc.FS.unlink("/in.stl");
  reader.delete();
  if (!ok) throw new Error("arquivo STL inválido");
  // O leitor entrega faces soltas: costura em cascas, uma por corpo
  step("sew");
  const sewing = new oc.BRepBuilderAPI_Sewing(1e-6, true, true, true, false);
  sewing.Add(raw);
  sewing.Perform(new oc.Message_ProgressRange());
  // Junta os triângulos do mesmo plano, para as operações ficarem leves
  step("unify");
  const unify = new oc.ShapeUpgrade_UnifySameDomain(sewing.SewedShape(), true, true, false);
  unify.Build();
  step("solid");
  const solids = [];
  for (const shell of rc.iterTopo(unify.Shape(), "shell")) {
    const maker = new oc.BRepBuilderAPI_MakeSolid();
    maker.Add(shell);
    solids.push(rc.cast(maker.Solid()));
  }
  if (!solids.length) throw new Error("o STL não tem um corpo fechado");
  return solids.length === 1 ? solids[0] : rc.makeCompound(solids);
}

const drawing = (loop) => {
  if (loop.type === "circle") return rc.drawCircle(loop.r).translate(loop.cx, loop.cy);
  if (loop.type === "ellipse") {
    // O motor quer o maior raio primeiro
    const tall = loop.ry > loop.rx;
    return rc.drawEllipse(tall ? loop.ry : loop.rx, tall ? loop.rx : loop.ry).rotate(loop.angle + (tall ? 90 : 0)).translate(loop.cx, loop.cy);
  }
  if (loop.type === "rect") {
    const { x, y, w, h } = loop;
    return rc.draw([x, y]).lineTo([x + w, y]).lineTo([x + w, y + h]).lineTo([x, y + h]).close();
  }
  const pen = rc.draw(loop.start);
  let from = loop.start;
  for (const s of loop.segments) {
    if (s.pts) for (const [c1, c2, end] of globalThis.splineBeziers(from, s)) pen.cubicBezierCurveTo(end, c1, c2);
    else if (s.via) pen.threePointsArcTo(s.to, s.via);
    else pen.lineTo(s.to);
    from = s.to;
  }
  return pen.close();
};

// Um ponto do contorno e um polígono aproximado dele, para saber o que está dentro do quê
const sample = (loop) => {
  if (loop.type === "circle") return Array.from({ length: 32 }, (_, i) => [loop.cx + loop.r * Math.cos((i / 16) * Math.PI), loop.cy + loop.r * Math.sin((i / 16) * Math.PI)]);
  if (loop.type === "ellipse") {
    const a = (loop.angle * Math.PI) / 180;
    return Array.from({ length: 32 }, (_, i) => {
      const u = loop.rx * Math.cos((i / 16) * Math.PI), v = loop.ry * Math.sin((i / 16) * Math.PI);
      return [loop.cx + u * Math.cos(a) - v * Math.sin(a), loop.cy + u * Math.sin(a) + v * Math.cos(a)];
    });
  }
  if (loop.type === "rect") return [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]];
  return [loop.start, ...loop.segments.flatMap((s, n) => (s.pts ? globalThis.splinePoints(n ? loop.segments[n - 1].to : loop.start, s, 8).slice(1)
    : s.via ? [s.via, s.to] : [s.to]))];
};
const inside = ([x, y], polygon) => polygon.reduce((odd, [ax, ay], i) => {
  const [bx, by] = polygon[(i + 1) % polygon.length];
  return (ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd;
}, false);

// Contornos dentro de outros viram furos (e o que está dentro do furo volta a ser sólido)
function profileSolid(loops, make) {
  const polygons = loops.map(sample);
  const depth = polygons.map((p, i) => polygons.filter((q, j) => i !== j && inside(p[0], q)).length);
  let solid = null;
  for (const i of loops.map((_, n) => n).sort((a, b) => depth[a] - depth[b])) {
    const piece = make(drawing(loops[i]).sketchOnPlane("XY"));
    solid = !solid ? piece : depth[i] % 2 ? solid.cut(piece) : solid.fuse(piece);
  }
  return solid;
}

const extruded = ({ loops, h, dir }) => profileSolid(loops, (sketch) => sketch.extrude(h * dir).translate([0, 0, (-h * dir) / 2]));

// O eixo passa pela origem do esboço; o resultado já vem centrado ao longo dele
// (`flip` gira no sentido contrário: o mesmo ângulo em torno do eixo invertido)
const revolved = ({ loops, axis, angle, flip }) => {
  const way = flip ? -1 : 1;
  return profileSolid(loops, (sketch) => sketch.revolve(axis === "x" ? [way, 0, 0] : [0, way, 0], { origin: [0, 0, 0], angle }));
};

// Acabamentos guardam as faces e arestas pela posição relativa na caixa da peça, mais a direção:
// assim a escolha continua valendo quando as medidas de um passo anterior mudam
let lost = 0;
function locate(shape, refs, items, describe) {
  const [min, max] = shape.boundingBox.bounds;
  const diagonal = Math.hypot(...max.map((v, i) => v - min[i])) || 1;
  const candidates = items.map((item) => ({ item, ...describe(item) }));
  const found = new Set();
  for (const ref of refs) {
    const target = ref.at.map((t, i) => min[i] + t * (max[i] - min[i]));
    let best = null, bestCost = 0.3;
    for (const c of candidates) {
      let cost = Math.hypot(...target.map((v, i) => v - c.point[i])) / diagonal;
      if (ref.dir && c.dir) cost += (1 - Math.abs(ref.dir.reduce((sum, v, i) => sum + v * c.dir[i], 0))) * 0.5;
      if (cost < bestCost) { best = c.item; bestCost = cost; }
    }
    if (best) found.add(best);
    else lost++;
  }
  return [...found];
}

const PITCH = { 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5 };

// Rosca simplificada: anéis em dente de serra (não é uma hélice), entrando pela face
function threadTool({ m, depth, at, normal }, shape) {
  const [min, max] = shape.boundingBox.bounds;
  const point = at.map((t, i) => min[i] + t * (max[i] - min[i]));
  const pitch = PITCH[m] || Math.max(0.5, m * 0.15);
  const major = m / 2, minor = Math.max(0.2, (m - 1.0825 * pitch) / 2);
  let pen = rc.draw([0, -depth]).lineTo([minor, -depth]);
  let z = -depth;
  for (; z + pitch <= 1e-6; z += pitch) pen = pen.lineTo([major, z + pitch / 2]).lineTo([minor, z + pitch]);
  if (z < -1e-6) pen = pen.lineTo([minor, 0]);
  let tool = pen.lineTo([minor, 1]).lineTo([0, 1]).close().sketchOnPlane("XZ").revolve();
  const [nx, ny, nz] = normal;
  const angle = (Math.acos(Math.max(-1, Math.min(1, nz))) * 180) / Math.PI;
  if (angle > 0.01) tool = tool.rotate(angle, [0, 0, 0], Math.hypot(nx, ny) > 1e-6 ? [-ny, nx, 0] : [1, 0, 0]);
  return tool.translate(point);
}

async function refined({ type, params: p, children }, meshes) {
  const base = await placed(children[0], meshes);
  if (type === "thread") return base.cut(threadTool(p, base));
  const size = type === "fillet" ? p.r : p.d;
  // Os cantos são lidos na peça original, antes de as arestas mudarem
  const corners = type === "shell" ? [] : findCorners(base, p.corners || [], size);
  let shape = base;
  try {
    if (type === "shell") {
      const faces = locate(base, p.faces, base.faces, (face) => ({ point: face.center.toTuple(), dir: face.normalAt().normalized().toTuple() }));
      if (!faces.length) return base;
      return base.shell({ thickness: p.t, filter: { find: () => faces } });
    }
    const chosen = p.edges && locate(base, p.edges, base.edges, (edge) => ({ point: edge.pointAt(0.5).toTuple(), dir: edge.tangentAt(0.5).normalized().toTuple() }));
    if (!chosen || chosen.length) {
      const pick = chosen ? (edge) => (chosen.some((c) => c.isSame(edge)) ? size : null) : size;
      shape = type === "fillet" ? base.fillet(pick) : base.chamfer(pick);
    }
    for (const corner of corners) shape = shape.cut(cornerTool(type, corner, size));
    return shape;
  } catch (e) {
    throw new Error("o valor é grande demais para essa forma");
  }
}

// Acha os vértices escolhidos e, em cada um, a direção das três arestas retas que saem dele
function findCorners(shape, refs, size) {
  if (!refs.length) return [];
  const edges = shape.edges.map((edge) => ({ edge, ends: [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()] }));
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const vertices = [];
  for (const { ends } of edges) for (const end of ends) if (!vertices.some((v) => distance(v, end) < 1e-4)) vertices.push(end);
  return locate(shape, refs, vertices, (vertex) => ({ point: vertex })).map((vertex) => {
    const directions = [];
    for (const { edge, ends } of edges) {
      const i = ends.findIndex((end) => distance(end, vertex) < 1e-4);
      if (i < 0) continue;
      const other = ends[1 - i], length = distance(vertex, other);
      if (length < 1e-4) continue;
      const u = other.map((v, k) => (v - vertex[k]) / length);
      if (directions.some((d) => distance(d, u) < 1e-4)) continue;
      if (edge.geomType !== "LINE") throw new Error("um canto só pode ser tratado onde se encontram três arestas retas");
      if (size >= length) throw new Error("o valor é maior que a aresta");
      directions.push(u);
    }
    if (directions.length !== 3) throw new Error("um canto só pode ser tratado onde se encontram três arestas retas");
    return { vertex, directions };
  });
}

const solidOf = (faces) => rc.makeSolid(faces.map((points) => rc.makePolygon(points)));

// O material a tirar de um canto, sem mexer no resto das arestas.
// Chanfro: um plano pelos três pontos a "size" do vértice. Filete: o que, dessa mesma ponta, sobra fora
// de uma esfera que toca as três arestas nesses pontos (deixa um arco tangente em cada face).
function cornerTool(type, { vertex, directions: [a, b, c] }, size) {
  const at = (x, y, z) => vertex.map((v, i) => v + a[i] * x + b[i] * y + c[i] * z);
  // A ponta do canto: termina no plano dos três pontos e passa um pouco para fora das faces
  const points = [at(size, 0, 0), at(0, size, 0), at(0, 0, size)];
  const middle = vertex.map((_, i) => (points[0][i] + points[1][i] + points[2][i]) / 3);
  const [p, q, r] = points.map((point) => point.map((v, i) => middle[i] + (v - middle[i]) * 1.6));
  const apex = vertex.map((v, i) => 2 * v - middle[i]);
  const tip = solidOf([[p, q, r], [apex, q, p], [apex, r, q], [apex, p, r]]);
  if (type === "chamfer") return tip;
  // Centro da esfera: (C - V)·u = size para as três direções
  const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const volume = dot(a, cross(b, c));
  if (Math.abs(volume) < 1e-6) throw new Error("as três arestas do canto estão no mesmo plano");
  const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
  const center = vertex.map((v, i) => v + (size * (bc[i] + ca[i] + ab[i])) / volume);
  const radius = Math.sqrt(Math.max(0, dot(center.map((v, i) => v - vertex[i]), center.map((v, i) => v - vertex[i])) - size * size));
  return tip.cut(rc.makeSphere(radius).translate(center));
}

const isStep = (buffer) => new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(80, buffer.byteLength))).includes("ISO-10303");

// STL importado: vira sólido e é centrado na origem, como as outras formas
// Abrir um arquivo grande demora: o resultado fica guardado para os próximos pedidos
const opened = new Map();
const fingerprint = (buffer) => {
  let hash = 2166136261;
  for (const byte of new Uint8Array(buffer)) hash = Math.imul(hash ^ byte, 16777619);
  return `${buffer.byteLength}:${hash >>> 0}`;
};

// Etapa do pedido em andamento, para a barra de progresso
let report = () => {};
const step = (stage) => report(stage);

async function imported(buffer) {
  if (!buffer) throw new Error("O arquivo importado desta peça não foi encontrado.");
  const key = fingerprint(buffer);
  if (!opened.has(key)) {
    opened.set(key, await open(buffer));
    if (opened.size > 4) {
      const [oldest, shape] = opened.entries().next().value;
      opened.delete(oldest);
      shape.delete();
    }
  }
  // Quem usa a forma pode consumi-la: vai sempre uma cópia
  return opened.get(key).clone();
}

async function open(buffer) {
  const shape = isStep(buffer) ? await rc.importSTEP(new Blob([buffer])) : readSTL(buffer);
  const [x, y, z] = shape.boundingBox.center;
  return shape.translate([-x, -y, -z]);
}

const fuseAll = (shapes) => shapes.reduce((a, b) => a.fuse(b));

// "group" une os sólidos e tira os furos; "subtract" tira do primeiro os demais; "intersect" fica só o comum
async function grouped({ params, children }, meshes) {
  const parts = [];
  for (const child of children) parts.push({ hole: !!child.hole, shape: await placed(child, meshes) });
  const shapes = parts.map((p) => p.shape);
  if (params.op === "intersect") return shapes.reduce((a, b) => a.intersect(b));
  if (params.op === "subtract") return shapes.slice(1).reduce((a, b) => a.cut(b), shapes[0]);
  const solids = parts.filter((p) => !p.hole).map((p) => p.shape);
  const holes = parts.filter((p) => p.hole).map((p) => p.shape);
  if (!solids.length) return fuseAll(holes);
  return holes.reduce((a, b) => a.cut(b), fuseAll(solids));
}

// Forma nas coordenadas da própria peça (centrada na origem)
async function build(feature, meshes) {
  let shape;
  if (feature.type === "group") shape = await grouped(feature, meshes);
  else if (feature.type === "mesh") shape = await imported(meshes[feature.params.mesh]);
  else if (feature.type === "extrude") shape = extruded(feature.params);
  else if (feature.type === "revolve") shape = revolved(feature.params);
  else if (["fillet", "chamfer", "shell", "thread"].includes(feature.type)) shape = await refined(feature, meshes);
  else shape = primitive(feature);
  if (feature.mirror) shape = shape.mirror("YZ");
  const k = feature.params.k;
  if (k && k !== 1) shape = shape.scale(k, [0, 0, 0]);
  return shape;
}

// Mesma ordem do Euler "XYZ" do three.js (no ponto: primeiro Z, depois Y, depois X)
async function placed(feature, meshes) {
  let shape = await build(feature, meshes);
  const [rx, ry, rz] = feature.rotation;
  if (rz) shape = shape.rotate(rz, [0, 0, 0], [0, 0, 1]);
  if (ry) shape = shape.rotate(ry, [0, 0, 0], [0, 1, 0]);
  if (rx) shape = shape.rotate(rx, [0, 0, 0], [1, 0, 0]);
  return shape.translate(feature.position);
}

const QUALITY = { tolerance: 0.02, angularTolerance: 0.1 };

async function allPlaced(features, meshes) {
  const shapes = [];
  for (const f of features) shapes.push(await placed(f, meshes));
  return shapes;
}

// Centro e raio do círculo que passa por três pontos
const circleThrough = (a, b, c) => {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const [p, q, r] = [a, b, c].map(([x, y]) => x * x + y * y);
  const center = [(p * (b[1] - c[1]) + q * (c[1] - a[1]) + r * (a[1] - b[1])) / d, (p * (c[0] - b[0]) + q * (a[0] - c[0]) + r * (b[0] - a[0])) / d];
  return { c: center, r: Math.hypot(a[0] - center[0], a[1] - center[1]) };
};

// Superfícies que fecham em si mesmas (cilindro, cone, esfera, toro) têm uma aresta de emenda:
// a mesma aresta aparece duas vezes na própria face. Ela não é um canto da peça, então não é desenhada.
const withoutSeams = (shape, { lines, edgeGroups }) => {
  const oc = rc.getOC();
  const { TopAbs_EDGE, TopAbs_SHAPE } = oc.TopAbs_ShapeEnum;
  const seams = new Set();
  for (const face of shape.faces) {
    const explorer = new oc.TopExp_Explorer(face.wrapped, TopAbs_EDGE, TopAbs_SHAPE);
    const seen = [];
    for (; explorer.More(); explorer.Next()) {
      const edge = explorer.Current();
      if (seen.some((other) => other.IsSame(edge))) seams.add(oc.ReplicadShapeHasher.HashCode(edge, rc.HASH_CODE_MAX));
      seen.push(edge);
    }
    seen.forEach((edge) => edge.delete());
    explorer.delete();
    face.delete();
  }
  if (!seams.size) return { lines, edgeGroups };
  const kept = { lines: [], edgeGroups: [] };
  for (const group of edgeGroups) {
    if (seams.has(group.edgeId)) continue;
    // início e tamanho contam vértices; cada vértice são três números
    kept.edgeGroups.push({ ...group, start: kept.lines.length / 3 });
    for (let i = group.start * 3; i < (group.start + group.count) * 3; i++) kept.lines.push(lines[i]);
  }
  return kept;
};

const handlers = {
  async mesh({ feature, meshes }) {
    lost = 0;
    const shape = await build(feature, meshes);
    try {
      step("draw");
      const mesh = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
      // Peça importada tem uma aresta por triângulo: desenhar todas esconderia a forma
      // STL é só triângulo; STEP tem faces e arestas de verdade
      const imported = feature.type === "mesh" && !isStep(meshes[feature.params.mesh]);
      const edges = imported ? { lines: [] } : withoutSeams(shape, shape.meshEdges({ tolerance: 0.05, angularTolerance: 0.2 }));
      const lines = edges.lines;
      return {
        vertices: Float32Array.from(mesh.vertices),
        normals: Float32Array.from(mesh.normals),
        triangles: Uint32Array.from(mesh.triangles),
        edges: Float32Array.from(lines),
        faceGroups: mesh.faceGroups,
        edgeGroups: imported ? [] : edges.edgeGroups,
        imported,
        lost,
      };
    } finally {
      shape.delete();
    }
  },

  // Valor exato de uma aresta (comprimento), face (área) ou vértice (ângulos entre as arestas)
  async measure({ feature, meshes, kind, ref }) {
    const shape = await build(feature, meshes);
    try {
      if (kind === "edge") {
        const [edge] = locate(shape, [ref], shape.edges, (e) => ({ point: e.pointAt(0.5).toTuple(), dir: e.tangentAt(0.5).normalized().toTuple() }));
        return edge ? { length: edge.length } : null;
      }
      if (kind === "face") {
        const [face] = locate(shape, [ref], shape.faces, (f) => ({ point: f.center.toTuple(), dir: f.normalAt().normalized().toTuple() }));
        if (!face) return null;
        // Além da área: cada lado da face e o ângulo em cada canto dela
        const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
        const sides = [], corners = [];
        for (const edge of face.edges) {
          const middle = edge.pointAt(0.5).toTuple();
          if (sides.some((s) => close(s.middle, middle))) continue;
          sides.push({ middle, length: edge.length });
          const ends = [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()];
          if (close(...ends)) continue; // círculo fechado não tem canto
          ends.forEach((end, i) => {
            const tangent = edge.tangentAt(i).normalized().toTuple();
            let corner = corners.find((c) => close(c.point, end));
            if (!corner) corners.push((corner = { point: end, directions: [] }));
            corner.directions.push(i ? tangent.map((v) => -v) : tangent);
          });
        }
        return {
          area: rc.measureArea(face), sides,
          corners: corners.filter((c) => c.directions.length === 2).map(({ point, directions: [a, b] }) => {
            const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
            return { point, a, b, degrees: (Math.acos(cos) * 180) / Math.PI };
          }),
        };
      }
      const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
      const edges = shape.edges.map((edge) => ({ edge, middle: edge.pointAt(0.5).toTuple(), ends: [edge.pointAt(0).toTuple(), edge.pointAt(1).toTuple()] }));
      const vertices = [];
      for (const { ends } of edges) for (const end of ends) if (!vertices.some((v) => near(v, end))) vertices.push(end);
      const [vertex] = locate(shape, [ref], vertices, (v) => ({ point: v }));
      if (!vertex) return null;
      const directions = [], seen = [];
      for (const { edge, middle, ends } of edges) {
        const i = ends.findIndex((end) => near(end, vertex));
        if (i < 0 || seen.some((m) => near(m, middle))) continue;
        seen.push(middle);
        const tangent = edge.tangentAt(i).normalized().toTuple();
        directions.push(i ? tangent.map((v) => -v) : tangent);
      }
      const angles = [];
      directions.forEach((a, i) => directions.slice(i + 1).forEach((b) => {
        const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
        angles.push({ degrees: (Math.acos(cos) * 180) / Math.PI, a, b });
      }));
      return { angles: angles.slice(0, 6) };
    } finally {
      shape.delete();
    }
  },

  // Tamanho de um STL antes de entrar no modelo (também confere se o arquivo abre)
  async bounds({ buffer }) {
    const shape = await imported(buffer);
    try {
      const [min, max] = shape.boundingBox.bounds;
      return max.map((v, i) => v - min[i]);
    } finally {
      shape.delete();
    }
  },

  // Volume (mm³), área (mm²) e centro de massa, nas coordenadas da própria peça
  async mass({ feature, meshes }) {
    const shape = await build(feature, meshes);
    try {
      const solid = rc.measureShapeVolumeProperties(shape);
      const sign = solid.volume < 0 ? -1 : 1; // STL com as faces viradas
      return { volume: solid.volume * sign, area: rc.measureArea(shape), center: solid.centerOfMass };
    } finally {
      shape.delete();
    }
  },

  // Vistas do desenho técnico: cada direção vira linhas visíveis e ocultas no plano da folha
  async drawing({ features, meshes }) {
    const shapes = await allPlaced(features, meshes);
    const whole = shapes.length === 1 ? shapes[0] : rc.makeCompound(shapes);
    // direção para quem olha e eixo "direita" de cada vista
    const cameras = {
      front: [[0, -1, 0], [1, 0, 0]], top: [[0, 0, 1], [1, 0, 0]],
      left: [[-1, 0, 0], [0, -1, 0]], iso: [[1, -1, 1], [1, 1, 0]],
    };
    const out = {};
    for (const [name, [direction, xAxis]] of Object.entries(cameras)) {
      step(`view:${name}`);
      const camera = new rc.ProjectionCamera([0, 0, 0], direction, xAxis);
      const { visible, hidden } = rc.makeProjectedEdges(whole, camera, name !== "iso");
      const view = { visible: [], hidden: [], circles: [] };
      for (const [list, edges] of [[view.visible, visible], [view.hidden, hidden]]) {
        for (const edge of edges) {
          const at = (t) => {
            const p = edge.pointAt(t);
            const point = [p.x, p.y];
            p.delete();
            return point;
          };
          const type = edge.geomType;
          const steps = type === "LINE" ? 1 : 48;
          const points = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
          list.push(points);
          if (type === "CIRCLE" && list === view.visible) {
            const circle = circleThrough(points[0], points[16], points[32]);
            if (circle) view.circles.push({ ...circle, mid: points[24], angle: (edge.length / circle.r) * (180 / Math.PI) });
          }
          edge.delete();
        }
      }
      camera.delete();
      out[name] = view;
    }
    shapes.forEach((s) => s.delete());
    return out;
  },

  // Triângulos no lugar final, para OBJ e 3MF
  async triangles({ features, meshes }) {
    const out = [];
    for (const f of features) {
      const shape = await placed(f, meshes);
      const mesh = shape.mesh(QUALITY);
      out.push({ name: f.name, vertices: mesh.vertices, triangles: mesh.triangles });
      shape.delete();
    }
    return out;
  },

  async export({ features, meshes, format }) {
    const shapes = await allPlaced(features, meshes);
    try {
      const whole = shapes.length === 1 ? shapes[0] : rc.makeCompound(shapes);
      return format === "step" ? whole.blobSTEP() : whole.blobSTL({ ...QUALITY, binary: true });
    } finally {
      shapes.forEach((s) => s.delete());
    }
  },
};

self.onmessage = async ({ data }) => {
  const { id, op, payload } = data;
  try {
    await ready;
    report = (stage) => self.postMessage({ id, stage });
    self.postMessage({ id, result: await handlers[op](payload) });
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
