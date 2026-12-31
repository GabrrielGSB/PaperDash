/* Arquivo do computador vinculado a um texto do app: escolher, lembrar o acesso neste aparelho e reler. Nunca escreve no arquivo.
   Só o Chrome e o Edge de computador têm esse acesso. Quem usa guarda o { id, name } junto do seu texto e decide o que fazer
   quando os dois mudam. O acesso fica em um banco próprio deste aparelho e não vai no backup. */
(function () {
  const DB_NAME = "PaperDashArquivosVinculados";
  const STORE = "arquivos";
  const ACCEPT = [".md", ".markdown", ".txt"];
  const cache = new Map();
  let opening = null;

  function database() {
    opening ||= new Promise((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    return opening;
  }

  // Uma operação no banco. Sem banco (janela privada, por exemplo), o vínculo vale só enquanto a página está aberta
  async function store(mode, run) {
    try {
      const db = await database();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const request = run(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } catch (err) {
      console.warn("Aviso no banco dos arquivos vinculados:", err);
      return undefined;
    }
  }

  async function handleOf(id) {
    if (!cache.has(id)) {
      const handle = await store("readonly", (files) => files.get(id));
      if (handle) cache.set(id, handle);
    }
    return cache.get(id) || null;
  }

  async function keep(handle) {
    const id = `arq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    cache.set(id, handle);
    await store("readwrite", (files) => files.put(handle, id));
    return { id, name: handle.name };
  }

  async function choose(multiple, accept = ACCEPT) {
    try {
      return await window.showOpenFilePicker({ multiple, types: [{ description: "Texto", accept: { "text/plain": accept } }] });
    } catch (err) {
      if (err?.name === "AbortError") return []; // fechou a janela de escolha
      throw err;
    }
  }

  window.LinkedFile = {
    supported: () => typeof window.showOpenFilePicker === "function",

    // { id, name }, ou null se a pessoa desistiu. Chame a partir de um clique
    async pick({ accept } = {}) {
      const [handle] = await choose(false, accept);
      return handle ? keep(handle) : null;
    },

    async pickMany({ accept } = {}) {
      const picked = [];
      for (const handle of await choose(true, accept)) picked.push(await keep(handle));
      return picked;
    },

    // Arquivo solto na tela. Chame dentro do próprio "drop", sem esperar nada antes: depois o navegador esvazia o item
    fromDrop(item) {
      const asking = item?.getAsFileSystemHandle?.();
      return Promise.resolve(asking).then((handle) => (handle?.kind === "file" ? keep(handle) : null)).catch(() => null);
    },

    // status: "ok", "permissao" (falta um clique), "sumiu", "sem-vinculo" (não é deste aparelho) ou "erro".
    // Nunca pede permissão sozinha.
    async read(id) {
      const handle = await handleOf(id);
      if (!handle) return { status: "sem-vinculo" };
      try {
        if (handle.queryPermission && (await handle.queryPermission({ mode: "read" })) !== "granted") return { status: "permissao", name: handle.name };
        const file = await handle.getFile();
        const text = (await file.text()).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
        return { status: "ok", name: file.name, text, lastModified: file.lastModified, size: file.size };
      } catch (err) {
        const status = err?.name === "NotFoundError" ? "sumiu" : err?.name === "NotAllowedError" ? "permissao" : "erro";
        return { status, name: handle.name };
      }
    },

    // Só a partir de um clique
    async allow(id) {
      const handle = await handleOf(id);
      if (!handle) return false;
      try {
        return !handle.requestPermission || (await handle.requestPermission({ mode: "read" })) === "granted";
      } catch (err) {
        console.warn("Aviso ao pedir acesso ao arquivo:", err);
        return false;
      }
    },

    async unlink(id) {
      cache.delete(id);
      await store("readwrite", (files) => files.delete(id));
    },

    // Marca curta de um texto (FNV-1a e o tamanho), para saber depois quem mudou
    hash(text) {
      const value = String(text ?? "");
      let h = 0x811c9dc5;
      for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
      return `${value.length}-${(h >>> 0).toString(36)}`;
    }
  };
})();
