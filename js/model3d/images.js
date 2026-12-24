// Imagens de referência: arquivos no gerenciador (com pastas) e onde cada modelo as coloca.
(() => {
  // Sem a Lousa baixada, a imagem é guardada como veio
  const readImage = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("imagem inválida"));
      image.onload = () => resolve({ dataUrl: reader.result, width: image.naturalWidth, height: image.naturalHeight });
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  const KEY = "paperdash-m3d-images";
  const read = () => { try { return JSON.parse(localStorage.getItem(projectKey(KEY))) || []; } catch (_) { return []; } };
  const cache = new Map(); // id → data URL

  Object.assign(window.Model3DStudio, {
    images: read(), // [{ id, name, folder_id, w, h }]
    selectedImage: null,

    saveImages() { localStorage.setItem(projectKey(KEY), JSON.stringify(this.images)); },
    reloadImages() { this.images = read(); this.selectedImage = null; },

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
          const { dataUrl, width, height } = typeof BoardEditor !== "undefined" ? await BoardEditor.readAndNormalizeImage(file) : await readImage(file);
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
      if (image) { image.name = name; this.saveImages(); this.refreshTree?.(); }
    },
    moveImage(id, folderId) {
      const image = this.images.find((i) => i.id === id);
      if (image) { image.folder_id = folderId || null; this.saveImages(); }
    },

    async syncImages() {
      if (!this.view || !this.model) return;
      const model = this.model;
      // O olho da pasta vale para as imagens dentro dela
      const shown = Object.entries(model.images || {}).filter(([, p]) => !p.hidden && !this.folderOf?.(p)?.hidden);
      const urls = await Promise.all(shown.map(([id]) => this.imageUrl(id)));
      if (model !== this.model) return;
      this.refreshTree?.();
      this.view.setImages(shown.map(([id, p], i) => ({ id, url: urls[i], x: p.x, y: p.y, z: p.z || 0, w: p.w, h: p.h, rx: p.rx || 0, ry: p.ry || 0, rot: p.rot || 0 })).filter((i) => i.url));
    },

    onImageEvent({ type, id, item, x, y }) {
      if (type === "select") {
        this.selectedImage = id;
        if (id && this.selection.length) this.select(null);
        this.refreshTree?.();
      } else if (type === "change") {
        Object.assign(this.model.images[item.id], { x: item.x, y: item.y, z: item.z || 0, w: item.w, h: item.h, rx: item.rx || 0, ry: item.ry || 0, rot: item.rot || 0 });
        this.save();
      } else if (type === "menu") {
        this.view.selectImage(id);
        this.openRadial(x, y, [
          ["move", "Mover (setas)", "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"],
          ["spatial", "Girar em 3D (anéis)", "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12c0 5 18 5 18 0M12 3c-5 0-5 18 0 18"],
          ["xy", "Deitar no plano XY", "M3 17l5-8h13l-5 8z"],
          ["xz", "De pé no plano XZ", "M4 5h16v12H4zM2 21h20"],
          ["yz", "De pé no plano YZ", "M7 3l10 5v13L7 16z"],
          ["left", "Girar 90° para a esquerda", "M4 4v6h6M4.500 10a8 8 0 1 1 1.500 7"],
          ["right", "Girar 90° para a direita", "M20 4v6h-6M19.500 10a8 8 0 1 0-1.500 7"],
          ["folder", "Mover para pasta", "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 14h6M12 11v6"],
          ["hide", "Ocultar da cena", "M4 4l16 16M2 12s4-7 10-7c2 0 3.7.7 5.200 1.700M22 12s-4 7-10 7c-2 0-3.700-.7-5.200-1.700"],
          ["delete", "Excluir a imagem", "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"],
        ], (action) => {
          if (action === "move" || action === "spatial") this.view.handleImage(id, action === "move" ? "translate" : "rotate");
          else if (action === "xy" || action === "xz" || action === "yz") this.orientImage(id, action);
          else if (action === "left" || action === "right") this.rotateImage(id, action === "left" ? 90 : -90);
          else if (action === "folder") this.openMoveMenu(x, y, [id]);
          else if (action === "hide") this.hideImage(id);
          else this.confirmDeleteImage(id);
        });
      }
    },

    // Gira a imagem em passos (positivo: sentido anti-horário, visto de cima)
    rotateImage(id, degrees) {
      const placed = this.model.images?.[id];
      if (!placed) return;
      placed.rot = ((((placed.rot || 0) + degrees) % 360) + 360) % 360;
      this.save();
      this.syncImages();
    },

    // Deita a imagem no chão (XY) ou a põe de pé num dos planos verticais, apoiada na grade
    orientImage(id, plane) {
      const placed = this.model.images?.[id];
      if (!placed) return;
      const [rx, ry] = { xy: [0, 0], xz: [90, 0], yz: [90, 90] }[plane];
      Object.assign(placed, { rx, ry, rot: 0, z: plane === "xy" ? 0 : placed.h / 2 });
      this.save();
      this.syncImages();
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
