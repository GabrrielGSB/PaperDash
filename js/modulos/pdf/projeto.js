/* As marcações do PDF no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o leitor fechado. */
ProjectContent.register("pdf", {
  keys: ["pdf_annotations"],

  collect({ isCurrent }, payload) {
    const key = isCurrent && getPdfRecordKey();
    if (!key || !Array.isArray(APP.currentPdfAnnotations) || !APP.currentPdfAnnotations.length) return null;
    payload.pdf_annotations = [{
      pdf_key: key,
      updatedAt: new Date().toISOString(),
      items: JSON.parse(JSON.stringify(APP.currentPdfAnnotations))
    }];
    return "marcações do PDF";
  },

  async restore({ pdf_annotations: saved }) {
    const list = Array.isArray(saved) ? saved : saved && typeof saved === "object" ? [saved] : [];
    const activeKey = getPdfRecordKey();
    let count = 0;
    for (const rec of list) {
      if (!rec?.pdf_key || !Array.isArray(rec.items)) continue;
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
