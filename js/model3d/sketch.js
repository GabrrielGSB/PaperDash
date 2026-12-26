// Fase 3 da Modelagem 3D: esboço 2D num plano ou face, extrusão, revolução e
// edição de passos antigos do histórico. Completa o window.Model3DStudio.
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

  const TOOLS = [
    ["ruler", "Régua: cota entre dois pontos", "M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l3 3M13 6l2 2"],
    ["select", "Selecionar", "M5 3l14 8-6 2-3 6z"],
    ["line", "Linha (Shift: construção; Ctrl: centro)", "M6.800 17.200L17.200 6.800M2.500 19a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM16.500 5a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0z"],
    ["arc", "Arco", "M3 18A9.200 9.200 0 1 1 21 18M1.5 18a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 7a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 18a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["rect", "Retângulo", "M4 6h16v12H4zM2.5 18a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 6a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["circle", "Círculo", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM12 12l6.400-6.400M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["polygon", "Polígono", "M12 3l9 6.600-3.400 10.600H6.400L3 9.600zM12 12.500l9-2.900M10.5 12.5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 9.6a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["ellipse", "Elipse", "M3 12a9 6.500 0 1 0 18 0a9 6.500 0 1 0-18 0zM12 12h9M12 12V5.500M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 5.5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["slot", "Rasgo", "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM5.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["fillet", "Filete (Shift: chanfro)", "M4 20V12a8 8 0 0 1 8-8h8M2.500 20a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["trim", "Aparar (Shift: estender; Ctrl: quebrar)", "M4 4l12.500 12.500M4 20L16.500 7.500M16 19a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0zM16 5a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0z"],
    ["offset", "Deslocar", "M4 20V10a6 6 0 0 1 6-6h10M9 20v-9a2 2 0 0 1 2-2h9"],
    ["mirror", "Espelhar", "M12 3v3M12 10.500v3M12 18v3M9 6L3 18h6zM15 6l6 12h-6z"],
    ["pattern", "Padrão retangular (Shift: circular)", "M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h6v6h-6z"],
    ["spline", "Spline por pontos de ajuste", "M3 17C7 3 11 3 12 12s5 9 9-5M1.5 17a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 7a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["conic", "Curva cônica", "M4 19C8 5 16 5 20 19M4 19L12 5l8 14M2.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM10.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    ["point", "Ponto", "M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM12 3v4M12 17v4M3 12h4M17 12h4"],
    ["text", "Texto", "M5 6V4h14v2M12 4v16M9 20h6"],
  ];

  // Com Shift ou Ctrl, o botão do menu circular vira uma variante
  const VARIANTS = { line: {
    Shift: ["lineguide", "Linha de construção", "M4 20l3-3M10 14l4-4M17 7l3-3"],
    Control: ["linecenter", "Linha de centro", "M3 21l7-7M12 12l.01 0M14 10l7-7"],
  }, pattern: {
    Shift: ["patterncircle", "Padrão circular", "M12 2.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM12 16.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM4.5 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5zM19.5 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5zM12 11.5v1"],
  }, trim: {
    Shift: ["extend", "Estender", "M3 4v16M21 12H8M12 8l-4 4 4 4"],
    Control: ["break", "Quebrar", "M3 12h6M15 12h6M13 5l-2 14"],
  }, fillet: {
    Shift: ["chamfer", "Chanfro", "M4 20v-9l7-7h9M2.500 20a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, rect: {
    Shift: ["rectcenter", "Retângulo pelo centro", "M4 5h16v14H4zM12 12l8-7M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["rect3", "Retângulo por 3 pontos", "M3 10L15 4l5 10-12 6zM1.5 10a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM13.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 14a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, arc: {
    Shift: ["arccenter", "Arco pelo centro", "M20 19A15 15 0 0 0 5 4M5 19V8M5 19h11M3.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM3.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM18.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["arctan", "Arco tangente", "M3 19h9a9 9 0 0 0 9-9V8M10.5 19a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM19.5 6a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, polygon: {
    Shift: ["polycircum", "Polígono circunscrito", "M12 3l9 6.600-3.400 10.600H6.400L3 9.600zM12 12.500l4.500-6.200M10.5 12.5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15 6.3a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["polyedge", "Polígono por um lado", "M12 3l9 6.600-3.400 10.600H6.400L3 9.600zM4.9 20.2a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM16.1 20.2a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, slot: {
    Shift: ["slotcenter", "Rasgo pelo centro", "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM12 12h5M10.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["slotends", "Rasgo pelo comprimento total", "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7zM0.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM20.5 12a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, spline: {
    Shift: ["splinectl", "Spline por pontos de controle", "M3 18C5 6 19 6 21 18M3 18L7 5M7 5h10M17 5l4 13M5.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM15.5 5a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
  }, circle: {
    Shift: ["circle2", "Círculo por 2 pontos", "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM6.300 17.700L17.700 6.300M4.8 17.7a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM16.2 6.3a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Control: ["circle3", "Círculo por 3 pontos", "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0zM10.5 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM3.6 16a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0zM17.4 16a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0z"],
    Alt: ["circletan", "Círculo tangente", "M3 3v18h18M3 14a7 7 0 1 0 14 0a7 7 0 1 0-14 0z"],
  } };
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

  Object.assign(window.Model3DStudio, {
    SKETCH_TOOLS: TOOLS, TOOL_VARIANTS: VARIANTS,
    sketch: null,
    childPath: null,

    /* ---------------- passos antigos (filhos de grupos) ---------------- */
    // Peça apontada por [grupo, ..., filho]
    resolve(path, list = this.model.features) {
      let node = null;
      for (const id of path) {
        node = list.find((f) => f.id === id);
        if (!node) return null;
        list = node.children || [];
      }
      return node;
    },

    target() {
      return this.childPath ? this.resolve(this.childPath) : this.selected();
    },

    selectChild(path) {
      this.selection = [path[0]];
      this.childPath = path.length > 1 ? path : null;
      this.refresh();
    },

    removeChild() {
      const path = this.childPath;
      if (!path) return;
      const parent = this.resolve(path.slice(0, -1));
      if (parent.children.length <= 1) return showToast("O grupo precisa de pelo menos uma peça.", "info");
      this.childPath = null;
      this.change(() => {
        const group = this.resolve(path.slice(0, -1));
        group.children = group.children.filter((c) => c.id !== path.at(-1));
      });
    },

    // Posição de um passo no mundo, passando pelos grupos acima dele
    worldOf(path) {
      let f = this.resolve(path);
      let world = { position: f.position, rotation: f.rotation, mirror: f.mirror };
      for (let i = path.length - 1; i > 0; i--) world = this.view.compose(this.resolve(path.slice(0, i)), world);
      return world;
    },

    /* ---------------- entrar e sair do esboço ---------------- */
    // face: { id, point, normal } para desenhar numa face; sem ela, o plano é escolhido antes
    // then: o que fazer com o esboço já aberto (por exemplo, escolher a ferramenta)
    startSketch(face, then) {
      this.closeTool?.();
      if (!face) return this.pickSketchPlane(then);
      this.openSketch({ plane: this.view.planeFromFace(face), loops: [], h: 10, onFace: face.id || null, edit: null });
      then?.();
    },

    /* ---------------- escolha do plano ---------------- */
    // Mostra os três planos da origem na cena; também vale clicar numa face de uma peça
    pickSketchPlane(then) {
      this.closeSketch();
      this.setTool(null);
      this.select(null);
      const planes = [
        { id: "xy", label: "XY", rotation: [0, 0, 0] },
        { id: "xz", label: "XZ", rotation: [90, 0, 0] },
        { id: "yz", label: "YZ", rotation: [90, 90, 0] },
      ].map((p) => ({ ...p, position: [0, 0, 0] }));
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "m3d-planes");
      svg.innerHTML = planes.map((p) => `<g class="m3d-plane is-${p.id}" data-plane="${p.id}" role="button" tabindex="0" aria-label="Desenhar no plano ${p.label}"><polygon></polygon><text>${p.label}</text></g>`).join("");
      this.view.el.appendChild(svg);
      this.planePick = { svg, planes, then };

      const choose = (e) => {
        // Uma face de peça sob o ponteiro vale mais que o plano desenhado por cima dela
        const face = e.type === "click" && this.view.faceAt(e.clientX, e.clientY);
        if (face) return this.pickSketchFace(face);
        const id = e.target.closest?.("[data-plane]")?.dataset.plane;
        const plane = planes.find((p) => p.id === id);
        if (plane) this.openPickedPlane({ plane: { position: plane.position, rotation: plane.rotation }, onFace: null });
      };
      svg.addEventListener("click", choose);
      svg.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(e); } });

      // Tamanho fixo na tela, qualquer que seja o zoom
      const unit = () => {
        const o = this.view.planeScreen(planes[0], [0, 0]);
        const axes = [[planes[0], [10, 0]], [planes[0], [0, 10]], [planes[1], [0, 10]]].map(([p, uv]) => {
          const q = this.view.planeScreen(p, uv);
          return [(q[0] - o[0]) / 10, (q[1] - o[1]) / 10];
        });
        return { o, axes, px: Math.max(...axes.map((v) => Math.hypot(...v)), 1e-6) };
      };
      const draw = () => {
        const box = svg.getBoundingClientRect();
        const size = 68 / unit().px;
        // Os planos ficam virados para quem olha, como um canto de sala, sem um cobrir o outro
        const [sx, sy, sz] = this.view.viewSide().map((v) => (v < 0 ? -1 : 1));
        const signs = { xy: [sx, sy], xz: [sx, sz], yz: [sy, sz] };
        for (const p of planes) {
          const [a, b] = signs[p.id];
          const at = (uv) => { const q = this.view.planeScreen(p, uv); return [q[0] - box.left, q[1] - box.top]; };
          const g = svg.querySelector(`[data-plane="${p.id}"]`);
          g.firstChild.setAttribute("points", [[0, 0], [size, 0], [size, size], [0, size]].map(([u, v]) => at([u * a, v * b]).join(",")).join(" "));
          const [x, y] = at([size * 0.55 * a, size * 0.55 * b]);
          g.lastChild.setAttribute("x", x);
          g.lastChild.setAttribute("y", y);
        }
      };
      // Se algum plano está quase de perfil (ou a origem saiu da tela), vira para a vista isométrica
      const { o, axes, px } = unit();
      const area = (a, b) => Math.abs(a[0] * b[1] - a[1] * b[0]) / (px * px);
      const [x, y, z] = axes;
      const r = svg.getBoundingClientRect();
      const offscreen = o[0] < r.left || o[0] > r.right || o[1] < r.top || o[1] > r.bottom;
      if (offscreen || Math.min(area(x, y), area(x, z), area(y, z)) < 0.2) this.view.lookAtPlane({ position: [0, 0, 0], rotation: [45, 35.264, 0] });
      this.view.setFrameHook(draw);
      draw();
      this.showHint("Escolha onde desenhar: clique num plano ou numa face · Esc cancela");
    },

    // Clique na cena durante a escolha: só faces de peças contam
    pickSketchFace(hit) {
      // O id vem da peça atingida: um esboço salvo na frente dela não conta
      if (hit?.id) this.openPickedPlane({ plane: this.view.planeFromFace(hit), onFace: hit.id });
    },

    openPickedPlane({ plane, onFace }) {
      const { then } = this.planePick;
      this.cancelPlanePick();
      this.openSketch({ plane, loops: [], h: 10, onFace, edit: null });
      then?.();
    },

    cancelPlanePick() {
      const pick = this.planePick;
      if (!pick) return;
      this.planePick = null;
      pick.svg.remove();
      this.view.setFrameHook(null);
      this.showHint();
    },

    editSketch() {
      const path = this.childPath || (this.selectedId ? [this.selectedId] : null);
      const f = path && this.resolve(path);
      if (!f?.params.loops) return;
      const world = this.worldOf(path);
      // Um esboço salvo já está no próprio plano
      const offset = f.type === "extrude" ? -this.extrudeMiddle(f.params) : 0;
      const plane = { position: this.view.offsetPoint(world, [0, 0, offset]), rotation: world.rotation, mirror: world.mirror };
      this.openSketch({
        plane, loops: clone([...f.params.loops, ...(f.params.guides || [])]), h: f.type === "extrude" ? f.params.dir * f.params.h : 10,
        extrude: f.type === "extrude" ? clone({ mode: f.params.mode, h2: f.params.h2, taper: f.params.taper, to: f.params.to }) : null,
        onFace: f.params.onFace || null, edit: path, kind: f.type, constraints: clone(f.params.constraints || []), axis: f.params.axis || "y", angle: f.params.angle || 360, flip: !!f.params.flip,
      });
    },

    openSketch(data) {
      this.closeSketch();
      this.sketch = { axis: "y", angle: 360, ...data, model: this.model, tool: "select", refs: [], ghost: null, draft: null, cursor: null, picked: null, extra: null, history: [], ...data, constraints: data.constraints || [] };
            import("./constraints.js").then(async (m) => {
        const gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        this.analyzer = m.analyze;
        // Parâmetros podem ter mudado desde que o esboço foi salvo
        if (this.sketch) { this.applyExpressions(); this.drawSketch(); }
      }).catch((e) => { console.error(e); showToast("As restrições não carregaram.", "error"); });
      this.setTool(null);
      this.selection = [];
      this.childPath = null;
      this.view.lookAtPlane(this.sketch.plane);
      this.mountSketch();
      this.refresh();
    },

    closeSketch() {
      this.cancelPlanePick();
      this.cancelExtrude?.();
      this.cancelRevolve?.();
      this.cancelOperation?.();
      const s = this.sketch;
      this.closeSketchText?.();
      if (!s) return;
      this.sketch = null;
      s.layer?.remove();
      this.view.el.querySelector(".m3d-len-input")?.remove();
      this.view.el.querySelector("canvas").style.cursor = "";
      s.bar?.remove();
      s.coords?.remove();
      s.listeners?.abort();
      this.view.setFrameHook(null);
      this.showHint();
    },

    cancelSketch() {
      this.closeSketch();
      this.refresh();
    },

    // Esc no esboço pede confirmação antes de descartar; Esc ou Enter de novo confirmam
    askLeaveSketch() {
      const s = this.sketch;
      if (s.leaving) return;
      const box = document.createElement("div");
      box.className = "m3d-leave";
      box.innerHTML = `<div role="alertdialog" aria-modal="true" aria-label="Sair do esboço">
        <b>Sair do esboço?</b>
        <p>${s.edit ? "As alterações serão descartadas." : "O que foi desenhado será descartado."}</p>
        <div><button type="button" class="m3d-btn" data-stay>Continuar desenhando</button>
        <button type="button" class="m3d-btn danger" data-leave>Sair (Esc ou Enter)</button></div></div>`;
      const stay = () => { box.remove(); s.leaving = false; };
      box.addEventListener("pointerdown", (e) => e.stopPropagation());
      box.addEventListener("click", (e) => {
        e.stopPropagation();
        if (e.target.closest("[data-leave]")) this.cancelSketch();
        else if (e.target === box || e.target.closest("[data-stay]")) stay();
      });
      s.leaving = true;
      s.listeners.signal.addEventListener("abort", () => box.remove());
      this.view.el.appendChild(box);
      document.activeElement?.blur?.();
    },

    mountSketch() {
      const s = this.sketch;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "m3d-sketch");
      this.view.el.appendChild(svg);
      s.layer = svg;
      this.bindCotas(svg);
      svg.addEventListener("click", (e) => {
        const label = e.target.closest(".len");
        if (label) this.editLength({ loop: Number(label.dataset.loop), segment: Number(label.dataset.segment) }, e.clientX, e.clientY);
      });

      const bar = document.createElement("div");
      bar.className = "m3d-sketch-bar";
      this.root.querySelector(".m3d-stage").appendChild(bar);
      s.bar = bar;
      bar.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const d = b.dataset;
        if (d.do === "cancel") this.cancelSketch();
        else if (d.do === "save") this.saveSketch();
        else if (d.do === "erase") this.eraseSketchPick();
        else if (d.do === "project") this.projectSketch();
        e.stopPropagation();
      });
      bar.addEventListener("change", (e) => {
        e.stopPropagation();
        const t = e.target;
        if (t.dataset.sides !== undefined) this.setPolygonSides(num(t.value));
        else if (t.dataset.rho !== undefined) this.setConicRho(num(t.value));
        else if (t.dataset.dim) this.setSketchDim(t.dataset.dim, num(t.value));
      });

      // Botões do mouse na cena: o esquerdo desenha e o direito abre as ferramentas.
      // O meio e a roda continuam com a câmera.
      s.listeners = new AbortController();
      const options = { capture: true, signal: s.listeners.signal };
      this.mountCutButton();
      this.mountImportButton();
      import("./sketch-edit.js").then((m) => { this.geo = m; }).catch(() => showToast("As ferramentas de edição não carregaram.", "error"));

      // Desenhando um polígono, a roda muda o número de lados (Shift ou Ctrl+roda dão zoom)
      this.view.el.addEventListener("wheel", (e) => {
        if (!e.ctrlKey && !e.shiftKey && s.draft && s.tool === "conic") {
          e.preventDefault();
          e.stopPropagation();
          return this.setConicRho(this.conicRho + ((e.deltaY || e.deltaX) < 0 ? 0.05 : -0.05));
        }
        if (e.ctrlKey || e.shiftKey || !s.draft || !POLYGONS.includes(s.tool)) return;
        e.preventDefault();
        e.stopPropagation();
        this.setPolygonSides(this.polygonSides + ((e.deltaY || e.deltaX) < 0 ? 1 : -1));
      }, { capture: true, passive: false, signal: s.listeners.signal });
      const canvas = this.view.el.querySelector("canvas");
      let down = null;
      const mine = (e) => e.target === canvas && e.button !== 1;
      this.view.el.addEventListener("pointerdown", (e) => {
        if (!mine(e)) return;
        e.stopPropagation();
        down = { x: e.clientX, y: e.clientY, button: e.button };
        if (e.button === 0) this.sketchDown(e);
      }, options);
      window.addEventListener("pointermove", (e) => {
        if (e.target === canvas || s.drag || s.stroke) this.sketchMove(e, down);
      }, options);
      window.addEventListener("pointerup", (e) => {
        if (!down || e.button !== down.button) return;
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5;
        if (e.target === canvas) e.stopPropagation();
        const start = down;
        down = null;
        if (e.button === 0) this.sketchUp(e, moved, start);
        else if (!moved) {
          if (SPLINES.includes(s.draft?.type)) return this.finishSpline();
          let found = s.tool === "select" && e.target === canvas && this.pickSketch(e, true);
          // Três escolhidos: o menu de um deles oferece a simetria
          if (found && this.openSymmetryMenu?.(found, e.clientX, e.clientY)) return;
          if (found && found.point !== undefined) {
            if (this.openPointMenu?.(found, e.clientX, e.clientY)) return;
            // Sem nada para um ponto: canto de retângulo e centro de círculo caem no menu do contorno
            if (s.loops[found.loop].type !== "path") found = this.pickSketch(e);
          }
          if (found && found.point === undefined) this.openSketchElementMenu(found, e.clientX, e.clientY);
          else this.openSketchMenu(e.clientX, e.clientY);
        }
      }, options);
      window.addEventListener("keydown", (e) => {
        if (APP.activeTab !== "model3d" || e.target.closest?.("input, textarea, select") || document.getElementById("board-radial-editor-backdrop")) return;
        const key = e.key.toLowerCase();
        // Com o tutorial de um botão aberto, o Esc só o fecha
        if (key === "escape" && document.querySelector(".m3d-tutorial")) return;
        if (s.leaving) {
          if (key === "tab" || (key === "enter" && e.target.closest?.("[data-stay]"))) return;
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat && (key === "escape" || key === "enter")) this.cancelSketch();
          return;
        }
        if (key === "enter" && s.draft?.type === "pattern") {
          e.preventDefault();
          e.stopPropagation();
          return this.applyPattern();
        }
        // Começar a digitar um número no meio do desenho abre a caixa de medida
        if (/^[0-9.,]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !s.typed && this.openTyped(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (key === "enter" && SPLINES.includes(s.draft?.type)) this.finishSpline();
        // Enter salva o esboço e sai dele (num botão com foco, vale o botão)
        else if (key === "enter" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.("button")) {
          this.closeRadial(true);
          this.saveSketch();
        } else if (POLYGONS.includes(s.tool) && ["+", "=", "-"].includes(key) && !e.ctrlKey && !e.metaKey) {
          this.setPolygonSides(this.polygonSides + (key === "-" ? -1 : 1));
        } else if (key === "p" && !e.ctrlKey && !e.metaKey && !e.altKey) this.projectSketch();
        else if (key === "i" && !e.ctrlKey && !e.metaKey && !e.altKey) this.intersectSketch();
        else if (key === "escape") {
          if (this.closeRadial()) {} else if (s.stroke) { s.stroke = null; this.drawSketch(); } else if (s.anglePick) s.anglePick = null; else if (s.refs.length) { s.refs = []; this.renderSketchBar(); this.drawSketch(); } else if (s.draft) { s.draft = null; this.drawSketch(); } else if (s.measure) { s.measure = null; this.drawSketch(); } else if (!e.repeat) this.askLeaveSketch();
        } else if (key === "delete" || key === "backspace") this.eraseSketchPick();
        else if ((e.ctrlKey || e.metaKey) && key === "z") this.undoSketch();
        else if (!((e.ctrlKey || e.metaKey) && (key === "y" || key === "d"))) return;
        e.preventDefault();
        e.stopPropagation();
      }, options);

      // Mesmo retângulo de seleção da cena 3D, aqui com o botão esquerdo: só na ferramenta de selecionar
      // e começando no vazio (arrastar um desenho o move)
      import("./marquee.js").then((m) => {
        if (this.sketch !== s) return;
        m.createMarquee({
          el: this.view.el, canvas, signal: s.listeners.signal, button: 0,
          enabled: (e) => s.tool === "select" && !s.anglePick && !this.pickSketch(e, e.shiftKey),
          onDrag: (box, full, additive, drag) => this.boxSketch(m, box, full, additive, drag),
        });
      });

      this.view.setFrameHook(() => this.drawSketch());
      this.renderSketchBar();
      this.drawSketch();
    },

    conicRho: 0.5,
    // Vale para a cônica escolhida; sem escolha, para as próximas
    setConicRho(n) {
      const s = this.sketch;
      if (Number.isFinite(n)) {
        const rho = Math.min(0.95, Math.max(0.05, Math.round(n * 1000) / 1000));
        const g = s.picked && s.loops[s.picked.loop]?.segments?.[s.picked.segment];
        if (g?.rho && s.tool === "select") {
          this.keep();
          const loops = JSON.parse(JSON.stringify(s.loops));
          loops[s.picked.loop].segments[s.picked.segment].rho = rho;
          s.loops = loops;
        } else this.conicRho = rho;
      }
      this.renderSketchBar();
      this.drawSketch();
    },
    polygonSides: 6,
    setPolygonSides(n) {
      if (Number.isFinite(n)) this.polygonSides = Math.min(64, Math.max(3, Math.round(n)));
      this.renderSketchBar();
      this.drawSketch();
    },

    setSketchTool(tool) {
      const s = this.sketch;
      // Arco e linha fazem parte do mesmo contorno
      if (!(s.draft?.type === "path" && (LINES.includes(tool) || tool === "arc"))) s.draft = null;
      if (s.draft) delete s.draft.end;
      // O que estava escolhido é o que o espelho vai copiar
      s.toMirror = tool === "mirror" ? this.selectedSketch() : null;
      const repeat = tool === "pattern" || tool === "patterncircle" ? this.selectedSketch() : [];
      // Régua com dois pontos já escolhidos: a cota sai na hora
      const measured = tool === "ruler" ? this.selectedSketch() : [];
      if (measured.length === 2 && measured.every((r) => r.point !== undefined) && this.addRuler) {
        this.setSketchTool("select");
        return this.addRuler(...measured);
      }
      s.tool = tool;
      s.anglePick = null;
      s.measure = null;
      this.closeSketchText?.();
      if (TOOL_HINTS[tool]) showToast(TOOL_HINTS[tool], "info");
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
      if (repeat.length) this.startPattern(repeat);
    },

    openSketchMenu(x, y) {
      const s = this.sketch;
      const items = TOOLS.map((t) => [...t]);
      items.push(["cancel", "Cancelar o esboço", "M6 6l12 12M18 6L6 18"]);
      this.openRadial(x, y, items, (id) => {
        if (id === "cancel") this.cancelSketch();
        else this.setSketchTool(id);
      }, baseTool(s.tool), false, "sketch");
    },

    /* ---------------- extrudar e revolucionar (pelo menu circular) ---------------- */
    solidItems(onFace) {
      const items = [
        ["extrude", "Extrudar", "M12 15V3M8 7l4-4 4 4M5 15l7 4 7-4M5 15v3l7 4 7-4v-3"],
        ...(onFace ? [["cut", "Cortar na face", "M12 3v12M8 11l4 4 4-4M5 17v3h14v-3"]] : []),
        ["revolve", "Revolucionar", "M12 3v18M7 8c-3 1-4 2.500-4 4s4 4 9 4 9-2 9-4-1-3-4-4M17 5l1 3-3 1"],
        ["more", "Outros sólidos", "M4 8l4-3 4 3-4 3zM4 8v5l4 3 4-3V8M17 14v7M13.5 17.5h7"],
      ];
      // O tipo de extrusão sai do próprio botão: Shift, simétrica; Ctrl, dois lados
      const SYM = "M4 12h16M12 9V3M8.5 6L12 2.5 15.5 6M12 15v6M8.5 18l3.5 3.5 3.5-3.5";
      const TWO = "M3 13h18M8 13V3M5 6l3-3 3 3M16 13v8M13 18l3 3 3-3";
      items.variants = {
        extrude: { Shift: ["extrudesym", "Extrudar simétrico", SYM], Control: ["extrudetwo", "Extrudar em dois lados", TWO] },
        cut: { Shift: ["cutsym", "Cortar simétrico", SYM], Control: ["cuttwo", "Cortar em dois lados", TWO] },
      };
      return items;
    },

    // Trata a escolha; devolve false quando não é uma das ações de sólido
    solidChoice(id, x, y, run) {
      const [, base, mode] = /^(extrude|cut|revolve)(sym|two)?$/.exec(id) || [];
      if (!base) return false;
      const s = this.sketch;
      if (id === "revolve") {
        run("revolve", { ask: true }); // o eixo e o ângulo são escolhidos na cena
        return true;
      }
      run("extrude", { h: base === "cut" ? -10 : 10, ask: true, ...(mode && { extrude: { mode } }) }); // o valor é escolhido na cena
      return true;
    },

    // A partir de um esboço salvo, sem abrir o desenho
    solidFromSaved(id, type, options) {
      const f = this.model.features.find((i) => i.id === id);
      if (!f) return;
      this.closeSketch();
      this.sketch = {
        model: this.model, loops: clone(f.params.loops), constraints: clone(f.params.constraints || []), draft: null,
        plane: { position: f.position, rotation: f.rotation }, onFace: f.params.onFace || null,
        edit: [id], kind: "sketch", h: 10, axis: "y", angle: 360, ...options,
      };
      return this.finishSketch(type);
    },

    /* ---------------- desenho com o mouse ---------------- */
    // Ponto do plano sob o ponteiro, encaixado em pontos existentes, na grade e no alinhamento
    sketchPoint(e) {
      const s = this.sketch;
      const raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw) return null;
      const off = (p) => { const q = this.view.planeScreen(s.plane, p); return Math.hypot(q[0] - e.clientX, q[1] - e.clientY); };
      const near = (p) => off(p) < 10;
      s.snapMark = null;
      const special = this.snapTargets().filter((t) => !(s.drag && s.drag.skip?.(t.p)));
      const existing = [...s.loops.flatMap(pointsOf), ...(s.draft?.type === "path" ? pointsOf(s.draft) : []), ...(SPLINES.includes(s.draft?.type) || s.draft?.type === "conic" ? s.draft.pts : []), [0, 0]]
        .filter((p) => !(s.drag && s.drag.skip?.(p)));
      // Desenhando, Shift desliga o ímã: nada de pontas, centros, contornos ou alinhamento (a grade vale)
      const drawing = !["select", "trim", "extend", "break", "offset", "mirror", "fillet", "chamfer"].includes(s.tool);
      if (drawing && e.shiftKey) return raw.map((v) => round(this.snap ? Math.round(v / this.snap) * this.snap : v));
      // O ponto mais perto do ponteiro, a menos de 10 px (no empate vale o especial, que tem símbolo)
      let hit = null, best = 10;
      for (const p of [...special.map((t) => t.p), ...existing]) {
        const d = off(p);
        if (d < best) { best = d; hit = p; }
      }
      if (hit) {
        s.snapMark = special.find((t) => dist(t.p, hit) < 0.001) || null;
        return [...hit];
      }
      // Ao desenhar (e ao arrastar um ponto solto) o ponteiro gruda sobre as linhas e curvas já desenhadas
      if (drawing || (s.drag && lone(s.drag.original))) {
        const onCurve = this.nearestOnSketch(raw, [e.clientX, e.clientY]);
        if (onCurve) return onCurve;
      }
      const step = this.snap;
      const point = raw.map((v) => round(step ? Math.round(v / step) * step : v));
      const last = s.draft?.type === "path" ? (s.draft.segments.at(-1)?.to || s.draft.start) : null;
      if (last) {
        for (const i of [0, 1]) {
          const aligned = [...point];
          aligned[i] = last[i];
          if (near(aligned)) return aligned;
        }
      }
      return point;
    },

    // Pontos especiais do desenho, que atraem o ponteiro e têm símbolo próprio: centros, quadrantes
    // (pontas dos eixos de círculos e elipses), meios de lados e arcos, e focos de elipses
    snapTargets() {
      const s = this.sketch, out = [];
      const add = (kind, p) => out.push({ kind, p: p.map(round) });
      const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const loop of s.loops) {
        if (loop.word) continue;
        if (loop.type === "circle" || loop.type === "ellipse") {
          add("center", [loop.cx, loop.cy]);
          pointsOf(loop).forEach((p) => add("quadrant", p));
          if (loop.type === "ellipse" && Math.abs(loop.rx - loop.ry) > 0.01) {
            // Os focos ficam no eixo maior, a c = √(a² − b²) do centro
            const far = Math.sqrt(Math.abs(loop.rx ** 2 - loop.ry ** 2));
            const angle = (loop.angle * Math.PI) / 180 + (loop.rx > loop.ry ? 0 : Math.PI / 2);
            for (const side of [-1, 1]) add("focus", [loop.cx + side * far * Math.cos(angle), loop.cy + side * far * Math.sin(angle)]);
          }
        } else if (loop.type === "rect") {
          add("center", [loop.x + loop.w / 2, loop.y + loop.h / 2]);
          const corners = pointsOf(loop);
          corners.forEach((p, k) => add("mid", middle(p, corners[(k + 1) % 4])));
        } else if (loop.type === "path") {
          let from = loop.start;
          for (const g of loop.segments) {
            if (g.via) {
              const k = this.geo?.curveOf(from, g);
              if (k?.c) { add("center", k.c); add("mid", this.geo.pointAt(k, 0.5)); }
            } else if (!g.pts) add("mid", middle(from, g.to));
            from = g.to;
          }
          // Polígono regular (lados retos iguais, vértices à mesma distância do meio): tem centro
          const nodes = loop.segments.map((g) => g.to), n = nodes.length;
          if (!loop.open && n > 2 && loop.segments.every((g) => !g.via && !g.pts)) {
            const center = [0, 1].map((i) => nodes.reduce((sum, p) => sum + p[i], 0) / n);
            const same = (values) => Math.max(...values) - Math.min(...values) < 0.01;
            if (same(nodes.map((p) => dist(p, center))) && same(nodes.map((p, k) => dist(p, nodes[(k + 1) % n])))) add("center", center);
          }
        }
      }
      return out;
    },

    // Símbolo do ponto especial em que o ponteiro travou
    snapGlyph({ kind, p }, at) {
      const [x, y] = at(p).split(",").map(Number);
      const shape = kind === "center" ? `<circle cx="${x}" cy="${y}" r="8"/><path d="M${x - 12} ${y}h24M${x} ${y - 12}v24"/>`
        : kind === "quadrant" ? `<path d="M${x} ${y - 9}l9 9-9 9-9-9z"/>`
        : kind === "mid" ? `<path d="M${x} ${y - 9}l9 15h-18z"/>`
        : `<path d="M${x - 7} ${y - 7}l14 14M${x + 7} ${y - 7}l-14 14M${x - 10} ${y}h20M${x} ${y - 10}v20"/>`;
      return `<g class="snap-mark">${shape}</g>`;
    },

    // Lugar mais próximo sobre alguma linha ou curva, se estiver sob o ponteiro (retas, círculos e
    // arcos são exatos; elipses, splines e cônicas, por amostragem fina)
    nearestOnSketch(raw, at) {
      const s = this.sketch;
      let best = null, range = 10;
      const offer = (p) => {
        const d = dist(this.view.planeScreen(s.plane, p), at);
        if (d < range) { range = d; best = [round(p[0]), round(p[1])]; }
      };
      const onLine = (a, b) => {
        const v = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((raw[0] - a[0]) * v[0] + (raw[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
        offer([a[0] + v[0] * t, a[1] + v[1] * t]);
      };
      const polyline = (points) => points.forEach((p, k) => k && onLine(points[k - 1], p));
      const onCircle = (c, r) => {
        const d = dist(raw, c);
        if (d > 1e-9) offer([c[0] + ((raw[0] - c[0]) * r) / d, c[1] + ((raw[1] - c[1]) * r) / d]);
      };
      const onArc = (from, via, to) => {
        const d = 2 * (from[0] * (via[1] - to[1]) + via[0] * (to[1] - from[1]) + to[0] * (from[1] - via[1]));
        if (Math.abs(d) < 1e-9) return onLine(from, to);
        const [sa, sb, sc] = [from, via, to].map(([x, y]) => x * x + y * y);
        const c = [(sa * (via[1] - to[1]) + sb * (to[1] - from[1]) + sc * (from[1] - via[1])) / d, (sa * (to[0] - via[0]) + sb * (from[0] - to[0]) + sc * (via[0] - from[0])) / d];
        const turn = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
        const full = Math.PI * 2, mod = (v) => ((v % full) + full) % full;
        const sweep = mod(turn(to) - turn(from)), angle = mod(turn(raw) - turn(from));
        // Fora da abertura do arco não vale: as pontas já são pontos de encaixe
        if (mod(turn(via) - turn(from)) <= sweep ? angle <= sweep : angle >= sweep) onCircle(c, dist(c, from));
      };
      for (const loop of s.loops) {
        if (loop.type === "circle") onCircle([loop.cx, loop.cy], loop.r);
        else if (loop.type === "ellipse") polyline(ellipsePoints(loop, 720));
        else if (loop.type === "rect") polyline(this.outline(loop));
        else {
          let from = loop.start;
          for (const g of loop.segments) {
            if (g.pts) polyline(splinePoints(from, g, 64));
            else if (g.via) onArc(from, g.via, g.to);
            else onLine(from, g.to);
            from = g.to;
          }
        }
      }
      return best;
    },

    keep() {
      const s = this.sketch;
      s.history.push(JSON.stringify([s.loops, s.constraints]));
    },

    // Aplica um desenho novo respeitando as restrições; false quando elas não cabem juntas
    commit(loops, constraints, { pinned, remember = true, loose = false } = {}) {
      const s = this.sketch;
      // Fixo não anda: volta ao lugar antes de o solucionador ajustar o resto
      const held = this.holdFixed(loops, constraints);
      if (held && remember) showToast("Há um elemento fixo: ele não sai do lugar.", "info");
      let next = loops;
      if (constraints.length) {
        if (!this.solver) { showToast("O solucionador ainda está carregando.", "info"); return false; }
        next = this.solver(loops, constraints, pinned) || (loose && pinned && this.solver(loops, constraints)) || null;
        if (!next) { if (remember) showToast("Essa restrição entra em conflito com as outras.", "warning"); return false; }
      }
      if (remember) this.keep();
      s.loops = next;
      s.constraints = constraints;
      return true;
    },

    // Devolve ao desenho novo a posição do que está fixo; true quando algo tinha saído do lugar
    holdFixed(loops, constraints) {
      const s = this.sketch;
      let changed = false;
      const put = (target, key, value) => {
        if (JSON.stringify(target[key]) === JSON.stringify(value)) return;
        target[key] = clone(value);
        changed = true;
      };
      for (const c of constraints) {
        if (c.type !== "fixed") continue;
        const ref = c.refs[0], now = loops[ref.loop];
        let old = s.loops[ref.loop];
        if (!now || !old) continue;
        if (now.type === "path" && old.type === "rect") old = asPath(old);
        if (now.type !== old.type) continue;
        if (now.type !== "path") {
          const keys = ref.point === "center" ? ["cx", "cy"] : ["cx", "cy", "r", "rx", "ry", "angle", "x", "y", "w", "h"];
          for (const key of keys) if (key in old) put(now, key, old[key]);
          continue;
        }
        if (now.segments.length !== old.segments.length) continue;
        const count = now.segments.length + (now.open ? 1 : 0);
        const node = (n) => {
          const point = n ? old.segments[n - 1].to : old.start;
          if (n) return put(now.segments[n - 1], "to", point);
          put(now, "start", point);
          if (!now.open && now.segments.length) put(now.segments.at(-1), "to", point);
        };
        if (ref.point !== undefined) node(ref.point);
        else if (ref.segment !== undefined) {
          node(ref.segment);
          node((ref.segment + 1) % count);
          for (const key of ["via", "pts", "rho", "g2"]) if (old.segments[ref.segment][key] !== undefined) put(now.segments[ref.segment], key, old.segments[ref.segment][key]);
        }
      }
      return changed;
    },

    // Posição da restrição "Fixar no lugar" deste elemento (-1: solto)
    fixedIndex(ref) {
      return this.sketch.constraints.findIndex((c) => c.type === "fixed" && c.refs[0].loop === ref.loop
        && c.refs[0].point === ref.point && (ref.point !== undefined || whole(this.sketch.loops[ref.loop]) || c.refs[0].segment === ref.segment));
    },

    // Suavidade (G2) pede dois trechos que se encontrem numa ponta, um deles spline
    canSmooth(a, b) {
      if (a.point !== undefined || b.point !== undefined || (a.loop === b.loop && a.segment === b.segment)) return false;
      const loops = this.sketch.loops;
      if ([a, b].some((r) => !["path", "rect"].includes(loops[r.loop]?.type) || loops[r.loop].word || r.segment === undefined)) return false;
      if (![a, b].some((r) => loops[r.loop].segments?.[r.segment]?.pts)) return false;
      const ends = [a, b].map((r) => { const line = this.sideOf(r); return line ? [line[0], line.at(-1)] : []; });
      return ends[0].some((p) => ends[1].some((q) => dist(p, q) < 0.01));
    },

    // Direção (para dentro do trecho) e vetor curvatura de um trecho na ponta P
    curveAt(ref, P) {
      const loop = this.sketch.loops[ref.loop];
      const line = this.sideOf(ref);
      if (!line) return null;
      const first = dist(line[0], P) <= dist(line.at(-1), P);
      const toward = (v) => { const n = Math.hypot(...v); return n > 1e-9 ? [v[0] / n, v[1] / n] : null; };
      const g = loop.type === "path" ? loop.segments[ref.segment] : null;
      const from = g && (ref.segment ? loop.segments[ref.segment - 1].to : loop.start);
      if (g?.pts) {
        const pieces = splineBeziers(from, g);
        const [c1, c2, end] = first ? pieces[0] : pieces.at(-1);
        const [p, near, far] = first ? [from, c1, c2] : [end, c2, c1];
        const u = toward([near[0] - p[0], near[1] - p[1]]);
        if (!u) return null;
        const d = [far[0] - near[0], far[1] - near[1]], along = d[0] * u[0] + d[1] * u[1];
        const k = 2 / (3 * ((near[0] - p[0]) ** 2 + (near[1] - p[1]) ** 2));
        return { u, k: [(d[0] - u[0] * along) * k, (d[1] - u[1] * along) * k] };
      }
      const end = first ? line.at(-1) : line[0];
      if (g?.via) {
        // Centro do círculo que passa pelos três pontos do arco
        const [a, b, c] = [from, g.via, g.to], d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
        if (Math.abs(d) > 1e-9) {
          const [sa, sb, sc] = [a, b, c].map(([x, y]) => x * x + y * y);
          const center = [(sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / d, (sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / d];
          const r = [P[0] - center[0], P[1] - center[1]], radius2 = r[0] ** 2 + r[1] ** 2;
          const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
          const turn = (ccw ? 1 : -1) * (first ? 1 : -1);
          return { u: toward([-r[1] * turn, r[0] * turn]), k: [-r[0] / radius2, -r[1] / radius2] };
        }
      }
      const u = toward([end[0] - P[0], end[1] - P[1]]);
      return u && { u, k: [0, 0] };
    },

    // Recalcula a suavidade das splines a partir dos vizinhos, sempre que o desenho é refeito
    applySmooth() {
      const s = this.sketch;
      for (const c of s.constraints) {
        if (c.type !== "smooth") continue;
        const [other, ref] = c.refs;
        const loop = s.loops[ref.loop], g = loop?.segments?.[ref.segment];
        const line = s.loops[other.loop] && this.sideOf(other);
        if (!g?.pts || !line) continue;
        const ends = { a: ref.segment ? loop.segments[ref.segment - 1].to : loop.start, b: g.to };
        const key = ["a", "b"].find((k) => dist(ends[k], line[0]) < 0.01 || dist(ends[k], line.at(-1)) < 0.01);
        const side = key && this.curveAt(other, ends[key]);
        if (side) g.g2 = { ...g.g2, [key]: [-side.u[0], -side.u[1], ...side.k] };
      }
    },

    // Acrescenta restrições aos elementos escolhidos
    addConstraint(type, value) {
      const s = this.sketch;
      let loops = clone(s.loops);
      let constraints = clone(s.constraints);
      const chosen = type === "symmetric" ? this.symmetryOf(this.selectedSketch()) : [s.picked, s.extra].filter(Boolean);
      if (!chosen) return;
      const refs = chosen.map(({ loop, segment, point }) => (point !== undefined ? { loop, point } : whole(loops[loop]) ? { loop } : { loop, segment }));
      if (type === "smooth") refs.sort((a, b) => !!loops[a.loop].segments?.[a.segment]?.pts - !!loops[b.loop].segments?.[b.segment]?.pts); // a spline se ajusta
      if (type === "coincident" || type === "midpoint") refs.sort((a, b) => (b.point !== undefined) - (a.point !== undefined)); // o ponto vem primeiro
      for (const { loop } of refs) {
        if (loops[loop].type !== "rect") continue;
        loops[loop] = asPath(loops[loop]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((t, segment) => ({ type: t, refs: [{ loop, segment }] })));
      }
      const single = ["horizontal", "vertical", "length", "radius", "depth", "fixed"].includes(type);
      const used = single ? refs.slice(0, 1) : refs.slice(0, type === "symmetric" ? 3 : 2);
      // A mesma restrição no mesmo lugar é substituída; horizontal e vertical se excluem
      const replaces = (c) => c.refs.length === used.length && c.refs.every((r) => used.some((u) => sameRef(u, r)))
        && (c.type === type || (["horizontal", "vertical"].includes(type) && ["horizontal", "vertical"].includes(c.type)));
      const dim = constraints.find((c) => c.type === type && replaces(c))?.dim; // a cota continua onde está
      constraints = constraints.filter((c) => !replaces(c));
      const added = { type, refs: used, ...(dim && { dim }) };
      if (type === "length" || type === "radius" || type === "depth") {
        added.value = value ?? this.measure(loops, used[0], type);
        if (!(added.value > 0)) return;
      }
      constraints.push(added);
      // Na cota de comprimento o começo do lado fica onde está (se der); senão o desenho se ajusta livre
      const pinned = type === "length" ? `p${used[0].loop}_${used[0].segment}`
        : type === "depth" ? [used[0].segment, (used[0].segment + 1) % (loops[used[0].loop].segments.length + (loops[used[0].loop].open ? 1 : 0))].map((n) => `p${used[0].loop}_${n}`) : undefined;
      this.commit(loops, constraints, { pinned, loose: true });
      this.renderSketchBar();
      this.drawSketch();
    },

    measure(loops, ref, type) {
      const loop = loops[ref.loop];
      if (loop.type === "circle") return loop.r;
      const n = ref.segment;
      const from = n ? loop.segments[n - 1].to : loop.start, segment = loop.segments[n];
      if (type === "length") return round(dist(from, segment.to));
      const line = this.outline({ from, ...segment });
      if (type === "depth") return round(dist(line[16], [(from[0] + segment.to[0]) / 2, (from[1] + segment.to[1]) / 2]));
      // raio do arco: distância do centro (equidistante de três pontos) a um deles
      const [a, b, c] = [line[0], line[16], line[32]];
      const [ab, bc, ca] = [dist(a, b), dist(b, c), dist(c, a)];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
      return area ? round((ab * bc * ca) / (4 * area)) : 0;
    },

    removeConstraint(index) {
      const s = this.sketch;
      this.keep();
      const [gone] = s.constraints.splice(index, 1);
      // Sem a suavidade, a spline volta à forma dela (as que restarem são refeitas no desenho)
      if (gone?.type === "smooth") delete s.loops[gone.refs[1].loop]?.segments?.[gone.refs[1].segment]?.g2;
      this.renderSketchBar();
      this.drawSketch();
    },

    undoSketch() {
      const s = this.sketch;
      if (s.draft) {
        s.draft = null;
      } else if (s.history.length) [s.loops, s.constraints] = JSON.parse(s.history.pop());
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    addLoop(loop) {
      this.keep();
      // Desenhado com uma variante de construção da Linha, sai marcado
      const tool = this.sketch.tool;
      if (tool === "lineguide" || tool === "linecenter") Object.assign(loop, { construction: true }, tool === "linecenter" && { centerline: true });
      this.sketch.loops.push(loop);
      this.sketch.draft = null;
      this.renderSketchBar();
    },

    sketchDown(e) {
      const s = this.sketch;
      if (s.anglePick) return this.pickAngleLine(e);
      if (s.tool === "trim") s.stroke = { points: [[e.clientX, e.clientY]], pieces: new Map(), dragged: false };
      if (s.tool !== "select") return;
      // Como estava antes do clique: se virar retângulo de seleção, é daqui que ele parte
      s.before = { selection: this.selectedSketch(), refs: [...s.refs] };
      const found = this.pickSketch(e, e.shiftKey);
      // Um texto é escolhido e arrastado inteiro
      const word = found && !e.shiftKey && s.loops[found.loop].word;
      if (word) {
        const group = this.wordRefs(word.id);
        this.setSketchSelection(group);
        s.refs = [];
        s.drag = { group, word: true, found, from: this.view.planeLocal(s.plane, e.clientX, e.clientY), original: clone(s.loops), saved: false };
        this.renderSketchBar();
        return this.drawSketch();
      }
      // Com vários escolhidos, arrastar um deles (ou uma ponta deles) leva o grupo inteiro
      const group = this.selectedSketch();
      if (!e.shiftKey && found && group.length > 1 && group.some((r) => this.holds(r, found))) {
        s.drag = { group, found, from: this.view.planeLocal(s.plane, e.clientX, e.clientY), original: clone(s.loops), saved: false };
        return;
      }
      // Shift + clique escolhe o segundo elemento, para as restrições entre dois
      if (e.shiftKey && s.multi?.length && found) {
        this.setSketchSelection([...s.multi.filter((r) => !sameRef(r, found)), ...(s.multi.some((r) => sameRef(r, found)) ? [] : [found])]);
        this.renderSketchBar();
        return this.drawSketch();
      }
      if (e.shiftKey && s.picked && s.extra && found && !sameRef(s.picked, found) && !sameRef(s.extra, found)) {
        this.setSketchSelection([s.picked, s.extra, found]);
        this.renderSketchBar();
        return this.drawSketch();
      }
      if (e.shiftKey && s.picked && found) {
        s.extra = sameRef(s.picked, found) ? null : found;
        this.renderSketchBar();
        return this.drawSketch();
      }
      s.picked = found;
      s.extra = null;
      s.multi = [];
      // Sem desenho sob o ponteiro, o clique escolhe (ou solta) um elemento das peças, para projetar
      if (found) s.refs = [];
      else {
        const ref = this.partRef(e);
        if (!ref) s.refs = [];
        else if (s.refs.some((r) => r.key === ref.key)) s.refs = s.refs.filter((r) => r.key !== ref.key);
        else s.refs.push(ref);
      }
      this.renderSketchBar();
      this.drawSketch();
      if (!found) return;
      // Arrastar um ponto muda o desenho; arrastar a linha move o contorno inteiro
      const start = this.sketchPoint(e);
      const original = clone(s.loops[found.loop]);
      s.drag = { found, start, original, saved: false };
    },

    // Onde está um ponto escolhido ({loop, point})
    pointOfRef(ref) {
      const loop = this.sketch.loops[ref.loop];
      return (loop && pointAtRef(loop, ref.point)) || null;
    },

    touches(point, ref) {
      return onElement(this.sketch.loops, point, ref);
    },

    // O que foi apontado faz parte deste elemento? (o lado, o círculo ou uma das pontas)
    holds(ref, found) {
      if (ref.loop !== found.loop) return false;
      const loop = this.sketch.loops[ref.loop];
      if (ref.point !== undefined) return ref.point === found.point;
      if (found.point === undefined) return ref.segment === found.segment;
      if (whole(loop)) return true;
      if (loop.type === "rect") return false;
      const count = loop.segments.length + (loop.open ? 1 : 0);
      return found.point === ref.segment || found.point === (ref.segment + 1) % count;
    },

    // Move as pontas dos lados escolhidos (os vizinhos esticam) e os círculos escolhidos
    moveGroup(point) {
      const s = this.sketch;
      const { group, from, original } = s.drag;
      const step = this.snap;
      const [du, dv] = [0, 1].map((i) => round(step ? Math.round((point[i] - from[i]) / step) * step : point[i] - from[i]));
      if (!du && !dv && !s.drag.saved) return;
      if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
      const move = (p) => [round(p[0] + du), round(p[1] + dv)];
      let pinned;
      const next = original.map((source, i) => {
        const sides = new Set(group.filter((r) => r.loop === i).map((r) => r.segment));
        if (!group.some((r) => r.loop === i)) return source;
        if (whole(source)) { pinned ||= `o${i}`; return shifted(source, du, dv); }
        if (lone(source)) return shifted(source, du, dv);
        const points = group.filter((r) => r.loop === i && r.point !== undefined).map((r) => r.point);
        sides.delete(undefined);
        if (source.type === "rect" && (sides.size === 4 || !sides.size)) return shifted(source, du, dv);
        const loop = source.type === "rect" ? asPath(source) : clone(source);
        if (loop.word) loop.word.at = move(loop.word.at);
        const count = loop.segments.length + (loop.open ? 1 : 0);
        const moving = new Set([...points, ...[...sides].flatMap((k) => [k, (k + 1) % count])]);
        const nodes = [loop.start, ...loop.segments.map((g) => g.to)].slice(0, count).map((p, n) => (moving.has(n) ? move(p) : p));
        loop.start = nodes[0];
        loop.segments.forEach((g, k) => {
          g.to = nodes[(k + 1) % count];
          if (g.via && sides.has(k)) g.via = move(g.via);
          if (g.pts && sides.has(k)) g.pts = g.pts.map(move);
        });
        pinned ||= `p${i}_${[...moving][0]}`;
        return loop;
      });
      // As restrições continuam valendo; sem solução, o grupo não anda
      this.commit(next, s.constraints, { pinned, loose: true, remember: false });
    },

    /* ---------------- projetar elementos das peças ---------------- */
    // Vértice, aresta ou face de uma peça sob o ponteiro, com as linhas dele no mundo
    partRef(e) {
      const found = this.view.elementAt(e.clientX, e.clientY);
      if (!found) return null;
      const line = (points) => points.filter((_, i) => !i || i % 2).map((p) => p.toArray());
      const key = `${found.id}:${found.ref?.key || found.kind}`;
      if (found.kind === "vertex") return { key, point: found.ref.point.toArray(), lines: [] };
      const edges = found.kind === "edge" ? [found.ref] : found.edges;
      return edges.length ? { key, lines: edges.map((edge) => line(edge.points)) } : null;
    },

    // Traz o desenho de um arquivo SVG ou DXF para o esboço, centrado na origem
    importSketchFile() {
      const s = this.sketch;
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".svg,.dxf";
      input.addEventListener("change", async () => {
        const file = input.files[0];
        if (!file) return;
        let loops;
        try {
          const { importDrawing } = await import("./sketch-import.js");
          loops = importDrawing(file.name, await file.text());
        } catch (e) {
          console.error(e);
          return showToast(`Não foi possível importar: ${e.message}.`, "error");
        }
        if (this.sketch !== s) return;
        if (!loops.length) return showToast("O arquivo não tem traços para desenhar (textos e imagens ficam de fora).", "warning");
        this.keep();
        s.loops = [...s.loops, ...loops];
        s.draft = null;
        this.setSketchSelection([]);
        this.renderSketchBar();
        this.drawSketch();
        const open = loops.filter((l) => l.open).length;
        showToast(`Importado: ${loops.length} contorno(s)${open ? `, ${open} aberto(s)` : ""}.`, "success");
      });
      input.click();
    },

    // Botões soltos sobre o esboço. Cada esboço começa com eles no canto de baixo, à direita;
    // dá para arrastar e puxar o canto para mudar o tamanho (o tamanho fica guardado)
    mountCutButton() {
      this.sketch.cutButton = this.mountFloatButton("intersect", {
        name: "Interseção", sizeKey: "paperdash-m3d-cut-size", press: () => this.intersectSketch(),
        text: "Traz para o esboço o contorno onde o plano dele atravessa as peças.",
        tips: [
          "<kbd>Clique</kbd> ou <kbd>I</kbd> faz a interseção",
          "Com uma aresta ou face escolhida, corta só aquela peça",
          "Retas, arcos e círculos saem como tal; o resto, em retas curtas",
        ],
      });
    },

    mountImportButton() {
      this.sketch.importButton = this.mountFloatButton("import", {
        name: "Importar SVG/DXF", sizeKey: "paperdash-m3d-import-size", press: () => this.importSketchFile(),
        text: "Traz o desenho de um arquivo SVG ou DXF para o esboço, centrado na origem.",
        tips: [
          "<kbd>Clique</kbd> escolhe o arquivo",
          "Medidas em mm; textos e imagens ficam de fora",
          "DXF precisa ser ASCII",
        ],
      });
    },

    mountFloatButton(id, { name, sizeKey, press, text, tips, signal = this.sketch?.listeners.signal }) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `m3d-cut m3d-float-${id}`;
      button.setAttribute("aria-label", name);
      button.innerHTML = `${this.TABLE_BUTTONS.find(([key]) => key === id)[3]}<i></i>`;
      const resize = (size) => { button.style.width = button.style.height = `${Math.min(120, Math.max(30, size))}px`; };
      resize(Number(localStorage.getItem(sizeKey)) || 48);
      let drag = null;
      button.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY, left: button.offsetLeft, top: button.offsetTop, size: button.offsetWidth, grip: e.target.tagName === "I", moved: false };
      });
      button.addEventListener("pointermove", (e) => {
        e.stopPropagation();
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) <= 5) return;
        if (!drag.moved) {
          // Solta do canto: daqui em diante vale a posição pela esquerda e pelo alto
          Object.assign(button.style, { left: `${drag.left}px`, top: `${drag.top}px`, right: "auto", bottom: "auto" });
          drag.moved = true;
        }
        if (drag.grip) return resize(drag.size + Math.max(dx, dy));
        const room = this.view.el;
        button.style.left = `${Math.max(0, Math.min(room.clientWidth - button.offsetWidth, drag.left + dx))}px`;
        button.style.top = `${Math.max(0, Math.min(room.clientHeight - button.offsetHeight, drag.top + dy))}px`;
      });
      button.addEventListener("pointerup", (e) => {
        e.stopPropagation();
        if (!drag) return;
        const { moved, grip } = drag;
        drag = null;
        if (grip) localStorage.setItem(sizeKey, String(button.offsetWidth));
        else if (!moved) press();
      });
      button.addEventListener("pointercancel", () => { drag = null; });
      // Botão direito: tutorial (sem abrir o menu do esboço)
      let close = null;
      button.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        close = this.view.showTutorial(e, name, text, [
          ...tips,
          "<kbd>Arraste</kbd> o botão para mudar de lugar",
          "<kbd>Puxe o canto</kbd> para mudar o tamanho",
          "Para escondê-lo: engrenagem → Botões da mesa",
        ]);
      });
      signal?.addEventListener("abort", () => close?.());
      signal?.addEventListener("abort", () => button.remove());
      this.view.el.appendChild(button);
      return button;
    },

    // Traz para o esboço o corte das peças pelo plano dele: só das que têm algo escolhido; sem escolha, de todas
    intersectSketch() {
      const s = this.sketch;
      if (!this.geo) return showToast("As ferramentas ainda estão carregando.", "info");
      const chosen = new Set(s.refs.map((ref) => ref.key.split(":")[0]));
      const own = [s.edit].flat()[0];
      const parts = this.model.features.filter((f) => !this.isFlat(f) && !f.hole && f.id !== own && this.isShown(f) && (!chosen.size || chosen.has(String(f.id))));
      const cuts = parts.flatMap((f) => {
        const lines = this.geo.sectionLines(this.view.sectionOf(s.plane, f.id));
        return lines.length ? [{ key: f.id, lines }] : [];
      });
      if (!cuts.length) return showToast("O plano do esboço não atravessa nenhuma peça.", "info");
      this.projectSketch(cuts);
    },

    // Desenha no esboço a sombra dos elementos escolhidos (ou do que está sob o ponteiro).
    // `cut`: traços já no plano (interseção), que entram do mesmo jeito
    projectSketch(cut) {
      const s = this.sketch;
      const under = !cut && !s.refs.length && s.mouse ? this.partRef(s.mouse) : null;
      const refs = cut || (under ? [under] : s.refs);
      if (!refs.length) return showToast("Aponte ou escolha um vértice, aresta ou face de uma peça e aperte P.", "info");
      const flat = (point) => (cut ? point : this.view.planeCoords(s.plane, point)).map(round);
      const same = (a, b) => dist(a, b) < 0.01;
      const circles = s.loops.filter((l) => l.type === "circle");
      // Contornos abertos que já existem entram na emenda; os fechados só servem para não repetir
      const used = new Set(s.loops.flatMap((l, i) => (l.type === "path" && l.open && !l.construction && l.segments.length ? [i] : [])));
      const chains = [...used].map((i) => chainOf(s.loops[i], i));
      const sides = s.loops.flatMap((l) => {
        if (whole(l)) return [];
        const path = l.type === "rect" ? asPath(l) : l;
        const nodes = [path.start, ...path.segments.map((g) => g.to)];
        return path.segments.flatMap((g, k) => (g.pts ? [] : [[nodes[k], g.to, g.via]]));
      });
      const isNew = (from, { to, via }) => {
        if (same(from, to) || sides.some(([a, b, v]) => !v === !via && (!via || same(v, via)) && ((same(a, from) && same(b, to)) || (same(a, to) && same(b, from))))) return false;
        sides.push([from, to, via]);
        return true;
      };
      const loose = []; // pontos soltos
      let added = 0;
      const addPoint = (p) => {
        if (s.loops.some((l) => pointsOf(l).some((q) => same(p, q))) || loose.some((q) => same(p, q))) return;
        loose.push(p);
        added++;
      };
      const addPiece = (start, segments) => {
        let from = start;
        for (const g of segments) {
          if (isNew(from, g)) { chains.push({ start: from, segments: [g] }); added++; }
          from = g.to;
        }
      };
      for (const ref of refs) {
        if (ref.point) addPoint(flat(ref.point));
        for (const line of ref.lines) {
          const shape = projected(line.map(flat));
          if (shape.type === "point") addPoint(shape.p);
          else if (shape.type === "circle") {
            if (circles.some((c) => same([c.cx, c.cy], [shape.cx, shape.cy]) && Math.abs(c.r - shape.r) < 0.01)) continue;
            circles.push(shape);
            added++;
          } else addPiece(shape.start, shape.segments);
        }
      }
      if (!added) return showToast("Isso já está no esboço.", "info");
      this.keep();
      const [loops, constraints] = rebuild(s.loops, s.constraints, used, joined(chains));
      const drawn = [...loops, ...circles.filter((c) => !s.loops.includes(c))];
      // Uma aresta vista de ponta vira um ponto; se ele já é ponta de uma linha, não precisa dele
      const taken = drawn.flatMap(pointsOf);
      const dots = loose.filter((p) => !taken.some((q) => same(p, q)));
      s.loops = [...drawn, ...dots.map((start) => ({ type: "path", open: true, start, segments: [] }))];
      s.constraints = constraints;
      s.refs = [];
      s.ghost = s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    // `corners`: também os cantos dos retângulos (Shift + clique e botão direito)
    pickSketch(e, corners) {
      const s = this.sketch;
      const screen = (p) => this.view.planeScreen(s.plane, p);
      const at = [e.clientX, e.clientY];
      const toSegment = (a, b) => {
        const d = [b[0] - a[0], b[1] - a[1]];
        const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * d[0] + (at[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
        return dist(at, [a[0] + d[0] * t, a[1] + d[1] * t]);
      };
      for (let i = s.loops.length - 1; i >= 0; i--) {
        const loop = s.loops[i];
        if (loop.type === "path") {
          const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
          const point = nodes.findIndex((p) => dist(screen(p), at) < 9);
          if (point >= 0) return { loop: i, point: loop.open ? point : point % loop.segments.length };
          for (const [n, g] of loop.segments.entries()) {
            const handle = g.pts ? g.pts.findIndex((p) => dist(screen(p), at) < 9) : -1;
            if (handle >= 0) return { loop: i, segment: n, handle };
          }
          const segment = loop.segments.findIndex((g, n) => {
            const line = this.outline(g.via || g.pts ? { from: nodes[n], ...g } : null) || [nodes[n], g.to];
            return line.some((p, k) => k && toSegment(screen(line[k - 1]), screen(p)) < 7);
          });
          if (segment >= 0) return { loop: i, segment };
        } else {
          if (loop.type === "circle" && dist(screen([loop.cx, loop.cy]), at) < 9) return { loop: i, point: "center" };
          if (loop.type === "rect" && corners) {
            const point = pointsOf(loop).findIndex((p) => dist(screen(p), at) < 9);
            if (point >= 0) return { loop: i, point };
          }
          const line = this.outline(loop);
          const side = line.findIndex((p, k) => k && toSegment(screen(line[k - 1]), screen(p)) < 7);
          if (side > 0) return loop.type === "rect" ? { loop: i, segment: side - 1 } : { loop: i };
        }
      }
      return null;
    },

    sketchMove(e, down) {
      const s = this.sketch;
      if (s.stroke && down) this.strokeTo(e);
      if (s.drag?.group) {
        const point = this.view.planeLocal(s.plane, e.clientX, e.clientY);
        if (point && down) this.moveGroup(point);
      } else if (s.drag?.found.handle !== undefined) {
        const point = this.sketchPoint(e);
        if (!point || !down) return;
        const { found } = s.drag;
        if (this.fixedIndex({ loop: found.loop, segment: found.segment }) >= 0) return;
        if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
        const loops = clone(s.loops);
        loops[found.loop].segments[found.segment].pts[found.handle] = point;
        s.loops = loops;
      } else if (s.drag) {
        const point = this.sketchPoint(e);
        if (!point || !down) return;
        const { found, start, original } = s.drag;
        // Pontas soltas são magnéticas: perto de outra ponta, grudam nela
        if (found.point !== undefined && original.open && (found.point === 0 || found.point === original.segments.length)) {
          const near = this.magnetEnd([e.clientX, e.clientY], (i, end) => i === found.loop && end === (found.point ? 1 : 0));
          if (near) point.splice(0, 2, ...near.point);
        }
        let du = point[0] - start[0], dv = point[1] - start[1];
        if (found.point === undefined && original.open) {
          // Arrastando o traço inteiro, qualquer das duas pontas dele pode grudar
          for (const end of [original.start, endOf(original)]) {
            const moved = [end[0] + du, end[1] + dv];
            const near = this.magnetEnd(this.view.planeScreen(s.plane, moved), (i) => i === found.loop);
            if (near) { du += near.point[0] - moved[0]; dv += near.point[1] - moved[1]; break; }
          }
        }
        if (!du && !dv && !s.drag.saved) return;
        if (!s.drag.saved) { this.keep(); s.drag.saved = true; }
        const before = s.loops;
        s.loops = [...s.loops];
        const vertex = found.point !== undefined && original.type === "path";
        if (vertex) {
          const loop = clone(original);
          const n = found.point;
          if (n === 0) { loop.start = point; if (!loop.open) loop.segments.at(-1).to = point; }
          else loop.segments[n - 1].to = point;
          s.loops[found.loop] = loop;
        } else s.loops[found.loop] = shifted(original, du, dv);
        // O ponto arrastado fica preso ao mouse e o resto se ajusta; sem solução, não anda
        const pinned = vertex ? `p${found.loop}_${found.point}` : original.type === "circle" ? `o${found.loop}` : undefined;
        const moved = s.loops;
        s.loops = before;
        this.commit(moved, s.constraints, { pinned, remember: false });
      } else {
        s.cursor = this.sketchPoint(e);
        s.hover = s.tool === "select" ? this.pickSketch(e) : null;
        s.mouse = { clientX: e.clientX, clientY: e.clientY };
        s.ghost = s.tool === "select" && !s.hover && !down ? this.partRef(e) : null;
        e.target.style.cursor = s.hover || s.ghost ? "pointer" : "";
      }
      s.pointerAt = { clientX: e.clientX, clientY: e.clientY };
      if (s.typed) { s.typed.mouse = s.cursor || s.typed.mouse; this.previewTyped(); }
      this.drawSketch();
    },

    // Ponta solta a menos de 14 px do lugar apontado na tela (`skip` tira a que está sendo arrastada)
    magnetEnd(at, skip) {
      const s = this.sketch;
      let best = null, range = 14;
      s.loops.forEach((loop, i) => {
        if (loop.type !== "path" || !loop.open) return;
        [loop.start, endOf(loop)].forEach((point, end) => {
          const d = skip(i, end) ? Infinity : dist(this.view.planeScreen(s.plane, point), at);
          if (d < range) { best = { point: [...point] }; range = d; }
        });
      });
      return best;
    },

    // Pontas que passaram a se encontrar viram um contorno só; se derem a volta, ele fica fechado
    joinEnds() {
      const s = this.sketch;
      const touch = (a, b) => dist(a, b) < 0.01;
      const open = (l) => l.type === "path" && l.open && !lone(l) && !l.construction;
      const closeUp = (chain) => {
        // Com um trecho só não há área para fechar
        if (chain.segments.length > 1 && touch(chain.start, endOf(chain))) chain.segments.at(-1).to = [...chain.start];
        return chain;
      };
      const find = () => {
        for (const [i, a] of s.loops.entries()) {
          if (!open(a)) continue;
          if (a.segments.length > 1 && touch(a.start, endOf(a))) return { removed: [i], chain: chainOf(a, i) };
          for (let j = i + 1; j < s.loops.length; j++) {
            const b = s.loops[j];
            if (!open(b)) continue;
            for (const head of [chainOf(a, i), reversed(chainOf(a, i))]) {
              for (const tail of [chainOf(b, j), reversed(chainOf(b, j))]) {
                if (touch(endOf(head), tail.start)) return { removed: [i, j], chain: { start: head.start, segments: [...head.segments, ...tail.segments] } };
              }
            }
          }
        }
        return null;
      };
      let joined = false, found;
      while ((found = find())) {
        [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set(found.removed), [closeUp(found.chain)]);
        joined = true;
      }
      if (!joined) return;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
    },

    sketchUp(e, moved, press, typed) {
      const s = this.sketch;
      if (s.typed) return this.applyTyped(); // clicar confirma o que foi digitado
      if (s.tool === "ruler") return e && this.rulerClick?.(e, moved, press);
      if (s.stroke) {
        const { pieces, dragged } = s.stroke;
        s.stroke = null;
        // Sem arrastar, vale o clique simples
        if (dragged) return pieces.size ? this.applyTrim([...pieces.values()]) : this.drawSketch();
      }
      if (s.drag) {
        // Clique sem arrastar num elemento do grupo escolhe só ele
        if (s.drag.group && !s.drag.word && !moved) this.setSketchSelection([s.drag.found]);
        const { group, found, saved } = s.drag;
        s.drag = null;
        if (saved) this.joinEnds();
        this.renderSketchBar();
        this.drawSketch();
        return;
      }
      const p = typed || this.sketchPoint(e);
      if (!p || s.tool === "select") return;
      const d = s.draft;
      if (["trim", "extend", "break", "offset", "mirror", "pattern", "patterncircle"].includes(s.tool)) {
        this.editClick(e, p);
      } else if (s.tool === "fillet" || s.tool === "chamfer") {
        // Arrastar a partir do canto também vale
        if (!d) {
          s.draft = this.pickCorner(moved ? press : e);
          if (!s.draft) showToast("Clique no canto entre duas retas.", "info");
          if (!s.draft || !moved) return this.drawSketch();
        }
        const size = this.cornerSize(s.draft, p);
        if (size) this.applyCorner(s.draft, size);
      } else if (s.tool === "text") {
        this.openSketchText(p, e.clientX, e.clientY);
      } else if (s.tool === "point") {
        if (!s.loops.some((l) => lone(l) && dist(l.start, p) < 0.0005)) {
          this.keep();
          s.loops = [...s.loops, { type: "path", open: true, start: [...p], segments: [] }];
          this.renderSketchBar();
        }
      } else if (s.tool === "conic") {
        if (!d) s.draft = { type: s.tool, pts: [p] };
        else if (d.pts.some((q) => dist(p, q) < 0.0005)) return;
        else if (d.pts.length < 2) d.pts.push(p);
        else {
          const [start, end] = d.pts;
          // Vértice na própria reta não dá curva
          if (Math.abs((end[0] - start[0]) * (p[1] - start[1]) - (end[1] - start[1]) * (p[0] - start[0])) < 0.001) return showToast("O vértice precisa ficar fora da reta entre as pontas.", "info");
          s.draft = { start: [...start] };
          this.addSegment({ to: end, pts: [p], rho: this.conicRho });
        }
      } else if (SPLINES.includes(s.tool)) {
        if (!d) s.draft = { type: s.tool, pts: [p] };
        else if (d.pts.length > 1 && dist(p, d.pts[0]) < 0.0005) this.finishSpline(true);
        else if (dist(p, d.pts.at(-1)) < 0.0005) this.finishSpline();
        else d.pts.push(p);
      } else if (s.tool === "arccenter") {
        if (!d) s.draft = { type: s.tool, c: p };
        else if (!d.a) {
          if (dist(p, d.c) > 0.0005) d.a = p;
        } else {
          const arc = arcByCenter(d, p);
          if (arc) {
            s.draft = { start: [...arc.from] };
            this.addSegment({ to: arc.to, via: arc.via });
          }
        }
      } else if (s.tool === "arctan") {
        if (!d) {
          const end = this.pickEnd(e);
          if (end) s.draft = { type: s.tool, ...end };
          else showToast("Clique na ponta solta de uma linha ou arco.", "info");
        } else this.addTangentArc(p);
      } else if (s.tool === "circletan") {
        this.tangentClick(e, p);
      } else if (s.tool === "circle3") {
        if (!d) s.draft = { type: s.tool, a: p };
        else if (!d.b) {
          if (dist(p, d.a) > 0.0005) d.b = p;
        } else {
          const shape = this.shapeFrom(d, p);
          if (shape) this.addLoop(shape);
          else showToast("Os três pontos estão em linha reta.", "info");
        }
      } else if (s.tool === "rect3" || s.tool === "ellipse" || SLOTS.includes(s.tool)) {
        // Dois cliques fazem o primeiro lado (em qualquer ângulo) e o terceiro dá a altura
        if (!d) {
          const first = moved ? this.sketchPoint({ clientX: press.x, clientY: press.y }) : p;
          s.draft = { type: s.tool, a: first, ...(moved && dist(first, p) > 0.0005 && { b: p }) };
        } else if (!d.b) {
          if (dist(p, d.a) > 0.0005) d.b = p;
        } else {
          const shape = this.shapeFrom(d, p);
          if (shape?.slot) {
            delete shape.slot;
            this.addLoop(shape);
            // Tangências e paralelas mantêm a forma de rasgo ao arrastar ou cotar
            const loop = s.loops.length - 1;
            const tie = (type, a, b) => ({ type, refs: [{ loop, segment: a }, { loop, segment: b }] });
            s.constraints.push(tie("tangent", 0, 1), tie("tangent", 2, 1), tie("tangent", 2, 3), tie("tangent", 0, 3), tie("parallel", 0, 2));
            this.renderSketchBar();
          } else if (shape?.type === "ellipse") this.addLoop(shape);
          else if (shape) {
            this.addLoop(shape);
            // Os ângulos retos ficam amarrados: arrastar um canto ou cotar um lado mantém o retângulo
            const loop = s.loops.length - 1;
            s.constraints.push(...[0, 1, 2].map((n) => ({ type: "perpendicular", refs: [{ loop, segment: n }, { loop, segment: n + 1 }] })));
            this.renderSketchBar();
          }
        }
      } else if (["rect", "rectcenter", "circle", "circle2", ...POLYGONS].includes(s.tool)) {
        if (!d) {
          // Arrastar também funciona: o primeiro ponto é onde o botão foi apertado
          const first = moved ? this.sketchPoint({ clientX: press.x, clientY: press.y }) : p;
          s.draft = { type: s.tool, a: first };
          if (!moved) return this.drawSketch();
        }
        const shape = this.shapeFrom(s.draft, p);
        // Os lados e o raio do polígono são só para o rótulo da prévia
        if (shape?.sides) { delete shape.sides; delete shape.r; }
        if (shape) this.addLoop(shape);
      } else if (!d) {
        if (s.tool === "arc") showToast("Clique no início, no fim e num ponto do meio do arco.", "info");
        s.draft = { type: "path", start: p, segments: [] };
      } else {
        // Linha: ponto A e ponto B. Arco: início, fim e um ponto do meio
        if (LINES.includes(s.tool)) {
          if (dist(p, d.start) > 0.0005) this.addSegment({ to: p });
        } else if (!d.end) {
          if (dist(p, d.start) > 0.0005) d.end = p;
        } else this.addSegment({ to: d.end, via: p });
      }
      this.drawSketch();
    },

    /* ---------------- aparar, estender, quebrar, deslocar e espelhar ---------------- */
    // Traço reto, arco ou círculo sob o ponteiro (elipses, splines e textos ficam de fora)
    pickCurve(e) {
      const s = this.sketch, raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw || !this.geo) return null;
      let best = null, range = 10;
      const offer = (curve, loop, segment) => {
        const { t } = this.geo.closest(curve, raw);
        const d = dist(this.view.planeScreen(s.plane, this.geo.pointAt(curve, t)), [e.clientX, e.clientY]);
        if (d < range) { range = d; best = { curve, loop, segment, t }; }
      };
      s.loops.forEach((loop, i) => {
        if (loop.type === "circle") return offer(this.geo.circleCurve(loop), i);
        if (loop.type === "ellipse" || loop.word) return;
        const path = loop.type === "rect" ? asPath(loop) : loop;
        let from = path.start;
        path.segments.forEach((g, k) => {
          const curve = this.geo.curveOf(from, g);
          from = g.to;
          if (curve) offer(curve, i, k);
        });
      });
      return best;
    },

    // Todos os outros traços, contra os quais um deles é cortado ou estendido
    otherCurves(hit) {
      const out = [];
      const lines = (points) => points.forEach((p, k) => k && out.push({ a: points[k - 1], b: p }));
      this.sketch.loops.forEach((loop, i) => {
        if (loop.type === "circle") { if (i !== hit.loop) out.push(this.geo.circleCurve(loop)); return; }
        if (loop.type === "ellipse") return lines(ellipsePoints(loop, 180));
        const path = loop.type === "rect" ? asPath(loop) : loop;
        let from = path.start;
        path.segments.forEach((g, k) => {
          const start = from;
          from = g.to;
          if (i === hit.loop && k === hit.segment) return;
          const curve = this.geo.curveOf(start, g);
          if (curve) out.push(curve);
          else lines(splinePoints(start, g, 64));
        });
      });
      return out;
    },

    // Pedaço (em t) que o aparar apaga: entre os cruzamentos vizinhos do clique
    trimRange(hit) {
      const found = this.geo.cuts(hit.curve, this.otherCurves(hit));
      if (hit.curve.full) {
        if (found.length < 2) return [0, 1];
        const next = found.findIndex((t) => t > hit.t);
        if (next < 0) return [found.at(-1), found[0] + 1];
        return next ? [found[next - 1], found[next]] : [found.at(-1) - 1, found[0]];
      }
      return [[...found].reverse().find((t) => t < hit.t) ?? 0, found.find((t) => t > hit.t) ?? 1];
    },

    // Cópia do desenho em que o contorno é um caminho (retângulo vira quatro lados travados)
    editable(index) {
      const s = this.sketch, loops = clone(s.loops);
      let constraints = clone(s.constraints);
      if (loops[index].type === "rect") {
        loops[index] = asPath(loops[index]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop: index, segment }] })));
      }
      return { loops, constraints };
    },

    finishEdit(loops, constraints, join = true) {
      const s = this.sketch;
      Object.assign(s, { loops, constraints, draft: null, picked: null, extra: null, hover: null, multi: [] });
      if (join) this.joinEnds();
      this.renderSketchBar();
      this.drawSketch();
    },

    // Comprimento travado, igualdade e profundidade deixam de valer num lado que mudou de tamanho
    loosen(constraints, loop, segment) {
      return constraints.filter((c) => !(["length", "equal", "depth"].includes(c.type) && c.refs.some((r) => r.loop === loop && r.segment === segment)));
    },

    trim(hit) {
      const [lo, hi] = this.trimRange(hit);
      this.applyTrim([{ ...hit, lo, hi }]);
    },

    // Arrastando o aparar: os pedaços que o rastro cruza ficam marcados (em cinza) até soltar
    strokeTo(e) {
      const s = this.sketch, stroke = s.stroke;
      const from = stroke.points.at(-1), to = [e.clientX, e.clientY];
      if (dist(from, to) < 2 || !this.geo) return;
      stroke.points.push(to);
      if (dist(stroke.points[0], to) > 5) stroke.dragged = true;
      const crosses = (p, q) => {
        const u = [to[0] - from[0], to[1] - from[1]], v = [q[0] - p[0], q[1] - p[1]];
        const cross = u[0] * v[1] - u[1] * v[0];
        if (Math.abs(cross) < 1e-9) return null;
        const a = ((p[0] - from[0]) * v[1] - (p[1] - from[1]) * v[0]) / cross;
        const b = ((p[0] - from[0]) * u[1] - (p[1] - from[1]) * u[0]) / cross;
        return a >= 0 && a <= 1 && b >= 0 && b <= 1 ? b : null;
      };
      const scan = (curve, loop, segment) => {
        const points = Array.from({ length: 49 }, (_, i) => this.view.planeScreen(s.plane, this.geo.pointAt(curve, i / 48)));
        for (let i = 1; i < points.length; i++) {
          const along = crosses(points[i - 1], points[i]);
          if (along === null) continue;
          const hit = { curve, loop, segment, t: (i - 1 + along) / 48 };
          const [lo, hi] = this.trimRange(hit);
          stroke.pieces.set(`${loop}:${segment}:${Math.round(lo * 1e5)}`, { ...hit, lo, hi });
        }
      };
      s.loops.forEach((loop, i) => {
        if (loop.type === "circle") return scan(this.geo.circleCurve(loop), i);
        if (loop.type === "ellipse" || loop.word) return;
        let at = (loop.type === "rect" ? asPath(loop) : loop).start;
        (loop.type === "rect" ? asPath(loop) : loop).segments.forEach((g, k) => {
          const curve = this.geo.curveOf(at, g);
          at = g.to;
          if (curve) scan(curve, i, k);
        });
      });
    },

    // Apaga de uma vez os pedaços escolhidos; os cruzamentos são os do desenho antes do corte
    applyTrim(pieces) {
      const s = this.sketch;
      if (!pieces.length) return;
      this.keep();
      let loops = clone(s.loops), constraints = clone(s.constraints);
      const touched = new Set(pieces.map((p) => p.loop)), chains = [];
      // O que sobra de 0…1 depois de tirar os intervalos apagados
      const left = (gone) => {
        const kept = [];
        let at = 0;
        for (const [lo, hi] of [...gone].sort((a, b) => a[0] - b[0])) {
          if (lo > at + 0.0001) kept.push([at, lo]);
          at = Math.max(at, hi);
        }
        if (at < 0.9999) kept.push([at, 1]);
        return kept;
      };
      for (const index of touched) {
        const mine = pieces.filter((p) => p.loop === index);
        if (mine[0].curve.full) {
          const k = mine[0].curve;
          const gone = mine.map((p) => [((p.lo % 1) + 1) % 1, p.hi - p.lo]).sort((a, b) => a[0] - b[0]);
          gone.forEach(([lo, size], i) => {
            const from = lo + size, to = i + 1 < gone.length ? gone[i + 1][0] : gone[0][0] + 1;
            if (to - from > 0.0001 && to - from < 0.9999) chains.push({ start: this.geo.pointAt(k, from).map(round), segments: [this.geo.piece(k, from, to)] });
          });
          continue;
        }
        if (loops[index].type === "rect") {
          loops[index] = asPath(loops[index]);
          constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop: index, segment }] })));
        }
        const path = loops[index], chain = chainOf(path, index), own = [];
        let open = null;
        const add = (start, segment) => {
          if (!open) own.push((open = { start, segments: [] }));
          open.segments.push(segment);
        };
        let from = chain.start, firstKept = false, lastKept = false;
        chain.segments.forEach((g, segment) => {
          const gone = mine.filter((p) => p.segment === segment);
          const kept = gone.length ? left(gone.map((p) => [p.lo, p.hi])) : [[0, 1]];
          if (gone.length) constraints = this.loosen(constraints, index, segment);
          const whole_ = !gone.length, starts = kept[0]?.[0] === 0, ends = kept.at(-1)?.[1] === 1;
          if (segment === 0) firstKept = starts;
          if (segment === chain.segments.length - 1) lastKept = ends;
          if (!starts) open = null;
          kept.forEach(([lo, hi], n) => {
            if (whole_) return add(from, g);
            if (n) open = null;
            const curve = gone[0].curve;
            const part = { ...this.geo.piece(curve, lo, hi), ...(hi === 1 && { to: [...g.to] }), ...(!n && { src: g.src }) };
            add(lo ? this.geo.pointAt(curve, lo).map(round) : from, part);
          });
          if (!ends) open = null;
          from = g.to;
        });
        // Num contorno fechado, o que sobra no fim continua no começo
        if (!path.open && firstKept && lastKept && own.length > 1) {
          const last = own.pop();
          own[0] = { start: last.start, segments: [...last.segments, ...own[0].segments] };
        }
        chains.push(...own);
      }
      this.finishEdit(...rebuild(loops, constraints, touched, chains));
    },

    extend(hit) {
      const s = this.sketch, loop = s.loops[hit.loop];
      if (loop.type !== "path" || !loop.open) return showToast("Só dá para estender uma ponta solta.", "info");
      const free = [hit.segment === 0, hit.segment === loop.segments.length - 1]; // começo, fim
      let end = hit.t > 0.5 ? 1 : 0;
      if (!free[end]) end = 1 - end;
      if (!free[end]) return showToast("Só dá para estender uma ponta solta.", "info");
      const t = this.geo.extension(hit.curve, this.otherCurves(hit), end);
      if (t === null) return showToast("Não há traço no caminho para essa ponta alcançar.", "info");
      this.keep();
      const loops = clone(s.loops), path = loops[hit.loop], g = path.segments[hit.segment];
      const moved = this.geo.piece(hit.curve, end ? 0 : t, end ? t : 1);
      if (moved.via) g.via = moved.via;
      if (end) g.to = moved.to;
      else path.start = this.geo.pointAt(hit.curve, t).map(round);
      this.finishEdit(loops, this.loosen(clone(s.constraints), hit.loop, hit.segment));
    },

    split(hit, e) {
      const s = this.sketch, { curve: k, loop: index, segment } = hit;
      // Perto de um cruzamento, a divisão vai exatamente nele
      const near = this.geo.cuts(k, this.otherCurves(hit))
        .find((t) => dist(this.view.planeScreen(s.plane, this.geo.pointAt(k, t)), [e.clientX, e.clientY]) < 12);
      const t = near ?? hit.t;
      if (k.full) {
        this.keep();
        const chain = { start: this.geo.pointAt(k, t).map(round), segments: [this.geo.piece(k, t, t + 0.5), this.geo.piece(k, t + 0.5, t + 1)] };
        chain.segments[1].to = [...chain.start];
        return this.finishEdit(...rebuild(s.loops, s.constraints, new Set([index]), [chain]), false);
      }
      if (t < 0.001 || t > 0.999) return showToast("Aí já é a ponta do traço.", "info");
      this.keep();
      let { loops, constraints } = this.editable(index);
      constraints = this.loosen(constraints, index, segment);
      for (const c of constraints) for (const r of c.refs) { if (r.loop === index && r.segment > segment) r.segment++; if (r.loop === index && r.point > segment) r.point++; }
      const list = loops[index].segments, old = list[segment];
      list.splice(segment, 1, this.geo.piece(k, 0, t), { ...this.geo.piece(k, t, 1), to: [...old.to] });
      this.finishEdit(loops, constraints, false);
    },

    // Distância do deslocamento, com o lado dado pelo ponteiro
    offsetSize(draft, pointer, typed) {
      const raw = this.geo.offsetDistance(this.sketch.loops[draft.loop], pointer);
      const step = this.snap;
      const size = typed || (step ? Math.round(Math.abs(raw) / step) * step : Math.abs(raw));
      return round(size * (Math.sign(raw) || 1));
    },

    applyOffset(draft, size) {
      const copy = size && this.geo.offsetLoop(this.sketch.loops[draft.loop], size);
      if (!copy) return showToast("Essa distância não cabe neste contorno.", "info");
      this.addLoop(copy);
    },

    // Reta que serve de espelho: um lado reto do desenho ou um dos eixos
    pickMirrorAxis(e) {
      const s = this.sketch, hit = this.pickCurve(e);
      if (hit && !hit.curve.c) return { a: hit.curve.a, b: hit.curve.b, ref: { loop: hit.loop, segment: hit.segment } };
      const raw = this.view.planeLocal(s.plane, e.clientX, e.clientY);
      if (!raw) return null;
      for (const [a, b, foot] of [[[0, 0], [1, 0], [raw[0], 0]], [[0, 0], [0, 1], [0, raw[1]]]]) {
        if (dist(this.view.planeScreen(s.plane, foot), [e.clientX, e.clientY]) < 10) return { a, b };
      }
      return null;
    },

    mirrorRefs(refs, { a, b }) {
      const s = this.sketch;
      this.setSketchSelection(refs);
      const copy = this.copySketch();
      if (!copy) return;
      this.keep();
      s.loops = [...s.loops, ...copy.sketch.loops.map((l) => this.geo.mirrored(l, a, b))];
      this.finishEdit(s.loops, s.constraints);
    },

    // Padrão: o que foi escolhido vira o molde; os valores ficam num quadro, com as cópias tracejadas
    startPattern(refs) {
      const s = this.sketch;
      if (!this.geo) return showToast("As ferramentas ainda estão carregando.", "info");
      this.setSketchSelection(refs);
      const base = this.copySketch()?.sketch.loops;
      if (!base?.length) return;
      const points = base.flatMap((l) => this.outline(l));
      const size = (k) => Math.ceil(Math.max(...points.map((p) => p[k])) - Math.min(...points.map((p) => p[k]))) + 5;
      const circular = s.tool === "patterncircle";
      const draft = (s.draft = { type: "pattern", circular, base, center: [0, 0] });
      const fields = circular ? [["count", "Quantidade", 6], ["angle", "Ângulo (°)", 360]]
        : [["cols", "Colunas", 3], ["dx", "Espaço X (mm)", size(0)], ["rows", "Linhas", 1], ["dy", "Espaço Y (mm)", size(1)]];
      const box = document.createElement("div");
      box.className = "m3d-typed m3d-pattern";
      box.innerHTML = `${fields.map(([name, label, value]) => `<label>${label}<input class="m3d-field" type="text" inputmode="decimal" name="${name}" value="${value}"></label>`).join("")}
        <button type="button" class="m3d-btn">Criar (Enter)</button>`;
      box.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") this.applyPattern();
        else if (e.key === "Escape") { s.draft = null; this.drawSketch(); }
        else return;
        e.preventDefault();
      });
      box.addEventListener("input", () => this.drawSketch());
      box.addEventListener("pointerdown", (e) => e.stopPropagation());
      box.querySelector("button").addEventListener("click", () => this.applyPattern());
      s.patternBox?.remove();
      s.patternBox = box;
      s.patternDraft = draft;
      s.listeners.signal.addEventListener("abort", () => box.remove());
      this.view.el.appendChild(box);
      box.querySelector("input").select();
      this.drawSketch();
    },

    // As cópias que os valores do quadro pedem (sem o molde)
    patternCopies() {
      const s = this.sketch, d = s.draft;
      const value = (name) => num(s.patternBox.querySelector(`[name="${name}"]`).value) || 0;
      const count = (name, max) => Math.max(1, Math.min(max, Math.round(value(name))));
      if (d.circular) {
        const n = count("count", 100), total = Math.max(-360, Math.min(360, value("angle")));
        // Na volta completa a última não pode cair sobre a primeira
        const step = Math.abs(total) === 360 ? total / n : total / (n - 1 || 1);
        return Array.from({ length: step ? n - 1 : 0 }, (_, k) => d.base.map((l) => this.geo.rotated(l, d.center, step * (k + 1)))).flat();
      }
      const cols = count("cols", 40), rows = count("rows", 40), dx = value("dx"), dy = value("dy");
      const out = [];
      for (let j = 0; j < (dy ? rows : 1); j++) {
        for (let i = 0; i < (dx ? cols : 1); i++) if (i || j) out.push(...d.base.map((l) => this.geo.moved(l, i * dx, j * dy)));
      }
      return out;
    },

    applyPattern() {
      const s = this.sketch;
      if (s.draft?.type !== "pattern") return;
      const copies = this.patternCopies();
      if (!copies.length) return showToast("Esses valores não criam nenhuma cópia.", "info");
      this.keep();
      this.setSketchTool("select");
      this.finishEdit([...s.loops, ...copies], s.constraints);
    },

    editClick(e, p) {
      const s = this.sketch;
      if (!this.geo) return showToast("As ferramentas ainda estão carregando.", "info");
      if (!e) return;
      if (s.tool === "offset") {
        if (s.draft) return this.applyOffset(s.draft, this.offsetSize(s.draft, p));
        const found = this.pickSketch(e), loop = found && s.loops[found.loop];
        if (!loop) return showToast("Clique num contorno.", "info");
        if (loop.type === "ellipse" || loop.word || !loop.type || loop.segments?.some((g) => g.pts) || lone(loop)) return showToast("Elipses, splines, pontos e textos ainda não têm cópia paralela.", "info");
        s.draft = { type: "offset", loop: found.loop };
        return this.drawSketch();
      }
      if (s.tool === "mirror") {
        if (s.draft) {
          const found = this.pickSketch(e);
          if (!found) return;
          const loop = s.loops[found.loop];
          const refs = whole(loop) ? [{ loop: found.loop }] : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: found.loop, segment }));
          const axis = s.draft;
          this.mirrorRefs(refs, axis);
          s.draft = axis;
          return this.drawSketch();
        }
        const axis = this.pickMirrorAxis(e);
        if (!axis) return showToast("Clique numa linha reta ou num eixo.", "info");
        const chosen = (s.toMirror || []).filter((r) => !(axis.ref && sameRef(r, axis.ref)));
        if (!chosen.length) {
          s.draft = { type: "mirror", a: axis.a, b: axis.b };
          showToast("Agora clique nos contornos a espelhar.", "info");
          return this.drawSketch();
        }
        this.setSketchTool("select");
        return this.mirrorRefs(chosen, axis);
      }
      if (s.tool === "pattern" || s.tool === "patterncircle") {
        if (s.draft) {
          if (!s.draft.circular) return;
          s.draft.center = p.map(round);
          return this.drawSketch();
        }
        const found = this.pickSketch(e), loop = found && s.loops[found.loop];
        if (!loop) return showToast("Clique num contorno.", "info");
        return this.startPattern(whole(loop) ? [{ loop: found.loop }] : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: found.loop, segment })));
      }
      const hit = this.pickCurve(e);
      if (!hit) return showToast("Clique numa linha, arco ou círculo.", "info");
      if (s.tool === "trim") this.trim(hit);
      else if (s.tool === "extend") this.extend(hit);
      else this.split(hit, e);
    },

    // Canto sob o ponteiro onde duas retas se encontram, pronto para receber filete ou chanfro
    pickCorner(e) {
      const s = this.sketch, at = [e.clientX, e.clientY];
      let best = null, range = 12;
      s.loops.forEach((loop, index) => {
        if (loop.type !== "rect" && (loop.type !== "path" || loop.word)) return;
        const path = loop.type === "rect" ? asPath(loop) : loop;
        const count = path.segments.length;
        const nodes = [path.start, ...path.segments.map((g) => g.to)];
        for (let node = path.open ? 1 : 0; node < count; node++) {
          const before = node ? node - 1 : count - 1;
          const g = path.segments[before], next = path.segments[node];
          if (g.via || g.pts || next.via || next.pts) continue;
          const p = nodes[node], a = nodes[before], b = nodes[node + 1];
          const d = dist(this.view.planeScreen(s.plane, p), at);
          const la = dist(p, a), lb = dist(p, b);
          if (d >= range || la < 0.001 || lb < 0.001) continue;
          const u = [(a[0] - p[0]) / la, (a[1] - p[1]) / la], v = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
          const half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
          if (half < 0.01 || half > Math.PI / 2 - 0.01) continue; // lados alinhados não têm canto
          range = d;
          best = { type: s.tool, loop: index, node, p: [...p], u, v, half, max: Math.min(la, lb) };
        }
      });
      return best;
    },

    // Raio (ou distância) que o ponteiro está pedindo: os lados passam a terminar na distância dele ao canto
    cornerSize(draft, pointer) {
      const step = this.snap;
      const t = Math.min(dist(draft.p, pointer), draft.max - 0.002);
      let size = draft.type === "fillet" ? t * Math.tan(draft.half) : t;
      if (step && size > step) size = Math.floor(size / step) * step;
      return round(size);
    },

    applyCorner(draft, size, typed) {
      const s = this.sketch;
      const cut = cornerCut(draft, size);
      if (!cut) return showToast("Grande demais para este canto.", "info");
      this.keep();
      const loops = clone(s.loops);
      let constraints = clone(s.constraints);
      const { loop: index, node } = draft;
      if (loops[index].type === "rect") {
        loops[index] = asPath(loops[index]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop: index, segment }] })));
      }
      const path = loops[index], count = path.segments.length;
      const before = node ? node - 1 : count - 1;
      // Os dois lados encurtam: comprimento travado e igualdade deixam de valer para eles
      constraints = constraints.filter((c) => !(["length", "equal"].includes(c.type) && c.refs.some((r) => r.loop === index && (r.segment === before || r.segment === node))));
      const piece = { to: cut.to, ...(cut.via && { via: cut.via }) };
      let added;
      constraints = constraints.filter((c) => !c.refs.some((r) => r.loop === index && r.point === node)); // o canto deixa de existir
      if (node) {
        for (const c of constraints) for (const r of c.refs) { if (r.loop === index && r.segment >= node) r.segment++; if (r.loop === index && r.point > node) r.point++; }
        path.segments[node - 1].to = cut.from;
        path.segments.splice(node, 0, piece);
        added = node;
      } else {
        // Canto no começo do contorno: o trecho novo entra no fim, sem renumerar os lados
        path.segments[count - 1].to = cut.from;
        path.start = [...cut.to];
        path.segments.push(piece);
        added = count;
      }
      if (cut.via) {
        const total = path.segments.length;
        const tie = [(added - 1 + total) % total, (added + 1) % total].map((segment) => ({ type: "tangent", refs: [{ loop: index, segment }, { loop: index, segment: added }] }));
        // Raio digitado fica cotado, como o do círculo
        if (typed) tie.push({ type: "radius", refs: [{ loop: index, segment: added }], value: round(size) });
        const tied = [...constraints, ...tie];
        if (this.solver?.(loops, tied)) constraints = tied; // em conflito, o filete entra sem as amarras
      }
      Object.assign(s, { loops, constraints, draft: null, picked: null, extra: null, multi: [] });
      this.renderSketchBar();
    },

    // Ponta solta sob o ponteiro e a direção em que o contorno segue a partir dela
    pickEnd(e) {
      const s = this.sketch, at = [e.clientX, e.clientY];
      let best = null, range = 12;
      s.loops.forEach((loop) => {
        if (loop.type !== "path" || !loop.open || lone(loop)) return;
        const line = this.outline(loop);
        const curved = [loop.segments[0], loop.segments.at(-1)].map((g) => !!g.via);
        const free = [loop.segments[0], loop.segments.at(-1)].map((g) => !!g.pts);
        [[line[0], line[1], 0], [line.at(-1), line.at(-2), 1]].forEach(([point, before, end]) => {
          const d = dist(this.view.planeScreen(s.plane, point), at);
          if (d >= range) return;
          let dir = [point[0] - before[0], point[1] - before[1]];
          if (curved[end]) {
            // Num arco a corda só aproxima: a tangente exata é a perpendicular ao raio na ponta
            const n = line.length - 1;
            const trio = end ? [line[n], line[n - 8], line[n - 16]] : [line[0], line[8], line[16]];
            const [a, b, c] = trio;
            const det = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
            if (Math.abs(det) > 1e-9) {
              const [sa, sb, sc] = trio.map(([x, y]) => x * x + y * y);
              const center = [(sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / det, (sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / det];
              const across = [center[1] - point[1], point[0] - center[0]];
              const sign = Math.sign(across[0] * dir[0] + across[1] * dir[1]) || 1;
              dir = [across[0] * sign, across[1] * sign];
            }
          }
          const size = Math.hypot(...dir);
          if (!size) return;
          range = d;
          best = { start: [...point], dir: [dir[0] / size, dir[1] / size], straight: !curved[end] && !free[end] };
        });
      });
      return best;
    },

    addTangentArc(p) {
      const s = this.sketch;
      const { start, straight } = s.draft;
      const arc = arcTangent(s.draft, p);
      if (!arc) return showToast("Ali sairia uma reta: escolha um ponto para um dos lados.", "info");
      s.draft = { start: [...start] };
      this.addSegment({ to: arc.to, via: arc.via });
      if (!straight) return;
      // Amarra a tangência entre o trecho novo e a linha de onde ele saiu
      s.loops.forEach((loop, index) => {
        if (loop.type !== "path") return;
        const nodes = [loop.start, ...loop.segments.map((g) => g.to)];
        const k = loop.segments.findIndex((g) => g.via && dist(g.via, arc.via) < 0.002);
        if (k < 0) return;
        const count = loop.segments.length;
        const line = [(k - 1 + count) % count, (k + 1) % count].find((n) => n !== k && !loop.segments[n].via
          && [nodes[n], nodes[n + 1]].some((q) => dist(q, start) < 0.002));
        if (line === undefined) return;
        const constraints = [...s.constraints, { type: "tangent", refs: [{ loop: index, segment: line }, { loop: index, segment: k }] }];
        const solved = this.solver?.(s.loops, constraints);
        if (solved) Object.assign(s, { loops: solved, constraints });
      });
      this.renderSketchBar();
    },

    // Lado reto sob o ponteiro (arcos e círculos não entram)
    pickLine(e) {
      const s = this.sketch, at = [e.clientX, e.clientY];
      let best = null, range = 8;
      s.loops.forEach((loop, i) => {
        const count = loop.type === "rect" ? 4 : loop.segments?.length || 0;
        for (let segment = 0; segment < count; segment++) {
          if (loop.segments?.[segment].via || loop.segments?.[segment].pts) continue;
          const ends = this.sideOf({ loop: i, segment });
          const [a, b] = ends.map((q) => this.view.planeScreen(s.plane, q));
          const v = [b[0] - a[0], b[1] - a[1]];
          const t = Math.max(0, Math.min(1, ((at[0] - a[0]) * v[0] + (at[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1)));
          const d = dist(at, [a[0] + v[0] * t, a[1] + v[1] * t]);
          if (d < range) { range = d; best = { loop: i, segment, ends }; }
        }
      });
      return best;
    },

    // O círculo tangente como está agora: três linhas se o ponteiro está numa terceira, senão duas e o raio
    tangentShape(draft, p, third) {
      if (draft.refs.length < 2) return null;
      const lines = draft.refs.map((ref) => lineOf(ref.ends));
      const extra = third && !draft.refs.some((r) => sameRef(r, third)) ? third : null;
      const found = extra ? tangentThree([...lines, lineOf(extra.ends)], p) : tangentTwo(lines[0], lines[1], p, this.snap);
      return found && {
        refs: extra ? [...draft.refs, extra] : draft.refs,
        circle: { type: "circle", cx: round(found.center[0]), cy: round(found.center[1]), r: round(found.r) },
      };
    },

    tangentClick(e, p) {
      const s = this.sketch;
      const line = this.pickLine(e);
      const draft = s.draft || { type: "circletan", refs: [] };
      if (draft.refs.length < 2) {
        if (!line) return showToast("Clique numa linha reta do esboço.", "info");
        if (!draft.refs.some((r) => sameRef(r, line))) draft.refs.push(line);
        s.draft = draft;
        return;
      }
      // O ponto sem encaixe: o raio segue o ponteiro
      const found = this.tangentShape(draft, this.view.planeLocal(s.plane, e.clientX, e.clientY) || p, line);
      if (!found) return showToast("Não há círculo tangente nessa posição.", "info");
      this.addTangent(found);
    },

    addTangent(found) {
      const s = this.sketch;
      const loops = clone(s.loops), constraints = clone(s.constraints);
      for (const { loop } of found.refs) {
        if (loops[loop].type !== "rect") continue;
        loops[loop] = asPath(loops[loop]);
        constraints.push(...["horizontal", "vertical", "horizontal", "vertical"].map((type, segment) => ({ type, refs: [{ loop, segment }] })));
      }
      loops.push(found.circle);
      constraints.push(...found.refs.map(({ loop, segment }) => ({ type: "tangent", refs: [{ loop, segment }, { loop: loops.length - 1 }] })));
      // Sem o solucionador (ou em conflito com o que já há), o círculo entra sem as amarras
      const solved = this.solver?.(loops, constraints);
      if (!solved) return this.addLoop(found.circle);
      this.keep();
      Object.assign(s, { loops: solved, constraints, draft: null });
      this.renderSketchBar();
    },

    shapeFrom(draft, p) {
      const a = draft.a;
      if (POLYGONS.includes(draft.type)) return regularPolygon(draft.type, a, p, this.polygonSides);
      if (draft.type === "circle2") {
        const r = round(dist(a, p) / 2);
        return r > 0.0005 ? { type: "circle", cx: round((a[0] + p[0]) / 2), cy: round((a[1] + p[1]) / 2), r } : null;
      }
      if (draft.type === "circle3") {
        const b = draft.b;
        if (!b) return null;
        const d = 2 * (a[0] * (b[1] - p[1]) + b[0] * (p[1] - a[1]) + p[0] * (a[1] - b[1]));
        if (Math.abs(d) < 1e-6) return null;
        const [sa, sb, sp] = [a, b, p].map(([x, y]) => x * x + y * y);
        const center = [(sa * (b[1] - p[1]) + sb * (p[1] - a[1]) + sp * (a[1] - b[1])) / d, (sa * (p[0] - b[0]) + sb * (a[0] - p[0]) + sp * (b[0] - a[0])) / d];
        return { type: "circle", cx: round(center[0]), cy: round(center[1]), r: round(dist(center, a)) };
      }
      if (SLOTS.includes(draft.type)) return draft.b ? slotShape(draft.type, a, draft.b, p) : null;
      if (draft.type === "ellipse") {
        // Centro, ponta do primeiro eixo e um ponto que dá a largura (distância à reta desse eixo)
        const b = draft.b;
        if (!b) return null;
        const rx = dist(a, b), ry = Math.abs((p[0] - a[0]) * (a[1] - b[1]) + (p[1] - a[1]) * (b[0] - a[0])) / rx;
        return rx > 0.0005 && ry > 0.0005 ? { type: "ellipse", cx: a[0], cy: a[1], rx: round(rx), ry: round(ry), angle: round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) } : null;
      }
      if (draft.type === "rectcenter") {
        // O primeiro ponto é o meio; o segundo, um canto
        const du = Math.abs(p[0] - a[0]), dv = Math.abs(p[1] - a[1]);
        return du > 0.0005 && dv > 0.0005 ? { type: "rect", x: round(a[0] - du), y: round(a[1] - dv), w: round(2 * du), h: round(2 * dv) } : null;
      }
      if (draft.type === "rect3") {
        const b = draft.b;
        if (!b) return null;
        // Altura: distância do terceiro ponto à reta do primeiro lado, para o lado em que ele está
        const length = dist(a, b), n = [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
        const h = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
        if (Math.abs(h) <= 0.0005) return null;
        const up = (q) => [round(q[0] + n[0] * h), round(q[1] + n[1] * h)];
        return { type: "path", start: [...a], segments: [b, up(b), up(a), a].map((to) => ({ to: [...to] })) };
      }
      if (draft.type === "rect") {
        const w = Math.abs(p[0] - a[0]), h = Math.abs(p[1] - a[1]);
        return w > 0.0005 && h > 0.0005 ? { type: "rect", x: Math.min(a[0], p[0]), y: Math.min(a[1], p[1]), w: round(w), h: round(h) } : null;
      }
      const r = round(dist(a, p));
      return r > 0.0005 ? { type: "circle", cx: a[0], cy: a[1], r } : null;
    },

    /* ---------------- medidas digitadas durante o desenho ---------------- */
    // Para o passo atual: o que dá para digitar e que ponto esses valores marcam. `mouse` dá o lado
    // e a direção; campo vazio fica com o que o mouse está mostrando
    typedSpec() {
      const s = this.sketch, d = s?.draft, tool = s?.tool;
      if (!d || d.type === "pattern") return null;
      const unit = (from, to) => { const size = dist(from, to); return size > 1e-6 ? [(to[0] - from[0]) / size, (to[1] - from[1]) / size] : [1, 0]; };
      const along = (from, mouse, length) => { const u = unit(from, mouse); return [from[0] + u[0] * length, from[1] + u[1] * length]; };
      // De lado: a partir de `from`, perpendicular à reta a–b, para o lado em que o mouse está
      const aside = (a, b, from, mouse, size) => {
        const u = unit(a, b), n = [-u[1], u[0]];
        const side = Math.sign((mouse[0] - from[0]) * n[0] + (mouse[1] - from[1]) * n[1]) || 1;
        return [from[0] + n[0] * side * size, from[1] + n[1] * side * size];
      };
      // Centro do círculo de raio r que passa por a e b
      const through = (a, b, r, mouse) => {
        const half = dist(a, b) / 2;
        if (r < half - 1e-6) return null;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return { mid, center: aside(a, b, mid, mouse, Math.sqrt(Math.max(0, r * r - half * half))) };
      };
      const one = (label, point) => ({ labels: [label], point: ([v], mouse) => point(v, mouse) });
      const from = (a, label, scale = 1) => one(label, (v, mouse) => along(a, mouse, v * scale));

      if (d.type === "offset") return { labels: ["Distância"], offset: true, point: (values, mouse) => mouse };
      if (d.type === "fillet" || d.type === "chamfer") {
        return { labels: [d.type === "fillet" ? "Raio" : "Distância"], corner: true, point: ([size]) => {
          const t = d.type === "fillet" ? size / Math.tan(d.half) : size;
          return [d.p[0] + d.u[0] * t, d.p[1] + d.u[1] * t];
        } };
      }
      if (tool === "rect" || tool === "rectcenter") {
        const half = tool === "rect" ? 1 : 0.5;
        return { labels: ["Largura", "Altura"], point: (values, mouse) => values.reduce((p, v, i) => {
          if (v) p[i] = d.a[i] + (Math.sign(mouse[i] - d.a[i]) || 1) * v * half;
          return p;
        }, [...mouse]) };
      }
      if (tool === "circle") return { ...from(d.a, "Raio"), radius: true };
      if (tool === "circle2") return from(d.a, "Diâmetro");
      if (tool === "polygon") return from(d.a, "Raio");
      if (tool === "polycircum") return from(d.a, "Raio interno");
      if (tool === "polyedge") return from(d.a, "Lado");
      if (tool === "ellipse") {
        return d.b ? one("2º semieixo", (v, mouse) => aside(d.a, d.b, d.a, mouse, v)) : from(d.a, "1º semieixo");
      }
      if (tool === "rect3") return d.b ? one("Altura", (v, mouse) => aside(d.a, d.b, d.a, mouse, v)) : from(d.a, "Lado");
      if (SLOTS.includes(tool)) {
        if (d.b) return one("Largura", (v, mouse) => aside(d.a, d.b, d.a, mouse, v / 2));
        if (tool === "slotcenter") return from(d.a, "Entre centros", 0.5);
        return from(d.a, tool === "slotends" ? "Comprimento total" : "Entre centros");
      }
      if (tool === "circle3") {
        if (!d.b) return from(d.a, "Distância");
        return one("Raio", (v, mouse) => {
          const found = through(d.a, d.b, v, mouse);
          return found && along(found.center, aside(d.a, d.b, found.center, mouse, 1), v);
        });
      }
      if (SPLINES.includes(d.type) || d.type === "conic") return from(d.pts.at(-1), "Distância");
      if (d.type === "arccenter") {
        if (!d.a) return from(d.c, "Raio");
        return one("Ângulo (°)", (v) => {
          const sweep = (Math.sign(d.sweep) || 1) * Math.min(v, 359.9) * (Math.PI / 180);
          d.sweep = sweep;
          return onCircle(d.c, dist(d.c, d.a), angleFrom(d.c, d.a) + sweep);
        });
      }
      if (d.type === "arctan") {
        return one("Raio", (v, mouse) => {
          const n = [-d.dir[1], d.dir[0]];
          const side = Math.sign((mouse[0] - d.start[0]) * n[0] + (mouse[1] - d.start[1]) * n[1]) || 1;
          const center = [d.start[0] + n[0] * side * v, d.start[1] + n[1] * side * v];
          const begin = angleFrom(center, d.start);
          const sweep = (((side * (angleFrom(center, mouse) - begin)) % TURN) + TURN) % TURN || TURN / 4;
          return onCircle(center, v, begin + side * sweep);
        });
      }
      if (d.type === "circletan") {
        if (d.refs.length < 2) return null;
        return { labels: ["Raio"], circle: ([v], mouse) => {
          const [l, m] = d.refs.map((ref) => lineOf(ref.ends));
          const cross = l.n[0] * m.n[1] - l.n[1] * m.n[0];
          if (Math.abs(cross) < 1e-6) return null; // paralelas: o raio já está dado
          const side = (line) => Math.sign(line.n[0] * mouse[0] + line.n[1] * mouse[1] - line.c) || 1;
          const a = l.c + side(l) * v, b = m.c + side(m) * v;
          return { type: "circle", cx: round((a * m.n[1] - b * l.n[1]) / cross), cy: round((l.n[0] * b - m.n[0] * a) / cross), r: round(v) };
        } };
      }
      if (d.type !== "path") return null;
      const last = d.segments.at(-1)?.to || d.start;
      if (tool === "arc" && d.end) {
        return one("Raio", (v, mouse) => {
          const found = through(last, d.end, v, mouse);
          if (!found) return null;
          // O arco menor fica do lado do mouse, oposto ao centro
          const center = through(last, d.end, v, [2 * found.mid[0] - mouse[0], 2 * found.mid[1] - mouse[1]]).center;
          return along(center, dist(center, found.mid) > 1e-6 ? found.mid : aside(last, d.end, found.mid, mouse, 1), v);
        });
      }
      // Linha: comprimento e ângulo com o eixo X (anti-horário); o que não for digitado segue o mouse
      if (LINES.includes(tool)) {
        return { labels: ["Comprimento", "Ângulo (°)"], angle: 1, length: last, point: ([size, degrees], mouse) => {
          const length = size || dist(last, mouse);
          if (degrees === null) return along(last, mouse, length);
          const a = degrees * (Math.PI / 180);
          return [last[0] + Math.cos(a) * length, last[1] + Math.sin(a) * length];
        } };
      }
      return from(last, "Comprimento");
    },

    openTyped(first) {
      const s = this.sketch, spec = this.typedSpec();
      if (!spec) return false;
      const box = document.createElement("div");
      box.className = "m3d-typed";
      const inputs = spec.labels.map((label) => {
        const row = document.createElement("label"), input = document.createElement("input");
        row.textContent = label;
        input.type = "text";
        input.inputMode = "decimal";
        input.className = "m3d-field";
        row.appendChild(input);
        box.appendChild(row);
        return input;
      });
      const r = this.view.el.getBoundingClientRect();
      const at = s.pointerAt || { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      box.style.left = `${Math.min(at.clientX - r.left + 18, r.width - 190)}px`;
      box.style.top = `${Math.min(at.clientY - r.top + 18, r.height - 40 * inputs.length - 24)}px`;
      s.typed = { box, inputs, draft: s.draft, mouse: s.cursor || [0, 0] };
      box.addEventListener("keydown", (e) => {
        e.stopPropagation();
        const i = inputs.indexOf(e.target);
        if (e.key === "Enter") this.applyTyped();
        else if (e.key === "Escape") { this.closeTyped(); this.drawSketch(); }
        else if (e.key === "Tab") inputs[(i + 1) % inputs.length].focus();
        // ↑ vai para o primeiro campo (largura ou comprimento), ↓ para o segundo (altura ou ângulo)
        else if (inputs.length > 1 && (e.key === "ArrowUp" || e.key === "ArrowDown")) inputs[e.key === "ArrowUp" ? 0 : 1].select();
        else return;
        e.preventDefault();
      });
      box.addEventListener("input", (e) => { e.target.dataset.edited = "1"; this.previewTyped(); this.drawSketch(); });
      box.addEventListener("pointerdown", (e) => e.stopPropagation());
      s.listeners.signal.addEventListener("abort", () => box.remove());
      this.view.el.appendChild(box);
      inputs[0].value = first;
      inputs[0].dataset.edited = "1";
      inputs[0].focus();
      this.previewTyped();
      this.drawSketch();
      return true;
    },

    closeTyped() {
      const s = this.sketch;
      s?.typed?.box.remove();
      if (s?.typed) { s.cursor = s.typed.mouse; s.typed = null; }
    },

    // O que os valores digitados desenham agora
    typedTarget() {
      const s = this.sketch, spec = this.typedSpec();
      // Ângulo aceita zero e negativo; vazio ou inválido fica null (segue o mouse)
      const values = s.typed.inputs.map((input, i) => {
        const v = num(input.value);
        if (i === spec?.angle) return Number.isFinite(v) ? v : null;
        return v > 0 ? v : 0;
      });
      if (!spec || !values.some((v, i) => (i === spec.angle ? v !== null : v))) return null;
      const circle = spec.circle?.(values, s.typed.mouse);
      const point = spec.point?.(values, s.typed.mouse);
      return circle || point ? { spec, values, circle, point } : null;
    },

    previewTyped() {
      const s = this.sketch;
      this.followAngle();
      const target = this.typedTarget();
      s.typed.circle = target?.circle;
      s.cursor = target?.point || s.typed.mouse;
    },

    // Enquanto não é digitado, o campo de ângulo mostra o ângulo que o mouse faz
    followAngle() {
      const s = this.sketch, spec = this.typedSpec();
      const input = s.typed.inputs[spec?.angle];
      if (!input || input.dataset.edited) return;
      const [x, y] = [s.typed.mouse[0] - spec.length[0], s.typed.mouse[1] - spec.length[1]];
      const value = String(Math.round(((Math.atan2(y, x) * 180 / Math.PI + 360) % 360) * 10) / 10 % 360).replace(".", ",");
      if (input.value === value) return;
      input.value = value;
      if (document.activeElement === input) input.select();
    },

    applyTyped() {
      const s = this.sketch, target = this.typedTarget();
      if (!target) return showToast("Esse valor não serve aqui.", "info");
      const { spec, values, circle, point } = target;
      const draft = s.draft;
      this.closeTyped();
      if (spec.offset) {
        this.applyOffset(draft, this.offsetSize(draft, s.cursor, values[0]));
        return this.drawSketch();
      }
      if (spec.corner) {
        this.applyCorner(draft, values[0], true);
        return this.drawSketch();
      }
      if (circle) {
        this.addTangent({ circle, refs: draft.refs });
        return this.drawSketch();
      }
      const count = s.loops.length;
      this.sketchUp(null, false, null, point.map(round));
      // Raio e comprimento digitados ficam cotados, como os digitados depois
      if (spec.radius && s.loops.length > count) {
        s.constraints.push({ type: "radius", refs: [{ loop: s.loops.length - 1 }], value: values[0] });
      } else if (spec.length && values[0]) {
        const end = point.map(round);
        s.loops.forEach((loop, index) => loop.segments?.forEach((g, segment) => {
          const start = segment ? loop.segments[segment - 1].to : loop.start;
          if (!g.via && !g.pts && ((dist(start, spec.length) < 0.002 && dist(g.to, end) < 0.002) || (dist(g.to, spec.length) < 0.002 && dist(start, end) < 0.002))) {
            s.constraints.push({ type: "length", refs: [{ loop: index, segment }], value: values[0] });
          }
        }));
      }
      this.renderSketchBar();
      this.drawSketch();
    },

    /* ---------------- cotas e apagar ---------------- */
    setSketchDim(dim, value) {
      const s = this.sketch;
      const found = s.picked;
      if (!found || !Number.isFinite(value)) return;
      // Comprimento e raio digitados ficam amarrados (cota)
      if (dim === "len" || (dim === "r" && value > 0)) {
        if (value > 0) this.addConstraint(dim === "len" ? "length" : "radius", value);
        return;
      }
      const loops = clone(s.loops);
      const loop = loops[found.loop];
      let pinned;
      if (dim === "px" || dim === "py") {
        const n = found.point;
        const node = n ? loop.segments[n - 1].to : loop.start;
        const next = [...node];
        next[dim === "px" ? 0 : 1] = value;
        if (n) loop.segments[n - 1].to = next;
        else { loop.start = next; if (!loop.open) loop.segments.at(-1).to = next; }
        pinned = `p${found.loop}_${n}`;
      } else {
        if (["w", "h", "rx", "ry"].includes(dim) && value <= 0) return;
        loop[dim] = value;
        if (loop.type === "circle") pinned = `o${found.loop}`;
      }
      if (this.commit(loops, s.constraints, { pinned })) this.joinEnds();
      this.renderSketchBar();
      this.drawSketch();
    },

    // Tudo o que está escolhido: os da seleção por retângulo ou o(s) clicado(s)
    selectedSketch() {
      const s = this.sketch;
      return s.multi?.length ? s.multi : [s.picked, s.extra].filter(Boolean);
    },

    // Um ou dois elementos ficam como no clique (com os botões de restrição); mais, só destacados
    setSketchSelection(refs) {
      const s = this.sketch;
      const few = refs.length <= 2;
      s.picked = (few && refs[0]) || null;
      s.extra = (few && refs[1]) || null;
      s.multi = few ? [] : refs;
    },

    boxSketch({ segmentHits, contains }, box, full, additive, drag) {
      const s = this.sketch;
      if (!drag.base) {
        drag.base = additive ? s.before?.selection || [] : [];
        // O clique que começou o retângulo não conta como clique numa face das peças
        if (s.before) s.refs = s.before.refs;
      }
      const canvas = this.view.el.querySelector("canvas").getBoundingClientRect();
      const screen = (p) => { const q = this.view.planeScreen(s.plane, p); return [q[0] - canvas.left, q[1] - canvas.top]; };
      const all = s.loops.flatMap((loop, i) => (whole(loop) ? [{ loop: i }]
        : Array.from({ length: loop.type === "rect" ? 4 : loop.segments.length }, (_, segment) => ({ loop: i, segment }))));
      const hits = all.filter((ref) => {
        const line = this.sideOf(ref).map(screen);
        return full ? line.every((p) => contains(box, p)) : line.some((p, k) => k && segmentHits(line[k - 1], p, box));
      });
      // Pontos: pontas, pontos soltos, cantos de retângulo e centros de círculo (as letras ficam de fora)
      const inside = s.loops.flatMap((loop, i) => {
        if (loop.type === "ellipse" || loop.word) return [];
        const count = loop.type === "circle" ? 1 : loop.type === "rect" ? 4 : loop.segments.length + (loop.open ? 1 : 0);
        return Array.from({ length: count }, (_, n) => ({ loop: i, point: loop.type === "circle" ? "center" : n }));
      }).filter((ref) => contains(box, screen(pointAtRef(s.loops[ref.loop], ref.point))));
      // Sem nenhum lado inteiro dentro, pegar uma ponta vale o ponto, e não os lados que saem dele
      const entire = hits.some((ref) => this.sideOf(ref).map(screen).every((p) => contains(box, p)));
      const sides = entire ? hits : hits.filter((ref) => !inside.some((p) => this.touches(p, ref)));
      const found = [...sides, ...inside.filter((p) => !sides.some((ref) => this.touches(p, ref)))];
      this.setSketchSelection([...drag.base, ...found.filter((h) => !drag.base.some((b) => sameRef(b, h)))]);
      this.renderSketchBar();
      this.drawSketch();
    },

    // Apaga só os lados escolhidos; círculo (ou um ponto escolhido) leva o contorno inteiro
    eraseSketchPick() {
      const s = this.sketch;
      const refs = withoutExtraPoints(this.selectedSketch());
      if (!refs.length) return;
      this.keep();
      const gone = new Map(); // contorno → lados apagados, ou null para o contorno todo
      for (const { loop, segment } of refs) {
        if (segment === undefined || whole(s.loops[loop])) gone.set(loop, null);
        else if (gone.get(loop) !== null) gone.set(loop, (gone.get(loop) || new Set()).add(segment));
      }
      const pieces = [];
      for (const [index, sides] of gone) {
        if (!sides) continue;
        let loop = s.loops[index];
        if (loop.type === "rect") loop = asPath(loop);
        const chain = chainOf(loop, index);
        let list = chain.segments.map((g, k) => ({ g, k, from: k ? chain.segments[k - 1].to : chain.start }));
        // Num contorno fechado, começa logo depois de um lado apagado para os restantes ficarem emendados
        if (!loop.open) {
          const cut = list.findIndex((item) => sides.has(item.k));
          list = [...list.slice(cut + 1), ...list.slice(0, cut + 1)];
        }
        let piece = null;
        for (const { g, k, from } of list) {
          if (sides.has(k)) { piece = null; continue; }
          if (!piece) pieces.push((piece = { start: from, segments: [] }));
          piece.segments.push(g);
        }
      }
      [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set(gone.keys()), pieces);
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
      this.drawSketch();
    },

    // Traços escolhidos, com as restrições que valem só entre eles
    copySketch() {
      const s = this.sketch;
      const refs = withoutExtraPoints(this.selectedSketch());
      if (!refs.length) return null;
      const taken = new Map(); // contorno → lados, ou null para o contorno todo
      for (const { loop, segment } of refs) {
        if (segment === undefined || whole(s.loops[loop])) taken.set(loop, null);
        else if (taken.get(loop) !== null) taken.set(loop, (taken.get(loop) || new Set()).add(segment));
      }
      const pieces = [], dropped = new Set();
      s.loops.forEach((loop, index) => {
        if (!taken.has(index)) return dropped.add(index);
        const sides = taken.get(index);
        const total = loop.type === "rect" ? 4 : loop.segments?.length;
        if (!sides || sides.size === total) return;
        // Só alguns lados: viram desenhos abertos
        dropped.add(index);
        const chain = chainOf(loop.type === "rect" ? asPath(loop) : loop, index);
        let list = chain.segments.map((g, k) => ({ g, k, from: k ? chain.segments[k - 1].to : chain.start }));
        if (!loop.open) {
          const cut = list.findIndex((item) => !sides.has(item.k));
          list = [...list.slice(cut + 1), ...list.slice(0, cut + 1)];
        }
        let piece = null;
        for (const { g, k, from } of list) {
          if (!sides.has(k)) { piece = null; continue; }
          if (!piece) pieces.push((piece = { start: from, segments: [] }));
          piece.segments.push(g);
        }
      });
      const [loops, constraints] = rebuild(s.loops, s.constraints, dropped, pieces);
      return { sketch: clone({ loops, constraints }) };
    },

    pasteSketch({ loops, constraints }, shift) {
      const s = this.sketch;
      this.keep();
      const base = s.loops.length;
      s.loops.push(...loops.map((l) => shifted(l, shift, -shift)));
      s.constraints.push(...constraints.map((c) => ({ ...c, refs: c.refs.map((r) => ({ ...r, loop: r.loop + base })) })));
      this.setSketchTool("select");
      this.setSketchSelection(loops.flatMap((l, i) => (whole(l) ? [{ loop: base + i }]
        : Array.from({ length: l.type === "rect" ? 4 : l.segments.length }, (_, segment) => ({ loop: base + i, segment })))));
      this.renderSketchBar();
      this.drawSketch();
    },

    // Trecho novo: fica solto, ou emenda nas pontas soltas que tocar (e fecha o contorno se der a volta)
    // Fecha o rascunho da spline num trecho só; `close` volta ao primeiro ponto
    finishSpline(close = false) {
      const s = this.sketch;
      const d = s.draft;
      if (!d || !SPLINES.includes(d.type)) return;
      const points = close ? [...d.pts, [...d.pts[0]]] : d.pts;
      // Fechada precisa de três pontos diferentes; aberta, de dois
      if (points.length < (close ? 4 : 2)) {
        if (close) return showToast("Para fechar a curva são precisos pelo menos três pontos.", "info");
        s.draft = null;
        return this.drawSketch();
      }
      s.draft = { start: [...points[0]] };
      this.addSegment({ to: points.at(-1), pts: points.slice(1, -1), ...(d.type === "splinectl" && { ctrl: true }) });
      this.drawSketch();
    },

    addSegment(segment) {
      const s = this.sketch;
      const draft = { start: s.draft.start, segments: [segment] };
      // Linha de construção só emenda com construção; cada linha de centro fica sozinha
      const guide = s.tool === "lineguide";
      const touching = (p, skip) => (s.tool === "linecenter" ? -1 : s.loops.findIndex((l, i) => i !== skip && l.type === "path" && l.open && !lone(l)
        && !l.centerline && !!l.construction === guide && (meets(l.start, p) || meets(endOf(l), p))));
      const a = touching(draft.start);
      let start = draft.start, segments = draft.segments;
      if (a >= 0) {
        let head = chainOf(s.loops[a], a);
        if (!meets(endOf(head), draft.start)) head = reversed(head);
        start = head.start;
        segments = [...head.segments, ...segments];
      }
      // As duas pontas no mesmo desenho: o trecho novo já o fecha
      const b = meets(start, segment.to) ? -1 : touching(segment.to, a);
      if (b >= 0) {
        let tail = chainOf(s.loops[b], b);
        if (!meets(tail.start, segment.to)) tail = reversed(tail);
        segments = [...segments, ...tail.segments];
      }
      this.keep();
      [s.loops, s.constraints] = rebuild(s.loops, s.constraints, new Set([a, b]), [{ start, segments }]);
      if (guide || s.tool === "linecenter") Object.assign(s.loops.at(-1), { construction: true }, s.tool === "linecenter" && { centerline: true });
      s.draft = null;
      s.picked = s.extra = s.hover = null;
      s.multi = [];
      this.renderSketchBar();
    },

    // Clique no comprimento escrito sobre o lado: digita o novo valor ali mesmo
    editLength(ref, x, y) {
      const s = this.sketch;
      this.view.el.querySelector(".m3d-len-input")?.remove();
      const loop = s.loops[ref.loop];
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "decimal";
      input.className = "m3d-field m3d-len-input";
      input.setAttribute("aria-label", "Comprimento em mm");
      input.value = String(round(this.lengthOf(loop, ref.segment))).replace(".", ",");
      const r = this.view.el.getBoundingClientRect();
      input.style.left = `${x - r.left}px`;
      input.style.top = `${y - r.top}px`;
      let done = false;
      const finish = (apply) => {
        if (done) return;
        done = true;
        const value = num(input.value);
        input.remove();
        if (!apply || this.sketch !== s || !(value > 0) || value === round(this.lengthOf(loop, ref.segment))) return;
        s.picked = ref;
        if (loop.type === "rect") this.setSketchDim(ref.segment % 2 ? "h" : "w", value);
        else this.setSketchDim("len", value);
      };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
        else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          // Retângulo: ↑ passa para a largura e ↓ para a altura, guardando o que foi escrito
          const four = loop.type === "rect" || (!loop.open && loop.segments.length === 4 && !loop.segments.some((g) => g.via || g.pts));
          const odd = e.key === "ArrowDown" ? 1 : 0;
          if (!four) return;
          e.preventDefault();
          if (ref.segment % 2 === odd) return input.select();
          finish(true);
          const other = { loop: ref.loop, segment: odd };
          const [a, b] = this.sideOf(other).map((p) => this.view.planeScreen(s.plane, p));
          s.picked = other;
          this.drawSketch();
          this.editLength(other, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        }
      });
      input.addEventListener("blur", () => finish(true));
      this.view.el.appendChild(input);
      input.focus();
      input.select();
    },

    lengthOf(loop, segment) {
      if (loop.type === "rect") return segment % 2 ? loop.h : loop.w;
      return dist(segment ? loop.segments[segment - 1].to : loop.start, loop.segments[segment].to);
    },

    // Pontos do lado apontado (ou do círculo inteiro)
    // Contorno deslocado (usado pela cota de distância)
    shiftLoop(loop, du, dv) {
      return shifted(loop, du, dv);
    },

    sideOf(ref) {
      const loop = this.sketch.loops[ref?.loop];
      if (!loop) return null;
      if (whole(loop)) return this.outline(loop);
      if (ref.segment === undefined) return null;
      if (loop.type === "rect") return this.outline(loop).slice(ref.segment, ref.segment + 2);
      const g = loop.segments[ref.segment];
      if (!g) return null;
      const from = ref.segment ? loop.segments[ref.segment - 1].to : loop.start;
      return g.via || g.pts ? this.outline({ from, ...g }) : [from, g.to];
    },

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
      let out = poly([[-200, 0], [200, 0]], s.axis === "x" ? "axis main" : "axis") + poly([[0, -200], [0, 200]], s.axis === "y" ? "axis main" : "axis");
      s.loops.forEach((loop, i) => {
        const picked = s.picked?.loop === i;
        const style = `loop${loop.construction ? " construction" : ""}${loop.centerline ? " centerline" : ""}`;
        out += poly(this.outline(loop), picked && s.picked.segment === undefined && s.picked.point === undefined ? `${style} picked` : style);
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
      if (s.snapMark && c && s.tool !== "select" && dist(c, s.snapMark.p) < 0.001) out += this.snapGlyph(s.snapMark, at);
      if (definition && s.loops.some((l) => !l.word)) {
        const box = s.layer.getBoundingClientRect();
        const status = definition.dof ? `Faltam ${definition.dof} ${definition.dof === 1 ? "grau" : "graus"} de liberdade` : "✓ Esboço totalmente definido";
        out += `<text class="definition${definition.dof ? "" : " defined"}" text-anchor="middle" x="${(box.width / 2).toFixed(1)}" y="20">${status}</text>`;
      }
      s.layer.innerHTML = out + this.drawCotas(at);
      this.drawCoords();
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

    /* ---------------- guardar o esboço ---------------- */
    saveSketch() {
      const s = this.sketch;
      // Editando o desenho de um sólido, salvar recalcula o sólido
      if (s.kind === "extrude" || s.kind === "revolve") return this.finishSketch(s.kind);
      if (!s.loops.length) return showToast("Desenhe algo primeiro.", "info");
      const params = { loops: clone(s.loops), constraints: clone(s.constraints) };
      if (s.onFace) params.onFace = s.onFace;
      const existing = s.kind === "sketch" ? s.edit[0] : null;
      this.closeSketch();
      if (existing) {
        this.selection = [existing];
        this.change((list) => { const f = list.find((i) => i.id === existing); if (f) f.params = params; });
        return this.refresh();
      }
      let n = 1;
      while (this.model.features.some((f) => f.name === `Esboço ${n}`)) n++;
      const feature = {
        id: this.uid("f"), type: "sketch", name: `Esboço ${n}`, params,
        position: s.plane.position, rotation: s.plane.rotation, visible: true,
      };
      this.selection = [feature.id];
      this.change((list) => list.push(feature));
    },

    /* ---------------- parâmetros → peças ---------------- */
    // Depois de um parâmetro mudar, refaz os esboços com fórmula e os sólidos que saíram deles.
    // Com um esboço aberto (ou uma prévia), fica para quando ele fechar
    async rebuildFromParameters() {
      const busy = () => this.sketch || this.extruding || this.revolving || this.operating;
      if (!this.paramsDirty || busy()) return;
      this.paramsDirty = false;
      // Um só Ctrl+Z: vindo de uma peça mudada, o que se refaz aqui entra no desfazer dessa mudança;
      // vindo de um parâmetro, tudo vira uma entrada só
      const follow = !!this.paramsFromModel;
      this.paramsFromModel = false;
      let own = !follow;
      const later = () => { this.paramsDirty = true; this.paramsFromModel = follow; };
      const folded = (mutate) => {
        const top = this.undoStack.at(-1);
        this.change(mutate);
        if (this.undoStack.at(-1) === top) return;
        if (own) own = false;
        else this.undoStack.pop();
      };
      // Peças com conta nas medidas: basta gravar, a conta é refeita junto
      if (this.hasFeatureExpressions?.()) folded(() => {});
      const model = this.model;
      const found = [];
      const walk = (list, path) => list.forEach((f) => {
        if (f.params?.constraints?.some((c) => c.expr)) found.push({ f, path: [...path, f.id] });
        if (f.children) walk(f.children, [...path, f.id]);
      });
      walk(model.features, []);
      if (!found.length) return;
      try {
        const m = await import("./constraints.js");
        const gcs = await m.loadSolver();
        this.solver = (loops, constraints, pinned) => m.solve(gcs, loops, constraints, pinned);
        this.analyzer = m.analyze;
      } catch (e) {
        console.error(e);
        return showToast("As restrições não carregaram: as peças não foram atualizadas.", "error");
      }
      const changes = [];
      let failed = 0;
      for (const { f, path } of found) {
        if (this.model !== model) return;
        if (busy()) return later();
        const next = this.solveSaved(f);
        if (!next) continue;
        const { params, delta } = next;
        if (!params) { failed++; continue; }
        if (f.type !== "sketch") {
          try { await this.call("mesh", { feature: { type: f.type, params }, meshes: {} }); } catch (_) { failed++; continue; }
        }
        changes.push({ path, params, delta });
      }
      if (this.model !== model) return;
      if (busy()) return later();
      if (changes.length) {
        // O contorno mudou de centro sozinho: não é a peça sendo movida à mão
        this.keepFormulas = true;
        folded(() => changes.forEach(({ path, params, delta }) => {
          const f = this.resolve(path);
          if (!f) return;
          f.params = params;
          if (delta) f.position = this.view.offsetPoint(f, delta).map(round);
        }));
        this.keepFormulas = false;
        this.refresh();
      }
      if (failed) showToast(failed === 1 ? "Uma peça não pôde ser refeita com o novo valor." : `${failed} peças não puderam ser refeitas com o novo valor.`, "warning");
    },

    // Parâmetros novos aplicados ao esboço guardado numa peça. Null: nada muda; sem `params`: não dá
    solveSaved(f) {
      const solid = f.params.loops.length;
      const before = JSON.stringify([...f.params.loops, ...(f.params.guides || [])]);
      const temp = {
        loops: JSON.parse(before), constraints: clone(f.params.constraints), history: [], tool: "select",
        picked: null, extra: null, multi: [], plane: { position: f.position, rotation: f.rotation },
      };
      // As funções de cota leem this.sketch: ele recebe o esboço salvo só enquanto é recalculado
      try {
        this.sketch = temp;
        this.applyExpressions();
        this.applySmooth();
      } finally {
        this.sketch = null;
      }
      if (JSON.stringify(temp.loops) === before) return null;
      let loops = temp.loops.slice(0, solid), guides = temp.loops.slice(solid);
      let params = { ...f.params, constraints: temp.constraints };
      if (f.type === "sketch") return { params: { ...params, loops } };
      const [[u0, u1], [v0, v1]] = boxOf(loops);
      let center = [(u0 + u1) / 2, (v0 + v1) / 2];
      if (f.type === "revolve" && typeof f.params.axis === "object") {
        const axis = this.followAxis(f.params.axis, guides);
        if (!this.axisSide(loops, axis)) return {};
        center = this.axisCenter([[u0, u1], [v0, v1]], axis);
        params = { ...params, axis: { ...axis, at: [round(axis.at[0] - center[0]), round(axis.at[1] - center[1])] } };
      } else if (f.type === "revolve") {
        const side = f.params.axis === "y" ? [u0, u1] : [v0, v1];
        if (side[0] < -0.0005 && side[1] > 0.0005) return {};
        center = f.params.axis === "y" ? [0, center[1]] : [center[0], 0];
      }
      loops = loops.map((l) => shifted(l, -center[0], -center[1]));
      guides = guides.map((l) => shifted(l, -center[0], -center[1]));
      let rise = 0;
      // "Até a face": o contorno mudou, o comprimento até a face também
      if (f.type === "extrude" && params.to) {
        const to = { ...params.to, point: [round(params.to.point[0] - center[0]), round(params.to.point[1] - center[1]), params.to.point[2]] };
        const reach = this.extrudeReach(loops, to);
        if (!reach) return {};
        params = { ...params, to, ...reach };
        rise = this.extrudeMiddle(params) - this.extrudeMiddle(f.params);
      }
      return { params: { ...params, loops, ...(guides.length && { guides }) }, delta: [center[0], center[1], rise] };
    },

    /* ---------------- virar sólido ---------------- */
    // Leva o desenho (e a origem do plano junto) para a linha de centro cair sobre o eixo do plano
    centerOnAxis(s) {
      for (const loop of s.loops) {
        if (!loop.centerline || loop.type !== "path" || loop.segments.length !== 1 || loop.segments[0].via || loop.segments[0].pts) continue;
        const a = loop.start, b = loop.segments[0].to;
        const axis = Math.abs(a[0] - b[0]) < 0.01 ? "y" : Math.abs(a[1] - b[1]) < 0.01 ? "x" : null;
        if (!axis) { // linha inclinada: ela mesma é o eixo, sem mexer no desenho
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const guide = s.loops.filter((l) => l.construction).indexOf(loop);
          s.axis = s.preferred = { at: [...a], dir: [(b[0] - a[0]) / length, (b[1] - a[1]) / length], ...(guide >= 0 && { guide: [guide, 0] }) };
          return;
        }
        const shift = axis === "y" ? [a[0], 0] : [0, a[1]];
        s.loops = s.loops.map((l) => shifted(l, -shift[0], -shift[1]));
        s.plane = { ...s.plane, position: this.view.offsetPoint(s.plane, [...shift, 0]).map(round) };
        s.axis = s.preferred = axis;
        return;
      }
    },

    /* ---------------- linha como eixo de revolução ---------------- */
    // Eixo numa linha de construção acompanha a linha quando o desenho muda (`guide`: [desenho, trecho])
    followAxis(axis, guides) {
      const loop = axis.guide && guides[axis.guide[0]];
      const segment = loop?.type === "path" && loop.segments[axis.guide[1]];
      if (!segment || segment.via || segment.pts) return axis;
      const a = axis.guide[1] ? loop.segments[axis.guide[1] - 1].to : loop.start, b = segment.to;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.001) return axis;
      let dir = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
      if (dir[0] * axis.dir[0] + dir[1] * axis.dir[1] < 0) dir = dir.map((v) => -v);
      return { ...axis, at: [...a], dir: dir.map((v) => Math.round(v * 1e6) / 1e6) };
    },

    // De que lado da linha o desenho está: 1, -1 ou 0 (cruza)
    axisSide(loops, { at, dir }) {
      const sides = loops.flatMap((l) => this.outline(l)).map(([u, v]) => dir[0] * (v - at[1]) - dir[1] * (u - at[0]));
      return sides.every((s) => s > -0.005) ? 1 : sides.every((s) => s < 0.005) ? -1 : 0;
    },

    // Onde centrar o sólido: o meio do desenho, levado até o eixo
    axisCenter([[u0, u1], [v0, v1]], { at, dir }) {
      const along = ((u0 + u1) / 2 - at[0]) * dir[0] + ((v0 + v1) / 2 - at[1]) * dir[1];
      return [round(at[0] + dir[0] * along), round(at[1] + dir[1] * along)];
    },

    async finishSketch(type) {
      const s = this.sketch;
      if (!s.loops.length) return showToast("Desenhe um contorno fechado primeiro.", "info");
      if (s.edit && s.kind !== "sketch" && s.loops.some((l) => l.open && !l.construction)) return showToast("Feche o contorno antes de salvar o sólido.", "warning");
      // Linha de centro reta, deitada ou em pé: num sólido novo por revolução, ela vira o eixo
      if (type === "revolve" && s.ask && !(s.edit && s.kind !== "sketch")) this.centerOnAxis(s);
      const guides = s.loops.filter((l) => l.construction);
      let [loops, constraints] = closedOnly(...rebuild(clone(s.loops), s.constraints, new Set(s.loops.flatMap((l, i) => (l.construction ? [i] : []))), []));
      if (!loops.length) return showToast("O contorno está aberto: feche-o para virar sólido.", "warning");
      const [[u0, u1], [v0, v1]] = boxOf(loops);
      if (type === "extrude" && s.ask) return this.startExtrude(loops, [[u0, u1], [v0, v1]]);
      if (type === "revolve" && s.ask) return this.startRevolve(loops, [[u0, u1], [v0, v1]]);
      // Extrudar um esboço salvo cria um sólido novo; o esboço fica guardado (e oculto)
      const source = s.kind === "sketch" ? s.edit[0] : null;
      const editing = source ? null : s.edit;
      const old = editing ? this.resolve(editing) : null;
      let params, delta, rotation = null;

      if (type === "extrude") {
        const height = num(s.h);
        if (!height && !s.extrude?.to) return showToast("A altura não pode ser zero.", "info");
        const center = [(u0 + u1) / 2, (v0 + v1) / 2];
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = this.extrudeParams(loops, height, s.extrude, center);
        if (!params) return showToast("O desenho não chega mais à face escolhida.", "warning");
        if (guides.length) params.guides = guides.map((l) => shifted(l, -center[0], -center[1]));
        delta = [center[0], center[1], this.extrudeMiddle(params) - (old ? this.extrudeMiddle(old.params) : 0)];
      } else if (typeof s.axis === "object") {
        const axis = this.followAxis(s.axis, guides);
        if (!this.axisSide(loops, axis)) return showToast("Para revolucionar, o desenho precisa ficar de um lado só do eixo.", "warning");
        const center = this.axisCenter([[u0, u1], [v0, v1]], axis);
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = { loops, axis: { ...axis, at: [round(axis.at[0] - center[0]), round(axis.at[1] - center[1])] }, angle: s.angle, ...(s.flip && { flip: true }), ...(guides.length && { guides: guides.map((l) => shifted(l, -center[0], -center[1])) }) };
        delta = [center[0], center[1], 0];
      } else {
        const side = s.axis === "y" ? [u0, u1] : [v0, v1];
        if (side[0] < -0.0005 && side[1] > 0.0005) return showToast("Para revolucionar, o desenho precisa ficar de um lado só do eixo.", "warning");
        const along = s.axis === "y" ? (v0 + v1) / 2 : (u0 + u1) / 2;
        const center = s.axis === "y" ? [0, along] : [along, 0];
        loops = loops.map((l) => shifted(l, -center[0], -center[1]));
        params = { loops, axis: s.axis, angle: s.angle, ...(s.flip && { flip: true }), ...(guides.length && { guides: guides.map((l) => shifted(l, -center[0], -center[1])) }) };
        delta = [center[0], center[1], 0];
      }

      if (constraints.length) params.constraints = constraints;

      // Confere se o motor consegue fazer o sólido antes de sair do esboço
      try {
        await this.call("mesh", { feature: { type, params }, meshes: {} });
      } catch (e) {
        return showToast(String(e?.message || e).includes("taper") ? "Não dá para inclinar tanto este contorno." : "Não foi possível criar o sólido: confira se o contorno não se cruza.", "error");
      }
      if (this.sketch !== s || s.model !== this.model) return;

      if (editing) {
        const path = editing;
        this.closeSketch();
        this.selection = [path[0]];
        this.childPath = path.length > 1 ? path : null;
        this.keepFormulas = true;
        this.change(() => {
          const f = this.resolve(path);
          f.params = params;
          delete f.from; // o desenho editado é o do sólido: ele deixa de seguir o esboço de origem
          if (s.frame) f.rotation = s.frame.rotation;
          f.position = this.view.offsetPoint(f, delta).map(round);
        });
        this.keepFormulas = false;
        return this.refresh();
      }

      let position = this.view.offsetPoint(s.plane, delta);
      // Eixo escolhido na prévia: o sólido fica exatamente como foi mostrado
      if (type === "revolve" && s.frame) {
        ({ position } = this.revolvePlacement(s.frame, [[u0, u1], [v0, v1]], s.plane, s.onFace));
        rotation = s.frame.rotation;
      }
      const label = type === "extrude" ? "Extrusão" : "Revolução";
      const feature = {
        id: this.uid("f"), type, name: `${label} ${this.model.features.filter((f) => f.type === type).length + 1}`,
        params, position: position.map(round), rotation: rotation || s.plane.rotation, visible: true,
      };
      const onFace = s.onFace;
      if (source && !s.extrude?.to) feature.from = this.sourceOf([source]);
      this.closeSketch();
      // Esconder o esboço usado faz parte do mesmo passo, para o desfazer devolvê-lo
      const hideSource = (list) => { const used = list.find((f) => f.id === source); if (used) used.visible = false; };
      const host = onFace && this.model.features.find((f) => f.id === onFace);
      if (host && type === "extrude" && params.dir < 0) {
        // Corte: a extrusão vira um furo agrupado com a peça onde foi desenhada
        feature.hole = true;
        const group = this.groupOf([host, feature], "group");
        this.selection = [group.id];
        this.change((list) => { hideSource(list); list.splice(0, list.length, ...list.filter((f) => f.id !== host.id), group); });
      } else {
        this.selection = [feature.id];
        // A extrusão sobe do esboço: do plano do desenho até o meio do sólido
        if (type === "extrude") {
          const base = this.view.offsetPoint(s.plane, [delta[0], delta[1], 0]);
          this.view.growFrom?.(feature.id, position.map((v, i) => v - base[i]));
        }
        this.change((list) => { hideSource(list); list.push(feature); });
      }
    },

    // Linhas do histórico: os filhos de um grupo aparecem recuados e podem ser editados
    historyRows(children, path) {
      const open = this.childPath?.join("/");
      return children.map((c) => {
        const here = [...path, c.id];
        // Corpo de um componente: tem o próprio olho
        const body = this.resolve(path)?.params.op === "component";
        return `<div class="m3d-row child${open === here.join("/") ? " on" : ""}" style="margin-left:${(here.length - 1) * 12}px">
          <button type="button" class="m3d-row-name" data-child="${here.join("/")}">${this.thumbHTML(c)}${escapeHtml(c.name)}${c.hole ? " (furo)" : ""}</button>
          ${body ? `<button type="button" class="m3d-eye" data-body-eye="${here.join("/")}" title="${c.visible === false ? "Mostrar" : "Ocultar"} este corpo">${c.visible === false ? "◌" : "●"}</button>` : ""}
        </div>${c.children ? this.historyRows(c.children, here) : ""}`;
      }).join("");
    },
  });
})();
