// No 3D o botão direito não abre o menu do navegador, nem quando um menu do app surge sob o cursor antes do "contextmenu"
// (no Windows ele vem depois de soltar o botão). Em campo de texto o menu do navegador continua.
// node tests/model3d/botao-direito.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Um elemento: diz só o que a página pergunta dele
const elemento = ({ campo = false, fora = false } = {}) => ({ isContentEditable: false, closest: (s) => ((campo && s.includes("textarea")) || (fora && s.includes("#app-header")) ? {} : null) });

function pagina(aba = "model3d") {
  const ouvintes = { window: [], document: [] };
  const alvo = (nome) => ({ addEventListener: (type, fn, capture) => ouvintes[nome].push({ type, fn, capture: capture === true || !!capture?.capture }) });
  const window = { ...alvo("window"), Model3DStudio: {} }, document = { ...alvo("document"), getElementById: () => null };
  const context = { window, document, APP: { activeTab: aba } };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL("../../js/modulos/model3d/studio-events.js", import.meta.url), "utf8"), context);
  // Na captura da janela: nada no meio do caminho consegue segurar o evento antes
  const mandar = (type, target, extra) => {
    let barrado = false;
    for (const o of ouvintes.window.filter((o) => o.type === type && o.capture)) o.fn({ type, target, preventDefault() { barrado = true; }, ...extra });
    return barrado;
  };
  return { apertar: (target, button = 2) => mandar("pointerdown", target, { button }), menu: (target) => mandar("contextmenu", target) };
}

test("o menu do navegador não abre sobre o que surgiu sob o cursor depois do botão direito na cena", () => {
  const p = pagina(), cena = elemento();
  for (const surgiu of [elemento(), elemento({ campo: true }), elemento({ fora: true })]) {
    p.apertar(cena);
    assert.equal(p.menu(surgiu), true);
  }
});

test("em campo de texto o menu do navegador continua", () => {
  const p = pagina(), campo = elemento({ campo: true });
  p.apertar(campo);
  assert.equal(p.menu(campo), false);
  assert.equal(p.menu(campo), false, "também pela tecla de menu do teclado");
});

test("sem botão apertado, vale o lugar: no estúdio barra, no cabeçalho do app não", () => {
  const p = pagina();
  assert.equal(p.menu(elemento()), true);
  assert.equal(p.menu(elemento({ fora: true })), false);
});

test("em outra aba o 3D não mexe no botão direito", () => {
  const p = pagina("lousa");
  p.apertar(elemento());
  assert.equal(p.menu(elemento()), false);
});
