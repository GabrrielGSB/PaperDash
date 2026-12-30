/* Roda um modelo de IA em segundo plano e devolve a opacidade de cada ponto da imagem. Quem o chama é board-bg-models.js, que o
   encerra se algo falhar. Recebe o endereço do motor e o nome do cache do modelo; não busca nada fora do app. */
import "./board-bg-cut.js";

let ort = null, session = null, loaded = null;

const STAGES = { engine: "abrir o motor da IA", model: "abrir o modelo", run: "calcular o recorte" };

async function openEngine(engine) {
  if (ort) return;
  ort = await import(engine.main);
  // Uma thread: sem os cabeçalhos COOP e COEP, o navegador não deixa dividir a memória entre várias
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = { mjs: engine.mjs, wasm: engine.wasm };
  ort.env.logLevel = "error";
}

async function openModel(model, cacheName, backend) {
  if (session && loaded === `${model.id} ${backend}`) return;
  await session?.release();
  session = null;
  const stored = await (await caches.open(cacheName)).match(model.url);
  if (!stored) throw new Error("ele não está mais instalado");
  const bytes = new Uint8Array(await stored.arrayBuffer());
  if (bytes.length !== model.size) throw new Error("o arquivo guardado está incompleto; desinstale e instale de novo");
  session = await ort.InferenceSession.create(bytes, { executionProviders: [backend], graphOptimizationLevel: "all" });
  loaded = `${model.id} ${backend}`;
}

// A imagem no tamanho do modelo, sem guardar a proporção: é assim que eles foram treinados. O transparente vira branco
function resize({ data, w, h }, size) {
  const from = new OffscreenCanvas(w, h), to = new OffscreenCanvas(size, size), ctx = to.getContext("2d", { willReadFrequently: true });
  from.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(from, 0, 0, size, size);
  return ctx.getImageData(0, 0, size, size).data;
}

self.onmessage = async ({ data: { model, gpu, cache, pixels, engine } }) => {
  let stage = "engine", backend = "wasm";
  const enter = (name) => { stage = name; postMessage({ type: "stage", stage: name }); };
  try {
    const started = performance.now(), { BoardBgCut } = self, size = model.input;
    if (gpu && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null)) backend = "webgpu";
    enter("engine");
    await openEngine(engine);
    enter("model");
    await openModel(model, cache, backend);
    enter("run");
    const input = new ort.Tensor("float32", BoardBgCut.toTensor(resize(pixels, size), size, model.prepare), [1, 3, size, size]);
    const results = await session.run({ [session.inputNames[0]]: input }, [session.outputNames[0]]);
    const result = results[session.outputNames[0]], values = await result.getData();
    if (values.length !== size * size) throw new Error("a resposta do modelo tem outro tamanho");
    const mask = BoardBgCut.toMask(values, model.output);
    result.dispose?.();
    postMessage({ type: "done", mask, size, backend, ms: performance.now() - started }, [mask.buffer]);
  } catch (e) {
    const memory = e instanceof RangeError || /memory|allocat|bad_alloc/i.test(e?.message || "");
    postMessage({ type: "error", backend, message: `Não foi possível ${STAGES[stage]} (${model.name})${memory ? ": falta memória neste aparelho. O modo Rápido continua funcionando." : `: ${e?.message || e}`}` });
  }
};
