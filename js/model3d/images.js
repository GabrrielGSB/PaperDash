// Imagens de referência: arquivos no gerenciador (com pastas) e onde cada modelo as coloca.
(() => {
  const KEY = "paperdash-m3d-images";
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (_) { return []; } };
  const cache = new Map(); // id → data URL

  Object.assign(window.Model3DStudio, {
    images: read(), // [{ id, name, folder_id, w, h }]
    selectedImage: null,

    saveImages() { localStorage.setItem(KEY, JSON.stringify(this.images)); },

    async imageUrl(id) {
      if (!cache.has(id)) {
        const record = DB.available ? await DB.getBoardAsset(id).catch(() => null) : null;
        if (record?.data_url) cache.set(id, record.data_url);
      }
      return cache.get(id) || null;
    },
    cachedImage(id) { return cache.get(id) || null; },

    // Guarda os arquivos no gerenciador; devolve as imagens criadas
    async importImages(files, folderId = null) {
      const made = [];
      for (const file of files) {
        if (!file.type?.startsWith("image/")) continue;
        try {
          const { dataUrl, width, height } = await BoardEditor.readAndNormalizeImage(file);
          const id = this.uid("m3dimg");
          cache.set(id, dataUrl);
          if (DB.available) await DB.saveBoardAsset({ asset_id: id, data_url: dataUrl, mime: file.type, created_at: new Date().toISOString() });
          let name = (file.name || "Imagem").replace(/\.[^.]+$/, "") || "Imagem";
          if (name === "image") name = "Imagem colada";
          const base = name;
          for (let n = 2; this.images.some((i) => i.name === name); n++) name = `${base} ${n}`;
          const image = { id, name, folder_id: folderId, w: width, h: height };
          this.images.push(image);
          made.push(image);
        } catch (e) {
          console.error(e);
          showToast("Não foi possível abrir a imagem.", "error");
        }
      }
      this.saveImages();
      window.Model3DFiles?.render();
      return made;
    },

    // Coloca (ou traz de volta) a imagem neste modelo; `at` é o ponto do chão
    placeImage(id, at) {
      const image = this.images.find((i) => i.id === id);
      if (!image) return;
      const list = (this.model.images ||= {});
      const k = 100 / Math.max(image.w, image.h); // lado maior começa com 100 mm
      const old = list[id];
      list[id] = { w: image.w * k, h: image.h * k, x: 0, y: 0, ...old, hidden: false };
      if (at) Object.assign(list[id], { x: Math.round(at[0]), y: Math.round(at[1]) });
      this.save();
      this.syncImages().then(() => { this.select(null); this.view?.selectImage(id); });
      window.Model3DFiles?.render();
    },

    isPlaced(id) { return !!this.model?.images?.[id] && !this.model.images[id].hidden; },

    // Some da cena, mas continua no gerenciador (e lembra o lugar)
    hideImage(id) {
      const placed = this.model.images?.[id];
      if (!placed) return;
      placed.hidden = true;
      this.save();
      this.syncImages();
      window.Model3DFiles?.render();
    },

    // Apaga o arquivo e tira a imagem de todos os modelos
    deleteImage(id) {
      this.images = this.images.filter((i) => i.id !== id);
      this.saveImages();
      cache.delete(id);
      if (DB.available) DB._tx("board_assets", "readwrite", (s) => s.delete(id)).catch(() => {});
      for (const model of this.models) {
        if (!model.images?.[id]) continue;
        delete model.images[id];
        this.persist(model);
      }
      this.syncImages();
      window.Model3DFiles?.render();
    },

    renameImage(id, name) {
      const image = this.images.find((i) => i.id === id);
      if (image) { image.name = name; this.saveImages(); }
    },
    moveImage(id, folderId) {
      const image = this.images.find((i) => i.id === id);
      if (image) { image.folder_id = folderId || null; this.saveImages(); }
    },

    async syncImages() {
      if (!this.view || !this.model) return;
      const model = this.model;
      const shown = Object.entries(model.images || {}).filter(([, p]) => !p.hidden);
      const urls = await Promise.all(shown.map(([id]) => this.imageUrl(id)));
      if (model !== this.model) return;
      this.view.setImages(shown.map(([id, p], i) => ({ id, url: urls[i], x: p.x, y: p.y, w: p.w, h: p.h })).filter((i) => i.url));
    },

    onImageEvent({ type, id, item, x, y }) {
      if (type === "select") {
        this.selectedImage = id;
        if (id && this.selection.length) this.select(null);
      } else if (type === "change") {
        Object.assign(this.model.images[item.id], { x: item.x, y: item.y, w: item.w, h: item.h });
        this.save();
      } else if (type === "menu") {
        this.view.selectImage(id);
        this.openRadial(x, y, [
          ["hide", "Ocultar da cena", "M4 4l16 16M2 12s4-7 10-7c2 0 3.7.7 5.200 1.700M22 12s-4 7-10 7c-2 0-3.700-.7-5.200-1.700"],
          ["delete", "Excluir a imagem", "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"],
        ], (action) => (action === "hide" ? this.hideImage(id) : this.confirmDeleteImage(id)));
      }
    },

    confirmDeleteImage(id) {
      const image = this.images.find((i) => i.id === id);
      if (image) window.Model3DFiles.confirm(`Excluir a imagem "${image.name}"? Isso não pode ser desfeito.`, () => this.deleteImage(id));
    },

    // Visualização grande, a partir do gerenciador
    async showImage(id) {
      const url = await this.imageUrl(id);
      if (!url) return;
      const box = document.createElement("div");
      box.className = "m3d-img-view";
      box.title = "Clique ou Esc para fechar";
      const img = document.createElement("img");
      img.src = url;
      img.alt = this.images.find((i) => i.id === id)?.name || "Imagem";
      box.appendChild(img);
      const close = () => { box.remove(); document.removeEventListener("keydown", escape, true); };
      const escape = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
      box.addEventListener("click", close);
      document.addEventListener("keydown", escape, true);
      document.body.appendChild(box);
    },

    // Soltar arquivos (ou um item do gerenciador) na cena
    bindImageDrop(root) {
      const stage = root.querySelector(".m3d-stage");
      const wanted = (e) => [...e.dataTransfer.types].some((t) => t === "Files" || t === "application/x-m3d-image");
      stage.addEventListener("dragover", (e) => {
        if (!wanted(e)) return;
        e.preventDefault();
        e.stopPropagation();
      });
      stage.addEventListener("drop", async (e) => {
        if (!wanted(e)) return;
        e.preventDefault();
        e.stopPropagation();
        const at = this.view?.groundAt(e.clientX, e.clientY);
        const id = e.dataTransfer.getData("application/x-m3d-image");
        if (id) return this.placeImage(id, at);
        const made = await this.importImages([...e.dataTransfer.files]);
        made.forEach((image, i) => this.placeImage(image.id, at && [at[0] + i * 10, at[1] - i * 10]));
      });
    },
  });

  const studio = () => window.Model3DStudio;
  const typing = (e) => e.target.closest?.("input, textarea, select, [contenteditable='true']");
  const here = () => APP.activeTab === "model3d" && studio().root?.isConnected;

  // Ctrl+V: a imagem copiada aparece no meio da cena
  document.addEventListener("paste", async (e) => {
    if (!here() || typing(e) || studio().sketch) return;
    const files = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault();
    const at = studio().view?.viewCenter();
    (await studio().importImages(files)).forEach((image) => studio().placeImage(image.id, at));
  });

  // Delete tira a imagem escolhida da cena; o arquivo continua no gerenciador
  document.addEventListener("keydown", (e) => {
    if (!here() || typing(e) || !studio().selectedImage || e.target.closest?.(".md-studio-files-win")) return;
    if (e.key === "Delete" || e.key === "Backspace") studio().hideImage(studio().selectedImage);
    else if (e.key === "Escape") studio().view?.selectImage(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
})();
