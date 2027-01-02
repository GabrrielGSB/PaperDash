// As contas e o histórico da medição de desempenho (ferramentas/desempenho/), sem medir nada.
//   node tests/js/desempenho-veredito.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { comparar, confirmar, igualar, julgar, maisPertoDoLimite, marcarCrescimento, meio, parMaisPerturbado, pisoNovo, resultado, saldo, variacaoDaRegua } from "../../ferramentas/desempenho/veredito.mjs";
import { abrirHistorico, agoraIso, desembrulhar, extrairCodigo, idDaRodada, marcas } from "../../ferramentas/desempenho/historico.mjs";

const sete = (v) => Array(7).fill(v);
const ficha = { volumes: { itens: { unidade: "itens", medio: 200 } }, contagens: { gravacoes: "gravações" }, tamanhos: { html: "letras" } };
const acoes = [{ id: "abrir", nome: "Abrir", grupo: "abrir", volume: "itens", tipo: "abrir" }, { id: "mover", nome: "Mover", grupo: "acoes", volume: "itens", tipo: "clique" }, { id: "simular", nome: "Simular", grupo: "acoes", volume: "itens", sentido: "maior" }];
const leituras = (lista) => lista.map((valores) => ({ valores }));
const umaRodada = (id, medidas, extra = {}) => ({ formato: 1, id, modulo: id.split("_").at(-1), nome: "Quadro", quando: "2026-12-31T14:05:32-03:00", nivel: 1, completo: false, codigo: { versao: "1.0.0" }, maquina: { id: "a41c" }, qualidade: { ok: true }, saldo: { anterior: 1, marcoZero: 1 }, medidas, ...extra });

test("o meio não se abala com um soluço", () => {
  assert.equal(meio([1, 2, 900]), 2);
  assert.equal(meio([4, 1, 3, 2]), 2.5);
});

test("tempo: precisa passar de 20% e de 0,2 ms", () => {
  assert.equal(julgar("tempo", sete(10), sete(11.9)), "igual");
  assert.equal(julgar("tempo", sete(10), sete(15)), "piorou");
  assert.equal(julgar("tempo", sete(10), sete(7)), "melhorou");
  assert.equal(julgar("tempo", sete(0.1), sete(0.25)), "igual"); // 150% a mais, mas 0,15 ms
});

test("tempo: a mesma direção em 6 dos 7 pares", () => {
  const antes = [10, 10, 10, 10, 20, 20, 20];
  assert.equal(julgar("tempo", antes, [14, 14, 14, 14, 21, 21, 19]), "piorou"); // um par ao contrário
  assert.equal(julgar("tempo", antes, [14, 14, 14, 14, 21, 19, 19]), "igual"); // dois
});

test("contagem muda por uma unidade, e tamanho só acima de 2%", () => {
  assert.equal(julgar("contagem", sete(1), sete(2)), "piorou");
  assert.equal(julgar("contagem", sete(0), sete(1)), "piorou");
  assert.equal(julgar("contagem", sete(1000), sete(1)), "melhorou");
  assert.equal(julgar("tamanho", sete(1000), sete(1020)), "igual");
  assert.equal(julgar("tamanho", sete(1000), sete(1021)), "piorou");
});

test("medida em que mais é melhor", () => assert.equal(julgar("tempo", sete(10), sete(15), "maior"), "melhorou"));

test("a régua ignora um soluço, mas não um computador ocupado", () => {
  assert.ok(variacaoDaRegua([...sete(3), ...sete(3.1), 9]) < 0.05);
  assert.ok(variacaoDaRegua([...sete(3), ...sete(4)]) > 0.3);
});

test("o par a refazer é o que mais fugiu do normal, para mais ou para menos", () => {
  assert.equal(parMaisPerturbado([[3, 3.1], [3, 4.5], [3.2, 3]]), 1);
  assert.equal(parMaisPerturbado([[3, 3.1], [3, 3.2], [1.5, 3]]), 2);
});

test("a ação que não existia antes não é comparável, e não conta como piora", () => {
  const medidas = comparar(ficha, acoes, { agora: leituras(sete({ "abrir/medio/tempo": 5, "mover/medio/tempo": 90 })), anterior: leituras(sete({ "abrir/medio/tempo": 5 })) });
  assert.deepEqual(medidas.map((m) => m.veredito), [{ anterior: "igual", referencia: "nao-comparavel" }, { anterior: "nao-comparavel", referencia: "nao-comparavel" }]);
  assert.equal(resultado(medidas), "igual");
  assert.equal(saldo(medidas, "anterior"), 1);
  assert.equal(saldo(medidas, "referencia"), null);
});

test("uma medida que falta no código atual é erro, e a que a ficha não explica também", () => {
  assert.throws(() => comparar(ficha, acoes, { agora: leituras([{ "abrir/medio/tempo": 5 }, {}]) }), /não foi medida/);
  assert.throws(() => comparar(ficha, acoes, { agora: leituras([{ "abrir/medio/voltas": 5 }]) }), /A ficha não diz/);
});

test("uma piora basta, e a contagem pega o que o tempo esconde", () => {
  const medidas = comparar(ficha, acoes, { agora: leituras(sete({ "abrir/medio/tempo": 50, "mover/medio/tempo": 10, "mover/medio/gravacoes": 2 })), anterior: leituras(sete({ "abrir/medio/tempo": 100, "mover/medio/tempo": 10, "mover/medio/gravacoes": 1 })) });
  assert.deepEqual(medidas.map((m) => m.veredito.anterior), ["melhorou", "igual", "piorou"]);
  assert.equal(resultado(medidas), "perdeu");
  assert.equal(resultado(medidas, false), "sem-veredito");
  assert.deepEqual(maisPertoDoLimite(medidas).map((m) => m.acao), ["mover", "abrir"]); // 10 de 50 está mais perto que 50 de 500
});

test("a piora que não se repete vira igual, e a que se repete fica confirmada", () => {
  const rodar = (abrir, mover) => comparar(ficha, acoes, { agora: leituras(sete({ "abrir/medio/tempo": abrir, "mover/medio/tempo": mover })), anterior: leituras(sete({ "abrir/medio/tempo": 10, "mover/medio/tempo": 10 })) });
  const medidas = confirmar(rodar(15, 15), rodar(10, 16));
  assert.deepEqual(medidas.map((m) => [m.veredito.anterior, m.confirmado]), [["igual", false], ["piorou", true]]);
});

test("o ganho também precisa se repetir, e no mesmo sentido", () => {
  const rodar = (abrir, mover) => comparar(ficha, acoes, { agora: leituras(sete({ "abrir/medio/tempo": abrir, "mover/medio/tempo": mover })), anterior: leituras(sete({ "abrir/medio/tempo": 10, "mover/medio/tempo": 10 })) });
  const some = confirmar(rodar(7, 7), rodar(10, 15));
  assert.deepEqual(some.map((m) => [m.veredito.anterior, m.confirmado]), [["igual", false], ["igual", false]]);
  assert.equal(resultado(some), "igual");
  assert.equal(resultado(confirmar(rodar(7, 10), rodar(6, 10))), "ganhou");
});

test("com o mesmo código, nada melhora nem piora; o outro lado continua valendo", () => {
  const lado = (tempo, gravacoes) => leituras(sete({ "mover/medio/tempo": tempo, "mover/medio/gravacoes": gravacoes }));
  const medidas = comparar(ficha, acoes, { agora: leituras(sete({ "mover/medio/tempo": 7, "mover/medio/gravacoes": 1, "abrir/medio/tempo": 5 })), anterior: lado(10, 1), referencia: lado(20, 2) });
  igualar(medidas, "anterior");
  assert.deepEqual(medidas.map((m) => m.veredito), [{ anterior: "igual", referencia: "melhorou" }, { anterior: "igual", referencia: "melhorou" }, { anterior: "nao-comparavel", referencia: "nao-comparavel" }]);
  assert.equal(resultado(igualar(medidas, "referencia")), "igual");
});

test("o saldo é a média geométrica, e respeita o sentido", () => {
  const medidas = (a, b, c) => comparar(ficha, acoes, { agora: leituras(sete({ "abrir/medio/tempo": a, "mover/medio/tempo": b, "simular/medio/tempo": c })), anterior: leituras(sete({ "abrir/medio/tempo": 10, "mover/medio/tempo": 10, "simular/medio/tempo": 10 })) });
  assert.ok(Math.abs(saldo(medidas(20, 5, 10), "anterior") - 1) < 1e-9); // o dobro e a metade se anulam
  assert.ok(Math.abs(saldo(medidas(10, 10, 80), "anterior") - 0.5) < 1e-9); // simular 8 vezes mais rápido
});

test("memória: precisa passar de 10% e de 1 MB; uma sobra ao fechar já é piora", () => {
  assert.equal(julgar("memoria", sete(5), sete(5.9)), "igual");
  assert.equal(julgar("memoria", sete(50), sete(54)), "igual");
  assert.equal(julgar("memoria", sete(50), sete(56)), "piorou");
  assert.equal(julgar("sobras", sete(0), sete(1)), "piorou");
});

test("a memória e as sobras não precisam estar na ficha", () => {
  const medidas = comparar(ficha, acoes, { agora: leituras(sete({ "memoria-itens/medio/memoria": 9, "fechar/medio/ouvintes": 0 })) });
  assert.deepEqual(medidas.map((m) => [m.grupo, m.tipo, m.unidade, m.limite]), [["memoria", "memoria", "MB", null], ["fechar", "sobras", "ouvintes que sobraram", null]]);
});

test("avisa quando o tempo cresce bem mais que a quantidade", () => {
  const grande = { ...ficha, volumes: { itens: { unidade: "itens", medio: 200, grande: 2000 } } };
  const medir = (tempo) => marcarCrescimento(comparar(grande, acoes, { agora: leituras(sete({ "mover/medio/tempo": 3, "mover/grande/tempo": tempo })) }))[1].cresceDemais;
  assert.equal(medir(45), false); // 10 vezes a quantidade, 15 vezes o tempo
  assert.equal(medir(100), true); // 33 vezes
});

test("três perdas de 8% seguidas: iguais uma a uma, e acusadas contra a referência", () => {
  const tempos = [10, 10.8, 11.66, 12.6];
  const passo = (i) => comparar(ficha, acoes, { agora: leituras(sete({ "mover/medio/tempo": tempos[i] })), anterior: leituras(sete({ "mover/medio/tempo": tempos[i - 1] })), referencia: leituras(sete({ "mover/medio/tempo": tempos[0] })) })[0].veredito;
  assert.deepEqual([1, 2, 3].map(passo), [{ anterior: "igual", referencia: "igual" }, { anterior: "igual", referencia: "igual" }, { anterior: "igual", referencia: "piorou" }]);
});

test("o piso novo pede ganho sobre a referência e nenhuma perda", () => {
  const com = (...v) => v.map((referencia) => ({ veredito: { anterior: "igual", referencia } }));
  assert.equal(pisoNovo(com("melhorou", "igual")), true);
  assert.equal(pisoNovo(com("melhorou", "piorou")), false);
  assert.equal(pisoNovo(com("igual")), false);
});

/* ---- o histórico em disco ---- */
const pasta = () => { const p = mkdtempSync(join(tmpdir(), "paperdash-teste-")); return [p, abrirHistorico(p), () => rmSync(p, { recursive: true, force: true })]; };

test("o nome da rodada sai da data, e a data tem o fuso", () => {
  assert.match(agoraIso(), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/);
  assert.equal(idDaRodada("2026-12-31T14:05:32-03:00", "quadro"), "2026-12-31_140532_quadro");
});

test("grava, lê, refaz o índice e não reescreve uma rodada", () => {
  const [p, h, apagar] = pasta(), medidas = comparar(ficha, acoes, { agora: leituras(sete({ "mover/medio/tempo": 15 })), anterior: leituras(sete({ "mover/medio/tempo": 10 })) });
  h.gravarRodada(umaRodada("2026-12-31_140532_quadro", medidas));
  h.gravarRodada(umaRodada("2026-12-31_150000_lousa", []));
  assert.throws(() => h.gravarRodada(umaRodada("2026-12-31_140532_quadro", [])), /já existe/);
  assert.equal(h.rodadas("quadro").length, 1);
  h.aceitar("quadro", "2026-12-31_140532_quadro", "a função nova vale o custo");
  h.refazerIndice();
  const indice = desembrulhar(readFileSync(join(p, "indice.js"), "utf8"));
  assert.deepEqual(indice.rodadas.map((r) => [r.modulo, r.resultado, r.aceita, r.pior]), [["quadro", "perdeu", true, 1], ["lousa", "igual", false, 0]]);
  assert.deepEqual(indice.rodadas[0].destaque, ["Mover", "tempo", 10, 15, "ms"]);
  // O painel lê o mesmo arquivo como um script comum
  let recebido;
  new Function("desempenho", readFileSync(join(p, "rodadas", "2026-12-31_140532_quadro.js"), "utf8"))({ rodada: (r) => { recebido = r; } });
  assert.equal(recebido.id, "2026-12-31_140532_quadro");
  apagar();
});

test("um arquivo cortado no meio ou de formato mais novo não derruba os outros", () => {
  const [p, h, apagar] = pasta();
  h.gravarRodada(umaRodada("2026-12-31_100000_quadro", []));
  const inteiro = readFileSync(join(p, "rodadas", "2026-12-31_100000_quadro.js"), "utf8");
  writeFileSync(join(p, "rodadas", "2026-12-31_110000_quadro.js"), inteiro.slice(0, 200));
  writeFileSync(join(p, "rodadas", "2026-12-31_120000_quadro.js"), inteiro.replace('"formato": 1', '"formato": 99'));
  assert.deepEqual(h.rodadas("quadro").map((r) => r.id), ["2026-12-31_100000_quadro"]);
  assert.equal(h.avisos.length, 2);
  apagar();
});

test("uma rodada sem veredito não serve de ponto de comparação", () => {
  const [, h, apagar] = pasta();
  h.gravarRodada(umaRodada("2026-12-31_100000_quadro", []));
  h.gravarRodada(umaRodada("2026-12-31_110000_quadro", [], { qualidade: { ok: false } }));
  assert.equal(h.ultima("quadro").id, "2026-12-31_100000_quadro");
  apagar();
});

test("a cópia do código volta igual, e a limpeza nunca toca no marco zero nem em outro módulo", () => {
  const [p, h, apagar] = pasta(), origem = join(p, "origem"), comprido = `js/modulos/quadro/${"pasta-comprida/".repeat(6)}arquivo-com-nome-comprido.js`;
  mkdirSync(join(origem, comprido, ".."), { recursive: true });
  mkdirSync(join(origem, "css"), { recursive: true });
  writeFileSync(join(origem, comprido), "const ação = 1;\n");
  writeFileSync(join(origem, "css", "a.css"), "");
  const nomes = ["marco-zero_2026-12-31.tar.gz", "quadro_aaaaaaaaaaaa.tar.gz", "quadro_bbbbbbbbbbbb.tar.gz", "quadro_antes.tar.gz", "lousa_cccccccccccc.tar.gz"];
  for (const nome of nomes) h.guardarCodigo(origem, nome);
  extrairCodigo(h.codigo("quadro_aaaaaaaaaaaa.tar.gz"), join(p, "volta"));
  assert.equal(readFileSync(join(p, "volta", comprido), "utf8"), "const ação = 1;\n");
  assert.ok(existsSync(join(p, "volta", "css", "a.css")));
  h.limparCodigo("quadro", ["quadro_bbbbbbbbbbbb.tar.gz"]);
  assert.deepEqual(readdirSync(join(p, "codigo")).sort(), [nomes[4], nomes[0], nomes[2]]);
  assert.equal(h.marcoZero(), nomes[0]);
  apagar();
});

test("a marca do código muda com o conteúdo, e não com o fim de linha", () => {
  const [p, , apagar] = pasta(), arquivo = join(p, "js/modulos/quadro", "a.js"), ler = () => marcas(p, ["js/modulos/quadro"], "quadro").modulo;
  mkdirSync(join(p, "js/modulos/quadro"), { recursive: true });
  writeFileSync(arquivo, "a\nb\n");
  const uma = ler();
  writeFileSync(arquivo, "a\r\nb\r\n");
  assert.equal(ler(), uma);
  writeFileSync(arquivo, "a\nc\n");
  assert.notEqual(ler(), uma);
  apagar();
});
