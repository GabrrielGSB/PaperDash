// Contas de inspeção sobre o sólido exato: distância entre duas peças e momentos de inércia. Usado pelo kernel-worker.

// Segundos momentos de uma malha fechada: { volume, center, matrix: [Ixx, Iyy, Izz, Ixy, Ixz, Iyz] no centro de massa }
export function meshInertia(p, t) {
  let v6 = 0;
  const first = [0, 0, 0], second = [0, 0, 0, 0, 0, 0], pairs = [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2]], o = [p[0], p[1], p[2]];
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((x) => p[t[i + k] * 3 + x] - o[x]));
    const d = a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    v6 += d;
    const s = [0, 1, 2].map((x) => a[x] + b[x] + c[x]);
    for (let x = 0; x < 3; x++) first[x] += d * s[x];
    pairs.forEach(([x, y], k) => { second[k] += d * (s[x] * s[y] + a[x] * a[y] + b[x] * b[y] + c[x] * c[y]); });
  }
  const volume = v6 / 6, g = first.map((f) => f / 24 / volume), m = second.map((s, k) => s / 120 - volume * g[pairs[k][0]] * g[pairs[k][1]]);
  const sign = volume < 0 ? -1 : 1;
  return { volume: volume * sign, center: g.map((x, k) => x + o[k]), matrix: [m[1] + m[2], m[0] + m[2], m[0] + m[1], -m[3], -m[4], -m[5]].map((x) => x * sign) };
}

export function createInspect(rc) {
  return {
    inertia(shape) {
      const oc = rc.getOC(), props = new oc.GProp_GProps();
      oc.BRepGProp.VolumeProperties(shape.wrapped, props, false, false, false);
      const c = props.CentreOfMass(), center = [c.X(), c.Y(), c.Z()], volume = props.Mass(), sign = volume < 0 ? -1 : 1;
      // A matriz não vem pronta: sai do momento em torno de seis eixos
      const about = (d) => { const axis = rc.makeAx1(center, d), v = props.MomentOfInertia(axis) * sign; axis.delete(); return v; };
      const [x, y, z] = [about([1, 0, 0]), about([0, 1, 0]), about([0, 0, 1])];
      const out = { volume: volume * sign, center, matrix: [x, y, z, about([1, 1, 0]) - (x + y) / 2, about([1, 0, 1]) - (x + z) / 2, about([0, 1, 1]) - (y + z) / 2] };
      c.delete(); props.delete();
      return out;
    },
    // Menor distância e os dois pontos dela
    distance(a, b) {
      const oc = rc.getOC(), tool = new oc.BRepExtrema_DistShapeShape();
      tool.LoadS1(a.wrapped);
      tool.LoadS2(b.wrapped);
      tool.Perform();
      if (!tool.IsDone() || !tool.NbSolution()) { tool.delete(); throw new Error("não foi possível medir"); }
      const read = (p) => { const out = [p.X(), p.Y(), p.Z()]; p.delete(); return out; };
      const out = { distance: tool.Value(), a: read(tool.PointOnShape1(1)), b: read(tool.PointOnShape2(1)) };
      tool.delete();
      return out;
    },
  };
}
