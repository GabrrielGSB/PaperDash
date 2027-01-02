// O menu de contexto circular dos gerenciadores de arquivos: abrir, escolher, fechar, apertar e segurar, e o teclado.
//   node tests/componentes/menu-contexto.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirPagina, plain } from "./menu-pagina.mjs";

const mau = '<img src="x" onerror="alert(1)">';
const nomes = (p) => p.botoes().map((b) => b.getAttribute("aria-label"));

/* ---------- abrir ---------- */

test("sobre um item, abre no centro do desenho dele, com o desenho, o nome e as opções na ordem", () => {
  const p = abrirPagina();
  assert.equal(p.abrir(), true);
  assert.deepEqual([p.centro(), nomes(p)], [{ x: 400, y: 280 }, ["Abrir", "Renomear", "Excluir"]]);
  assert.equal(p.menu().querySelector(".pd-ctx-hub-name").textContent, "Artigo.pdf");
  assert.ok(p.menu().querySelector('.pd-ctx-hub-icon [data-desenho="a"]'));
  assert.equal(p.menu().getAttribute("aria-label"), "Ações de Artigo.pdf");
  assert.ok(p.botoes()[2].classList.contains("is-danger"), "Excluir é vermelho sem ninguém pedir");
});

test("na área vazia, abre no ponto do clique com o nome da pasta atual", () => {
  const p = abrirPagina();
  p.M.abrir({ ...p.M.em(null, { x: 700, y: 500 }, p.caminho), itens: p.itens("Nova pasta"), grade: p.grade });
  assert.deepEqual([p.centro(), p.menu().querySelector(".pd-ctx-hub-name").textContent], [{ x: 700, y: 500 }, "Aulas"]);
});

test("perto da borda, anda só o bastante para caber", () => {
  for (const [x, y, quer] of [[5, 5, { x: 120, y: 120 }], [1195, 795, { x: 1080, y: 680 }], [600, 400, { x: 600, y: 400 }]]) {
    const p = abrirPagina();
    p.M.abrir({ centro: { x, y }, miolo: { nome: "x" }, itens: p.itens() });
    assert.deepEqual(p.centro(), quer);
  }
});

test("um menu por vez, sem opções não abre, e o fechado sai da página", () => {
  const p = abrirPagina();
  p.abrir();
  p.abrir(p.itens("Abrir"));
  assert.equal(p.$$("#pd-ctx-menu").length, 1);
  p.M.fechar();
  p.passar(200);
  assert.equal(p.$$("#pd-ctx-menu").length, 0);
  assert.deepEqual([p.abrir([]), p.abrir([{ sep: true }]), p.M.aberto()], [false, false, false]);
});

test("nomes com código são só texto, no miolo, na opção e na legenda", () => {
  const p = abrirPagina();
  p.a.querySelector(".md-studio-ex-label").textContent = mau;
  p.abrir([{ rotulo: mau, curto: mau, atalho: mau, aoEscolher() {} }]);
  p.botoes()[0].focus();
  assert.equal(p.$$("img").length, 0);
  assert.ok(p.menu().querySelector(".pdf-radial-caption").textContent.includes(mau));
});

/* ---------- escolher e fechar com o mouse ---------- */

test("cada opção executa a dela, uma vez, com o menu já fechado", () => {
  for (let i = 0; i < 3; i++) {
    const p = abrirPagina(), estados = [];
    p.abrir(p.itens().map((it) => ({ ...it, aoEscolher: () => { estados.push(p.M.aberto()); it.aoEscolher(); } })));
    p.clicar(i);
    assert.deepEqual([p.feitos, estados], [[["Abrir", "Renomear", "Excluir"][i]], [false]]);
  }
});

test("apontar o setor acende a opção e mostra o nome inteiro com o atalho", () => {
  const p = abrirPagina();
  p.abrir();
  p.mandar(p.menu(), "pointermove", p.ponto(1, 60));
  assert.deepEqual(p.botoes().map((b) => b.getAttribute("data-hovered")), ["false", "true", "false"]);
  assert.equal(p.menu().querySelector(".pdf-radial-caption").textContent, "RenomearF2");
});

test("clicar no miolo, fora, rolar a grade ou mudar o tamanho da tela fecha sem executar", () => {
  const jeitos = { miolo: (p) => p.mandar(p.menu(), "click", { clientX: 400, clientY: 280 }), fora: (p) => p.mandar(p.b, "pointerdown", { clientX: 550, clientY: 300 }), rolar: (p) => p.mandar(p.grade, "scroll"), tamanho: (p) => p.mandar(null, "resize") };
  for (const [nome, fazer] of Object.entries(jeitos)) {
    const p = abrirPagina();
    let fechou = 0;
    p.abrir(p.itens(), { aoFechar: () => { fechou++; } });
    fazer(p);
    assert.deepEqual([p.M.aberto(), p.feitos, fechou], [false, [], 1], nome);
  }
  const p = abrirPagina();
  p.abrir();
  p.mandar(p.caminho, "scroll");
  assert.equal(p.M.aberto(), true, "rolar outra coisa não fecha");
});

test("afastar o mouse fecha, mas só depois de ele ter chegado perto", () => {
  const p = abrirPagina();
  p.mandar(p.a, "pointermove", { clientX: 400, clientY: 300 });
  p.abrir();
  p.mandar(p.a, "pointermove", { clientX: 400, clientY: 415 });
  assert.equal(p.M.aberto(), true);
  p.mandar(p.a, "pointermove", { clientX: 400, clientY: 425 });
  assert.equal(p.M.aberto(), false);
  const longe = abrirPagina();
  longe.mandar(null, "pointermove", { clientX: 900, clientY: 700 });
  longe.abrir();
  longe.mandar(null, "pointermove", { clientX: 880, clientY: 700 });
  assert.equal(longe.M.aberto(), true);
});

test("com uma opção só, o lado de baixo não a executa; desativada não executa nem fecha", () => {
  const p = abrirPagina();
  p.abrir(p.itens("Abrir"));
  p.mandar(p.menu(), "click", p.ponto(0, -78));
  assert.deepEqual(p.feitos, []);
  p.abrir(p.itens("Abrir", "Renomear").map((it, i) => ({ ...it, desativado: !i })));
  p.mandar(p.botoes()[0], "click", p.ponto(0));
  assert.deepEqual([p.feitos, p.M.aberto()], [[], true]);
});

test("uma opção que abre outro menu: o segundo clique de um clique duplo não escolhe no novo", () => {
  const p = abrirPagina();
  p.abrir([{ rotulo: "Mover", aoEscolher: () => p.abrir(p.itens("Raiz", "Pasta")) }]);
  p.clicar(0);
  p.clicar(0, { detail: 2 });
  assert.deepEqual([p.feitos, nomes(p)], [[], ["Raiz", "Pasta"]]);
});

/* ---------- apertar e segurar ---------- */

const dedo = (x, y, extra) => ({ clientX: x, clientY: y, pointerType: "touch", ...extra });
function comSegurar() {
  const p = abrirPagina(), abertos = [];
  p.M.segurar(p.grade, { alvoDe: (e) => e.target.closest(".md-studio-ex-tile"), aoCompletar: (x, y, tile) => { abertos.push(tile?.dataset.key || null); p.M.abrir({ ...p.M.em(tile, { x, y }, p.caminho), itens: p.itens(), grade: p.grade }); } });
  const apertar = (x = 400, y = 300, extra, alvo = p.a) => p.mandar(alvo, "pointerdown", dedo(x, y, extra)), mover = (x, y, extra) => p.mandar(p.a, "pointermove", dedo(x, y, extra)), soltar = (x, y, extra) => p.mandar(p.a, "pointerup", dedo(x, y, extra));
  return { ...p, abertos, apertar, mover, soltar };
}

test("com o dedo ou a caneta, o círculo enche em um segundo e só então o menu abre; com o mouse, nunca", () => {
  for (const pointerType of ["touch", "pen", "mouse"]) {
    const p = comSegurar();
    p.apertar(400, 300, { pointerType });
    p.passar(900);
    assert.deepEqual([p.M.aberto(), p.$$(".pd-press-ring").length], [false, pointerType === "mouse" ? 0 : 1], pointerType);
    p.passar(400);
    assert.deepEqual([p.abertos, p.$$(".pd-press-ring").length], [pointerType === "mouse" ? [] : ["a"], 0], pointerType);
  }
});

test("soltar antes, mover, rolar ou pôr outro dedo cancela, e o próximo toque funciona", () => {
  const jeitos = {
    soltar: (p) => p.soltar(400, 300), mover: (p) => p.mover(412, 300), rolar: (p) => p.mandar(p.grade, "scroll"),
    "outro dedo": (p) => p.apertar(550, 300, { pointerId: 2 }, p.b)
  };
  for (const [nome, fazer] of Object.entries(jeitos)) {
    const p = comSegurar();
    p.apertar();
    p.passar(500);
    fazer(p);
    p.passar(2000);
    assert.deepEqual([p.abertos, p.$$(".pd-press-ring").length, p.a.classList.contains("pd-ctx-pressing")], [[], 0, false], nome);
    for (const pointerId of [1, 2]) p.soltar(400, 300, { pointerId });
    p.apertar(400, 300, { pointerId: 3 });
    p.passar(1300);
    assert.deepEqual(p.abertos, ["a"], `${nome}: depois`);
  }
});

test("num campo de nome, segurar não abre o menu", () => {
  const p = comSegurar();
  p.apertar(550, 340, {}, p.$("input"));
  p.passar(1500);
  assert.deepEqual(p.abertos, []);
});

test("soltar sem mover, ou tremendo um pouco, não executa nada, em qualquer ponto do item", () => {
  for (let x = 352; x <= 448; x += 16) for (let y = 252; y <= 348; y += 16) for (const [dx, dy] of [[0, 0], [7, 7], [-9, 0]]) {
    const p = comSegurar();
    p.apertar(x, y);
    p.passar(1300);
    p.mover(x + dx, y + dy);
    p.soltar(x + dx, y + dy);
    assert.deepEqual(p.feitos, [], `em ${x}, ${y}, tremendo ${dx}, ${dy}`);
  }
});

test("soltar sem mover deixa o menu aberto, e o toque seguinte escolhe; fora ou no miolo, fecha", () => {
  for (const [onde, feito] of [["opção", ["Renomear"]], ["fora", []], ["miolo", []]]) {
    const p = comSegurar();
    p.apertar(400, 340);
    p.passar(1300);
    p.soltar(406, 346);
    p.passar(3000);
    assert.equal(p.M.aberto(), true);
    const [alvo, lugar] = { opção: [p.botoes()[1], p.ponto(1)], fora: [p.b, { clientX: 550, clientY: 560 }], miolo: [p.menu(), { clientX: 400, clientY: 280 }] }[onde];
    for (const tipo of ["pointerdown", "pointerup", "click"]) p.mandar(alvo, tipo, dedo(lugar.clientX, lugar.clientY, { pointerId: 2 }));
    assert.deepEqual([p.feitos, p.M.aberto()], [feito, false], onde);
  }
});

test("o clique que sobra ao soltar parado não escolhe a opção que está sob o dedo", () => {
  const p = comSegurar();
  p.apertar(400, 340);
  p.passar(1300);
  p.soltar(400, 340);
  p.mandar(p.menu(), "click", dedo(400, 340));
  assert.deepEqual([p.feitos, p.M.aberto()], [[], true]);
});

test("arrastar até a opção a acende, e soltar nela executa; no meio ou longe, fecha sem executar", () => {
  for (let i = 0; i < 3; i++) {
    const p = comSegurar();
    p.apertar(400, 340);
    p.passar(1300);
    const { clientX, clientY } = p.ponto(i);
    p.mover(400, 300);
    p.mover(clientX, clientY);
    assert.equal(p.botoes()[i].getAttribute("data-hovered"), "true");
    p.soltar(clientX, clientY);
    assert.deepEqual([p.feitos, p.M.aberto()], [[["Abrir", "Renomear", "Excluir"][i]], false]);
  }
  for (const fim of [[400, 280], [400, 520]]) {
    const p = comSegurar();
    p.apertar(400, 340);
    p.passar(1300);
    p.mover(440, 300);
    p.mover(...fim);
    p.soltar(...fim);
    assert.deepEqual([p.feitos, p.M.aberto()], [[], false]);
  }
});

test("o clique e o menu do navegador que sobram do dedo não chegam à página; um toque novo chega", () => {
  const p = comSegurar();
  p.apertar();
  assert.equal(p.mandar(p.a, "contextmenu").chegou, false);
  p.passar(1300);
  p.soltar(400, 300);
  assert.equal(p.mandar(p.a, "click", dedo(400, 300)).chegou, false);
  p.apertar();
  p.soltar(400, 300);
  assert.equal(p.mandar(p.a, "click", dedo(400, 300)).chegou, true);
});

test("um clique do próprio app logo depois do dedo passa (abrir o seletor de arquivos)", () => {
  const p = comSegurar();
  p.apertar();
  p.passar(1300);
  p.soltar(400, 300);
  assert.equal(p.mandar(p.$("input"), "click", { isTrusted: false }).chegou, true);
});

test("o botão direito do mouse funciona logo depois de um toque e fora dos gerenciadores", () => {
  const p = comSegurar();
  p.apertar();
  p.soltar(400, 300);
  p.mandar(p.a, "pointerdown", { button: 2, clientX: 400, clientY: 300 });
  assert.equal(p.mandar(p.a, "contextmenu", { button: 2 }).chegou, true);
  assert.equal(p.mandar(p.caminho, "contextmenu", { button: 2 }).chegou, true);
});

/* ---------- teclado ---------- */

test("aberto pela tecla, o foco vai à primeira opção que vale; setas, Tab, Home e End dão a volta", () => {
  const p = abrirPagina(), onde = () => p.foco().getAttribute("aria-label");
  p.abrir([{ rotulo: "Desligada", desativado: true, aoEscolher() {} }, ...p.itens()], { teclado: true });
  const vistos = [onde()];
  for (const [k, extra] of [["ArrowRight"], ["ArrowDown"], ["ArrowDown"], ["ArrowUp"], ["Home"], ["End"], ["Tab"], ["Tab", { shiftKey: true }]]) { assert.equal(p.tecla(k, extra).chegou, false); vistos.push(onde()); }
  assert.deepEqual(vistos, ["Abrir", "Renomear", "Excluir", "Abrir", "Excluir", "Abrir", "Excluir", "Abrir", "Excluir"]);
});

test("Enter e Espaço executam a opção em foco", () => {
  for (const k of ["Enter", " "]) {
    const p = abrirPagina();
    p.abrir(p.itens(), { teclado: true });
    p.tecla("ArrowRight");
    p.tecla(k);
    assert.deepEqual([p.feitos, p.M.aberto()], [["Renomear"], false]);
  }
});

test("segurar o Enter numa opção que abre outro menu não escolhe no novo", () => {
  const p = abrirPagina();
  p.abrir([{ rotulo: "Mover", aoEscolher: () => p.abrir(p.itens("Raiz", "Pasta"), { teclado: true }) }], { teclado: true });
  p.tecla("Enter");
  p.tecla("Enter", { repeat: true });
  assert.deepEqual(p.feitos, []);
});

test("Esc fecha só o menu e devolve o foco; outra tecla fecha e vale para o gerenciador", () => {
  const p = abrirPagina();
  p.a.focus();
  p.abrir(p.itens(), { teclado: true });
  assert.equal(p.tecla("Escape").chegou, false, "a janela não fecha junto");
  assert.deepEqual([p.M.aberto(), p.foco() === p.a], [false, true]);
  p.abrir();
  assert.equal(p.tecla("Delete").chegou, true);
  assert.equal(p.M.aberto(), false);
  p.abrir();
  p.tecla("Shift");
  assert.equal(p.M.aberto(), true);
});

test("a tecla de menu e Shift+F10 dão o lugar do item ou da grade; num campo, não", () => {
  const p = abrirPagina(), pedir = (e, item) => { const r = p.M.peloTeclado({ preventDefault() {}, stopPropagation() {}, target: p.grade, ...e }, p.grade, item); return r && plain(r); };
  assert.deepEqual(pedir({ key: "ContextMenu" }, p.a), { x: 400, y: 300 });
  assert.deepEqual(pedir({ key: "F10", shiftKey: true }, null), { x: 600, y: 400 });
  assert.deepEqual([pedir({ key: "F10" }, p.a), pedir({ key: "ContextMenu", target: p.$("input") }, p.b)], [null, null]);
});
