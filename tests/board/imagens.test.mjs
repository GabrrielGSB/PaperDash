// Imagens na Lousa: escolher, colar, soltar, carregar do banco e o que acontece quando uma falha.
//   node tests/board/imagens.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { bloco } from "./mesa.mjs";
import { abrirTela } from "./tela.mjs";

const guardadas = new Map(), salvas = [], avisos = [], ouvintes = {};
let normalizar = async (b) => { if (b.ruim) throw new Error("imagem inválida"); return { dataUrl: `data:${b.name}`, width: b.w, height: b.h }; };
const T = abrirTela({ pagina: {
  addEventListener: (tipo, fn) => (ouvintes[tipo] ||= []).push(fn), showToast: (text, kind) => avisos.push([text, kind]),
  ImageStore: { cache: guardadas, url: (id) => (guardadas.has(id) ? `blob:${id}` : null), normalize: (b) => normalizar(b) },
  DB: { available: true, saveBoardAsset: async (a) => { salvas.push(a); }, getBoardAsset: async (id) => { if (id === "erro") throw new Error("banco"); return id === "falta" ? null : { data_url: `data:${id}` }; } }
} });
const { B, ctx, por, conferirTela, html } = T;
ctx.console = { ...console, error() {}, warn() {} };
test.after(T.fechar);
const foto = (name = "foto.png", extra) => ({ type: "image/png", w: 300, h: 200, name, ...extra });
const nos = () => B.board.nodes, soltar = (files, extra) => B.onViewportDrop({ preventDefault() {}, clientX: 200, clientY: 100, dataTransfer: { files }, ...extra });

test("a imagem entra onde foi pedida, selecionada, guardada no banco e em um passo do Desfazer", async () => {
  por();
  salvas.length = 0;
  await B.insertImageFromBlob(foto(), { x: 300, y: 200 }, "foto.png");
  const [n] = nos();
  assert.deepEqual([n.type, n.alt, n.w, n.h, n.x + n.w / 2, n.y + n.h / 2], ["image", "foto.png", 300, 200, 300, 200]);
  assert.deepEqual([salvas[0].asset_id, salvas[0].data_url, B.selectedItems[0].id, B.history.length], [n.assetId, "data:foto.png", n.id, 1]);
  assert.equal(html.querySelector("#board-nodes img").src, `blob:${n.assetId}`);
  conferirTela("inserida");
  B.undo();
  assert.equal(nos().length, 0);
  conferirTela("desfeita");
  B.redo();
  conferirTela("refeita");
});

test("o tamanho respeita a proporção e fica entre o mínimo e o máximo", async () => {
  for (const [w, h, quer] of [[4000, 2000, [360, 180]], [50, 50, [140, 140]], [200, 300, [200, 300]], [360, 0, [360, 48]]]) {
    por();
    await B.insertImageFromBlob(foto("x", { w, h }), { x: 0, y: 0 });
    if (h) assert.deepEqual([nos()[0].w, nos()[0].h], quer, `${w} × ${h}`);
    else assert.ok(nos()[0].h >= 48 && Number.isFinite(nos()[0].w), "sem altura não quebra");
  }
});

test("arquivo ruim avisa e não deixa nada na Lousa nem no Desfazer", async () => {
  por();
  await B.insertImageFromBlob(foto("ruim", { ruim: true }));
  assert.deepEqual([nos().length, B.history.length, avisos.at(-1)[1]], [0, 0, "error"]);
});

test("soltar arquivos: só as imagens entram, uma ao lado da outra; sem nenhuma, avisa", async () => {
  por();
  await soltar([foto("1"), { type: "text/plain", name: "t" }, foto("2")]);
  assert.deepEqual([...nos()].map((n) => n.alt), ["1", "2"]);
  assert.notEqual(nos()[0].x, nos()[1].x);
  por();
  await soltar([{ type: "text/plain" }]);
  assert.equal(nos().length, 0);
  assert.match(avisos.at(-1)[0], /apenas arquivos de imagem/);
});

test("colar: a imagem vem antes dos elementos copiados, e em um campo de texto não faz nada", async () => {
  B.bindGlobalEventsOnce();
  const colar = async (itens) => { let segurou = false; for (const fn of ouvintes.paste) await fn({ preventDefault() { segurou = true; }, clipboardData: { items: itens.map((f) => ({ type: f.type, getAsFile: () => f })) } }); return segurou; };
  por({ nodes: [bloco("a", 0, 0)] });
  T.escolher("a");
  B.copySelected();
  assert.equal(await colar([foto("print")]), true);
  assert.deepEqual([...nos()].map((n) => n.type), ["rect", "image"]);
  assert.equal(await colar([]), true);
  assert.deepEqual([...nos()].map((n) => n.type), ["rect", "image", "rect"], "sem imagem, cola o elemento");
  ctx.document.activeElement = { tagName: "TEXTAREA" };
  assert.equal(await colar([foto("x")]), false);
  assert.equal(nos().length, 3);
  ctx.document.activeElement = ctx.document.body;
});

test("escolher na galeria usa o lugar do menu e pode repetir o mesmo arquivo", async () => {
  por();
  B.triggerImageUpload({ x: 500, y: 300 });
  const campo = { files: [foto("1"), foto("2")], value: "c:/1" };
  await B.handleImageFileInput({ target: campo });
  assert.deepEqual([...nos()].map((n) => n.x + n.w / 2), [500, 524]);
  assert.equal(campo.value, "", "limpo, para o mesmo arquivo valer de novo");
  await B.handleImageFileInput({ target: { files: [] } });
  assert.equal(nos().length, 2);
});

test("ao abrir a Lousa, a imagem troca o aviso pelo desenho, e uma que falta não impede as outras", async () => {
  guardadas.clear();
  por({ nodes: ["falta", "erro", "boa"].map((assetId, i) => bloco(assetId, i * 320, 0, { type: "image", assetId, w: 300, h: 200, aspectRatio: 1.5 })) });
  assert.equal(html.querySelectorAll("#board-nodes img").length, 0);
  assert.ok(html.querySelector("#board-nodes").innerHTML.includes("Carregando imagem"));
  await B.hydrateBoardAssets();
  assert.deepEqual(html.querySelectorAll("#board-nodes img").map((i) => i.src), ["blob:boa"]);
  conferirTela("carregadas");
});

test("a cópia usa a mesma imagem guardada, e a proporção original volta", async () => {
  por();
  await B.insertImageFromBlob(foto(), { x: 300, y: 200 });
  salvas.length = 0;
  B.duplicateSelected();
  assert.equal(nos()[0].assetId, nos()[1].assetId);
  assert.equal(salvas.length, 0);
  nos()[0].h = 700;
  B.resetImageAspect(nos()[0].id);
  assert.equal(nos()[0].h, 200);
  conferirTela("proporção");
});

test("a imagem copiada: o que dizer quando não há nenhuma ou o navegador não deixa", async () => {
  const ler = async (clipboard) => { ctx.navigator.clipboard = clipboard; const r = await ctx.BoardImageHold.read(); return r.reason || r.blob; };
  assert.equal(await ler(undefined), "sem-acesso");
  assert.equal(await ler({ read: async () => { throw new Error("não"); } }), "bloqueada");
  assert.equal(await ler({ read: async () => [{ types: ["text/plain"] }] }), "vazia");
  assert.equal(await ler({ read: async () => [{ types: ["text/html", "image/png"], getType: async (t) => `blob ${t}` }] }), "blob image/png");
});

/* ---------- defeitos que não podem voltar ---------- */

test("várias imagens sem lugar escolhido não ficam uma escondida atrás da outra", async () => {
  por();
  await B.handleImageFileInput({ target: { files: [foto("1"), foto("2")] } });
  assert.notDeepEqual([nos()[0].x, nos()[0].y], [nos()[1].x, nos()[1].y]);
  por();
  B.bindGlobalEventsOnce();
  const itens = [foto("3"), foto("4")].map((f) => ({ type: f.type, getAsFile: () => f }));
  for (const fn of ouvintes.paste) await fn({ preventDefault() {}, clipboardData: { items: itens } });
  assert.notDeepEqual([nos()[0].x, nos()[0].y], [nos()[1].x, nos()[1].y], "coladas");
});

test("trocar de lousa enquanto a imagem carrega não a põe na outra", async () => {
  const antes = normalizar;
  let pronta;
  normalizar = () => new Promise((resolve) => { pronta = resolve; });
  try {
    por();
    const pedido = B.insertImageFromBlob(foto(), { x: 0, y: 0 });
    por().board_id = "outra";
    pronta({ dataUrl: "data:x", width: 300, height: 200 });
    await pedido;
    assert.equal(nos().length, 0);
  } finally { normalizar = antes; }
});
