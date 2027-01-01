// O PDF pelo servidor local: o que é enviado, a resposta, o que falha e a troca de projeto no meio.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLatex, arq, plain, PNG, projeto, respirar } from "./mesa.mjs";

// `responder(dados)` conclui o pedido mais antigo; com um erro, a rede falha
function comServidor(opts) {
  const app = abrirLatex(opts), pedidos = [], espera = [];
  let desenhos = 0;
  app.L.state.engine = "pdf";
  app.L.renderPdfPreview = async () => { desenhos++; };
  app.ctx.fetch = (url, req) => new Promise((ok, no) => { pedidos.push([url, req?.body && JSON.parse(req.body)]); espera.push([ok, no]); });
  const responder = async (dados) => { const [ok, no] = espera.shift(); if (dados instanceof Error) no(dados); else ok({ ok: true, json: async () => dados }); await respirar(); };
  return { ...app, pedidos, responder, desenhos: () => desenhos };
}

test("compilar envia todos os arquivos, o principal e o compilador do projeto", async () => {
  const { L, pedidos, responder, desenhos, avisos } = comServidor({ files: [arq("m", "tese/main.tex", "x"), arq("i", "f.png", PNG)], extra: { entrypoint: "tese/main.tex", enginePreference: "xelatex" } });
  L.compile();
  const [url, body] = pedidos[0];
  assert.equal(url, "http://127.0.0.1:8766/compile");
  assert.deepEqual([body.files, body.entrypoint, body.engine], [[{ path: "tese/main.tex", content: "x", kind: "tex" }, { path: "f.png", content: PNG, kind: "image" }], "tese/main.tex", "xelatex"]);
  assert.equal(L.state.bridgeBusy, true);
  await responder({ ok: true, pdfBase64: "UERG", jobId: "j1", compileMs: 7, diagnostics: [], rawLog: "log" });
  assert.deepEqual([L.state.lastPdfBase64, L.state.lastJobId, L.state.bridgeBusy, L.state.bridgeOnline, desenhos()], ["UERG", "j1", false, true, 1]);
  assert.equal(avisos.at(-1)[1], "success");
});

test("dois cliques em Compilar fazem um pedido só", async () => {
  const { L, pedidos, responder } = comServidor();
  L.compile();
  L.compile();
  assert.equal(pedidos.length, 1);
  await responder({ ok: false });
  L.compile();
  assert.equal(pedidos.length, 2, "depois da resposta, volta a compilar");
});

test("erro no documento abre o log com a linha e mantém o PDF anterior", async () => {
  const { L, responder, el, avisos, ta } = comServidor({ files: [arq("m", "main.tex", "um\n\\erro")] });
  L.state.lastPdfBase64 = "QU5U";
  L.compile();
  await responder({ ok: false, pdfBase64: "", diagnostics: [{ severity: "erro", file: "main.tex", line: 2, message: "Undefined <b>" }], rawLog: "! Undefined" });
  assert.deepEqual([L.state.lastPdfBase64, L.state.logOpen, avisos.at(-1)[1]], ["QU5U", true, "error"]);
  assert.ok(el("latex-studio-log-body").innerHTML.includes("Undefined &lt;b&gt;"));
  assert.match(el("latex-studio-gutter").innerHTML, /is-err">2</);
  L.jumpToDiag(0);
  assert.equal(ta.value.slice(ta.selectionStart, ta.selectionEnd), "\\erro");
});

test("servidor desligado: avisa no log e libera o botão", async () => {
  const { L, responder } = comServidor();
  L.compile();
  await responder(new Error("recusado"));
  assert.deepEqual([L.state.bridgeOnline, L.state.bridgeBusy, L.state.logOpen], [false, false, true]);
  assert.match(L.state.diagnostics[0].message, /indisponível/);
});

for (const [nome, resposta] of [["pronta", { ok: true, pdfBase64: "UERG", jobId: "j", diagnostics: [] }], ["com falha", new Error("caiu")]]) {
  test(`resposta ${nome} que chega depois da troca de projeto não cai no outro`, async () => {
    const { L, responder } = comServidor();
    L.compile();
    L.enterProject();
    Object.assign(L.state, { projects: [projeto([arq("x", "main.tex")], { id: "q" })], activeProjectId: "q" });
    await responder(resposta);
    assert.deepEqual([L.state.lastPdfBase64, plain(L.state.diagnostics), L.state.bridgeBusy], ["", [], false]);
  });
}

test("no modo instantâneo, Compilar não chama o servidor", () => {
  const { L, pedidos } = comServidor();
  L.state.engine = "instant";
  L.compile();
  assert.equal(pedidos.length, 0);
});

test("exportar PDF baixa o que foi compilado", async () => {
  const { L, baixados } = comServidor();
  L.state.lastPdfBase64 = "UERG";
  L.exportAction("pdf");
  assert.deepEqual([baixados[0].type, await baixados[0].text()], ["application/pdf", "PDF"]);
});

test("do PDF para o código: acha a palavra perto da linha indicada, com ou sem acento", async () => {
  const { L } = comServidor({ files: [arq("m", "main.tex", "ação\n\n\nação aqui"), arq("c", "c.tex", "ação")] });
  let achado;
  Object.assign(L, { _pdfDoc: {}, pdfPageWords: async () => [{ norm: L.syncNorm("a¸c˜ao"), x0: 10, x1: 40, y: 50, size: 10 }], synctex: async () => ({ file: "./main.tex", line: 4 }), selectInEditor: (f, line, col, len) => { achado = [f.path, line, col, len]; } });
  await L.syncPdfToSource({ dataset: { baseWidth: 100 }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 200 }) }, 40, 96);
  assert.deepEqual(achado, ["main.tex", 3, 0, 4]);
});
