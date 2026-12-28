// Contas e formas do esboço 2D, sem nada da tela: contornos, arcos, tangentes, polígonos e contornos fechados.
// Usado pelos outros arquivos sketch-*.js por window.SketchBase; vem antes deles.
(() => {
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const round = (v) => Math.round(v * 1000) / 1000 || 0; // precisão de 0,001 mm
  const num = (v) => parseFloat(String(v).replace(",", "."));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // Que tipo de elemento foi escolhido: lado, arco, círculo (ou nada que aceite restrição)
  const kindOf = (loops, ref) => {
    const loop = ref && loops[ref.loop];
    if (!loop) return null;
    if (loop.type === "circle") return "circle";
    if (loop.type === "ellipse") return "ellipse";
    if (ref.segment === undefined) return null;
    const g = loop.type === "path" && loop.segments[ref.segment];
    return g?.pts ? "spline" : g?.via ? "arc" : "line";
  };
  const sameRef = (a, b) => a.loop === b.loop && a.segment === b.segment && a.point === b.point;
  // Ponto escolhido junto com lados do mesmo contorno não vale o contorno inteiro (apagar, copiar)
  const withoutExtraPoints = (refs) => refs.filter((r) => r.point === undefined || !refs.some((o) => o.loop === r.loop && o.point === undefined));
  // Um ponto ({loop, point}) já é uma ponta deste elemento, ou o próprio centro deste círculo
  const onElement = (loops, p, ref) => {
    if (p.loop !== ref.loop) return false;
    if (ref.point !== undefined) return ref.point === p.point;
    if (p.point === "center") return ref.segment === undefined;
    if (ref.segment === undefined) return false;
    const loop = loops[ref.loop], count = loop.type === "rect" ? 4 : loop.segments.length + (loop.open ? 1 : 0);
    return p.point === ref.segment || p.point === (ref.segment + 1) % count;
  };
  // Um retângulo vira contorno de quatro lados (mesma ordem) quando recebe uma restrição
  const asPath = ({ x, y, w, h, construction, centerline }) => ({ type: "path", ...(construction && { construction }), ...(centerline && { centerline }), start: [x, y], segments: [[x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((to) => ({ to: to.map(round) })) });

  const { TOOLS, VARIANTS } = window.SketchTools;
  // Ferramenta → botão do menu que a representa
  const baseTool = (tool) => Object.keys(VARIANTS).find((id) => Object.values(VARIANTS[id]).some((v) => v[0] === tool)) || tool;
  const POLYGONS = ["polygon", "polycircum", "polyedge"];
  const LINES = ["line", "lineguide", "linecenter"];
  const SLOTS = ["slot", "slotcenter", "slotends"];
  const SPLINES = ["spline", "splinectl"];
  // Ponto solto: um contorno aberto sem nenhum trecho
  const lone = (loop) => loop?.type === "path" && !loop.segments.length;
  const TOOL_HINTS = {
    ruler: "Clique no começo e no fim (ou arraste) para medir. Entre dois elementos do desenho, vira cota.",
    text: "Clique onde o texto começa.",
    trim: "Clique no pedaço a apagar, ou segure e passe o mouse por vários: eles são aparados ao soltar.",
    extend: "Clique perto de uma ponta solta: ela se prolonga até o próximo traço.",
    break: "Clique num traço para dividi-lo em dois (perto de um cruzamento, a divisão vai nele).",
    offset: "Clique num contorno, afaste o mouse (ou digite a distância) e clique para criar a cópia paralela.",
    pattern: "Clique no contorno a repetir (ou escolha antes), ajuste colunas e linhas e confirme.",
    patterncircle: "Clique no contorno a repetir (ou escolha antes); depois, um clique muda o centro do giro.",
    mirror: "Clique na reta (ou num eixo) que serve de espelho. Sem nada escolhido antes, clique depois nos contornos.",
    fillet: "Clique num canto entre duas retas e afaste o mouse (ou digite o raio); clique de novo para aplicar.",
    chamfer: "Clique num canto entre duas retas e afaste o mouse (ou digite a distância); clique de novo para aplicar.",
    point: "Clique para colocar um ponto; perto de uma linha ou curva, ele gruda nela.",
    conic: "Clique no início, no fim e no vértice. A roda do mouse muda o rho (0,5 é parábola).",
    spline: "Clique nos pontos por onde a curva passa. Enter, botão direito ou clique no último ponto termina; no primeiro, fecha.",
    splinectl: "Clique nos pontos de controle. Enter, botão direito ou clique no último ponto termina; no primeiro, fecha.",
    slot: "Clique nos centros das duas pontas e num terceiro ponto para a largura.",
    slotcenter: "Clique no meio do rasgo, no centro de uma ponta e num ponto para a largura.",
    slotends: "Clique nos dois extremos do rasgo e num terceiro ponto para a largura.",
    ellipse: "Clique no centro, na ponta de um eixo e num terceiro ponto para a largura.",
    polygon: "Clique no centro e num vértice. A roda do mouse ou as teclas + e − mudam os lados.",
    polycircum: "Clique no centro e no meio de um lado. A roda do mouse ou as teclas + e − mudam os lados.",
    polyedge: "Clique nas duas pontas de um lado. A roda do mouse ou as teclas + e − mudam os lados.",
    arccenter: "Clique no centro, no começo do arco e onde ele termina.",
    arctan: "Clique na ponta solta de uma linha ou arco e depois onde o arco termina.",
    circle2: "Clique nas duas pontas de um diâmetro.",
    circle3: "Clique em três pontos por onde o círculo passa.",
    circletan: "Clique em duas linhas e depois onde der o raio, ou numa terceira linha.",
  };

  /* Filete ou chanfro num canto entre duas retas: onde os lados passam a terminar e o trecho novo */
  const cornerCut = (draft, size) => {
    const { p, u, v, half, type } = draft;
    const t = type === "fillet" ? size / Math.tan(half) : size; // quanto de cada lado é consumido
    if (!(size > 0.001) || t > draft.max - 0.001) return null;
    const on = (d, k) => [round(p[0] + d[0] * k), round(p[1] + d[1] * k)];
    const from = on(u, t), to = on(v, t);
    if (type !== "fillet") return { from, to };
    const length = Math.hypot(u[0] + v[0], u[1] + v[1]);
    const middle = [(u[0] + v[0]) / length, (u[1] + v[1]) / length];
    return { from, to, via: on(middle, size / Math.sin(half) - size) };
  };

  /* Polígono regular: contorno fechado de n lados iguais */
  const regularPolygon = (tool, a, p, n) => {
    const size = dist(a, p);
    if (size < 0.001) return null;
    const step = (Math.PI * 2) / n;
    let center = a, r = size, first = Math.atan2(p[1] - a[1], p[0] - a[0]);
    if (tool === "polycircum") { r = size / Math.cos(Math.PI / n); first += Math.PI / n; }
    if (tool === "polyedge") {
      // Os dois pontos são um lado; o polígono fica à esquerda de quem vai do primeiro ao segundo
      const apothem = size / (2 * Math.tan(Math.PI / n));
      center = [(a[0] + p[0]) / 2 - ((p[1] - a[1]) / size) * apothem, (a[1] + p[1]) / 2 + ((p[0] - a[0]) / size) * apothem];
      r = size / (2 * Math.sin(Math.PI / n));
      first = Math.atan2(a[1] - center[1], a[0] - center[0]);
    }
    const nodes = Array.from({ length: n }, (_, k) => [round(center[0] + r * Math.cos(first + step * k)), round(center[1] + r * Math.sin(first + step * k))]);
    return { type: "path", start: nodes[0], segments: [...nodes.slice(1), nodes[0]].map((to) => ({ to: [...to] })), sides: n, r: round(r) };
  };

  /* Rasgo: duas retas paralelas fechadas por duas meias-voltas. `a` e `b` são os dois primeiros cliques */
  const slotShape = (tool, a, b, p) => {
    const size = dist(a, b);
    if (size < 0.001) return null;
    const u = [(b[0] - a[0]) / size, (b[1] - a[1]) / size], n = [-u[1], u[0]];
    const r = Math.abs((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]);
    if (r < 0.001) return null;
    const along = (q, k, side = 0) => [round(q[0] + u[0] * k + n[0] * side), round(q[1] + u[1] * k + n[1] * side)];
    // Centros das duas pontas, conforme o que os cliques marcaram
    let c1 = a, c2 = b;
    if (tool === "slotcenter") c1 = [2 * a[0] - b[0], 2 * a[1] - b[1]];
    if (tool === "slotends") {
      if (size <= 2 * r + 0.001) return null; // mais largo que comprido não é rasgo
      c1 = along(a, r);
      c2 = along(b, -r);
    }
    const start = along(c1, 0, -r);
    return {
      type: "path", start,
      segments: [{ to: along(c2, 0, -r) }, { to: along(c2, 0, r), via: along(c2, r) }, { to: along(c1, 0, r) }, { to: [...start], via: along(c1, -r) }],
      slot: [round(dist(c1, c2) + 2 * r), round(2 * r)],
    };
  };

  /* Arcos: tudo acaba num trecho "vai até to passando por via" */
  const TURN = Math.PI * 2;
  const angleFrom = (center, p) => Math.atan2(p[1] - center[1], p[0] - center[0]);
  const onCircle = (center, r, a) => [round(center[0] + r * Math.cos(a)), round(center[1] + r * Math.sin(a))];
  // Arco pelo centro: o giro acompanha o ponteiro, então dá para passar de meia volta para qualquer lado
  const arcByCenter = (draft, p) => {
    const { c, a } = draft;
    const r = dist(c, a), begin = angleFrom(c, a);
    const near = draft.sweep || 0;
    let sweep = angleFrom(c, p) - begin;
    sweep = near + Math.atan2(Math.sin(sweep - near), Math.cos(sweep - near));
    if (Math.abs(sweep) >= TURN) sweep %= TURN;
    draft.sweep = sweep;
    return Math.abs(sweep) < 0.01 ? null : { from: a, via: onCircle(c, r, begin + sweep / 2), to: onCircle(c, r, begin + sweep), r: round(r) };
  };
  // Arco tangente: sai de `start` na direção `dir` e chega em p
  const arcTangent = ({ start, dir }, p) => {
    const n = [-dir[1], dir[0]], v = [p[0] - start[0], p[1] - start[1]];
    const side = n[0] * v[0] + n[1] * v[1];
    if (Math.abs(side) < 1e-4) return null;
    const k = (v[0] ** 2 + v[1] ** 2) / (2 * side);
    const c = [start[0] + n[0] * k, start[1] + n[1] * k], r = Math.abs(k);
    const begin = angleFrom(c, start), mod = (x) => ((x % TURN) + TURN) % TURN;
    const sweep = k > 0 ? mod(angleFrom(c, p) - begin) : -mod(begin - angleFrom(c, p));
    return { from: start, via: onCircle(c, r, begin + sweep / 2), to: [...p], r: round(r) };
  };

  /* Círculos tangentes: cada linha vira n·x = c, com n de tamanho 1 */
  const lineOf = ([a, b]) => {
    const length = dist(a, b), n = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
    return { a, b, n, c: n[0] * a[0] + n[1] * a[1] };
  };
  const offset = (l, p) => l.n[0] * p[0] + l.n[1] * p[1] - l.c;
  // Tangente a duas linhas, no canto em que o ponteiro está; o ponteiro dá o raio
  const tangentTwo = (l, m, p, step) => {
    const snapped = (r) => (step ? Math.round(r / step) * step : r);
    const s = Math.sign(offset(l, p)) || 1, t = Math.sign(offset(m, p)) || 1;
    const cross = l.n[0] * m.n[1] - l.n[1] * m.n[0];
    if (Math.abs(cross) < 1e-6) {
      // Paralelas: o raio é a metade da distância e o ponteiro escolhe o lugar ao longo delas
      const gap = offset(m, l.a), r = Math.abs(gap) / 2;
      const move = gap / 2 - offset(l, p);
      const flip = Math.sign(l.n[0] * m.n[0] + l.n[1] * m.n[1]) || 1;
      return r > 0.0005 && flip ? { center: [p[0] + l.n[0] * move, p[1] + l.n[1] * move], r } : null;
    }
    const meet = [(l.c * m.n[1] - m.c * l.n[1]) / cross, (l.n[0] * m.c - m.n[0] * l.c) / cross];
    // Direção em que as distâncias (com os sinais do canto) às duas linhas crescem iguais
    const u = [(s * m.n[1] - t * l.n[1]) / cross, (t * l.n[0] - s * m.n[0]) / cross];
    const size = u[0] ** 2 + u[1] ** 2;
    const along = ((p[0] - meet[0]) * u[0] + (p[1] - meet[1]) * u[1]) / size;
    const r = snapped(Math.max(0, along));
    return r > 0.0005 ? { center: [meet[0] + u[0] * r, meet[1] + u[1] * r], r } : null;
  };
  // Tangente a três linhas: das soluções, a que encosta dentro dos próprios lados e mais perto do ponteiro
  const tangentThree = (lines, p) => {
    const det = (q) => q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0]);
    let best = null;
    for (let signs = 0; signs < 8; signs++) {
      // n·centro − s·r = c em cada linha
      const rows = lines.map((l, i) => [l.n[0], l.n[1], signs & (1 << i) ? 1 : -1]);
      const d = det(rows);
      if (Math.abs(d) < 1e-6) continue;
      const [x, y, r] = [0, 1, 2].map((k) => det(rows.map((row, i) => row.map((v, j) => (j === k ? lines[i].c : v)))) / d);
      if (!(r > 0.0005)) continue;
      const touching = lines.filter((l) => {
        const t = ((x - l.a[0]) * (l.b[0] - l.a[0]) + (y - l.a[1]) * (l.b[1] - l.a[1])) / dist(l.a, l.b) ** 2;
        return t > -0.001 && t < 1.001;
      }).length;
      const away = dist([x, y], p);
      if (!best || touching > best.touching || (touching === best.touching && away < best.away)) best = { center: [x, y], r, touching, away };
    }
    return best;
  };

  // Círculo e elipse são um elemento só, sem lados nem vértices
  const whole = (loop) => loop.type === "circle" || loop.type === "ellipse";
  // Elipse {cx, cy, rx, ry, angle}: rx acompanha o ângulo (em graus), ry é perpendicular
  const ellipseAt = ({ cx, cy, rx, ry, angle }, t) => {
    const a = (angle * Math.PI) / 180;
    return [cx + rx * Math.cos(t) * Math.cos(a) - ry * Math.sin(t) * Math.sin(a), cy + rx * Math.cos(t) * Math.sin(a) + ry * Math.sin(t) * Math.cos(a)];
  };
  const ellipsePoints = (loop, n = 64) => Array.from({ length: n + 1 }, (_, i) => ellipseAt(loop, (i / n) * Math.PI * 2));

  // Contorno de cada desenho como pontos (os arcos entram pelo ponto do meio)
  const pointsOf = (loop) =>
    loop.type === "rect" ? [[loop.x, loop.y], [loop.x + loop.w, loop.y], [loop.x + loop.w, loop.y + loop.h], [loop.x, loop.y + loop.h]]
    : loop.type === "circle" ? [[loop.cx - loop.r, loop.cy], [loop.cx + loop.r, loop.cy], [loop.cx, loop.cy - loop.r], [loop.cx, loop.cy + loop.r]]
    : loop.type === "ellipse" ? [0, 1, 2, 3].map((k) => ellipseAt(loop, (k * Math.PI) / 2).map(round))
    : [loop.start, ...loop.segments.flatMap((s) => (s.via ? [s.via, s.to] : [...(s.pts || []), s.to]))];

  const boxOf = (loops) => {
    // Numa elipse girada as pontas dos eixos não bastam: a caixa sai do contorno
    const all = loops.flatMap((l) => (l.type === "ellipse" ? ellipsePoints(l) : pointsOf(l)));
    return [0, 1].map((i) => [Math.min(...all.map((p) => p[i])), Math.max(...all.map((p) => p[i]))]);
  };

  // Geometria de construção guia o desenho e não vira sólido; a linha de centro é uma delas (eixo)
  const marks = (l) => ({ ...(l?.construction && { construction: true }), ...(l?.centerline && { centerline: true }) });
  const shifted = (loop, du, dv) => {
    const move = (p) => [round(p[0] + du), round(p[1] + dv)];
    if (loop.type === "rect") return { ...loop, x: round(loop.x + du), y: round(loop.y + dv) };
    if (whole(loop)) return { ...loop, cx: round(loop.cx + du), cy: round(loop.cy + dv) };
    return { type: "path", ...marks(loop), ...(loop.open && { open: true }), ...(loop.word && { word: { ...loop.word, at: move(loop.word.at) } }), start: move(loop.start), segments: loop.segments.map((s) => (s.pts ? { to: move(s.to), pts: s.pts.map(move), ...(s.ctrl && { ctrl: true }), ...(s.rho && { rho: s.rho }), ...(s.g2 && { g2: s.g2 }) } : s.via ? { to: move(s.to), via: move(s.via) } : { to: move(s.to) })) };
  };

  // Contorno como corrente de trechos que lembram de onde vieram (para levar as restrições junto)
  const chainOf = (loop, index) => ({ start: loop.start, segments: loop.segments.map((g, segment) => ({ ...g, src: `${index}:${segment}` })) });
  const endOf = (chain) => chain.segments.at(-1)?.to || chain.start;
  const reversed = (chain) => {
    const nodes = [chain.start, ...chain.segments.map((g) => g.to)];
    return { start: endOf(chain), segments: chain.segments.map((g, i) => ({ ...g, to: nodes[i], ...(g.pts && { pts: [...g.pts].reverse() }), ...(g.g2 && { g2: { ...(g.g2.a && { b: g.g2.a }), ...(g.g2.b && { a: g.g2.b }) } }) })).reverse() };
  };
  const meets = (a, b) => dist(a, b) < 0.0005;
  // Desenhos 16×16 dos símbolos de restrição
  const LOCK = "M5 7.5V6a3 3 0 0 1 6 0v1.5 M4.5 7.5h7v5h-7z";
  const GLYPHS = {
    length: LOCK,
    radius: LOCK,
    horizontal: "M3 8h10",
    vertical: "M8 3v10",
    parallel: "M4 12l4-8 M8 12l4-8",
    perpendicular: "M8 3v9 M3 12h10",
    equal: "M4 6h8 M4 10h8",
    tangent: "M3 13h10 M8 13a4 4 0 1 1 0-8a4 4 0 1 1 0 8",
    coincident: "M8 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6 M2 8h3 M11 8h3",
    midpoint: "M2 12h12 M8 12l-3-6h6z",
    collinear: "M2 8h5 M9 8h5",
    symmetric: "M8 2v12 M5 5L2 8l3 3 M11 5l3 3-3 3",
    fixed: "M8 7v6 M4 13h8 M8 3a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
    smooth: "M2 12c4 0 3-8 6-8s2 8 6 8",
    concentric: "M8 3a5 5 0 1 0 0 10a5 5 0 1 0 0-10 M8 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4",
  };

  // Onde está o ponto de número `point` (ou o centro) de um contorno
  const pointAtRef = (loop, point) => (point === "center" ? [loop.cx, loop.cy]
    : loop.type === "rect" ? pointsOf(loop)[point]
    : point ? loop.segments[point - 1]?.to : loop.start);

  // Refaz a lista de desenhos e reaponta as restrições; as que perderam o lado saem
  const rebuild = (loops, constraints, removed, chains) => {
    const where = new Map();
    const next = [];
    loops.forEach((loop, i) => {
      if (removed.has(i)) return;
      for (let g = 0; g < (loop.segments?.length || 0); g++) where.set(`${i}:${g}`, { loop: next.length, segment: g });
      where.set(`${i}:`, { loop: next.length });
      next.push(loop);
    });
    for (const chain of chains) {
      if (!chain.segments.length) continue;
      chain.segments.forEach((g, segment) => g.src && where.set(g.src, { loop: next.length, segment }));
      const open = !meets(chain.start, endOf(chain));
      const from = chain.segments.find((g) => g.src)?.src;
      next.push({ type: "path", ...marks(from && loops[Number(from.split(":")[0])]), ...(open && { open: true }), start: chain.start, segments: chain.segments.map((g) => (g.pts ? { to: g.to, pts: g.pts, ...(g.ctrl && { ctrl: true }), ...(g.rho && { rho: g.rho }), ...(g.g2 && { g2: g.g2 }) } : g.via ? { to: g.to, via: g.via } : { to: g.to })) });
    }
    // Um ponto é reencontrado pela posição, só nos contornos que vieram do dele
    const movePoint = (r) => {
      const derived = [...where].filter(([key]) => key.startsWith(`${r.loop}:`)).map(([, to]) => to.loop);
      if (r.point === "center") return derived.length ? { loop: derived[0], point: "center" } : undefined;
      const old = loops[r.loop];
      const p = old && pointAtRef(old, r.point);
      if (!p) return undefined;
      for (const loop of new Set(derived)) {
        const point = pointsOf(next[loop]).findIndex((q) => meets(p, q));
        if (point >= 0) return { loop, point: next[loop].type === "path" && !next[loop].open ? point % (next[loop].segments.length || 1) : point };
      }
      return undefined;
    };
    // Ponta de cota presa ao meio de um elemento leva a âncora junto
    const carry = (r, to) => to && (r.anchor ? { ...to, anchor: r.anchor } : to);
    const kept = constraints.map((c) => ({ ...c, refs: c.refs.map((r) => (r.point !== undefined ? movePoint(r) : carry(r, where.get(`${r.loop}:${r.segment ?? ""}`)))) }))
      .filter((c) => c.refs.every(Boolean) && !(["coincident", "midpoint"].includes(c.type) && onElement(next, c.refs[0], c.refs[1])));
    return [next, kept];
  };
  // O que sobra de uma linha achatada no plano: ponto, reta, arco, círculo ou várias retas
  const projected = (points) => {
    const first = points[0], last = points.at(-1);
    const farthest = (from) => points.reduce((best, p) => (dist(p, from) > dist(best, from) ? p : best), from);
    const a = farthest(first), b = farthest(a);
    if (dist(a, b) < 0.01) return { type: "point", p: first };
    const length = dist(a, b);
    // Toda sobre uma reta (aresta reta, ou círculo visto de perfil)
    if (points.every((p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length < 0.01)) {
      return { type: "path", start: a, segments: [{ to: b }] };
    }
    const closed = dist(first, last) < 0.01;
    const n = points.length - 1;
    const [p, q, r] = closed ? [first, points[Math.floor(n / 3)], points[Math.floor((2 * n) / 3)]] : [first, points[Math.floor(n / 2)], last];
    const d = 2 * (p[0] * (q[1] - r[1]) + q[0] * (r[1] - p[1]) + r[0] * (p[1] - q[1]));
    if (Math.abs(d) > 1e-9 && points.length > 3) {
      const [sp, sq, sr] = [p, q, r].map(([x, y]) => x * x + y * y);
      const center = [(sp * (q[1] - r[1]) + sq * (r[1] - p[1]) + sr * (p[1] - q[1])) / d, (sp * (r[0] - q[0]) + sq * (p[0] - r[0]) + sr * (q[0] - p[0])) / d];
      const radius = dist(center, p);
      if (points.every((m) => Math.abs(dist(center, m) - radius) < Math.max(0.02, radius * 0.002))) {
        return closed ? { type: "circle", cx: round(center[0]), cy: round(center[1]), r: round(radius) } : { type: "path", start: first, segments: [{ to: last, via: q }] };
      }
    }
    // Outra curva (elipse, spline): uma poligonal
    const step = Math.max(1, Math.ceil(n / 32));
    const nodes = points.filter((_, i) => i % step === 0 && i < n);
    return { type: "path", start: nodes[0], segments: [...nodes.slice(1), last].map((to) => ({ to })) };
  };

  // Emenda as correntes que se tocam nas pontas
  const joined = (chains) => {
    const list = chains.map((c) => ({ start: c.start, segments: [...c.segments] }));
    const touch = (a, b) => dist(a, b) < 0.01;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        let head = list[i], tail = list[j];
        if (touch(head.start, endOf(head))) break; // já fechou
        if (touch(head.start, tail.start) || touch(head.start, endOf(tail))) head = reversed(head);
        if (!touch(endOf(head), tail.start)) tail = reversed(tail);
        if (!touch(endOf(head), tail.start)) continue;
        list[i] = { start: head.start, segments: [...head.segments, ...tail.segments] };
        list.splice(j, 1);
        j = i; // a ponta mudou: procura de novo
      }
      // A última emenda fecha exatamente no começo
      const chain = list[i], end = chain.segments.at(-1);
      if (chain.segments.length > 1 && touch(chain.start, end.to)) chain.segments[chain.segments.length - 1] = { ...end, to: chain.start };
    }
    return list;
  };

  // Só os contornos fechados viram sólido
  const closedOnly = (loops, constraints) => rebuild(loops, constraints, new Set(loops.flatMap((l, i) => (l.open ? [i] : []))), []);

  window.SketchBase = {
    clone, round, num, dist, kindOf, sameRef, withoutExtraPoints, onElement, asPath, baseTool, POLYGONS, LINES, SLOTS, SPLINES, lone, TOOL_HINTS,
    cornerCut, regularPolygon, slotShape, TURN, angleFrom, onCircle, arcByCenter, arcTangent, lineOf, offset, tangentTwo, tangentThree, whole, ellipseAt,
    ellipsePoints, pointsOf, boxOf, marks, shifted, chainOf, endOf, reversed, meets, LOCK, GLYPHS, pointAtRef, rebuild, projected, joined, closedOnly,
  };
})();
