/* Exporta e copia o documento: .md, .html, PDF e impressão. */
(function () {
  const { esc } = window.MarkdownStudioBase;

  const ASSET = /pd-asset:\/\/([\w-]+)/g;

  function dataUrlToBytes(dataUrl) {
    const base64 = dataUrl.split(",")[1] || "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function buildPdfFromJpegPages(pages) {
    const enc = new TextEncoder();
    const parts = [];
    const offsets = [0];
    let byteLen = 0;

    const pushBytes = (u8) => {
      parts.push(u8);
      byteLen += u8.length;
    };
    const pushStr = (s) => pushBytes(enc.encode(s));

    pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    const objCount = 2 + pages.length * 3;
    const pageObjIds = pages.map((_, i) => 3 + i * 3 + 2);

    // 1: Catalog
    offsets[1] = byteLen;
    pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

    // 2: Pages
    offsets[2] = byteLen;
    pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>\nendobj\n`);

    pages.forEach((pg, i) => {
      const imgId = 3 + i * 3;
      const contentId = imgId + 1;
      const pageId = imgId + 2;

      // Image XObject
      offsets[imgId] = byteLen;
      pushStr(
        `${imgId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${pg.pxWidth} /Height ${pg.pxHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\n` +
        `stream\n`
      );
      pushBytes(pg.bytes);
      pushStr("\nendstream\nendobj\n");

      // Content stream
      const streamBody = `q\n${pg.drawW.toFixed(2)} 0 0 ${pg.drawH.toFixed(2)} ${pg.marginX.toFixed(2)} ${pg.drawY.toFixed(2)} cm\n/Im${i} Do\nQ\n`;
      offsets[contentId] = byteLen;
      pushStr(
        `${contentId} 0 obj\n` +
        `<< /Length ${streamBody.length} >>\n` +
        `stream\n${streamBody}endstream\nendobj\n`
      );

      // Page object (A4: 595.28 x 841.89 pt)
      offsets[pageId] = byteLen;
      pushStr(
        `${pageId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] ` +
        `/Resources << /XObject << /Im${i} ${imgId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>\nendobj\n`
      );
    });

    const xrefStart = byteLen;
    pushStr(`xref\n0 ${objCount + 1}\n`);
    pushStr("0000000000 65535 f \n");
    for (let id = 1; id <= objCount; id++) {
      pushStr(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
    }
    pushStr(
      `trailer\n<< /Size ${objCount + 1} /Root 1 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF`
    );

    const total = new Uint8Array(byteLen);
    let pos = 0;
    for (const p of parts) {
      total.set(p, pos);
      pos += p.length;
    }
    return new Blob([total], { type: "application/pdf" });
  }

  Object.assign(window.MarkdownStudioParts ||= {}, {
    downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    // As imagens do depósito, como texto embutido (data:), para o arquivo abrir fora do app. Avisa o que faltar
    async loadImages(content) {
      const images = new Map();
      let missing = 0;
      for (const id of new Set([...String(content || "").matchAll(ASSET)].map(m => m[1]))) {
        let url = ImageStore.cache.get(id);
        if (!url && DB.available) url = (await DB.getBoardAsset(id).catch(() => null))?.data_url;
        if (url) images.set(id, url);
        else missing++;
      }
      if (missing && typeof showToast === "function") {
        showToast(`${missing} imagem(ns) não puderam ser lidas e ficaram de fora do arquivo.`, "warning");
      }
      return images;
    },

    // O texto para sair do app: devolve na hora se não há imagem, ou uma promessa
    portableMarkdown(content) {
      const text = content || "";
      if (!text.includes("pd-asset://")) return text;
      return this.loadImages(text).then(images => text.replace(ASSET, (full, id) => images.get(id) || full));
    },

    exportMd() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      const name = (doc.title || "documento.md").endsWith(".md") ? doc.title : `${doc.title}.md`;
      const save = (text) => this.downloadFile(name, text, "text/markdown;charset=utf-8");
      const text = this.portableMarkdown(doc.content);
      return typeof text === "string" ? save(text) : text.then(save);
    },

    exportHtml() {
      const doc = this.getActiveDoc();
      const pv = document.getElementById("md-studio-preview");
      if (!doc) return;
      const rendered = pv ? pv.innerHTML : (typeof renderMarkdownRichText === "function" ? renderMarkdownRichText(doc.content) : esc(doc.content));
      const base = (doc.title || "documento").replace(/\.(md|markdown|txt)$/i, "");
      // Fonte escolhida para o módulo; na de fábrica, o arquivo sai como sempre saiu
      const fonts = window.PDFonts;
      const font = fonts && fonts.effective("markdown") !== fonts.DEFAULT ? `${fonts.family("markdown")}, ` : "";
      const htmlDoc = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(base)}</title>
  <style>
    body { font-family: ${font}-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; max-width: 820px; margin: 2.5rem auto; padding: 0 1.25rem; line-height: 1.7; color: #0f172a; background: #ffffff; }
    h1, h2, h3, h4 { margin-top: 1.6em; margin-bottom: 0.6em; font-weight: 700; line-height: 1.3; }
    h1 { font-size: 2rem; border-bottom: 1px solid #e2e8f0; padding-bottom: 0.35em; }
    h2 { font-size: 1.45rem; border-bottom: 1px solid #f1f5f9; padding-bottom: 0.25em; }
    pre { background: #0f172a; color: #f8fafc; padding: 1rem; border-radius: 10px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; background: #f1f5f9; padding: 0.15em 0.35em; border-radius: 4px; }
    pre code { background: transparent; padding: 0; }
    blockquote { border-left: 4px solid #6366f1; margin: 1rem 0; padding: 0.5rem 1rem; background: #f8fafc; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin: 1rem 0; }
    th, td { border: 1px solid #cbd5e1; padding: 0.5rem 0.75rem; text-align: left; }
    th { background: #f8fafc; }
    img { max-width: 100%; border-radius: 8px; }
    .md-studio-code-copy-btn { display: none; }
    /* Fórmulas em MathML, que o navegador desenha sozinho e sem internet */
    .katex-html { display: none; }
    .katex { font-size: 1.1em; }
    .katex-display { display: block; text-align: center; margin: 1em 0; }
  </style>
</head>
<body>
${rendered}
</body>
</html>`;
      const save = (html) => this.downloadFile(`${base}.html`, html, "text/html;charset=utf-8");
      if (!String(doc.content || "").includes("pd-asset://")) return save(htmlDoc);
      return this.loadImages(doc.content).then(images => save(htmlDoc.replace(/<img\b[^>]*\sdata-pd-asset="([\w-]+)"[^>]*>/g, (tag, id) =>
        images.has(id) ? tag.replace(/\ssrc="[^"]*"/, "").replace("<img", () => `<img src="${images.get(id)}"`) : tag)));
    },

    copyMarkdown() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      navigator.clipboard?.writeText(doc.content || "").then(() => {
        if (typeof showToast === "function") showToast("Markdown copiado!", "success");
      }).catch(() => {});
    },

    copyHtml() {
      const pv = document.getElementById("md-studio-preview");
      if (!pv) return;
      const html = (pv.innerHTML || "").replace(/<button[^>]*md-studio-code-copy-btn[^>]*>[\s\S]*?<\/button>/g, "");
      navigator.clipboard?.writeText(html).then(() => {
        if (typeof showToast === "function") showToast("HTML copiado!", "success");
      }).catch(() => {});
    },

    async exportPdf() {
      const doc = this.getActiveDoc();
      if (!doc) return;
      await Promise.all([window.ensureVendor?.("html2canvas"), window.ensureVendor?.("mermaid")]);
      if (typeof window.html2canvas !== "function") {
        if (typeof showToast === "function") showToast("Biblioteca de exportação PDF não carregada.", "error");
        return;
      }

      if (typeof showToast === "function") showToast("Gerando PDF...", "info");

      const stage = document.createElement("div");
      stage.className = "md-studio-preview md-studio-pdf-export";
      stage.style.cssText = [
        "position: fixed",
        "left: -10000px",
        "top: 0",
        "width: 794px",
        "padding: 36px 44px",
        "background: #ffffff",
        "color: #0f172a",
        "box-sizing: border-box",
        "z-index: -1"
      ].join(";");

      try {
        const text = doc.content || "";
        if (typeof renderMarkdownRichText === "function") {
          stage.innerHTML = renderMarkdownRichText(text);
        } else {
          stage.textContent = text;
        }
        document.body.appendChild(stage);

        if (typeof hydrateMarkdownAssets === "function") {
          await hydrateMarkdownAssets(stage);
        }

        // Renderizar diagramas Mermaid em tema claro com htmlLabels desativado para captura fiel no html2canvas
        const mermaidCodes = Array.from(stage.querySelectorAll("pre > code.language-mermaid, pre > code.mermaid"));
        if (mermaidCodes.length && window.mermaid) {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: "default",
            securityLevel: "strict",
            flowchart: { htmlLabels: false }
          });
          for (const codeEl of mermaidCodes) {
            const pre = codeEl.parentElement;
            const box = document.createElement("div");
            box.className = "md-studio-mermaid-box";
            try {
              const id = `md-pdf-mermaid-${++this._mermaidSeq}-${Date.now()}`;
              const { svg } = await window.mermaid.render(id, (codeEl.textContent || "").trim());
              box.innerHTML = svg;
            } catch (err) {
              box.textContent = `Erro Mermaid: ${err?.message || err}`;
            }
            if (pre) pre.replaceWith(box);
          }
        }

        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

        const canvas = await window.html2canvas(stage, {
          scale: 2,
          backgroundColor: "#ffffff",
          useCORS: true,
          logging: false
        });

        const pageW = 595.28;
        const pageH = 841.89;
        const marginX = 28;
        const marginY = 28;
        const usableW = pageW - marginX * 2;
        const usableH = pageH - marginY * 2;

        const pxPerPt = canvas.width / usableW;
        const sliceMaxPxH = Math.max(1, Math.floor(usableH * pxPerPt));

        const pages = [];
        let offsetY = 0;
        while (offsetY < canvas.height) {
          const sliceH = Math.min(sliceMaxPxH, canvas.height - offsetY);
          const sliceCanvas = document.createElement("canvas");
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceH;
          const ctx = sliceCanvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
          }
          const jpgUrl = sliceCanvas.toDataURL("image/jpeg", 0.92);
          const bytes = dataUrlToBytes(jpgUrl);
          const drawW = usableW;
          const drawH = sliceH / pxPerPt;
          const drawY = pageH - marginY - drawH;
          pages.push({
            bytes,
            pxWidth: sliceCanvas.width,
            pxHeight: sliceCanvas.height,
            drawW,
            drawH,
            marginX,
            drawY
          });
          offsetY += sliceH;
        }

        if (!pages.length) {
          throw new Error("Nenhuma página gerada.");
        }

        const pdfBlob = buildPdfFromJpegPages(pages);
        const base = (doc.title || "documento").replace(/\.(md|markdown|txt)$/i, "");
        const url = URL.createObjectURL(pdfBlob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${base}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);

        if (typeof showToast === "function") showToast("PDF baixado!", "success");
      } catch (err) {
        console.error("Erro ao gerar PDF:", err);
        if (typeof showToast === "function") showToast("Falha ao gerar PDF.", "error");
      } finally {
        stage.remove();
      }
    },

    printPdf() {
      return this.exportPdf();
    },

    toggleExportMenu(ev) {
      if (ev) ev.stopPropagation();
      this.closeConfigMenu();
      const menu = document.getElementById("md-studio-export-menu");
      const btn = document.getElementById("md-studio-export-btn");
      if (!menu) return;
      const isHidden = menu.classList.toggle("hidden");
      if (btn) btn.setAttribute("aria-expanded", isHidden ? "false" : "true");
    },

    closeExportMenu() {
      const menu = document.getElementById("md-studio-export-menu");
      const btn = document.getElementById("md-studio-export-btn");
      if (menu && !menu.classList.contains("hidden")) {
        menu.classList.add("hidden");
      }
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });
})();
