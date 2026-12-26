// Spline do esboço: um trecho {to, pts, ctrl} vira curvas de Bézier. Usado na tela e no kernel (worker).
// Sem `ctrl` a curva passa por todos os pontos; com `ctrl` os pontos do meio só a puxam.
// Com `rho` o trecho é uma cônica e o único ponto do meio é o vértice dela.
(() => {
  const mix = (terms) => [0, 1].map((i) => terms.reduce((sum, [p, k]) => sum + p[i] * k, 0));

  // [[c1, c2, fim], ...] a partir do ponto `from`
  // Curva cônica: Bézier quadrática racional de pontas `from`/`to` e vértice `a`. rho 0,5 é parábola;
  // abaixo disso é elipse, acima é hipérbole. Sai em pedaços cúbicos com as mesmas tangentes.
  const conic = (from, a, to, rho, pieces = 12) => {
    const w = rho / (1 - rho);
    const at = (t) => {
      const u = 1 - t;
      const k = [u * u, 2 * w * u * t, t * t], d = [-2 * u, 2 * w * (u - t), 2 * t];
      const weight = k[0] + k[1] + k[2], change = d[0] + d[1] + d[2];
      const point = mix([[from, k[0] / weight], [a, k[1] / weight], [to, k[2] / weight]]);
      const slope = mix([[from, d[0] / weight], [a, d[1] / weight], [to, d[2] / weight], [point, -change / weight]]);
      return { point, slope };
    };
    const h = 1 / pieces;
    return Array.from({ length: pieces }, (_, i) => {
      const start = at(i * h), end = at((i + 1) * h);
      return [mix([[start.point, 1], [start.slope, h / 3]]), mix([[end.point, 1], [end.slope, -h / 3]]), i === pieces - 1 ? to : end.point];
    });
  };

  /* Suavidade (G2): `g2.a` e `g2.b` guardam, para cada ponta, a direção que entra na curva e o vetor
     curvatura do vizinho. O primeiro pedaço é dividido em dois (contínuos até a 2ª derivada) e o ponto
     de controle do meio é posto de modo que a curva saia da ponta com essa direção e essa curvatura. */
  const blend = (start, [c1, c2, end], [tx, ty, kx, ky]) => {
    const handle = Math.hypot(c1[0] - start[0], c1[1] - start[1]) / 2, size = Math.hypot(tx, ty);
    if (handle < 1e-6 || size < 1e-9) return [[c1, c2, end]];
    const t = [tx / size, ty / size];
    const d1 = mix([[start, 1], [t, handle]]), d3 = mix([[c2, 0.5], [end, 0.5]]);
    // Quanto o ponto do meio avançava na direção da ponta, antes
    const along = (c2[0] - c1[0]) * t[0] / 2 + (c2[1] - c1[1]) * t[1] / 2;
    const d2 = mix([[d1, 1], [t, along], [[kx, ky], 3 * handle * handle]]);
    const a = mix([[d1, 0.5], [d2, 0.5]]), b = mix([[d2, 0.5], [d3, 0.5]]), middle = mix([[a, 0.5], [b, 0.5]]);
    return [[d1, a, middle], [b, d3, end]];
  };

  const smoothed = (from, list, g2) => {
    if (!g2) return list;
    if (g2.a) list.splice(0, 1, ...blend(from, list[0], g2.a));
    if (g2.b) {
      // A ponta final é a mesma conta, com o último pedaço lido ao contrário
      const [c1, c2, end] = list.at(-1), start = list.length > 1 ? list.at(-2)[2] : from;
      const back = blend(end, [c2, c1, start], g2.b);
      const starts = [end, ...back.map((piece) => piece[2])];
      list.splice(-1, 1, ...back.map(([a, b], i) => [b, a, starts[i]]).reverse());
    }
    return list;
  };

  // Leva a suavidade junto quando o desenho é espelhado ou girado (`f` move um ponto)
  globalThis.mapG2 = (g2, f) => {
    const origin = f([0, 0]);
    const vector = (x, y) => f([x * 1e4, y * 1e4]).map((v, i) => (v - origin[i]) / 1e4);
    return Object.fromEntries(Object.entries(g2).map(([end, [tx, ty, kx, ky]]) => [end, [...vector(tx, ty), ...vector(kx, ky)]]));
  };

  const beziers = (from, { to, pts, ctrl, rho }) => {
    if (rho) return conic(from, pts[0], to, rho);
    const p = [from, ...pts, to], n = p.length - 1;
    const closed = Math.hypot(from[0] - to[0], from[1] - to[1]) < 0.0005;
    // Vizinhos das pontas: espelhados (a curva começa e termina no ponto) ou, fechada, os do outro lado
    const mirror = (a, b) => mix([[a, 2], [b, -1]]);
    const at = (i) => (i < 0 ? (closed && !ctrl ? p[n - 1] : mirror(p[0], p[1])) : i > n ? (closed && !ctrl ? p[1] : mirror(p[n], p[n - 1])) : p[i]);
    return Array.from({ length: n }, (_, i) => {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      if (ctrl) return [mix([[b, 2 / 3], [c, 1 / 3]]), mix([[b, 1 / 3], [c, 2 / 3]]), mix([[b, 1 / 6], [c, 4 / 6], [d, 1 / 6]])];
      return [mix([[b, 1], [c, 1 / 6], [a, -1 / 6]]), mix([[c, 1], [d, -1 / 6], [b, 1 / 6]]), c];
    });
  };

  globalThis.splineBeziers = (from, segment) => smoothed(from, beziers(from, segment), segment.g2);

  globalThis.splinePoints = (from, segment, steps = 16) => {
    const out = [from];
    for (const [c1, c2, end] of globalThis.splineBeziers(from, segment)) {
      const start = out.at(-1);
      for (let k = 1; k <= steps; k++) {
        const t = k / steps, u = 1 - t;
        out.push(mix([[start, u * u * u], [c1, 3 * u * u * t], [c2, 3 * u * t * t], [end, t * t * t]]));
      }
    }
    return out;
  };
})();
