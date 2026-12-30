/* Tirar o fundo de uma imagem: só as contas, sem tela. Serve à janela (board-bg-remove.js), ao modelo de IA em segundo plano
   (board-bg-worker.js) e aos testes. As imagens são listas RGBA, como as do getImageData. */
(function (root) {
  "use strict";

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  /* ---------- cores ---------- */

  // De 0 (igual) a 100 (preto e branco). Em YCbCr: um tom diferente pesa mais do que um pouco de sombra
  function distance(r, g, b, color) {
    const dr = r - color[0], dg = g - color[1], db = b - color[2];
    const y = 0.299 * dr + 0.587 * dg + 0.114 * db, cb = (db - y) * 0.564, cr = (dr - y) * 0.713;
    return Math.sqrt(0.6 * y * y + 1.2 * (cb * cb + cr * cr)) * 0.50628;
  }

  // A cor mais comum na beirada. Os quatro cantos valem mais, porque um desenho pode encostar no meio de um lado.
  // null se a beirada já for transparente
  function sampleBackground(data, w, h) {
    const bins = new Map(), corner = Math.max(1, Math.round(Math.min(w, h) * 0.04));
    const read = (x, y) => {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 128) return;
      const weight = (x < corner || x >= w - corner) && (y < corner || y >= h - corner) ? 4 : 1;
      const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
      let bin = bins.get(key);
      if (!bin) bins.set(key, bin = [0, 0, 0, 0]);
      bin[0] += weight; bin[1] += data[i] * weight; bin[2] += data[i + 1] * weight; bin[3] += data[i + 2] * weight;
    };
    for (let x = 0; x < w; x++) { read(x, 0); if (h > 1) read(x, h - 1); }
    for (let y = 1; y < h - 1; y++) { read(0, y); if (w > 1) read(w - 1, y); }
    let best = null;
    for (const bin of bins.values()) if (!best || bin[0] > best[0]) best = bin;
    return best && [1, 2, 3].map((k) => Math.round(best[k] / best[0]));
  }

  function colorAt(data, w, h, x, y) {
    const i = (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) * 4;
    return data[i + 3] < 8 ? null : [data[i], data[i + 1], data[i + 2]];
  }

  /* ---------- recorte rápido ---------- */

  // colors: as cores do fundo. seeds: pontos clicados, de 0 a 1 em cada lado, de onde o fundo também se espalha.
  // everywhere: tira a cor da imagem toda; sem isso, só o que se liga à beirada ou a um ponto clicado.
  // tolerance e softness: de 0 a 100, na medida de distance(). Devolve outra lista RGBA
  function cutColor(data, w, h, { colors = [], seeds = [], everywhere = false, tolerance = 10, softness = 15 } = {}) {
    const out = new Uint8ClampedArray(data), total = w * h;
    if (!colors.length || !total) return out;
    const far = tolerance + Math.max(0.01, softness), dist = new Float32Array(total), near = colors.length > 1 ? new Uint8Array(total) : null;
    let last = -1, d = 0, which = 0;
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      if (data[i + 3] < 8) continue; // já transparente: conta como fundo
      const r = data[i], g = data[i + 1], b = data[i + 2], rgb = (r << 16) | (g << 8) | b;
      if (rgb !== last) { // o vizinho costuma ter a mesma cor
        last = rgb;
        d = distance(r, g, b, colors[0]);
        for (let c = which = 0; ++c < colors.length;) { const other = distance(r, g, b, colors[c]); if (other < d) { d = other; which = c; } }
      }
      dist[p] = d;
      if (near) near[p] = which;
    }

    // 0: fica como está; 1: fundo; 2: passagem entre o fundo e o desenho
    const kind = new Uint8Array(total);
    if (everywhere) {
      for (let p = 0; p < total; p++) kind[p] = dist[p] <= tolerance ? 1 : dist[p] < far ? 2 : 0;
    } else {
      const stack = [];
      const visit = (p) => {
        if (kind[p]) return;
        if (dist[p] <= tolerance) { kind[p] = 1; stack.push(p); } else if (dist[p] < far) kind[p] = 2;
      };
      for (let x = 0; x < w; x++) { visit(x); visit(total - w + x); }
      for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
      for (const [sx, sy] of seeds) visit(clamp(Math.floor(sy * h), 0, h - 1) * w + clamp(Math.floor(sx * w), 0, w - 1));
      while (stack.length) {
        const p = stack.pop(), x = p % w;
        if (x) visit(p - 1);
        if (x < w - 1) visit(p + 1);
        if (p >= w) visit(p - w);
        if (p < total - w) visit(p + w);
      }
    }

    for (let p = 0, i = 0; p < total; p++, i += 4) {
      if (kind[p] === 1) out[i + 3] = 0;
      else if (kind[p] === 2) unmix(out, data, i, colors[near ? near[p] : 0], (dist[p] - tolerance) / (far - tolerance));
    }
    cleanEdges(out, data, w, h, { dist, kind, colors, near, far });
    return out;
  }

  // O ponto é uma mistura: `part` do desenho e o resto do fundo. Fica só a cor do desenho, com essa transparência
  function unmix(out, data, i, back, part) {
    const a = clamp(part, 0, 1), safe = Math.max(a, 0.02);
    for (let k = 0; k < 3; k++) out[i + k] = back[k] + (data[i + k] - back[k]) / safe;
    out[i + 3] = data[i + 3] * a;
  }

  // A beirada do desenho ainda tem o fundo misturado, e apareceria como um halo sobre a lousa escura. A cor mais distante do
  // fundo ali perto é a do desenho puro: com ela se sabe quanto de cada ponto é fundo.
  // Vale para quem encosta no fundo e para o ponto seguinte, se ele for mais forte do que o da beirada (se for mais fraco, já é
  // o lado de dentro de um contorno, e não pode ficar transparente)
  function cleanEdges(out, data, w, h, { dist, kind, colors, near, far }) {
    const around = (p, x, y, test) => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && test(p + dy * w + dx)) return true;
      }
      return false;
    };
    // Parte do fundo, e só de onde ele encosta em outra coisa: quase todos os pontos ficam de fora na primeira conta
    const ring = new Uint8Array(w * h), edge = [], touch = (q) => { if (kind[q] !== 1 && !ring[q]) { ring[q] = 1; edge.push(q); } return false; };
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
      if (kind[p] !== 1) continue;
      const inner = x > 0 && x < w - 1 && y > 0 && y < h - 1;
      if (inner && kind[p - 1] === 1 && kind[p + 1] === 1 && kind[p - w] === 1 && kind[p + w] === 1 && kind[p - w - 1] === 1 && kind[p - w + 1] === 1 && kind[p + w - 1] === 1 && kind[p + w + 1] === 1) continue;
      around(p, x, y, touch);
    }
    for (let n = 0, first = edge.length; n < first; n++) {
      const p = edge[n], x = p % w, y = (p / w) | 0;
      around(p, x, y, (q) => { if (!ring[q] && kind[q] !== 1 && dist[q] > dist[p]) { ring[q] = 2; edge.push(q); } return false; });
    }
    for (const p of edge) {
      const x = p % w, y = (p / w) | 0;
      let pure = p;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const q = p + dy * w + dx;
        if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h && kind[q] !== 1 && dist[q] > dist[pure]) pure = q;
      }
      if (pure === p || dist[pure] < far) continue;
      const back = colors[near ? near[p] : 0], i = p * 4, j = pure * 4;
      let dot = 0, whole = 0;
      for (let k = 0; k < 3; k++) { const full = data[j + k] - back[k]; dot += (data[i + k] - back[k]) * full; whole += full * full; }
      if (whole) unmix(out, data, i, back, dot / whole);
    }
  }

  /* ---------- sobras transparentes ---------- */

  // A caixa do que aparece, ou null se não sobrou nada
  function bounds(data, w, h, least = 8) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < least) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  /* ---------- o elemento na lousa ---------- */

  // Onde a imagem aparece dentro do elemento: ela cabe inteira nele, sem deformar
  function shownBox(box, ratio) {
    if (!(ratio > 0)) return { ...box };
    const w = Math.min(box.w, box.h * ratio), h = w / ratio;
    return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
  }

  // Põe em `part` (partes de 0 a 1 da caixa) o lugar que ela ocupa na lousa, com o giro em volta do centro do elemento
  function placed(node, box, part) {
    const cx = node.x + node.w / 2, cy = node.y + node.h / 2, turn = (node.angle || 0) * Math.PI / 180;
    const w = box.w * part[2], h = box.h * part[3], dx = box.x + box.w * part[0] + w / 2 - cx, dy = box.y + box.h * part[1] + h / 2 - cy;
    const x = cx + dx * Math.cos(turn) - dy * Math.sin(turn), y = cy + dx * Math.sin(turn) + dy * Math.cos(turn);
    const round = (v) => Number(v.toFixed(2));
    return { x: round(x - w / 2), y: round(y - h / 2), w: round(w), h: round(h) };
  }

  // O elemento depois do corte: o que ficou da imagem não sai do lugar nem muda de tamanho. crop: [x, y, largura, altura], de 0 a 1
  const cropBox = (node, ratio, crop) => placed(node, shownBox(node, ratio), crop);

  // O contrário: o elemento com a imagem inteira. ratio: a proporção da imagem cortada
  const uncropBox = (node, ratio, [x, y, w, h]) => placed(node, shownBox(node, ratio), [-x / w, -y / h, 1 / w, 1 / h]);

  const isCrop = (crop) => Array.isArray(crop) && crop.length === 4 && crop.every(Number.isFinite) && crop[2] > 0 && crop[3] > 0;

  /* ---------- modelos de IA ---------- */

  // A imagem já no tamanho do modelo, em três planos: vermelho, verde e azul.
  // byPeak: divide pelo ponto mais claro da imagem, como o U²-Net foi treinado
  function toTensor(data, size, { mean = [0, 0, 0], std = [1, 1, 1], byPeak = false } = {}) {
    const total = size * size, out = new Float32Array(total * 3);
    let peak = 255;
    if (byPeak) {
      peak = 1;
      for (let i = 0; i < data.length; i++) if (i % 4 !== 3 && data[i] > peak) peak = data[i];
    }
    for (let p = 0, i = 0; p < total; p++, i += 4) for (let k = 0; k < 3; k++) out[p + k * total] = (data[i + k] / peak - mean[k]) / std[k];
    return out;
  }

  // A saída do modelo em opacidade, de 0 a 255. "stretch": do menor ao maior valor; "sigmoid": a saída ainda não é de 0 a 1
  function toMask(values, output) {
    const out = new Uint8ClampedArray(values.length);
    let min = 0, max = 1;
    if (output === "stretch") {
      min = Infinity; max = -Infinity;
      for (const v of values) { if (v < min) min = v; if (v > max) max = v; }
      if (!(max - min > 1e-6)) { min = 0; max = 1; } // tudo igual: esticar inventaria uma figura
    }
    for (let i = 0; i < out.length; i++) out[i] = 255 * (output === "sigmoid" ? 1 / (1 + Math.exp(-values[i])) : (values[i] - min) / (max - min));
    return out;
  }

  // A opacidade, de size × size, no tamanho da imagem, com passagem suave entre os pontos
  function growMask(mask, size, w, h) {
    const out = new Uint8ClampedArray(w * h), last = size - 1;
    for (let y = 0; y < h; y++) {
      const fy = clamp((y + 0.5) * size / h - 0.5, 0, last), y0 = fy | 0, y1 = Math.min(last, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = clamp((x + 0.5) * size / w - 0.5, 0, last), x0 = fx | 0, x1 = Math.min(last, x0 + 1), tx = fx - x0;
        const top = mask[y0 * size + x0] * (1 - tx) + mask[y0 * size + x1] * tx, low = mask[y1 * size + x0] * (1 - tx) + mask[y1 * size + x1] * tx;
        out[y * w + x] = top * (1 - ty) + low * ty;
      }
    }
    return out;
  }

  // A imagem com a opacidade da máscara. O que já era transparente continua
  function applyMask(data, mask) {
    const out = new Uint8ClampedArray(data);
    for (let p = 0, i = 3; p < mask.length; p++, i += 4) out[i] = data[i] * mask[p] / 255;
    return out;
  }

  root.BoardBgCut = { distance, sampleBackground, colorAt, cutColor, bounds, shownBox, cropBox, uncropBox, isCrop, toTensor, toMask, growMask, applyMask };
})(typeof self !== "undefined" ? self : globalThis);
