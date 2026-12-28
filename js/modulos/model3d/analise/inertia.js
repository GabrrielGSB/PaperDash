// Soma de inércias de várias peças, momentos principais e direções. Sem tela.
const RAD = Math.PI / 180;
// Rotação "XYZ" do three.js, em linhas
export const rotationOf = ([x, y, z]) => {
  const [a, b, c, d, e, f] = [Math.cos(x * RAD), Math.sin(x * RAD), Math.cos(y * RAD), Math.sin(y * RAD), Math.cos(z * RAD), Math.sin(z * RAD)];
  return [[c * e, -c * f, d], [a * f + b * e * d, a * e - b * f * d, -b * c], [b * f - a * e * d, b * e + a * f * d, a * c]];
};
export const times = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
export const toLocalDirection = (rotation, d) => { const m = rotationOf(rotation); return [0, 1, 2].map((k) => m[0][k] * d[0] + m[1][k] * d[1] + m[2][k] * d[2]); };
const full = ([xx, yy, zz, xy, xz, yz]) => [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
const flat = (m) => [m[0][0], m[1][1], m[2][2], m[0][1], m[0][2], m[1][2]];
const mul = (a, b) => a.map((r) => [0, 1, 2].map((j) => r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]));
const turned = (r, m) => mul(mul(r, m), [0, 1, 2].map((i) => r.map((row) => row[i])));
// Massa m a uma distância d do eixo (Steiner)
const shift = (m, mass, d, sign = 1) => { const s = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; return m.map((r, i) => r.map((v, j) => v + sign * mass * ((i === j ? s : 0) - d[i] * d[j]))); };

// Autovalores e autovetores de uma matriz simétrica 3×3 (Jacobi), do menor para o maior
export function principal(matrix) {
  const a = matrix.map((r) => [...r]), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], size = Math.max(...a.flat().map(Math.abs)) || 1;
  for (let sweep = 0; sweep < 50; sweep++) {
    const [p, q] = [[0, 1], [0, 2], [1, 2]].reduce((s, x) => (Math.abs(a[x[0]][x[1]]) > Math.abs(a[s[0]][s[1]]) ? x : s));
    if (Math.abs(a[p][q]) < size * 1e-14) break;
    const t0 = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  return [0, 1, 2].map((i) => ({ value: a[i][i], axis: v.map((r) => r[i]) })).sort((x, y) => x.value - y.value);
}

// parts: [{ volume, center, matrix, density (g/mm³), position, rotation }]
export function combineInertia(parts) {
  let mass = 0, volume = 0, origin = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const center = [0, 0, 0];
  for (const p of parts) {
    const r = rotationOf(p.rotation), c = times(r, p.center).map((v, k) => v + p.position[k]), m = p.volume * p.density;
    mass += m;
    volume += p.volume;
    c.forEach((v, k) => { center[k] += v * m; });
    const own = shift(turned(r, full(p.matrix)).map((row) => row.map((v) => v * p.density)), m, c);
    origin = origin.map((row, i) => row.map((v, j) => v + own[i][j]));
  }
  center.forEach((v, k) => { center[k] = v / (mass || 1); });
  const at = shift(origin, mass, center, -1), main = principal(at);
  return { mass, volume, center, matrix: flat(at), origin: flat(origin), principal: main.map((m) => m.value), axes: main.map((m) => m.axis) };
}
