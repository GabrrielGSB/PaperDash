// Arco de cores da Lousa: segurar para apagar, jogar para fora, Delete no teclado e apagar todas as cores.
//   node tests/board/cores.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { bloco, plain } from "./mesa.mjs";
import { El, abrirTela } from "./tela.mjs";

function abrirCores({ colors = ["blue", "green", "yellow", "rose"], captured = [], canPick = true } = {}) {
  const timers = [];
  const tela = abrirTela(), { B, ctx, html } = tela;
  const store = new Map();
  ctx.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  ctx.setTimeout = (fn, ms) => { const t = { fn, ms, alive: true }; timers.push(t); return t; };
  ctx.clearTimeout = (t) => { if (t) t.alive = false; };
  const esquecidas = [];
  let recentes = [...captured];
  ctx.ColorPicker = {
    canPick,
    DROPPER: '<path d="M2 22l4-1"/>',
    captured: () => [...recentes],
    forget: (hex) => { esquecidas.push(hex); recentes = recentes.filter((c) => c !== hex); B.renderColorArc(); }
  };

  const arc = new El("div");
  arc.id = "board-color-arc";
  arc.setAttribute("id", "board-color-arc");
  arc.getBoundingClientRect = () => ({ left: 200, top: 200, right: 200, bottom: 200, width: 0, height: 0 });
  html.porId("board-viewport").append(arc);

  B.board = { board_id: "global-board", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [bloco("n", 100, 100)], arrows: [], strokes: [], cadShapes: [], animations: [] };
  B.elementColors = [...colors];
  B.renderNodesAndSvg();
  tela.escolher("n");
  B.renderColorArc();

  const rodarTimers = () => {
    for (const t of timers.splice(0)) if (t.alive) { t.alive = false; t.fn(); }
  };
  const btnDe = (cor) => arc.querySelector(`[data-arc-color="${cor}"] .kanban-cover-btn`);
  const capturadaDe = (hex) => arc.querySelectorAll(".kanban-cover-btn").find((b) => (b.getAttribute("style") || "").includes(hex));
  return { B, ctx, arc, store, esquecidas, rodarTimers, btnDe, capturadaDe };
}

test("segurar uma cor no arco arma o × e clicar nela apaga da paleta (sem mudar elementos)", () => {
  const { B, btnDe, rodarTimers } = abrirCores();
  const btn = btnDe("green");
  B.arcPressStart({ button: 0, pointerId: 1, clientX: 200, clientY: 200, currentTarget: btn }, 1);
  rodarTimers();
  assert.equal(B._arcArmed, "green");
  assert.ok(btn.parentElement.classList.contains("is-armed"));
  B.arcPressEnd({ pointerId: 1 });
  assert.equal(B._arcArmed, "green", "soltar não desarma");
  // Segundo clique com ela armada apaga em vez de desarmar
  B.arcPressStart({ button: 0, pointerId: 2, clientX: 200, clientY: 200, currentTarget: btn }, 1);
  assert.equal(B._arcArmed, null);
  assert.ok(btn.parentElement.classList.contains("is-deleting"));
  rodarTimers();
  assert.deepEqual(plain(B.elementColors), ["blue", "yellow", "rose"]);
});

test("jogar a bolinha para fora do arco apaga; voltar para perto ou cancelar mantém", () => {
  const { B, btnDe, rodarTimers } = abrirCores();
  // Arrasta para longe e volta: não apaga
  let btn = btnDe("blue"); // fica em (98, 200); solta sobre o lugar de outra, trocaria de posição com ela
  B.arcPressStart({ button: 0, pointerId: 1, clientX: 98, clientY: 200, currentTarget: btn }, 0);
  B.arcPressMove({ pointerId: 1, pointerType: "mouse", clientX: 98, clientY: 110 });
  assert.ok(btn.parentElement.classList.contains("is-ejecting"));
  B.arcPressMove({ pointerId: 1, pointerType: "mouse", clientX: 98, clientY: 200 });
  assert.equal(btn.parentElement.classList.contains("is-ejecting"), false);
  B.arcPressEnd({ pointerId: 1 });
  rodarTimers();
  assert.deepEqual(plain(B.elementColors), ["blue", "green", "yellow", "rose"]);

  // Arrasta para fora e cancela: não apaga
  btn = btnDe("blue");
  B.arcPressStart({ button: 0, pointerId: 2, clientX: 98, clientY: 200, currentTarget: btn }, 0);
  B.arcPressMove({ pointerId: 2, pointerType: "mouse", clientX: 98, clientY: 80 });
  assert.ok(btn.parentElement.classList.contains("is-ejecting"));
  B.arcPressEnd({ pointerId: 2 }, true);
  rodarTimers();
  assert.deepEqual(plain(B.elementColors), ["blue", "green", "yellow", "rose"]);

  // Arrasta para fora e solta: apaga
  btn = btnDe("yellow");
  B.arcPressStart({ button: 0, pointerId: 3, clientX: 200, clientY: 200, currentTarget: btn }, 2);
  B.arcPressMove({ pointerId: 3, pointerType: "mouse", clientX: 200, clientY: 80 });
  assert.ok(btn.parentElement.classList.contains("is-ejecting"));
  B.arcPressEnd({ pointerId: 3 });
  rodarTimers();
  assert.deepEqual(plain(B.elementColors), ["blue", "green", "rose"]);
});

test("cores capturadas pelo conta-gotas também apagam ao segurar e ao jogar para fora", () => {
  const { B, capturadaDe, esquecidas, rodarTimers } = abrirCores({ captured: ["#112233", "#445566"] });
  // Segurar + clicar apaga
  const b1 = capturadaDe("#112233");
  B.capturedPressStart({ button: 0, pointerId: 1, clientX: 260, clientY: 200, currentTarget: b1 }, "#112233");
  rodarTimers();
  assert.equal(B._arcArmed, "#112233");
  B.capturedPressEnd({ pointerId: 1 });
  B.capturedPressStart({ button: 0, pointerId: 2, clientX: 260, clientY: 200, currentTarget: b1 }, "#112233");
  rodarTimers();
  assert.deepEqual(esquecidas, ["#112233"]);

  // Jogar para fora apaga
  const b2 = capturadaDe("#445566");
  B.capturedPressStart({ button: 0, pointerId: 3, clientX: 260, clientY: 200, currentTarget: b2 }, "#445566");
  B.capturedPressMove({ pointerId: 3, clientX: 260, clientY: 90 });
  assert.ok(b2.parentElement.classList.contains("is-ejecting"));
  B.capturedPressEnd({ pointerId: 3 });
  rodarTimers();
  assert.deepEqual(esquecidas, ["#112233", "#445566"]);
});

test("Delete e Backspace no teclado apagam a cor focada e apagar todas deixa só o + e o conta-gotas", () => {
  const { B, arc, rodarTimers } = abrirCores({ colors: ["blue", "rose"], canPick: true });
  let parou = 0;
  B.arcColorKey({ key: "Delete", preventDefault() {}, stopPropagation() { parou++; } }, 0);
  rodarTimers();
  assert.deepEqual([parou, plain(B.elementColors)], [1, ["rose"]]);
  B.arcColorKey({ key: "Backspace", preventDefault() {}, stopPropagation() { parou++; } }, 0);
  rodarTimers();
  assert.deepEqual([parou, plain(B.elementColors)], [2, []]);
  B.renderColorArc();
  assert.equal(arc.querySelectorAll("[data-arc-color]").length, 0);
  assert.equal(arc.querySelectorAll("[data-arc-at]").length, 2, "sobram só o + e o conta-gotas");
  // Continua vazio após recarregar preferências
  B.elementColors = ["blue"];
  B.loadPrefs();
  assert.deepEqual(plain(B.elementColors), []);
});

test("botão direito numa cor do arco abre Editar e Excluir; editar mantém a posição, evita duplicata e atualiza o elemento selecionado", () => {
  const { B, ctx, btnDe, rodarTimers } = abrirCores({ colors: ["blue", "green", "#abcdef"] });
  B.board.nodes.push(bloco("outro", 300, 100, { color: "green" }));
  B.nodeById("n").color = "green";
  B.renderColorArc();
  let pickerOpts = null;
  ctx.ColorPicker.open = (opts) => { pickerOpts = opts; };

  const btn = btnDe("green");
  let prev = 0;
  B.openArcColorMenu({ preventDefault() { prev++; }, stopPropagation() { prev++; }, clientX: 210, clientY: 190, currentTarget: btn }, { kind: "element", color: "green" });
  assert.deepEqual([prev, B.contextMenuPage, plain(B.arcColorMenuItems().map((i) => i.id))], [2, "arc-color", ["arc-color:edit", "arc-color:delete"]]);

  // Editar troca a cor no mesmo lugar e atualiza só o elemento selecionado (com Desfazer)
  B.handleRadialItemClick("arc-color:edit");
  assert.equal(pickerOpts.initialHex, B.colorSwatch("green"));
  pickerOpts.onApply("#123456");
  assert.deepEqual(plain(B.elementColors), ["blue", "#123456", "#abcdef"]);
  assert.equal(B.nodeById("n").color, "#123456");
  assert.equal(B.nodeById("outro").color, "green");
  B.undo();
  assert.equal(B.nodeById("n").color, "green");
  B.redo();
  assert.equal(B.nodeById("n").color, "#123456");

  // Editar para um hex que já existe na paleta não cria duplicata
  B.openArcColorMenu({ preventDefault() {}, stopPropagation() {}, clientX: 210, clientY: 190, currentTarget: btnDe("blue") }, { kind: "element", color: "blue" });
  B.handleRadialItemClick("arc-color:edit");
  pickerOpts.onApply("#abcdef");
  assert.deepEqual(plain(B.elementColors), ["#abcdef", "#123456"]);

  // Excluir pelo menu do botão direito remove a cor
  B.openArcColorMenu({ preventDefault() {}, stopPropagation() {}, clientX: 210, clientY: 190, currentTarget: btnDe("#123456") }, { kind: "element", color: "#123456" });
  B.handleRadialItemClick("arc-color:delete");
  rodarTimers();
  assert.deepEqual(plain(B.elementColors), ["#abcdef"]);
});

test("botão direito numa cor capturada permite editar para a paleta e excluir", () => {
  const { B, ctx, capturadaDe, esquecidas, rodarTimers } = abrirCores({ colors: ["blue"], captured: ["#112233", "#445566"] });
  B.nodeById("n").color = "#112233";
  B.renderColorArc();
  let pickerOpts = null;
  ctx.ColorPicker.open = (opts) => { pickerOpts = opts; };

  B.openArcColorMenu({ preventDefault() {}, stopPropagation() {}, clientX: 260, clientY: 190, currentTarget: capturadaDe("#112233") }, { kind: "captured", hex: "#112233" });
  B.handleRadialItemClick("arc-color:edit");
  assert.equal(pickerOpts.initialHex, "#112233");
  pickerOpts.onApply("#778899");
  assert.deepEqual(plain(B.elementColors), ["blue", "#778899"]);
  assert.equal(B.nodeById("n").color, "#778899");

  B.openArcColorMenu({ preventDefault() {}, stopPropagation() {}, clientX: 260, clientY: 190, currentTarget: capturadaDe("#445566") }, { kind: "captured", hex: "#445566" });
  B.handleRadialItemClick("arc-color:delete");
  rodarTimers();
  assert.deepEqual(esquecidas, ["#445566"]);
});

test("cor modificada em um tema permanece ao trocar para o outro tema; padrão continua acompanhando", () => {
  const { B, ctx } = abrirCores({ colors: ["blue", "green", "rose"] });
  const setDark = (dark) => { ctx.document.documentElement.classList.toggle("dark", dark); };
  setDark(false);

  const claro = B.nodeById("n");
  claro.color = "neutral";
  const padrao = bloco("padrao", 300, 100, { color: "neutral" });
  const escuro = bloco("escuro", 500, 100, { color: "neutral" });
  B.board.nodes.push(padrao, escuro);

  // Modifica 'n' para azul no tema claro
  B.setSingleSelected("node", "n");
  B.applyElementColor("blue");
  assert.equal(claro.color, "blue");
  assert.equal(claro.colorTheme, "light");

  // Troca para o tema escuro: 'n' mantém a paleta clara; 'padrao' acompanha o escuro
  setDark(true);
  assert.deepEqual(plain(B.resolveNodePalette(claro.color, claro.colorTheme)), {
    bg: B.COLORS.blue.bg, border: B.COLORS.blue.border, text: B.COLORS.blue.text
  });
  assert.deepEqual(plain(B.resolveNodePalette(padrao.color, padrao.colorTheme)), {
    bg: B.COLORS.neutral.darkBg, border: B.COLORS.neutral.darkBorder, text: B.COLORS.neutral.darkText
  });

  // Modifica 'escuro' para verde no tema escuro e volta para o tema claro
  B.setSingleSelected("node", "escuro");
  B.applyElementColor("green");
  assert.equal(escuro.colorTheme, "dark");
  setDark(false);
  assert.deepEqual(plain(B.resolveNodePalette(escuro.color, escuro.colorTheme)), {
    bg: B.COLORS.green.darkBg, border: B.COLORS.green.darkBorder, text: B.COLORS.green.darkText
  });

  // Visão de longe respeita colorTheme no cache do pincel
  const brush = B.farBrush({}, 1);
  assert.equal(brush.palette(escuro.color, escuro.colorTheme).bg, B.COLORS.green.darkBg);
  assert.equal(brush.palette(claro.color, claro.colorTheme).bg, B.COLORS.blue.bg);

  // Tirar a cor volta o elemento para o padrão e libera para acompanhar o tema
  B.setSingleSelected("node", "escuro");
  B.applyElementColor("green");
  assert.equal(escuro.color, "neutral");
  assert.equal(escuro.colorTheme, undefined);
  assert.equal(B.resolveNodePalette(escuro.color, escuro.colorTheme).bg, B.COLORS.neutral.bg);
  setDark(true);
  assert.equal(B.resolveNodePalette(escuro.color, escuro.colorTheme).bg, B.COLORS.neutral.darkBg);
});

test("traços, setas e formas CAD novos com cor escolhida travam o tema de criação", () => {
  const { B, ctx } = abrirCores();
  const setDark = (dark) => { ctx.document.documentElement.classList.toggle("dark", dark); };
  setDark(false);

  // Traço azul criado no claro mantém o azul do tema claro no escuro
  B.commitStroke({ colorId: "blue", colorTheme: "light", width: 3, points: [[0, 0], [50, 50]] });
  const tracoAzul = B.board.strokes.at(-1);
  assert.equal(tracoAzul.colorTheme, "light");

  // Traço padrão (ink) não trava tema
  B.commitStroke({ colorId: "ink", colorTheme: "light", width: 3, points: [[0, 0], [50, 50]] });
  const tracoInk = B.board.strokes.at(-1);
  assert.equal(tracoInk.colorTheme, undefined);

  // CAD vermelho criado no claro trava tema
  B.drawColorId = "red";
  const cad = B._createCadShapeObject({ cadKind: "rect", x: 0, y: 0, w: 40, h: 40 });
  assert.equal(cad.colorTheme, "light");

  setDark(true);
  const blueLight = B.STROKE_COLORS.find((c) => c.id === "blue").light;
  const inkDark = B.STROKE_COLORS.find((c) => c.id === "ink").dark;
  const redLight = B.STROKE_COLORS.find((c) => c.id === "red").light;
  assert.equal(B.resolveStrokeHex(tracoAzul.colorId, tracoAzul.colorTheme), blueLight);
  assert.equal(B.resolveStrokeHex(tracoInk.colorId, tracoInk.colorTheme), inkDark);
  assert.equal(B.resolveStrokeHex(cad.colorId, cad.colorTheme), redLight);

  // Seta com cor travada usa o marcador na cor resolvida
  const setaAzul = { id: "a1", x1: 0, y1: 0, x2: 100, y2: 0, colorId: "blue", colorTheme: "light", style: "solid" };
  const html = B.arrowHTML(setaAzul);
  assert.ok(html.includes(blueLight));
  assert.ok(html.includes(B.arrowMarkerId(blueLight)));
});

test("post-it foi removido do menu circular e de SHAPE_DEFS, mas lousa antiga com postit ainda abre sem erro", () => {
  const { B } = abrirCores();
  assert.equal(B.SHAPE_DEFS.postit, undefined);
  B.contextMenuPage = "shapes";
  assert.ok(!B.getRadialMenuItems().some((i) => i.id === "shape:postit" || i.dragShape === "postit"));
  const antigo = bloco("old", 10, 10, { type: "postit", text: "nota antiga", color: "yellow" });
  const html = B.nodeHTML(antigo);
  assert.ok(html.includes("nota antiga"));
});
