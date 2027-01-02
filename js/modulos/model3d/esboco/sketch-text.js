// Texto no esboço, completa o window.Model3DStudio.
// As letras viram contornos fechados comuns (para extrudar e revolucionar como qualquer desenho),
// marcados com `word` para serem escolhidos, movidos, editados e apagados em conjunto.
(() => {
  const round = (v) => Math.round(v * 1000) / 1000 || 0;
  const FONTS = [["Arial, sans-serif", "Sem serifa"], ["'Times New Roman', serif", "Com serifa"], ["'Courier New', monospace", "Monoespaçada"], ["Impact, sans-serif", "Impacto"]];
  const EM = 200; // px do desenho usado para tirar os contornos

  // Contornos das letras no canvas (marching squares sobre a transparência), em pixels
  function outlines(text, font, bold) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const style = `${bold ? "bold " : ""}${EM}px ${font}`;
    ctx.font = style;
    const box = ctx.measureText(text);
    const cap = ctx.measureText("H").actualBoundingBoxAscent;
    const left = Math.ceil(box.actualBoundingBoxLeft) + 4, up = Math.ceil(box.actualBoundingBoxAscent) + 4;
    canvas.width = left + Math.ceil(box.actualBoundingBoxRight) + 4;
    canvas.height = up + Math.ceil(box.actualBoundingBoxDescent) + 4;
    ctx.font = style;
    ctx.fillText(text, left, up);
    const { width: w, height: h } = canvas;
    const data = ctx.getImageData(0, 0, w, h).data;
    const v = (x, y) => data[(y * w + x) * 4 + 3] - 127.5;
    const points = new Map(), links = new Map();
    // Ponto onde a borda cruza uma aresta da grade (horizontal "h" ou vertical "v")
    const cross = (kind, x, y) => {
      const key = `${kind}${x},${y}`;
      if (!points.has(key)) {
        const a = v(x, y), b = kind === "h" ? v(x + 1, y) : v(x, y + 1), t = a / (a - b);
        points.set(key, kind === "h" ? [x + t - left, y - up] : [x - left, y + t - up]);
      }
      return key;
    };
    const link = (a, b) => {
      for (const [p, q] of [[a, b], [b, a]]) (links.get(p) || links.set(p, []).get(p)).push(q);
    };
    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const s = [v(x, y), v(x + 1, y), v(x + 1, y + 1), v(x, y + 1)].map((n) => n > 0);
        const edges = [];
        if (s[0] !== s[1]) edges.push(cross("h", x, y));
        if (s[1] !== s[2]) edges.push(cross("v", x + 1, y));
        if (s[2] !== s[3]) edges.push(cross("h", x, y + 1));
        if (s[3] !== s[0]) edges.push(cross("v", x, y));
        if (edges.length === 2) link(...edges);
        else if (edges.length === 4) {
          // Sela: o valor do meio diz quais cantos se ligam
          const middle = v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1) > 0;
          const [top, right, bottom, side] = edges;
          if (middle === s[0]) { link(top, right); link(bottom, side); }
          else { link(top, side); link(right, bottom); }
        }
      }
    }
    const seen = new Set(), loops = [];
    for (const first of links.keys()) {
      if (seen.has(first)) continue;
      const loop = [];
      for (let key = first, from = null; key && !seen.has(key);) {
        seen.add(key);
        loop.push(points.get(key));
        const next = links.get(key).find((k) => k !== from && !seen.has(k));
        from = key;
        key = next;
      }
      if (loop.length > 8) loops.push(loop);
    }
    return { loops, cap };
  }

  // Douglas-Peucker num contorno fechado, partido no ponto mais distante do primeiro
  function simplify(points, tolerance) {
    const walk = (list) => {
      const [a, b] = [list[0], list.at(-1)];
      const d = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...d) || 1;
      let worst = 0, at = 0;
      for (let i = 1; i < list.length - 1; i++) {
        const off = Math.abs(d[0] * (list[i][1] - a[1]) - d[1] * (list[i][0] - a[0])) / n;
        if (off > worst) { worst = off; at = i; }
      }
      return worst > tolerance ? [...walk(list.slice(0, at + 1)).slice(0, -1), ...walk(list.slice(at))] : [a, b];
    };
    let far = 0, best = 0;
    points.forEach((p, i) => {
      const d = Math.hypot(p[0] - points[0][0], p[1] - points[0][1]);
      if (d > best) { best = d; far = i; }
    });
    return [...walk(points.slice(0, far + 1)).slice(0, -1), ...walk([...points.slice(far), points[0]]).slice(0, -1)];
  }

  Object.assign(window.Model3DStudio, {
    // `word.at` é o começo da linha de base; `word.size`, a altura das maiúsculas em mm
    textLoops(word) {
      const { loops, cap } = outlines(word.text, word.font, word.bold);
      const k = word.size / cap;
      return loops.map((loop) => {
        const [start, ...rest] = simplify(loop, 0.8).map(([x, y]) => [round(word.at[0] + x * k), round(word.at[1] - y * k)]);
        return { type: "path", start, segments: [...rest, start].map((to) => ({ to: [...to] })), word: { ...word, at: [...word.at] } };
      });
    },

    // Todos os lados de todos os contornos de um texto
    wordRefs(id) {
      return this.sketch.loops.flatMap((loop, i) => (loop.word?.id === id ? loop.segments.map((_, segment) => ({ loop: i, segment })) : []));
    },

    openTextMenu(ref, x, y) {
      const s = this.sketch;
      const word = s.loops[ref.loop].word;
      this.setSketchSelection(this.wordRefs(word.id));
      this.renderSketchBar();
      this.drawSketch();
      const items = [["edit", "Editar texto", "M5 6V4h14v2M12 4v16M9 20h6"], ["erase", "Apagar texto", "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"]];
      this.openRadial(x, y, items, (id) => {
        if (this.sketch !== s) return;
        if (id === "edit") return this.openSketchText(word.at, x, y, word);
        this.setSketchSelection(this.wordRefs(word.id));
        this.eraseSketchPick();
      }, null);
    },

    closeSketchText() {
      this.view?.el.querySelector(".m3d-text-box")?.remove();
    },

    // Caixa do texto: novo em `at`, ou a edição de um que já existe
    openSketchText(at, x, y, word) {
      const s = this.sketch;
      this.closeSketchText();
      const last = this.textStyle || { size: 10, font: FONTS[0][0], bold: true };
      const form = document.createElement("form");
      form.className = "m3d-text-box";
      form.innerHTML = `<input class="m3d-field" name="text" placeholder="Digite o texto" maxlength="80" aria-label="Texto" autocomplete="off">
        <div><label>Altura <input class="m3d-field" name="size" inputmode="decimal" aria-label="Altura em mm"> mm</label>
        <label><input type="checkbox" name="bold"> Negrito</label></div>
        <div><select class="m3d-field" name="font" aria-label="Fonte">${FONTS.map(([v, label]) => `<option value="${v}">${label}</option>`).join("")}</select>
        <button type="submit" class="m3d-btn primary">${word ? "Salvar" : "Inserir"}</button></div>`;
      const { text, size, font, bold } = form.elements;
      const from = word || last;
      text.value = word?.text || "";
      size.value = String(from.size).replace(".", ",");
      font.value = from.font;
      bold.checked = from.bold;
      const view = this.view.el.getBoundingClientRect();
      form.style.left = `${Math.max(8, Math.min(x - view.left, view.width - 270))}px`;
      form.style.top = `${Math.max(8, Math.min(y - view.top, view.height - 150))}px`;
      for (const type of ["pointerdown", "pointerup", "click", "contextmenu", "wheel"]) form.addEventListener(type, (e) => e.stopPropagation());
      form.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Escape") form.remove();
      });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const value = parseFloat(size.value.replace(",", "."));
        if (this.sketch !== s) return form.remove();
        if (!text.value.trim() || !(value > 0)) return showToast("Escreva o texto e uma altura maior que zero.", "info");
        this.textStyle = { size: value, font: font.value, bold: bold.checked };
        const next = { id: word?.id || this.uid("t"), text: text.value, ...this.textStyle, at: [...at] };
        form.remove();
        const loops = this.textLoops(next);
        if (!loops.length) return showToast("Esse texto não tem nada para desenhar.", "info");
        this.keep();
        if (word) {
          this.setSketchSelection(this.wordRefs(word.id));
          const history = s.history.length;
          this.eraseSketchPick();
          s.history.length = history; // apagar e reescrever é um passo só
        }
        s.loops = [...s.loops, ...loops];
        this.setSketchSelection([]);
        this.renderSketchBar();
        this.drawSketch();
        this.fitSketchToView?.();
      });
      this.view.el.appendChild(form);
      requestAnimationFrame(() => text.focus());
    },
  });
})();
