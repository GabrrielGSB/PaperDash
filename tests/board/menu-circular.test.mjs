// O menu circular da Lousa: cada página, cada ícone, o caminho de volta e o que ele faz no elemento.
//   node tests/board/menu-circular.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { bloco, seta } from "./mesa.mjs";
import { abrirTela } from "./tela.mjs";

const T = abrirTela(), { B, por, el, conferirTela, umPasso } = T;
test.after(T.fechar);
const PAGINAS = Array.from(B.RADIAL_EDITABLE_PAGES, (p) => p.id), menu = () => el("board-context-menu");
const abrir = (page = "main", x = 500, y = 400) => { Object.assign(B, { _radialHoldUntil: 0, _drawClickAt: -1e9, _arrowClickAt: -1e9, _strokeArmed: null, _capturedArmed: null }); B.openRadialMenuAt(x, y, page); T.quadros(); };
const icones = () => Array.from(menu().querySelectorAll("[data-item-id]"), (b) => b.getAttribute("data-item-id"));
const tocar = (id) => B.handleRadialItemClick(id);

test("cada página mostra um ícone para cada opção, com nome e sem texto quebrado", () => {
  por();
  for (const page of PAGINAS) {
    abrir(page);
    const itens = Array.from(B.getRadialMenuItems(page), (i) => i.id);
    assert.ok(itens.length >= 3, page);
    assert.deepEqual(icones(), itens, page);
    assert.equal(new Set(itens).size, itens.length, `${page}: opção repetida`);
    for (const botao of menu().querySelectorAll("[data-item-id]")) assert.ok(botao.title.trim() && !/undefined|NaN|null/.test(botao.title + botao.innerHTML), `${page}: ${botao.title}`);
  }
});

test("o botão do meio volta uma página por vez até fechar", () => {
  por();
  const caminho = (page) => { abrir(page); const out = []; for (let i = 0; i < 6 && B.radialOpened; i++) { tocar("hub"); if (B.radialOpened) out.push(B.contextMenuPage); } assert.ok(!B.radialOpened, page); return out.join(">"); };
  const casos = { main: "", shapes: "main", flowchart: "shapes>main", solids: "shapes>main", arrow: "main", draw: "pens>main", pens: "main", "code-extra": "code-blocks>main", "code-tertiary": "code-extra>code-blocks>main", "code-loops": "code-blocks>main", "cad-edit": "cad>main", frames: "main" };
  for (const [page, volta] of Object.entries(casos)) { B._strokeColorFrom = null; assert.equal(caminho(page), volta, page); }
});

test("toda opção que abre uma página leva a uma que existe e tem opções", () => {
  por();
  for (const page of PAGINAS) for (const { id } of B.getDefaultRadialPageItems(page).filter((i) => i?.id?.startsWith("page:") && i.id !== "page:custom-shapes")) {
    const destino = id.slice(5);
    if (destino === "code-subflows") continue; // só os que a pessoa salvou: aqui, nenhum
    assert.ok(PAGINAS.includes(destino) && B.getRadialMenuItems(destino).length, `${page}: ${id}`);
  }
});

test("cada forma e bloco do menu nasce na Lousa, selecionado, no meio da tela e em um passo", () => {
  let quantos = 0;
  for (const page of PAGINAS) for (const item of B.getDefaultRadialPageItems(page).filter((i) => i?.dragShape)) {
    por();
    abrir(page);
    umPasso(() => tocar(item.id), item.id);
    const lista = [...B.board.nodes, ...B.board.arrows];
    assert.equal(lista.length, 1, item.id);
    const c = B.getElementBox(B.board.nodes.length ? "node" : "arrow", lista[0]);
    assert.ok(Math.abs((c.minX + c.maxX) / 2 - 600) <= 20 && Math.abs((c.minY + c.maxY) / 2 - 400) <= 20, `${item.id}: fora do meio`);
    conferirTela(item.id);
    quantos++;
  }
  assert.ok(quantos >= 45, `${quantos} formas`);
});

test("ferramentas, setas, canetas e cores: o ícone escolhido passa a valer", () => {
  por();
  const casos = [["main", "tool:pan", () => B.activeTool, "pan"], ["main", "tool:erase", () => B.activeTool, "erase"], ["main", "tool:draw", () => B.activeTool, "draw"], ["main", "page:arrow", () => B.activeTool, "arrow"], ["main", "tool:select", () => B.activeTool, "select"]];
  for (const s of B.ARROW_STYLES) casos.push(["arrow", `arrow-style:${s}`, () => B.arrowStyle, s]);
  for (const p of B.PEN_STYLES) casos.push(["pens", `pen:${p.id}`, () => B.drawPen, p.id]);
  for (const { id } of B.getDefaultRadialPageItems("draw").filter((i) => i.id.startsWith("color:"))) casos.push(["draw", id, () => B.drawColorId, id.slice(6)]);
  for (const page of ["cad", "cad-edit"]) for (const { id } of B.getDefaultRadialPageItems(page).filter((i) => i?.id?.startsWith("cad:"))) casos.push([page, id, () => B.activeTool, id]);
  assert.ok(casos.length > 50);
  for (const [page, id, valor, quer] of casos) { abrir(page); tocar(id); assert.equal(valor(), quer, id); }
});

test("um clique no desenho livre liga; o segundo, em seguida, abre os estilos", () => {
  por();
  abrir();
  tocar("tool:draw");
  assert.deepEqual([B.activeTool, B.contextMenuPage], ["draw", "main"]);
  tocar("tool:draw");
  assert.equal(B.contextMenuPage, "pens");
  abrir();
  tocar("tool:draw");
  T.esperar(500);
  tocar("tool:draw");
  assert.equal(B.contextMenuPage, "main", "devagar são dois cliques separados");
});

test("Shift, Ctrl e Alt mostram a outra opção do espaço, e a mesma tecla volta", () => {
  por();
  abrir();
  const espaco = B.getRadialMenuItems().find((i) => i.slot), key = Object.keys(espaco.slot.variants)[0], outra = espaco.slot.variants[key].id;
  B.contextMenuHoverId = espaco.id;
  assert.equal(B.toggleRadialLayer(key), true);
  assert.ok(icones().includes(outra) && !icones().includes(espaco.id));
  assert.equal(B.toggleRadialLayer(key), true);
  assert.ok(icones().includes(espaco.id) && !icones().includes(outra));
  assert.equal(B.toggleRadialLayer(key, "undo"), false, "um espaço sem opções não muda");
});

test("perto da beira da tela, o menu inteiro cabe nela", () => {
  por();
  for (const [x, y] of [[0, 0], [1200, 800], [1200, 0], [600, 799]]) {
    abrir("main", x, y);
    const left = parseFloat(menu().style.left), top = parseFloat(menu().style.top);
    assert.ok(left >= 0 && top >= 0 && left + 224 <= 1200 && top + 224 <= 800, `${x}, ${y}: ${left}, ${top}`);
  }
});

test("no bloco: fundo, contorno e alinhamento mudam nele, em um passo, e a tela acompanha", () => {
  const casos = [["node-shape-edit", "shape-toggle-no-fill", (n) => n.noFill === true], ["node-shape-edit", "shape-toggle-no-border", (n) => n.noBorder === true], ["node-shape-edit", "shape-toggle-dashed", (n) => n.dashedBorder === true], ["node-shape-edit", "shape-toggle-3d", (n) => n.effect3d === true],
    ...["left", "center", "justify"].map((v) => ["text-align", `node-align:${v}`, (n) => n.textAlign === v]), ...["top", "bottom"].map((v) => ["text-align", `node-valign:${v}`, (n) => n.textValign === v])];
  for (const [page, id, certo] of casos) {
    por({ nodes: [bloco("a", 100, 100, { text: "x", textAlign: "right", textValign: "middle" }), bloco("b", 400, 100, { text: "y" })] });
    B.contextNodeId = "a";
    abrir(page);
    umPasso(() => tocar(id), id);
    assert.ok(certo(B.nodeById("a")) && !certo(B.nodeById("b")), id);
    conferirTela(id);
  }
});

test("sem fundo e sem contorno não valem juntos: o bloco sumiria", () => {
  por({ nodes: [bloco("a", 100, 100)] });
  B.contextNodeId = "a";
  const a = B.nodeById("a");
  for (const [id, quer] of [["shape-toggle-no-border", [false, true]], ["shape-toggle-no-fill", [true, false]], ["shape-toggle-no-border", [false, true]]]) { abrir("node-shape-edit"); tocar(id); assert.deepEqual([!!a.noFill, !!a.noBorder], quer, id); }
});

test("na seta: ponta, tracejado, cantos e curva, sem fechar o menu", () => {
  for (const [id, certo] of [["arrow-toggle-head", (a) => a.noHead], ["arrow-toggle-dashed", (a) => a.dashed], ["arrow-toggle-rounded", (a) => a.rounded], ["arrow-toggle-curved", (a) => a.style === "curved"]]) {
    por({ arrows: [seta("s", 100, 100, 400, 200)] });
    B.contextArrowId = "s";
    abrir("arrow-edit");
    umPasso(() => tocar(id), id);
    assert.ok(certo(B.arrowById("s")) && B.radialOpened, id);
    conferirTela(id);
  }
});

test("Ordem e Desfazer agem e deixam o menu aberto; em um travado, as opções não abrem", () => {
  por({ nodes: [bloco("a", 0, 0), bloco("b", 20, 20)] });
  T.escolher("a");
  abrir();
  tocar("page:order");
  tocar("order:front");
  assert.ok(B.nodeById("a").z > B.nodeById("b").z);
  assert.equal(B.contextMenuPage, "order");
  tocar("hub");
  assert.equal(B.contextMenuPage, "main");
  tocar("undo");
  assert.ok(B.nodeById("a").z < B.nodeById("b").z && B.radialOpened);
  B.closeRadialMenu();
  por({ nodes: [bloco("a", 0, 0, { locked: true })] });
  B.contextNodeId = "a";
  abrir("node-text-edit");
  assert.equal(B.radialOpened, false);
});

test("menu arrumado pela pessoa: a ordem, o limite e uma opção que não existe mais", () => {
  por();
  const antes = B._radialMenuConfigCache;
  B._radialMenuConfigCache = { sections: { main: { items: ["undo", "sumiu", "tool:pan", "tool:select"], maxItems: 2 } } };
  abrir();
  assert.deepEqual(icones(), ["undo", "tool:pan"]);
  B._radialMenuConfigCache = antes;
});
