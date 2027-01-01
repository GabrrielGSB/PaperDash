// Escrever dentro de um bloco: abrir, concluir de todos os jeitos, a tela cheia, o resultado ao lado e a cor de um trecho.
//   node tests/board/texto.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { bloco, plain } from "./mesa.mjs";
import { abrirTela } from "./tela.mjs";

const T = abrirTela(), { B, por, el, conferirTela, html } = T;
test.after(T.fechar);
const tecla = (key, extra) => ({ key, preventDefault() {}, stopPropagation() {}, ...extra });
const abrir = (extra) => { por({ nodes: [bloco("a", 100, 100, { type: "text", text: "um dois", ...extra }), bloco("b", 500, 100, { text: "outro" })] }); B.editingSplitView = false; B.beginNodeEdit("a", true); return el("board-node-textarea-a"); };
const escrever = (text) => { el("board-node-textarea-a").value = text; B.onInlineMdInput("a", text); };
const guardado = () => B.nodeById("a").text;

test("abrir mostra o texto do bloco, e escrever só entra nele ao concluir", () => {
  assert.equal(abrir().value, "um dois");
  escrever("novo");
  assert.equal(guardado(), "um dois");
  B.commitNodeEdit("a");
  assert.deepEqual([guardado(), B.editingNodeId, el("board-node-textarea-a"), B.history.length], ["novo", null, null, 1]);
  conferirTela("concluído");
  B.undo();
  assert.equal(guardado(), "um dois");
  conferirTela("desfeito");
});

for (const [nome, concluir] of [["Esc", () => B.onEditorKeyDown(tecla("Escape"), "a")], ["Ctrl+Enter", () => B.onEditorKeyDown(tecla("Enter", { ctrlKey: true }), "a")], ["Shift+Enter", () => B.onEditorKeyDown(tecla("Enter", { shiftKey: true }), "a")], ["um clique fora", () => T.clicar(900, 700)]]) {
  test(`${nome} conclui e guarda o texto`, () => {
    abrir();
    escrever("pronto");
    concluir();
    assert.deepEqual([guardado(), B.editingNodeId], ["pronto", null]);
  });
}

test("Enter sozinho continua escrevendo, e concluir sem mudar não gasta o Desfazer", () => {
  abrir();
  B.onEditorKeyDown(tecla("Enter"), "a");
  assert.equal(B.editingNodeId, "a");
  B.commitNodeEdit("a");
  assert.equal(B.history.length, 0);
});

test("a Lousa redesenhada no meio não apaga o que está sendo escrito", () => {
  abrir();
  escrever("no meio");
  B.renderNodesAndSvg();
  assert.equal(el("board-node-textarea-a").value, "no meio");
  B.staleLive("node", "a");
  B.renderNodesAndSvg();
  assert.equal(el("board-node-textarea-a").value, "no meio", "mesmo com o campo refeito");
});

test("travado não abre, imagem também não, e apagar o bloco fecha o texto", () => {
  por({ nodes: [bloco("a", 0, 0, { locked: true, text: "x" }), bloco("i", 200, 0, { type: "image", assetId: "z" })] });
  B.beginNodeEdit("a", true);
  B.beginNodeEdit("i", true);
  assert.equal(B.editingNodeId, null);
  abrir();
  B.deleteSelected();
  assert.deepEqual([B.editingNodeId, B.board.nodes.length], [null, 1]);
  conferirTela("apagado");
});

test("tela cheia: leva o que estava escrito, traz de volta e também conclui", () => {
  abrir();
  escrever("caixa");
  B.openNodeFullscreen("a");
  T.quadros();
  const cheia = el("board-md-fs-textarea");
  assert.equal(cheia.value, "caixa");
  cheia.value = "cheia";
  B.onFullscreenMdInput("cheia");
  B.onFullscreenKeyDown(tecla("Escape"));
  assert.deepEqual([el("board-node-textarea-a").value, guardado()], ["cheia", "um dois"], "Esc só volta para a caixa");
  B.openNodeFullscreen("a");
  cheia.value = "fim";
  B.onFullscreenMdInput("fim");
  B.onFullscreenKeyDown(tecla("Enter", { ctrlKey: true }));
  assert.deepEqual([guardado(), B.editingFullscreen, el("board-md-fullscreen-overlay").classList.contains("hidden")], ["fim", false, true]);
});

test("o resultado ao lado abre com o que está escrito e fecha sem perder nada", () => {
  abrir();
  escrever("ao lado");
  B.toggleInlineSplit("a");
  assert.ok(el("board-node-md-preview-a").innerHTML.includes("ao lado"));
  assert.equal(el("board-node-textarea-a").value, "ao lado");
  B.toggleInlineSplit("a");
  assert.equal(el("board-node-md-preview-a"), null);
  B.commitNodeEdit("a");
  assert.equal(guardado(), "ao lado");
});

test("a cor de um trecho segue as letras dele ao escrever antes, dentro, depois e ao apagar", () => {
  const casos = [["XX um dois", "dois"], ["um doZis", "doZis"], ["um dois!", "dois!"], ["dois", "dois"], ["um ", null], ["um is", "is"], ["um dois\nfim", "dois\nfim"]];
  for (const [text, pintado] of casos) {
    abrir({ textStyles: [{ start: 3, end: 7, color: "#ef4444" }] });
    escrever(text);
    B.commitNodeEdit("a");
    const [run] = B.nodeById("a").textStyles || [];
    assert.equal(run ? guardado().slice(run.start, run.end) : null, pintado, JSON.stringify(text));
  }
});

test("a roda do texto pinta só o trecho escolhido, em um passo do Desfazer, e o tira com outro toque", () => {
  const ta = abrir();
  ta.setSelectionRange(3, 7);
  const roda = () => { B._radialHoldUntil = 0; B.onTextContextMenu({ target: el("board-node-textarea-a"), clientX: 300, clientY: 300, preventDefault() {}, stopPropagation() {} }, "a"); };
  roda();
  assert.equal(B.contextMenuPage, "text-style");
  B.handleRadialItemClick(`tstyle:color:${B.textColors[0]}`);
  B.closeRadialMenu();
  assert.deepEqual([B.editingNodeId, B._textSel], ["a", null], "fechar a roda volta a escrever");
  B.commitNodeEdit("a");
  assert.deepEqual(plain(B.nodeById("a").textStyles), [{ start: 3, end: 7, color: B.textColors[0] }]);
  assert.equal(B.history.length, 1);
  assert.match(html.querySelector('[data-node-id="a"] .board-node-content').innerHTML, new RegExp(`<span style="color: ${B.textColors[0]};">dois</span>`));
  B.beginNodeEdit("a", true);
  el("board-node-textarea-a").setSelectionRange(3, 7);
  roda();
  B.handleRadialItemClick(`tstyle:color:${B.textColors[0]}`);
  B.commitNodeEdit("a");
  assert.equal(B.nodeById("a").textStyles, undefined);
});

test("estilos de fora são limpos: cor estranha, trecho ao contrário e tamanho absurdo", () => {
  const limpos = B.cleanTextStyles([{ start: 0, end: 2, color: "red;background:url(x)" }, { start: 5, end: 3, color: "#ff0000" }, { start: 0, end: 99, size: 900 }, null, { start: 1, end: 2 }], 7);
  assert.deepEqual(plain(limpos), [{ start: 0, end: 7, size: 72 }]);
});

test("fechar ou esconder a página com o texto aberto guarda o que foi escrito", () => {
  const ouvintes = {}, avisar = (tipo, fn) => (ouvintes[tipo] ||= []).push(fn), outra = abrirTela({ pagina: { addEventListener: avisar, document: { addEventListener: avisar } } });
  outra.por({ nodes: [bloco("a", 100, 100, { type: "text", text: "um" })] });
  outra.B.beginNodeEdit("a", true);
  outra.el("board-node-textarea-a").value = "não perca";
  outra.B.onInlineMdInput("a", "não perca");
  try {
    for (const fn of ouvintes.pagehide) fn({});
    assert.equal(outra.B.nodeById("a").text, "não perca");
    // Só escondida, como ao trocar de aba do navegador: guarda, e o campo continua aberto, com o texto
    outra.el("board-node-textarea-a").value = "e continuo";
    outra.B.onInlineMdInput("a", "e continuo");
    outra.ctx.document.hidden = true;
    for (const fn of ouvintes.visibilitychange) fn({});
    outra.B.renderNodesAndSvg();
    assert.deepEqual([outra.B.nodeById("a").text, outra.B.editingNodeId, outra.el("board-node-textarea-a").value], ["e continuo", "a", "e continuo"]);
  } finally { outra.fechar(); }
});
