// Geometria de construção (planos, eixos e pontos): não vira peça, serve de apoio para desenhar, cortar,
// revolucionar e medir. Completa o window.Model3DStudio e registra as operações na caixa de solids.js.
(() => {
  const studio = window.Model3DStudio;
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  // Gira `v` em volta de `axis` (fórmula de Rodrigues)
  const turn = (v, axis, degrees) => {
    const a = unit(axis), t = (degrees * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t);
    return add(add(v.map((x) => x * c), cross(a, v), s), a, dot(a, v) * (1 - c));
  };

  const ICONS = {
    construct: "M3 17l9-12 9 12zM12 5v16M3 17h18",
    cplane: "M3 15l6-7h12l-6 7z",
    caxis: "M5 19L19 5M4 14v6h6M14 4h6v6",
    cpoint: "M12 8a4 4 0 1 0 .01 0M12 2v3M12 19v3M2 12h3M19 12h3",
  };
  const ORIGIN = { xy: [0, 0, 1], xz: [0, 1, 0], yz: [1, 0, 0] };
  const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

  // Onde a geometria de construção fica, a partir de como foi definida
  const planeNormal = (params) => unit(turn(params.from, params.hinge.dir, params.angle));

  /* ---------- o que foi clicado ---------- */
  // Círculo que passa por três pontos no espaço
  const circle3 = (a, b, c) => {
    const u = sub(a, c), v = sub(b, c);
    const den = 2 * (dot(u, u) * dot(v, v) - dot(u, v) ** 2);
    if (Math.abs(den) < 1e-9) return null;
    const s = (dot(v, v) * (dot(u, u) - dot(u, v))) / den, t = (dot(u, u) * (dot(v, v) - dot(u, v))) / den;
    return { center: add(add(c, u, s), v, t), normal: unit(cross(u, v)) };
  };
  // Aresta: reta (meio e direção) ou circular (centro e eixo)
  const edgeShape = (points) => {
    const list = points.map((p) => p.toArray());
    const a = list[0], b = list.at(-1);
    const chord = unit(sub(list[Math.floor(list.length / 2)], a));
    const straight = list.every((p) => Math.hypot(...cross(sub(p, a), chord)) < 0.02);
    if (straight) return { line: { point: a.map((v, i) => (v + b[i]) / 2), dir: unit(sub(b, a)) } };
    const n = list.length;
    const circle = circle3(list[0], list[Math.floor(n / 3)], list[Math.floor((2 * n) / 3)]);
    return { circle, middle: list[Math.floor(n / 2)] };
  };
  // Face cilíndrica: o eixo, pelas direções dos triângulos. Null: não é um cilindro
  const cylinderOf = (points) => {
    const list = points.map((p) => p.toArray());
    const tris = [];
    for (let i = 0; i + 2 < list.length; i += 3) {
      const n = cross(sub(list[i + 1], list[i]), sub(list[i + 2], list[i]));
      if (Math.hypot(...n) > 1e-9) tris.push({ n: unit(n), p: list[i].map((v, k) => (v + list[i + 1][k] + list[i + 2][k]) / 3) });
    }
    if (!tris.length) return null;
    const far = tris.reduce((best, t) => (Math.hypot(...cross(tris[0].n, t.n)) > Math.hypot(...cross(tris[0].n, best.n)) ? t : best), tris[0]);
    if (Math.hypot(...cross(tris[0].n, far.n)) < 0.2) return null;
    const axis = unit(cross(tris[0].n, far.n));
    if (tris.some((t) => Math.abs(dot(t.n, axis)) > 0.05)) return null;
    // No plano atravessado ao eixo, as normais se cruzam no centro (mínimos quadrados)
    const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(axis, u);
    let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0, along = 0;
    for (const { n, p } of tris) {
      const [mx, my] = unit([dot(n, u), dot(n, v), 0]);
      const px = dot(p, u), py = dot(p, v);
      const m11 = 1 - mx * mx, m12 = -mx * my, m22 = 1 - my * my;
      a11 += m11; a12 += m12; a22 += m22;
      b1 += m11 * px + m12 * py;
      b2 += m12 * px + m22 * py;
      along += dot(p, axis) / tris.length;
    }
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-9) return null;
    const x = (b1 * a22 - b2 * a12) / det, y = (a11 * b2 - a12 * b1) / det;
    return { point: add(add(u.map((c) => c * x), v, y), axis, along), dir: axis };
  };

  Object.assign(studio.SOLID_ICONS, ICONS);

  Object.assign(studio, {
    CONSTRUCTION: ["plane", "axis", "point"],
    // Esboços e geometria de construção não são peças: ficam fora de exportação, massa, agrupamentos…
    isFlat(f) { return !!f && ["sketch", "plane", "axis", "point"].includes(f.type); },

    // Posição e rotação guardadas a partir da definição (ao criar e ao mudar uma medida)
    placeConstruction({ type, params, position, rotation }) {
      if (type === "plane" && params.base) {
        const normal = sub(this.view.offsetPoint(params.base, [0, 0, 1]), this.view.offsetPoint(params.base, [0, 0, 0]));
        return { position: add(params.base.position, unit(normal), params.offset || 0).map(round), rotation: params.base.rotation };
      }
      if (type === "plane" && params.hinge) return { position: params.hinge.point.map(round), rotation: this.view.rotationFor(planeNormal(params), params.hinge.dir) };
      return { position, rotation };
    },

    // Submenu com os três tipos; `found` é o elemento clicado, que já entra escolhido
    openConstructMenu(x, y, found, back) {
      const items = [["cplane", "Plano de construção", ICONS.cplane], ["caxis", "Eixo de construção", ICONS.caxis], ["cpoint", "Ponto de construção", ICONS.cpoint]];
      this.openRadial(x, y, items, (kind) => {
        this.startOperation(kind, {});
        if (found) this.operationPick(found.id, { element: () => found });
      }, undefined, false, undefined, back && { back });
    },

    // Ponto que o clique indica: um ponto de construção, um vértice, o meio de uma aresta ou o centro
    pickedPoint(id, found) {
      const f = id && this.model.features.find((i) => i.id === id);
      if (f?.type === "point") return f.position;
      if (!found) return null;
      if (found.kind === "edge") {
        const shape = edgeShape(found.ref.points);
        return (shape.line ? shape.line.point : shape.circle?.center)?.map(round) || null;
      }
      return (found.kind === "vertex" ? found.ref.point.toArray() : found.point).map(round);
    },

    // Plano (ponto e normal no mundo) do que foi clicado: um plano de construção ou uma face plana
    pickedPlane(id, hit) {
      const f = id && this.model.features.find((i) => i.id === id);
      if (f?.type === "plane") return { position: f.position, rotation: f.rotation };
      const found = hit?.element?.();
      if (!found || found.kind !== "face" || !found.ref.dir) return null;
      return { position: found.point.map(round), rotation: this.view.rotationFor(found.normal) };
    },

    sketchOnPlane(id) {
      const f = this.model.features.find((i) => i.id === id);
      if (f?.type !== "plane") return;
      this.openSketch({ plane: { position: f.position, rotation: f.rotation }, loops: [], h: 10, onFace: null, edit: null });
    },

    // Prévia da construção enquanto se escolhe
    previewConstruction(o) {
      const feature = this.operationFeature(o);
      if (feature.wait) return this.view.setConstruction("__preview", null);
      this.view.setConstruction("__preview", feature.type, feature.params.size);
      this.view.place({ ...feature, id: "__preview", visible: true }, true);
    },

    applyConstruction(o) {
      const built = this.operationFeature(o);
      if (built.wait) return showToast(`${built.wait}.`, "info");
      const label = { plane: "Plano", axis: "Eixo", point: "Ponto" }[built.type];
      let n = 1;
      while (this.model.features.some((f) => f.name === `${label} ${n}`)) n++;
      const feature = { id: this.uid("f"), name: `${label} ${n}`, visible: true, ...built };
      this.cancelOperation();
      this.selection = [feature.id];
      this.change((list) => list.push(feature));
    },
  });

  const common = {
    preview(o) { this.previewConstruction(o); },
    apply(o) { this.applyConstruction(o); },
    stop() { this.view.setConstruction("__preview", null); },
    check: () => true,
    target: () => null,
  };

  Object.assign(studio.SOLID_OPS, {
    cplane: {
      ...common,
      label: "Plano de construção",
      defaults: { method: "offset", offset: 10, angle: 45, base: "" },
      choices: [["method", "offset", "Deslocado", "Paralelo a uma face, a um plano ou aos planos da origem"], ["method", "angle", "Em ângulo", "Girado em volta de uma aresta reta"], ["method", "points", "3 pontos", "Que passa por três pontos"],
        ["base", "xy", "XY", "A partir do plano XY"], ["base", "xz", "XZ", "A partir do plano XZ"], ["base", "yz", "YZ", "A partir do plano YZ"]],
      fields: [["offset", "Distância", "mm"], ["angle", "Ângulo", "°"]],
      shows: (o, key) => (key === "method" ? true : key === "angle" ? o.values.method === "angle" : o.values.method === "offset"),
      chosen: (o) => (o.values.method === "offset" ? (o.values.base ? `plano ${o.values.base.toUpperCase()}` : o.ref ? "referência escolhida" : "clique numa face")
        : o.values.method === "angle" ? (o.hinge ? "aresta escolhida" : "clique numa aresta reta") : `${o.points?.length || 0}/3 pontos`),
      onPick(o, id, hit) {
        const found = hit?.element?.();
        if (o.values.method === "offset") {
          const ref = this.pickedPlane(id, hit);
          if (!ref) return showToast("Clique numa face plana ou num plano.", "info");
          o.ref = ref;
          o.values.base = "";
        } else if (o.values.method === "angle") {
          const axis = id && this.model.features.find((f) => f.id === id);
          let hinge = null;
          if (axis?.type === "axis") hinge = { point: axis.position, dir: unit(sub(this.view.offsetPoint(axis, [0, 0, 1]), axis.position)) };
          else if (found?.kind === "edge") hinge = edgeShape(found.ref.points).line;
          if (!hinge) return showToast("Clique numa aresta reta ou num eixo.", "info");
          o.hinge = { point: hinge.point.map(round), dir: hinge.dir.map(round) };
          // O ângulo zero é o da face em que a aresta foi clicada
          const n = found?.normal || (Math.abs(o.hinge.dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
          o.from = unit(add(n, o.hinge.dir, -dot(n, o.hinge.dir))).map(round);
        } else {
          const point = this.pickedPoint(id, found);
          if (!point) return;
          o.points = [...(o.points || []), point].slice(-3);
        }
        return true;
      },
      build(o) {
        const v = o.values, size = 40;
        let params, at = { position: [0, 0, 0], rotation: [0, 0, 0] };
        if (v.method === "offset") {
          const base = v.base ? { position: [0, 0, 0], rotation: this.view.rotationFor(ORIGIN[v.base]) } : o.ref;
          if (!base) return { wait: "Escolha uma face, um plano ou XY, XZ, YZ" };
          params = { size, base: clone(base), offset: v.offset };
        } else if (v.method === "angle") {
          if (!o.hinge) return { wait: "Escolha a aresta em volta da qual o plano gira" };
          params = { size, hinge: o.hinge, from: o.from, angle: v.angle };
        } else {
          if ((o.points?.length || 0) < 3) return { wait: "Escolha três pontos" };
          const [a, b, c] = o.points;
          const normal = cross(sub(b, a), sub(c, a));
          if (Math.hypot(...normal) < 1e-6) return { wait: "Os três pontos estão alinhados: escolha outro" };
          params = { size };
          at = { position: a.map((x, i) => round((x + b[i] + c[i]) / 3)), rotation: this.view.rotationFor(unit(normal)) };
        }
        return { type: "plane", params, ...this.placeConstruction({ type: "plane", params, ...at }) };
      },
      hint: "Deslocado: clique numa face · Em ângulo: numa aresta · 3 pontos: em vértices ou meios de aresta · Enter cria",
    },

    caxis: {
      ...common,
      label: "Eixo de construção",
      defaults: { origin: "" },
      choices: [["origin", "x", "X", "Sobre o eixo X"], ["origin", "y", "Y", "Sobre o eixo Y"], ["origin", "z", "Z", "Sobre o eixo Z"]],
      chosen: (o) => (o.values.origin ? `eixo ${o.values.origin.toUpperCase()}` : o.line ? "definido" : o.points?.length ? "falta um ponto" : "clique num elemento"),
      onPick(o, id, hit) {
        const found = hit?.element?.();
        const f = id && this.model.features.find((i) => i.id === id);
        let line = null;
        if (f?.type === "point" || found?.kind === "vertex") {
          o.points = [...(o.points || []), this.pickedPoint(id, found)].slice(-2);
          if (o.points.length === 2 && Math.hypot(...sub(o.points[1], o.points[0])) > 1e-6) {
            const [a, b] = o.points;
            line = { point: a.map((v, i) => (v + b[i]) / 2), dir: unit(sub(b, a)) };
          }
        } else if (found?.kind === "edge") {
          const shape = edgeShape(found.ref.points);
          line = shape.line || (shape.circle && { point: shape.circle.center, dir: shape.circle.normal });
          o.points = [];
        } else if (found?.kind === "face") {
          line = cylinderOf(found.ref.face) || { point: found.point, dir: unit(found.normal) };
          o.points = [];
        } else return true;
        o.line = line && { point: line.point.map(round), dir: line.dir.map(round) };
        o.values.origin = "";
        return true;
      },
      build(o) {
        const line = o.values.origin ? { point: [0, 0, 0], dir: AXES[o.values.origin] } : o.line;
        if (!line) return { wait: "Clique numa aresta, numa face ou em dois vértices" };
        return { type: "axis", params: { size: 60 }, position: line.point, rotation: this.view.rotationFor(line.dir) };
      },
      hint: "Aresta: ao longo dela (ou o centro de um círculo) · face redonda: o eixo · face plana: a normal · 2 vértices · Enter cria",
    },

    cpoint: {
      ...common,
      label: "Ponto de construção",
      defaults: { x: 0, y: 0, z: 0 },
      fields: [["x", "X", "mm"], ["y", "Y", "mm"], ["z", "Z", "mm"]],
      chosen: () => "",
      onPick(o, id, hit) {
        const point = this.pickedPoint(id, hit?.element?.());
        if (!point) return true;
        [o.values.x, o.values.y, o.values.z] = point;
        this.syncOperationInputs();
        return true;
      },
      build(o) {
        return { type: "point", params: {}, position: [o.values.x, o.values.y, o.values.z], rotation: [0, 0, 0] };
      },
      hint: "Clique num vértice, numa aresta (meio ou centro) ou numa face (centro), ou digite X, Y e Z · Enter cria",
    },
  });
})();
