// Laços da Lousa montados com blocos: o valor mostrado na tela é o mesmo do programa em C++
//   node tests/board/lacos-cpp.test.mjs     com o g++ instalado, compila e roda o programa também
import fs from "node:fs";
import os from "node:os";
import vm from "node:vm";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "js", "modulos", "lousa");
const { scripts } = JSON.parse(fs.readFileSync(path.join(root, "modulo.json"), "utf8"));

function lousa(pagina = {}) {
  const document = { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const ctx = vm.createContext({ console, document, addEventListener() {}, showToast() {}, escapeHtml: String, localStorage: { getItem: () => null, setItem() {} }, BoardEditor: { SHAPE_DEFS: {}, history: [], selectedItems: [], _groupStack: [] }, ...pagina });
  ctx.window = ctx;
  for (const file of scripts.filter((s) => /^blocos-cpp\/|board-arrows|board-arrow-block-anchors|board-custom-shape/.test(s))) vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), ctx, { filename: file });
  const B = ctx.BoardEditor;
  B.isSolidNode ||= () => false;
  B.board = { nodes: [], arrows: [], strokes: [], cadShapes: [] };
  return B;
}

let count = 0;
const node = (id, type, extra) => ({ id, type, x: 0, y: 0, w: 260, h: 220, text: "", ...extra });
const seta = (texto) => {
  const [a, b] = texto.split(" > ").map((s) => [s.slice(0, s.indexOf(".")), s.slice(s.indexOf(".") + 1)]);
  return { id: `seta_${++count}`, x1: 0, y1: 0, x2: 9, y2: 9, startBind: { nodeId: a[0], portId: a[1] }, endBind: { nodeId: b[0], portId: b[1] } };
};
const op = (id, expr) => node(id, "cpp-op", { opInputs: 2, opExprs: [expr] });
const funcao = (id, nome, vezes) => node(id, "cpp-func", { text: `int ${nome}(int x) {\n  return x * ${vezes};\n}` });
const vetor = (id, extra) => node(id, "cpp-vector", { vecMode: "push_back", vecElementType: "int", ...extra });
const laco = (id, extra, type = "cpp-for") => node(id, type, { loopBodyMode: "blocks", loopAccumType: "int", ...extra });
// Um laço com o corpo dentro dele: a entrada (it), o retorno (rt) e os blocos entre os dois
const comCorpo = (id, extra, blocos, setas) => laco(id, { ...extra, innerNodes: [node("it", "cpp-loop-iter"), node("rt", "cpp-loop-ret"), ...blocos], innerArrows: setas.map(seta) });
const ate = (n) => ({ forCond: `i < ${n}` });
const SOMA = ["L.out_body_acc > A.in_0", "L.out_iter > A.in_1", "A.out_0 > L.in_body_ret"]; // acc = acc + i

const entrada = (id, texto) => node(id, "cpp-input", { text: texto });
// Nome, valor esperado (conferido à mão), blocos e setas. "*" é a saída da primeira variável de uma entrada
const casos = [
  ["soma de 0 a 4", "10", [laco("L", ate(5)), op("A", "+")], SOMA],
  ["n e o valor inicial vêm de fora", "115", [entrada("n", "int n = 6;"), entrada("a", "int a = 100;"), laco("L"), op("A", "+")], ["n.* > L.in_0", "a.* > L.in_acc", ...SOMA]],
  ["acumulador int corta as casas a cada volta", "6", [entrada("d", "int d = 2;"), laco("L", ate(6)), op("D", "/"), op("A", "+")], ["L.out_iter > D.in_0", "d.* > D.in_1", "L.out_body_acc > A.in_0", "D.out_0 > A.in_1", "A.out_0 > L.in_body_ret"]],
  ["acumulador double guarda as casas", "7.5", [entrada("d", "int d = 2;"), laco("L", { ...ate(6), loopAccumType: "double" }), op("D", "/"), op("A", "+")], ["L.out_iter > D.in_0", "d.* > D.in_1", "L.out_body_acc > A.in_0", "D.out_0 > A.in_1", "A.out_0 > L.in_body_ret"]],
  ["vetor inteiro vezes 2, três vezes", "{8, 16, 24}", [entrada("v", "vector<int> v = {1, 2, 3};"), entrada("d", "int d = 2;"), laco("L", { ...ate(3), loopAccumType: "vector<int>" }), op("A", "*")], ["v.* > L.in_acc", "L.out_body_acc > A.in_0", "d.* > A.in_1", "A.out_0 > L.in_body_ret"]],
  ["o vetor guarda no tipo do acumulador, e não no do bloco", "{0.5, 1.5, 2.5}", [entrada("m", "double m = 0.5;"), laco("L", { ...ate(3), loopAccumType: "vector<double>" }), op("A", "+"), vetor("V")], ["L.out_iter > A.in_0", "m.* > A.in_1", "A.out_0 > V.in_val", "V.out_vec > L.in_body_ret"]],
  ["verdadeiro e falso viram 1 e 0", "{0, 0, 1, 1}", [laco("L", { ...ate(4), loopAccumType: "vector<int>" }), node("I", "cpp-if", { ifConditions: ["a > 1"] }), vetor("V")], ["L.out_iter > I.in_0", "I.out_0 > V.in_val", "V.out_vec > L.in_body_ret"]],
  ["while que gasta a variável", "10", [entrada("n", "int n = 5;"), laco("L", { whileCond: "n-- > 0" }, "cpp-while"), op("A", "+")], ["n.* > L.in_0", ...SOMA]],
  ["while que usa a própria variável no corpo", "{3, 2, 1, 0}", [entrada("i", "int i = 4;"), laco("L", { whileCond: "i-- > 0", loopAccumType: "vector<int>" }, "cpp-while"), vetor("V")], ["i.* > L.in_0", "L.out_iter > V.in_val", "V.out_vec > L.in_body_ret"]],
  ["do/while dá a primeira volta sempre", "7", [entrada("c", "int c = 7;"), laco("L", { whileCond: "0 > 1" }, "cpp-do-while"), op("A", "+")], ["L.out_body_acc > A.in_0", "c.* > A.in_1", "A.out_0 > L.in_body_ret"]],
  ["sem acumulador, conta as voltas", "4", [entrada("n", "int n = 4;"), laco("L", { whileCond: "n-- > 0", loopAccumType: "none" }, "cpp-while")], ["n.* > L.in_0"]],
  ["corpo dentro do laço: 5!", "120", [entrada("u", "int u = 1;"), comCorpo("L", { forInit: "int i = 1", forCond: "i <= 5" }, [op("A", "*")], ["it.out_1 > A.in_0", "it.out_0 > A.in_1", "A.out_0 > rt.in_0"])], ["u.* > L.in_acc"]],
  ["um laço dentro do outro: 3 × (0+1+2+3)", "18", [laco("L", ate(3)), laco("M", { forInit: "int j = 0", forCond: "j < 4", forStep: "j++" }), op("B", "+"), op("A", "+")], ["M.out_body_acc > B.in_0", "M.out_iter > B.in_1", "B.out_0 > M.in_body_ret", "L.out_body_acc > A.in_0", "M.out_acc > A.in_1", "A.out_0 > L.in_body_ret"]],
  // A "Entrada do loop" é do laço em que se entrou, mesmo usada no corpo de outro: 4×0 + 4×1 + 4×2
  ["a entrada do laço de fora, usada no laço de dentro", "12", [comCorpo("L", ate(3), [op("A", "+"), op("B", "+"), laco("M", { forInit: "int j = 0", forCond: "j < 4", forStep: "j++" })], ["M.out_body_acc > B.in_0", "it.out_0 > B.in_1", "B.out_0 > M.in_body_ret", "it.out_1 > A.in_0", "M.out_acc > A.in_1", "A.out_0 > rt.in_0"])], []],
  ["um laço dá o limite do seguinte: soma de 0 a 9", "45", [laco("K", ate(5)), op("X", "+"), laco("L"), op("A", "+")], ["K.out_body_acc > X.in_0", "K.out_iter > X.in_1", "X.out_0 > K.in_body_ret", "K.out_acc > L.in_0", ...SOMA]],
  // No programa, a chamada fica dentro do laço: antes dele, a variável da volta não existe
  ["função no corpo: dobro de 0 a 3, mais o triplo de 5 a cada volta", "72", [entrada("k", "int k = 5;"), laco("L", ate(4)), funcao("F", "dobro", 2), funcao("H", "triplo", 3), op("P", "+"), op("A", "+")], ["L.out_iter > F.in_0", "k.* > H.in_0", "F.out_0 > P.in_0", "H.out_0 > P.in_1", "L.out_body_acc > A.in_0", "P.out_0 > A.in_1", "A.out_0 > L.in_body_ret"]],
  ["funções em um subfluxo no corpo", "18", [laco("L", ate(4)), node("G", "cpp-group", { innerNodes: [funcao("F", "vezes4", 4), funcao("H", "menos1", -1), op("D", "+")], innerArrows: ["F.out_0 > D.in_0", "H.out_0 > D.in_1"].map(seta) }), op("A", "+")], ["L.out_iter > G.F.in_0", "L.out_iter > G.H.in_0", "L.out_body_acc > A.in_0", "G.D.out_0 > A.in_1", "A.out_0 > L.in_body_ret"]]
];

// Monta um caso. O prefixo separa os blocos de cada um quando todos vão para a mesma lousa
function montar(B, [, , nodes, setas], prefixo = "") {
  const lista = structuredClone(nodes), arrows = [...setas.map(seta), seta("L.out_acc > fim.in_0")];
  lista.push(node("fim", "cpp-output"));
  for (const a of arrows) if (a.startBind.portId === "*") a.startBind.portId = B.parseCppInputVariables(lista.find((n) => n.id === a.startBind.nodeId).text)[0].id;
  // "G.F.in_0": no subfluxo G, a porta que leva à entrada in_0 do bloco F
  for (const a of arrows) for (const ponta of [a.startBind, a.endBind]) {
    const [bloco, porta] = ponta.portId.split(".");
    if (!porta) continue;
    const { exposedInputs, exposedOutputs } = B.computeCppGroupPorts(lista.find((n) => n.id === ponta.nodeId));
    ponta.portId = [...exposedInputs, ...exposedOutputs].find((p) => p.innerNodeId === bloco && p.innerPortId === porta).portId;
  }
  for (const n of lista) n.id = prefixo + n.id;
  for (const a of arrows) for (const ponta of [a.startBind, a.endBind]) ponta.nodeId = prefixo + ponta.nodeId;
  return { nodes: lista, arrows };
}
const valor = (nodes, setas) => {
  const B = lousa();
  Object.assign(B.board, montar(B, ["", "", nodes, setas]));
  return B.resolveCppPortSourceValue("L", "out_acc").value;
};

for (const caso of casos) test(`na tela: ${caso[0]}`, () => assert.equal(valor(caso[2], caso[3]), caso[1]));

const temCompilador = spawnSync("g++", ["--version"]).status === 0;
test("no programa: os mesmos valores", { skip: !temCompilador && "o g++ não está instalado" }, () => {
  const B = lousa();
  casos.forEach((caso, i) => {
    const { nodes, arrows } = montar(B, caso, `c${i}_`);
    B.board.nodes.push(...nodes);
    B.board.arrows.push(...arrows);
  });
  const { code } = B.buildCppFlowProgram(B.board.nodes.filter((n) => n.type === "cpp-output"));
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "paperdash-lacos-"));
  try {
    const fonte = path.join(pasta, "lacos.cpp"), programa = path.join(pasta, "lacos.exe");
    fs.writeFileSync(fonte, code);
    const compilado = spawnSync("g++", ["-std=c++20", "-O0", fonte, "-o", programa], { encoding: "utf8" });
    assert.equal(compilado.status, 0, compilado.stderr);
    const { stdout } = spawnSync(programa, { encoding: "utf8", timeout: 10000 });
    const saidas = new Map([...stdout.matchAll(/__PD_OUT__:c(\d+)_fim:0=(.*)/g)].map((m) => [Number(m[1]), m[2].trim()]));
    casos.forEach(([nome, esperado], i) => assert.equal(saidas.get(i), esperado.replace("{", "[").replace("}", "]"), nome)); // o programa escreve vetores entre colchetes
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test("sem um valor certo, a tela mostra ? em vez de um número errado", () => {
  assert.equal(valor([laco("L", ate(5)), op("A", "+")], ["L.out_body_acc > A.in_0", "A.out_0 > L.in_body_ret"]), "?", "entrada solta no corpo");
  assert.equal(valor([laco("L", ate(3)), entrada("v", "vector<int> v = {1, 2};")], ["v.* > L.in_body_ret"]), "?", "vetor em um acumulador int");
  assert.equal(valor([entrada("u", "int u = 1;"), laco("L", { forInit: "int i = 1", forCond: "i <= 13" }), op("A", "*")], ["u.* > L.in_acc", ...SOMA]), "?", "13! não cabe em um int");
  assert.equal(valor([laco("L", ate(1e6)), op("A", "+")], SOMA), "?", "voltas demais: a soma sairia pela metade");
});

// Sem a proteção, cada um destes levaria de minutos a uma eternidade
test("laço sem fim, ciclo e laços enormes não travam a tela", { timeout: 20000 }, () => {
  const inicio = performance.now();
  assert.equal(valor([entrada("n", "int n = 3;"), laco("L", { whileCond: "n > 0" }, "cpp-while"), op("A", "+")], ["n.* > L.in_0", ...SOMA]), "?");
  assert.equal(valor([laco("L", ate(5)), op("A", "+")], ["L.out_acc > A.in_0", "L.out_iter > A.in_1", "A.out_0 > L.in_body_ret"]), "?", "o corpo lê o resultado do laço");
  assert.equal(valor([laco("L", { ...ate(5), loopAccumType: "vector<int>" }), vetor("V")], ["L.out_acc > V.in_val", "V.out_vec > L.in_body_ret"]), "?", "o mesmo, por um bloco de vetor");
  assert.equal(valor([laco("L", ate(900)), laco("M", { forInit: "int j = 0", forCond: "j < 900", forStep: "j++" }), op("B", "+"), op("A", "+")], casos.find((c) => c[0].startsWith("um laço dentro"))[3]), "?");
  assert.equal(valor([laco("L", { ...ate(900), loopAccumType: "vector<int>" }), vetor("V"), op("A", "+")], ["L.out_iter > V.in_val", "L.out_body_acc > V.in_vec", "V.out_vec > A.in_0", "L.out_iter > A.in_1", "A.out_0 > L.in_body_ret"]), "?", "um vetor que cresce, relido a cada volta");
  assert.ok(performance.now() - inicio < 10000);
});

test("uma lousa de fora não roda código pelo nome da variável do laço", () => {
  let vezes = 0;
  const B = lousa({ invadir: () => ++vezes });
  Object.assign(B.board, montar(B, ["", "", [laco("L", { ...ate(2), loopIterVar: "i + invadir()" }), op("A", "+")], SOMA]));
  assert.equal(B.resolveCppPortSourceValue("L", "out_acc").value, "?");
  assert.equal(vezes, 0);
});
