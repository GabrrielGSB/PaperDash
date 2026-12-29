// O dedo e a caneta na Lousa: com o desenho livre ou a borracha, o dedo move e só a caneta risca. E o arrasto para cima no menu circular.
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
  B.onViewportPointerMove(evento("touch", 2, 300, 100));
  assert.equal(zoom, 2);
  assert.equal(B.board.strokes.length, 0);
});

test("arrastar um espaço do menu para cima troca a opção, e de novo volta", () => {
  const { B, ouvintes } = preparar("select", { contextMenuPage: "main", radialOpened: true });
  const icone = (id) => Object.assign(elemento(), { closest: (s) => (s.includes("data-item-id") ? { dataset: { itemId: id } } : s.includes("board-context-menu") ? elemento() : null) });
  const mandar = (tipo, e) => ouvintes[tipo].forEach((fn) => fn(e));
  const arrastar = (id, dx, dy, tipo = "touch") => {
    mandar("pointerdown", evento(tipo, 1, 500, 500, icone(id)));
    mandar("pointermove", evento(tipo, 1, 500 + dx, 500 + dy, icone(id)));
    mandar("pointerup", evento(tipo, 1, 500 + dx, 500 + dy, icone(id)));
  };
  const tem = (id) => B.getRadialMenuItems().some((it) => it.id === id);
  arrastar("tool:select", 40, -10);
  arrastar("tool:select", 0, 40);
  arrastar("tool:select", 0, -40, "mouse");
  assert.ok(tem("tool:select") && !tem("tool:pan"));
  arrastar("tool:select", 5, -40);
  assert.ok(tem("tool:pan") && !tem("tool:select"));
  assert.ok(Date.now() < B._radialHoldUntil); // soltar o dedo não escolhe a ferramenta
  arrastar("tool:pan", 0, -40);
  assert.ok(tem("tool:select") && !tem("tool:pan"));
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
