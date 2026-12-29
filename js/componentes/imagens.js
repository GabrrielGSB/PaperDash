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

  // Endereço curto (blob:) da imagem, para pôr na página. O texto dela inteiro (data:) tem até alguns MB e se repetiria em cada
  // cópia. Um por imagem; se a imagem mudar, o endereço também muda. null se ela ainda não foi lida
  _urls: new Map(), // id → { data, url }
  url(id) {
    const data = this.cache.get(id), had = this._urls.get(id);
    if (had?.data === data) return had?.url || null;
    if (had) URL.revokeObjectURL(had.url);
    this._urls.delete(id);
    const parts = /^data:([^;,]*)(;base64)?,/.exec(data || "");
    if (!parts?.[2]) return data || null;
    const text = atob(data.slice(parts[0].length)), bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: parts[1] }));
    this._urls.set(id, { data, url });
    return url;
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
