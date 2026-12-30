/* Os modelos de IA que tiram o fundo de uma imagem: a lista, baixar, desinstalar e rodar um por vez, em segundo plano
   (board-bg-worker.js). Ficam em um cache próprio, que sobrevive às versões do app (sw.js), e só vêm se a pessoa pedir. */
(() => {
  const CACHE = "paperdash-bg-ai-v1", CHOICE = "paperdash-lousa-bg-model";
  // O motor (onnxruntime-web) é do próprio app; vai para o mesmo cache junto do primeiro modelo
  const ENGINE_DIR = "vendor/onnxruntime-web/";
  const ENGINE = { main: "ort.min.mjs", mjs: "ort-wasm-simd-threaded.jsep.mjs", wasm: "ort-wasm-simd-threaded.jsep.wasm" };
  const IDLE = 150000; // sem uso por este tempo, o modelo sai da memória
  const STALLED = 60000, TOO_LONG = 300000;
  const IMAGENET = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };
  const hub = (repo, revision, file) => `https://huggingface.co/${repo}/resolve/${revision}/${file}`;

  // Endereço em uma revisão fixa, com o tamanho e o SHA-256 publicados nela: um arquivo trocado na origem não é aceito.
  // cpu: só roda no processador. output: como a saída vira opacidade (BoardBgCut.toMask)
  const LIST = [
    {
      id: "u2netp", name: "U²-Net pequeno", license: "Apache-2.0", author: "Xuebin Qin e outros", size: 4574861, input: 320, prepare: { ...IMAGENET, byPeak: true }, output: "stretch",
      url: hub("edgetools/u2netp", "25dee37ab19c5b6ad64ba6578eba63f1ae07720c", "u2netp.onnx"), sha256: "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8"
    },
    {
      id: "ormbg", name: "ORMBG", license: "Apache-2.0", author: "Maximilian Schirrmacher", size: 44315205, input: 1024, prepare: {}, output: "stretch",
      url: hub("onnx-community/ormbg-ONNX", "034e2d884afbab897e10e78fc5bb566b29533fd6", "onnx/model_quantized.onnx"), sha256: "ffbcae62a7b675d616e64cb392ee028786c4cf74f83596590fba13733ef00171"
    },
    {
      id: "birefnet-lite-512", name: "BiRefNet Lite 512", license: "MIT", author: "Peng Zheng e outros", size: 170857462, input: 512, prepare: IMAGENET, output: "sigmoid", cpu: true,
      url: hub("vikasghodke/bg-remover-512", "1aca1ff7e79f6210f09e9d142d60f59e5050e66d", "onnx/model_quantized.onnx"), sha256: "321034bcba89431615c1cdd840dfe79a21e9eb83a0f17c4e48d1ebea283fda28"
    },
    {
      id: "inspyrenet-fast", name: "InSPyReNet-fast", license: "MIT", author: "Taehun Kim", size: 190474639, input: 384, prepare: IMAGENET, output: "plain",
      url: hub("nicebots-xyz/inspyrenet-fast-onnx", "cfbcafb374d5253c7b5fc6296e0bd30e126ac3b5", "model.onnx"), sha256: "681d2777364537219441f47e07ed7c0fe2723a64304d18c7d0f58d68a95853c0"
    }
  ];

  const byId = (id) => LIST.find((m) => m.id === id) || LIST[0];
  const engineUrl = (file) => new URL(ENGINE_DIR + file, document.baseURI).href;
  const sizeText = (bytes) => `${(bytes / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: bytes < 1e7 ? 1 : 0 })} MB`;
  const open = () => {
    if (!("caches" in window)) throw new Error("Este navegador não guarda modelos. Abra o PaperDash pelo endereço normal, e não por um arquivo.");
    return caches.open(CACHE);
  };

  async function installed() {
    if (!("caches" in window) || !(await caches.has(CACHE))) return new Set();
    const urls = new Set((await (await caches.open(CACHE)).keys()).map((r) => r.url));
    return new Set(LIST.filter((m) => urls.has(m.url)).map((m) => m.id));
  }

  // Baixa contando os bytes. size: o tamanho esperado; passar dele, ou parar no meio, é erro. null se a origem não tem o arquivo
  async function download(url, { size, onBytes, cache = "no-store" }) {
    const stop = new AbortController(), cancel = () => stop.abort();
    let timer = setTimeout(cancel, STALLED);
    try {
      const response = await fetch(url, { signal: stop.signal, cache, credentials: "omit", referrerPolicy: "no-referrer" });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`o servidor respondeu ${response.status}`);
      const reader = response.body.getReader(), parts = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        clearTimeout(timer);
        timer = setTimeout(cancel, STALLED);
        total += value.length;
        if (size && total > size) { cancel(); throw new Error("o arquivo é maior do que o esperado"); }
        parts.push(value);
        onBytes?.(value.length);
      }
      if (size && total !== size) throw new Error("o arquivo veio incompleto");
      return { blob: new Blob(parts), type: response.headers.get("content-type") };
    } catch (e) {
      if (e.name === "AbortError") throw new Error("a internet parou de responder");
      if (e instanceof TypeError) throw new Error("sem internet, ou a origem do arquivo está fora do ar");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

  // O motor vem antes: sem ele, o modelo baixado não serviria para nada
  async function fetchEngine(cache) {
    for (const file of Object.values(ENGINE)) {
      const url = engineUrl(file);
      if (await cache.match(url)) continue;
      const got = await download(url, { cache: "reload" });
      if (!got) throw new Error("O motor da IA não está nesta cópia do PaperDash.");
      await cache.put(url, new Response(got.blob, { headers: { "content-type": file.endsWith(".wasm") ? "application/wasm" : "text/javascript", "content-length": String(got.blob.size) } }));
    }
  }

  // Só guarda depois de receber tudo e conferir. onProgress: de 0 a 1. Um download por vez, mesmo com a janela fechada
  let installing = false;
  async function install(id, onProgress) {
    if (installing) throw new Error("Espere o download atual terminar.");
    installing = true;
    try { await fetchModel(id, onProgress); } finally { installing = false; }
  }

  async function fetchModel(id, onProgress) {
    const model = byId(id), cache = await open();
    if (await cache.match(model.url)) return;
    await fetchEngine(cache);
    let loaded = 0;
    const got = await download(model.url, { size: model.size, onBytes: (n) => { loaded += n; onProgress?.(loaded / model.size); } })
      .catch((e) => { throw new Error(`Não foi possível baixar o ${model.name}: ${e.message}.`); });
    if (!got) throw new Error(`O arquivo do ${model.name} não está mais na origem.`);
    if (hex(await crypto.subtle.digest("SHA-256", await got.blob.arrayBuffer())) !== model.sha256) throw new Error(`O arquivo do ${model.name} não é o esperado e foi descartado.`);
    try {
      await cache.put(model.url, new Response(got.blob, { headers: { "content-type": "application/octet-stream", "content-length": String(model.size) } }));
    } catch (e) {
      throw new Error(e.name === "QuotaExceededError" ? `Não há espaço neste aparelho para o ${model.name} (${sizeText(model.size)}).` : `Não foi possível guardar o ${model.name}.`);
    }
  }

  async function uninstall(id) {
    if (runner.model === id) runner.drop();
    if ("caches" in window && (await caches.has(CACHE))) await (await caches.open(CACHE)).delete(byId(id).url);
  }

  /* ---------- rodar ---------- */

  // Um Worker, com um modelo. Um erro o encerra inteiro: a tentativa seguinte começa limpa, sem herdar uma placa quebrada
  const runner = {
    worker: null, model: null, job: null, timer: null,
    gpuBroken: false, // a placa falhou: até recarregar a página, só o processador

    drop(reason = null) {
      clearTimeout(this.timer);
      this.worker?.terminate();
      this.worker = this.model = null;
      const job = this.job;
      this.job = null;
      job?.reject(reason || new DOMException("", "AbortError"));
    },

    once(model, pixels, gpu, onStage) {
      if (this.worker && this.model !== model.id) this.drop();
      clearTimeout(this.timer);
      return new Promise((resolve, reject) => {
        const fail = (message, more) => this.drop(Object.assign(new Error(message), more));
        if (!this.worker) {
          this.worker = new Worker("./js/modulos/lousa/edicao/board-bg-worker.js", { type: "module" });
          this.model = model.id;
          this.worker.onerror = (e) => fail(`Falha ao abrir o motor da IA${e.message ? `: ${e.message}` : ""}.`, { backend: null });
          this.worker.onmessage = ({ data }) => {
            if (data.type === "stage") return this.job?.onStage?.(data.stage);
            if (data.type === "error") return fail(data.message, { backend: data.backend });
            const job = this.job;
            this.job = null;
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.drop(), IDLE);
            job?.resolve(data);
          };
        }
        this.job = { resolve, reject, onStage };
        this.timer = setTimeout(() => fail(`O ${model.name} demorou demais neste aparelho.`, { backend: null }), TOO_LONG);
        const { id, name, input, prepare, output, url, size } = model;
        this.worker.postMessage({
          model: { id, name, input, prepare, output, url, size }, gpu, cache: CACHE, pixels,
          engine: { main: engineUrl(ENGINE.main), mjs: engineUrl(ENGINE.mjs), wasm: engineUrl(ENGINE.wasm) }
        });
      });
    }
  };

  // image: { data, w, h }, RGBA. Devolve { mask, size, backend, ms }: a opacidade, de size × size pontos
  async function run(id, image, onStage) {
    if (runner.job) throw new Error("Espere o modelo que está rodando terminar.");
    const model = byId(id), gpu = !model.cpu && !runner.gpuBroken;
    if (!(await installed()).has(model.id)) throw new Error(`Instale o ${model.name} antes, pelo ícone ao lado do nome.`);
    await fetchEngine(await open()); // o cache do motor pode ter sido apagado no Armazenamento
    const pixels = () => ({ data: image.data.slice(), w: image.w, h: image.h });
    try {
      return await runner.once(model, pixels(), gpu, onStage);
    } catch (e) {
      if (!gpu || e.backend !== "webgpu") throw e;
      console.warn("A placa de vídeo falhou; tentando no processador:", e.message);
      runner.gpuBroken = true;
      onStage?.("cpu");
      return runner.once(model, pixels(), false, onStage);
    }
  }

  const read = () => { try { return localStorage.getItem(CHOICE); } catch (_) { return null; } };

  BoardEditor.bgModels = {
    CACHE, LIST, ENGINE_DIR, byId, sizeText, installed, install, uninstall, run,
    chosen: () => byId(read()).id, // o primeiro da lista é o padrão
    choose(id) { try { localStorage.setItem(CHOICE, byId(id).id); } catch (_) { /* sem espaço: vale até recarregar */ } },
    stop: () => runner.drop(),
    runner
  };
})();
