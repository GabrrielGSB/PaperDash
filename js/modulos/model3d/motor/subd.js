// Formas livres: a peça é uma gaiola de pontos ({ v, f, c }: vértices, faces e arestas vincadas) e a
// superfície é a subdivisão de Catmull-Clark dela. Cada face da gaiola vira uma superfície B-spline
// bicúbica (exata onde os pontos são regulares, muito próxima nos cantos irregulares), usada tanto para
// desenhar na tela quanto para o sólido no motor. Script comum: a tela e o motor usam o mesmo.
(() => {
  const key = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const ends = (k) => k.split("-").map(Number);
  const round = (v) => Math.round(v * 10000) / 10000 || 0;
  const add = (...points) => [0, 1, 2].map((i) => points.reduce((s, p) => s + p[i], 0));
  const mul = (p, k) => [p[0] * k, p[1] * k, p[2] * k];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const average = (points) => mul(add(...points), 1 / points.length);
  const mix = (...terms) => [0, 1, 2].map((i) => terms.reduce((s, [p, w]) => s + p[i] * w, 0));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const length = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => mul(a, 1 / (length(a) || 1));

  // Arestas (com as faces de cada uma) e o que há em volta de cada vértice
  function topology(cage) {
    const edges = new Map();
    const around = cage.v.map(() => ({ edges: [], faces: [] }));
    cage.f.forEach((face, f) => face.forEach((a, i) => {
      const b = face[(i + 1) % face.length], k = key(a, b);
      let edge = edges.get(k);
      if (!edge) {
        edges.set(k, (edge = { a, b, faces: [] }));
        around[a].edges.push(k);
        around[b].edges.push(k);
      }
      edge.faces.push(f);
      around[a].faces.push(f);
    }));
    const creased = new Set((cage.c || []).map(([a, b]) => key(a, b)));
    // Vincada ou na borda aberta: a superfície faz quina ali
    const sharp = (k) => creased.has(k) || edges.get(k)?.faces.length === 1;
    // Canto fixo: três quinas ou mais, ou a ponta de uma folha (duas quinas e uma face só)
    const info = around.map((v) => {
      const hard = v.edges.filter(sharp);
      return { hard, corner: hard.length >= 3 || (hard.length === 2 && v.faces.length === 1) };
    });
    return { edges, around, creased, sharp, info };
  }

  const closed = (cage) => [...topology(cage).edges.values()].every((e) => e.faces.length === 2);
  const quads = (cage) => cage.f.every((f) => f.length === 4);
  const other = (k, v) => { const [a, b] = ends(k); return a === v ? b : a; };

  // Um passo de Catmull-Clark: os vértices antigos mantêm o número; entram os pontos de aresta e de face
  function subdivide(cage) {
    const top = topology(cage);
    const facePoint = cage.f.map((face) => average(face.map((i) => cage.v[i])));
    const v = cage.v.map((p, i) => {
      const { hard, corner } = top.info[i];
      const near = top.around[i];
      if (corner || !near.faces.length) return p;
      if (hard.length === 2) return mix([p, 0.75], [cage.v[other(hard[0], i)], 0.125], [cage.v[other(hard[1], i)], 0.125]);
      const n = near.edges.length;
      const q = average(near.faces.map((f) => facePoint[f]));
      const r = average(near.edges.map((k) => average([p, cage.v[other(k, i)]])));
      return mix([q, 1 / n], [r, 2 / n], [p, (n - 3) / n]);
    });
    const edgePoint = new Map();
    const c = [];
    for (const [k, e] of top.edges) {
      const index = v.length;
      edgePoint.set(k, index);
      v.push(top.sharp(k) ? average([cage.v[e.a], cage.v[e.b]]) : average([cage.v[e.a], cage.v[e.b], facePoint[e.faces[0]], facePoint[e.faces[1]]]));
      if (top.creased.has(k)) c.push([e.a, index], [index, e.b]);
    }
    const f = [], children = [];
    cage.f.forEach((face, n) => {
      const centre = v.length;
      v.push(facePoint[n]);
      children.push(face.map((a, i) => {
        const next = face[(i + 1) % face.length], before = face[(i - 1 + face.length) % face.length];
        f.push([a, edgePoint.get(key(a, next)), centre, edgePoint.get(key(before, a))]);
        return f.length - 1;
      }));
    });
    return { cage: { v, f, c }, edgePoint, children };
  }

  // Cada face da gaiola vira uma malha (m+1)×(m+1) de vértices; `sides` diz quais dos quatro lados
  // (v0→v1, v1→v2, v2→v3, v3→v0) são arestas da gaiola
  function refine(cage) {
    const count = cage.f.length;
    let levels = count <= 12 ? 2 : count <= 80 ? 1 : 0;
    let mesh = cage, grids;
    const grid = ([a, b, c, d]) => [[a, d], [b, c]];
    if (quads(cage)) grids = cage.f.map((face, n) => ({ face: n, g: grid(face), sides: [true, true, true, true] }));
    else {
      // Faces com outro número de lados precisam de um passo antes: cada uma vira quadrados
      const step = subdivide(cage);
      mesh = step.cage;
      grids = step.children.flatMap((list, n) => list.map((f) => ({ face: n, g: grid(mesh.f[f]), sides: [true, false, false, true] })));
      levels = Math.max(0, levels - 1);
    }
    const lookup = (faces) => new Map(faces.map((face, f) => [[...face].sort((x, y) => x - y).join(), f]));
    for (let level = 0; level < levels; level++) {
      const faces = lookup(mesh.f);
      const step = subdivide(mesh);
      // O ponto de face fica logo antes dos filhos dela; é o terceiro vértice de cada filho
      const centre = (cell) => step.cage.f[step.children[faces.get([...cell].sort((x, y) => x - y).join())][0]][2];
      grids = grids.map((sheet) => {
        const g = sheet.g, m = g.length - 1;
        const out = Array.from({ length: 2 * m + 1 }, () => new Array(2 * m + 1));
        for (let i = 0; i <= m; i++) {
          for (let j = 0; j <= m; j++) {
            out[2 * i][2 * j] = g[i][j];
            if (i < m) out[2 * i + 1][2 * j] = step.edgePoint.get(key(g[i][j], g[i + 1][j]));
            if (j < m) out[2 * i][2 * j + 1] = step.edgePoint.get(key(g[i][j], g[i][j + 1]));
            if (i < m && j < m) out[2 * i + 1][2 * j + 1] = centre([g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]);
          }
        }
        return { ...sheet, g: out };
      });
      mesh = step.cage;
    }
    return { mesh, grids, faces: lookup(mesh.f) };
  }

  // Uma superfície B-spline por folha: poles[i][j], com um trecho de Bezier a cada 3 pontos
  function sheets(cage) {
    const { mesh, grids, faces } = refine(cage);
    const top = topology(mesh);
    const { v } = mesh;

    // Quantas faces há no mesmo setor (entre duas quinas) em volta de um vértice
    const sector = (vertex, start) => {
      const seen = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const f = queue.pop();
        const face = mesh.f[f], i = face.indexOf(vertex);
        for (const k of [key(vertex, face[(i + 1) % face.length]), key(vertex, face[(i - 1 + face.length) % face.length])]) {
          if (top.sharp(k)) continue;
          for (const next of top.edges.get(k).faces) if (!seen.has(next)) { seen.add(next); queue.push(next); }
        }
      }
      return seen.size;
    };
    // Ponto interno de Bezier da face junto ao vértice (Loop e Schaefer, com quinas)
    const inners = new Map();
    const inner = (f, vertex) => {
      const id = `${f}:${vertex}`;
      let found = inners.get(id);
      if (!found) {
        const face = mesh.f[f], i = face.indexOf(vertex);
        const { hard, corner } = top.info[vertex];
        const n = corner ? 4 : hard.length === 2 ? Math.max(3, 2 * sector(vertex, f)) : top.around[vertex].edges.length;
        const total = n + 5;
        inners.set(id, (found = mix([v[vertex], n / total], [v[face[(i + 1) % 4]], 2 / total], [v[face[(i + 2) % 4]], 1 / total], [v[face[(i + 3) % 4]], 2 / total])));
      }
      return found;
    };
    const corners = new Map();
    const cornerPoint = (vertex) => {
      let found = corners.get(vertex);
      if (!found) {
        const { hard, corner } = top.info[vertex];
        found = corner ? v[vertex]
          : hard.length === 2 ? mix([v[vertex], 4 / 6], [v[other(hard[0], vertex)], 1 / 6], [v[other(hard[1], vertex)], 1 / 6])
            : average(top.around[vertex].faces.map((f) => inner(f, vertex)));
        corners.set(vertex, found);
      }
      return found;
    };
    // Ponto da borda, perto de `a`, na aresta até `b`: vale para as duas faces, que assim não se abrem
    const borderPoint = (a, b) => {
      const k = key(a, b);
      if (top.sharp(k)) return mix([v[a], 2 / 3], [v[b], 1 / 3]);
      return average(top.edges.get(k).faces.map((f) => inner(f, a)));
    };
    const patch = (f, [a, b, c, d]) => [
      [cornerPoint(a), borderPoint(a, d), borderPoint(d, a), cornerPoint(d)],
      [borderPoint(a, b), inner(f, a), inner(f, d), borderPoint(d, c)],
      [borderPoint(b, a), inner(f, b), inner(f, c), borderPoint(c, d)],
      [cornerPoint(b), borderPoint(b, c), borderPoint(c, b), cornerPoint(c)],
    ];

    return grids.map(({ face, g, sides }) => {
      const m = g.length - 1;
      const poles = Array.from({ length: 3 * m + 1 }, () => new Array(3 * m + 1));
      for (let i = 0; i < m; i++) {
        for (let j = 0; j < m; j++) {
          const cell = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]];
          const part = patch(faces.get([...cell].sort((x, y) => x - y).join()), cell);
          part.forEach((row, a) => row.forEach((p, b) => { poles[3 * i + a][3 * j + b] = p; }));
        }
      }
      return { face, m, poles, sides };
    });
  }

  /* ---------- desenho na tela ---------- */
  const bezier = (t) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const slope = (t) => [-3 * (1 - t) ** 2, 3 * (1 - t) ** 2 - 6 * t * (1 - t), 6 * t * (1 - t) - 3 * t * t, 3 * t * t];
  // Ponto do trecho (i, j) da folha, com pesos em u e v
  const blend = (poles, i, j, wu, wv) => {
    const out = [0, 0, 0];
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        const p = poles[3 * i + a][3 * j + b], w = wu[a] * wv[b];
        out[0] += p[0] * w; out[1] += p[1] * w; out[2] += p[2] * w;
      }
    }
    return out;
  };
  const normalAt = (poles, i, j, u, v) => {
    const at = (s, t) => cross(blend(poles, i, j, slope(s), bezier(t)), blend(poles, i, j, bezier(s), slope(t)));
    let n = at(u, v);
    // Num canto pontudo as derivadas somem: olha um pouco para dentro
    if (length(n) < 1e-8) n = at(Math.min(0.999, Math.max(0.001, u)), Math.min(0.999, Math.max(0.001, v)));
    return unit(n);
  };

  // Malha no formato do motor (mais as curvas das arestas da gaiola). `scale`: [x, y, z] da peça
  function display(cage, scale = [1, 1, 1]) {
    const list = sheets(cage);
    const patches = list.reduce((s, sheet) => s + sheet.m * sheet.m, 0);
    const steps = patches > 1200 ? 2 : patches > 300 ? 3 : 6;
    const vertices = [], normals = [], triangles = [], lines = [], faceGroups = [], edgeGroups = [];
    const flip = scale[0] * scale[1] * scale[2] < 0;
    const place = (p) => [p[0] * scale[0], p[1] * scale[1], p[2] * scale[2]];
    const tilt = (n) => unit([n[0] / scale[0], n[1] / scale[1], n[2] / scale[2]]);
    const byFace = new Map();
    list.forEach((sheet) => byFace.set(sheet.face, [...(byFace.get(sheet.face) || []), sheet]));
    const drawn = new Set();
    for (const [face, group] of byFace) {
      const start = triangles.length;
      for (const { poles, m, sides } of group) {
        const size = m * steps;
        const base = vertices.length / 3;
        for (let a = 0; a <= size; a++) {
          for (let b = 0; b <= size; b++) {
            const i = Math.min(m - 1, Math.floor(a / steps)), j = Math.min(m - 1, Math.floor(b / steps));
            const u = a / steps - i, w = b / steps - j;
            vertices.push(...place(blend(poles, i, j, bezier(u), bezier(w))));
            normals.push(...tilt(normalAt(poles, i, j, u, w)));
          }
        }
        const id = (a, b) => base + a * (size + 1) + b;
        for (let a = 0; a < size; a++) {
          for (let b = 0; b < size; b++) {
            const quad = [id(a, b), id(a + 1, b), id(a + 1, b + 1), id(a, b + 1)];
            if (flip) quad.reverse();
            triangles.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
          }
        }
        // Os quatro lados da folha; os que são arestas da gaiola viram linhas
        const around = [(s) => id(s, 0), (s) => id(size, s), (s) => id(size - s, size), (s) => id(0, size - s)];
        around.forEach((at, side) => {
          if (!sides[side]) return;
          const points = Array.from({ length: size + 1 }, (_, s) => vertices.slice(at(s) * 3, at(s) * 3 + 3));
          const signature = [points[0], points[size >> 1], points[size]].map((p) => p.map((c) => Math.round(c * 1000)).join()).sort().join("|");
          if (drawn.has(signature)) return;
          drawn.add(signature);
          const from = lines.length / 3;
          for (let s = 0; s < size; s++) lines.push(...points[s], ...points[s + 1]);
          edgeGroups.push({ start: from, count: size * 2, edgeId: edgeGroups.length });
        });
      }
      faceGroups.push({ start, count: triangles.length - start, faceId: face });
    }
    return {
      vertices: Float32Array.from(vertices), normals: Float32Array.from(normals), triangles: Uint32Array.from(triangles),
      edges: Float32Array.from(lines), faceGroups, edgeGroups, imported: false, lost: 0,
    };
  }

  // Escala da peça (por igual, por eixo e o espelho) como um só fator por eixo
  const scaleOf = ({ params: p, mirror }) => [(p.k || 1) * (p.sx || 1) * (mirror ? -1 : 1), (p.k || 1) * (p.sy || 1), (p.k || 1) * (p.sz || 1)];

  /* ---------- primitivas ---------- */
  // Grade de quadrados numa superfície: at(i, j) dá o ponto; pontos no mesmo lugar são o mesmo vértice
  const builder = () => {
    const v = [], f = [], ids = new Map();
    const vertex = (p) => {
      const k = p.map((c) => Math.round(c * 1000)).join();
      if (!ids.has(k)) { ids.set(k, v.length); v.push(p); }
      return ids.get(k);
    };
    const grid = (nu, nv, at) => {
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) f.push([vertex(at(i, j)), vertex(at(i + 1, j)), vertex(at(i + 1, j + 1)), vertex(at(i, j + 1))]);
      }
    };
    return { v, f, vertex, grid };
  };
  const block = (n) => {
    const b = builder();
    const t = (i) => i / n - 0.5;
    b.grid(n, n, (i, j) => [t(i), t(j), 0.5]);
    b.grid(n, n, (i, j) => [t(j), t(i), -0.5]);
    b.grid(n, n, (i, j) => [0.5, t(i), t(j)]);
    b.grid(n, n, (i, j) => [-0.5, t(j), t(i)]);
    b.grid(n, n, (i, j) => [t(j), 0.5, t(i)]);
    b.grid(n, n, (i, j) => [t(i), -0.5, t(j)]);
    return b;
  };

  // Ajusta a gaiola para que a superfície tenha exatamente as medidas pedidas
  function fit(cage, size) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const { vertices } = display(cage);
    for (let i = 0; i < vertices.length; i++) {
      min[i % 3] = Math.min(min[i % 3], vertices[i]);
      max[i % 3] = Math.max(max[i % 3], vertices[i]);
    }
    const k = size.map((s, a) => (s && max[a] - min[a] > 1e-6 ? s / (max[a] - min[a]) : 1));
    cage.v = cage.v.map((p) => p.map((c, a) => round(c * k[a])));
    return cage;
  }

  // Ajusta os pontos de uma gaiola fechada para que, na superfície, todos fiquem à distância r do centro
  // (a subdivisão encolhe mais uns que outros, e a esfera sairia estufada nos cantos do cubo)
  function rounded(cage, r) {
    const { around } = topology(cage);
    for (let pass = 0; pass < 20; pass++) {
      cage.v = cage.v.map((p, i) => {
        const faces = around[i].faces, k = faces.length;
        const beside = around[i].edges.map((e) => cage.v[other(e, i)]);
        const across = faces.map((f) => cage.v[cage.f[f][(cage.f[f].indexOf(i) + 2) % 4]]);
        const limit = mix([p, (k * k) / (k * (k + 5))], [add(...beside), 4 / (k * (k + 5))], [add(...across), 1 / (k * (k + 5))]);
        return add(p, mul(unit(p), r - length(limit)));
      });
    }
    return cage;
  }

  function primitive(kind, { x, y, z, r, h, tube, n, sides, caps }) {
    if (kind === "box") {
      const b = block(n);
      return fit({ v: b.v, f: b.f, c: [] }, [x, y, z]);
    }
    if (kind === "sphere") {
      const b = block(n);
      return fit(rounded({ v: b.v.map((p) => mul(unit(p), r)), f: b.f, c: [] }, r), [2 * r, 2 * r, 2 * r]);
    }
    if (kind === "plane") {
      const b = builder();
      b.grid(n, n, (i, j) => [(i / n - 0.5) * x, (j / n - 0.5) * y, 0]);
      return { v: b.v.map((p) => p.map(round)), f: b.f, c: [] };
    }
    const ring = (radius, k, count, height) => {
      const a = (k / count) * Math.PI * 2;
      return [radius * Math.cos(a), radius * Math.sin(a), height];
    };
    if (kind === "torus") {
      const b = builder();
      b.grid(sides, n, (i, j) => {
        const a = ((j % n) / n) * Math.PI * 2;
        return ring(r + tube * Math.cos(a), i % sides, sides, tube * Math.sin(a));
      });
      return fit({ v: b.v, f: b.f, c: [] }, [2 * (r + tube), 2 * (r + tube), 2 * tube]);
    }
    // Cilindro: a parede em gomos e, com tampas, uma face em cada ponta, com a borda vincada
    const b = builder();
    b.grid(sides, n, (i, j) => ring(r, i % sides, sides, (j / n - 0.5) * h));
    const c = [];
    if (caps) {
      for (const [height, up] of [[h / 2, true], [-h / 2, false]]) {
        const rim = Array.from({ length: sides }, (_, k) => b.vertex(ring(r, k, sides, height)));
        b.f.push(up ? rim : [...rim].reverse());
        rim.forEach((a, k) => c.push([a, rim[(k + 1) % sides]]));
      }
    }
    return fit({ v: b.v, f: b.f, c }, [2 * r, 2 * r, h]);
  }

  /* ---------- edição da gaiola ---------- */
  const copy = (cage) => ({ v: cage.v.map((p) => [...p]), f: cage.f.map((f) => [...f]), c: (cage.c || []).map((e) => [...e]) });
  const faceNormal = (cage, f) => {
    const points = cage.f[f].map((i) => cage.v[i]);
    return unit(points.reduce((sum, p, i) => add(sum, cross(p, points[(i + 1) % points.length])), [0, 0, 0]));
  };

  // Puxa as faces para fora (ou dentro) criando as paredes em volta. Devolve a gaiola nova; as faces
  // puxadas continuam com os mesmos números
  function extrude(cage, chosen, distance) {
    const top = topology(cage);
    const out = copy(cage);
    const set = new Set(chosen);
    const border = [];
    for (const f of set) {
      cage.f[f].forEach((a, i) => {
        const b = cage.f[f][(i + 1) % cage.f[f].length];
        const near = top.edges.get(key(a, b)).faces;
        if (near.filter((g) => set.has(g)).length === 1) border.push([a, b]);
      });
    }
    const way = unit([...set].reduce((sum, f) => add(sum, faceNormal(cage, f)), [0, 0, 0]));
    const lifted = new Map();
    for (const [a, b] of border) {
      for (const i of [a, b]) {
        if (lifted.has(i)) continue;
        lifted.set(i, out.v.length);
        out.v.push([...cage.v[i]]);
      }
    }
    const up = (i) => lifted.get(i) ?? i;
    const moved = new Set();
    for (const f of set) {
      out.f[f] = out.f[f].map(up);
      out.f[f].forEach((i) => moved.add(i));
    }
    for (const i of moved) out.v[i] = out.v[i].map((c, a) => round(c + way[a] * distance));
    for (const [a, b] of border) out.f.push([a, b, up(b), up(a)]);
    // Vincos de dentro acompanham as faces; os da borda ficam embaixo e em cima
    const rim = new Set(border.map(([a, b]) => key(a, b)));
    out.c = out.c.flatMap(([a, b]) => {
      const near = top.edges.get(key(a, b))?.faces || [];
      if (rim.has(key(a, b))) return [[a, b], [up(a), up(b)]];
      return near.some((f) => set.has(f)) ? [[up(a), up(b)]] : [[a, b]];
    });
    return out;
  }

  // Divide arestas ao meio; devolve o número do ponto novo de cada uma
  const halve = (out, keys) => {
    const middle = new Map();
    for (const k of keys) {
      const [a, b] = ends(k);
      middle.set(k, out.v.length);
      out.v.push(average([out.v[a], out.v[b]]).map(round));
    }
    out.c = out.c.flatMap(([a, b]) => {
      const m = middle.get(key(a, b));
      return m === undefined ? [[a, b]] : [[a, m], [m, b]];
    });
    return middle;
  };
  // Face com os pontos novos encaixados nas arestas divididas
  const widened = (face, middle) => face.flatMap((a, i) => {
    const m = middle.get(key(a, face[(i + 1) % face.length]));
    return m === undefined ? [a] : [a, m];
  });

  // Subdivide faces em quatro (ou em tantas quanto os lados). Todas: o passo de Catmull-Clark, que não
  // muda a superfície. Algumas: divisão pelos meios; as vizinhas ganham os pontos novos
  function split(cage, chosen) {
    const set = new Set(chosen);
    if (!set.size || set.size === cage.f.length) {
      const { cage: out } = subdivide(cage);
      return { v: out.v.map((p) => p.map(round)), f: out.f, c: out.c };
    }
    const out = copy(cage);
    const keys = new Set([...set].flatMap((f) => cage.f[f].map((a, i) => key(a, cage.f[f][(i + 1) % cage.f[f].length]))));
    const middle = halve(out, keys);
    const faces = [];
    cage.f.forEach((face, f) => {
      if (!set.has(f)) return faces.push(widened(face, middle));
      const centre = out.v.length;
      out.v.push(average(face.map((i) => cage.v[i])).map(round));
      face.forEach((a, i) => faces.push([a, middle.get(key(a, face[(i + 1) % face.length])), centre, middle.get(key(face[(i - 1 + face.length) % face.length], a))]));
    });
    out.f = faces;
    return out;
  }

  // Do quadrado `face`, a aresta do lado oposto a `k`
  const across = (face, k) => {
    const i = face.findIndex((a, n) => key(a, face[(n + 1) % 4]) === k);
    return key(face[(i + 2) % 4], face[(i + 3) % 4]);
  };

  // Laço de arestas novo atravessando a fileira de quadrados que passa pela aresta `start`
  function insertLoop(cage, start) {
    const top = topology(cage);
    if (!top.edges.has(start)) return null;
    const keys = new Set([start]), cut = new Map();
    for (const first of top.edges.get(start).faces) {
      let face = first, k = start;
      while (face !== undefined && cage.f[face].length === 4 && !cut.has(face)) {
        const next = across(cage.f[face], k);
        cut.set(face, [k, next]);
        keys.add(next);
        k = next;
        face = top.edges.get(k).faces.find((f) => f !== face);
      }
    }
    if (!cut.size) return null;
    const out = copy(cage);
    const middle = halve(out, keys);
    const faces = [];
    cage.f.forEach((face, f) => {
      if (!cut.has(f)) return faces.push(widened(face, middle));
      const [k] = cut.get(f);
      const i = face.findIndex((a, n) => key(a, face[(n + 1) % 4]) === k);
      const [a, b, c, d] = [0, 1, 2, 3].map((n) => face[(i + n) % 4]);
      const m = middle.get(key(a, b)), o = middle.get(key(c, d));
      faces.push([a, m, o, d], [m, b, c, o]);
    });
    out.f = faces;
    return out;
  }

  // Arestas em sequência a partir de uma (o laço de um duplo clique): segue reto nos vértices de quatro
  // arestas e, na borda ou num vinco, acompanha a borda ou o vinco
  function edgeLoop(cage, start) {
    const top = topology(cage);
    if (!top.edges.has(start)) return [];
    const found = new Set([start]);
    for (const end of ends(start)) {
      let k = start, v = end;
      for (;;) {
        const near = top.around[v].edges;
        const faces = top.edges.get(k).faces;
        const options = top.sharp(k) ? near.filter((e) => e !== k && top.sharp(e))
          : near.length === 4 ? near.filter((e) => e !== k && !top.edges.get(e).faces.some((f) => faces.includes(f))) : [];
        if (options.length !== 1 || found.has(options[0])) break;
        k = options[0];
        found.add(k);
        v = other(k, v);
      }
    }
    return [...found];
  }

  function crease(cage, keys, on) {
    const out = copy(cage);
    const set = new Set((cage.c || []).map(([a, b]) => key(a, b)));
    for (const k of keys) set[on ? "add" : "delete"](k);
    out.c = [...set].map(ends);
    return out;
  }

  // Alisa: cada ponto escolhido anda metade do caminho até a média dos vizinhos (na borda, só os da borda)
  function relax(cage, chosen) {
    const top = topology(cage);
    const out = copy(cage);
    for (const i of chosen) {
      let near = top.around[i].edges;
      const open = near.filter((k) => top.edges.get(k).faces.length === 1);
      if (open.length) near = open;
      if (!near.length) continue;
      const middle = average(near.map((k) => cage.v[other(k, i)]));
      out.v[i] = cage.v[i].map((c, a) => round((c + middle[a]) / 2));
    }
    return out;
  }

  globalThis.SubD = {
    key, ends, topology, closed, subdivide, sheets, display, scaleOf, primitive, faceNormal,
    extrude, split, insertLoop, edgeLoop, crease, relax,
  };
})();
