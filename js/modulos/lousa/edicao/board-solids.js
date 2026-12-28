/**
 * Formas tridimensionais da Lousa: cubo, pirâmides, prismas, cilindro, cone, esfera…
 * Cada uma guarda as medidas de verdade em `dims`, em mm (1 mm = 1 px da Lousa, como no desenho CAD), e é desenhada em
 * perspectiva cavaleira. O tamanho do bloco (w, h) sai das medidas; redimensionar o bloco muda as medidas.
 * Clicar numa aresta da forma selecionada abre o campo com o valor dela (também aceita conta, pelo motor do desenho CAD).
 */
(() => {
  const B = BoardEditor;
  const PAD = 2;               // folga para o contorno caber no bloco
  const SKEW = 0.35;           // quanto a profundidade anda para o lado e para cima
  const TILT = 0.32;           // nas formas redondas: achatamento da base
  const MIN = 1, MAX = 5000;   // mm
  const TURN = Math.PI * 2;

  const round = v => Math.round(v * 100) / 100;
  const text = v => String(Math.round(v * 10) / 10).replace(".", ",");
  const sub = (p, q) => p.map((v, i) => v - q[i]);
  const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const dot = (u, v) => u.reduce((sum, x, i) => sum + x * v[i], 0);

  // Cateto que falta para o lado inclinado medir `length`. Medida curta demais: a base sozinha já é maior
  const leg = (length, ...rest) => {
    const least = Math.hypot(...rest), square = length ** 2 - least ** 2;
    if (square < 0.01) throw new Error(`Esta aresta precisa ser maior que ${text(least)} mm.`);
    return Math.sqrt(square);
  };
  const scaled = (d, k, ...names) => ({ ...d, ...Object.fromEntries(names.map(n => [n, d[n] * k])) });
  const own = (name, label) => ({ label, get: d => d[name], set: (d, v) => ({ ...d, [name]: v }) });
  const height = own("c", "Altura");
  // O topo de um tronco é uma fração `r` da base
  const topRatio = (v, base) => {
    if (v > base) throw new Error(`O topo não pode ser maior que a base (${text(base)} mm).`);
    return v / base;
  };

  const loop = (start, count) => Array.from({ length: count }, (_, i) => start + i);
  // Prisma ou tronco: a base e o topo com os mesmos cantos
  function prism(base, top, keys) {
    const n = base.length, side = i => (i + 1) % n;
    return {
      points: [...base, ...top],
      faces: [loop(0, n).reverse(), loop(n, n), ...base.map((_, i) => [i, side(i), n + side(i), n + i])],
      edges: base.flatMap((_, i) => [[i, side(i), keys.base[i]], [n + i, n + side(i), keys.top[i]], [i, n + i, keys.side]])
    };
  }
  const rectangle = (a, b, z, r = 1) => {
    const x = a * (1 - r) / 2, y = b * (1 - r) / 2;
    return [[x, y, z], [a - x, y, z], [a - x, b - y, z], [x, b - y, z]];
  };
  const hexagon = (a, b, z) => [[0, b / 2, z], [a / 4, 0, z], [a * 0.75, 0, z], [a, b / 2, z], [a * 0.75, b, z], [a / 4, b, z]];

  /* dims: medidas ao nascer · keys: o que cada aresta mede e como mudá-la · solid: cantos, faces e arestas (cada uma com a
     sua chave) · axis: a altura tracejada por dentro · round: base redonda, com topo de raio r · ball: esfera */
  const SOLIDS = {
    "solid-cube": {
      label: "Cubo", color: "blue", dims: { a: 110, b: 110, c: 110 }, regular: true,
      keys: { a: { label: "Aresta", get: d => d.a, set: (d, v) => ({ a: v, b: v, c: v }) } },
      solid: ({ a }) => prism(rectangle(a, a, 0), rectangle(a, a, a), { base: "aaaa", top: "aaaa", side: "a" })
    },
    "solid-box": {
      label: "Paralelepípedo", color: "green", dims: { a: 170, b: 110, c: 90 },
      keys: { a: own("a", "Largura"), b: own("b", "Profundidade"), c: height },
      solid: ({ a, b, c }) => prism(rectangle(a, b, 0), rectangle(a, b, c), { base: "abab", top: "abab", side: "c" })
    },
    "solid-pyramid": {
      label: "Pirâmide", color: "yellow", dims: { a: 140, b: 140, c: 140 },
      keys: {
        a: own("a", "Largura da base"), b: own("b", "Profundidade da base"), c: height,
        l: { label: "Aresta lateral", get: d => Math.hypot(d.a / 2, d.b / 2, d.c), set: (d, v) => ({ ...d, c: leg(v, d.a / 2, d.b / 2) }) }
      },
      solid: ({ a, b, c }) => ({
        points: [...rectangle(a, b, 0), [a / 2, b / 2, c]],
        faces: [[3, 2, 1, 0], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
        edges: [[0, 1, "a"], [1, 2, "b"], [2, 3, "a"], [3, 0, "b"], ...[0, 1, 2, 3].map(i => [i, 4, "l"])]
      }),
      axis: ({ a, b, c }) => [[a / 2, b / 2, 0], [a / 2, b / 2, c]]
    },
    "solid-octahedron": {
      label: "Losango 3D (octaedro)", color: "violet", dims: { a: 140, b: 140, c: 140 },
      keys: {
        e: { label: "Aresta do meio", get: d => Math.hypot(d.a, d.b) / 2, set: (d, v) => scaled(d, v / (Math.hypot(d.a, d.b) / 2), "a", "b") },
        u: { label: "Aresta lateral", get: d => Math.hypot(d.a, d.c) / 2, set: (d, v) => ({ ...d, c: 2 * leg(v, d.a / 2) }) },
        v: { label: "Aresta frontal", get: d => Math.hypot(d.b, d.c) / 2, set: (d, v) => ({ ...d, c: 2 * leg(v, d.b / 2) }) },
        c: height
      },
      solid: ({ a, b, c }) => ({
        points: [[a / 2, 0, c / 2], [a, b / 2, c / 2], [a / 2, b, c / 2], [0, b / 2, c / 2], [a / 2, b / 2, c], [a / 2, b / 2, 0]],
        faces: [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4], [1, 0, 5], [2, 1, 5], [3, 2, 5], [0, 3, 5]],
        edges: [[0, 1, "e"], [1, 2, "e"], [2, 3, "e"], [3, 0, "e"], ...[4, 5].flatMap(t => [[0, t, "v"], [1, t, "u"], [2, t, "v"], [3, t, "u"]])]
      }),
      axis: ({ a, b, c }) => [[a / 2, b / 2, 0], [a / 2, b / 2, c]]
    },
    "solid-tetrahedron": {
      label: "Pirâmide triangular (tetraedro)", color: "rose", dims: { a: 150, b: 129.9, c: 122.47 },
      keys: {
        a: own("a", "Frente da base"), c: height,
        s: { label: "Lado da base", get: d => Math.hypot(d.a / 2, d.b), set: (d, v) => ({ ...d, b: leg(v, d.a / 2) }) },
        l: { label: "Aresta lateral", get: d => Math.hypot(d.a / 2, d.b / 3, d.c), set: (d, v) => ({ ...d, c: leg(v, d.a / 2, d.b / 3) }) },
        m: { label: "Aresta de trás", get: d => Math.hypot(d.b * 2 / 3, d.c), set: (d, v) => ({ ...d, c: leg(v, d.b * 2 / 3) }) }
      },
      solid: ({ a, b, c }) => ({
        points: [[0, 0, 0], [a, 0, 0], [a / 2, b, 0], [a / 2, b / 3, c]],
        faces: [[2, 1, 0], [0, 1, 3], [1, 2, 3], [2, 0, 3]],
        edges: [[0, 1, "a"], [1, 2, "s"], [2, 0, "s"], [0, 3, "l"], [1, 3, "l"], [2, 3, "m"]]
      }),
      axis: ({ a, b, c }) => [[a / 2, b / 3, 0], [a / 2, b / 3, c]]
    },
    "solid-prism3": {
      label: "Prisma triangular", color: "green", dims: { a: 140, b: 121.24, c: 120 },
      keys: { a: own("a", "Frente da base"), c: height, s: { label: "Lado da base", get: d => Math.hypot(d.a / 2, d.b), set: (d, v) => ({ ...d, b: leg(v, d.a / 2) }) } },
      solid: ({ a, b, c }) => {
        const at = z => [[0, 0, z], [a, 0, z], [a / 2, b, z]];
        return prism(at(0), at(c), { base: "ass", top: "ass", side: "c" });
      }
    },
    "solid-prism6": {
      label: "Prisma hexagonal", color: "blue", dims: { a: 160, b: 138.56, c: 110 },
      keys: {
        e: { label: "Lado da base", get: d => d.a / 2, set: (d, v) => scaled(d, v / (d.a / 2), "a", "b") },
        s: { label: "Lado da base", get: d => Math.hypot(d.a / 4, d.b / 2), set: (d, v) => scaled(d, v / Math.hypot(d.a / 4, d.b / 2), "a", "b") },
        c: height
      },
      solid: ({ a, b, c }) => prism(hexagon(a, b, 0), hexagon(a, b, c), { base: "sesses", top: "sesses", side: "c" })
    },
    "solid-frustum": {
      label: "Tronco de pirâmide", color: "yellow", dims: { a: 160, b: 160, c: 100, r: 0.5 },
      keys: {
        a: own("a", "Largura da base"), b: own("b", "Profundidade da base"), c: height,
        t: { label: "Largura do topo", get: d => d.a * d.r, set: (d, v) => ({ ...d, r: topRatio(v, d.a) }) },
        u: { label: "Profundidade do topo", get: d => d.b * d.r, set: (d, v) => ({ ...d, r: topRatio(v, d.b) }) },
        l: {
          label: "Aresta lateral", get: d => Math.hypot(d.a * (1 - d.r) / 2, d.b * (1 - d.r) / 2, d.c),
          set: (d, v) => ({ ...d, c: leg(v, d.a * (1 - d.r) / 2, d.b * (1 - d.r) / 2) })
        }
      },
      solid: ({ a, b, c, r }) => prism(rectangle(a, b, 0), rectangle(a, b, c, r), { base: "abab", top: "tutu", side: "l" }),
      axis: ({ a, b, c }) => [[a / 2, b / 2, 0], [a / 2, b / 2, c]]
    },
    "solid-cylinder": {
      label: "Cilindro", color: "violet", dims: { a: 120, b: 120, c: 140 }, round: () => 1,
      keys: { a: { label: "Diâmetro", get: d => d.a, set: (d, v) => scaled(d, v / d.a, "a", "b") }, c: height },
      rims: ["a", "a"], side: "c"
    },
    "solid-cone": {
      label: "Cone", color: "rose", dims: { a: 130, b: 130, c: 150 }, round: () => 0,
      keys: {
        a: { label: "Diâmetro da base", get: d => d.a, set: (d, v) => scaled(d, v / d.a, "a", "b") }, c: height,
        g: { label: "Geratriz", get: d => Math.hypot(d.a / 2, d.c), set: (d, v) => ({ ...d, c: leg(v, d.a / 2) }) }
      },
      rims: ["a", null], side: "g", inner: "c"
    },
    "solid-cone-frustum": {
      label: "Tronco de cone", color: "green", dims: { a: 150, b: 150, c: 110, r: 0.55 }, round: d => d.r,
      keys: {
        a: { label: "Diâmetro da base", get: d => d.a, set: (d, v) => scaled(d, v / d.a, "a", "b") }, c: height,
        t: { label: "Diâmetro do topo", get: d => d.a * d.r, set: (d, v) => ({ ...d, r: topRatio(v, d.a) }) },
        g: { label: "Geratriz", get: d => Math.hypot(d.a * (1 - d.r) / 2, d.c), set: (d, v) => ({ ...d, c: leg(v, d.a * (1 - d.r) / 2) }) }
      },
      rims: ["a", "t"], side: "g", inner: "c"
    },
    "solid-sphere": {
      label: "Esfera", color: "blue", dims: { a: 140, b: 140, c: 140 }, regular: true, ball: true,
      keys: { a: { label: "Diâmetro", get: d => d.a, set: (d, v) => ({ a: v, b: v, c: v }) } }
    }
  };

  const defOf = type => (typeof type === "string" && Object.hasOwn(SOLIDS, type) ? SOLIDS[type] : null);

  // As medidas guardadas, ou as de nascença no que faltar (arquivo mexido à mão)
  function dimsOf(node) {
    const base = defOf(node.type).dims;
    return Object.fromEntries(Object.entries(base).map(([k, v]) => {
      const own = Number(node.dims?.[k]);
      return [k, Number.isFinite(own) && own > 0 ? (k === "r" ? Math.min(1, own) : own) : v];
    }));
  }

  /* ---------- do espaço para o plano (y para cima; quem desenha vira) ---------- */

  const arc = (cx, cy, rx, ry, from, to, steps = 32) => Array.from({ length: steps + 1 }, (_, i) => {
    const t = from + (to - from) * i / steps;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });

  // { outline: pontos do contorno, faces: [{ pts, shade }], edges: [{ key, pts, hidden, aux }] }
  function project(type, d) {
    const def = SOLIDS[type];
    if (def.ball) {
      const r = d.a / 2, circle = arc(r, r, r, r, 0, TURN, 64), equator = (from, to) => arc(r, r, r, r * TILT, from, to);
      return {
        outline: circle, round: true, faces: [{ pts: circle, fill: "ball" }],
        edges: [{ key: "a", pts: circle }, { key: "a", pts: equator(Math.PI, TURN), aux: true }, { key: "a", pts: equator(0, Math.PI), hidden: true }, { key: "a", pts: [[0, r], [2 * r, r]], hidden: true }]
      };
    }
    if (def.round) {
      const k = def.round(d), rx = d.a / 2, ry = d.b * TILT / 2, cy = ry, top = ry + d.c;
      // Onde a lateral encosta nas elipses: nas pontas, no cilindro; mais para cima, quando o topo é menor
      const lift = Math.asin(Math.min(0.999, ry * (1 - k) / d.c));
      const bottomFront = arc(rx, cy, rx, ry, Math.PI - lift, TURN + lift), topFront = arc(rx, top, rx * k, ry * k, Math.PI - lift, TURN + lift);
      const flat = ry * (1 - k) >= d.c; // tão baixo que a lateral some atrás da base
      const topRim = arc(rx, top, rx * k, ry * k, 0, TURN, 64);
      const faces = [{ pts: flat ? arc(rx, cy, rx, ry, 0, TURN, 64) : [...bottomFront, ...topFront.slice().reverse()], fill: "side" }];
      if (k) faces.push({ pts: topRim, shade: -0.22 });
      return {
        outline: [...arc(rx, cy, rx, ry, 0, TURN, 64), ...topRim], round: true, faces,
        edges: [
          { key: def.rims[0], pts: bottomFront }, { key: def.rims[0], pts: arc(rx, cy, rx, ry, lift, Math.PI - lift), hidden: !flat },
          ...(k ? [{ key: def.rims[1], pts: topRim }] : []),
          ...(flat ? [] : [{ key: def.side, pts: [bottomFront[0], topFront[0]] }, { key: def.side, pts: [bottomFront.at(-1), topFront.at(-1)] }]),
          ...(def.inner ? [{ key: def.inner, pts: [[rx, cy], [rx, top]], hidden: true }] : [])
        ]
      };
    }
    const { points, faces, edges } = def.solid(d), flat = ([x, y, z]) => [x + SKEW * y, z + SKEW * y];
    const view = [-SKEW, 1, -SKEW]; // para onde se olha: nessa direção o desenho não sai do lugar
    const middle = points.reduce((s, p) => s.map((v, i) => v + p[i] / points.length), [0, 0, 0]);
    const seen = faces.map(face => {
      const [p, q, r] = face.map(i => points[i]);
      let normal = cross(sub(q, p), sub(r, p));
      if (dot(normal, sub(p, middle)) < 0) normal = normal.map(v => -v);
      const size = Math.hypot(...normal) || 1;
      return { face, visible: dot(normal, view) < -1e-6 * size, normal: normal.map(v => v / size) };
    });
    const axis = def.axis?.(d);
    return {
      outline: points.map(flat),
      // A luz vem de cima, à esquerda: o topo clareia, a direita escurece
      faces: seen.filter(f => f.visible).map(({ face, normal: [x, , z] }) => ({ pts: face.map(i => flat(points[i])), shade: 0.24 * Math.max(0, x) + 0.1 * Math.max(0, -x) - 0.26 * Math.max(0, z) })),
      edges: [
        ...edges.map(([i, j, key]) => ({ key, pts: [flat(points[i]), flat(points[j])], hidden: !seen.some(f => f.visible && f.face.includes(i) && f.face.includes(j)) })),
        ...(axis ? [{ key: "c", pts: axis.map(flat), hidden: true }] : [])
      ]
    };
  }

  function extent(type, d) {
    const { outline } = project(type, d), xs = outline.map(p => p[0]), ys = outline.map(p => p[1]);
    const minX = Math.min(...xs), maxY = Math.max(...ys);
    return { minX, maxY, w: Math.max(...xs) - minX, h: maxY - Math.min(...ys) };
  }

  const boxOf = (type, d) => { const { w, h } = extent(type, d); return { w: round(w + PAD * 2), h: round(h + PAD * 2) }; };

  // As medidas que enchem um bloco de w × h. Primeiro a forma inteira cresce ou encolhe por igual, até caber; o que sobrar de
  // um lado vai para a largura ou para a altura
  function fit(type, from, w, h) {
    const now = boxOf(type, from), tw = Math.max(2, w - PAD * 2), th = Math.max(2, h - PAD * 2);
    const k = Math.min(tw / (now.w - PAD * 2), th / (now.h - PAD * 2));
    let d = scaled(from, k, "a", "b", "c");
    if (!SOLIDS[type].regular) {
      for (const [name, side, target] of [["a", "w", tw], ["c", "h", th]]) {
        let low = d[name], high = low + target * 2;
        for (let i = 0; i < 40; i++) {
          const mid = (low + high) / 2;
          if (extent(type, { ...d, [name]: mid })[side] > target) high = mid; else low = mid;
        }
        d = { ...d, [name]: low };
      }
    }
    return Object.fromEntries(Object.entries(d).map(([key, v]) => [key, key === "r" ? v : round(v)]));
  }

  // O desenho com os pontos já dentro do bloco (px, y para baixo)
  function drawing(node) {
    const d = dimsOf(node), { minX, maxY, w, h } = extent(node.type, d), at = pts => pts.map(([x, y]) => [x - minX + PAD, maxY - y + PAD]);
    const { outline, faces, edges, round: isRound } = project(node.type, d);
    return { d, w: w + PAD * 2, h: h + PAD * 2, isRound, outline: at(outline), faces: faces.map(f => ({ ...f, pts: at(f.pts) })), edges: edges.map(e => ({ ...e, pts: at(e.pts) })) };
  }

  const pathOf = (pts, close) => `M${pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join("L")}${close ? "Z" : ""}`;

  // Contorno convexo de uma porção de pontos
  function hull(points) {
    const sorted = points.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const half = list => list.reduce((out, p) => {
      while (out.length > 1 && (out.at(-1)[0] - out.at(-2)[0]) * (p[1] - out.at(-2)[1]) - (out.at(-1)[1] - out.at(-2)[1]) * (p[0] - out.at(-2)[0]) <= 1e-6) out.pop();
      return [...out, p];
    }, []).slice(0, -1);
    return [...half(sorted), ...half(sorted.reverse())];
  }

  const toSegment = ([px, py], [ax, ay], [bx, by]) => {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };

  Object.assign(B, {
    SOLIDS,

    // Junto da luz do efeito 3D, no desenho das setas; e dentro de cada forma, para a exportação
    SOLID_LIGHT: `<linearGradient id="board-solid-side"><stop offset="0" stop-color="#fff" stop-opacity="0.3"/><stop offset="0.4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.32"/></linearGradient><radialGradient id="board-solid-ball" cx="0.35" cy="0.3" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.38"/></radialGradient>`,

    isSolidNode(node) {
      return !!defOf(node?.type);
    },

    solidDrawing: drawing,
    solidHull: node => hull(drawing(node).outline),
    fitSolidDims: (node, w, h) => fit(node.type, dimsOf(node), w, h),
    solidBox: (type, dims) => boxOf(type, dims),

    // Miolo do SVG de uma forma, no tamanho dado por solidDrawing
    solidSvgBody(node, { fill, fillOpacity = 1, stroke, dash = "", strokeWidth = 2 }) {
      const { faces, edges } = drawing(node), noFill = fill === "none";
      const body = faces.map(({ pts, shade = 0, fill: light }) => {
        const d = pathOf(pts, true);
        const tint = light ? `fill="url(#board-solid-${light})" fill-opacity="${fillOpacity}"` : `fill="${shade > 0 ? "#000" : "#fff"}" fill-opacity="${(Math.abs(shade) * fillOpacity).toFixed(3)}"`;
        return `<path data-shape-svg-el="1" d="${d}" fill="${fill}"${!noFill && fillOpacity < 1 ? ` fill-opacity="${fillOpacity.toFixed(2)}"` : ""}/>${noFill || !(shade || light) ? "" : `<path d="${d}" ${tint}/>`}`;
      }).join("");
      if (stroke === "none") return `<defs>${this.SOLID_LIGHT}</defs>${body}`;
      const line = (list, extra) => (list.length ? `<path d="${list.map(e => pathOf(e.pts)).join("")}" fill="none" stroke="${stroke}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>` : "");
      return `<defs>${this.SOLID_LIGHT}</defs>${body}
        ${line(edges.filter(e => e.hidden), `stroke-width="${strokeWidth * 0.6}" stroke-opacity="0.5" stroke-dasharray="4 4"`)}
        ${line(edges.filter(e => e.aux), `stroke-width="${strokeWidth * 0.6}" stroke-opacity="0.6"`)}
        ${line(edges.filter(e => !e.hidden && !e.aux), `stroke-width="${strokeWidth}"${dash}`)}`;
    },

    // Se o bloco estiver com outro tamanho (animação), o desenho estica junto
    solidSvg(node, style) {
      const { w, h } = drawing(node);
      return `<svg data-solid="1" class="absolute inset-0 w-full h-full pointer-events-none" style="overflow:visible;" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" preserveAspectRatio="none">${this.solidSvgBody(node, style)}</svg>`;
    },

    // Só as linhas que se veem, no tamanho de um ícone do menu
    solidIcon(type) {
      const { w, h, edges } = drawing({ type }), k = 19 / Math.max(w, h), x = (24 - w * k) / 2, y = (24 - h * k) / 2;
      return `<path stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="${edges.filter(e => !e.hidden).map(e => pathOf(e.pts.map(p => [p[0] * k + x, p[1] * k + y]))).join("")}"/>`;
    },

    solidMenuItems() {
      return (this._solidItems ||= Object.entries(SOLIDS).map(([type, { label }]) => ({ id: `shape:${type}`, dragShape: type, label, icon: this.solidIcon(type) })));
    },

    // Setas encaixam nos cantos do contorno e no meio dos lados; nas redondas, em oito pontos em volta
    getSolidAnchors(node) {
      const { w, h, isRound, outline } = drawing(node), ring = hull(outline);
      let spots;
      if (isRound) {
        const cx = w / 2, cy = h / 2;
        spots = Array.from({ length: 8 }, (_, i) => {
          const ux = Math.sin(i * Math.PI / 4), uy = -Math.cos(i * Math.PI / 4);
          // Onde o raio que sai do meio cruza o contorno
          for (let k = 0; k < ring.length; k++) {
            const [ax, ay] = ring[k], [bx, by] = ring[(k + 1) % ring.length], ex = bx - ax, ey = by - ay, den = ux * ey - uy * ex;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((ax - cx) * ey - (ay - cy) * ex) / den, s = ((ax - cx) * uy - (ay - cy) * ux) / den;
            if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6) return [cx + ux * t, cy + uy * t];
          }
          return [cx, cy];
        });
      } else {
        spots = ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length]; return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]; });
      }
      return spots.map(([x, y], i) => ({ nodeId: node.id, portId: `solid-${i}`, rx: x / w, ry: y / h, x: Math.round(node.x + node.w * x / w), y: Math.round(node.y + node.h * y / h) }));
    },

    // Arrastando os pontos de redimensionar: as medidas acompanham. O cubo e a esfera crescem por igual, com o lado oposto parado
    resizeSolid(it, node, box) {
      it.solidDims ||= dimsOf(node);
      const from = { type: node.type, dims: it.solidDims }, { dir, orig } = it;
      let { w, h } = box;
      if (SOLIDS[node.type].regular) {
        const kx = w / orig.w, ky = h / orig.h, k = !/[we]/.test(dir) ? ky : !/[ns]/.test(dir) ? kx : Math.max(kx, ky);
        w = orig.w * k;
        h = orig.h * k;
      }
      node.dims = fit(from.type, from.dims, w, h);
      ({ w, h } = boxOf(node.type, node.dims));
      return { w, h, x: dir.includes("w") ? orig.x + orig.w - w : orig.x, y: dir.includes("n") ? orig.y + orig.h - h : orig.y };
    },

    redrawSolid(node) {
      const old = document.querySelector(`#board-nodes > [data-node-id="${node.id}"] > svg[data-solid]`);
      if (old) old.outerHTML = this.solidSvg(node, this.solidStyle(node));
    },

    solidStyle(node) {
      const pal = this.resolveNodePalette(node.color), { noFill, noBorder, dashedBorder, fillOpacity } = this.getNodeShapeStyleProps(node);
      return { fill: noFill ? "none" : pal.bg, fillOpacity, stroke: noBorder ? "none" : pal.border, dash: !noBorder && dashedBorder ? ' stroke-dasharray="6 4"' : "" };
    },

    /* ---------- a medida de uma aresta ---------- */

    _solidInput: null, // { nodeId, key, el } do campo aberto

    // A aresta perto do ponto da tela, ou null. As de trás só ganham das da frente se estiverem bem mais perto
    solidEdgeAt(node, clientX, clientY, tolerance = 7) {
      const { w, h, edges } = drawing(node), zoom = this.board.viewport.zoom || 1;
      const p = this.toNodeSpace(this.screenToWorld(clientX, clientY), node), at = [(p.x - node.x) / node.w * w, (p.y - node.y) / node.h * h];
      let best = null, least = tolerance;
      for (const edge of edges) {
        if (!edge.key) continue;
        const far = Math.min(...edge.pts.slice(1).map((q, i) => toSegment(at, edge.pts[i], q))) * zoom;
        const cost = far + (edge.hidden ? 2.5 : 0);
        if (far <= tolerance && cost < least) { least = cost; best = edge; }
      }
      return best;
    },

    // Os pontos de uma aresta na tela, contados a partir do canto da Lousa
    solidEdgeOnScreen(node, edge) {
      const { w, h } = drawing(node);
      return edge.pts.map(([x, y]) => {
        const [wx, wy] = this.fromNodeSpace(node.x + x / w * node.w, node.y + y / h * node.h, node), s = this.worldToScreen(wx, wy);
        return [s.x, s.y];
      });
    },

    // Realça a aresta e mostra a medida; sem aresta, tira o realce
    showSolidEdge(node, edge) {
      const vp = document.getElementById("board-viewport");
      let layer = document.getElementById("board-solid-edge");
      if (!edge || !vp) return layer?.remove();
      if (!layer) {
        vp.insertAdjacentHTML("beforeend", '<div id="board-solid-edge" aria-hidden="true"><svg><path/></svg><span></span></div>');
        layer = document.getElementById("board-solid-edge");
      }
      const pts = this.solidEdgeOnScreen(node, edge), key = SOLIDS[node.type].keys[edge.key];
      const middle = pts.length === 2 ? [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2] : pts[Math.floor(pts.length / 2)];
      layer.querySelector("path").setAttribute("d", pathOf(pts));
      const tag = layer.querySelector("span");
      tag.textContent = `${key.label}: ${text(key.get(dimsOf(node)))} mm`;
      tag.style.left = `${middle[0]}px`;
      tag.style.top = `${middle[1]}px`;
      return middle;
    },

    openSolidInput(node, edge) {
      this.closeSolidInput(false);
      const vp = document.getElementById("board-viewport"), key = SOLIDS[node.type].keys[edge.key];
      const [x, y] = this.showSolidEdge(node, edge);
      document.querySelector("#board-solid-edge span").hidden = true;
      const box = document.createElement("label"), input = document.createElement("input");
      box.className = "board-solid-input";
      box.innerHTML = `<b>${key.label}</b>`;
      box.append(input, "mm");
      input.type = "text";
      input.inputMode = "decimal";
      input.setAttribute("aria-label", `${key.label} em mm`);
      input.title = "Número ou conta, como 120/2 + 5. Enter confirma, Tab vai para a próxima medida, Esc desiste";
      input.value = input.defaultValue = text(key.get(dimsOf(node)));
      box.style.left = `${Math.max(80, Math.min(vp.clientWidth - 80, x))}px`;
      box.style.top = `${Math.max(24, Math.min(vp.clientHeight - 24, y))}px`;
      this._solidInput = { nodeId: node.id, key: edge.key, el: box, input };
      for (const type of ["pointerdown", "click", "dblclick", "wheel", "contextmenu"]) box.addEventListener(type, e => e.stopPropagation());
      input.addEventListener("keydown", async (e) => {
        e.stopPropagation();
        if (!["Enter", "Escape", "Tab"].includes(e.key)) return;
        e.preventDefault();
        if (e.key === "Escape") return this.closeSolidInput(false);
        if (await this.closeSolidInput(true) && e.key === "Tab") this.nextSolidInput(node.id, edge.key, e.shiftKey ? -1 : 1);
      });
      input.addEventListener("blur", () => { if (this._solidInput?.el === box) this.closeSolidInput(true, true); });
      vp.appendChild(box);
      input.focus({ preventScroll: true });
      input.select();
    },

    nextSolidInput(nodeId, key, step) {
      const node = this.board.nodes.find(n => n.id === nodeId);
      if (!node) return;
      const { edges } = drawing(node), keys = Object.keys(SOLIDS[node.type].keys).filter(k => edges.some(e => e.key === k));
      const next = keys[(keys.indexOf(key) + step + keys.length) % keys.length];
      this.openSolidInput(node, edges.find(e => e.key === next && !e.hidden) || edges.find(e => e.key === next));
    },

    // Devolve se a medida valeu. Com erro, o campo continua aberto para corrigir (menos ao clicar fora)
    async closeSolidInput(apply, leaving = false) {
      const open = this._solidInput;
      if (!open) return false;
      const { nodeId, key, el, input } = open, value = input.value.trim();
      const done = () => {
        if (this._solidInput === open) { this._solidInput = null; this.showSolidEdge(null, null); }
        el.remove();
      };
      if (!apply || value === input.defaultValue || !value) { done(); return !!apply; }
      try {
        const length = await this.readSolidLength(value);
        if (this._solidInput !== open) return false;
        const node = this.board?.nodes.find(n => n.id === nodeId);
        if (node) this.setSolidLength(node, key, length);
        done();
        return true;
      } catch (error) {
        showToast(error.message, "warning");
        if (leaving) done();
        else input.select();
        return false;
      }
    },

    // Conta com o motor das cotas do desenho CAD; um número simples não precisa carregá-lo
    async readSolidLength(source) {
      let value = /^\d+(?:[.,]\d+)?$/.test(source) ? Number(source.replace(",", ".")) : null;
      if (value === null) {
        try { await window.CadSketch.engine(); } catch (_) { throw new Error("As contas não carregaram. Digite só o número."); }
        value = window.Model3DStudio.formulaValue.call({ parameters: () => [] }, source);
      }
      if (!(value >= MIN && value <= MAX)) throw new Error(`Use um valor de ${MIN} a ${MAX} mm.`);
      return value;
    },

    setSolidLength(node, key, value) {
      const dims = SOLIDS[node.type].keys[key].set(dimsOf(node), value);
      if (["a", "b", "c"].some(k => !(dims[k] > 0 && dims[k] <= MAX * 2))) throw new Error("Com essa medida a forma ficaria grande demais.");
      this.guardAnimationBeforeEdit?.();
      this.pushHistory();
      const old = { x: node.x, y: node.y, w: node.w, h: node.h };
      node.dims = Object.fromEntries(Object.entries(dims).map(([k, v]) => [k, k === "r" ? v : round(v)]));
      Object.assign(node, boxOf(node.type, node.dims));
      node.y = round(old.y + old.h - node.h); // o canto de baixo, à esquerda, fica parado
      if (node.angle) {
        const [mx, my] = this.rotatePoint(node.x + node.w / 2, node.y + node.h / 2, old.x + old.w / 2, old.y + old.h / 2, node.angle);
        node.x = round(mx - node.w / 2);
        node.y = round(my - node.h / 2);
      }
      this.syncBoundArrows();
      this.scheduleSave();
      this.renderNodesAndSvg();
    }
  });

  // Os tipos entram na lista de formas da Lousa: arrastar do menu, copiar e guardar já funcionam por ela
  for (const [type, { label, color, dims }] of Object.entries(SOLIDS)) {
    const { w, h } = boxOf(type, dims);
    B.SHAPE_DEFS[type] = { label, defaultW: w, defaultH: h, defaultColor: color, defaultText: "", placeholder: "", dims };
  }

  /* ---------- mouse e toque ---------- */

  const busy = () => APP.activeTab !== "lousa" || !B.board || B.activeTool !== "select" || B.editingNodeId || B.radialOpened || B._solidInput;
  // Só na forma que já está selecionada: o primeiro clique numa outra apenas a seleciona
  const current = () => {
    const single = B.getSingleSelected?.();
    const node = single?.kind === "node" ? B.board.nodes.find(n => n.id === single.id) : null;
    return node && B.isSolidNode(node) && !B.isLocked(node) ? node : null;
  };
  const onBoard = target => target?.closest?.("#board-viewport") && !target.closest("button, input, textarea, [data-resize-handle], #board-context-bar, #board-color-arc, #board-context-menu");
  let press = null;

  window.addEventListener("pointermove", (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) press = null;
    if (e.pointerType !== "mouse" || APP.activeTab !== "lousa" || B._solidInput) return;
    const node = !busy() && !B.interaction && onBoard(e.target) ? current() : null;
    const edge = node && B.solidEdgeAt(node, e.clientX, e.clientY);
    if (edge || document.getElementById("board-solid-edge")) B.showSolidEdge(node, edge);
    document.getElementById("board-viewport")?.classList.toggle("is-on-solid-edge", !!edge);
  });

  window.addEventListener("pointerdown", (e) => {
    press = null;
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || !e.isPrimary || busy() || B.spaceHeld || !onBoard(e.target)) return;
    const node = current(), edge = node && B.solidEdgeAt(node, e.clientX, e.clientY, e.pointerType === "mouse" ? 7 : 16);
    if (edge) press = { id: node.id, x: e.clientX, y: e.clientY, tolerance: e.pointerType === "mouse" ? 7 : 16 };
  }, true);

  // No clique, e não ao soltar: no toque, o foco ainda sairia do campo depois do "soltar"
  window.addEventListener("click", (e) => {
    const start = press;
    press = null;
    if (!start || busy()) return;
    const node = current(), edge = node?.id === start.id && B.solidEdgeAt(node, start.x, start.y, start.tolerance);
    if (edge) B.openSolidInput(node, edge);
  });

  // Aproximar ou mover a tela tiraria o realce do lugar
  window.addEventListener("wheel", (e) => {
    if (B._solidInput && !e.target.closest?.(".board-solid-input")) B.closeSolidInput(true, true);
    else if (!B._solidInput) document.getElementById("board-solid-edge")?.remove();
  }, { capture: true, passive: true });
})();
