// O dedo e a caneta na Lousa: com o desenho livre ou a borracha, o dedo move e só a caneta risca. E o arrasto dos ícones do menu circular.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLousa, elemento } from "./carga.mjs";

function preparar(tool, opcoes = {}) {
  const ouvintes = {}, salvo = {};
  const { B, document } = abrirLousa({ pagina: {
    document: { addEventListener: (tipo, fn) => (ouvintes[tipo] ||= []).push(fn) },
    localStorage: { getItem: (k) => salvo[k] ?? null, setItem(k, v) { salvo[k] = v; }, removeItem() {} }
  } });
  B.board = { nodes: [], arrows: [], strokes: [], cadShapes: [], viewport: { panX: 0, panY: 0, zoom: 1 } };
  B.activeTool = tool;
  B.inkCanvas = () => ({ canvas: null, ctx: null }); // a página de mentira não tem onde pintar
  B.startImageHold = () => {}; // quem cancela a espera de 2 s é a janela, que aqui não existe
  Object.assign(B, opcoes);
  return { B, ouvintes, salvo, document };
}
const evento = (pointerType, pointerId, x, y, target = elemento()) => ({ pointerType, pointerId, clientX: x, clientY: y, button: 0, buttons: 1, isPrimary: true, target, stopPropagation() {}, preventDefault() {} });
const riscar = (B, tipo) => {
  B.onViewportPointerDown(evento(tipo, 1, 100, 100));
  const modo = B.interaction?.mode;
  for (let x = 110; x <= 160; x += 10) B.onViewportPointerMove(evento(tipo, 1, x, 100));
  B.onViewportPointerUp(evento(tipo, 1, 160, 100));
  return modo;
};

test("com o desenho livre, o dedo move a lousa e a caneta desenha", () => {
  const { B } = preparar("draw");
  assert.equal(riscar(B, "touch"), "pan");
  assert.equal(B.board.viewport.panX, 60);
  assert.equal(B.board.strokes.length, 0);
  assert.equal(riscar(B, "pen"), "draw");
  assert.equal(B.board.strokes.length, 1);
  assert.equal(B.board.viewport.panX, 60);
});

test("o mouse continua desenhando, e o dedo não apaga com a borracha", () => {
  assert.equal(riscar(preparar("draw").B, "mouse"), "draw");
  assert.equal(riscar(preparar("erase").B, "touch"), "pan");
  assert.equal(riscar(preparar("erase").B, "pen"), "erase");
});

test("com a opção ligada, o dedo desenha; ela fica guardada", () => {
  const { B, salvo } = preparar("draw");
  B.toggleFingerDraws();
  assert.equal(riscar(B, "touch"), "draw");
  assert.equal(B.board.strokes.length, 1);
  assert.equal(JSON.parse(salvo["paperdash-lousa-prefs"]).fingerDraws, true);
  B.fingerDraws = false;
  B.loadPrefs();
  assert.equal(B.fingerDraws, true);
});

test("a opção só aparece depois de um toque de dedo ou de caneta, e continua aparecendo", () => {
  for (const tipo of ["touch", "pen"]) {
    const { B, salvo, document } = preparar("select"), menu = Object.assign(elemento(), { querySelector: () => elemento() }), porId = document.getElementById;
    document.getElementById = (id) => (id === "board-settings-popover" ? menu : porId(id));
    const mostra = () => { B.renderSettingsPopover(); return menu.innerHTML.includes("Desenhar com o dedo"); };
    B.noteTouch(evento("mouse", 1, 0, 0));
    assert.equal(mostra(), false);
    B.noteTouch(evento(tipo, 2, 0, 0));
    assert.equal(mostra(), true);
    assert.equal(JSON.parse(salvo["paperdash-lousa-prefs"]).touchSeen, true);
    B.touchSeen = false;
    B.loadPrefs();
    assert.equal(mostra(), true);
  }
});

test("na ferramenta Selecionar, o dedo seleciona", () => {
  assert.equal(riscar(preparar("select").B, "touch"), "marquee-select");
});

test("a palma que encosta antes ou logo depois da caneta não atrapalha", () => {
  const { B } = preparar("draw");
  B.onViewportPointerDown(evento("touch", 7, 300, 300));
  B.onViewportPointerDown(evento("touch", 8, 340, 300)); // a palma pode contar como dois toques
  B.onViewportPointerDown(evento("pen", 1, 100, 100));
  assert.equal(B.interaction.mode, "draw");
  for (let x = 110; x <= 160; x += 10) {
    B.onViewportPointerMove(evento("pen", 1, x, 100));
    B.onViewportPointerMove(evento("touch", 7, 300 + x, 300));
  }
  B.onViewportPointerUp(evento("pen", 1, 160, 100));
  assert.equal(B.board.strokes.length, 1);
  B.onViewportPointerDown(evento("touch", 9, 300, 300));
  assert.equal(B.interaction, null);
  assert.equal(B.board.viewport.panX, 0);
});

test("dois dedos dão zoom com o desenho livre", () => {
  const { B } = preparar("draw");
  let zoom = 0;
  B.zoomAtPoint = (z) => { zoom = z; };
  B.onViewportPointerDown(evento("touch", 1, 100, 100));
  B.onViewportPointerDown(evento("touch", 2, 200, 100));
  // Os dois se afastam, um evento de cada vez, como no navegador
  for (let d = 10; d <= 60; d += 10) {
    B.onViewportPointerMove(evento("touch", 1, 100 - d, 100));
    B.onViewportPointerMove(evento("touch", 2, 200 + d, 100));
  }
  assert.ok(zoom > 1);
  assert.equal(B.board.strokes.length, 0);
});

test("um dedo parado e outro passando desfaz para a esquerda e refaz para a direita, uma vez só e sem zoom", () => {
  const gesto = (tool, passos, { parado = [0, 0], largura = 0, trocado = false } = {}) => {
    const { B } = preparar(tool), feito = [];
    B.undo = () => feito.push("desfazer");
    B.redo = () => feito.push("refazer");
    B.zoomAtPoint = () => feito.push("zoom");
    const [fixo, outro] = trocado ? [2, 1] : [1, 2], x = { [fixo]: 200, [outro]: 600 };
    for (const id of [1, 2]) B.onViewportPointerDown({ ...evento("touch", id, x[id], 300), width: largura });
    for (let i = 1; i <= 10; i++) {
      B.onViewportPointerMove(evento("touch", outro, 600 + passos[0] * i, 300 + passos[1] * i));
      B.onViewportPointerMove(evento("touch", fixo, 200 + parado[0] * i, 300 + parado[1] * i));
    }
    assert.deepEqual([B.board.viewport.panX, B.board.viewport.panY], [0, 0]);
    for (const id of [1, 2]) B.onViewportPointerUp(evento("touch", id, 0, 0));
    return feito.join();
  };
  for (const tool of ["select", "draw", "erase", "pan"]) {
    assert.equal(gesto(tool, [-20, 0]), "desfazer", tool);
    assert.equal(gesto(tool, [20, 0]), "refazer", tool);
  }
  assert.equal(gesto("draw", [-12, 14]), "desfazer", "inclinado para baixo");
  assert.equal(gesto("draw", [12, -14]), "refazer", "inclinado para cima");
  assert.equal(gesto("draw", [-20, 0], { parado: [1, 1] }), "desfazer", "o dedo parado treme um pouco");
  assert.equal(gesto("draw", [-20, 0], { trocado: true }), "desfazer", "quem anda pode ser o primeiro dedo");
  assert.equal(gesto("draw", [-3, 0]), "", "um movimento curto não faz nada");
  assert.equal(gesto("draw", [-20, 0], { largura: 90 }), "", "a mão apoiada não desfaz");
});

test("o gesto desfaz e refaz de verdade, e repete tirando o dedo que anda", () => {
  const { B } = preparar("draw");
  riscar(B, "pen");
  riscar(B, "pen");
  B._penSeenAt = 0;
  assert.equal(B.board.strokes.length, 2);
  B.onViewportPointerDown(evento("touch", 1, 200, 300));
  const passar = (id, dx) => {
    B.onViewportPointerDown(evento("touch", id, 600, 300));
    for (let i = 1; i <= 5; i++) B.onViewportPointerMove(evento("touch", id, 600 + dx * i, 300));
    B.onViewportPointerUp(evento("touch", id, 600 + dx * 5, 300));
    return B.board.strokes.length;
  };
  assert.deepEqual([passar(2, -20), passar(3, -20), passar(4, 20), passar(5, 20)], [1, 0, 1, 2]);
});

// O menu aberto, e um dedo que arrasta um ícone pelos pontos dados, contados de onde tocou
function menuAberto(tool, opcoes = {}) {
  const { B, ouvintes } = preparar(tool, { contextMenuPage: "main", radialOpened: true, ...opcoes });
  const icone = (id) => Object.assign(elemento(), { closest: (s) => (s.includes("data-item-id") ? { dataset: { itemId: id } } : s.includes("board-context-menu") ? elemento() : null) });
  const mandar = (tipo, e) => ouvintes[tipo].forEach((fn) => fn(e));
  const arrastar = (id, pontos, { tipo = "touch", fim = "pointerup" } = {}) => {
    mandar("pointerdown", evento(tipo, 1, 500, 500, icone(id)));
    for (const [dx, dy] of pontos) mandar("pointermove", evento(tipo, 1, 500 + dx, 500 + dy, icone(id)));
    mandar(fim, evento(tipo, 1, 500, 500, icone(id)));
  };
  const item = (id) => B.getRadialMenuItems().find((it) => it.id === id);
  const fora = (id, d) => [Math.cos(item(id).angle) * d, Math.sin(item(id).angle) * d];
  return { B, arrastar, fora, tem: (id) => !!item(id) };
}

test("arrastar um ícone do menu para fora troca a opção e já a escolhe; de novo, volta", () => {
  const { B, arrastar, fora, tem } = menuAberto("select");
  arrastar("tool:select", [[40, -10]]);
  arrastar("tool:select", [[0, 40]]);
  arrastar("tool:select", [[0, -40]], { tipo: "mouse" });
  assert.ok(tem("tool:select") && !tem("tool:pan"));
  arrastar("tool:select", [[5, -40]]);
  assert.ok(tem("tool:pan") && !tem("tool:select"));
  assert.equal(B.activeTool, "pan");
  assert.ok(Date.now() < B._radialHoldUntil); // o clique que o navegador manda depois não conta
  arrastar("tool:pan", [fora("tool:pan", 40)]);
  assert.ok(tem("tool:select") && !tem("tool:pan"));
  assert.equal(B.activeTool, "select");
});

test("o arrasto segue a direção do ícone no círculo", () => {
  const { B, arrastar, fora, tem } = menuAberto("select");
  const [x, y] = fora("tool:draw", 40);
  assert.ok(Math.abs(x) > 10 && Math.abs(y) > 5, "o desenho livre fica numa diagonal");
  arrastar("tool:draw", [[-y, x]]); // de lado
  arrastar("tool:draw", [[-x, -y]]); // para dentro
  assert.ok(tem("tool:draw") && B.activeTool === "select");
  arrastar("tool:draw", [[x, y]]);
  assert.ok(tem("tool:erase") && !tem("tool:draw"));
  assert.equal(B.activeTool, "erase");
  arrastar("tool:erase", [[x, y]]);
  assert.equal(B.activeTool, "draw");
  assert.equal(B.contextMenuPage, "main", "não vale como o segundo clique, que abre os estilos");
});

test("voltar o dedo ou ser interrompido não troca nada", () => {
  const { B, arrastar, tem } = menuAberto("select");
  arrastar("tool:select", [[0, -40], [0, -5]]);
  assert.ok(tem("tool:select") && B.activeTool === "select");
  arrastar("tool:select", [[0, -40]], { fim: "pointercancel" });
  assert.ok(tem("tool:select") && B.activeTool === "select");
});

test("num ícone com três opções, arrastar mais longe chega à seguinte", () => {
  for (const [longe, esperado] of [[30, "tool:pan"], [50, "tool:erase"], [200, "tool:erase"]]) {
    const { B, arrastar } = menuAberto("select");
    B._radialMenuConfigCache = { sections: { main: { items: ["tool:select", "undo"], variants: { "tool:select": { shift: "tool:pan", ctrl: "tool:erase" } } } } };
    arrastar("tool:select", [[0, -longe / 2], [0, -longe]]);
    assert.equal(`tool:${B.activeTool}`, esperado, `${longe} px`);
  }
});

test("dois toques rápidos com o dedo abrem o menu circular, e com a caneta não", () => {
  const tocar = (B, tipo, x = 300, vezes = 2) => {
    const abertos = [];
    B.openRadialMenuAt = (px, py, pagina) => abertos.push(pagina);
    for (let i = 0; i < vezes; i++) { B.onViewportPointerDown(evento(tipo, 1, x, 200)); B.onViewportPointerUp(evento(tipo, 1, x, 200)); }
    return abertos.join();
  };
  for (const tool of ["select", "pan", "draw", "erase", "arrow"]) {
    const { B } = preparar(tool);
    assert.equal(tocar(B, "touch", 300, 1), "", `${tool}: um toque só`);
    assert.equal(tocar(preparar(tool).B, "touch"), "main", tool);
    assert.equal(tocar(preparar(tool).B, "pen"), "", `${tool} com a caneta`);
    assert.equal(tocar(preparar(tool).B, "mouse"), "", `${tool} com o mouse`);
  }
  const { B } = preparar("draw");
  tocar(B, "touch");
  assert.equal(B.board.strokes.length, 0);
  assert.equal(B.interaction, null);
  assert.ok(Date.now() < B._radialHoldUntil); // o clique do segundo toque não fecha o menu
  assert.equal(tocar(preparar("draw", { fingerDraws: true }).B, "touch"), "", "o dedo que desenha faz pontos");
  // Dois toques em lugares distantes não são um toque duplo
  const longe = preparar("draw").B;
  tocar(longe, "touch", 100, 1);
  assert.equal(tocar(longe, "touch", 400, 1), "");
});

test("sobre um elemento, dois toques com o dedo escrevem nele com Selecionar e abrem o menu com o desenho livre", () => {
  for (const [tool, esperado] of [["select", "escrever n1"], ["draw", "menu"]]) {
    const { B } = preparar(tool), feito = [];
    B.board.nodes.push({ id: "n1", type: "rect", x: 200, y: 100, w: 200, h: 200, text: "" });
    B.openRadialMenuAt = () => feito.push("menu");
    B.beginNodeEdit = (id) => feito.push(`escrever ${id}`);
    for (let i = 0; i < 2; i++) { B.onViewportPointerDown(evento("touch", 1, 300, 200)); B.onViewportPointerUp(evento("touch", 1, 300, 200)); }
    assert.deepEqual(feito, [esperado]);
  }
});

test("dedo parado e dois toques com a caneta abrem o menu, sem deixar pontos nem desfazer o que havia", () => {
  const janela = {}, { B, document } = abrirLousa({ pagina: { addEventListener: (tipo, fn) => (janela[tipo] ||= []).push(fn), localStorage: { getItem: () => null, setItem() {}, removeItem() {} } } });
  B.board = { nodes: [], arrows: [], strokes: [], cadShapes: [], viewport: { panX: 0, panY: 0, zoom: 1 } };
  B.activeTool = "draw";
  B.inkCanvas = () => ({ canvas: null, ctx: null });
  assert.equal(riscar(B, "pen"), "draw");
  assert.equal(B.board.strokes.length, 1);
  const abertos = [];
  B.openRadialMenuAt = (x, y, pagina) => abertos.push([x, y, pagina]);
  B.bindPenTaps();
  const alvo = Object.assign(elemento(), { closest: () => null });
  document.getElementById("board-viewport").contains = () => true;
  const manda = (tipo, tipoPonteiro, id, x) => { const e = evento(tipoPonteiro, id, x, 100, alvo); for (const fn of janela[`pointer${tipo}`] || []) fn(e); (tipo === "down" ? B.onViewportPointerDown : B.onViewportPointerUp).call(B, e); };
  manda("down", "touch", 1, 50);
  for (const id of [2, 3]) { manda("down", "pen", id, 300); manda("up", "pen", id, 300); }
  assert.equal(abertos.length, 1);
  assert.equal(abertos[0][2], "main");
  assert.equal(B.board.strokes.length, 1, "o traço de antes continua, e os toques não riscam");
  assert.equal(B.interaction, null);
});
