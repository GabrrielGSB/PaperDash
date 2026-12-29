/* Exporta o PDF com as marcações do leitor: grifos e desenhos viram anotações de verdade, que outros leitores mostram, e os comentários
   vão junto deles e em uma lista no fim. Os links para outros módulos ficam de fora: só funcionam dentro do PaperDash.
   build() não depende da tela (tests/pdf/exportar.test.mjs). */
(function (root) {
  "use strict";

  const n = (v) => String(+v.toFixed(3));
  const bytesOf = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

  /* ---------- texto ---------- */
  // Texto de uma propriedade: UTF-16, que aceita qualquer caractere
  const unicode = (text) => `<FEFF${[...Array(text.length)].map((_, i) => text.charCodeAt(i).toString(16).padStart(4, "0")).join("").toUpperCase()}>`;

  // Texto escrito na página: as fontes prontas do PDF só têm as letras do Windows-1252
  const EXTRA = { "€": 128, "‚": 130, "ƒ": 131, "„": 132, "…": 133, "†": 134, "‡": 135, "ˆ": 136, "‰": 137, "Š": 138, "‹": 139, "Œ": 140, "Ž": 142, "‘": 145, "’": 146, "“": 147, "”": 148, "•": 149, "–": 150, "—": 151, "˜": 152, "™": 153, "š": 154, "›": 155, "œ": 156, "ž": 158, "Ÿ": 159 };
  function winAnsi(text) {
    return [...String(text).normalize("NFC")].map((c) => {
      const code = c.codePointAt(0);
      if ((code >= 32 && code < 127) || (code >= 160 && code < 256)) return c;
      if (EXTRA[c]) return String.fromCharCode(EXTRA[c]);
      const plain = c.normalize("NFKD").replace(/[\u0300-\u036f\ufe0e\ufe0f]/g, "");
      return plain && [...plain].every((p) => p >= " " && p <= "~") ? plain : /\s/.test(c) ? " " : c === "\ufe0f" ? "" : "?";
    }).join("");
  }
  const literal = (text) => `(${text.replace(/[\\()]/g, "\\$&")})`;

  // Larguras da Helvetica, em milésimos do tamanho da letra; as acentuadas têm a largura da letra sem acento
  const WIDTHS = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const widthOf = (text, size) => [...text].reduce((sum, c) => sum + (WIDTHS[c.normalize("NFD").charCodeAt(0) - 32] ?? 600), 0) * size / 1000;

  function wrap(text, size, room) {
    const lines = [];
    for (const paragraph of text.split(/\r\n|\r|\n/)) {
      let line = "";
      for (let word of winAnsi(paragraph).split(/ +/)) {
        if (widthOf(line ? `${line} ${word}` : word, size) <= room) { line = line ? `${line} ${word}` : word; continue; }
        if (line) lines.push(line);
        while (widthOf(word, size) > room) { // uma palavra maior que a linha (um endereço, por exemplo)
          let cut = word.length;
          while (cut > 1 && widthOf(word.slice(0, cut), size) > room) cut--;
          lines.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        line = word;
      }
      lines.push(line);
    }
    return lines;
  }

  /* ---------- posições ---------- */
  // Do leitor (0 a 1, de cima para baixo, com a página já girada) para os pontos do PDF
  function placer({ box: [x0, y0, x1, y1], rotate }) {
    const w = x1 - x0, h = y1 - y0;
    if (rotate === 90) return (u, v) => [x0 + v * w, y0 + u * h];
    if (rotate === 180) return (u, v) => [x1 - u * w, y0 + v * h];
    if (rotate === 270) return (u, v) => [x1 - v * w, y1 - u * h];
    return (u, v) => [x0 + u * w, y1 - v * h];
  }

  const bounds = (points, pad = 0) => [Math.min(...points.map((p) => p[0])) - pad, Math.min(...points.map((p) => p[1])) - pad, Math.max(...points.map((p) => p[0])) + pad, Math.max(...points.map((p) => p[1])) + pad];
  const rgb = (hex) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
  const isPoint = (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

  // Uma marcação → { rect, extra (as propriedades do tipo dela), draw (o desenho) }; nulo se ela não tiver posição
  function shapeOf(mark, page) {
    const place = placer(page), color = rgb(mark.color);
    if (mark.kind === "stroke") {
      const points = (mark.points || []).filter(isPoint).map(([u, v]) => place(u, v));
      if (!points.length) return null;
      if (points.length === 1) points.push([points[0][0] + 0.3, points[0][1]]);
      // A mesma curva da tela: de meio em meio, com cada ponto puxando o traço
      const line = [`${n(points[0][0])} ${n(points[0][1])} m`];
      let from = points[0];
      for (let i = 1; i < points.length - 1; i++) {
        const c = points[i], to = [(c[0] + points[i + 1][0]) / 2, (c[1] + points[i + 1][1]) / 2], third = (a, b) => [a[0] + (b[0] - a[0]) * 2 / 3, a[1] + (b[1] - a[1]) * 2 / 3];
        line.push(`${[...third(from, c), ...third(to, c), ...to].map(n).join(" ")} c`);
        from = to;
      }
      line.push(`${n(points.at(-1)[0])} ${n(points.at(-1)[1])} l S`);
      return {
        points, pad: mark.width / 2 + 1,
        extra: `/Subtype /Ink /InkList [[${points.flat().map(n).join(" ")}]] /BS <</W ${n(mark.width)} /S /S>>`,
        draw: `q /G0 gs ${color} RG ${n(mark.width)} w 1 J 1 j\n${line.join("\n")}\nQ\n`
      };
    }
    const quads = (mark.rects || []).filter((r) => r && [r.x, r.y, r.w, r.h].every(Number.isFinite)).map((r) => [place(r.x, r.y), place(r.x + r.w, r.y), place(r.x, r.y + r.h), place(r.x + r.w, r.y + r.h)]);
    if (!quads.length) return null;
    // Um caminho só: onde dois retângulos se encostam, a cor não dobra
    const fill = quads.map(([a, b, c, d]) => `${[a, b, d, c].map((p, i) => `${n(p[0])} ${n(p[1])} ${i ? "l" : "m"}`).join(" ")} h`).join("\n");
    return {
      points: quads.flat(), pad: 0,
      extra: `/Subtype /Highlight /QuadPoints [${quads.flat(2).map(n).join(" ")}]`,
      draw: `q /G0 gs ${color} rg\n${fill}\nf\nQ\n`
    };
  }

  /* ---------- a lista de comentários ---------- */
  function commentPages(notes, title) {
    const W = 595.28, H = 841.89, side = 56, room = W - side * 2, pages = [];
    let out = "", y = 0;
    const text = (x, font, size, color, value) => { out += `BT ${color} rg /${font} ${size} Tf ${n(x)} ${n(y)} Td ${literal(value)} Tj ET\n`; };
    const open = () => { out = ""; y = H - 64; };
    const close = () => { pages.push(out); };
    const need = (height) => { if (y - height < 50) { close(); open(); } };
    open();
    text(side, "F2", 18, "0.06 0.09 0.16", winAnsi("Comentários"));
    y -= 18;
    text(side, "F1", 10, "0.39 0.45 0.55", wrap(title, 10, W - side * 2)[0]);
    y -= 32;
    for (const note of notes) {
      const quote = note.text ? wrap(`“${note.text.length > 400 ? `${note.text.slice(0, 399).trimEnd()}…` : note.text}”`, 9.5, room) : [], body = wrap(note.comment, 11, room);
      need(14 + Math.min(quote.length, 2) * 13 + 15); // o título não fica sozinho no pé da página
      text(side, "F2", 10, "0.31 0.275 0.898", winAnsi(`Página ${note.page}${note.drawing ? " · desenho" : ""}`));
      y -= 15;
      for (const line of quote) { need(13); text(side, "F3", 9.5, "0.39 0.45 0.55", line); y -= 13; }
      if (quote.length) y -= 2;
      for (const line of body) { need(15); text(side, "F1", 11, "0.06 0.09 0.16", line); y -= 15; }
      y -= 14;
    }
    close();
    return pages.map((content) => ({ W, H, content }));
  }

  /* ---------- montar ---------- */
  // marks: [{ kind: "stroke" | "highlight", page, points | rects, color "#rrggbb", opacity, width, comment, text }] → bytes do PDF novo
  async function build(buffer, marks, { title = "", date = new Date() } = {}) {
    const doc = await root.PdfDocument.open(buffer), pages = await doc.pages();
    const top = (m) => Math.min(...(m.kind === "stroke" ? (m.points || []).filter(isPoint).map((p) => p[1]) : (m.rects || []).map((r) => r?.y ?? 0)));
    const known = marks.filter((m) => pages[m.page - 1] && /^#[0-9a-f]{6}$/i.test(m.color)).sort((a, b) => a.page - b.page || top(a) - top(b));
    const stamp = `(D:${date.toISOString().replace(/[-:T]/g, "").slice(0, 14)}Z)`;
    const font = (name) => doc.add(`<</Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding>>`);
    const notes = [], byPage = new Map();
    let done = 0;
    for (const mark of known) {
      const page = pages[mark.page - 1], comment = String(mark.comment || "").trim();
      const shape = shapeOf(mark, page);
      if (!shape) continue;
      done++;
      if (comment) notes.push({ page: mark.page, comment, drawing: mark.kind === "stroke", text: mark.kind === "stroke" ? "" : String(mark.text || "").trim() });
      const box = `[${bounds(shape.points, shape.pad).map(n).join(" ")}]`, stream = bytesOf(shape.draw), blend = mark.kind === "stroke" && mark.opacity >= 1 ? "Normal" : "Multiply";
      const look = doc.add(`<</Type /XObject /Subtype /Form /BBox ${box} /Group <</S /Transparency>> /Resources <</ExtGState <</G0 <</Type /ExtGState /CA ${n(mark.opacity)} /ca ${n(mark.opacity)} /BM /${blend}>>>>>> /Length ${stream.length}>>`, stream);
      const ref = doc.add(`<</Type /Annot ${shape.extra} /Rect ${box} /C [${rgb(mark.color)}] /CA ${n(mark.opacity)} /F 4 /T ${unicode("PaperDash")} /M ${stamp} /NM (paperdash-${done}) /P ${page.num} ${doc.entries.get(page.num)?.gen || 0} R${comment ? ` /Contents ${unicode(comment)}` : ""} /AP <</N ${look}>>>>`);
      byPage.set(page, [...(byPage.get(page) || []), ref]);
    }
    for (const [page, refs] of byPage) await doc.annotate(page, refs);
    if (notes.length) {
      const fonts = `<</F1 ${font("Helvetica")} /F2 ${font("Helvetica-Bold")} /F3 ${font("Helvetica-Oblique")}>>`;
      await doc.appendPages(commentPages(notes, title).map(({ W, H, content }) => {
        const stream = bytesOf(content), ref = doc.add(`<</Length ${stream.length}>>`, stream);
        return (parent) => `<</Type /Page /Parent ${parent} /MediaBox [0 0 ${W} ${H}] /CropBox [0 0 ${W} ${H}] /Rotate 0 /Resources <</Font ${fonts}>> /Contents ${ref}>>`;
      }));
    }
    return { bytes: doc.save(), marks: done, comments: notes.length };
  }

  /* ---------- no leitor ---------- */
  Object.assign(root.PDFViewerParts ||= {}, {
    exportingPdf: false,

    // As marcações do leitor no formato de build(), com as cores com que aparecem na tela
    marksForExport(items) {
      return (items || []).filter((a) => a && a.kind !== "link" && a.kind !== "area").map((a) => {
        const cfg = this.colorCfg(a.color), stroke = a.kind === "stroke", pen = a.style === "pen";
        const paint = stroke ? (pen ? cfg.strokePen : cfg.strokeHi) : cfg.bg, parts = /rgba?\(([^)]+)\)/.exec(paint)?.[1].split(",").map(Number);
        return {
          kind: stroke ? "stroke" : "highlight", page: a.page, points: a.points, rects: a.rects, comment: a.comment, text: a.text,
          color: parts ? ColorPicker.rgbToHex(parts[0], parts[1], parts[2]) : paint, opacity: parts?.[3] ?? 1,
          width: typeof a.width === "number" && a.width > 0 ? a.width : pen ? 2.4 : 14
        };
      });
    },

    // record: um PDF da lista (com o conteúdo); sem ele, o que está aberto
    async exportWithMarks(record = APP.currentPdfRecord) {
      if (!record?.data || this.exportingPdf) return;
      const open = record.file_id === APP.currentPdfRecord?.file_id;
      const items = open ? APP.currentPdfAnnotations : (await DB.getPdfAnnotations(getPdfRecordKey(record)).catch(() => null))?.items;
      const marks = this.marksForExport(items);
      if (!marks.length) return showToast("Este PDF não tem marcações para exportar.", "info");
      this.exportingPdf = true;
      showToast("Preparando o PDF com as marcações…", "info");
      try {
        const { bytes, marks: done, comments } = await build(record.data, marks, { title: record.fileName });
        if (!done) return showToast("Nenhuma marcação pôde ser colocada neste PDF.", "error");
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), a = document.createElement("a");
        a.href = url;
        a.download = `${this.stripPdfExt(record.fileName)} (com marcações).pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        const total = done === 1 ? "1 marcação" : `${done} marcações`;
        showToast(comments ? `PDF exportado com ${total}. Os comentários estão na lista do fim.` : `PDF exportado com ${total}.`, "success");
      } catch (error) {
        console.error("Exportar o PDF:", error);
        showToast(error?.code === "locked" ? "Este PDF é protegido por senha ou permissões: não dá para gravar as marcações nele." : "Não foi possível exportar este PDF. O arquivo original não mudou.", "error");
      } finally {
        this.exportingPdf = false;
      }
    }
  });

  root.PdfMarksExport = { build };
})(typeof window === "undefined" ? globalThis : window);
