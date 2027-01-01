// O painel de desempenho (ferramentas/desempenho/painel/): as contas, as telas e o índice que ele lê, sem navegador.
//   node tests/js/desempenho-painel.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { openPage } from "../componentes/pagina.mjs";
import { MODULOS, abrirHistorico, copiarPainel, desembrulhar } from "../../ferramentas/desempenho/historico.mjs";

const pasta = new URL("../../ferramentas/desempenho/painel/", import.meta.url), ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL("contas.js", pasta), "utf8"), ctx);
const C = ctx.PainelContas, plain = (v) => JSON.parse(JSON.stringify(v)), perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

const medida = (acao, agora, anterior, referencia, extra = {}) => ({ acao, nome: acao[0].toUpperCase() + acao.slice(1), tamanho: "medio", n: 200, volumeUnidade: "cartões", medida: "tempo", tipo: "tempo", unidade: "ms", sentido: "menor", limite: 50, agora, anterior, referencia, veredito: { anterior: "igual", referencia: "igual" }, ...extra });
const ZERO = { rodada: null, marcoZero: true }, lado = (rodada) => ({ rodada, marcoZero: false });
const rodada = (id, medidas, referencia, anterior, extra = {}) => ({ formato: 1, id, modulo: "quadro", nome: "Quadro", quando: `2027-01-0${id}T10:00:00-03:00`, completo: false, codigo: { versao: "1.0.0" }, maquina: { id: "a" }, qualidade: { ok: true }, lados: { referencia, anterior }, saldo: { anterior: 1, marcoZero: 1, incluiNaoMedidas: false }, medidas, ...extra });
const linha = (modulo, extra = {}) => ({ id: `x_${modulo}`, modulo, nome: modulo, quando: "2027-01-02T10:00:00-03:00", versao: "1.0.0", maquina: "a", ok: true, completo: false, marcoZero: false, resultado: "igual", aceita: false, saldo: { anterior: 1, marcoZero: 1, incluiNaoMedidas: false }, destaque: null, ateOndeVai: null, ...extra });

test("as frases: o ganho, a perda e o que é só variação", () => {
  assert.equal(C.ritmo(1.66).texto, "66% mais lento");
  assert.deepEqual(plain(C.ritmo(0.82)), { estado: "ganhou", texto: "18% mais rápido" });
  assert.deepEqual(plain(C.ritmo(1.03, 0.05)), { estado: "igual", texto: "3% mais lento, dentro da variação" });
  assert.equal(C.ritmo(1.001, 0.05).texto, "igual");
  assert.equal(C.frase(medida("abrir", 68, 41, 41)), "Abrir ficou 66% mais lento");
  assert.equal(C.frase(medida("mover", 2, 1, 1, { medida: "gravacoes", tipo: "contagem", unidade: "gravações" })), "Mover passou de 1 para 2 gravações");
  assert.equal(C.frase(medida("novo", 2, null, null)), "Novo: medido pela primeira vez");
});

test("as datas mostram o ano só quando não é o de agora", () => {
  const em2027 = new Date(2027, 5, 1);
  assert.equal(C.data("2027-01-01T02:10:28-03:00", em2027), "1 jan, 02:10");
  assert.equal(C.data("2026-12-31", em2027), "31 dez 2026");
  assert.equal(C.data(null, em2027), "");
});

test("a abertura: quem perdeu vem primeiro, e quem nunca foi medido vem por último", () => {
  const rodadas = [linha("lousa", { saldo: { anterior: 0.7, marcoZero: 0.7 }, resultado: "ganhou" }), linha("quadro", { saldo: { anterior: 1.02, marcoZero: 0.99 } }), linha("pdf", { saldo: { anterior: 1.3, marcoZero: 1.3 }, resultado: "perdeu", destaque: ["Abrir", "tempo", 41, 68.1, "ms"] }), linha("latex", { saldo: { anterior: 1.2, marcoZero: 1.2 }, resultado: "perdeu", aceita: true }), linha("spice", { ok: false })];
  const lista = C.modulos({ marcoZero: "2026-12-31", modulos: ["musica", "quadro", "lousa"].map((id) => ({ id, nome: id })), rodadas });
  assert.deepEqual(plain(lista.map((m) => [m.id, m.estado])), [["pdf", "perdeu"], ["spice", "sem-veredito"], ["lousa", "ganhou"], ["latex", "aceita"], ["quadro", "igual"], ["musica", "nunca"]]);
  assert.equal(lista[0].pior.texto, "41 → 68,1 ms");
  const frase = (l) => C.resumo(l).map((p) => p.texto).join("");
  assert.equal(frase(lista), "Desde o marco zero, 1 módulo ganhou desempenho, 2 perderam e 1 está igual.");
  assert.equal(frase(lista.filter((m) => m.id === "quadro")), "Desde o marco zero, 1 módulo está igual.");
  assert.equal(frase(C.modulos({ rodadas: [] })), "Ainda não há medições.");
});

test("a linha do módulo começa em 100, e a medição sem veredito não entra nela", () => {
  const [m] = C.modulos({ marcoZero: "2026-12-31", rodadas: [linha("quadro", { id: "a", saldo: { anterior: 1.1, marcoZero: 1.1 } }), linha("quadro", { id: "b", ok: false }), linha("quadro", { id: "c", saldo: { anterior: 0.8, marcoZero: 0.88, incluiNaoMedidas: true }, novoPiso: "vale" })] });
  assert.deepEqual(plain(m.pontos.map((p) => [p.id, Math.round(p.indice), !!p.tracejado])), [["marco-zero", 100, false], ["a", 110, false], ["c", 88, true]]);
  assert.equal(m.pontos[2].novoPiso, "vale");
  assert.equal(m.medicoes, 3);
  const [nasceu] = C.modulos({ marcoZero: "2026-12-31", rodadas: [linha("novo", { marcoZero: true, saldo: { anterior: null, marcoZero: 1 } })] });
  assert.deepEqual([nasceu.estado, nasceu.pontos.length, nasceu.saldo], ["marco-zero", 1, null]); // o primeiro ponto é ela mesma
});

// Feito à mão. Abrir: 10 no zero. Rodada 1: 8 → 80, e vira o piso. Rodada 2: 12 contra 8 → 1,5 × 80 = 120, e vira o piso.
// Rodada 3: 6 contra 12 → 0,5 × 120 = 60, e vira o piso. Rodada 4: 9 contra 6 → 1,5 × 60 = 90.
// Buscar nasce na rodada 2, com 20 → 100. Rodada 3: 10 contra 20 → 50. Rodada 4: 15 contra 10 → 75.
const QUATRO = [
  rodada("1", [medida("abrir", 8, 10, 10)], ZERO, ZERO),
  rodada("2", [medida("abrir", 12, 8, 8), medida("buscar", 20, null, null)], lado("1"), lado("1")),
  rodada("3", [medida("abrir", 6, 12, 12), medida("buscar", 10, 20, 20)], lado("2"), lado("2")),
  rodada("4", [medida("abrir", 9, 6, 6), medida("buscar", 15, 10, 10)], lado("3"), lado("3"), { maquina: { id: "b" } })
];

test("o histórico de uma ação: três pisos seguidos e uma ação nova no meio", () => {
  const indices = (acao) => C.historicoDaMedida(QUATRO, `${acao}/medio/tempo`).map((p) => p.indice);
  [80, 120, 60, 90].forEach((v, i) => perto(indices("abrir")[i], v));
  [100, 50, 75].forEach((v, i) => perto(indices("buscar")[i], v));
});

test("a ação nova sem piso segue a rodada anterior", () => {
  const r = [rodada("1", [medida("abrir", 10, 10, 10)], ZERO, ZERO), rodada("2", [medida("nova", 4, null, null)], ZERO, lado("1")), rodada("3", [medida("nova", 6, 4, null)], ZERO, lado("2"))];
  assert.deepEqual(plain(C.historicoDaMedida(r, "nova/medio/tempo").map((p) => p.indice)), [100, 150]);
});

test("comparar: medido junto usa o veredito, e de longe é estimado pelo índice", () => {
  const junto = C.comparar(QUATRO, "2", "3");
  assert.equal(junto.junto, true);
  const longe = C.comparar(QUATRO, "1", "3"); // abrir: 60 ÷ 80 = 0,75
  assert.equal(longe.junto, false);
  perto(longe.ganhos[0].razao, 0.75);
  assert.deepEqual(plain(longe.novas.map((x) => x.m.acao)), ["buscar"]);
  const doZero = C.comparar(QUATRO, C.ZERO, "2"); // 120 ÷ 100
  assert.equal(doZero.junto, false);
  perto([...doZero.iguais, ...doZero.perdas].find((x) => x.m.acao === "abrir").razao, 1.2);
  assert.equal(C.comparar(QUATRO, C.ZERO, "1").junto, true);
  assert.equal(C.comparar(QUATRO, "nada", "1"), null);
});

test("computadores diferentes: os tempos ficam de fora, e as contagens valem", () => {
  const conta = (n) => medida("mover", n, n, n, { medida: "gravacoes", tipo: "contagem", unidade: "gravações" });
  const a = rodada("1", [medida("abrir", 5, 5, 5), conta(1)], ZERO, ZERO), b = rodada("3", [medida("abrir", 50, 50, 50), conta(2)], ZERO, lado("2"), { maquina: { id: "b" } });
  const r = C.comparar([a, b], "1", "3");
  assert.equal(r.outraMaquina, true);
  assert.deepEqual(plain([r.perdas.map((x) => x.m.acao), r.iguais, r.novas]), [["mover"], [], []]);
});

test("as medidas separadas pelo que aconteceu, com a maior diferença primeiro", () => {
  const v = (anterior, referencia = "igual") => ({ veredito: { anterior, referencia } });
  const r = rodada("1", [medida("a", 13, 10, 10, v("piorou")), medida("b", 30, 10, 10, v("piorou")), medida("c", 5, 10, 10, v("melhorou")), medida("d", 11, 10, 8, v("igual", "piorou")), medida("e", 1, null, null, v("nao-comparavel"))], ZERO, ZERO);
  const s = C.separar(r);
  assert.deepEqual(plain([s.perdas, s.ganhos, s.iguais, s.novas].map((l) => l.map((m) => m.acao))), [["b", "a"], ["c"], ["d"], ["e"]]);
  assert.deepEqual(plain(C.abaixoDoPiso(r).map((m) => m.acao)), ["d"]);
  assert.equal(C.limites(r)[0].m.acao, "b");
});

test("o selo: uma ação que piorou deixa perdeu, mesmo com a média igual", () => {
  const s = (resultado, anterior, extra) => C.selo(linha("quadro", { resultado, saldo: { anterior, marcoZero: 1 }, ...extra })).texto;
  assert.deepEqual([s("perdeu", 1.12), s("perdeu", 1.01), s("perdeu", 1.12, { aceita: true }), s("ganhou", 0.7), s("igual", 1.02), s("igual", 1), s("igual", 1, { ok: false })], ["perdeu 12%", "perdeu", "perda aceita", "ganhou 30%", "dentro da variação", "igual", "sem veredito"]);
  assert.equal(C.desdeOZero(0.82).forte, "18% mais rápido");
  assert.equal(C.desdeOZero(0.99).apoio, "99 de 100 · dentro da variação");
});

test("os passos da busca de até onde vai", () => {
  const r = { ateOndeVai: { a: { n: 800, parou: { com: 1600 } }, b: { n: 3000, parou: null }, c: { n: 0, parou: { com: 50 } } }, medidas: [{ volume: "a", tamanho: "medio", n: 200 }, { volume: "b", tamanho: "medio", n: 1000 }] };
  assert.deepEqual(plain(["a", "b", "c"].map((v) => C.passos(r, v).map((p) => (p.bom ? p.n : -p.n)))), [[200, 400, 800, -1600], [1000, 2000, 3000], [-50]]);
});

/* ---- as telas, em uma página de mentira ---- */
const MAL = "<img src=x onerror=alert(1)>";
const maquina = { id: "a", cpu: "Core i3", nucleos: 4, memoriaGB: 11.8, node: "26", energia: "tomada" };
const inteira = (id, medidas, extra = {}) => ({ ...rodada(id, medidas.map((m) => ({ grupo: "acoes", volume: "cartoes", ...m })), ZERO, ZERO), id: `2027-01-0${id}_100000_quadro`, maquina, codigo: { versao: "1.0.0", commit: "abc", semCommit: false }, qualidade: { ok: true, refeitos: 0 }, ateOndeVai: {}, naoMede: ["as animações"], avisos: [], ...extra });
const DUAS = [
  inteira("1", [medida("abrir", 10, 10, 10), medida("mover", 5, 5, 5)]),
  inteira("2", [medida("abrir", 20, 10, 10, { veredito: { anterior: "piorou", referencia: "piorou" } }), medida("mover", 60, 61, 61, { tamanho: "grande", n: 2000, cresceDemais: true, crescimento: { quantidade: 10, tempo: 33 } }), medida("mover", 2, 1, 1, { medida: "gravacoes", tipo: "contagem", unidade: "gravações", limite: null, veredito: { anterior: "piorou", referencia: "piorou" } })],
    { completo: true, ateOndeVai: { cartoes: { n: 800, unidade: "cartões", parou: { acao: "mover", nome: "Mover", com: 1600, ms: 52.4, limite: 50 } } }, saldo: { anterior: 1.3, marcoZero: 1.3, incluiNaoMedidas: true } })
];

// Abre a página com os arquivos dados, no endereço pedido. Um arquivo que não está na lista falha, como no disco
async function abrirPainel(arquivos, hash = "", { tema = {} } = {}) {
  const p = openPage({ storage: tema, extras: { location: { hash } } }), { doc, context } = p, pedidos = [];
  doc.createElementNS = (_, tag) => doc.createElement(tag);
  doc.documentElement = doc.createElement("html");
  const vmctx = vm.createContext(context);
  doc.head = { appendChild(s) { pedidos.push(s.src); const texto = arquivos[s.src]; if (texto === undefined) return void queueMicrotask(() => s.onerror()); try { vm.runInContext(texto, vmctx); } catch { /* o navegador só registra o erro */ } queueMicrotask(() => s.onload()); } };
  const pagina = p.add('<div id="pagina"></div>'), classe = Object.getPrototypeOf(pagina);
  classe.showModal = function () { this.aberta = true; };
  classe.close = function () { p.send(this, "close"); };
  classe.removeAttribute = function (nome) { this.attrs.delete(nome); };
  for (const f of ["contas", "leitura", "pecas", "graficos", "telas"]) vm.runInContext(readFileSync(new URL(`${f}.js`, pasta), "utf8"), vmctx, { filename: f });
  await vmctx.PainelTelas.pronto;
  const ir = async (novo) => { context.location.hash = novo; await vmctx.PainelTelas.abrir(); };
  return { ...p, pagina, pedidos, ir, texto: () => pagina.textContent, achar: (s) => pagina.querySelectorAll(s), clicar: (e) => p.send(e, "click") };
}
// Os arquivos como o comando os grava
function gravados(rodadas, { aceite = null, mexer } = {}) {
  const [p, apagar] = temporaria(), h = abrirHistorico(join(p, "dados"));
  mkdirSync(join(p, "dados", "codigo"), { recursive: true });
  writeFileSync(join(p, "dados", "codigo", "marco-zero_2026-12-31.tar.gz"), "");
  for (const r of rodadas) h.gravarRodada(r);
  if (aceite) h.aceitar("quadro", rodadas.at(-1).id, aceite);
  h.refazerIndice();
  mexer?.(p);
  const arquivos = { "dados/indice.js": readFileSync(join(p, "dados", "indice.js"), "utf8") };
  for (const f of readdirSync(join(p, "dados", "rodadas"))) arquivos[`dados/rodadas/${f}`] = readFileSync(join(p, "dados", "rodadas", f), "utf8");
  apagar();
  return arquivos;
}

test("a abertura mostra o módulo medido, a pior ação e os que faltam, lendo só o índice", async () => {
  const t = await abrirPainel(gravados(DUAS));
  assert.deepEqual(t.pedidos, ["dados/indice.js"]);
  assert.match(t.texto(), /Desde o marco zero, 1 módulo perdeu desempenho\./);
  assert.match(t.texto(), /30% mais lento que no marco zero/);
  assert.match(t.texto(), /A pior: Abrir \(10 → 20 ms\)|A pior: Mover \(1 → 2 gravações\)/);
  assert.match(t.texto(), /1 de 14 módulos medidos/);
  assert.equal(t.achar("a.modulo").length, 1);
  assert.equal(t.achar("a.modulo")[0].getAttribute("href"), "#modulo/quadro");
  const pilulas = t.achar(".nao-medidos .pilula");
  assert.equal(pilulas.length, 13);
  t.clicar(pilulas[0]);
  assert.match(t.texto(), /node ferramentas\/desempenho\.mjs lousa/);
});

test("a tela do módulo: medições, limite, até onde aguenta e o que cresce rápido", async () => {
  const t = await abrirPainel(gravados(DUAS), "#modulo/quadro");
  assert.equal(t.achar(".medicao").length, 2);
  assert.match(t.texto(), /Perderam \(2\)/); // a mais nova já vem aberta
  assert.match(t.texto(), /100% mais lento/);
  assert.match(t.texto(), /1 → 2/);
  assert.match(t.texto(), /60 de 50 ms/);
  assert.match(t.texto(), /passou do limite/);
  assert.match(t.texto(), /vai bem até 800/);
  assert.match(t.texto(), /Com 1\.600, “Mover” passa do limite \(52,4 de 50 ms\)/);
  assert.match(t.texto(), /10× mais cartões → 33× mais tempo/);
  assert.match(t.texto(), /as animações/);
  assert.equal(t.achar("h1")[0].textContent, "Quadro");
});

test("os filtros valem para as medições e para como está hoje", async () => {
  const t = await abrirPainel(gravados(DUAS), "#modulo/quadro"), volume = t.achar("select")[0];
  volume.value = "cartoes/grande";
  t.send(volume, "change");
  assert.doesNotMatch(t.achar(".colunas")[0].textContent, /Abrir/);
  assert.match(t.achar(".hoje")[0].textContent, /60 de 50 ms/);
});

test("o gráfico anda com as setas, e Enter abre a medição", async () => {
  const t = await abrirPainel(gravados(DUAS), "#modulo/quadro"), g = t.achar(".grafico")[0], dica = () => t.achar(".dica")[0];
  assert.equal(dica().hidden, true);
  t.send(g, "keydown", { key: "End" });
  assert.match(dica().textContent, /2 jan, 10:00 · 1\.0\.0perdeu 30%Saldo 130inclui mudanças não medidas/);
  t.send(g, "keydown", { key: "Home" });
  assert.match(dica().textContent, /Marco zero/);
  t.send(g, "keydown", { key: "ArrowRight" });
  t.send(g, "keydown", { key: "Enter" });
  assert.equal(t.achar(".cabeca")[1].getAttribute("aria-expanded"), "true"); // a mais antiga é a segunda da lista
  t.send(g, "keydown", { key: "Escape" });
  assert.equal(dica().hidden, true);
});

test("o gráfico troca o módulo por ações, em índice ou em milissegundos", async () => {
  const t = await abrirPainel(gravados(DUAS), "#modulo/quadro"), caixa = t.achar(".seletor input")[0];
  caixa.checked = true;
  t.send(caixa, "change");
  assert.equal(t.achar(".legenda").length, 1);
  t.clicar(t.achar(".segmentado button")[1]);
  assert.match(t.texto(), /Dias diferentes não se comparam/);
});

test("comparar: do marco zero à última, e ao contrário a perda vira ganho", async () => {
  const t = await abrirPainel(gravados(DUAS), "#comparar/quadro"), blocos = () => t.achar(".bloco b").map((b) => b.textContent);
  assert.match(t.texto(), /medido junto/);
  assert.deepEqual(blocos(), ["2", "0", "1"]);
  t.clicar(t.achar(".escolha button")[0]);
  assert.deepEqual(blocos(), ["0", "2", "1"]);
  const [de, para] = t.achar("select");
  de.value = para.value;
  t.send(de, "change");
  assert.match(t.texto(), /Escolha duas medições diferentes/);
});

test("nomes e motivos com código entram como texto", async () => {
  const ruim = inteira("2", [medida("abrir", 20, 10, 10, { nome: MAL, veredito: { anterior: "piorou", referencia: "piorou" } })], { nome: MAL, naoMede: [MAL], saldo: { anterior: 1.3, marcoZero: 1.3 } });
  const arquivos = gravados([DUAS[0], ruim], { aceite: MAL });
  for (const hash of ["", "#modulo/quadro", "#comparar/quadro"]) {
    const t = await abrirPainel(arquivos, hash);
    assert.ok(t.texto().includes(MAL), hash || "abertura");
    assert.equal(t.achar("img").length, 0);
  }
  for (const f of ["pecas", "graficos", "telas"]) assert.doesNotMatch(readFileSync(new URL(`${f}.js`, pasta), "utf8").replace(/\/\/.*/g, ""), /innerHTML|insertAdjacentHTML/);
});

test("vazios e erros: cada um diz o que houve", async () => {
  assert.match((await abrirPainel({})).texto(), /A lista de medições não foi encontrada/);
  assert.match((await abrirPainel({ "dados/indice.js": 'desempenho.indice({"formato":1,"rodadas":[]});' })).texto(), /Ainda não há medições/);
  assert.match((await abrirPainel({ "dados/indice.js": 'desempenho.indice({"formato":9,"rodadas":[]});' })).texto(), /Esta página está antiga/);
  const arquivos = gravados(DUAS);
  assert.match((await abrirPainel(arquivos, "#modulo/nada")).texto(), /Módulo não encontrado/);
  assert.match((await abrirPainel(arquivos, "#modulo/lousa")).texto(), /Lousa ainda não foi medido/);
  arquivos[`dados/rodadas/${DUAS[0].id}.js`] = "desempenho.rodada({ \"form";
  const cortada = await abrirPainel(arquivos, "#modulo/quadro");
  assert.match(cortada.texto(), /Não consegui ler 1 medição: 2027-01-01_100000_quadro/);
  assert.match(cortada.texto(), /100% mais lento/); // a outra aparece
});

test("uma rodada sem veredito e a tela só com o marco zero", async () => {
  const semVeredito = { ...DUAS[1], qualidade: { ok: false, refeitos: 5 } };
  const t = await abrirPainel(gravados([DUAS[0], semVeredito]), "#modulo/quadro");
  assert.match(t.texto(), /O computador estava ocupado/);
  const nova = inteira("1", [medida("abrir", 10, null, null, { veredito: { anterior: "nao-comparavel", referencia: "nao-comparavel" } })], { marcoZero: true, lados: { anterior: null, referencia: null }, saldo: { anterior: null, marcoZero: 1 } });
  const so = gravados([nova]);
  assert.match((await abrirPainel(so)).texto(), /Marco zero medido\. A próxima medição/);
  assert.match((await abrirPainel(so, "#modulo/quadro")).texto(), /Novas \(1\)/);
  assert.match((await abrirPainel(so, "#comparar/quadro")).texto(), /são precisas duas medições/);
});

test("trocar de tela pelo endereço, o tema guardado e o glossário", async () => {
  const t = await abrirPainel(gravados(DUAS));
  await t.ir("#modulo/quadro");
  assert.match(t.achar("h1")[0].textContent, /^Quadro$/);
  await t.ir("");
  assert.equal(t.achar("a.modulo").length, 1);
  t.clicar(t.achar(".topo button")[1]);
  assert.equal(t.doc.documentElement.getAttribute("data-tema"), "escuro");
  assert.equal(t.saved.get("paperdash-painel-tema"), "escuro");
  t.clicar(t.achar(".topo button")[0]);
  const janela = t.body.querySelector("dialog");
  assert.match(janela.textContent, /Marco zero.*Saldo.*Margem/);
  t.clicar(janela.querySelector(".fechar"));
  assert.equal(t.body.querySelector("dialog"), null);
});

test("300 medições de 14 módulos abrem em menos de 1 segundo", async () => {
  const rodadas = Array.from({ length: 300 }, (_, i) => linha(Object.keys(MODULOS)[i % 14], { id: `2027-01-02_${100000 + i}_x`, saldo: { anterior: 1, marcoZero: 1 + (i % 9) / 20 } }));
  const t0 = performance.now(), t = await abrirPainel({ "dados/indice.js": `desempenho.indice(${JSON.stringify({ formato: 1, marcoZero: "2026-12-31", modulos: [], avisos: [], rodadas })});` });
  assert.equal(t.achar("a.modulo").length, 14);
  assert.equal(t.achar(".compactos").length, 1);
  assert.ok(performance.now() - t0 < 1000);
});

/* ---- o que o comando grava para ele ---- */
const temporaria = () => { const p = mkdtempSync(join(tmpdir(), "paperdash-painel-")); return [p, () => rmSync(p, { recursive: true, force: true })]; };

test("o índice traz os módulos, os motivos, os pisos e o que não abriu", () => {
  const [p, apagar] = temporaria(), h = abrirHistorico(join(p, "dados"));
  const r = { ...rodada("1", [medida("abrir", 20, 10, 10, { veredito: { anterior: "piorou", referencia: "piorou" }, cresceDemais: true })], ZERO, ZERO), id: "2027-01-01_100000_quadro" };
  h.gravarRodada(r);
  writeFileSync(join(p, "dados", "rodadas", "2027-01-02_100000_quadro.js"), "desempenho.rodada({ \"forma");
  h.aceitar("quadro", r.id, "<b>vale</b>");
  h.gravarReferencias("quadro", [{ marcoZero: true, rodada: null }, { marcoZero: false, rodada: r.id, motivo: "novo ponto" }]);
  h.refazerIndice();
  const i = desembrulhar(readFileSync(join(p, "dados", "indice.js"), "utf8"));
  assert.deepEqual([i.rodadas.length, i.rodadas[0].motivo, i.rodadas[0].novoPiso, i.rodadas[0].crescem, i.avisos.length, i.modulos.length], [1, "<b>vale</b>", "novo ponto", 1, 1, Object.keys(MODULOS).length]);
  apagar();
});

test("todo módulo do app está na lista do painel", () => {
  const pastas = readdirSync(new URL("../../js/modulos/", import.meta.url)).filter((n) => !["_modelo", "desempenho"].includes(n));
  assert.deepEqual(pastas.filter((n) => !MODULOS[n]), []);
  assert.deepEqual(Object.keys(MODULOS).filter((n) => n !== "base" && !pastas.includes(n)), []);
});

test("a página é copiada para junto dos dados, e só quando a pasta se chama dados", () => {
  const [p, apagar] = temporaria();
  mkdirSync(join(p, "outra"));
  copiarPainel(join(p, "outra"));
  assert.deepEqual(readdirSync(p), ["outra"]);
  copiarPainel(join(p, "dados"));
  assert.ok(existsSync(join(p, "painel", "contas.js")));
  apagar();
});

test("com 300 medições, a abertura é calculada em um instante", () => {
  const rodadas = Array.from({ length: 300 }, (_, i) => linha(Object.keys(MODULOS)[i % 14], { id: `r${i}` })), t = performance.now();
  C.resumo(C.modulos({ marcoZero: "2026-12-31", rodadas }));
  assert.ok(performance.now() - t < 200);
});
