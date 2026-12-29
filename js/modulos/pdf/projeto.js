/* As marcações do PDF no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o leitor fechado. */
ProjectContent.register("pdf", {
  keys: ["pdf_annotations"],

  // O PDF aberto vem primeiro. As marcações dos outros, que não são de um documento só, vão com `other`: ao restaurar, elas não
  // passam por cima de marcações mais novas
  async collect({ isCurrent, library }, payload) {
    const key = getPdfRecordKey(), copy = (items) => JSON.parse(JSON.stringify(items)), list = [];
    if (isCurrent && key && Array.isArray(APP.currentPdfAnnotations) && APP.currentPdfAnnotations.length) {
      list.push({ pdf_key: key, updatedAt: new Date().toISOString(), items: copy(APP.currentPdfAnnotations) });
    }
    const others = library && DB.available ? await DB.allPdfAnnotations() : [];
    for (const rec of others) {
      if ((isCurrent && rec.pdf_key === key) || !Array.isArray(rec.items) || !rec.items.length) continue;
      list.push({ pdf_key: rec.pdf_key, updatedAt: rec.updatedAt, items: copy(rec.items), other: true });
    }
    if (!list.length) return null;
    payload.pdf_annotations = list;
    return list.length > 1 ? "marcações dos PDFs" : "marcações do PDF";
  },

  async restore({ pdf_annotations: saved }) {
    const list = Array.isArray(saved) ? saved : saved && typeof saved === "object" ? [saved] : [];
    const activeKey = getPdfRecordKey();
    let count = 0;
    for (const rec of list) {
      if (!rec?.pdf_key || !Array.isArray(rec.items)) continue;
      if (rec.other && DB.available) {
        const here = await DB.getPdfAnnotations(rec.pdf_key);
        if (here?.items?.length && !((rec.updatedAt || "") > (here.updatedAt || ""))) continue;
      }
      if (DB.available) await DB.savePdfAnnotations({ pdf_key: rec.pdf_key, updatedAt: rec.updatedAt || new Date().toISOString(), items: rec.items });
      if (activeKey && rec.pdf_key === activeKey) {
        APP.currentPdfAnnotations = JSON.parse(JSON.stringify(rec.items));
        if (typeof PDFViewer !== "undefined") PDFViewer.refreshAllAnnotations();
      }
      count += rec.items.length;
    }
    return count ? `${count} marcação(ões) do PDF restaurada(s)` : null;
  }
});
