// Um de cada tipo: todo bloco, seta, caneta e desenho técnico aparece de perto e de longe, sem erro nem texto quebrado.
// Um tipo novo em SHAPE_DEFS, SOLIDS ou PEN_STYLES entra sozinho aqui.
//   node tests/board/um-de-cada.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { montar } from "./carga.mjs";
import { abrirMesa } from "./mesa.mjs";

const { B, por, arrastar, umPasso, fechar } = abrirMesa();
test.after(fechar);
const vitrine = montar("vitrine", 0, B), nome = (kind, item) => `${kind} ${item.type || item.pen || item.style || item.cadKind || item.id}`;
const todos = () => B.elementLists().flatMap(([kind, lista]) => lista.map((item) => [kind, item]));
const QUEBRADO = /undefined|NaN|\[object Object\]/;

// O texto que a pessoa vê e o desenho: sem os nomes de função, onde "undefined" pode ser um teste
const conferir = (html, quem) => {
  assert.ok(html.length > 20, `${quem}: desenho vazio`);
  const ruim = html.match(QUEBRADO);
  assert.ok(!ruim, `${quem}: ${html.slice(Math.max(0, ruim?.index - 60), ruim?.index + 30)}`);
};

test("a vitrine tem todos os tipos que o app conhece", () => {
  const tipos = new Set(vitrine.nodes.map((n) => n.type));
  for (const tipo of [...Object.keys(B.SHAPE_DEFS).filter((t) => t !== "arrow"), ...Object.keys(B.SOLIDS)]) assert.ok(tipos.has(tipo), tipo);
  assert.ok(tipos.size >= 50);
  assert.equal(vitrine.strokes.length, B.PEN_STYLES.length);
});

test("de perto, cada elemento vira HTML inteiro, com o id dele", () => {
  por(vitrine);
  for (const [kind, item] of todos()) {
    const html = B.itemHTML(kind, item);
    conferir(html, nome(kind, item));
    assert.ok(html.includes(item.id), `${nome(kind, item)}: sem o id`);
  }
});

test("selecionado, girado e com texto estranho, o bloco continua desenhando", () => {
  por(vitrine);
  const estranho = '<img src=x onerror="alert(1)"> & "aspas"';
  for (const node of B.board.nodes) {
    B.selectedItems = [{ kind: "node", id: node.id }];
    conferir(B.itemHTML("node", node), `${node.type} selecionado`);
    conferir(B.itemHTML("node", { ...node, angle: 30, x: -5000.5, w: node.w * 2 }), `${node.type} girado`);
    const html = B.itemHTML("node", { ...node, text: estranho });
    conferir(html, `${node.type} com texto estranho`);
    assert.ok(!html.includes("<img src=x"), `${node.type}: o texto entrou como HTML`);
  }
});

test("as portas de cada bloco ficam nele, com nomes diferentes", () => {
  por(vitrine);
  for (const node of B.board.nodes) {
    const portas = B.getNodeAnchors(node), ids = portas.map((p) => p.portId).filter(Boolean);
    for (const p of portas) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= node.x - 20 && p.x <= node.x + node.w + 20 && p.y >= node.y - 20 && p.y <= node.y + node.h + 20, `${node.type}: porta ${p.portId} fora do bloco`);
    assert.equal(new Set(ids).size, ids.length, `${node.type}: portas repetidas`);
  }
});

test("de longe, cada elemento é pintado", () => {
  const feitos = [], papel = new Proxy({ canvas: { width: 900, height: 600 }, measureText: () => ({ width: 10 }) }, { get: (o, k) => (k in o ? o[k] : (...args) => { feitos.push([k, args]); return { addColorStop() {} }; }) });
  por(vitrine);
  const pincel = B.farBrush(papel, 0.1), com3d = B.board.nodes.map((n) => ["node", { ...n, effect3d: true }]);
  for (const [kind, item] of [...todos(), ...com3d]) {
    feitos.length = 0;
    B.paintFar(pincel, kind, item);
    // A borracha do giz não aparece de longe, de propósito
    if (kind === "stroke" && B.isSmudge(item)) continue;
    // Pintar um contorno vazio não mostra nada: antes de cada fill ou stroke, algum traço
    let contorno = false;
    for (const [k, [forma]] of feitos) {
      if (k === "beginPath") contorno = false;
      else if (/^(rect|roundRect|lineTo|arc|ellipse|quadraticCurveTo|bezierCurveTo|closePath)$/.test(k)) contorno = true;
      else if (k === "fill" || k === "stroke") assert.ok(contorno || typeof forma === "object", `${nome(kind, item)}: ${k} sem contorno`);
    }
    assert.ok(feitos.some(([k]) => /^(fill|stroke|fillRect|strokeRect|drawImage)$/.test(k)), `${nome(kind, item)}: nada pintado`);
    for (const [k, args] of feitos) for (const v of args) assert.ok(typeof v !== "number" || Number.isFinite(v), `${nome(kind, item)}: ${k}(${args})`);
  }
});

test("cada tipo se move, é copiado e apagado, e tudo volta com Desfazer", () => {
  por(vitrine);
  for (const [kind, item] of todos()) {
    const quem = nome(kind, item), caixa = { ...B.getElementBox(kind, item) }, quantos = B.countItems();
    const dono = { closest: (busca) => (busca.includes(`[data-${kind}-id]`) ? { dataset: { [`${kind}Id`]: item.id } } : null) };
    umPasso(() => { B.selectedItems = []; arrastar([500, 500], [540, 570], dono, { passos: 2, altKey: true }); }, `mover ${quem}`);
    const nova = B.getElementBox(kind, B.findItem(kind, item.id));
    assert.ok(Math.abs(nova.minX - caixa.minX - 40) < 1.1 && Math.abs(nova.minY - caixa.minY - 70) < 1.1, `${quem}: foi para o lugar errado`);
    B.selectedItems = [{ kind, id: item.id }];
    B.duplicateSelected();
    assert.equal(B.countItems(), quantos + 1, `copiar ${quem}`);
    B.deleteSelected();
    assert.equal(B.countItems(), quantos, `apagar a cópia de ${quem}`);
    B.undo();
    B.undo();
    assert.equal(B.countItems(), quantos, `desfazer ${quem}`);
  }
});
