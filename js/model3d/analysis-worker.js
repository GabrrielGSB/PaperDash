// Análises demoradas fora da tela: espessura, alcance da ferramenta e curvatura.
import { access, curvature, refined, thickness, treeOf } from "./mesh-analysis.js";

self.onmessage = ({ data: { op, mesh, wanted, dirs, radius } }) => {
  let last = 0;
  const step = (v) => { const now = Date.now(); if (now - last > 120) { last = now; self.postMessage({ progress: v }); } };
  try {
    const fine = op === "curvature" ? mesh : refined(mesh, wanted), out = { p: Float32Array.from(fine.p), n: Float32Array.from(fine.n), t: fine.t };
    if (op === "curvature") Object.assign(out, curvature(mesh));
    else if (op === "thickness") Object.assign(out, thickness(fine, treeOf(mesh.p, mesh.t), step));
    else out.values = access(fine, treeOf(mesh.p, mesh.t), dirs, radius, step);
    self.postMessage({ result: out });
  } catch (e) { self.postMessage({ error: e.message }); }
};
