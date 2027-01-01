// Apoio: a Lousa no Node com um mouse e um teclado de mentira, que passam pelos mesmos ouvintes do app. Não é um teste.
import assert from "node:assert/strict";
import { abrirLousa, elemento } from "./carga.mjs";

export const plain = (v) => JSON.parse(JSON.stringify(v));
export const bloco = (id, x, y, extra) => ({ id, type: "rect", x, y, w: 100, h: 60, text: "", ...extra });
export const seta = (id, x1, y1, x2, y2, extra) => ({ id, x1, y1, x2, y2, style: "solid", ...extra });

// O que está sob o mouse. alvo({ "data-node-id": { nodeId: "a" } }): um elemento que responde a closest("[data-node-id]")
export const alvo = (partes = {}) => ({ closest: (busca) => { for (const [nome, dataset] of Object.entries(partes)) if (busca.includes(`[${nome}]`)) return { dataset }; return null; } });
export const sobre = (tipo, id) => alvo({ [`data-${tipo}-id`]: { [`${tipo}Id`]: id } });

// pagina: o que trocar na página de mentira (ver tela.mjs)
export function abrirMesa(pagina = {}) {
  const ouvintes = {};
  let adiante = 0; // o relógio anda sozinho e também quando o teste manda, sem esperar de verdade
  const { B, ctx } = abrirLousa({ pagina: {
    addEventListener: (tipo, fn) => (ouvintes[tipo] ||= []).push(fn), getSelection: () => "", performance: { now: () => performance.now() + adiante },
    ImageStore: { cache: new Map(), url: () => "" }, ...pagina
  } });
  const esperar = (ms) => { adiante += ms; };

  function por(partes = {}) {
    B.interaction = null;
    B.activePointers.clear();
    Object.assign(B, { _pendingMouseClick: null, lastMouseClick: null, spaceHeld: false, tempPanFromDoubleClick: false, selectedItems: [], activeTool: "select", arrowStyle: "solid", snapEnabled: false, alignGuidesEnabled: false, contextNodeId: null, contextArrowId: null, contextTextNodeIds: null, contextArrowIds: null, _nodeWheelHistoryId: null, editingNodeId: null });
    B.board = { board_id: "mesa", viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [], arrows: [], strokes: [], cadShapes: [], animations: [], ...partes };
    B.applyViewportTransform();
    B.renderNodesAndSvg();
    B.resetHistory();
    B.settleJournal();
    return B.board;
  }

  const evento = (x, y, target = alvo(), extra) => ({ pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, clientX: x, clientY: y, target, preventDefault() {}, stopPropagation() {}, ...extra });
  // Aperta em `de`, vai até `ate` em `passos` e solta
  function arrastar(de, ate, target, { passos = 4, ...extra } = {}) {
    B.onViewportPointerDown(evento(...de, target, extra));
    for (let i = 1; i <= passos; i++) B.onViewportPointerMove(evento(de[0] + (ate[0] - de[0]) * i / passos, de[1] + (ate[1] - de[1]) * i / passos, target, extra));
    B.onViewportPointerUp(evento(...ate, target, extra));
  }
  const clicar = (x, y, target, extra) => { B.lastMouseClick = null; B.onViewportPointerDown(evento(x, y, target, extra)); B.onViewportPointerUp(evento(x, y, target, extra)); };
  const teclar = (key, extra) => { B.bindGlobalEventsOnce(); for (const fn of ouvintes.keydown) fn({ key, target: elemento(), preventDefault() {}, stopPropagation() {}, ...extra }); };
  const soltarTecla = (key) => { for (const fn of ouvintes.keyup) fn({ key }); };

  const escolher = (...ids) => { B.selectedItems = ids.map((id) => ({ kind: B.nodeById(id) ? "node" : B.arrowById(id) ? "arrow" : B.findItem("stroke", id) ? "stroke" : "cad", id })); };
  const escolhidos = () => plain(B.selectedItems.map((s) => s.id));
  const retrato = () => JSON.stringify([B.board.nodes, B.board.arrows, B.board.strokes, B.board.cadShapes]);

  // A ação muda a Lousa em um passo só: um Desfazer volta exatamente ao começo e um Refazer, ao fim
  function umPasso(acao, nome = "") {
    B.settleJournal();
    const antes = retrato(), passos = B.history.length;
    acao();
    B.settleJournal();
    const depois = retrato();
    assert.notEqual(depois, antes, `${nome}: nada mudou`);
    assert.equal(B.history.length, passos + 1, `${nome}: um passo no Desfazer`);
    B.undo();
    assert.equal(retrato(), antes, `${nome}: desfazer`);
    B.redo();
    assert.equal(retrato(), depois, `${nome}: refazer`);
  }
  const fechar = () => { B.interaction = null; B.resetHistory(); };
  return { B, ctx, esperar, por, evento, arrastar, clicar, teclar, soltarTecla, escolher, escolhidos, retrato, umPasso, fechar };
}
