// Contas dos blocos de C/C++ na tela: dão o valor certo, e nenhum texto da lousa roda como código do app
//   node tests/board/contas-cpp.test.mjs
import fs from "node:fs";
import os from "node:os";
import vm from "node:vm";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const app = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".."), root = path.join(app, "js", "modulos", "lousa");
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

const node = (id, type, extra) => ({ id, type, x: 0, y: 0, w: 260, h: 220, text: "", ...extra });
// O valor de um bloco. `entradas`: uma variável por porta, em C++ ("int a = 5;")
function valor(B, bloco, ...entradas) {
  B.board.nodes = [bloco, ...entradas.map((texto, i) => node(`e${i}`, "cpp-input", { text: texto }))];
  B.board.arrows = entradas.map((texto, i) => ({ id: `s${i}`, x1: 0, y1: 0, x2: 9, y2: 9, startBind: { nodeId: `e${i}`, portId: B.parseCppInputVariables(texto)[0].id }, endBind: { nodeId: "b", portId: bloco.type === "cpp-vector" ? "in_vec" : `in_${i}` } }));
  return B.resolveCppPortSourceValue("b", bloco.type === "cpp-vector" ? "out_vec" : bloco.loopBodyMode === "blocks" ? "out_acc" : "out_0").value;
}
const se = (cond) => node("b", "cpp-if", { ifConditions: [cond] });
const funcao = (parametros, conta) => node("b", "cpp-func", { text: `auto f(${parametros}) {\n  return ${conta};\n}` });
const filtro = (expr) => node("b", "cpp-vector", { vecMode: "filter_map", vecElementType: "int", vecArg1: expr });
const para = (init, cond, step, extra) => node("b", "cpp-for", { forInit: init, forCond: cond, forStep: step, ...extra });
const emBlocos = { loopBodyMode: "blocks", loopAccumType: "none" };

const intrusos = [
  "invadir()", "invadir(1) > 0", '"a" + invadir()', "(invadir)()", "1, invadir()", "0 || invadir()", "invadir`1`", "(() => invadir())()", "globalThis.invadir()", "this.invadir()", 'invadir["call"]()',
  'abs.constructor("invadir()")()', '"".constructor.constructor("invadir()")()', '"a".size.constructor("invadir()")()', "constructor(1)", "__proto__", "1); invadir(); (1", "1 /*", "x = invadir()", "std::invadir()", "\\u0069nvadir()", "new Function('invadir()')()", 'eval("invadir()")', 'import("x")'
];
const lugares = {
  "if": (t) => se(t),
  "switch": (t) => node("b", "cpp-switch", { switchExpr: t }),
  "while": (t) => node("b", "cpp-while", { whileCond: t }),
  "início do for": (t) => para(`int i = ${t}`, "i < 1", "i++"),
  "condição do for": (t) => para("int i = 0", t, "i++"),
  "passo do for": (t) => para("int i = 0", "i < 2", t),
  "for em blocos, início": (t) => para(`int i = ${t}`, "i < 1", "i++", emBlocos),
  "for em blocos, condição": (t) => para("int i = 0", t, "i++", emBlocos),
  "for em blocos, passo": (t) => para("int i = 0", "i < 2", t, emBlocos),
  "while em blocos": (t) => node("b", "cpp-while", { whileCond: t, ...emBlocos }),
  "do/while em blocos": (t) => node("b", "cpp-do-while", { whileCond: t, ...emBlocos }),
  "função": (t) => funcao("", t),
  "filtrar e transformar um vetor": (t) => filtro(t)
};
for (const [lugar, bloco] of Object.entries(lugares)) test(`não roda código da lousa: ${lugar}`, () => {
  let vezes = 0;
  const B = lousa({ invadir: () => ++vezes });
  for (const texto of intrusos) {
    const b = bloco(texto);
    const entradas = b.type === "cpp-vector" ? ["vector<int> v = {1, 2};"] : [];
    // Com as portas ligadas ou soltas: um nome solto deixa o valor em "?" antes da conta
    for (const mais of [entradas, b.type === "cpp-vector" ? entradas : ["int a = 1;", "int c = 1;", "int d = 1;"]]) {
      assert.doesNotThrow(() => valor(B, b, ...mais), texto);
      assert.equal(vezes, 0, `${lugar}: ${texto}`);
    }
  }
});

test("nenhum arquivo do app transforma texto em código", () => {
  const achados = fs.readdirSync(path.join(app, "js"), { recursive: true }).filter((f) => f.endsWith(".js"))
    .filter((f) => /\bnew\s+Function\s*\(|\beval\s*\(|\bset(Timeout|Interval)\s*\(\s*["'`]/.test(fs.readFileSync(path.join(app, "js", f), "utf8")));
  assert.deepEqual(achados, []);
});

test("condições do if", () => {
  const B = lousa();
  const casos = [
    ["a > 2", "true", "int a = 5;"], ["a > 2 && b < 3", "false", "int a = 5;", "int b = 3;"], ["!(a == 5) || b != 3", "false", "int a = 5;", "int b = 3;"],
    ["a % 2 == 0", "true", "int a = 4;"], ["a & 1", "true", "int a = 5;"], ["a << 2 == 20", "true", "int a = 5;"], ["1 + 2 * 3 == 7", "true"], ["(1 + 2) * 3 == 9", "true"], ["10 - 4 - 3 == 3", "true"],
    ["- a < 0", "true", "int a = 5;"], ["a", "false", "int a = 0;"], ["a == true", "true", "bool a = true;"], ['s == "oi"', "true", 'string s = "oi";'], ['s < "pa"', "true", 'string s = "oi";'], ["a >= 1.5e1", "true", "double a = 15;"],
    ["a > 2 and not (b > 2)", "true", "int a = 5;", "int b = 1;"], ["abs(a) == 3", "true", "int a = -3;"], ["s.size() > 1 && !s.empty()", "true", 'string s = "oi";'],
    ["a >", "?", "int a = 5;"], ["a > 2)", "?", "int a = 5;"], ["a === 5", "?", "int a = 5;"], ["s > 2", "?", 'string s = "oi";'], ["a.length > 1", "?", 'string a = "oi";'], ["010 == 8", "?"]
  ];
  for (const [cond, esperado, ...entradas] of casos) assert.equal(valor(B, se(cond), ...entradas), esperado, cond);
});

test("switch, laços e funções", () => {
  const B = lousa(), dobro = node("b", "cpp-switch", { switchExpr: "a * 2", switchCases: [{ value: "6", body: "" }] });
  assert.equal(valor(B, dobro, "int a = 3;"), "true");
  assert.equal(valor(B, dobro, "int a = 4;"), "false");
  assert.equal(valor(B, para("int i = 0", "i < n", "i++"), "int n = 5;"), "5");
  assert.equal(valor(B, para("int i = 10", "i > 0", "i -= 3")), "4");
  assert.equal(valor(B, para("int i = 0, j = 10", "i < j", "i++, --j")), "5");
  assert.equal(valor(B, para("size_t i = 1", "i <= 100", "i *= 2")), "7");
  assert.equal(valor(B, para("int i = 0", "i < 10", "")), "?", "não termina");
  assert.equal(valor(B, node("b", "cpp-while", { whileCond: "a > 0" }), "int a = 1;"), "true");
  assert.equal(valor(B, funcao("int a, int b", "a > b ? a : b"), "int a = 3;", "int b = 8;"), "8");
  assert.equal(valor(B, funcao("int a, int b", "(a + b) * 2 - 1"), "int a = 3;", "int b = 8;"), "21");
  assert.equal(valor(B, funcao("double x", "sqrt(x) + std::pow(x, 2)"), "double x = 4;"), "18");
  assert.equal(valor(B, funcao("string a, string b", 'a + "-" + b'), 'string a = "x";', 'string b = "y";'), "x-y");
  assert.equal(valor(B, funcao("int a", "outra(a)"), "int a = 3;"), "f(a=3)", "sem saber a conta, mostra a chamada");
});

test("filtrar e transformar um vetor", () => {
  const B = lousa(), v = "vector<int> v = {-3, 1, 4, 6};";
  assert.equal(valor(B, filtro("x > 2"), v), "{4, 6}");
  assert.equal(valor(B, filtro("x % 2 == 0 && x != 4"), v), "{6}");
  assert.equal(valor(B, filtro("x * x"), v), "{9, 1, 16, 36}");
  assert.equal(valor(B, filtro("max(abs(x), 2)"), v), "{3, 2, 4, 6}");
  assert.equal(valor(B, filtro("x > 0 ? 1 : 0"), v), "{1, 4, 6}", "com um > na conta, o modo automático filtra");
});

// Bloco, valor esperado e entradas. Os mesmos casos vão para o programa compilado, no fim
const corpo = (texto) => node("b", "cpp-func", { text: texto });
const op = (expr) => node("b", "cpp-op", { opInputs: 2, opExprs: [expr] });
const FAIXA = "int faixa(int x) {\n  if (x > 10) return 3;\n  else if (x > 0) { return 2; }\n  return 1;\n}";
const iguais = [
  // Entre inteiros, a divisão corta as casas
  ["5 / 2 é 2 entre inteiros", se("a / 2 == 2"), "true", "int a = 5;"],
  ["com um real, não corta", se("a / 2 == 2.5"), "true", "double a = 5;"],
  ["2.0 é real, mesmo sem casas", se("a / 2.0 == 2.5"), "true", "int a = 5;"],
  ["corta na direção do zero", se("a / 2 == 0 - 3"), "true", "int a = -7;"],
  ["o que vem depois de um real é real", se("(a + 0.0) / 2 > 2"), "true", "int a = 5;"],
  ["conversão para real antes de dividir", se("(double)a / 2 > 2"), "true", "int a = 5;"],
  ["auto com um inteiro", se("a / 2 == 2"), "true", "auto a = 5;"],
  ["auto com um real", se("a / 2 == 2.5"), "true", "auto a = 5.0;"],
  ["int guarda só a parte inteira", se("a == 2"), "true", "int a = 2.7;"],
  ["switch", node("b", "cpp-switch", { switchExpr: "a / 10", switchCases: [{ value: "4", body: "" }] }), "true", "int a = 47;"],
  ["while", node("b", "cpp-while", { whileCond: "a / 2 > 0" }), "false", "int a = 1;"],
  ["for que divide ao meio", para("int i = n", "i > 0", "i /= 2"), "4", "int n = 10;"],
  ["for que começa na metade", para("int i = n / 2", "i > 0", "i--"), "2", "int n = 5;"],
  ["função: média de inteiros", corpo("int media(int a, int b) {\n  return (a + b) / 2;\n}"), "3", "int a = 3;", "int b = 4;"],
  ["função: média em double", corpo("double media(int a, int b) {\n  return (a + b) / 2.0;\n}"), "3.5", "int a = 3;", "int b = 4;"],
  ["função: o parâmetro int corta o que recebe", corpo("double dobro(int a) {\n  return a * 2;\n}"), "4", "double a = 2.9;"],
  ["função: o retorno int corta o resultado", corpo("int parte(double a) {\n  return a * 2;\n}"), "5", "double a = 2.9;"],
  ["função: int de uma comparação é 1", corpo("int maior(int a) {\n  return a > 2;\n}"), "1", "int a = 3;"],
  // Só o return por onde o programa passa
  ["if e dois returns, primeiro", corpo("int f(int x) {\n  if (x > 0) return 1;\n  return 2;\n}"), "1", "int x = 1;"],
  ["if e dois returns, segundo", corpo("int f(int x) {\n  if (x > 0) return 1;\n  return 2;\n}"), "2", "int x = -1;"],
  ["else if, do começo", corpo(FAIXA), "3", "int x = 11;"],
  ["else if, do meio", corpo(FAIXA), "2", "int x = 5;"],
  ["else if, do fim", corpo(FAIXA), "1", "int x = 0;"],
  ["variáveis locais", corpo("double area(double r) {\n  const double pi = 3.5; // quase\n  double q = r * r, t;\n  t = pi * q;\n  t += 1;\n  return t;\n}"), "15", "double r = 2;"],
  ["o parâmetro muda antes do return", corpo("int f(int x) {\n  x = x * 3;\n  if (x % 2 == 0) { x /= 4; x++; }\n  return x;\n}"), "4", "int x = 4;"],
  ["escrever na saída não atrapalha", corpo('int f(int x) {\n  std::cout << "x = " << x << std::endl;\n  return x + 1;\n}'), "5", "int x = 4;"],
  ["um throw em que não se passa", corpo('double razao(int a, int b) {\n  if (b == 0) throw std::runtime_error("zero");\n  return (double)a / b;\n}'), "2.5", "int a = 5;", "int b = 2;"],
  // Sem espaço também é uma variável
  ["menos sem espaço", se("a-c > 0"), "true", "int a = 5;", "int c = 1;"],
  ["maior sem espaço", se("3>a"), "false", "int a = 5;"],
  ["variável negativa", se("-a < 0"), "true", "int a = 5;"],
  ["for com menos sem espaço", para("int i = 0", "i < n-m", "i++"), "4", "int n = 7;", "int m = 3;"]
];
for (const [nome, bloco, esperado, ...entradas] of iguais) test(`na tela: ${nome}`, () => assert.equal(valor(lousa(), bloco, ...entradas), esperado));

test("no programa: os mesmos valores", { skip: spawnSync("g++", ["--version"]).status !== 0 && "o g++ não está instalado" }, () => {
  const B = lousa(), nodes = [], arrows = [];
  iguais.forEach(([, bloco, , ...entradas], i) => {
    valor(B, bloco, ...entradas);
    // Cada caso com ids próprios e, nas funções, um nome próprio: duas iguais não compilam
    for (const n of structuredClone(B.board.nodes)) nodes.push({ ...n, id: `c${i}_${n.id}`, ...(n.type === "cpp-func" && { text: n.text.replace(/^(\w+ )(\w+)/, `$1$2_${i}`) }) });
    nodes.push(node(`c${i}_fim`, "cpp-output"));
    const fim = { id: "fim", x1: 0, y1: 0, x2: 9, y2: 9, startBind: { nodeId: "b", portId: "out_0" }, endBind: { nodeId: "fim", portId: "in_0" } };
    for (const a of structuredClone([...B.board.arrows, fim])) arrows.push({ ...a, id: `c${i}_${a.id}`, startBind: { ...a.startBind, nodeId: `c${i}_${a.startBind.nodeId}` }, endBind: { ...a.endBind, nodeId: `c${i}_${a.endBind.nodeId}` } });
  });
  Object.assign(B.board, { nodes, arrows });
  const { code } = B.buildCppFlowProgram(nodes.filter((n) => n.type === "cpp-output"));
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "paperdash-contas-"));
  try {
    const fonte = path.join(pasta, "contas.cpp"), programa = path.join(pasta, "contas.exe");
    fs.writeFileSync(fonte, code);
    const compilado = spawnSync("g++", ["-std=c++20", "-O0", fonte, "-o", programa], { encoding: "utf8" });
    assert.equal(compilado.status, 0, compilado.stderr);
    const saidas = new Map([...spawnSync(programa, { encoding: "utf8", timeout: 10000 }).stdout.matchAll(/__PD_OUT__:c(\d+)_fim:0=(.*)/g)].map((m) => [Number(m[1]), m[2].trim()]));
    iguais.forEach(([nome, , esperado], i) => assert.equal(saidas.get(i), esperado, nome));
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});

test("o tipo acompanha o valor de um bloco para o outro", () => {
  // e0 / e1 ou e0 + e1 em um bloco Operação, e o resultado dividido por 2 em um If
  const B = lousa(), pelaOperacao = (expr, cond, ...entradas) => {
    valor(B, op(expr), ...entradas);
    B.board.nodes.push(node("s", "cpp-if", { ifConditions: [cond] }));
    B.board.arrows.push({ id: "z", startBind: { nodeId: "b", portId: "out_0" }, endBind: { nodeId: "s", portId: "in_0" } });
    return B.resolveCppPortSourceValue("s", "out_0").value;
  };
  assert.equal(pelaOperacao("+", "a / 2 == 2", "int a = 3;", "int b = 2;"), "true", "soma de inteiros é um inteiro");
  assert.equal(pelaOperacao("+", "a / 2 == 2.5", "int a = 3;", "double b = 2;"), "true", "com um real, é real");
  assert.equal(pelaOperacao("/", "a / 2 == 2.5", "int a = 10;", "int b = 2;"), "true", "o bloco Operação sempre divide em real");
});

test("função que a tela não sabe fazer mostra a chamada", () => {
  const B = lousa(), f = (texto) => valor(B, corpo(`int f(int x) {\n${texto}\n}`), "int x = 5;");
  assert.equal(f("int s = 0; for (int i = 0; i < x; i++) s += i; return s;"), "f(x=5)");
  assert.equal(f("troca(x); return x;"), "f(x=5)", "outra função pode ter mudado o x");
  assert.equal(f("if (x > 0) { int x = 1; } return x;"), "f(x=5)", "outro x, dentro do bloco");
  assert.equal(f("int y; return y;"), "f(x=5)", "sem valor");
  assert.equal(f("if (x > 9) return 1;"), "f(x=5)", "sem return neste caminho");
  assert.equal(f("return x / 0;"), "f(x=5)");
  assert.equal(f('if (x > 0) throw std::runtime_error("não"); return 1;'), "f(x=5)");
  assert.equal(f("return x / 0.0;"), "f(x=5)", "infinito não cabe em um int");
  assert.equal(f("if (x > 0) return 1; return outra(x);"), "1", "este caminho não passa pela outra função");
});

test("sem saber o tipo, só vale a divisão que dá no mesmo", () => {
  const B = lousa(), r = (value) => B.evaluateCppIfValue(se("a / 2 == 2"), [{ value, type: "auto" }]);
  assert.equal(r("4"), true);
  assert.equal(r("5"), null);
  assert.equal(r("5.5"), false);
});

test("a porta nova entra depois das antigas: as setas de lousas salvas ficam no lugar", () => {
  const B = lousa(), portas = (cond) => [...B.getCppIfConfig(se(cond)).vars];
  assert.deepEqual(portas("a-c > b"), ["a", "b", "c"]);
  assert.deepEqual(portas("a - c > b"), ["a", "c", "b"], "esta já funcionava, e a ordem não muda");
  assert.deepEqual(portas("p.x > 1 && q->y > 2 && n-->m"), ["p", "q", "n", "m"], "x e y são partes de p e q");
  assert.deepEqual(portas("1.5e3 > a && 2.f < a"), ["a"]);
  // Em um subfluxo as portas são numeradas em sequência: a do bloco seguinte não pode ser empurrada
  const grupo = (cond) => [...B.computeCppGroupPorts(node("g", "cpp-group", { innerNodes: [{ ...se(cond), id: "p" }, { ...se("z > 0"), id: "q" }], innerArrows: [] })).exposedInputs].map((p) => `${p.portId}:${p.label}`);
  assert.deepEqual(grupo("a > c"), ["in_0:a", "in_1:c", "in_2:z"]);
  assert.deepEqual(grupo("a-c > 0"), ["in_0:a", "in_1:z", "in_2:c"]);
});
