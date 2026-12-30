// Malhas de triângulos sem passar pelo motor: ler STL, OBJ e 3MF, reparar, cortar, separar e desenhar.
// Malha: { p: Float64Array com x,y,z de cada vértice, t: Uint32Array com três vértices por triângulo }.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const at = (m, i) => [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]];
export const makeMesh = (p, t) => ({ p: p instanceof Float64Array ? p : Float64Array.from(p), t: t instanceof Uint32Array ? t : Uint32Array.from(t) });

export function bounds(m) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  // Só os vértices em uso
  for (let i = 0; i < m.t.length; i++) {
    for (let k = 0, v = m.t[i] * 3; k < 3; k++) {
      const c = m.p[v + k];
      if (c < min[k]) min[k] = c;
      if (c > max[k]) max[k] = c;
    }
  }
  return m.t.length ? [min, max] : [[0, 0, 0], [0, 0, 0]];
}
export const diagonal = (m) => { const [a, b] = bounds(m); return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; };

// Normal com o tamanho do dobro da área
export const normalOf = (m, i) => {
  const { p, t } = m, a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, c = t[i * 3 + 2] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
};

/* ---------------- montar ---------------- */
// Junta vértices a menos de `tolerance` e tira os que ninguém usa e os triângulos sem área
export function weld(m, tolerance) {
  const tol = Math.max(tolerance, 1e-12), h = tol * 2;
  const count = m.p.length / 3;
  let size = 1;
  while (size < count * 2) size *= 2;
  const head = new Int32Array(size).fill(-1), next = [], out = [], map = new Int32Array(count).fill(-1);
  const slot = (x, y, z) => ((Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)) >>> 0) & (size - 1);
  // Coordenada da célula em 32 bits: só serve para espalhar, a distância é que decide
  const cell = (v) => { const c = Math.floor(v / h); return c - Math.floor(c / 4294967296) * 4294967296; };
  const find = (x, y, z) => {
    let best = -1, distance = tol * tol;
    const ax = [cell(x - tol), cell(x + tol)], ay = [cell(y - tol), cell(y + tol)], az = [cell(z - tol), cell(z + tol)];
    for (let i = 0; i < (ax[0] === ax[1] ? 1 : 2); i++) for (let j = 0; j < (ay[0] === ay[1] ? 1 : 2); j++) for (let k = 0; k < (az[0] === az[1] ? 1 : 2); k++) {
      for (let v = head[slot(ax[i], ay[j], az[k])]; v >= 0; v = next[v]) {
        const d = (out[v * 3] - x) ** 2 + (out[v * 3 + 1] - y) ** 2 + (out[v * 3 + 2] - z) ** 2;
        if (d <= distance) { best = v; distance = d; }
      }
    }
    return best;
  };
  const t = [];
  for (let i = 0; i < m.t.length; i += 3) {
    const tri = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const v = m.t[i + k];
      if (map[v] < 0) {
        const x = m.p[v * 3], y = m.p[v * 3 + 1], z = m.p[v * 3 + 2];
        let found = find(x, y, z);
        if (found < 0) {
          found = out.length / 3;
          out.push(x, y, z);
          const s = slot(cell(x), cell(y), cell(z));
          next[found] = head[s];
          head[s] = found;
        }
        map[v] = found;
      }
      tri[k] = map[v];
    }
    if (tri[0] !== tri[1] && tri[1] !== tri[2] && tri[0] !== tri[2]) t.push(tri[0], tri[1], tri[2]);
  }
  return makeMesh(out, t);
}

// Só os triângulos escolhidos, com os vértices deles
export function pick(m, triangles) {
  const map = new Map(), p = [], t = [];
  for (const i of triangles) {
    for (let k = 0; k < 3; k++) {
      const v = m.t[i * 3 + k];
      let to = map.get(v);
      if (to === undefined) { map.set(v, to = p.length / 3); p.push(m.p[v * 3], m.p[v * 3 + 1], m.p[v * 3 + 2]); }
      t.push(to);
    }
  }
  return makeMesh(p, t);
}
export function join(list) {
  const p = new Float64Array(list.reduce((s, m) => s + m.p.length, 0)), t = new Uint32Array(list.reduce((s, m) => s + m.t.length, 0));
  let a = 0, b = 0;
  for (const m of list) {
    p.set(m.p, a);
    for (let i = 0; i < m.t.length; i++) t[b + i] = m.t[i] + a / 3;
    a += m.p.length;
    b += m.t.length;
  }
  return { p, t };
}
export function flipped(m) {
  const t = Uint32Array.from(m.t);
  for (let i = 0; i < t.length; i += 3) { t[i + 1] = m.t[i + 2]; t[i + 2] = m.t[i + 1]; }
  return { p: m.p, t };
}
// `move`: função de [x, y, z]; `mirrored` desvira os triângulos
export function mapped(m, move, mirrored) {
  const p = new Float64Array(m.p.length);
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = move([m.p[i], m.p[i + 1], m.p[i + 2]]);
    p[i] = x; p[i + 1] = y; p[i + 2] = z;
  }
  return mirrored ? flipped({ p, t: m.t }) : { p, t: m.t };
}

/* ---------------- ler e escrever arquivos ---------------- */
const tidy = (p, t) => {
  if (t.length < 3) throw new Error("o arquivo não tem triângulos");
  for (const v of p) if (!Number.isFinite(v)) throw new Error("o arquivo tem coordenadas inválidas");
  const m = makeMesh(p, t);
  return weld(m, diagonal(m) * 1e-7);
};

export function readSTL(buffer) {
  const view = new DataView(buffer);
  const count = buffer.byteLength >= 84 ? view.getUint32(80, true) : 0;
  const start = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(512, buffer.byteLength)));
  const text = /^\s*solid/i.test(start) && 84 + count * 50 !== buffer.byteLength;
  if (!text) {
    // Alguns programas deixam sobra no fim; falta, não
    if (!count || 84 + count * 50 > buffer.byteLength) throw new Error("arquivo STL inválido");
    const p = new Float64Array(count * 9), t = new Uint32Array(count * 3);
    for (let i = 0; i < count; i++) for (let k = 0; k < 9; k++) p[i * 9 + k] = view.getFloat32(84 + i * 50 + 12 + k * 4, true);
    for (let i = 0; i < t.length; i++) t[i] = i;
    return tidy(p, t);
  }
  const p = [], find = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi, whole = new TextDecoder().decode(buffer);
  for (let m = find.exec(whole); m; m = find.exec(whole)) p.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (!p.length || p.length % 9) throw new Error("arquivo STL inválido");
  return tidy(p, Array.from({ length: p.length / 3 }, (_, i) => i));
}

// Faces com mais de três lados viram leque (ou recorte, se o polígono for côncavo)
export function readOBJ(buffer) {
  const p = [], t = [];
  for (const line of new TextDecoder().decode(buffer).replace(/\\\r?\n/g, " ").split(/\r?\n/)) {
    const word = line.trim().split(/\s+/);
    if (word[0] === "v") p.push(Number(word[1]), Number(word[2]), Number(word[3]));
    else if (word[0] === "f") {
      const count = p.length / 3;
      const ring = word.slice(1).map((w) => { const i = parseInt(w, 10); return i < 0 ? count + i : i - 1; });
      if (ring.some((i) => !(i >= 0 && i < count))) throw new Error("o OBJ cita vértices que não existem");
      if (ring.length === 3) t.push(...ring);
      else if (ring.length > 3) {
        const points = ring.map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
        t.push(...triangulate(points, [], newell(points)).map((i) => ring[i]));
      }
    }
  }
  return tidy(p, t);
}

// Arquivos de um zip, pelo diretório central
async function unzip(buffer) {
  const view = new DataView(buffer), files = new Map();
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("arquivo 3MF inválido");
  let at_ = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(at_, true) !== 0x02014b50) throw new Error("arquivo 3MF inválido");
    const method = view.getUint16(at_ + 10, true), size = view.getUint32(at_ + 20, true);
    const [name, extra, note] = [28, 30, 32].map((o) => view.getUint16(at_ + o, true)), local = view.getUint32(at_ + 42, true);
    const path = new TextDecoder().decode(new Uint8Array(buffer, at_ + 46, name));
    const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    files.set(path.replace(/^\//, "").toLowerCase(), async () => {
      const data = new Uint8Array(buffer, from, size);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) throw new Error("o 3MF usa uma compressão desconhecida");
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    });
    at_ += 46 + name + extra + note;
  }
  return files;
}

const UNITS = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
const attributes = (text) => Object.fromEntries([...text.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].replace(/^.*:/, ""), m[2] ?? m[3]]));

export async function read3MF(buffer) {
  const files = await unzip(buffer);
  const rels = files.has("_rels/.rels") ? await files.get("_rels/.rels")() : "";
  const target = [...rels.matchAll(/<Relationship\b([^>]*)>/g)].map((m) => attributes(m[1])).find((r) => /3dmodel$/.test(r.Type || ""))?.Target;
  const main = (target || "3D/3dmodel.model").replace(/^\//, "").toLowerCase();
  // O Worker não tem leitor de XML: as marcas que interessam são simples e sem texto dentro
  const parsed = new Map();
  const load = async (path) => {
    if (parsed.has(path)) return parsed.get(path);
    if (!files.has(path)) throw new Error("o 3MF não tem o modelo 3D");
    const text = (await files.get(path)()).replace(/<!--[\s\S]*?-->/g, "");
    const objects = new Map(), items = [];
    const unit_ = attributes(text.match(/<(?:\w+:)?model\b([^>]*)>/)?.[1] || "").unit;
    let object = null, building = false;
    for (const m of text.matchAll(/<(\/?)(?:\w+:)?(object|vertex|triangle|component|build|item)\b([^>]*)>/g)) {
      const [, close, tag, rest] = m;
      if (tag === "build") building = !close && !rest.endsWith("/");
      else if (close) { if (tag === "object") object = null; }
      else {
        const a = attributes(rest);
        if (tag === "object") objects.set(a.id, object = { p: [], t: [], parts: [], support: a.type === "support" });
        else if (tag === "vertex") object?.p.push(Number(a.x), Number(a.y), Number(a.z));
        else if (tag === "triangle") object?.t.push(Number(a.v1), Number(a.v2), Number(a.v3));
        else if (tag === "component") object?.parts.push(a);
        else if (building) items.push(a);
      }
    }
    const data = { objects, items, scale: UNITS[unit_] || 1 };
    parsed.set(path, data);
    return data;
  };
  const out = [];
  const matrix = (text) => { const n = (text || "").trim().split(/\s+/).map(Number); return n.length === 12 && n.every(Number.isFinite) ? n : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; };
  const add = async (path, id, chain, depth) => {
    const object = (await load(path)).objects.get(id);
    if (!object || object.support || depth > 16) return;
    if (object.t.length) {
      const move = (point) => chain.reduce(([x, y, z], n) => [n[0] * x + n[3] * y + n[6] * z + n[9], n[1] * x + n[4] * y + n[7] * z + n[10], n[2] * x + n[5] * y + n[8] * z + n[11]], point);
      const turn = chain.reduce((s, n) => s * dot([n[0], n[1], n[2]], cross([n[3], n[4], n[5]], [n[6], n[7], n[8]])), 1);
      out.push(mapped(makeMesh(object.p, object.t), move, turn < 0));
    }
    for (const part of object.parts) await add((part.path || path).replace(/^\//, "").toLowerCase(), part.objectid, [matrix(part.transform), ...chain], depth + 1);
  };
  const { items, objects, scale } = await load(main);
  if (items.length) for (const item of items) await add((item.path || main).replace(/^\//, "").toLowerCase(), item.objectid, [matrix(item.transform)], 0);
  else for (const id of objects.keys()) await add(main, id, [], 0);
  const whole = join(out);
  if (whole.t.some((i) => i >= whole.p.length / 3)) throw new Error("o 3MF cita vértices que não existem");
  return tidy(scale === 1 ? whole.p : whole.p.map((v) => v * scale), whole.t);
}

export function writeSTL(m) {
  const count = m.t.length / 3, buffer = new ArrayBuffer(84 + count * 50), view = new DataView(buffer);
  view.setUint32(80, count, true);
  for (let i = 0; i < count; i++) {
    const n = unit(normalOf(m, i)), o = 84 + i * 50;
    for (let k = 0; k < 3; k++) view.setFloat32(o + k * 4, n[k], true);
    for (let k = 0; k < 9; k++) view.setFloat32(o + 12 + k * 4, m.p[m.t[i * 3 + Math.floor(k / 3)] * 3 + (k % 3)], true);
  }
  return buffer;
}

/* ---------------- vizinhança ---------------- */
// Lado i (do triângulo i/3) vai do vértice i ao seguinte. `twin[i]`: o lado oposto do vizinho, ou -1.
// Onde mais de dois triângulos se encontram, cada um casa com o que fecha o menor ângulo por dentro
export const nextSide = (i) => (i % 3 === 2 ? i - 2 : i + 1);
export function twins(m) {
  const { t } = m, n = m.p.length / 3, twin = new Int32Array(t.length).fill(-1), sides = new Map();
  let crowded = 0, turned = 0;
  for (let i = 0; i < t.length; i++) {
    const a = t[i], b = t[nextSide(i)], key = a < b ? a * n + b : b * n + a, found = sides.get(key);
    if (found === undefined) sides.set(key, i);
    else if (typeof found === "number") sides.set(key, [found, i]);
    else found.push(i);
  }
  for (const list of sides.values()) {
    if (typeof list === "number") continue;
    if (list.length === 2) {
      if (t[list[0]] !== t[list[1]]) { twin[list[0]] = list[1]; twin[list[1]] = list[0]; } else turned++;
      continue;
    }
    crowded++;
    const start = Math.min(t[list[0]], t[nextSide(list[0])]);
    const forward = list.filter((i) => t[i] === start), back = list.filter((i) => t[i] !== start);
    if (!forward.length || !back.length) { turned++; continue; }
    const axis = unit(sub(at(m, t[nextSide(forward[0])]), at(m, start)));
    // Direção de cada triângulo para fora da aresta, em volta dela
    const away = (i) => { const d = sub(at(m, t[nextSide(nextSide(i))]), at(m, start)); return unit(sub(d, axis.map((v) => v * dot(d, axis)))); };
    const used = new Set();
    for (const i of forward) {
      const u = away(i), inward = cross(u, axis); // normal do triângulo i, virada para dentro do corpo
      let best = -1, least = Infinity;
      for (const j of back) {
        if (used.has(j)) continue;
        const w = away(j);
        let angle = Math.atan2(dot(w, inward) * 1, dot(w, u));
        if (angle <= 1e-9) angle += Math.PI * 2;
        if (angle < least) { best = j; least = angle; }
      }
      if (best >= 0) { used.add(best); twin[i] = best; twin[best] = i; }
    }
  }
  return { twin, crowded, turned };
}

// Pedaços ligados pelos lados: número do pedaço de cada triângulo e quantos são
export function pieces(m, twin = twins(m).twin) {
  const of = new Int32Array(m.t.length / 3).fill(-1);
  let count = 0;
  for (let s = 0; s < of.length; s++) {
    if (of[s] >= 0) continue;
    const stack = [s];
    of[s] = count;
    while (stack.length) {
      const f = stack.pop();
      for (let k = 0; k < 3; k++) {
        const o = twin[f * 3 + k];
        if (o < 0) continue;
        const g = Math.floor(o / 3);
        if (of[g] < 0) { of[g] = count; stack.push(g); }
      }
    }
    count++;
  }
  return { of, count };
}

export function measure(m) {
  const [min, max] = bounds(m), o = min.map((v, k) => (v + max[k]) / 2);
  let volume = 0, area = 0;
  const sum = [0, 0, 0];
  for (let i = 0; i < m.t.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => sub(at(m, m.t[i + k]), o));
    const six = dot(a, cross(b, c));
    volume += six / 6;
    area += Math.hypot(...cross(sub(b, a), sub(c, a))) / 2;
    for (let k = 0; k < 3; k++) sum[k] += (six * (a[k] + b[k] + c[k])) / 24;
  }
  return { volume, area, center: o.map((v, k) => v + (volume ? sum[k] / volume : 0)) };
}

export function inspect(m) {
  const { twin, crowded, turned } = twins(m);
  let open = 0;
  for (const o of twin) if (o < 0) open++;
  return { triangles: m.t.length / 3, open, crowded, turned, bodies: pieces(m, twin).count, closed: !open };
}

/* ---------------- polígonos ---------------- */
export function newell(points) {
  const n = [0, 0, 0];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  });
  return n;
}
// Dois eixos no plano, à direita da normal
export function axesOf(normal) {
  const n = unit(normal), u = unit(cross(Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0], n));
  return [u, cross(n, u)];
}
const turn2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const area2 = (ring) => ring.reduce((s, a, i) => { const b = ring[(i + 1) % ring.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
export const inside2 = ([x, y], ring) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd;
  }
  return odd;
};

// Triângulos de um polígono no espaço com furos. Índices na lista [contorno, ...furos] emendada
export function triangulate(outer, holes, normal) {
  const [u, v] = axesOf(normal);
  return triangulate2(outer.map((q) => [dot(q, u), dot(q, v)]), holes.map((ring) => ring.map((q) => [dot(q, u), dot(q, v)])));
}

// Pontos por casa de um quadriculado. Devolve a busca: algum ponto das casas que a caixa toca passa no teste?
function grid2(X, Y) {
  const total = X.length;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < total; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  const cell = Math.sqrt(((x1 - x0) * (y1 - y0) * 3) / total) || Math.max(x1 - x0, y1 - y0) || 1, wide = Math.min(2000, Math.floor((x1 - x0) / cell) + 1), high = Math.min(2000, Math.floor((y1 - y0) / cell) + 1);
  const col = (x) => Math.max(0, Math.min(wide - 1, Math.floor((x - x0) / cell))), row = (y) => Math.max(0, Math.min(high - 1, Math.floor((y - y0) / cell)));
  const first = new Int32Array(wide * high + 1), items = new Int32Array(total), at = Int32Array.from(X, (x, i) => row(Y[i]) * wide + col(x));
  for (const c of at) first[c + 1]++;
  for (let c = 0; c < wide * high; c++) first[c + 1] += first[c];
  const free = first.slice();
  at.forEach((c, i) => { items[free[c]++] = i; });
  return (ax, ay, bx, by, test) => {
    const c0 = col(ax), c1 = col(bx), r0 = row(ay), r1 = row(by);
    for (let r = r0; r <= r1; r++) for (let k = first[r * wide + c0]; k < first[r * wide + c1 + 1]; k++) if (test(items[k])) return true;
    return false;
  };
}

// Recorte de orelhas. O contorno sai no sentido em que veio; os furos podem vir em qualquer sentido
export function triangulate2(outer, holes = []) {
  const points = [...outer, ...holes.flat()];
  const ccw = area2(outer) >= 0;
  let start = outer.length;
  const ring = (from, count, forward) => { const list = Array.from({ length: count }, (_, i) => from + i); return forward ? list : list.reverse(); };
  let loop = ring(0, outer.length, ccw);
  const rings = holes.map((h) => { const r = ring(start, h.length, area2(h) < 0); start += h.length; return r; });
  const X = Float64Array.from(points, (q) => q[0]), Y = Float64Array.from(points, (q) => q[1]);
  const turn = (a, b, c) => (X[b] - X[a]) * (Y[c] - Y[a]) - (Y[b] - Y[a]) * (X[c] - X[a]);
  // Cada furo entra no contorno por uma ponte, do mais à direita para o mais à esquerda
  const right = (r) => r.reduce((best, i, k) => (X[i] > X[r[best]] ? k : best), 0);
  const order = rings.map((r) => ({ r, k: right(r) })).sort((a, b) => X[b.r[b.k]] - X[a.r[a.k]]);
  // O contorno cresce a cada furo: os números dele ficam numa lista só, com espaço para todos
  let size = loop.length;
  const L = new Int32Array(points.length + rings.length * 2);
  L.set(loop);
  for (const { r, k } of order) {
    const h = r[k], hx = X[h], hy = Y[h];
    let x = Infinity, at_ = -1;
    for (let i = 0; i < size; i++) {
      const a = L[i], b = L[i + 1 < size ? i + 1 : 0], ay = Y[a], by = Y[b];
      if (ay > hy === by > hy && !(ay === hy && X[a] >= hx)) continue;
      const cut = ay === by ? Math.min(X[a], X[b]) : X[a] + ((hy - ay) / (by - ay)) * (X[b] - X[a]);
      if (cut < hx - 1e-12 || cut >= x) continue;
      if (turn(a, b, h) < 0) continue; // só lados que veem o furo por dentro
      x = cut;
      at_ = X[a] > X[b] ? i : i + 1 < size ? i + 1 : 0;
    }
    if (at_ < 0) continue;
    // Entre o furo e o lado encontrado pode haver um vértice na frente: vale o de menor ângulo
    const m = points[L[at_]], hole = points[h], hitPoint = [x, hy];
    const [ta, tb, tc] = hy < m[1] ? [hole, hitPoint, m] : [hole, m, hitPoint];
    let least = Infinity, close = Infinity;
    for (let i = 0; i < size; i++) {
      const v = L[i];
      if (X[v] < hx || v === L[at_]) continue;
      const q = points[v];
      if (turn2(ta, tb, q) < 0 || turn2(tb, tc, q) < 0 || turn2(tc, ta, q) < 0) continue;
      const before = L[i ? i - 1 : size - 1], after = L[i + 1 < size ? i + 1 : 0];
      const open = turn(before, v, after) >= 0 ? turn(v, h, before) >= 0 && turn(v, after, h) >= 0 : !(turn(v, h, after) > 0 && turn(v, before, h) > 0);
      if (!open) continue;
      const slope = Math.abs(Y[v] - hy) / (X[v] - hx || 1e-12);
      if (slope < least || (slope === least && X[v] < close)) { least = slope; close = X[v]; at_ = i; }
    }
    // Contorno até a ponte, o furo dando a volta, e a ponte de novo
    const more = r.length + 2;
    L.copyWithin(at_ + more, at_, size);
    for (let n = 0; n <= r.length; n++) L[at_ + 1 + n] = r[(k + n) % r.length];
    size += more;
  }
  loop = L.subarray(0, size);
  // Orelhas, em lista encadeada. As que dão triângulo quase sem área ficam por último
  const n = size, prev = new Int32Array(n), next = new Int32Array(n), out = [], PX = new Float64Array(n), PY = new Float64Array(n);
  for (let i = 0; i < n; i++) { prev[i] = (i + n - 1) % n; next[i] = (i + 1) % n; PX[i] = X[loop[i]]; PY[i] = Y[loop[i]]; }
  const bend = (a, b, c) => (PX[b] - PX[a]) * (PY[c] - PY[a]) - (PY[b] - PY[a]) * (PX[c] - PX[a]);
  // Quadriculado dos pontos: conferir uma orelha olha só os que estão perto dela, e não o contorno inteiro
  const near = n > 80 ? grid2(PX, PY) : null, gone = new Uint8Array(n);
  const ear = (i, loose) => {
    const a = prev[i], c = next[i], ax = PX[a], ay = PY[a], bx = PX[i], by = PY[i], cx = PX[c], cy = PY[c];
    const area = bend(a, i, c);
    if (area <= 0) return loose && area > -1e-12;
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
    const blocks = (j) => {
      const x = PX[j], y = PY[j];
      if (x < x0 || x > x1 || y < y0 || y > y1) return false;
      if ((x === ax && y === ay) || (x === bx && y === by) || (x === cx && y === cy)) return false;
      return bend(prev[j], j, next[j]) <= 0 && bend(a, i, j) >= 0 && bend(i, c, j) >= 0 && bend(c, a, j) >= 0;
    };
    if (near) return !near(x0, y0, x1, y1, (j) => !gone[j] && blocks(j));
    for (let j = next[next[i]]; j !== prev[i]; j = next[j]) if (blocks(j)) return false;
    return true;
  };
  let left = n, i = 0, idle = 0, mode = 0;
  while (left > 3) {
    if (mode === 2 || ear(i, mode === 1)) {
      out.push(loop[prev[i]], loop[i], loop[next[i]]);
      next[prev[i]] = next[i];
      prev[next[i]] = prev[i];
      gone[i] = 1;
      left--;
      idle = mode = 0;
      i = next[next[i]];
    } else {
      i = next[i];
      if (++idle > left) { idle = 0; mode++; } // sem orelha boa: aceita a sem área e, por fim, qualquer uma
    }
  }
  if (left === 3) out.push(loop[prev[i]], loop[i], loop[next[i]]);
  if (!ccw) for (let k = 0; k < out.length; k += 3) [out[k + 1], out[k + 2]] = [out[k + 2], out[k + 1]];
  return out;
}

/* ---------------- buracos ---------------- */
// Contornos abertos, no sentido em que a tampa deve vir (contrário ao dos lados abertos)
export function openLoops(m, twin, use = () => true) {
  const from = new Map();
  for (let i = 0; i < twin.length; i++) {
    if (twin[i] >= 0) continue;
    const a = m.t[i], b = m.t[nextSide(i)];
    if (!use(a) || !use(b)) continue;
    if (from.has(b)) from.get(b).push(a); else from.set(b, [a]);
  }
  const loops = [];
  let broken = 0;
  for (const start of [...from.keys()]) {
    while (from.get(start)?.length) {
      const path = [start], seen = new Map([[start, 0]]);
      let here = start;
      while (true) {
        const list = from.get(here);
        if (!list?.length) { broken++; break; }
        const to = list.pop();
        // Voltou a um ponto do caminho: aquele trecho já é um contorno fechado
        if (seen.has(to)) {
          const cut = seen.get(to), loop = path.splice(cut + 1);
          loop.unshift(to);
          loop.slice(1).forEach((v) => seen.delete(v));
          if (loop.length > 2) loops.push(loop);
          here = to;
          if (cut === 0) break;
          continue;
        }
        seen.set(to, path.length);
        path.push(to);
        here = to;
      }
    }
  }
  return { loops, broken };
}

// Tampas para contornos abertos: os do mesmo plano, um dentro do outro, viram uma face com furos
export function capLoops(m, loops, tolerance) {
  const t = [];
  const rings = loops.map((loop) => {
    const points = loop.map((i) => at(m, i)), n = newell(points), size = Math.hypot(...n);
    const normal = size > 1e-14 ? n.map((v) => v / size) : [0, 0, 1];
    const d = points.reduce((s, q) => s + dot(q, normal), 0) / points.length;
    return { loop, points, normal, d, size, flat: size > 1e-14 && points.every((q) => Math.abs(dot(q, normal) - d) < tolerance) };
  });
  const planes = [];
  for (const r of rings.filter((i) => i.flat)) {
    const plane = planes.find((q) => Math.abs(dot(q.normal, r.normal)) > 0.99999 && Math.abs(dot(q.normal, r.points[0]) - q.d) < tolerance * 2);
    if (plane) plane.rings.push(r); else planes.push({ normal: r.normal, d: r.d, rings: [r] });
  }
  for (const { normal, rings: list } of planes) {
    const [u, v] = axesOf(normal);
    const flat = list.map((r) => { const q = r.points.map((c) => [dot(c, u), dot(c, v)]); return { ...r, q, side: Math.sign(area2(q)), holes: [] }; }).sort((a, b) => b.size - a.size);
    // De fora para dentro: contorno de sentido contrário ao que o contém é furo dele; o resto é tampa própria
    flat.forEach((r, i) => {
      const probe = [(r.q[0][0] + r.q[1][0]) / 2, (r.q[0][1] + r.q[1][1]) / 2];
      const home = flat.slice(0, i).reverse().find((o) => inside2(probe, o.q));
      if (home && !home.hole && home.side !== r.side) { r.hole = true; home.holes.push(r); }
    });
    for (const o of flat) {
      if (o.hole) continue;
      const ids = [...o.loop, ...o.holes.flatMap((h) => h.loop)];
      t.push(...triangulate(o.points, o.holes.map((h) => h.points), o.normal).map((i) => ids[i]));
    }
  }
  for (const r of rings) if (!r.flat) t.push(...patch(r).map((i) => r.loop[i]));
  return t;
}

// Contorno que não cabe num plano: a menor área até 120 pontos; acima disso, orelhas no plano médio
function patch({ points, normal }) {
  const n = points.length;
  if (n === 3) return [0, 1, 2];
  if (n > 120) return triangulate(points, [], normal);
  const cost = Array.from({ length: n }, () => new Float64Array(n)), split = Array.from({ length: n }, () => new Int32Array(n));
  for (let gap = 2; gap < n; gap++) {
    for (let i = 0; i + gap < n; i++) {
      const j = i + gap;
      cost[i][j] = Infinity;
      for (let k = i + 1; k < j; k++) {
        const c = cost[i][k] + cost[k][j] + Math.hypot(...cross(sub(points[k], points[i]), sub(points[j], points[i])));
        if (c < cost[i][j]) { cost[i][j] = c; split[i][j] = k; }
      }
    }
  }
  const out = [], walk = (i, j) => { if (j - i < 2) return; const k = split[i][j]; out.push(i, k, j); walk(i, k); walk(k, j); };
  walk(0, n - 1);
  return out;
}

/* ---------------- reparar ---------------- */
// Vértice de um lado aberto no meio de outro lado aberto: o triângulo é dividido ali
function splitOpenSides(m, tolerance) {
  const { twin } = twins(m), sides = [];
  for (let i = 0; i < twin.length; i++) if (twin[i] < 0) sides.push(i);
  if (!sides.length) return { mesh: m, count: 0 };
  const loose = [...new Set(sides.flatMap((i) => [m.t[i], m.t[nextSide(i)]]))].sort((a, b) => m.p[a * 3] - m.p[b * 3]);
  const xs = loose.map((v) => m.p[v * 3]);
  const from = (x) => { let a = 0, b = xs.length; while (a < b) { const k = (a + b) >> 1; if (xs[k] < x) a = k + 1; else b = k; } return a; };
  const cuts = new Map();
  let count = 0;
  for (const i of sides) {
    const a = m.t[i], b = m.t[nextSide(i)], A = at(m, a), B = at(m, b), d = sub(B, A), size = dot(d, d);
    const list = [];
    for (let k = from(Math.min(A[0], B[0]) - tolerance); k < xs.length && xs[k] <= Math.max(A[0], B[0]) + tolerance; k++) {
      const v = loose[k];
      if (v === a || v === b) continue;
      const q = sub(at(m, v), A), s = dot(q, d) / size;
      if (s <= 0 || s >= 1) continue;
      if (Math.hypot(q[0] - d[0] * s, q[1] - d[1] * s, q[2] - d[2] * s) < tolerance) list.push([s, v]);
    }
    if (list.length) { cuts.set(i, list.sort((p, q) => p[0] - q[0]).map((c) => c[1])); count += list.length; }
  }
  if (!count) return { mesh: m, count };
  const t = [];
  for (let f = 0; f < m.t.length; f += 3) {
    const sidesOf = [0, 1, 2].map((k) => cuts.get(f + k) || []);
    if (!sidesOf.some((l) => l.length)) { t.push(m.t[f], m.t[f + 1], m.t[f + 2]); continue; }
    const ring = [0, 1, 2].flatMap((k) => [m.t[f + k], ...sidesOf[k]]);
    t.push(...triangulate(ring.map((v) => at(m, v)), [], normalOf(m, f / 3)).map((i) => ring[i]));
  }
  return { mesh: makeMesh(m.p, t), count };
}

// Vira os triângulos que olham para o lado errado; um corpo solto deve ter volume positivo
function orient(m) {
  const n = m.p.length / 3, t = Uint32Array.from(m.t), sides = new Map();
  for (let i = 0; i < t.length; i++) {
    const a = t[i], b = t[nextSide(i)], key = a < b ? a * n + b : b * n + a;
    if (sides.has(key)) sides.get(key).push(i); else sides.set(key, [i]);
  }
  const faces = t.length / 3, side = new Int8Array(faces), of = new Int32Array(faces).fill(-1), groups = [];
  for (let s = 0; s < faces; s++) {
    if (side[s]) continue;
    const list = [s];
    side[s] = 1;
    let straight = 0;
    for (let q = 0; q < list.length; q++) {
      const f = list[q];
      of[f] = groups.length;
      straight += side[f] * Math.hypot(...normalOf(m, f));
      for (let k = 0; k < 3; k++) {
        const i = f * 3 + k, a = t[i], b = t[nextSide(i)], near = sides.get(a < b ? a * n + b : b * n + a);
        if (near.length !== 2) continue;
        const j = near[0] === i ? near[1] : near[0], g = Math.floor(j / 3);
        if (side[g]) continue;
        side[g] = t[j] === a ? -side[f] : side[f];
        list.push(g);
      }
    }
    if (straight < 0) for (const f of list) side[f] = -side[f];
    groups.push(list);
  }
  let count = 0;
  for (let f = 0; f < faces; f++) if (side[f] < 0) { count++; [t[f * 3 + 1], t[f * 3 + 2]] = [t[f * 3 + 2], t[f * 3 + 1]]; }
  const out = { p: m.p, t };
  // Virado do avesso: só os que não estão dentro de outro (o vão interno de uma peça oca é negativo mesmo)
  if (groups.length < 400) {
    const parts = groups.map((list) => { const mesh = pick(out, list); return { list, mesh, box: bounds(mesh), volume: measure(mesh).volume }; });
    const slack = diagonal(m) * 1e-6;
    const holds = (b, a) => b !== a && Math.abs(b.volume) > Math.abs(a.volume) * (1 + 1e-9) && a.box[0].every((v, k) => v >= b.box[0][k] - slack) && a.box[1].every((v, k) => v <= b.box[1][k] + slack)
      && contains(b.mesh, [0, 1, 2].map((k) => (at(a.mesh, a.mesh.t[0])[k] + at(a.mesh, a.mesh.t[1])[k] + at(a.mesh, a.mesh.t[2])[k]) / 3));
    for (const a of parts) {
      if (a.volume >= 0 || parts.some((b) => holds(b, a))) continue;
      // O que está dentro dele vira junto: a relação entre os dois continua a mesma
      for (const { list } of [a, ...parts.filter((b) => holds(a, b))]) {
        count += list.length;
        for (const f of list) [t[f * 3 + 1], t[f * 3 + 2]] = [t[f * 3 + 2], t[f * 3 + 1]];
      }
    }
  }
  return { mesh: out, count };
}

// Ponto dentro da malha, pelo ângulo sólido (vale também com pequenas falhas)
export function contains(m, q) {
  let sum = 0;
  for (let i = 0; i < m.t.length; i += 3) {
    const a = sub(at(m, m.t[i]), q), b = sub(at(m, m.t[i + 1]), q), c = sub(at(m, m.t[i + 2]), q);
    const la = Math.hypot(...a), lb = Math.hypot(...b), lc = Math.hypot(...c);
    sum += Math.atan2(dot(a, cross(b, c)), la * lb * lc + dot(a, b) * lc + dot(b, c) * la + dot(c, a) * lb);
  }
  return Math.abs(sum) > Math.PI; // 2π por volta: a fórmula dá metade do ângulo
}

export function repair(source, { gap = 0.01, fill = true, loose = false } = {}) {
  const before = inspect(source), report = { open: before.open, holes: 0, turned: 0, repeated: 0, loose: 0, joined: 0, left: 0 };
  let m = weld(source, Math.max(gap, diagonal(source) * 1e-7));
  report.joined = source.t.length / 3 - m.t.length / 3;
  // Triângulos repetidos: fica um; dois de costas um para o outro não fecham nada, saem os dois
  const unique = () => {
    const seen = new Map(), n = m.p.length / 3, drop = new Set();
    for (let f = 0; f < m.t.length / 3; f++) {
      const v = [m.t[f * 3], m.t[f * 3 + 1], m.t[f * 3 + 2]], low = v.indexOf(Math.min(...v)), [a, b, c] = [v[low], v[(low + 1) % 3], v[(low + 2) % 3]];
      const key = `${a * n + Math.min(b, c)},${Math.max(b, c)}`, was = seen.get(key);
      if (!was) { seen.set(key, { f, way: b < c }); continue; }
      drop.add(f);
      if (was.way !== b < c) { drop.add(was.f); seen.delete(key); }
    }
    if (drop.size) m = pick(m, Array.from({ length: m.t.length / 3 }, (_, i) => i).filter((f) => !drop.has(f)));
    report.repeated += drop.size;
  };
  unique();
  for (let i = 0; i < 4; i++) {
    const { mesh, count } = splitOpenSides(m, Math.max(gap, 1e-6));
    m = mesh;
    if (!count) break;
  }
  // Abas: triângulo com um lado solto e outro onde já se encontram mais de dois
  for (let round = 0; round < 20; round++) {
    const n = m.p.length / 3, uses = new Map();
    const key = (i) => { const a = m.t[i], b = m.t[nextSide(i)]; return a < b ? a * n + b : b * n + a; };
    for (let i = 0; i < m.t.length; i++) uses.set(key(i), (uses.get(key(i)) || 0) + 1);
    const keep = [];
    for (let f = 0; f < m.t.length; f += 3) {
      const counts = [0, 1, 2].map((k) => uses.get(key(f + k)));
      if (!(counts.includes(1) && counts.some((c) => c > 2))) keep.push(f / 3);
    }
    if (keep.length === m.t.length / 3) break;
    report.repeated += m.t.length / 3 - keep.length;
    m = pick(m, keep);
  }
  if (loose) {
    const { of, count } = pieces(m), size = diagonal(m), box = Array.from({ length: count }, () => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]);
    m.t.forEach((v, i) => { const b = box[of[Math.floor(i / 3)]]; for (let k = 0; k < 3; k++) { const c = m.p[v * 3 + k]; b[0][k] = Math.min(b[0][k], c); b[1][k] = Math.max(b[1][k], c); } });
    const small = box.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < size * 0.05);
    report.loose = small.filter(Boolean).length;
    if (report.loose) m = pick(m, Array.from(of.keys()).filter((f) => !small[of[f]]));
  }
  if (!m.t.length) throw new Error("não sobrou nada da malha: diminua a folga");
  let turned = orient(m);
  m = turned.mesh;
  report.turned = turned.count;
  if (fill) {
    for (let i = 0; i < 3; i++) {
      const { loops } = openLoops(m, twins(m).twin);
      if (!loops.length) break;
      report.holes += i ? 0 : loops.length;
      m = makeMesh(m.p, [...m.t, ...capLoops(m, loops, Math.max(gap, diagonal(m) * 1e-5))]);
    }
    turned = orient(m); // com os buracos fechados dá para saber o lado de fora
    m = turned.mesh;
    if (turned.count) report.turned = Math.max(report.turned, turned.count);
  }
  report.left = inspect(m).open;
  return { mesh: m, report };
}

/* ---------------- corpos e corte ---------------- */
// Cada corpo separado; o vão interno de uma peça oca fica com ela
export function bodies(m) {
  const { of, count } = pieces(m);
  if (count === 1) return [m];
  const lists = Array.from({ length: count }, () => []);
  of.forEach((c, f) => lists[c].push(f));
  const parts = lists.map((list) => { const mesh = pick(m, list); return { mesh, volume: measure(mesh).volume }; });
  const solid = parts.filter((b) => b.volume >= 0).sort((a, b) => a.volume - b.volume), groups = new Map(solid.map((b) => [b, [b.mesh]]));
  for (const hollow of parts.filter((b) => b.volume < 0)) {
    const home = solid.find((b) => b.volume > -hollow.volume && contains(b.mesh, at(hollow.mesh, hollow.mesh.t[0])));
    if (home) groups.get(home).push(hollow.mesh); else groups.set(hollow, [hollow.mesh]);
  }
  return [...groups.values()].map((list) => (list.length > 1 ? join(list) : list[0]));
}

// Os dois lados de um plano, com a face do corte fechada: [abaixo, acima]
export function cutPlane(m, point, normal) {
  const n = unit(normal), d = dot(point, n), count = m.p.length / 3, eps = diagonal(m) * 1e-8;
  const side = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const v = m.p[i * 3] * n[0] + m.p[i * 3 + 1] * n[1] + m.p[i * 3 + 2] * n[2] - d;
    side[i] = Math.abs(v) < eps ? 0 : v;
  }
  const p = Array.from(m.p), on = new Set(), middle = new Map(), halves = [[], []];
  side.forEach((v, i) => { if (!v) on.add(i); });
  const between = (a, b) => {
    const [lo, hi] = a < b ? [a, b] : [b, a], key = lo * count + hi;
    let i = middle.get(key);
    if (i === undefined) {
      const s = side[lo] / (side[lo] - side[hi]);
      i = p.length / 3;
      for (let k = 0; k < 3; k++) p.push(m.p[lo * 3 + k] + (m.p[hi * 3 + k] - m.p[lo * 3 + k]) * s);
      middle.set(key, i);
      on.add(i);
    }
    return i;
  };
  for (let f = 0; f < m.t.length; f += 3) {
    const v = [m.t[f], m.t[f + 1], m.t[f + 2]], s = v.map((i) => side[i]);
    if (s.every((x) => x === 0)) { halves[dot(normalOf(m, f / 3), n) > 0 ? 0 : 1].push(...v); continue; }
    if (s.every((x) => x <= 0)) { halves[0].push(...v); continue; }
    if (s.every((x) => x >= 0)) { halves[1].push(...v); continue; }
    const rings = [[], []];
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3];
      if (side[a] <= 0) rings[0].push(a);
      if (side[a] >= 0) rings[1].push(a);
      if (side[a] * side[b] < 0) { const c = between(a, b); rings[0].push(c); rings[1].push(c); }
    }
    rings.forEach((r, i) => { for (let k = 1; k + 1 < r.length; k++) halves[i].push(r[0], r[k], r[k + 1]); });
  }
  const shared = Float64Array.from(p);
  return halves.map((t, i) => {
    if (!t.length) return null;
    const half = makeMesh(shared, t), { loops, broken } = openLoops(half, twins(half).twin, (v) => on.has(v));
    if (broken) throw new Error("a malha está aberta onde o corte passa: use Reparar malha antes");
    // A tampa olha para o lado que foi embora
    const caps = capLoops(half, loops, eps * 100);
    return weld(makeMesh(shared, [...t, ...caps]), 0);
  });
}

/* ---------------- desenho ---------------- */
// Triângulos do mesmo plano que se tocam: número do grupo de cada um
export function flatGroups(m, twin = twins(m).twin, degrees = 0.5) {
  const count = m.t.length / 3, of = new Int32Array(count).fill(-1), normals = new Float64Array(count * 3);
  const cos = Math.cos((degrees * Math.PI) / 180), tolerance = diagonal(m) * 1e-5;
  const areas = new Float64Array(count);
  for (let f = 0; f < count; f++) { const v = normalOf(m, f), l = Math.hypot(...v); areas[f] = l; for (let k = 0; k < 3; k++) normals[f * 3 + k] = l ? v[k] / l : 0; }
  // Os maiores primeiro: a normal deles é a mais confiável
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => areas[b] - areas[a]);
  let groups = 0;
  for (const s of order) {
    if (of[s] >= 0) continue;
    const n = [normals[s * 3], normals[s * 3 + 1], normals[s * 3 + 2]], d = dot(at(m, m.t[s * 3]), n), stack = [s];
    of[s] = groups;
    while (stack.length) {
      const f = stack.pop();
      for (let k = 0; k < 3; k++) {
        const o = twin[f * 3 + k];
        if (o < 0) continue;
        const g = Math.floor(o / 3);
        if (of[g] >= 0) continue;
        const thin = areas[g] < 1e-12;
        if (!thin && normals[g * 3] * n[0] + normals[g * 3 + 1] * n[1] + normals[g * 3 + 2] * n[2] < cos) continue;
        if (![0, 1, 2].every((j) => Math.abs(dot(at(m, m.t[g * 3 + j]), n) - d) < tolerance)) continue;
        of[g] = groups;
        stack.push(g);
      }
    }
    groups++;
  }
  return { of, count: groups, normals };
}

// Triângulos ordenados pela posição: os três eixos se alternam, bit a bit, numa conta só
export function byPlace(p, t) {
  const total = t.length / 3, least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
  for (const v of t) for (let k = 0; k < 3; k++) { const c = p[v * 3 + k]; if (c < least[k]) least[k] = c; if (c > most[k]) most[k] = c; }
  const scale = 1023 / (Math.max(...most.map((v, k) => v - least[k])) || 1), keys = new Float64Array(total);
  const spread = (v) => { v = (v | (v << 16)) & 0x030000ff; v = (v | (v << 8)) & 0x0300f00f; v = (v | (v << 4)) & 0x030c30c3; return (v | (v << 2)) & 0x09249249; };
  for (let f = 0; f < total; f++) {
    let code = 0;
    for (let k = 0; k < 3; k++) code |= spread(Math.floor(((p[t[f * 3] * 3 + k] + p[t[f * 3 + 1] * 3 + k] + p[t[f * 3 + 2] * 3 + k]) / 3 - least[k]) * scale)) << k;
    keys[f] = (code >>> 0) * 2 ** 22 + f; // o número do triângulo vai junto, nos bits de baixo
  }
  return Uint32Array.from(keys.sort(), (key) => key % 2 ** 22);
}

// O que a tela precisa: vértices soltos, sombra suave até 30°, faces planas agrupadas e quinas
export function display(m) {
  const { twin } = twins(m), { of, count, normals } = flatGroups(m, twin);
  // Faces vizinhas ficam juntas na lista: a cena acha mais rápido o que está sob o mouse
  const rank = new Int32Array(count).fill(-1);
  let next = 0;
  for (const f of byPlace(m.p, m.t)) if (rank[of[f]] < 0) rank[of[f]] = next++;
  for (let f = 0; f < of.length; f++) of[f] = rank[of[f]];
  const faces = m.t.length / 3, start = new Uint32Array(count + 1);
  for (const g of of) start[g + 1]++;
  for (let g = 0; g < count; g++) start[g + 1] += start[g];
  const place = start.slice(), order = new Uint32Array(faces);
  for (let f = 0; f < faces; f++) order[place[of[f]]++] = f;
  // Triângulos em volta de cada vértice
  const used = new Uint32Array(m.p.length / 3 + 1);
  for (const v of m.t) used[v + 1]++;
  for (let i = 1; i < used.length; i++) used[i] += used[i - 1];
  const fill = used.slice(), around = new Uint32Array(m.t.length);
  for (let i = 0; i < m.t.length; i++) around[fill[m.t[i]]++] = Math.floor(i / 3);
  const SMOOTH = Math.cos(Math.PI / 6);
  const near = (a, b) => normals[a * 3] * normals[b * 3] + normals[a * 3 + 1] * normals[b * 3 + 1] + normals[a * 3 + 2] * normals[b * 3 + 2];
  const vertices = new Float32Array(faces * 9), shade = new Float32Array(faces * 9), triangles = new Uint32Array(faces * 3), edges = [];
  for (let i = 0; i < faces; i++) {
    const f = order[i];
    for (let k = 0; k < 3; k++) {
      const v = m.t[f * 3 + k], o = i * 9 + k * 3;
      let x = 0, y = 0, z = 0;
      for (let j = used[v]; j < used[v + 1]; j++) {
        const g = around[j];
        if (g !== f && near(f, g) < SMOOTH) continue;
        const n = normalOf(m, g);
        x += n[0]; y += n[1]; z += n[2];
      }
      const l = Math.hypot(x, y, z) || 1;
      shade.set([x / l, y / l, z / l], o);
      vertices.set([m.p[v * 3], m.p[v * 3 + 1], m.p[v * 3 + 2]], o);
      triangles[i * 3 + k] = i * 3 + k;
    }
  }
  for (let i = 0; i < twin.length; i++) {
    if (twin[i] > i) continue;
    if (twin[i] >= 0 && near(Math.floor(i / 3), Math.floor(twin[i] / 3)) >= SMOOTH) continue;
    for (const v of [m.t[i], m.t[nextSide(i)]]) edges.push(m.p[v * 3], m.p[v * 3 + 1], m.p[v * 3 + 2]);
  }
  return {
    vertices, normals: shade, triangles, edges: Float32Array.from(edges),
    faceGroups: Array.from({ length: count }, (_, g) => ({ start: start[g] * 3, count: (start[g + 1] - start[g]) * 3, faceId: g })),
    edgeGroups: [],
  };
}
