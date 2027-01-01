// Os pontos notáveis (raízes e extremos) só são recalculados quando a curva ou o intervalo muda, e saem iguais aos de um
// cálculo feito do zero, cada um com a cor do desenho (a tela e a exportação usam paletas diferentes).
import assert from "node:assert/strict";
import { abrir, curva, CURVAS } from "./pagina.mjs";

const AMOSTRAS = 1200 + 1; // um ponto por coluna da tela
const m = await abrir();
assert.ok(m.primeiro.circulos.length > 3, "há raízes e extremos na tela");
assert.ok(m.primeiro.contas > 2 * (AMOSTRAS + 1440), "o primeiro desenho calcula os pontos notáveis");

/* ---- passar o mouse não recalcula ---- */
for (const x of [300, 340, 900]) {
  const desenho = m.mover(x);
  assert.ok(desenho.contas <= 2 * (AMOSTRAS + 2), `passar o mouse só amostra as curvas (${desenho.contas} contas)`);
  assert.deepEqual(desenho.circulos.slice(0, m.primeiro.circulos.length), m.primeiro.circulos);
}

/* ---- mudar a equação, o parâmetro ou o intervalo recalcula, com o mesmo resultado de abrir do zero ---- */
const semMouse = (desenho, outro) => assert.deepEqual(desenho.circulos.slice(0, outro.circulos.length), outro.circulos);
const controle = m.raiz.querySelector("#paramSec").querySelectorAll(".param")[0].querySelector('[data-role="slider"]');
controle.value = "2.5";
controle.disparar("input");
const comParametro = m.desenhar();
assert.ok(comParametro.contas > AMOSTRAS * 2 + 1440, "o parâmetro muda a curva que o usa");
assert.ok(comParametro.contas < 2 * (AMOSTRAS + 1440) + 1000, "e só ela é recalculada");
semMouse(comParametro, (await abrir(CURVAS, 2.5)).primeiro);

const campo = m.raiz.querySelectorAll(".eq-row")[1].querySelector('[data-act="text"]');
campo.value = "cos(x)";
campo.disparar("input");
semMouse(m.desenhar(), (await abrir([CURVAS[0], curva("cos(x)", "#f472b6")], 2.5)).primeiro);

/* ---- a exportação usa a paleta dela e não troca as cores da tela ---- */
const svg = async (app, paleta) => {
  app.raiz.querySelector("#exportBtn").onclick();
  app.desenhar();
  app.raiz.querySelector("#expPalette").disparar("change", { target: { value: paleta } });
  app.raiz.querySelectorAll("#expFormatSeg button")[0].onclick();
  app.desenhar();
  app.baixado = null;
  await app.raiz.querySelector("#exportConfirm").onclick();
  return app.baixado ? app.baixado.text() : null;
};
const e = await abrir();
const original = await svg(e, "original");
assert.ok(original?.includes("<circle") || original?.includes("<path"), "o SVG foi gerado");
const okabe = await svg(e, "okabe");
assert.notEqual(okabe, original);
assert.equal(okabe, await svg(await abrir(), "okabe"), "igual ao de quem nunca desenhou com outra paleta");
assert.equal(await svg(e, "original"), original);
assert.deepEqual(e.mover(300).circulos.slice(0, e.primeiro.circulos.length), e.primeiro.circulos, "a tela mantém as cores das curvas");

console.log("notáveis: ok");
