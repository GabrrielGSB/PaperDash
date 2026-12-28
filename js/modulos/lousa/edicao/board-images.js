/* Imagens na Lousa: escolher, colar, soltar e carregar do banco. */
Object.assign(BoardEditor, {
  async hydrateBoardAssets() {
    if (!this.board || !DB.available) return;
    const missingIds = [...new Set(
      this.board.nodes
        .filter(n => (n.type === "image" || n.type === "model3d") && n.assetId && !this.assetCache.has(n.assetId))
        .map(n => n.assetId)
    )];
    if (!missingIds.length) return;
    await Promise.all(missingIds.map(async (assetId) => {
      try {
        const rec = await DB.getBoardAsset(assetId);
        if (rec?.data_url) this.assetCache.set(assetId, rec.data_url);
      } catch (e) {
        console.warn("Aviso ao carregar imagem da lousa:", e);
      }
    }));
    if (APP.activeTab === "lousa") {
      this.renderNodesAndSvg();
    }
  },

  triggerImageUpload(worldPos = null) {
    this.pendingImageWorldPos = worldPos;
    document.getElementById("board-image-input")?.click();
  },

  async handleImageFileInput(e) {
    const files = Array.from(e.target?.files || []).filter(f => f.type?.startsWith("image/"));
    const pos = this.pendingImageWorldPos;
    this.pendingImageWorldPos = null;
    if (e.target) e.target.value = "";
    if (!files.length) return;
    for (let i = 0; i < files.length; i++) {
      const offsetPos = pos ? { x: pos.x + i * 24, y: pos.y + i * 24 } : null;
      await this.insertImageFromBlob(files[i], offsetPos, files[i].name);
    }
  },

  async insertImageFromBlob(blob, worldPos = null, fileName = "Imagem") {
    if (!this.board || !blob) return;
    try {
      const { dataUrl, width, height } = await ImageStore.normalize(blob);
      const assetId = this.genId("img");
      this.assetCache.set(assetId, dataUrl);
      if (DB.available) {
        DB.saveBoardAsset({
          asset_id: assetId,
          data_url: dataUrl,
          mime: blob.type || "image/png",
          created_at: new Date().toISOString()
        }).catch(err => console.warn("Aviso ao salvar imagem no IndexedDB:", err));
      }

      let target = worldPos;
      if (!target) {
        const vp = document.getElementById("board-viewport");
        if (vp) {
          const r = vp.getBoundingClientRect();
          target = this.screenToWorld(r.left + r.width / 2, r.top + r.height / 2);
        } else {
          target = { x: 200, y: 160 };
        }
      }

      const aspectRatio = width / Math.max(1, height);
      const w = Math.round(Math.min(360, Math.max(140, width)));
      const h = Math.max(48, Math.round(w / aspectRatio));

      this.pushHistory();
      const node = {
        id: this.genId("node"),
        type: "image",
        assetId,
        alt: fileName || "Imagem",
        aspectRatio,
        x: this.snap(target.x - w / 2),
        y: this.snap(target.y - h / 2),
        w,
        h,
        color: "neutral"
      };
      this.board.nodes.push(node);
      this.setSingleSelected("node", node.id);
      this.activeTool = "select";
      this.scheduleSave();
      this.renderNodesAndSvg();
      this.updateToolbarUI();
    } catch (err) {
      console.error(err);
      showToast("Não foi possível inserir a imagem.", "error");
    }
  },

  onViewportDragOver(e) {
    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const overlay = document.getElementById("board-drop-overlay");
    if (overlay) overlay.classList.remove("hidden");
  },

  onViewportDragLeave(e) {
    if (e.currentTarget && e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    const overlay = document.getElementById("board-drop-overlay");
    if (overlay) overlay.classList.add("hidden");
  },

  async onViewportDrop(e) {
    e.preventDefault();
    const overlay = document.getElementById("board-drop-overlay");
    if (overlay) overlay.classList.add("hidden");
    const files = Array.from(e.dataTransfer?.files || []).filter(f => f.type?.startsWith("image/"));
    if (!files.length) {
      showToast("Solte apenas arquivos de imagem na lousa.", "info");
      return;
    }
    const wp = this.screenToWorld(e.clientX, e.clientY);
    for (let i = 0; i < files.length; i++) {
      await this.insertImageFromBlob(files[i], { x: wp.x + i * 24, y: wp.y + i * 24 }, files[i].name);
    }
  },

  resetImageAspect(nodeId) {
    const n = this.board?.nodes.find(item => item.id === nodeId && item.type === "image");
    if (!n || !n.aspectRatio) return;
    this.pushHistory();
    n.h = Math.max(48, Math.round(n.w / n.aspectRatio));
    this.scheduleSave();
    this.renderNodesAndSvg();
  }
});
