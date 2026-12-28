/* Imagens guardadas pelo app: um depósito só, a tabela board_assets, para a Lousa, os aprofundamentos das seções
   (pd-asset://id) e as referências da Modelagem 3D. */
const ImageStore = {
  cache: new Map(), // id → data URL do que já foi lido nesta sessão

  // A imagem pelo id, da memória ou do banco; null se não existir
  async load(id) {
    if (!this.cache.has(id) && DB.available) {
      const record = await DB.getBoardAsset(id).catch(() => null);
      if (record?.data_url) this.cache.set(id, record.data_url);
    }
    return this.cache.get(id) || null;
  },

  async save(id, dataUrl, mime = "image/png") {
    this.cache.set(id, dataUrl);
    if (DB.available) await DB.saveBoardAsset({ asset_id: id, data_url: dataUrl, mime, created_at: new Date().toISOString() });
  },

  // Lê um arquivo de imagem e reduz as muito grandes → { dataUrl, width, height }
  normalize(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Falha ao ler arquivo de imagem."));
      reader.onload = () => {
        const rawUrl = reader.result;
        const img = new Image();
        img.onerror = () => reject(new Error("Imagem inválida ou corrompida."));
        img.onload = () => {
          const nw = img.naturalWidth || 320;
          const nh = img.naturalHeight || 240;
          const maxSide = 1800;
          const skipReencode = blob.type === "image/gif" || blob.type === "image/svg+xml";
          if (!skipReencode && (nw > maxSide || nh > maxSide)) {
            const scale = Math.min(maxSide / nw, maxSide / nh);
            const cw = Math.max(1, Math.round(nw * scale));
            const ch = Math.max(1, Math.round(nh * scale));
            const canvas = document.createElement("canvas");
            canvas.width = cw;
            canvas.height = ch;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0, cw, ch);
              const outMime = blob.type === "image/png" ? "image/png" : "image/webp";
              const outUrl = canvas.toDataURL(outMime, 0.88);
              resolve({ dataUrl: outUrl, width: cw, height: ch });
              return;
            }
          }
          resolve({ dataUrl: rawUrl, width: nw, height: nh });
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(blob);
    });
  }
};
window.ImageStore = ImageStore;
