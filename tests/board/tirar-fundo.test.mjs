// Tirar o fundo de uma imagem da Lousa: as contas do recorte, o elemento ao aplicar, desfazer e restaurar, o que vai no arquivo
// exportado e o download dos modelos de IA (com rede, cache e Worker de mentira: nada é baixado).
//   node ferramentas/testar.mjs tirar-fundo
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { abrirLousa } from "./carga.mjs";

const { B, ctx, el } = abrirLousa();
const C = ctx.BoardBgCut;
ctx.ImageStore.load = async (id) => ctx.ImageStore.cache.get(id) || null;
ctx.ImageStore.url = (id) => ctx.ImageStore.cache.get(id) || null;

/* ---------- imagens de teste ---------- */
const WHITE = [255, 255, 255], BLACK = [0, 0, 0];
function image(w, h, color) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...color(x, y), 255], (y * w + x) * 4);
  return { data, w, h };
}
const at = (data, w, x, y) => [...data.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];
const cut = (img, how) => C.cutColor(img.data, img.w, img.h, { colors: [WHITE], tolerance: 10, softness: 15, ...how });
// Uma caixa preta de 2 px, vazia por dentro
const box = image(20, 20, (x, y) => (x >= 5 && x <= 14 && y >= 5 && y <= 14 && !(x >= 7 && x <= 12 && y >= 7 && y <= 12) ? BLACK : WHITE));

test("a cor do fundo vem da beirada, mesmo com o desenho encostado em um lado", () => {
  const img = image(60, 40, (x, y) => (y === 0 && x > 5 && x < 52 ? [200, 0, 0] : [250, 248, 240]));
  assert.deepEqual([...C.sampleBackground(img.data, 60, 40)], [250, 248, 240]);
  assert.equal(C.sampleBackground(new Uint8ClampedArray(400), 10, 10), null, "beirada transparente");
});

test("apenas bordas guarda o branco de dentro da caixa; toda a imagem o tira", () => {
  const edges = cut(box), all = cut(box, { everywhere: true });
  for (const out of [edges, all]) {
    assert.equal(at(out, 20, 0, 0)[3], 0);
    assert.deepEqual(at(out, 20, 5, 10), [0, 0, 0, 255], "o contorno continua inteiro");
    assert.deepEqual(at(out, 20, 6, 10), [0, 0, 0, 255]);
  }
  assert.deepEqual(at(edges, 20, 10, 10), [255, 255, 255, 255]);
  assert.deepEqual(at(edges, 20, 7, 7), [255, 255, 255, 255], "o canto de dentro, junto do contorno, também");
  assert.equal(at(all, 20, 10, 10)[3], 0);
});

test("um ponto clicado dentro da caixa também espalha o recorte", () => {
  const out = cut(box, { seeds: [[0.5, 0.5]] });
  assert.equal(at(out, 20, 10, 10)[3], 0);
  assert.equal(at(out, 20, 6, 10)[3], 255);
});

test("a beirada suavizada fica sem halo: só a cor do desenho, meio transparente", () => {
  // Um disco preto com a borda suavizada sobre branco: cada ponto cinza é uma mistura conhecida
  const part = (x, y) => Math.min(1, Math.max(0, 12 - Math.hypot(x - 20, y - 20) + 0.5));
  const img = image(41, 41, (x, y) => Array(3).fill(Math.round(255 * (1 - part(x, y)))));
  for (const everywhere of [false, true]) {
    const out = cut(img, { everywhere });
    let checked = 0;
    for (let y = 0; y < 41; y++) for (let x = 0; x < 41; x++) {
      const [r, , , a] = at(out, 41, x, y), want = part(x, y);
      if (a < 8) { assert.ok(want < 0.3, `apagou demais em ${x},${y}`); continue; }
      // Sobre preto, o que aparece é a cor vezes a opacidade: um halo passaria disto
      assert.ok(r * a / 255 < 20, `halo em ${x},${y}: ${r} com ${a}`);
      if (want > 0.3 && want < 1) { checked++; assert.ok(Math.abs(a / 255 - want) < 0.12, `${a / 255} em vez de ${want}`); }
    }
    assert.ok(checked > 20);
  }
});

test("uma cor parecida fica ou sai conforme a tolerância, e uma segunda cor soma", () => {
  const img = image(30, 10, (x) => (x < 10 ? WHITE : x < 20 ? [225, 225, 225] : [0, 90, 200]));
  const alpha = (how, x) => at(cut(img, how), 30, x, 5)[3];
  assert.equal(alpha({ tolerance: 3, softness: 2 }, 15), 255);
  assert.equal(alpha({ tolerance: 20 }, 15), 0);
  assert.equal(alpha({ tolerance: 20 }, 25), 255);
  assert.equal(alpha({ tolerance: 20, colors: [WHITE, [0, 90, 200]] }, 25), 0);
});

test("o que já era transparente continua, e uma cópia não muda a imagem de entrada", () => {
  const img = image(10, 10, () => BLACK);
  img.data[3] = 0;
  const before = img.data.slice(), out = cut(img);
  assert.equal(out[3], 0);
  assert.deepEqual(img.data, before);
  assert.deepEqual([...C.cutColor(img.data, 10, 10, { colors: [] })], [...before]);
});

test("as sobras são a caixa do que aparece", () => {
  assert.deepEqual({ ...C.bounds(cut(box), 20, 20) }, { x: 5, y: 5, w: 10, h: 10 });
  assert.equal(C.bounds(new Uint8ClampedArray(400), 10, 10), null);
});

test("a prévia de 640 px é rápida o bastante para acompanhar o slider, e o tamanho real também sai", () => {
  const photo = (w, h) => image(w, h, (x, y) => (Math.hypot(x - w / 2, y - h / 2) < h / 3 ? [x % 256, y % 256, 90] : [250 - (x % 4), 250, 250]));
  const time = (w, h) => { const img = photo(w, h), t = performance.now(); cut(img); return performance.now() - t; };
  time(640, 480);
  const small = time(640, 480), full = time(1800, 1350);
  console.log(`# prévia ${small.toFixed(0)} ms, tamanho real ${full.toFixed(0)} ms`);
  assert.ok(small < 400 && full < 4000); // folga grande: a máquina dos testes pode estar ocupada
});

/* ---------- o elemento na lousa ---------- */
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.05, `${msg || ""} ${a} e ${b}`);

test("cortar as sobras não tira o desenho do lugar, nem girado, e o contrário volta ao começo", () => {
  for (const angle of [0, 30, 90]) for (const h of [100, 160]) {
    const node = { x: 50, y: 20, w: 200, h, angle }, crop = [0.1, 0.2, 0.5, 0.25];
    const small = C.cropBox(node, 2, crop); // a imagem é 2:1; com h 160, sobra lugar em cima e embaixo
    near(small.w, 100); near(small.h, 25);
    const back = C.uncropBox({ ...small, angle }, 2 * 0.5 / 0.25, crop), shown = C.shownBox(node, 2);
    for (const k of ["x", "y", "w", "h"]) near(back[k], shown[k], `${k} com ${angle}°`);
  }
  assert.deepEqual({ ...C.cropBox({ x: 0, y: 0, w: 200, h: 100 }, 2, [0.5, 0, 0.5, 1]) }, { x: 100, y: 0, w: 100, h: 100 });
});

const plain = (v) => JSON.parse(JSON.stringify(v));
function open(node = {}) {
  ctx.ImageStore.cache.clear();
  ctx.ImageStore.cache.set("img-a", "data:image/png;base64,AAAA");
  B.board = { board_id: `f${Math.random()}`, viewport: { panX: 0, panY: 0, zoom: 1 }, nodes: [{ id: "n1", type: "image", assetId: "img-a", alt: "Foto", aspectRatio: 2, x: 0, y: 0, w: 200, h: 100, z: 1, ...node }], arrows: [], strokes: [], cadShapes: [] };
  B.resetHistory();
  B.journal();
  B.settleJournal();
  return () => plain(B.board.nodes[0]);
}
const CUT = "data:image/png;base64,BBBB", how = { mode: "canvas", sourceId: "img-a", assetId: "img-a", ratio: 2, crop: [0.5, 0, 0.5, 1] };

test("aplicar troca a imagem e guarda a original; desfazer, refazer e restaurar voltam certo", async () => {
  const node = open(), before = node();
  assert.equal(await B.applyProcessedImageAsset("n1", CUT, how), true);
  const after = node();
  assert.notEqual(after.assetId, "img-a");
  assert.equal(ctx.ImageStore.cache.get(after.assetId), CUT);
  assert.deepEqual([after.originalAssetId, after.bgRemoved, after.x, after.w, after.h, after.aspectRatio], ["img-a", { mode: "canvas", crop: [0.5, 0, 0.5, 1] }, 100, 100, 100, 1]);
  B.undo();
  assert.deepEqual(node(), before);
  B.redo();
  assert.deepEqual(node(), after);
  assert.equal(await B.restoreOriginalImage("n1"), true);
  assert.deepEqual(node(), before);
});

test("tirar o fundo de novo parte da original e do tamanho inteiro", async () => {
  const node = open();
  await B.applyProcessedImageAsset("n1", CUT, how);
  const first = node();
  await B.applyProcessedImageAsset("n1", CUT, { ...how, mode: "ai", assetId: first.assetId, crop: [0, 0, 0.25, 1] });
  const second = node();
  assert.deepEqual([second.originalAssetId, second.x, second.w, second.bgRemoved.mode], ["img-a", 0, 50, "ai"]);
  await B.applyProcessedImageAsset("n1", CUT, { ...how, assetId: second.assetId, crop: null });
  assert.deepEqual([node().x, node().w, node().aspectRatio, node().bgRemoved], [0, 200, 2, { mode: "canvas" }]);
});

test("sem espaço para gravar, ou com a imagem já trocada, nada muda na lousa", async () => {
  const node = open(), before = node();
  assert.equal(await B.applyProcessedImageAsset("n1", CUT, { ...how, assetId: "outra" }), false);
  Object.assign(ctx.DB, { available: true, saveBoardAsset: async () => { throw Object.assign(new Error("cheio"), { name: "QuotaExceededError" }); } });
  await assert.rejects(B.applyProcessedImageAsset("n1", CUT, how), /cheio/);
  ctx.DB.available = false;
  assert.deepEqual(node(), before);
});

test("sem a original no aparelho, o botão Restaurar não aparece e nada quebra", async () => {
  const node = open({ originalAssetId: "sumiu", bgRemoved: { mode: "ai" } }), before = node();
  assert.equal(B.hasOriginalImage(B.board.nodes[0]), false);
  assert.equal(await B.restoreOriginalImage("n1"), false);
  assert.deepEqual(node(), before);
  assert.equal(B.hasOriginalImage(open()() && B.board.nodes[0]), false, "imagem comum");
  await B.applyProcessedImageAsset("n1", CUT, how);
  assert.equal(B.hasOriginalImage(B.board.nodes[0]), true);
  B.contextNodeId = "n1";
  assert.deepEqual(plain(B.getRadialMenuItems("node-image").map((i) => i.id)), ["image-cut", "image-restore"]);
  // Restaurar fica só no menu circular; na barra da seleção, só Tirar fundo
  B.setSingleSelected("node", "n1");
  B.renderContextBar();
  const bar = el("board-context-bar").innerHTML;
  assert.ok(bar.includes("openImageCut(") && !bar.includes("restoreOriginalImage"));
  // No toque, dois toques na imagem escolhida abrem o menu dela; fora dela, o principal
  const pages = [], { openRadialMenuAt } = B;
  B.openRadialMenuAt = (x, y, page) => pages.push(page);
  const spot = B.board.nodes[0], inside = B.worldToScreen(spot.x + 5, spot.y + 5), outside = B.worldToScreen(spot.x + 900, spot.y);
  B.openRadialByTaps(inside.x, inside.y);
  B.openRadialByTaps(outside.x, outside.y);
  B.openRadialMenuAt = openRadialMenuAt;
  assert.deepEqual(pages, ["node-image", "main"]);
});

test("o arquivo exportado leva a imagem recortada, sem a original nem o id dela", async () => {
  open();
  await B.applyProcessedImageAsset("n1", CUT, how);
  const files = B, { readBoardFile } = files, id = B.board.nodes[0].assetId, read = vm.runInContext("BoardIndex.read", ctx);
  ctx.board = B.board;
  vm.runInContext("BoardIndex.read = () => ({ files: [{ id: 'x', name: 'L' }] })", ctx);
  files.readBoardFile = async () => B.board;
  const payload = plain(await files.boardFilePayload("x"));
  files.readBoardFile = readBoardFile;
  ctx.read = read;
  vm.runInContext("BoardIndex.read = read", ctx);
  assert.deepEqual(payload.board_assets.map((a) => a.asset_id), [id]);
  assert.ok(!JSON.stringify(payload).includes("img-a") && !("originalAssetId" in payload.board.nodes[0]));
  assert.equal(B.board.nodes[0].originalAssetId, "img-a", "a lousa aberta não perde a original");
});

/* ---------- modelos de IA ---------- */

test("entrada e saída dos modelos", () => {
  const px = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 255]);
  assert.deepEqual([...C.toTensor(px, 2)], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const dark = new Uint8ClampedArray([100, 50, 0, 255]);
  assert.deepEqual([...C.toTensor(dark, 1, { byPeak: true })], [1, 0.5, 0]);
  near(C.toTensor(dark, 1, { mean: [0.485, 0, 0], std: [0.229, 1, 1] })[0], (100 / 255 - 0.485) / 0.229);
  assert.deepEqual([...C.toMask(new Float32Array([0.25, 0.75, 0.375]), "stretch")], [0, 255, 64]);
  assert.deepEqual([...C.toMask(new Float32Array([0, 100, -100]), "sigmoid")], [128, 255, 0]);
  assert.deepEqual([...C.toMask(new Float32Array([0, 0]), "stretch")], [0, 0], "uma saída toda igual não vira figura");
  const grown = C.growMask(new Uint8ClampedArray([0, 255, 0, 255]), 2, 4, 1);
  assert.deepEqual([...grown], [0, 64, 191, 255]);
  const img = image(2, 1, () => [9, 9, 9]);
  img.data[7] = 100;
  assert.deepEqual([...C.applyMask(img.data, new Uint8ClampedArray([128, 128]))].filter((_, i) => i % 4 === 3), [128, 50]);
});

// Um cache e uma rede de mentira, com um modelo pequeno no lugar do padrão
function world({ body = Buffer.from("modelo"), engine = true } = {}) {
  const M = B.bgModels, model = M.LIST[0], had = { size: model.size, sha256: model.sha256 }, real = Buffer.from("modelo"), stored = new Map(), asked = [];
  Object.assign(model, { size: real.length, sha256: createHash("sha256").update(real).digest("hex") });
  const key = (r) => r.url || r;
  const cache = { match: async (r) => stored.get(key(r)), put: async (r, v) => void stored.set(key(r), v), delete: async (r) => stored.delete(key(r)), keys: async () => [...stored.keys()].map((url) => ({ url })) };
  Object.assign(ctx, {
    Response, AbortController, caches: { open: async () => cache, has: async () => stored.size > 0 },
    fetch: async (url) => { asked.push(url); return url.includes("vendor/") ? new Response(engine ? "motor" : "", { status: engine ? 200 : 404 }) : new Response(body); }
  });
  ctx.document.baseURI = "http://localhost/";
  return { M, model, stored, asked, close: () => { M.stop(); Object.assign(model, had); } };
}

test("o modelo só entra no cache inteiro e com o conteúdo esperado", async () => {
  const good = world(), seen = [];
  await good.M.install("u2netp", (p) => seen.push(p));
  assert.equal(seen.at(-1), 1);
  assert.deepEqual([...await good.M.installed()], ["u2netp"]);
  assert.equal(good.stored.size, 4, "o motor, em três arquivos, e o modelo");
  const asked = good.asked.length;
  await good.M.install("u2netp");
  assert.equal(good.asked.length, asked, "já instalado: não baixa de novo");
  await good.M.uninstall("u2netp");
  assert.deepEqual([...await good.M.installed()], []);
  assert.equal(good.stored.size, 3, "desinstalar tira só o modelo");
  good.close();
  for (const [body, message] of [["modelX", /não é o esperado/], ["mod", /incompleto/], ["modelo maior", /maior/]]) {
    const bad = world({ body: Buffer.from(body) });
    await assert.rejects(bad.M.install("u2netp"), message);
    assert.deepEqual([...await bad.M.installed()], []);
    bad.close();
  }
  const none = world({ engine: false });
  await assert.rejects(none.M.install("u2netp"), /motor da IA não está/);
  assert.equal(none.asked.some((u) => u.includes("huggingface")), false, "sem o motor, o modelo nem é pedido");
  none.close();
});

test("a placa falhou: outro Worker, no processador, e ela não é mais tentada", async () => {
  const w = world(), workers = [];
  await w.M.install("u2netp");
  ctx.Worker = class {
    constructor() { workers.push(this); this.asked = []; }
    postMessage(m) {
      this.asked.push(m.gpu);
      setTimeout(() => this.onmessage({ data: m.gpu ? { type: "error", backend: "webgpu", message: "quebrou" } : { type: "done", mask: new Uint8ClampedArray(1), size: 1, backend: "wasm", ms: 1 } }));
    }
    terminate() { this.gone = true; }
  };
  const img = { data: new Uint8ClampedArray(4), w: 1, h: 1 };
  assert.equal((await w.M.run("u2netp", img)).backend, "wasm");
  assert.deepEqual(workers.map((x) => [x.asked, !!x.gone]), [[[true], true], [[false], false]]);
  await w.M.run("u2netp", img);
  assert.deepEqual([workers.length, workers[1].asked], [2, [false, false]], "o mesmo Worker serve de novo");
  await assert.rejects(w.M.run("ormbg", img), /Instale o ORMBG/);
  await w.M.uninstall("u2netp");
  assert.equal(workers[1].gone, true, "desinstalar tira o modelo da memória");
  w.close();
});

test("só modelos com licença livre, em uma revisão fixa e com o conteúdo conferido", () => {
  const { LIST } = B.bgModels;
  assert.deepEqual(plain(LIST.map((m) => m.id)), ["u2netp", "ormbg", "birefnet-lite-512", "inspyrenet-fast"]);
  for (const m of LIST) assert.ok(/^(MIT|Apache-2\.0)$/.test(m.license) && /\/resolve\/[0-9a-f]{40}\//.test(m.url) && /^[0-9a-f]{64}$/.test(m.sha256), m.id);
  assert.equal(B.bgModels.chosen(), "u2netp");
});

test("o cache dos modelos tem o mesmo nome no service worker, que o guarda entre versões", () => {
  const sw = readFileSync(new URL("../../sw.js", import.meta.url), "utf8");
  assert.ok(sw.includes(`const BG_AI_CACHE = "${B.bgModels.CACHE}"`) && sw.includes("!k.startsWith(BG_AI_CACHE_PREFIX)") && sw.includes(`/${B.bgModels.ENGINE_DIR}`));
});
