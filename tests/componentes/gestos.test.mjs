// Gravar e repetir gestos (js/componentes/gestos.js): cada coisa que a pessoa faz vira o passo certo, e repetir provoca na página os
// mesmos eventos, na mesma ordem.
//   node tests/componentes/gestos.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { openPage } from "./pagina.mjs";

const code = readFileSync(new URL("../../js/componentes/gestos.js", import.meta.url), "utf8");

function open(html) {
  const page = openPage(), steps = [];
  const root = page.add(html);
  vm.runInContext(code, vm.createContext(page.context));
  const G = page.context.PaperGestures, $ = (id) => page.doc.getElementById(id);
  let stop = null;
  const at = (type, el, init) => page.send(el, type, { pointerId: 1, pointerType: "mouse", clientX: 120, clientY: 60, ...init });
  return {
    ...page, root, G, $, at, steps,
    record() { steps.length = 0; stop = G.record({ onStep: (step, again) => { if (again) steps.pop(); steps.push(step); } }); },
    stop() { stop(); return JSON.parse(JSON.stringify(steps)); },
    press(el, init) { at("pointerdown", el, init); at("pointerup", el, init); },
    async play(list) {
      G.begin();
      for (const step of list) { const run = G.perform(step, step.seletor ? G.find(step) : null); await page.wait(3000); assert.equal(await run, ""); }
      G.end();
    },
    listen(el, ...types) { const log = []; for (const type of types) el.addEventListener(type, (e) => log.push(e.button ? `${type}:${e.button}` : type)); return log; }
  };
}
const BOARD = '<main id="quadro"><div id="mundo"><div data-node-id="n1">Um</div></div></main>';

test("botão direito no vazio guarda o ponto da área, e repetir faz a mesma ordem de eventos", async () => {
  const p = open(BOARD);
  p.$("quadro").overflow = "hidden";
  p.record(); p.press(p.$("mundo"), { button: 2 });
  const [step] = p.stop();
  assert.deepEqual({ ...step }, { tipo: "click", seletor: "#quadro", rotulo: "", contexto: "", area: true, vazio: true, fx: 0.5, fy: 0.5, botao: 2 }, "a área que recorta, e não a que anda com o desenho");
  const log = p.listen(p.$("quadro"), "pointerdown", "mousedown", "pointerup", "mouseup", "contextmenu", "click");
  await p.play([step]);
  assert.deepEqual(log, ["pointerdown:2", "mousedown:2", "pointerup:2", "mouseup:2", "contextmenu:2"]);
});

test("clicar no setor de um menu circular vale como clicar no ícone aceso", () => {
  const p = open('<div id="menu"><div class="pdf-radial-ring"></div><button class="pdf-radial-item" data-item-id="page:formas" data-hovered="true" aria-label="Formas">x</button><button class="pdf-radial-item" data-item-id="undo" data-hovered="false">y</button></div>');
  p.record(); p.press(p.root.children[0]);
  const [step] = p.stop();
  assert.equal(step.seletor, 'button[data-item-id="page:formas"]');
  assert.equal(step.rotulo, "Formas");
});

test("elemento que já existia é ele mesmo; o que nasceu na gravação vira um ponto da área", () => {
  const p = open(BOARD);
  p.$("quadro").overflow = "hidden";
  p.record(); p.press(p.$("mundo").children[0]);
  assert.equal(p.stop()[0].seletor, '[data-node-id="n1"]');
  p.record(); p.$("mundo").innerHTML = '<div data-node-id="n2">Dois</div>'; p.$("mundo").children[0].position = "absolute"; p.press(p.$("mundo").children[0]);
  assert.equal(p.stop()[0].seletor, "#quadro");
});

test("dois cliques seguidos são um clique duplo, e repetir dispara dblclick", async () => {
  const p = open('<button id="a">A</button>');
  p.record(); p.press(p.$("a")); await p.wait(100); p.press(p.$("a")); await p.wait(900); p.press(p.$("a"));
  const list = p.stop();
  assert.deepEqual(list.map((s) => s.vezes || 1), [2, 1]);
  const log = p.listen(p.$("a"), "click", "dblclick");
  await p.play([list[0]]);
  assert.deepEqual(log, ["click", "click", "dblclick"]);
});

test("arrasto: guarda o caminho e o repete, com a captura do ponteiro", async () => {
  const p = open('<div id="area"><button id="b">B</button></div>');
  p.record();
  p.at("pointerdown", p.$("b"));
  for (let i = 1; i <= 5; i++) { await p.wait(20); p.at("pointermove", p.$("b"), { clientX: 120 + i * 10 }); }
  p.at("pointerup", p.$("b"), { clientX: 170 });
  const [step] = p.stop();
  assert.equal(step.tipo, "arrasto");
  assert.deepEqual(step.caminho.at(-1).slice(0, 2), [50, 0]);
  const xs = [];
  p.context.Element.prototype.setPointerCapture = () => { throw new Error("ponteiro que não existe"); };
  p.$("b").addEventListener("pointerdown", (e) => p.$("b").setPointerCapture(e.pointerId));
  p.$("b").addEventListener("pointermove", (e) => { if (e.buttons) xs.push(e.clientX); });
  const ends = p.listen(p.$("b"), "pointerup", "click");
  await p.play([step]);
  assert.equal(xs.at(-1), 170);
  assert.deepEqual(ends, ["pointerup"]);
  assert.throws(() => p.$("b").setPointerCapture(1), "a captura de verdade volta no fim");
});

test("texto: só o que foi digitado, sem apagar o que já havia; trocar tudo também se repete", async () => {
  const p = open('<textarea id="t"></textarea>'), t = p.$("t");
  const type = (value) => { p.send(t, "beforeinput"); t.value = value; };
  t.value = "antes "; t.focus();
  p.record(); type("antes o"); type("antes oi"); const typed = p.stop();
  assert.deepEqual(typed.map((s) => [s.tipo, s.texto, s.tudo]), [["texto", "oi", undefined]]);
  t.value = "outro texto. "; await p.play(typed);
  assert.equal(t.value, "outro texto. oi");
  p.record(); type("novo"); const whole = p.stop();
  assert.equal(whole[0].tudo, true);
  await p.play(whole);
  assert.equal(t.value, "novo");
});

test("teclas: atalhos entram, a digitação e as teclas do navegador não", async () => {
  const p = open('<textarea id="t"></textarea>');
  const key = (target, key, init) => { p.send(target, "keydown", { key, code: `Key${key.toUpperCase()}`, ...init }); p.send(target, "keyup", { key, ...init }); };
  p.record();
  key(p.body, "z", { ctrlKey: true }); key(p.body, "z", { ctrlKey: true }); key(p.$("t"), "a"); key(p.$("t"), "v", { ctrlKey: true }); key(p.body, "r", { ctrlKey: true }); key(p.body, "Shift");
  const list = p.stop();
  assert.deepEqual(list.map((s) => [s.tecla, s.vezes || 1]), [["z", 2], ["Shift", 1]]);
  assert.equal(p.G.describe(list[0]).name, "Ctrl+Z (2×)");
  const seen = [];
  p.body.addEventListener("keydown", (e) => seen.push([e.key, e.ctrlKey]));
  await p.play([{ ...list[0], seletor: "" }]);
  assert.deepEqual(seen, [["z", true], ["z", true]]);
});

test("controle deslizante: vale o valor escolhido, e não o arrasto", async () => {
  const p = open('<input id="r" type="range" aria-label="Zoom">'), r = p.$("r");
  p.record(); p.at("pointerdown", r); p.at("pointerup", r, { clientX: 180 }); r.value = "7"; p.send(r, "change");
  const list = p.stop();
  assert.deepEqual(list.map((s) => [s.tipo, s.valor]), [["valor", "7"]]);
  r.value = "1"; const log = p.listen(r, "input", "change"); await p.play(list);
  assert.equal(r.value, "7");
  assert.deepEqual(log, ["input", "change"]);
});

test("durante a repetição, o mouse da pessoa não chega à página", () => {
  const p = open('<button id="a">A</button>'), log = p.listen(p.$("a"), "pointermove", "click");
  p.G.begin(); p.at("pointermove", p.$("a")); p.send(p.$("a"), "click"); assert.deepEqual(log, []);
  p.G.setBlocked(false); p.send(p.$("a"), "click"); assert.deepEqual(log, ["click"], "com uma pergunta aberta, ela pode responder");
  p.G.end(); p.at("pointermove", p.$("a")); assert.deepEqual(log, ["click", "pointermove"]);
});

/* ---------- defeitos que já aconteceram ---------- */

test("atributo posto de passagem não identifica o botão: sem ele, o passo ainda o acha", () => {
  const p = open('<div id="arco"><div data-arc-color="green"><button data-help-title="Verde · arraste" aria-label="Verde">v</button></div><div data-arc-color="red"><button aria-label="Vermelho">r</button></div></div>');
  const green = p.root.children[0].children[0];
  p.record(); p.press(green);
  const [step] = p.stop();
  green.attrs.delete("data-help-title");
  assert.equal(p.G.find(step), green);
  assert.doesNotMatch(JSON.stringify(step), /help-title/);
});

test("várias pistas: se a primeira não vale mais, a seguinte acha o item", () => {
  const p = open('<div id="barra"><button id="dup" onclick="duplicar()" aria-label="Duplicar">d</button><button aria-label="Apagar">a</button></div>'), button = p.$("dup");
  p.record(); p.press(button);
  const [step] = p.stop();
  button.attrs.delete("id"); button.setAttribute("onclick", "outra()");
  assert.equal(p.G.find(step), button);
  button.remove();
  assert.equal(p.G.find(step), null, "e nunca outro no lugar dele");
});

test("código de algo criado durante a gravação não entra nas pistas", () => {
  const p = open('<div id="barra"></div>');
  p.record();
  p.$("barra").innerHTML = '<button onclick="pintar(\'node_my90xpiq_4mmwl1\')" aria-label="Verde">v</button><input id="nome-node_my90xpiq_4mmwl1" placeholder="Nome">';
  p.press(p.$("barra").children[0]); p.press(p.$("barra").children[1]);
  const steps = p.stop();
  assert.doesNotMatch(JSON.stringify(steps), /my90xpiq/);
  p.$("barra").innerHTML = '<button onclick="pintar(\'node_my91aaaa_1b2c3d\')" aria-label="Verde">v</button><input id="nome-node_my91aaaa_1b2c3d" placeholder="Nome">';
  assert.deepEqual(steps.map((s) => p.G.find(s)), p.$("barra").children);
});

test("alça de redimensionar: vale a alça, mesmo com o elemento noutro lugar", () => {
  const html = (id) => `<div data-node-id="${id}"><i data-resize-handle="nw" data-node-id="${id}"></i><i data-resize-handle="se" data-node-id="${id}"></i></div>`;
  const p = open(`<div id="mundo">${html("n1")}</div>`);
  p.record(); p.press(p.$("mundo").children[0].children[1]);
  const [step] = p.stop();
  p.$("mundo").innerHTML = html("n2");
  assert.equal(p.G.find(step), p.$("mundo").children[0].children[1]);
});

test("Enter num texto só vira passo quando o app o usa", async () => {
  const p = open('<textarea id="t"></textarea>'), t = p.$("t");
  const enter = async (use) => { const on = (e) => { if (use) e.preventDefault(); }; t.addEventListener("keydown", on); p.send(t, "beforeinput"); t.value = "Pão"; p.send(t, "keydown", { key: "Enter", code: "Enter" }); if (use) t.value = ""; await p.wait(5); t.removeEventListener("keydown", on); };
  p.record(); await enter(true);
  assert.deepEqual(p.stop().map((s) => s.texto || s.tecla), ["Pão", "Enter"], "o texto de antes de o app esvaziar o campo");
  t.value = ""; p.record(); await enter(false);
  assert.deepEqual(p.stop().map((s) => s.texto || s.tecla), ["Pão"]);
});

test("nome num campo de uma linha: vale como ficou, mesmo apagando letras; num texto, corrige só o trecho", async () => {
  const p = open('<div><input id="nome"><textarea id="t"></textarea></div>'), edit = (el, value) => { p.send(el, "beforeinput"); el.value = value; };
  p.$("nome").value = "Caixa 1";
  p.record(); edit(p.$("nome"), "Caixa"); edit(p.$("nome"), "Caixa grande"); const name = p.stop();
  assert.deepEqual([name[0].texto, name[0].tudo], ["Caixa grande", true]);
  p.$("t").value = "um dois tres";
  p.record(); edit(p.$("t"), "um 2 tres"); const fix = p.stop();
  assert.deepEqual([fix[0].texto, fix[0].apaga, fix[0].onde], ["2", 4, 3]);
  p.$("t").value = "um dois tres quatro"; await p.play(fix);
  assert.equal(p.$("t").value, "um 2 tres quatro");
});

test("o item é redesenhado ao ser apertado: o foco dado pelo app não se perde", async () => {
  const p = open('<div id="tela" tabindex="0"><b id="peca">R1</b></div>'), screen = p.$("tela");
  p.record(); p.press(p.$("peca")); const list = p.stop();
  screen.addEventListener("pointerdown", () => { p.$("peca").remove(); screen.focus(); p.under(screen); });
  await p.play(list);
  assert.equal(p.doc.activeElement, screen);
});

/* ---------- gravado no vazio, continua sendo no vazio ---------- */

test("um elemento posto depois no lugar não recebe o clique gravado no vazio", async () => {
  const p = open('<main id="quadro"></main>'), board = p.$("quadro");
  board.overflow = "hidden";
  p.record(); p.press(board); const list = p.stop();
  assert.equal(list[0].vazio, true);
  board.innerHTML = '<div data-node-id="n9">Novo</div>';
  const item = board.children[0], log = [];
  p.under(item); p.context.document.elementsFromPoint = () => [item, board, p.body];
  board.addEventListener("click", (e) => log.push(e.target === item ? "elemento" : "fundo"));
  await p.play(list);
  assert.deepEqual(log, ["fundo"]);
});

test("menu circular aberto do vazio: é pedido ao módulo, haja o que houver no ponto; o de um elemento, não", async () => {
  const p = open('<main id="quadro"><div data-node-id="n1">Um</div></main>'), board = p.$("quadro"), opened = [];
  board.overflow = "hidden";
  p.context.allModules = () => ["lousa"]; p.context.studioOf = () => ({ radialArea: () => board, openMainRadial: (...a) => opened.push(a) });
  const press = async (el) => { p.record(); p.press(el, { button: 2 }); const menu = p.add('<div data-open="true"><div class="pdf-radial-ring"></div></div>'); await p.wait(200); menu.remove(); return p.stop(); };
  const empty = await press(board), node = await press(board.children[0]);
  assert.equal(empty[0].circular, true);
  assert.equal(p.G.describe(empty[0]).name, "menu circular");
  assert.equal(node[0].circular, undefined);
  p.under(board.children[0]);
  await p.play(empty);
  assert.deepEqual(opened, [[120, 60, true]]);
  await p.play(node);
  assert.equal(opened.length, 1);
  // Gravado antes de existir esta marca
  const { vazio, circular, ...old } = empty[0];
  await p.play([old]);
  assert.equal(opened.length, 2);
});

test("num canvas, quem diz se o ponto está vazio é o módulo", () => {
  const p = open('<main id="quadro"><canvas id="c"></canvas></main>');
  let free = false;
  p.context.allModules = () => ["3d"]; p.context.studioOf = () => ({ radialArea: () => p.$("quadro"), isEmptyAt: () => free });
  const step = () => { p.record(); p.press(p.$("c"), { button: 2 }); return p.stop()[0].vazio; };
  assert.equal(step(), false);
  free = true;
  assert.equal(step(), true);
});

/* ---------- IDs dos elementos ---------- */

// Um módulo de mentira: elementos soltos na área, com seleção
function openBoard() {
  const p = open('<main id="quadro"></main><i></i>'), board = p.$("quadro"), map = {};
  let selected = null, serial = 0;
  board.overflow = "hidden";
  const node = (id) => board.children.find((el) => el.getAttribute("data-node-id") === id) || null;
  const elementos = { ui: "#cores", list: () => board.children.map((el) => ({ id: el.getAttribute("data-node-id"), label: "Caixa" })), at: (el) => el.closest("[data-node-id]")?.getAttribute("data-node-id") || null, node, selected: () => selected, select: (id) => { selected = id; return !!node(id); } };
  p.context.allModules = () => ["lousa"]; p.context.studioOf = () => ({ radialArea: () => board, elementos });
  p.G.useNames({ nameOf: (id) => Object.keys(map).find((n) => map[n] === id) || (map[`E${Object.keys(map).length + 1}`] = id, `E${Object.keys(map).length}`), idOf: (n) => map[n] });
  const make = () => { const el = p.context.document.createElement("div"); el.setAttribute("data-node-id", `n${++serial}`); el.position = "absolute"; board.append(el); return el; };
  return { ...p, board, map, make, sel: () => selected, pick: (id) => { selected = id; } };
}

test("o passo que cria registra o ID, e o que mexe no elemento usa esse ID", async () => {
  const p = openBoard();
  p.record(); p.press(p.board); const el = p.make(); await p.wait(500); p.press(el); const [create, move] = p.stop();
  assert.deepEqual(create.cria, [{ nome: "E1", rotulo: "Caixa" }]);
  assert.deepEqual([move.elemento, move.em], ["E1", "dom"]);
  // Nasce outro, com outro código: o mesmo passo age nele
  el.remove(); const next = p.make(); p.map.E1 = "n2";
  assert.equal(p.G.placeOf(move, p.map.E1).el, next);
  assert.equal(p.G.describe(move).name, "E1 · Caixa");
});

test("cor e tecla valem para o elemento do ID: ele é selecionado antes", async () => {
  const p = openBoard(), el = p.make(), other = p.make();
  const colors = p.add('<div id="cores"><button aria-label="Verde">v</button></div>');
  p.pick("n1");
  p.record(); p.press(colors.children[0]); await p.wait(500); p.send(p.body, "keydown", { key: "Delete", code: "Delete" });
  const [paint, erase] = p.stop();
  assert.deepEqual([paint.elemento, paint.em, erase.elemento, erase.em], ["E1", "selecao", "E1", "tecla"]);
  p.pick("n2");
  assert.equal(p.G.placeOf(paint, "n1").el, colors.children[0]);
  assert.equal(p.sel(), "n1");
  assert.ok(el && other);
});

test("sem o elemento do ID, a reserva é o que estiver no mesmo ponto; no vazio, nada", () => {
  const p = openBoard(), el = p.make();
  p.record(); p.press(el); const [step] = p.stop();
  el.remove(); const other = p.make(); p.under(other);
  assert.equal(p.G.reserveOf(step).id, "n2");
  p.under(p.board);
  assert.equal(p.G.reserveOf(step), null);
});
