// Uma curva 2D pode usar y como parâmetro. Nas superfícies 3D, y é a coordenada: o parâmetro não pode tomar o lugar dela.
import assert from "node:assert/strict";
import { abrir, curva } from "./pagina.mjs";

const plana = curva("x + y", "#818cf8"), superficie = curva("sin(x)*cos(y)", "#f472b6");
const comY = { params: { y: { value: 3, min: -5, max: 5, dir: 1 } }, exprs3d: [superficie] };

/* ---- a superfície não muda por causa do parâmetro ---- */
const tracos3d = async (mais) => {
  const m = await abrir([plana], 1, { ...mais, mode: "3d" });
  return m.tela.getContext().tracos;
};
const semY = await tracos3d({ params: {}, exprs3d: [superficie] });
assert.ok(semY.length > 100, "a superfície foi desenhada");
assert.deepEqual(await tracos3d(comY), semY, "o parâmetro y não entra na superfície");

/* ---- na curva 2D o parâmetro y continua valendo ---- */
const raiz = async (y) => (await abrir([plana], 1, { params: { y: { value: y, min: -5, max: 5, dir: 1 } } })).primeiro.circulos;
assert.notDeepEqual(await raiz(3), await raiz(1), "a raiz de x + y acompanha o parâmetro");

console.log("parâmetro y: ok");
